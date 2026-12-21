import { useState } from 'react';
import { cop, nombreTribuna } from '../../lib/estados.js';
import Temporizador from './Temporizador.jsx';
import { useSesion } from '../../lib/sesion.js';

export default function ResumenCompra({ extras, catalogo, precio, mias, onQuitar, onVolar, onVence, onComprar, compra, onCerrarCompra }) {
  const [modal, setModal] = useState(false);
  const [lista, setLista] = useState(false);   // celular: detalle de puestos desplegado
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  const cuenta = useSesion()?.usuario;
  const a = catalogo.asientos;
  const sectorPorId = new Map(catalogo.sectores.map((s) => [s.id, s]));
  const n = a.id.length;
  const items = [...mias.keys()].map((idx) => (idx < n
    ? { idx, s: sectorPorId.get(a.sectorId[idx]), fila: a.fila[idx], numero: a.numero[idx], precio: precio[idx] }
    : { idx, extra: extras.current.info[idx - n], precio: precio[idx] }));
  const total = items.reduce((t, i) => t + i.precio, 0);

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true); setError(null);
    try { await onComprar({}); setModal(false); } catch (err) { setError(err.detalle ? `${err.message}` : err.message); } finally { setEnviando(false); }
  };

  return (
    <>
      <aside aria-label="Tu compra" className="pointer-events-auto fixed inset-x-2 bottom-2 z-20 rounded-2xl border border-white/10 bg-slate-900/95 p-3 shadow-2xl backdrop-blur md:static md:inset-auto md:w-80 md:bg-slate-900/85 md:p-4 md:shadow-xl">
        <div className="flex items-center justify-between md:mb-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Tu compra</h2>
          <div className="flex items-center gap-2">
            <Temporizador mias={mias} onVence={onVence} />
            {items.length > 0 && <button type="button" aria-expanded={lista} onClick={() => setLista((v) => !v)} className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs md:hidden">{lista ? 'Ocultar' : 'Ver'} {lista ? '▾' : '▴'}</button>}
          </div>
        </div>
        {!items.length && <p className="pt-1 text-sm text-slate-400 md:py-4">Toca un puesto verde para verlo desde tu silla y seleccionarlo.</p>}
        <ul className={`mt-2 max-h-[40dvh] space-y-2 overflow-y-auto pr-1 md:mt-0 md:max-h-60 ${lista ? 'block' : 'hidden'} md:block`}>
          {items.map((i) => (
            <li key={i.idx} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm">
              <button type="button" className="text-left hover:text-emerald-300" onClick={() => onVolar(i.idx)}>
                <div className="font-medium">{i.extra ? i.extra.nombre : `${nombreTribuna(i.s?.tribuna)} · S${i.s?.numeroSector}`}</div>
                <div className="text-xs text-slate-400">{i.extra ? i.extra.etiqueta : `Fila ${i.fila} · Puesto ${i.numero}`} · {cop(i.precio)}</div>
              </button>
              <button type="button" aria-label="Quitar puesto" className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" onClick={() => onQuitar(i.idx)}>✕</button>
            </li>
          ))}
        </ul>
        <div className={`mt-2 flex items-center justify-between border-t border-white/10 pt-2 md:mt-3 md:pt-3 ${items.length ? '' : 'max-md:hidden'}`}>
          <span className="text-sm text-slate-300">{items.length} puesto{items.length === 1 ? '' : 's'}</span>
          <span className="text-lg font-semibold">{cop(total)}</span>
        </div>
        <button type="button" disabled={!items.length} onClick={() => setModal(true)}
          className="mt-2 w-full rounded-xl bg-emerald-500 py-2.5 font-semibold max-md:disabled:hidden md:mt-3 text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400">
          Continuar con la compra
        </button>
      </aside>

      {modal && (
        <div className="pointer-events-auto fixed inset-0 z-30 grid place-items-center bg-black/60 p-4">
          <form onSubmit={enviar} className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-slate-900 p-6">
            <h3 className="text-lg font-semibold">Confirmar compra</h3>
            <div className="rounded-lg bg-white/5 px-3 py-2 text-sm"><div className="text-xs uppercase tracking-wide text-slate-400">Comprador</div>{cuenta?.nombre}<div className="text-xs text-slate-400">{cuenta?.email}</div></div>
            <p className="text-xs text-slate-400">Las boletas quedan en tu cuenta, con un código QR que se renueva cada 30 segundos.</p>
            <p className="text-xs text-amber-300">Modo demostración: no se realiza ningún cobro real.</p>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModal(false)} className="flex-1 rounded-lg bg-white/10 py-2 text-sm hover:bg-white/20">Cancelar</button>
              <button disabled={enviando} className="flex-1 rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60">
                {enviando ? 'Procesando…' : `Pagar ${cop(total)}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {compra && (
        <div className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-emerald-400/30 bg-slate-900 p-6">
            <h3 className="text-xl font-semibold text-emerald-300">¡Compra confirmada!</h3>
            <p className="text-sm text-slate-300">Venta #{compra.ventaId} · {cop(compra.total)}</p>
            <p className="text-sm text-slate-300">{compra.boletos.length} boleta{compra.boletos.length === 1 ? '' : 's'} en tu cuenta, cada una con su QR.</p>
            <a href="#/boletos" className="block w-full rounded-lg border border-emerald-400/40 py-2 text-center font-semibold text-emerald-300 hover:bg-emerald-500/10">Ver mis boletas y QR</a>
            <button type="button" onClick={onCerrarCompra} className="w-full rounded-lg bg-emerald-500 py-2 font-semibold text-slate-950 hover:bg-emerald-400">Listo</button>
          </div>
        </div>
      )}
    </>
  );
}
