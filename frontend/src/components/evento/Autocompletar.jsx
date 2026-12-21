import { useId, useMemo, useRef, useState } from 'react';
import { norm } from '../../lib/geografia.js';

const MAX = 8;

/**
 * Campo de texto con lista desplegable: se puede escribir cualquier cosa y la lista va mostrando las coincidencias
 * (sin importar tildes ni mayúsculas). Flechas y Enter eligen, Esc cierra; el botón ▾ abre la lista completa.
 */
export default function Autocompletar({ etiqueta, valor, onCambio, opciones, placeholder, ayuda }) {
  const id = useId();
  const caja = useRef(null);
  const [abierto, setAbierto] = useState(false);
  const [todo, setTodo] = useState(false);     // abierto con el botón: muestra todas las opciones
  const [activo, setActivo] = useState(0);

  const lista = useMemo(() => {
    const q = norm(valor);
    if (todo || !q) return opciones;
    const empieza = opciones.filter((o) => norm(o).startsWith(q));
    const contiene = opciones.filter((o) => !norm(o).startsWith(q) && norm(o).includes(q));
    return [...empieza, ...contiene];
  }, [valor, opciones, todo]);
  const visibles = todo ? lista : lista.slice(0, MAX);
  const exacta = opciones.some((o) => norm(o) === norm(valor));

  const elegir = (o) => { onCambio(o, true); setAbierto(false); setTodo(false); };
  const alTecla = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAbierto(true); setActivo((a) => Math.min(a + 1, visibles.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && abierto && visibles[activo]) { e.preventDefault(); elegir(visibles[activo]); }
    else if (e.key === 'Escape') { setAbierto(false); setTodo(false); }
  };
  const resaltar = (o) => {
    const q = norm(valor), i = q && !todo ? norm(o).indexOf(q) : -1;
    return i < 0 ? o : <>{o.slice(0, i)}<mark className="rounded bg-emerald-500/30 px-0 text-inherit">{o.slice(i, i + q.length)}</mark>{o.slice(i + q.length)}</>;
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">{etiqueta}</label>
      <div className="relative">
        <input ref={caja} id={id} role="combobox" aria-expanded={abierto} aria-controls={`${id}-lista`} aria-autocomplete="list"
          aria-activedescendant={abierto && visibles[activo] ? `${id}-o${activo}` : undefined} autoComplete="off"
          value={valor} placeholder={placeholder} onKeyDown={alTecla}
          onChange={(e) => { onCambio(e.target.value, false); setTodo(false); setAbierto(true); setActivo(0); }}
          onFocus={() => { setAbierto(true); setActivo(0); }}
          onBlur={() => { setAbierto(false); setTodo(false); }}
          className="w-full rounded-lg border border-white/10 bg-slate-800 py-2 pl-3 pr-9 text-sm outline-none focus:border-emerald-400" />
        {opciones.length > 0 && (
          <button type="button" tabIndex={-1} aria-label={`Ver todas las opciones de ${etiqueta}`}
            onMouseDown={(e) => { e.preventDefault(); const abrir = !(abierto && todo); setTodo(abrir); setAbierto(abrir); setActivo(0); caja.current?.focus(); }}
            className="absolute inset-y-0 right-0 grid w-8 place-items-center text-slate-400 hover:text-white">▾</button>
        )}
      </div>
      {abierto && opciones.length > 0 && (
        <ul id={`${id}-lista`} role="listbox" aria-label={etiqueta} className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-white/10 bg-slate-900 py-1 shadow-xl">
          {visibles.map((o, i) => (
            <li key={o} id={`${id}-o${i}`} role="option" aria-selected={i === activo}
              onMouseDown={(e) => { e.preventDefault(); elegir(o); }} onMouseEnter={() => setActivo(i)}
              className={`cursor-pointer px-3 py-1.5 text-sm ${i === activo ? 'bg-emerald-500/20 text-white' : 'text-slate-200'}`}>{resaltar(o)}</li>
          ))}
          {!visibles.length && <li className="px-3 py-2 text-xs text-slate-400">Sin coincidencias: se usará lo que escribiste.</li>}
          {!todo && lista.length > MAX && <li className="px-3 py-1 text-[11px] text-slate-500">+{lista.length - MAX} más: sigue escribiendo para acotar</li>}
        </ul>
      )}
      {ayuda && !abierto && !exacta && valor && <p className="mt-1 text-[11px] text-slate-500">{ayuda}</p>}
    </div>
  );
}
