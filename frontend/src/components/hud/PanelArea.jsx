import { useState } from 'react';
import { cop } from '../../lib/estados.js';

const TIPO = { ZONA_GENERAL: 'Zona general (de pie)', ZONA_NUMERADA: 'Zona numerada', PALCO: 'Palco' };

/** Detalle de una zona de cancha o palco: precio, disponibilidad y reserva por cantidad (la numerada se elige silla a silla). */
export default function PanelArea({ area, libres, mios, maxPorCompra, onReservar, onQuitar, onCerrar }) {
  const tope = Math.max(0, Math.min(libres.length, maxPorCompra));
  const [modo, setModo] = useState('completo');
  const [cantidad, setCantidad] = useState(1);
  const n = Math.min(Math.max(1, cantidad), Math.max(1, tope));

  return (
    <section className="pointer-events-auto w-full rounded-2xl md:w-72 border border-white/10 bg-slate-900/90 p-4 shadow-xl backdrop-blur" aria-label={area.nombre}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-400">{TIPO[area.tipo]}</div>
          <h3 className="font-semibold">{area.nombre}</h3>
        </div>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="text-slate-400 hover:text-white">✕</button>
      </div>
      <div className="mt-2 text-sm text-slate-300">{cop(area.precio)} por {area.tipo === 'ZONA_GENERAL' ? 'entrada' : 'puesto'}</div>
      <div className="text-xs text-slate-400">{libres.length + mios.length} de {area.capacidad} disponibles{mios.length ? ` · ${mios.length} en tu selección` : ''}</div>

      {area.tipo === 'PALCO' && (
        <div className="mt-3 flex rounded-lg bg-slate-800 p-1 text-xs" role="tablist" aria-label="Forma de compra del palco">
          {[['completo', 'Palco completo'], ['silla', 'Por silla']].map(([id, t]) => (
            <button key={id} type="button" role="tab" aria-selected={modo === id} onClick={() => setModo(id)}
              className={`flex-1 rounded-md py-1.5 font-medium ${modo === id ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>{t}</button>
          ))}
        </div>
      )}

      {area.tipo === 'ZONA_NUMERADA' ? (
        <p className="mt-3 text-xs text-slate-400">Toca las sillas de la zona en la vista 3D para seleccionarlas.</p>
      ) : area.tipo === 'PALCO' && modo === 'completo' ? (
        <div className="mt-3 space-y-2">
          <div className="rounded-lg bg-white/5 px-3 py-2 text-sm">{area.capacidad} puestos · <span className="font-semibold">{cop(area.precio * area.capacidad)}</span></div>
          {mios.length === area.capacidad ? <p className="text-sm text-emerald-300">Ya tienes el palco completo en tu selección.</p>
            : libres.length + mios.length === area.capacidad
              ? <button type="button" onClick={() => onReservar(libres)} className="w-full rounded-xl bg-amber-500 py-2 font-semibold text-slate-950 hover:bg-amber-400">Reservar palco completo</button>
              : <p className="text-sm text-amber-300">El palco completo ya no está disponible: alguien tiene o compró algunos puestos. Puedes comprar las sillas libres «Por silla».</p>}
        </div>
      ) : tope > 0 ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Menos" onClick={() => setCantidad(Math.max(1, n - 1))} className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20">−</button>
            <span className="w-8 text-center font-semibold">{n}</span>
            <button type="button" aria-label="Más" onClick={() => setCantidad(Math.min(tope, n + 1))} className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20">+</button>
          </div>
          <button type="button" onClick={() => onReservar(libres.slice(0, n))} className="w-full rounded-xl bg-amber-500 py-2 font-semibold text-slate-950 hover:bg-amber-400">
            Reservar {n} · {cop(area.precio * n)}
          </button>
          {area.tipo === 'PALCO' && <p className="text-xs text-slate-400">También puedes tocar cada silla en la vista 3D.</p>}
        </div>
      ) : <p className="mt-3 text-sm text-amber-300">{mios.length ? 'Ya tienes lo disponible de esta área.' : 'Agotado.'}</p>}

      {mios.length > 0 && <button type="button" onClick={() => onQuitar(mios)} className="mt-2 w-full rounded-lg bg-white/10 py-1.5 text-xs hover:bg-white/20">Quitar mis {mios.length} de esta área</button>}
    </section>
  );
}
