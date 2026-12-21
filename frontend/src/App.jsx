import { useCallback, useMemo, useRef, useState } from 'react';
import VisorEstadio3D from './components/visor3d/VisorEstadio3D.jsx';
import BarraSuperior from './components/hud/BarraSuperior.jsx';
import ResumenCompra from './components/hud/ResumenCompra.jsx';
import ChatConcierge from './components/hud/ChatConcierge.jsx';
import PanelArea from './components/hud/PanelArea.jsx';
import { useEstadio } from './hooks/useEstadio.js';
import { cop, E, MAX_ASIENTOS, nombreTribuna } from './lib/estados.js';

const VACIO = new Set();

export default function App() {
  const d = useEstadio();
  const { estado, mias, invToIdx } = d;
  const visor = useRef(null);
  const [nivel, setNivel] = useState('general');
  const [sectorActual, setSectorActual] = useState(null);
  const [puesto, setPuesto] = useState(null);          // idx del puesto que se está mirando en POV
  const [hoverSeat, setHoverSeat] = useState(null);       // { idx, x, y }: silla bajo el mouse en un sector
  const [hover, setHover] = useState(null);            // { sectorId, x, y }
  const [filtro, setFiltro] = useState({ tribuna: null, precioMax: null });
  const [destacados, setDestacados] = useState(VACIO); // puestos recomendados por el asistente
  const [areaSel, setAreaSel] = useState(null);        // zona de cancha o palco abierto

  const cambiarNivel = useCallback((n, sectorId) => {
    setNivel(n); setSectorActual(sectorId);
    if (n !== 'pov') setPuesto(null);
  }, []);

  const { seleccionar, liberar, extras, avisar, resumenSectores } = d;
  const catalogoAs = d.catalogo?.asientos, nCatSec = catalogoAs ? catalogoAs.id.length : 0;
  const alSector = useCallback((sectorId) => {
    const r = resumenSectores.get(sectorId);
    if (r && r.vendibles === 0) { avisar('Este sector no está a la venta en este evento: queda detrás de la tarima.'); return; }
    if (r && r.vendibles > 0 && r.libres === 0 && ![...mias.keys()].some((i) => i < nCatSec && catalogoAs.sectorId[i] === sectorId)) { avisar('Este sector está agotado: no quedan puestos disponibles.'); return; }
    visor.current?.sector(sectorId);
  }, [resumenSectores, avisar, mias, catalogoAs, nCatSec]);
  const alPuesto = useCallback((idx) => {
    if (idx >= extras.current.n) { // silla de una zona numerada: un toque la selecciona o la quita
      if (mias.has(idx)) liberar(idx); else if (estado.current?.[idx] === E.LIBRE) seleccionar(idx);
      const inf = extras.current.info[idx - extras.current.n];
      if (inf) { setAreaSel(inf.area); setPuesto(null); visor.current?.areaPOV(inf.area, inf.u); } // y se ve la tarima desde esa silla
      return;
    }
    if (estado.current?.[idx] === E.LIBRE || mias.has(idx)) { setPuesto(idx); visor.current?.puesto(idx); }
  }, [estado, mias, extras, seleccionar, liberar]);
  const alArea = useCallback((ai) => {
    const ar = d.disp?.areas?.[ai]; if (!ar) return;
    const ini = extras.current.n + d.disp.areas.slice(0, ai).reduce((t, x) => t + x.capacidad, 0);
    let hay = false; for (let u = 0; u < ar.capacidad && !hay; u++) hay = estado.current?.[ini + u] === E.LIBRE || mias.has(ini + u);
    if (!hay) { avisar(`${ar.nombre} está agotado: no quedan puestos disponibles.`); return; }
    setAreaSel(ai); setPuesto(null);
    visor.current?.areaPOV(ai); // la cámara se pone en la zona o el palco, mirando a la tarima
  }, [d.disp, extras, estado, mias, avisar]);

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

  if (d.error) return <Pantalla titulo="No se pudo cargar el estadio" texto={d.error} />;
  if (!d.recintos.length) return <Pantalla titulo="Cargando recintos…" texto="Consultando los estadios disponibles." />;

  const vista = (d.catalogo && d.disp ? { disp: d.disp, estado: d.estado, precio: d.precio, version: d.version } : null);
  const info = hover ? { s: sectorPorId.get(hover.sectorId), r: d.resumenSectores.get(hover.sectorId) } : null;
  const seleccionado = puesto != null;
  const esMio = seleccionado && d.mias.has(puesto);
  const a = d.catalogo?.asientos;
  const recinto = d.recintos.find((r) => r.id === d.ubicacionId);
  const areas = d.disp?.areas ?? [];
  const areaActual = areaSel != null ? areas[areaSel] : null;
  const nCat = a ? a.id.length : 0;
  const inicioArea = areaActual ? nCat + areas.slice(0, areaSel).reduce((t, x) => t + x.capacidad, 0) : 0;
  const unidadesArea = areaActual ? Array.from({ length: areaActual.capacidad }, (_, u) => inicioArea + u) : [];
  const libresArea = unidadesArea.filter((i) => estado.current?.[i] === E.LIBRE && !mias.has(i));
  const miosArea = unidadesArea.filter((i) => mias.has(i));
  const mensaje = !vista && (d.sinModelo
    ? [`«${recinto?.nombre}» aún no tiene modelo 3D`, 'Se agrega con el importador de recintos. Mientras tanto elige otro recinto.']
    : d.catalogo && !d.fechas.length 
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
            mias={d.mias} modoColor="real" filtro={filtro} destacados={destacados} nivel={nivel}
            onNivel={cambiarNivel} onSector={alSector} onHoverSector={setHover} onHoverSeat={setHoverSeat} sectorEnfoque={nivel === 'general' ? null : sectorActual} onSeat={alPuesto} onArea={alArea} areaSel={areaSel}
          />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center"><div><h1 className="text-xl font-semibold">{mensaje[0]}</h1><p className="mt-2 text-slate-400">{mensaje[1]}</p></div></div>
        )}
      </div>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2 md:p-3">
        <div className="flex flex-wrap items-start justify-between gap-2 md:gap-3">
          <BarraSuperior recintos={d.recintos} ubicacionId={d.ubicacionId} onUbicacion={(id) => { setNivel("general"); setPuesto(null); d.setUbicacionId(id); }}
            fechas={d.fechas} eventoId={d.eventoId} onFecha={(id) => { setAreaSel(null); d.setEventoId(id); }} nivel={nivel}
            onGeneral={() => { setDestacados(VACIO); visor.current?.general(); }}
            onSector={() => (sectorActual != null ? visor.current?.sector(sectorActual) : visor.current?.general())}
            tribunas={tribunas} agotadas={d.tribunasAgotadas} filtro={filtro} onFiltro={setFiltro} cargando={d.cargando} />
          {d.catalogo && d.disp && (
            <ResumenCompra extras={d.extras} catalogo={d.catalogo} precio={d.precio} mias={d.mias} onQuitar={d.liberar} onVolar={(i) => (i < nCat ? alPuesto(i) : alArea(d.extras.current.info[i - nCat].area))}
              onVence={d.vencida} onComprar={d.comprar} compra={d.compra} onCerrarCompra={d.limpiarCompra} />
          )}
        </div>

        {(
          <div className={`flex flex-col-reverse items-stretch gap-2 md:mb-0 md:flex-row md:items-end md:justify-between md:gap-3 ${d.mias.size ? 'mb-40' : 'mb-20'}`}>
            {seleccionado ? (
              <div className="pointer-events-auto w-full rounded-2xl border border-white/10 bg-slate-900/90 p-3 shadow-xl backdrop-blur md:w-auto md:p-4">
                <div className="text-xs uppercase tracking-wide text-slate-400">Vista desde tu puesto</div>
                <div className="font-semibold">{nombreTribuna(sectorPorId.get(a.sectorId[puesto])?.tribuna)} · Sector {sectorPorId.get(a.sectorId[puesto])?.numeroSector}</div>
                <div className="text-sm text-slate-300">Fila {a.fila[puesto]} · Puesto {a.numero[puesto]} · {cop(d.precio[puesto])}</div>
                <div className="mt-2 text-xs text-slate-400">Arrastra para mirar a tu alrededor (180°).</div>
                <button type="button" onClick={() => (esMio ? d.liberar(puesto) : d.seleccionar(puesto))}
                  className={`mt-3 w-full rounded-xl py-2 font-semibold ${esMio ? 'bg-white/10 hover:bg-white/20' : 'bg-amber-500 text-slate-950 hover:bg-amber-400'}`}>
                  {esMio ? 'Quitar de mi selección' : 'Seleccionar este puesto'}
                </button>
              </div>
            ) : areaActual ? (
              <PanelArea key={`${d.eventoId}-${areaSel}`} area={areaActual} libres={libresArea} mios={miosArea} maxPorCompra={areaActual.tipo === 'PALCO' ? Infinity : MAX_ASIENTOS - [...d.mias.keys()].filter((i) => !(i >= nCat && d.extras.current.info[i - nCat]?.tipo === 'PALCO')).length}
                onReservar={d.reservar} onQuitar={(ids) => ids.forEach((i) => d.liberar(i))} onCerrar={() => setAreaSel(null)} />
            ) : <div />}
            {d.disp && <ChatConcierge eventoId={d.eventoId} camara={{ nivel, sectorId: sectorActual, asientoId: seleccionado ? d.disp.inventarioId[puesto] : null }} onAcciones={alAcciones} />}
          </div>
        )}
      </div>

      {info?.s && !hoverSeat && (
        <div className="pointer-events-none fixed z-20 rounded-xl border border-white/10 bg-slate-900/95 px-3 py-2 text-xs shadow-xl" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <div className="text-sm font-semibold">{nombreTribuna(info.s.tribuna)} · Sector {info.s.numeroSector}</div>
          {info.r && info.r.vendibles === 0 && <div className="mt-0.5 inline-block rounded bg-slate-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">No disponible · tras la tarima</div>}
          {info.r && info.r.vendibles > 0 && info.r.libres === 0 && <div className="mt-0.5 inline-block rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Agotado</div>}
          <div className="text-slate-300">Desde {info.r && Number.isFinite(info.r.desde) ? cop(info.r.desde) : '—'}</div>
          <div className="text-slate-400">{info.r?.libres ?? 0} de {info.r?.total ?? 0} disponibles</div>
        </div>
      )}

      {hoverSeat && a && nivel === 'sector' && (
        <div className="pointer-events-none fixed z-20 rounded-xl border border-white/10 bg-slate-900/95 px-3 py-2 text-xs shadow-xl" style={{ left: hoverSeat.x + 14, top: hoverSeat.y + 14 }}>
          <div className="text-sm font-semibold">Fila {a.fila[hoverSeat.idx]} · Puesto {a.numero[hoverSeat.idx]}</div>
          <div className="text-slate-300">{cop(d.precio[hoverSeat.idx])}</div>
          <div className={estado.current?.[hoverSeat.idx] === E.LIBRE ? 'text-emerald-400' : 'text-slate-400'}>{d.mias.has(hoverSeat.idx) ? 'En tu selección' : estado.current?.[hoverSeat.idx] === E.LIBRE ? 'Disponible · toca para ver desde aquí' : 'No disponible'}</div>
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
