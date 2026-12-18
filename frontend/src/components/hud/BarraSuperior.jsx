import { nombreTribuna } from '../../lib/estados.js';
import { BotonCuenta } from '../CuentaModal.jsx';
import { abrirLogin } from '../../lib/sesion.js';

const ETIQUETA = { PERSONALIZADO: 'Concierto', FUTBOL_360: 'Fútbol', CONCIERTO_SUR: 'Concierto · tarima Sur', CONCIERTO_NORTE: 'Concierto · tarima Norte', CONCIERTO_CENTRO: 'Concierto · tarima central' };
const PRECIOS_MAX = [null, 60000, 100000, 150000, 250000];

export default function BarraSuperior({ recintos, ubicacionId, onUbicacion, fechas, eventoId, onFecha, nivel, onGeneral, onSector, tribunas, agotadas, filtro, onFiltro, cargando }) {
  const fmtFecha = (f) => `${f.nombre} · ${new Date(f.fechaInicio).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} · ${ETIQUETA[f.tipoEscenario] || f.tipoEscenario}`;
  const campo = 'rounded-lg border border-white/10 bg-slate-800/90 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-400';
  return (
    <header className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-slate-900/85 p-2.5 shadow-xl backdrop-blur">
      <select aria-label="Recinto" value={ubicacionId ?? ''} onChange={(e) => onUbicacion(Number(e.target.value))} className={`${campo} max-w-[16rem] font-medium`}>
        {recintos.map((r) => <option key={r.id} value={r.id}>{r.nombre} · {r.ciudad}{r.tiene3D ? '' : ' (3D pendiente)'}</option>)}
      </select>
      <select aria-label="Fecha o función" value={eventoId ?? ''} onChange={(e) => onFecha(Number(e.target.value))} className={`${campo} max-w-[22rem] font-medium`}>
        {!fechas.length && <option value="">Sin eventos publicados</option>}
        {fechas.map((f) => <option key={f.id} value={f.id}>{fmtFecha(f)}</option>)}
      </select>
      <a href="#/" className={`${campo} text-slate-300 hover:bg-slate-700`}>← Eventos</a>
      {cargando && <span className="text-xs text-slate-400">Cargando fecha…</span>}
      <span className="mx-1 h-6 w-px bg-white/10" />
      <button type="button" onClick={onGeneral} disabled={nivel === 'general'} className={`${campo} hover:bg-slate-700 disabled:opacity-40`}>Vista general</button>
      {(nivel === 'pov') && <button type="button" onClick={onSector} className={`${campo} hover:bg-slate-700`}>Volver al sector</button>}
      <span className="mx-1 h-6 w-px bg-white/10" />
      <select aria-label="Filtrar por localidad" value={filtro.tribuna ?? ''} onChange={(e) => onFiltro({ ...filtro, tribuna: e.target.value || null })} className={campo}>
        <option value="">Todas las localidades</option>
        {tribunas.map((t) => <option key={t} value={t}>{nombreTribuna(t)}{agotadas?.has(t) ? ' · AGOTADA' : ''}</option>)}
      </select>
      <select aria-label="Filtrar por precio" value={filtro.precioMax ?? ''} onChange={(e) => onFiltro({ ...filtro, precioMax: e.target.value ? Number(e.target.value) : null })} className={campo}>
        {PRECIOS_MAX.map((p) => <option key={p ?? 'x'} value={p ?? ''}>{p ? `Hasta $${p.toLocaleString('es-CO')}` : 'Cualquier precio'}</option>)}
      </select>
      <span className="ml-auto"><BotonCuenta onIngresar={() => abrirLogin()} /></span>
    </header>
  );
}
