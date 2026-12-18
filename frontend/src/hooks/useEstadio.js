import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../api.js';
import { CODIGO, E, MAX_ASIENTOS } from '../lib/estados.js';
import { abrirLogin, tokenActual, useSesion } from '../lib/sesion.js';

// Desde la portada se llega con «#/tienda?recinto=ID&evento=ID»: el visor abre directo en ese evento.
function preseleccion() {
  const q = new URLSearchParams((window.location.hash.split('?')[1]) || '');
  const n = (k) => (Number.isInteger(Number(q.get(k))) && Number(q.get(k)) > 0 ? Number(q.get(k)) : null);
  return { recinto: n('recinto'), evento: n('evento') };
}

/**
 * Datos del visor: catálogo físico (se descarga UNA vez por recinto), disponibilidad de la fecha elegida
 * (lo único que se pide al cambiar de fecha), tiempo real por Socket.io y reservas de esta sesión.
 */
export function useEstadio() {
  const [recintos, setRecintos] = useState([]);
  const [ubicacionId, setUbicacionId] = useState(null);
  const [fechas, setFechas] = useState([]);
  const [eventoId, setEventoId] = useState(null);
  const [catalogo, setCatalogo] = useState(null);
  const [disp, setDisp] = useState(null);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [version, setVersion] = useState(0);          // sube cada vez que cambia el estado de algún asiento
  const [mias, setMias] = useState(() => new Map());  // idx -> expiraEn (ISO)
  const [compra, setCompra] = useState(null);         // resultado de la última compra
  const sesion = useSesion();
  const pre = useRef(preseleccion());                  // se usa una sola vez, al abrir

  // Almacenes mutables (no provocan render por sí solos; el render lo dispara `version`).
  const [estadoRef] = useState(() => ({ current: null }));   // Uint8Array alineado con el catálogo
  const [invToIdx] = useState(() => ({ current: new Map() }));
  const [miasRef] = useState(() => ({ current: mias }));
  const [eventoRef] = useState(() => ({ current: null }));
  const [extras] = useState(() => ({ current: { n: 0, info: [] } })); // unidades de zonas y palcos (índices desde n)
  useEffect(() => { miasRef.current = mias; }, [mias, miasRef]);
  useEffect(() => { eventoRef.current = eventoId; }, [eventoId, eventoRef]);

  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const avisar = useCallback((texto) => { setAviso(texto); setTimeout(() => setAviso((a) => (a === texto ? null : a)), 4500); }, []);

  // 1a) Lista de recintos; arranca en el primero que tenga modelo 3D
  useEffect(() => {
    let vivo = true;
    api.recintos().then((lista) => {
      if (!vivo) return;
      setRecintos(lista);
      const inicial = lista.find((r) => r.id === pre.current.recinto) || lista.find((r) => r.tiene3D) || lista[0];
      if (!inicial) throw new Error('No hay recintos registrados');
      setUbicacionId(inicial.id);
    }).catch((e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, []);

  // 1b) Al elegir recinto: sus fechas y su catálogo físico (una descarga por recinto; el .glb lo trae el visor)
  const sinModelo = ubicacionId != null && recintos.length > 0 && !recintos.find((r) => r.id === ubicacionId)?.tiene3D;
  useEffect(() => {
    if (ubicacionId == null) return undefined;
    let vivo = true;
    setCatalogo(null); setDisp(null); setEventoId(null); setFechas([]); setMias(new Map());
    estadoRef.current = null;
    (async () => {
      try {
        const lista = await api.fechas(ubicacionId);
        if (!vivo) return;
        setFechas(lista);
        if (sinModelo) return;
        const cat = await api.catalogo(ubicacionId);
        if (!vivo) return;
        setCatalogo(cat);
        const pedido = lista.find((f) => f.id === pre.current.evento);
        pre.current = { recinto: null, evento: null };
        setEventoId((pedido ?? lista[0])?.id ?? null);
      } catch (e) { if (vivo) setError(e.message); }
    })();
    return () => { vivo = false; };
  }, [ubicacionId, sinModelo, estadoRef]);

  // Tras crear un evento: recarga las fechas del recinto y se posiciona en la nueva
  const recargarFechas = useCallback(async (seleccionar) => {
    const lista = await api.fechas(ubicacionId);
    setFechas(lista);
    if (seleccionar != null) setEventoId(seleccionar);
    const rs = await api.recintos(); setRecintos(rs);
  }, [ubicacionId]);

  // 2) Disponibilidad de la fecha elegida: solo estados y precios, sin recargar el modelo 3D
  const cargarDisponibilidad = useCallback(async (id, cat) => {
    const d = await api.disponibilidad(id);
    const n = cat.asientos.id.length;
    const mapa = new Map();
    d.inventarioId.forEach((inv, i) => mapa.set(inv, i));
    // Zonas de cancha y palcos del evento: sus unidades siguen a las sillas del catálogo en los mismos arreglos
    const info = [];
    (d.areas ?? []).forEach((a, ai) => a.inventarioId.forEach((inv, u) => {
      mapa.set(inv, n + info.length);
      info.push({ area: ai, u, nombre: a.nombre, tipo: a.tipo, inv, etiqueta: a.etiquetas?.[u] ?? (a.tipo === 'PALCO' ? `Puesto ${u + 1}` : `Entrada ${u + 1}`) });
    }));
    extras.current = { n, info };
    const estado = new Uint8Array(n + info.length);
    for (const [nombre, ids] of Object.entries(d.noDisponibles)) for (const inv of ids) { const i = mapa.get(inv); if (i !== undefined) estado[i] = CODIGO[nombre]; }
    const ocultos = new Set(d.sectoresOcultos);
    for (let i = 0; i < n; i++) if (ocultos.has(cat.asientos.sectorId[i])) estado[i] = E.OCULTO;
    estadoRef.current = estado;
    invToIdx.current = mapa;
    const nuevas = new Map();
    for (const r of d.misReservas) { const i = mapa.get(r.id); if (i !== undefined) nuevas.set(i, r.expiraEn); }
    setMias(nuevas);
    setDisp(d);
    bump();
  }, [bump, estadoRef, invToIdx, extras]);

  useEffect(() => {
    if (!catalogo || eventoId == null) return;
    let vivo = true;
    cargarDisponibilidad(eventoId, catalogo).catch((e) => vivo && setError(e.message));
    return () => { vivo = false; };
    // al iniciar o cerrar sesión se recargan las reservas, que pertenecen a la cuenta
  }, [catalogo, eventoId, cargarDisponibilidad, sesion]);

  const cargando = eventoId != null && disp?.evento?.id !== eventoId;

  // 3) Tiempo real
  useEffect(() => {
    if (eventoId == null) return undefined;
    const socket = io({ transports: ['websocket', 'polling'] });
    socket.on('connect', () => socket.emit('evento:unirse', eventoId));
    socket.on('asiento:actualizado', ({ eventoId: ev, cambios }) => {
      if (ev !== eventoRef.current || !estadoRef.current) return;
      let hubo = false;
      let perdidas = 0;
      const nuevas = new Map(miasRef.current);
      for (const c of cambios) {
        const i = invToIdx.current.get(c.id);
        if (i === undefined) continue;
        const nuevo = CODIGO[c.estado] ?? E.LIBRE;
        if (nuevas.has(i) && nuevo === E.RESERVADO) { nuevas.set(i, c.expiraEn ?? nuevas.get(i)); continue; }  // sigue siendo mía
        if (nuevas.has(i)) { nuevas.delete(i); if (nuevo !== E.VENDIDO) perdidas++; }                          // expiró / me la quitaron
        if (estadoRef.current[i] !== nuevo) { estadoRef.current[i] = nuevo; hubo = true; }
      }
      if (nuevas.size !== miasRef.current.size) setMias(nuevas);
      if (perdidas) avisar('Tu reserva expiró y los puestos volvieron a estar disponibles.');
      if (hubo) bump();
    });
    return () => { socket.emit('evento:salir', eventoId); socket.close(); };
  }, [eventoId, bump, avisar, estadoRef, eventoRef, invToIdx, miasRef]);

  // Precios por asiento (según la sección de esa fecha) y conteo por sector
  const precio = useMemo(() => {
    if (!catalogo || !disp) return null;
    const porSector = new Map(disp.secciones.map((s) => [s.sectorId, s.precio]));
    const n = catalogo.asientos.sectorId.length;
    const out = new Float32Array(n + (extras.current.info.length));
    for (let i = 0; i < n; i++) out[i] = porSector.get(catalogo.asientos.sectorId[i]) ?? 0;
    let k = n;
    for (const a of disp.areas ?? []) for (let u = 0; u < a.inventarioId.length; u++) out[k++] = a.precio;
    return out;
  }, [catalogo, disp, extras]);

  const resumenSectores = useMemo(() => {
    if (!catalogo || !estadoRef.current) return new Map();
    const m = new Map();
    const a = catalogo.asientos;
    for (let i = 0; i < a.id.length; i++) {
      const r = m.get(a.sectorId[i]) || { libres: 0, total: 0, vendibles: 0, desde: Infinity };
      r.total++;
      if (estadoRef.current[i] !== E.OCULTO) r.vendibles++;
      if (estadoRef.current[i] === E.LIBRE) { r.libres++; r.desde = Math.min(r.desde, precio?.[i] ?? Infinity); }
      m.set(a.sectorId[i], r);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogo, precio, version]);

  // Localidades (tribunas) sin un solo puesto libre, ignorando los sectores ocultos por la tarima
  const tribunasAgotadas = useMemo(() => {
    const t = new Map();
    for (const s of catalogo?.sectores ?? []) {
      const r = resumenSectores.get(s.id); if (!r) continue;
      const x = t.get(s.tribuna) || { libres: 0, vendibles: 0 };
      x.libres += r.libres; x.vendibles += r.vendibles; t.set(s.tribuna, x);
    }
    return new Set([...t].filter(([, x]) => x.vendibles > 0 && x.libres === 0).map(([k]) => k));
  }, [catalogo, resumenSectores]);

  // 4) Acciones del usuario
  // Id de inventario de un índice (sillas del catálogo o unidades de zonas/palcos)
  const invDe = useCallback((idx) => (idx < extras.current.n ? disp.inventarioId[idx] : extras.current.info[idx - extras.current.n].inv), [disp, extras]);

  const reservar = useCallback(async (idxs) => {
    if (!idxs.length) return;
    if (!tokenActual()) return abrirLogin('Inicia sesión para reservar tus puestos. Mientras tanto puedes seguir explorando el estadio.');
    // el tope por compra no cuenta los puestos de palco: un palco se puede llevar completo
    const cuenta = (i) => (i >= extras.current.n && extras.current.info[i - extras.current.n]?.tipo === 'PALCO' ? 0 : 1);
    const actuales = [...miasRef.current.keys()].reduce((t, i) => t + cuenta(i), 0);
    if (actuales + idxs.reduce((t, i) => t + cuenta(i), 0) > MAX_ASIENTOS) return avisar(`Máximo ${MAX_ASIENTOS} puestos por compra (sin contar palcos)`);
    try {
      const r = await api.reservar(eventoId, idxs.map(invDe));
      setMias((m) => { const nm = new Map(m); idxs.forEach((i) => nm.set(i, r.expiraEn)); return nm; });
      idxs.forEach((i) => { estadoRef.current[i] = E.RESERVADO; });
      bump();
    } catch (e) {
      avisar(e.status === 409 ? 'Ese puesto acaba de ser tomado por otra persona.' : e.message);
      cargarDisponibilidad(eventoId, catalogo).catch(() => {});
    }
  }, [eventoId, catalogo, invDe, bump, avisar, cargarDisponibilidad, estadoRef, miasRef, extras]);
  const seleccionar = useCallback((idx) => reservar([idx]), [reservar]);

  const liberar = useCallback(async (idx) => {
    try {
      await api.liberar(eventoId, [invDe(idx)]);
      setMias((m) => { const n = new Map(m); n.delete(idx); return n; });
      estadoRef.current[idx] = E.LIBRE;
      bump();
    } catch (e) { avisar(e.message); }
  }, [eventoId, invDe, bump, avisar, estadoRef]);

  const comprar = useCallback(async (cliente) => {
    const r = await api.comprar(eventoId, cliente);
    setCompra(r);
    setMias(new Map());
    await cargarDisponibilidad(eventoId, catalogo);
    return r;
  }, [eventoId, catalogo, cargarDisponibilidad]);

  const vencida = useCallback(() => {
    setMias(new Map());
    cargarDisponibilidad(eventoId, catalogo).catch(() => {});
    avisar('Tu reserva expiró y los puestos volvieron a estar disponibles.');
  }, [eventoId, catalogo, cargarDisponibilidad, avisar]);

  return {
    recintos, ubicacionId, setUbicacionId, sinModelo, recargarFechas, fechas, eventoId, setEventoId, catalogo, disp, precio, estado: estadoRef, version, cargando, error, aviso, avisar, tribunasAgotadas,
    mias, resumenSectores, seleccionar, reservar, liberar, extras, comprar, compra, limpiarCompra: () => setCompra(null), vencida, invToIdx,
  };
}
