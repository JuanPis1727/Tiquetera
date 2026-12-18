import { useEffect, useRef, useState } from 'react';

export const FOTO_TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
export const FOTO_MAX = 4 * 1024 * 1024;

/** Elige la foto que se verá en la cartelera, con vista previa. Valida tipo y tamaño antes de subirla. */
export default function SelectorFoto({ archivo, onArchivo, actual }) {
  const entrada = useRef(null);
  const [error, setError] = useState(null);
  const [vista, setVista] = useState(null);
  const vistaRef = useRef(null);
  useEffect(() => () => { if (vistaRef.current) URL.revokeObjectURL(vistaRef.current); }, []); // libera la vista previa al cerrar
  const cambiarVista = (f) => {
    if (vistaRef.current) URL.revokeObjectURL(vistaRef.current);
    vistaRef.current = f ? URL.createObjectURL(f) : null;
    setVista(vistaRef.current);
  };
  const elegir = (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!FOTO_TIPOS.includes(f.type)) return setError('Usa una imagen JPG, PNG o WebP.');
    if (f.size > FOTO_MAX) return setError('La imagen pesa más de 4 MB. Elige una más liviana.');
    setError(null); cambiarVista(f); onArchivo(f);
  };
  const src = archivo ? vista : actual;
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="grid h-20 w-32 shrink-0 place-items-center overflow-hidden rounded-lg border border-dashed border-white/20 bg-white/5 text-center text-[11px] text-slate-400">
          {src ? <img src={src} alt="Vista previa de la foto del evento" className="h-full w-full object-cover" /> : 'Sin foto'}
        </div>
        <div className="space-y-1.5">
          <input ref={entrada} type="file" accept={FOTO_TIPOS.join(',')} onChange={elegir} className="sr-only" aria-label="Foto del evento" />
          <button type="button" onClick={() => entrada.current?.click()} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">{src ? 'Cambiar foto' : 'Subir foto'}</button>
          {archivo && <button type="button" onClick={() => { cambiarVista(null); onArchivo(null); }} className="ml-2 text-xs text-slate-400 hover:text-white">Quitar</button>}
          <p className="text-[11px] text-slate-400">Se verá en la cartelera. JPG, PNG o WebP, máx. 4 MB. Mejor horizontal (16:9).</p>
        </div>
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}
