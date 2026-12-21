import { useEffect, useRef, useState } from 'react';

export const entrada = 'rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400 disabled:opacity-50';
export const campoLleno = `${entrada} w-full`;
export const botonPrimario = 'rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60';
export const botonSecundario = 'rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20';

/** Carga datos al montar y cuando cambian las dependencias; devuelve [datos, error, recargar]. */
export function useCarga(fn, dependencias) {
  const [estado, setEstado] = useState({ datos: null, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    fn().then((datos) => vivo && setEstado({ datos, error: null })).catch((e) => vivo && setEstado((s) => ({ ...s, error: e.message })));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencias, n]);
  return [estado.datos, estado.error, () => setN((x) => x + 1)];
}

/** Ventana modal accesible: Esc y clic fuera la cierran, y el foco entra al abrirla. */
export function Modal({ titulo, onCerrar, children, ancho = 'max-w-md' }) {
  const caja = useRef(null);
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; });
  useEffect(() => {
    const previo = document.activeElement;
    // el foco va al primer campo del contenido (no al botón de cerrar)
    (caja.current?.querySelector('input:not([type=hidden]),select,textarea') ?? caja.current?.querySelector('button'))?.focus();
    const tecla = (e) => e.key === 'Escape' && cerrar.current();
    window.addEventListener('keydown', tecla);
    return () => { window.removeEventListener('keydown', tecla); previo?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div ref={caja} role="dialog" aria-modal="true" aria-label={titulo} className={`flex max-h-[92dvh] w-full ${ancho} flex-col rounded-t-2xl border border-white/10 bg-slate-900 shadow-2xl sm:rounded-2xl`}>
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <h3 className="text-base font-semibold">{titulo}</h3>
          <button type="button" aria-label="Cerrar" onClick={onCerrar} className="text-slate-400 hover:text-white">✕</button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

/** Pregunta de confirmación antes de borrar; muestra el error del servidor si no se puede (p. ej. «tiene ventas»). */
export function ConfirmarBorrado({ mensaje, onConfirmar, onCancelar }) {
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const si = async () => {
    setOcupado(true); setError(null);
    try { await onConfirmar(); } catch (e) { setError(e.message); setOcupado(false); }
  };
  return (
    <Modal titulo="Confirmar eliminación" onCerrar={onCancelar} ancho="max-w-sm">
      <p className="text-sm text-slate-200">{mensaje}</p>
      <p className="mt-1 text-xs text-slate-400">Esta acción no se puede deshacer.</p>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className={botonSecundario}>Cancelar</button>
        <button type="button" disabled={ocupado} onClick={si} className="rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold hover:bg-red-400 disabled:opacity-60">{ocupado ? 'Eliminando…' : 'Eliminar'}</button>
      </div>
    </Modal>
  );
}

/** Aviso temporal de éxito o error. */
export function Aviso({ aviso }) {
  if (!aviso) return null;
  return <p role={aviso.error ? 'alert' : 'status'} className={`mb-3 rounded-lg p-3 text-sm ${aviso.error ? 'bg-red-500/15 text-red-300' : 'bg-emerald-500/15 text-emerald-200'}`}>{aviso.texto}</p>;
}

/** Estado de avisos con caducidad: [aviso, mostrarOk, mostrarError]. */
export function useAviso() {
  const [aviso, setAviso] = useState(null);
  const poner = (a) => { setAviso(a); setTimeout(() => setAviso((x) => (x === a ? null : x)), 6000); };
  return [aviso, (texto) => poner({ texto }), (texto) => poner({ texto, error: true })];
}
