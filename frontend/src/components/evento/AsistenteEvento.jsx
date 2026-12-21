import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { cop, nombreTribuna } from '../../lib/estados.js';
import { capacidadDe, chocaConTarima, geometriaSectores, presetTarima, sugerirOcultos } from '../../lib/escenario.js';
import MapaPlanta from './MapaPlanta.jsx';
import { MODELOS_TARIMA } from '../visor3d/TarimaModelos.jsx';

const campo = 'w-full rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400';
const etiqueta = 'mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400';
const PALETA = ['#ef4444', '#3b82f6', '#eab308', '#22c55e', '#ec4899', '#06b6d4', '#f97316', '#a855f7'];
const NUEVA = {
  ZONA_GENERAL: { etiqueta: 'Zona general', ancho: 30, fondo: 20, precio: 150000, capacidad: 500 },
  ZONA_NUMERADA: { etiqueta: 'Zona numerada', ancho: 24, fondo: 12, precio: 250000, filas: 4, columnas: 12 },
  PALCO: { etiqueta: 'Palco', ancho: 8, fondo: 6, precio: 400000, capacidad: 8 },
};
const areaValida = (a, otras, tarima) => !chocaConTarima(a, tarima) && a.nombre.trim().length >= 2 && Number(a.precio) >= 1000 && capacidadDe(a) > 0
  && Number(a.ancho) >= 2 && Number(a.fondo) >= 2 && otras.filter((b) => b.nombre.trim().toLowerCase() === a.nombre.trim().toLowerCase()).length === 1;
const PRESETS = [['SUR', 'Sur'], ['NORTE', 'Norte'], ['ORIENTAL', 'Oriental'], ['OCCIDENTAL', 'Occidental'], ['CENTRO', 'Centro']];

const fechaLocalMin = () => { const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };

/** Asistente para crear un evento: recinto → datos → tarima (conciertos) → precios por localidad → resumen. */
import SelectorFoto from './SelectorFoto.jsx';
import Autocompletar from './Autocompletar.jsx';
import { PAISES, ciudadesDe, departamentoDe, departamentosDe, norm } from '../../lib/geografia.js';

export default function AsistenteEvento({ clave, recintos, ubicacionId, onUbicacion, catalogo, sinModelo, onBorrador, registrarSeleccion, verDesde, onCerrar, onCreado }) {
  const [paso, setPaso] = useState(0);
  const [ubic, setUbic] = useState({ pais: 'Colombia', departamento: '', ciudad: '' }); // filtros de ubicación del paso «Recinto»
  const [datos, setDatos] = useState({ nombre: '', tipo: 'CONCIERTO', fecha: '', descripcion: '' });
  const [foto, setFoto] = useState(null);     // archivo de la portada (opcional)
  const [tarima, setTarima] = useState(null);
  const [manual, setManual] = useState(null); // null = sectores ocultos sugeridos; Set = ajustados a mano
  const [catPrevio, setCatPrevio] = useState(null);
  const [incluirAltas, setIncluirAltas] = useState(false);
  const [precios, setPrecios] = useState({});
  const [areas, setAreas] = useState([]);       // zonas de cancha y palcos (solo conciertos)
  const [selArea, setSelArea] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  const esConcierto = datos.tipo === 'CONCIERTO';
  const pasos = useMemo(() => (esConcierto ? ['Recinto', 'Evento', 'Tarima', 'Zonas', 'Precios', 'Resumen'] : ['Recinto', 'Evento', 'Precios', 'Resumen']), [esConcierto]);
  const actual = pasos[paso];

  const geo = useMemo(() => (catalogo ? geometriaSectores(catalogo) : new Map()), [catalogo]);

  // Cada recinto nuevo reinicia la tarima (preset Sur), los ocultos y los precios (plantilla del recinto)
  if (catalogo !== catPrevio) {
    setCatPrevio(catalogo);
    if (catalogo) {
      setTarima(presetTarima('SUR', catalogo.recinto.cancha));
      setManual(null);
      setAreas([]); setSelArea(null);
      const p = {};
      for (const s of catalogo.sectores) if (!(s.tribuna in p)) p[s.tribuna] = s.precioBase;
      setPrecios(p);
    }
  }
  const auto = manual === null;
  // Con la sugerencia activa, mover la tarima recalcula los sectores sin vista
  const ocultos = useMemo(() => manual ?? (catalogo && tarima ? sugerirOcultos(catalogo, tarima, { incluirAltas }) : new Set()), [manual, catalogo, tarima, incluirAltas]);

  // El visor 3D muestra el borrador en vivo
  useEffect(() => { onBorrador(catalogo ? { tarima: esConcierto ? tarima : null, ocultos: esConcierto ? ocultos : new Set(), areas: esConcierto ? areas : [], areaSel: selArea } : null); }, [catalogo, tarima, ocultos, esConcierto, areas, selArea, onBorrador]);
  useEffect(() => { registrarSeleccion?.((i) => { setSelArea(i); }); }, [registrarSeleccion]);

  const cambiar = (i, patch) => setAreas((l) => l.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const agregar = (tipo) => {
    const plantilla = NUEVA[tipo];
    const { etiqueta, ...campos } = plantilla;
    const mismas = areas.filter((a) => a.tipo === tipo).length;
    setAreas([...areas, { tipo, nombre: `${etiqueta} ${mismas + 1}`, color: PALETA[areas.length % PALETA.length], x: (areas.length % 3 - 1) * 12, z: tarima && tarima.z > 0 ? -6 : 6, giro: 0, ...campos }]);
    setSelArea(areas.length);
  };
  const quitar = (i) => { setAreas(areas.filter((_, j) => j !== i)); setSelArea(null); };
  useEffect(() => () => onBorrador(null), [onBorrador]);

  const localidades = useMemo(() => {
    if (!catalogo) return [];
    const m = new Map();
    for (const s of catalogo.sectores) {
      const r = m.get(s.tribuna) || { tribuna: s.tribuna, sectores: 0, aforo: 0, vendible: 0 };
      r.sectores++; r.aforo += s.capacidad;
      if (!(esConcierto && ocultos.has(s.id))) r.vendible += s.capacidad;
      m.set(s.tribuna, r);
    }
    return [...m.values()];
  }, [catalogo, ocultos, esConcierto]);
  const aforoAreas = areas.reduce((t, a) => t + capacidadDe(a), 0);
  const ingresoAreas = areas.reduce((t, a) => t + capacidadDe(a) * (Number(a.precio) || 0), 0);
  const vendible = localidades.reduce((t, l) => t + l.vendible, 0);
  const ingreso = localidades.reduce((t, l) => t + l.vendible * (Number(precios[l.tribuna]) || 0), 0) + ingresoAreas;

  const recinto = recintos.find((r) => r.id === ubicacionId);
  // La lista de estadios se acota en vivo con lo que se escribe (coincidencia parcial, sin tildes)
  // «Cartagena» debe encontrar «Cartagena de Indias» y al revés
  const coincide = (valor, dato) => !norm(valor) || norm(dato).includes(norm(valor)) || (!!norm(dato) && norm(valor).includes(norm(dato)));
  const visibles = recintos.filter((r) => coincide(ubic.pais, r.pais) && coincide(ubic.departamento, r.departamento) && coincide(ubic.ciudad, r.ciudad));
  const cambiarUbic = (campo) => (texto, elegido) => setUbic((u) => {
    const n = { ...u, [campo]: texto };
    if (campo === 'pais') { // al cambiar de país se descartan el departamento y la ciudad que ya no le corresponden
      if (!departamentosDe(texto).some((d) => norm(d) === norm(u.departamento))) n.departamento = '';
      if (!ciudadesDe(texto, '').some((c) => norm(c) === norm(u.ciudad))) n.ciudad = '';
    }
    if (campo === 'departamento' && !ciudadesDe(n.pais, texto).some((c) => norm(c) === norm(u.ciudad))) n.ciudad = '';
    if (campo === 'ciudad' && elegido && !n.departamento) n.departamento = departamentoDe(n.pais, texto) ?? '';
    return n;
  });

  const puedeAvanzar = () => {
    if (actual === 'Recinto') return !!catalogo && !sinModelo;
    if (actual === 'Evento') return datos.nombre.trim().length >= 3 && datos.fecha && new Date(datos.fecha) > new Date();
    if (actual === 'Zonas') return areas.every((a) => areaValida(a, areas, tarima));
    if (actual === 'Precios') return localidades.every((l) => Number(precios[l.tribuna]) >= 1000);
    return true;
  };

  const crear = async () => {
    setEnviando(true); setError(null);
    try {
      const r = await api.crearEvento({
        ubicacionId, nombre: datos.nombre.trim(), descripcion: datos.descripcion.trim() || null, fechaInicio: new Date(datos.fecha).toISOString(), tipo: datos.tipo,
        tarima: esConcierto ? tarima : undefined, sectoresOcultos: esConcierto ? [...ocultos] : [],
        areas: esConcierto ? areas.map((a) => ({ ...a, nombre: a.nombre.trim() })) : undefined,
        precios: localidades.map((l) => ({ tribuna: l.tribuna, precio: Number(precios[l.tribuna]) })),
      }, clave);
      if (foto) {
        try { await api.subirImagen(r.id, foto, clave); }
        catch (e) { window.alert(`El evento se creó, pero la foto no se pudo subir (${e.message}). Puedes cambiarla desde el panel, en la lista de eventos.`); }
      }
      onCreado(r.id);
    } catch (e) {
      setError(e.detalle?.length ? `${e.message}: ${e.detalle.map((d) => d.msg).join(', ')}` : e.message);
    } finally { setEnviando(false); }
  };

  const num = (k, min, max, paso1 = 1) => (
    <input type="number" className={campo} min={min} max={max} step={paso1} value={k === 'giro' ? Math.round((tarima[k] * 180) / Math.PI) : tarima[k]}
      onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setTarima({ ...tarima, [k]: k === 'giro' ? (v * Math.PI) / 180 : v }); }} />
  );
  const sectoresOcultos = [...ocultos].map((id) => geo.get(id)).filter(Boolean);

  return (
    <section className="pointer-events-auto flex w-full flex-col max-md:max-h-[68dvh] max-md:self-end md:max-h-full md:w-[30rem] md:max-w-[96vw] overflow-hidden rounded-2xl border border-white/10 bg-slate-900/95 shadow-2xl backdrop-blur" aria-label="Crear evento">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="text-sm font-semibold">Nuevo evento</h2>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="text-slate-400 hover:text-white">✕</button>
      </header>
      <ol className="flex gap-1 border-b border-white/10 px-4 py-2 text-[11px]">
        {pasos.map((p, i) => (
          <li key={p} className={`flex-1 rounded px-1 py-1 text-center ${i === paso ? 'bg-emerald-500/20 text-emerald-300' : i < paso ? 'text-slate-300' : 'text-slate-500'}`}>{i + 1}. {p}</li>
        ))}
      </ol>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {actual === 'Recinto' && (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Autocompletar etiqueta="País" valor={ubic.pais} onCambio={cambiarUbic('pais')} opciones={PAISES} placeholder="Colombia" />
              <Autocompletar etiqueta="Departamento" valor={ubic.departamento} onCambio={cambiarUbic('departamento')} opciones={departamentosDe(ubic.pais)} placeholder="Antioquia" />
              <Autocompletar etiqueta="Ciudad" valor={ubic.ciudad} onCambio={cambiarUbic('ciudad')} opciones={ciudadesDe(ubic.pais, ubic.departamento)} placeholder="Medellín" />
            </div>
            <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {visibles.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => { onUbicacion(r.id); setUbic({ pais: r.pais ?? ubic.pais, departamento: r.departamento ?? '', ciudad: r.ciudad ?? '' }); }}
                    className={`w-full rounded-lg border px-3 py-2 text-left ${r.id === ubicacionId ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                    <div className="font-medium">{r.nombre}</div>
                    <div className="text-xs text-slate-400">{[r.ciudad, r.departamento, r.pais].filter(Boolean).join(', ')}{r.capacidad ? ` · ${r.capacidad.toLocaleString('es-CO')} puestos` : ''} · {r.tiene3D ? `${r.eventos} evento(s)` : 'modelo 3D pendiente'}</div>
                  </button>
                </li>
              ))}
              {!visibles.length && <li className="py-3 text-slate-400">Aún no hay recintos en esa ubicación. Borra o cambia algún campo para ver los disponibles.</li>}
            </ul>
            {sinModelo && <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-300">«{recinto?.nombre}» aún no tiene modelo 3D, así que todavía no se pueden crear eventos ahí. Se agrega con el importador de recintos.</p>}
            {!sinModelo && !catalogo && <p className="text-xs text-slate-400">Cargando el modelo del recinto…</p>}
          </>
        )}

        {actual === 'Evento' && (
          <>
            <div><label className={etiqueta} htmlFor="ev-nombre">Nombre</label>
              <input id="ev-nombre" className={campo} maxLength={200} value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} placeholder="Ej.: Concierto aniversario" /></div>
            <div><span className={etiqueta}>Tipo de evento</span>
              <div className="grid grid-cols-2 gap-2">
                {[['CONCIERTO', 'Concierto'], ['FUTBOL', 'Partido de fútbol']].map(([v, t]) => (
                  <button key={v} type="button" onClick={() => setDatos({ ...datos, tipo: v })} className={`rounded-lg border px-3 py-2 ${datos.tipo === v ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>{t}</button>
                ))}
              </div></div>
            <div><label className={etiqueta} htmlFor="ev-fecha">Fecha y hora</label>
              <input id="ev-fecha" type="datetime-local" min={fechaLocalMin()} className={campo} value={datos.fecha} onChange={(e) => setDatos({ ...datos, fecha: e.target.value })} /></div>
            <div><span className={etiqueta}>Foto de la cartelera (opcional)</span><SelectorFoto archivo={foto} onArchivo={setFoto} /></div>
            <div><label className={etiqueta} htmlFor="ev-desc">Descripción (opcional)</label>
              <textarea id="ev-desc" rows={2} maxLength={1000} className={campo} value={datos.descripcion} onChange={(e) => setDatos({ ...datos, descripcion: e.target.value })} /></div>
          </>
        )}

        {actual === 'Tarima' && tarima && (
          <>
            <p className="text-xs text-slate-400">Arrastra la tarima en la planta; tira de las esquinas y los bordes para agrandarla, o del círculo verde para girarla. También puedes usar los valores. La vista 3D de fondo se actualiza al instante. Toca un sector para ocultarlo o mostrarlo.</p>
            <div>
              <span className={etiqueta}>Modelo de tarima</span>
              <div className="grid grid-cols-3 gap-2">
                {MODELOS_TARIMA.map((m) => (
                  <button key={m.id} type="button" title={m.descripcion} onClick={() => setTarima({ ...tarima, modelo: m.id })}
                    className={`rounded-lg border px-2 py-2 text-left text-xs ${(tarima.modelo || 'FESTIVAL') === m.id ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                    <div className="text-sm font-medium">{m.nombre}</div>
                    <div className="mt-0.5 line-clamp-3 text-[10px] leading-tight text-slate-400">{m.descripcion}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map(([k, t]) => <button key={k} type="button" onClick={() => { setTarima({ ...presetTarima(k, catalogo.recinto.cancha), modelo: tarima.modelo, pasarelaLargo: tarima.pasarelaLargo, pasarelaAncho: tarima.pasarelaAncho, islaAncho: tarima.islaAncho, islaFondo: tarima.islaFondo }); setManual(null); }} className="rounded-md bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20">{t}</button>)}
            </div>
            <MapaPlanta catalogo={catalogo} tarima={tarima} ocultos={ocultos} onTarima={setTarima}
              onToggleSector={(id) => { const n = new Set(ocultos); if (n.has(id)) n.delete(id); else n.add(id); setManual(n); }} />
            <div className="grid grid-cols-3 gap-2">
              <div><label className={etiqueta}>Ancho (m)</label>{num('ancho', 2, 120)}</div>
              <div><label className={etiqueta}>Fondo (m)</label>{num('fondo', 2, 80)}</div>
              <div><label className={etiqueta}>Alto (m)</label>{num('alto', 0, 30, 0.5)}</div>
              <div><label className={etiqueta}>Giro (°)</label>{num('giro', -360, 360, 5)}</div>
              <div><label className={etiqueta}>Posición X</label>{num('x', -200, 200, 0.5)}</div>
              <div><label className={etiqueta}>Posición Z</label>{num('z', -200, 200, 0.5)}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={(tarima.pasarelaLargo || 0) > 0}
                  onChange={(e) => setTarima(e.target.checked ? { ...tarima, pasarelaLargo: 30, pasarelaAncho: 4 } : { ...tarima, pasarelaLargo: 0, pasarelaAncho: 0, islaAncho: 0, islaFondo: 0 })} />
                Pasarela hacia el centro de la cancha
              </label>
              {(tarima.pasarelaLargo || 0) > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Campo etiqueta="Largo pasarela (m)" valor={tarima.pasarelaLargo} min={1} max={80} onChange={(v) => setTarima({ ...tarima, pasarelaLargo: v })} />
                  <Campo etiqueta="Ancho pasarela (m)" valor={tarima.pasarelaAncho} min={1} max={20} step={0.5} onChange={(v) => setTarima({ ...tarima, pasarelaAncho: v })} />
                  <label className="col-span-2 flex items-center gap-2 text-xs text-slate-300">
                    <input type="checkbox" checked={(tarima.islaAncho || 0) > 0} onChange={(e) => setTarima(e.target.checked ? { ...tarima, islaAncho: 12, islaFondo: 8 } : { ...tarima, islaAncho: 0, islaFondo: 0 })} />
                    Isla (escenario B) al final de la pasarela
                  </label>
                  {(tarima.islaAncho || 0) > 0 && <>
                    <Campo etiqueta="Ancho isla (m)" valor={tarima.islaAncho} min={1} max={40} onChange={(v) => setTarima({ ...tarima, islaAncho: v })} />
                    <Campo etiqueta="Fondo isla (m)" valor={tarima.islaFondo} min={1} max={40} onChange={(v) => setTarima({ ...tarima, islaFondo: v })} />
                  </>}
                </div>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={incluirAltas} onChange={(e) => { setIncluirAltas(e.target.checked); setManual(null); }} /> Ocultar también las bandejas altas detrás de la tarima
            </label>
            <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs">
              <span>{sectoresOcultos.length} sector(es) sin vista ocultos{auto ? ' (sugeridos)' : ' (ajustados a mano)'}</span>
              {!auto && <button type="button" className="text-emerald-300 hover:underline" onClick={() => setManual(null)}>Sugerir de nuevo</button>}
            </div>
          </>
        )}

        {actual === 'Zonas' && (
          <>
            <p className="text-xs text-slate-400">Dibuja zonas de cancha (de pie o con sillas numeradas) y palcos. Arrástralos en la planta, tira de sus esquinas y bordes para agrandarlos o del círculo verde para girarlos. Es opcional.</p>
            <MapaPlanta catalogo={catalogo} tarima={tarima} ocultos={ocultos} areas={areas} areaSel={selArea} onArea={setSelArea} onAreaMover={(i, x, z) => cambiar(i, { x, z })} onAreaCambio={cambiar} />
            <div className="flex flex-wrap gap-1">
              {Object.entries(NUEVA).map(([tipo, v]) => <button key={tipo} type="button" onClick={() => agregar(tipo)} className="rounded-md bg-emerald-500/20 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-500/30">+ {v.etiqueta}</button>)}
            </div>
            <ul className="space-y-1">
              {areas.map((a, i) => (
                <li key={i} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${i === selArea ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/10 bg-white/5'}`}>
                  <span className="h-3 w-3 rounded-sm" style={{ background: a.color }} />
                  <button type="button" className="flex-1 text-left" onClick={() => setSelArea(i)}>{a.nombre} <span className="text-xs text-slate-400">· {capacidadDe(a)} puestos · {cop(Number(a.precio) || 0)}</span></button>
                  {!areaValida(a, areas) && <span className="text-xs text-amber-300">revisar</span>}
                  <button type="button" aria-label={`Quitar ${a.nombre}`} onClick={() => quitar(i)} className="text-slate-400 hover:text-red-300">✕</button>
                </li>
              ))}
              {!areas.length && <li className="text-xs text-slate-500">Sin zonas ni palcos: toda la cancha queda libre.</li>}
            </ul>
            {areas[selArea] && <EditorArea choca={chocaConTarima(areas[selArea], tarima)} a={areas[selArea]} onChange={(patch) => cambiar(selArea, patch)} onVer={verDesde ? () => verDesde(selArea) : null} />}
          </>
        )}

        {actual === 'Precios' && (
          <>
            <p className="text-xs text-slate-400">Precio por puesto en cada localidad. Parte de la tarifa base del recinto.</p>
            <ul className="space-y-2">
              {localidades.map((l) => (
                <li key={l.tribuna} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
                  <div className="flex-1">
                    <div className="font-medium">{nombreTribuna(l.tribuna)}</div>
                    <div className="text-xs text-slate-400">{l.vendible.toLocaleString('es-CO')} de {l.aforo.toLocaleString('es-CO')} puestos a la venta</div>
                  </div>
                  <input aria-label={`Precio ${nombreTribuna(l.tribuna)}`} type="number" min={1000} step={1000} className={`${campo} w-32 text-right`} value={precios[l.tribuna] ?? ''}
                    onChange={(e) => setPrecios({ ...precios, [l.tribuna]: e.target.value })} />
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t border-white/10 pt-2 text-xs text-slate-300"><span>Aforo a la venta</span><span>{vendible.toLocaleString('es-CO')}</span></div>
            <div className="flex justify-between text-xs text-slate-300"><span>Ingreso potencial (todo vendido)</span><span>{cop(ingreso)}</span></div>
          </>
        )}

        {actual === 'Resumen' && (
          <>
            <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
              <dt className="text-slate-400">Recinto</dt><dd>{recinto?.nombre} · {recinto?.ciudad}</dd>
              <dt className="text-slate-400">Evento</dt><dd>{datos.nombre} ({esConcierto ? 'concierto' : 'fútbol'})</dd>
              <dt className="text-slate-400">Fecha</dt><dd>{datos.fecha && new Date(datos.fecha).toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short' })}</dd>
              {esConcierto && <><dt className="text-slate-400">Tarima</dt><dd>{tarima.ancho}×{tarima.fondo}×{tarima.alto} m en ({tarima.x}, {tarima.z})</dd></>}
              {areas.length > 0 && <><dt className="text-slate-400">Zonas y palcos</dt><dd>{areas.length} ({aforoAreas.toLocaleString('es-CO')} puestos)</dd></>}
              <dt className="text-slate-400">Aforo</dt><dd>{(vendible + aforoAreas).toLocaleString('es-CO')} puestos a la venta</dd>
              <dt className="text-slate-400">Ingreso pot.</dt><dd>{cop(ingreso)}</dd>
            </dl>
            {error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
          </>
        )}
      </div>

      <footer className="flex gap-2 border-t border-white/10 p-3">
        <button type="button" disabled={paso === 0} onClick={() => setPaso(paso - 1)} className="rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20 disabled:opacity-40">Atrás</button>
        <div className="flex-1" />
        {actual !== 'Resumen'
          ? <button type="button" disabled={!puedeAvanzar()} onClick={() => setPaso(paso + 1)} className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400">Siguiente</button>
          : <button type="button" disabled={enviando} onClick={crear} className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60">{enviando ? 'Creando…' : 'Crear evento'}</button>}
      </footer>
    </section>
  );
}

function Campo({ etiqueta, valor, onChange, min, max, step = 1, tipo = 'number' }) {
  return (
    <label className="block"><span className={etiqueta_}>{etiqueta}</span>
      <input type={tipo} className={campo} min={min} max={max} step={step} value={valor ?? ''} onChange={(e) => onChange(tipo === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} /></label>
  );
}
const etiqueta_ = etiqueta;

/** Propiedades de la zona o palco seleccionado. */
function EditorArea({ a, onChange, onVer, choca }) {
  return (
    <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
      <div className="col-span-2"><Campo etiqueta="Nombre" tipo="text" valor={a.nombre} onChange={(v) => onChange({ nombre: v })} /></div>
      <label className="block"><span className={etiqueta_}>Color</span><input type="color" value={a.color} onChange={(e) => onChange({ color: e.target.value })} className="h-9 w-full rounded-lg border border-white/10 bg-slate-800" /></label>
      <Campo etiqueta="Precio" valor={a.precio} min={1000} step={1000} onChange={(v) => onChange({ precio: v })} />
      {a.tipo === 'ZONA_NUMERADA'
        ? <><Campo etiqueta="Filas" valor={a.filas} min={1} max={26} onChange={(v) => onChange({ filas: v })} /><Campo etiqueta="Sillas por fila" valor={a.columnas} min={1} max={60} onChange={(v) => onChange({ columnas: v })} /></>
        : <Campo etiqueta={a.tipo === 'PALCO' ? 'Puestos del palco' : 'Aforo'} valor={a.capacidad} min={a.tipo === 'PALCO' ? 2 : 1} max={a.tipo === 'PALCO' ? 500 : 20000} onChange={(v) => onChange({ capacidad: v })} />}
            <Campo etiqueta="Ancho (m)" valor={a.ancho} min={2} max={200} onChange={(v) => onChange({ ancho: v })} />
      <Campo etiqueta="Fondo (m)" valor={a.fondo} min={2} max={200} onChange={(v) => onChange({ fondo: v })} />
      <Campo etiqueta="Giro (°)" valor={Math.round(((a.giro || 0) * 180) / Math.PI)} min={-360} max={360} step={5} onChange={(v) => onChange({ giro: ((Number(v) || 0) * Math.PI) / 180 })} />
      <Campo etiqueta="X" valor={a.x} step={0.5} onChange={(v) => onChange({ x: v })} />
      <Campo etiqueta="Z" valor={a.z} step={0.5} onChange={(v) => onChange({ z: v })} />
      {choca && <p className="col-span-3 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">Esta área se cruza con la tarima, la pasarela o la isla: las sillas que queden debajo no se verían. Muévela o hazla más pequeña para continuar.</p>}
      {onVer && <button type="button" onClick={onVer} className="col-span-3 rounded-lg bg-white/10 py-1.5 text-xs hover:bg-white/20">Ver el escenario desde aquí</button>}
    </div>
  );
}
