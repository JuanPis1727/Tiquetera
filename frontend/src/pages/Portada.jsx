import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Cabecera from '../components/Cabecera.jsx';
import EventoArte from '../components/EventoArte.jsx';
import { cop } from '../lib/estados.js';

// La hora del evento se guarda como hora local del recinto (sin zona): se muestra tal cual, sin convertirla.
const fmt = (f, o) => new Date(f).toLocaleDateString('es-CO', { ...o, timeZone: 'UTC' });
const hora = (f) => new Date(f).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
const mesDe = (f) => new Date(f).toISOString().slice(0, 7);
const CHIPS = [['todos', 'Todos'], ['FUTBOL', '⚽ Fútbol'], ['CONCIERTO', '🎵 Conciertos'], ['proximos', '⏳ Próximos 30 días']];

const Calendario = () => <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v4M13 2v4" strokeLinecap="round" /></svg>;
const Pin = () => <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M10 18s6-5.2 6-10a6 6 0 1 0-12 0c0 4.8 6 10 6 10Z" /><circle cx="10" cy="8" r="2.2" /></svg>;
const Cubo = () => <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M10 2 17 6v8l-7 4-7-4V6l7-4Zm0 8 7-4M10 10v8M10 10 3 6" strokeLinejoin="round" /></svg>;

/** Cartelera pública: cualquiera ve y navega los eventos; para reservar y comprar hace falta una cuenta. */
export default function Portada() {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');
  const [chip, setChip] = useState('todos');
  const [recinto, setRecinto] = useState('');
  const [mes, setMes] = useState('');
  const [limite, setLimite] = useState(0);   // hoy + 30 días, fijado al recibir los datos

  useEffect(() => {
    let vivo = true;
    const cargar = () => api.portada().then((l) => vivo && (setLista(l), setLimite(Date.now() + 30 * 864e5), setError(null))).catch((e) => vivo && setError(e.message));
    cargar();
    const t = setInterval(cargar, 30000);   // los puestos libres se actualizan solos
    return () => { vivo = false; clearInterval(t); };
  }, []);

  const recintos = useMemo(() => [...new Map((lista ?? []).map((e) => [e.recinto.id, e.recinto])).values()], [lista]);
  const meses = useMemo(() => [...new Set((lista ?? []).map((e) => mesDe(e.fechaInicio)))].sort(), [lista]);
  const visibles = useMemo(() => {
    return (lista ?? []).filter((e) => (chip === 'todos' || (chip === 'proximos' ? new Date(e.fechaInicio).getTime() <= limite : e.tipo === chip))
      && (!recinto || String(e.recinto.id) === recinto) && (!mes || mesDe(e.fechaInicio) === mes)
      && (!q || `${e.nombre} ${e.recinto.nombre} ${e.recinto.ciudad}`.toLowerCase().includes(q.toLowerCase())));
  }, [lista, q, chip, recinto, mes, limite]);
  const select = 'rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 outline-none transition focus:border-emerald-500';

  return (
    <div className="relative h-full overflow-y-auto bg-slate-50 text-slate-900">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[34rem] overflow-hidden" aria-hidden="true">
        <div className="absolute -left-32 -top-40 h-[32rem] w-[32rem] rounded-full bg-emerald-300/40 blur-[120px]" />
        <div className="absolute -right-24 top-10 h-[26rem] w-[26rem] rounded-full bg-sky-300/40 blur-[120px]" />
      </div>
      <Cabecera busqueda={q} onBuscar={setQ} />

      <section className="relative mx-auto max-w-7xl px-4 pb-6 pt-12 sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-700">⚡ Experiencia 3D interactiva</span>
        <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-slate-900 md:text-5xl">Explora eventos <span className="bg-gradient-to-r from-emerald-500 to-teal-600 bg-clip-text text-transparent">en 3D</span></h1>
        <p className="mt-3 max-w-2xl text-base text-slate-600">Mira el estadio desde tu silla antes de comprar. Elige tu puesto exacto y asegúralo en tiempo real.</p>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-6">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de evento">
            {CHIPS.map(([id, t]) => (
              <button key={id} type="button" aria-pressed={chip === id} onClick={() => setChip(id)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${chip === id ? 'border-emerald-600 bg-emerald-600 text-white shadow' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100'}`}>{t}</button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="md:hidden"><span className="sr-only">Buscar</span><input type="search" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} className={`${select} w-40`} /></label>
            <select aria-label="Recinto" value={recinto} onChange={(e) => setRecinto(e.target.value)} className={select}>
              <option value="">Todos los recintos</option>{recintos.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
            </select>
            <select aria-label="Mes" value={mes} onChange={(e) => setMes(e.target.value)} className={select}>
              <option value="">Cualquier fecha</option>{meses.map((m) => <option key={m} value={m}>{fmt(`${m}-15`, { month: 'long', year: 'numeric' })}</option>)}
            </select>
            <div className="flex rounded-full border border-slate-200 bg-white p-1 text-sm" role="group" aria-label="Vista">
              <span aria-current="true" className="rounded-full bg-emerald-600 px-3.5 py-1 font-semibold text-white">Tarjetas</span>
              <a href="#/tienda" className="rounded-full px-3.5 py-1 text-slate-600 hover:text-slate-900">Mapa</a>
            </div>
          </div>
        </div>
      </section>

      <main className="relative mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {!lista && !error && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Cargando eventos">
            {[0, 1, 2].map((i) => (
              <div key={i} className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="h-48 bg-slate-200" /><div className="space-y-3 p-5"><div className="h-5 w-3/4 rounded bg-slate-200" /><div className="h-3 w-1/2 rounded bg-slate-200" /><div className="h-3 w-2/3 rounded bg-slate-200" /><div className="h-2 w-full rounded bg-slate-200" /><div className="h-10 w-full rounded-xl bg-slate-200" /></div>
              </div>
            ))}
          </div>
        )}
        {lista && !visibles.length && (
          <div className="grid place-items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <div className="text-4xl" aria-hidden="true">🎟️</div>
            <h2 className="mt-3 text-lg font-semibold">{lista.length ? 'Ningún evento coincide con tu búsqueda' : 'Aún no hay eventos programados'}</h2>
            <p className="mt-1 text-sm text-slate-500">{lista.length ? 'Prueba con otros filtros.' : 'Vuelve pronto: se publican eventos nuevos todas las semanas.'}</p>
            {lista.length > 0 && <button type="button" onClick={() => { setQ(''); setChip('todos'); setRecinto(''); setMes(''); }} className="mt-4 rounded-full bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-500">Limpiar filtros</button>}
          </div>
        )}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibles.map((e) => <Tarjeta key={e.id} e={e} />)}
        </div>
      </main>
    </div>
  );
}

function Tarjeta({ e }) {
  const vendido = e.aforo ? Math.round(((e.aforo - e.libres) / e.aforo) * 100) : 0;
  const futbol = e.tipo === 'FUTBOL';
  const estado = e.agotado ? { t: 'Agotado', c: 'text-red-600', b: 'bg-red-500' }
    : vendido >= 70 ? { t: `🔥 Últimos puestos · ${vendido}% vendido`, c: 'text-orange-600', b: 'bg-orange-500' }
    : vendido >= 15 ? { t: `⏳ ${vendido}% vendido`, c: 'text-amber-600', b: 'bg-amber-500' }
    : { t: `🔥 ${e.libres.toLocaleString('es-CO')} puestos libres · Alta disponibilidad`, c: 'text-emerald-700', b: 'bg-emerald-500' };
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md transition duration-300 hover:-translate-y-1 hover:border-emerald-400 hover:shadow-xl hover:shadow-emerald-500/15">
      <div className="relative h-48 overflow-hidden">
        {e.imagenUrl
          ? <img src={e.imagenUrl} alt={`Foto de ${e.nombre}`} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          : <EventoArte tipo={e.tipo} semilla={e.id} className="h-full w-full transition duration-500 group-hover:scale-105" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
        <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide backdrop-blur ${futbol ? 'bg-emerald-500/90 text-slate-950' : 'bg-fuchsia-600/90 text-white'}`}>{futbol ? '⚽ Fútbol' : '🎵 Concierto'}</span>
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-white backdrop-blur"><Cubo />Vista 3D</span>
        <div className="absolute bottom-3 left-3 rounded-xl border border-white/15 bg-black/55 px-3 py-1.5 text-center leading-tight backdrop-blur">
          <div className="text-lg font-extrabold text-white">{fmt(e.fechaInicio, { day: 'numeric' })}</div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">{fmt(e.fechaInicio, { month: 'short' }).replace('.', '')} · {fmt(e.fechaInicio, { weekday: 'short' }).replace('.', '')}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h2 className="text-lg font-bold leading-snug text-slate-900 transition-colors group-hover:text-emerald-600">{e.nombre}</h2>
        <div className="flex items-center gap-2 text-sm text-slate-600"><Calendario /><span className="first-letter:uppercase">{fmt(e.fechaInicio, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</span> • {hora(e.fechaInicio)}</div>
        <div className="flex items-center gap-2 text-sm text-slate-600"><Pin />{e.recinto.nombre} • {e.recinto.ciudad}</div>
        <div className="text-xs text-slate-500">{futbol ? 'Partido oficial' : 'Concierto con tarima propia'} • Silletería numerada</div>
        <div className="mt-2">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={vendido} aria-valuemin={0} aria-valuemax={100} aria-label="Ocupación"><div className={`h-full rounded-full ${estado.b} transition-all`} style={{ width: `${Math.max(vendido, 2)}%` }} /></div>
          <div className={`mt-1.5 text-xs font-medium ${estado.c}`}>{estado.t}</div>
        </div>
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
          <div><div className="text-[11px] uppercase tracking-wide text-slate-500">Desde</div><div className="text-lg font-bold text-slate-900">{e.desde != null ? `${cop(e.desde)} COP`.replace('$', '$') : '—'}</div></div>
          <a href={`#/tienda?recinto=${e.recinto.id}&evento=${e.id}`} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition duration-300 hover:scale-[1.02] hover:bg-emerald-500 hover:shadow-lg hover:shadow-emerald-500/20">
            <Cubo />{e.agotado ? 'Ver mapa 3D' : 'Elegir puestos 3D'}
          </a>
        </div>
      </div>
    </article>
  );
}
