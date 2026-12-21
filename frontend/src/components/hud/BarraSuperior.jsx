import { useState } from 'react';
import { nombreTribuna } from '../../lib/estados.js';
import { BotonCuenta } from '../CuentaModal.jsx';
import { abrirLogin } from '../../lib/sesion.js';

const ETIQUETA = { PERSONALIZADO: 'Concierto', FUTBOL_360: 'Fútbol', CONCIERTO_SUR: 'Concierto · tarima Sur', CONCIERTO_NORTE: 'Concierto · tarima Norte', CONCIERTO_CENTRO: 'Concierto · tarima central' };
const PRECIOS_MAX = [null, 60000, 100000, 150000, 250000];

/**
 * Barra superior de la tienda. En pantallas grandes muestra todos los controles; en el celular deja solo lo esencial
 * (volver, fecha, filtros y cuenta) y el resto se despliega con «Filtros», para no tapar el estadio.
 */
export default function BarraSuperior({ recintos, ubicacionId, onUbicacion, fechas, eventoId, onFecha, nivel, onGeneral, onSector, tribunas, agotadas, filtro, onFiltro, cargando }) {
  const [filtros, setFiltros] = useState(false);
  const fmtFecha = (f) => `${f.nombre} · ${new Date(f.fechaInicio).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} · ${ETIQUETA[f.tipoEscenario] || f.tipoEscenario}`;
  const campo = 'rounded-lg border border-white/10 bg-slate-800/90 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-400';
  // Controles secundarios: ocultos en el celular hasta pulsar «Filtros», y en una fila propia debajo
  const extra = `${filtros ? 'block' : 'hidden'} order-last md:order-none md:block`;
  const activos = (filtro.tribuna ? 1 : 0) + (filtro.precioMax ? 1 : 0);
  return (
    <header className="pointer-events-auto flex w-full flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-slate-900/90 p-2 shadow-xl backdrop-blur md:w-auto md:p-2.5">
      <a href="#/" aria-label="Volver a los eventos" className={`${campo} order-1 grid h-9 place-items-center whitespace-nowrap px-3 text-slate-300 hover:bg-slate-700 md:order-none md:h-auto`}>← <span className="ml-1 hidden md:inline">Eventos</span></a>
      <select aria-label="Recinto" value={ubicacionId ?? ''} onChange={(e) => onUbicacion(Number(e.target.value))} className={`${campo} ${extra} w-full font-medium md:w-auto md:max-w-[16rem]`}>
        {recintos.map((r) => <option key={r.id} value={r.id}>{r.nombre} · {r.ciudad}{r.tiene3D ? '' : ' (3D pendiente)'}</option>)}
      </select>
      <select aria-label="Fecha o función" value={eventoId ?? ''} onChange={(e) => onFecha(Number(e.target.value))} className={`${campo} order-2 h-9 min-w-0 flex-1 truncate font-medium md:order-none md:h-auto md:max-w-[22rem] md:flex-none`}>
        {!fechas.length && <option value="">Sin eventos publicados</option>}
        {fechas.map((f) => <option key={f.id} value={f.id}>{fmtFecha(f)}</option>)}
      </select>
      <button type="button" aria-expanded={filtros} onClick={() => setFiltros((f) => !f)} className={`${campo} order-3 h-9 shrink-0 hover:bg-slate-700 md:hidden`}>
        Filtros{activos ? ` · ${activos}` : ''} {filtros ? '▴' : '▾'}
      </button>
      {cargando && <span className="order-last w-full text-xs text-slate-400 md:order-none md:w-auto">Cargando fecha…</span>}
      <span className={`mx-1 h-6 w-px bg-white/10 ${extra} md:order-none`} />
      <button type="button" onClick={onGeneral} disabled={nivel === 'general'} className={`${campo} ${extra} hover:bg-slate-700 disabled:opacity-40`}>Vista general</button>
      {(nivel === 'pov') && <button type="button" onClick={onSector} className={`${campo} ${extra} hover:bg-slate-700`}>Volver al sector</button>}
      <span className={`mx-1 h-6 w-px bg-white/10 ${extra} md:order-none`} />
      <select aria-label="Filtrar por localidad" value={filtro.tribuna ?? ''} onChange={(e) => onFiltro({ ...filtro, tribuna: e.target.value || null })} className={`${campo} ${extra}`}>
        <option value="">Todas las localidades</option>
        {tribunas.map((t) => <option key={t} value={t}>{nombreTribuna(t)}{agotadas?.has(t) ? ' · AGOTADA' : ''}</option>)}
      </select>
      <select aria-label="Filtrar por precio" value={filtro.precioMax ?? ''} onChange={(e) => onFiltro({ ...filtro, precioMax: e.target.value ? Number(e.target.value) : null })} className={`${campo} ${extra}`}>
        {PRECIOS_MAX.map((p) => <option key={p ?? 'x'} value={p ?? ''}>{p ? `Hasta $${p.toLocaleString('es-CO')}` : 'Cualquier precio'}</option>)}
      </select>
      <span className="order-4 ml-auto md:order-none"><BotonCuenta onIngresar={() => abrirLogin()} /></span>
    </header>
  );
}
