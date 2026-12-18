import { useEffect, useRef } from 'react';
import Logo from './Logo.jsx';
import { BotonCuenta } from './CuentaModal.jsx';
import { abrirLogin, useSesion } from '../lib/sesion.js';

const Lupa = () => <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="9" cy="9" r="6" /><path d="m14 14 4 4" strokeLinecap="round" /></svg>;
const Cubo = () => <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M10 2 17 6v8l-7 4-7-4V6l7-4Zm0 8 7-4M10 10v8M10 10 3 6" strokeLinejoin="round" /></svg>;

/** Barra superior de JIZPass. Con `busqueda`/`onBuscar` muestra el buscador (atajo Ctrl + K). */
export default function Cabecera({ seccion, busqueda, onBuscar }) {
  const sesion = useSesion();
  const caja = useRef(null);
  useEffect(() => {
    const atajo = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); caja.current?.focus(); } };
    window.addEventListener('keydown', atajo);
    return () => window.removeEventListener('keydown', atajo);
  }, []);
  const enlace = 'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white';
  return (
    <header className="sticky top-0 z-50 flex items-center justify-between gap-4 border-b border-white/10 bg-[#0B0F19] px-4 py-2 shadow-md sm:px-6">
      <div className="flex items-center gap-3">
        <Logo />
        <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 md:inline">Virtual Venue 3D</span>
        {seccion && <span className="hidden text-sm text-slate-500 sm:inline">/ {seccion}</span>}
      </div>
      {onBuscar && (
        <label className="relative hidden max-w-md flex-1 items-center md:flex">
          <span className="pointer-events-none absolute left-3.5"><Lupa /></span>
          <input ref={caja} type="search" aria-label="Buscar eventos" placeholder="Busca un evento, artista, estadio o ciudad" value={busqueda} onChange={(e) => onBuscar(e.target.value)}
            className="w-full rounded-full border border-[#1E293B] bg-[#0F1522] py-2 pl-10 pr-16 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-emerald-500/60 focus:ring-2 focus:ring-emerald-500/20" />
          <kbd className="pointer-events-none absolute right-3 rounded border border-[#334155] bg-[#0B0F19] px-1.5 py-0.5 text-[10px] font-medium text-slate-400">Ctrl K</kbd>
        </label>
      )}
      <nav className="flex items-center gap-1" aria-label="Principal">
        <a href="#/tienda" className={enlace}><Cubo /><span className="hidden sm:inline">Explorar 3D</span></a>
        <a href="#/boletos" onClick={(e) => { if (!sesion) { e.preventDefault(); abrirLogin('Entra para ver tus boletas y sus códigos QR.'); } }} className={enlace}><span className="hidden lg:inline">Mis compras</span><span className="lg:hidden">Boletas</span></a>
        <BotonCuenta onIngresar={() => abrirLogin()} />
      </nav>
    </header>
  );
}
