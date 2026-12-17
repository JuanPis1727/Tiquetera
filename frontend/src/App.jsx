import { useCallback, useMemo, useRef, useState } from 'react';
import VisorEstadio3D from './components/visor3d/VisorEstadio3D.jsx';
import BarraSuperior from './components/hud/BarraSuperior.jsx';
import ResumenCompra from './components/hud/ResumenCompra.jsx';
import ChatConcierge from './components/hud/ChatConcierge.jsx';
import AsistenteEvento from './components/evento/AsistenteEvento.jsx';
import { useEstadio } from './hooks/useEstadio.js';
import { useDebounced } from './lib/useDebounced.js';
import { dispBorrador } from './lib/escenario.js';
import { cop, E, nombreTribuna } from './lib/estados.js';

const VACIO = new Set();
const MIAS_VACIO = new Map();

export default function App() {
  const d = useEstadio();
  const { estado, mias, invToIdx } = d;
  const visor = useRef(null);
  const [nivel, setNivel] = useState('general');
  const [sectorActual, setSectorActual] = useState(null);
  const [puesto, setPuesto] = useState(null);          // idx del puesto que se está mirando en POV
  const [hover, setHover] = useState(null);            // { sectorId, x, y }
  const [filtro, setFiltro] = useState({ tribuna: null, precioMax: null });
  const [destacados, setDestacados] = useState(VACIO); // puestos recomendados por el asistente
  const [creando, setCreando] = useState(false);       // asistente "Nuevo evento" abierto
  const [borrador, setBorrador] = useState(null);      // { tarima, ocultos } que el asistente está configurando

  const cambiarNivel = useCallback((n, sectorId) => {
    setNivel(n); setSectorActual(sectorId);
    if (n !== 'pov') setPuesto(null);
  }, []);

  const alSector = useCallback((sectorId) => visor.current?.sector(sectorId), []);
  const alPuesto = useCallback((idx) => {
    if (estado.current?.[idx] === E.LIBRE || mias.has(idx)) { setPuesto(idx); visor.current?.puesto(idx); }
  }, [estado, mias]);

  const tribunas = useMemo(() => (d.catalogo ? [...new Set(d.catalogo.sectores.map((s) => s.tribuna))] : []), [d.catalogo]);
  const sectorPorId = useMemo(() => new Map((d.catalogo?.sectores ?? []).map((s) => [s.id, s])), [d.catalogo]);

  const alAcciones = useCallback((acciones) => {
    for (const ac of acciones) {
      if (ac.tipo !== 'volar_a_asientos') continue;
      const idxs = ac.asientoIds.map((id) => invToIdx.current.get(id)).filter((i) => i !== undefined);
      if (!idxs.length) continue;
      setDestacados(new Set(idxs));
      visor.current?.grupo(idxs);
    }
  }, [invToIdx]);

  // Vista previa del evento que se está creando: todo disponible salvo lo oculto por la tarima.
  // Con retraso para no recolocar 45.000 sillas en cada fotograma de un arrastre.
  const borradorLento = useDebounced(borrador, 150);
  const vistaBorrador = useMemo(() => {
    if (!creando || !borradorLento || !d.catalogo) return null;
    const { tarima, ocultos } = borradorLento;
    const sectorId = d.catalogo.asientos.sectorId;
    const est = new Uint8Array(sectorId.length);
    for (let i = 0; i < sectorId.length; i++) if (ocultos.has(sectorId[i])) est[i] = E.OCULTO;
    const version = [...ocultos].reduce((h, x) => (h * 31 + x) | 0, 7) + 1;
    return { disp: dispBorrador(tarima, ocultos), estado: { current: est }, precio: new Float32Array(sectorId.length), version };
  }, [creando, borradorLento, d.catalogo]);

  const alCrearEvento = useCallback(async (id) => {
    await d.recargarFechas(id);
    setCreando(false);
    setNivel('general');
    visor.current?.general();
  }, [d]);

  if (d.error) return <Pantalla titulo="No se pudo cargar el estadio" texto={d.error} />;
  if (!d.recintos.length) return <Pantalla titulo="Cargando recintos…" texto="Consultando los estadios disponibles." />;

  const vista = vistaBorrador ?? (d.catalogo && d.disp ? { disp: d.disp, estado: d.estado, precio: d.precio, version: d.version } : null);
  const info = hover && !creando ? { s: sectorPorId.get(hover.sectorId), r: d.resumenSectores.get(hover.sectorId) } : null;
  const seleccionado = puesto != null && !creando;
  const esMio = seleccionado && d.mias.has(puesto);
  const a = d.catalogo?.asientos;
  const recinto = d.recintos.find((r) => r.id === d.ubicacionId);
  const mensaje = !vista && (d.sinModelo
    ? [`«${recinto?.nombre}» aún no tiene modelo 3D`, 'Se agrega con el importador de recintos. Mientras tanto elige otro recinto.']
    : d.catalogo && !d.fechas.length && !creando
      ? ['Este recinto no tiene eventos publicados', 'Crea uno con el botón «+ Evento».']
      : ['Cargando estadio…', 'Descargando el modelo 3D y la disponibilidad.']);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="absolute inset-0">
        {vista ? (
          <VisorEstadio3D
            key={d.ubicacionId}
            ref={visor}
            glbUrl={d.catalogo.recinto.modeloGlbUrl}
            catalogo={d.catalogo} disp={vista.disp} estado={vista.estado} version={vista.version} precio={vista.precio}
            mias={creando ? MIAS_VACIO : d.mias} modoColor="real" filtro={filtro} destacados={destacados} nivel={nivel}
            onNivel={cambiarNivel} onSector={alSector} onHoverSector={setHover} onSeat={creando ? undefined : alPuesto}
          />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center"><div><h1 className="text-xl font-semibold">{mensaje[0]}</h1><p className="mt-2 text-slate-400">{mensaje[1]}</p></div></div>
        )}
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <BarraSuperior recintos={d.recintos} ubicacionId={d.ubicacionId} onUbicacion={(id) => { setNivel("general"); setPuesto(null); d.setUbicacionId(id); }}
            onEvento={() => { setCreando((c) => !c); setPuesto(null); }} creando={creando}
            fechas={d.fechas} eventoId={d.eventoId} onFecha={d.setEventoId} nivel={nivel}
            onGeneral={() => { setDestacados(VACIO); visor.current?.general(); }}
            onSector={() => sectorActual != null && visor.current?.sector(sectorActual)}
            tribunas={tribunas} filtro={filtro} onFiltro={setFiltro} cargando={d.cargando} />
          {!creando && d.catalogo && d.disp && (
            <ResumenCompra catalogo={d.catalogo} precio={d.precio} mias={d.mias} onQuitar={d.liberar} onVolar={alPuesto}
              onVence={d.vencida} onComprar={d.comprar} compra={d.compra} onCerrarCompra={d.limpiarCompra} />
          )}
        </div>

        {!creando && (
          <div className="flex items-end justify-between gap-3">
            {seleccionado ? (
              <div className="pointer-events-auto rounded-2xl border border-white/10 bg-slate-900/90 p-4 shadow-xl backdrop-blur">
                <div className="text-xs uppercase tracking-wide text-slate-400">Vista desde tu puesto</div>
                <div className="font-semibold">{nombreTribuna(sectorPorId.get(a.sectorId[puesto])?.tribuna)} · Sector {sectorPorId.get(a.sectorId[puesto])?.numeroSector}</div>
                <div className="text-sm text-slate-300">Fila {a.fila[puesto]} · Puesto {a.numero[puesto]} · {cop(d.precio[puesto])}</div>
                <div className="mt-2 text-xs text-slate-400">Arrastra para mirar a tu alrededor (180°).</div>
                <button type="button" onClick={() => (esMio ? d.liberar(puesto) : d.seleccionar(puesto))}
                  className={`mt-3 w-full rounded-xl py-2 font-semibold ${esMio ? 'bg-white/10 hover:bg-white/20' : 'bg-amber-500 text-slate-950 hover:bg-amber-400'}`}>
                  {esMio ? 'Quitar de mi selección' : 'Seleccionar este puesto'}
                </button>
              </div>
            ) : <div />}
            {d.disp && <ChatConcierge eventoId={d.eventoId} camara={{ nivel, sectorId: sectorActual, asientoId: seleccionado ? d.disp.inventarioId[puesto] : null }} onAcciones={alAcciones} />}
          </div>
        )}
      </div>

      {creando && (
        <div className="pointer-events-none absolute bottom-3 left-3 top-28 flex">
          <AsistenteEvento recintos={d.recintos} ubicacionId={d.ubicacionId} onUbicacion={(id) => { setNivel('general'); d.setUbicacionId(id); }}
            catalogo={d.catalogo} sinModelo={d.sinModelo} onBorrador={setBorrador} onCerrar={() => setCreando(false)} onCreado={alCrearEvento} />
        </div>
      )}

      {info?.s && (
        <div className="pointer-events-none fixed z-20 rounded-xl border border-white/10 bg-slate-900/95 px-3 py-2 text-xs shadow-xl" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <div className="text-sm font-semibold">{nombreTribuna(info.s.tribuna)} · Sector {info.s.numeroSector}</div>
          <div className="text-slate-300">Desde {info.r && Number.isFinite(info.r.desde) ? cop(info.r.desde) : '—'}</div>
          <div className="text-slate-400">{info.r?.libres ?? 0} de {info.r?.total ?? 0} disponibles</div>
        </div>
      )}

      {d.aviso && <div role="status" className="pointer-events-none fixed left-1/2 top-24 z-40 -translate-x-1/2 rounded-xl bg-slate-800 px-4 py-2 text-sm shadow-xl ring-1 ring-white/10">{d.aviso}</div>}
    </div>
  );
}

function Pantalla({ titulo, texto }) {
  return (
    <div className="grid h-full place-items-center bg-slate-900 p-6 text-center">
      <div><h1 className="text-xl font-semibold">{titulo}</h1><p className="mt-2 text-slate-400">{texto}</p></div>
    </div>
  );
}
