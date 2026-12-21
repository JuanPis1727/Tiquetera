import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../api.js';
import Cabecera from '../components/Cabecera.jsx';
import { abrirLogin, useSesion } from '../lib/sesion.js';
import { cop } from '../lib/estados.js';

const fecha = (f) => new Date(f).toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' });
const ESTADO = { valido: ['Válida', 'bg-emerald-500/15 text-emerald-300'], usado: ['Ya usada', 'bg-slate-500/20 text-slate-300'], anulado: ['Anulada', 'bg-red-500/15 text-red-300'] };

/** «Mis boletas»: cada una con su QR, que se renueva solo cada 30 s (una captura de pantalla deja de servir). */
export default function Boletos() {
  const sesion = useSesion();
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!sesion) return undefined;
    let vivo = true;
    api.misBoletos().then((l) => vivo && setLista(l)).catch((e) => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [sesion]);

  return (
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
      <Cabecera seccion="Mis boletas" />
      <main className="mx-auto max-w-5xl px-5 py-8">
        {!sesion ? (
          <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 p-12 text-center">
            <div><h1 className="text-xl font-semibold">Inicia sesión para ver tus boletas</h1>
              <button type="button" onClick={() => abrirLogin('Entra para ver tus boletas y sus códigos QR.')} className="mt-4 rounded-lg bg-emerald-500 px-5 py-2 font-semibold text-slate-950 hover:bg-emerald-400">Ingresar</button></div>
          </div>
        ) : (<>
          <h1 className="text-2xl font-bold">Mis boletas</h1>
          <p className="mt-1 text-sm text-slate-400">Muestra el código en la entrada. Cambia cada 30 segundos, así que no sirve una captura de pantalla.</p>
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
          {!lista && !error && <p className="py-10 text-center text-slate-400">Cargando…</p>}
          {lista?.length === 0 && (
            <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-10 text-center text-slate-400">
              Todavía no tienes boletas. <a href="#/" className="text-emerald-400 hover:underline">Ver eventos</a>
            </div>
          )}
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {lista?.map((b) => <Tarjeta key={b.id} b={b} />)}
          </div>
        </>)}
      </main>
    </div>
  );
}

function Tarjeta({ b }) {
  const lienzo = useRef(null);
  const [resto, setResto] = useState(null);     // milisegundos que le quedan al código actual
  const [estado, setEstado] = useState(b.estado);
  const [error, setError] = useState(null);
  const vence = useRef(0);                      // instante (hora del servidor, ya traducida a la local) en que vence
  const valida = estado === 'valido';

  const renovar = useCallback(async () => {
    try {
      const r = await api.qr(b.id);
      vence.current = r.expiraEn - (r.ahora - Date.now());
      await QRCode.toCanvas(lienzo.current, r.payload, { width: 208, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });
      setError(null);
    } catch (e) {
      if (e.status === 409) setEstado(/usada/.test(e.message) ? 'usado' : 'anulado'); else setError(e.message);
      vence.current = Date.now() + 5000;        // reintento corto
    }
  }, [b.id]);

  useEffect(() => {
    if (!valida) return undefined;
    vence.current = 0;                          // vencido de entrada: el primer ciclo pide el QR
    const t = setInterval(() => {
      const falta = vence.current - Date.now();
      setResto(Math.max(0, falta));
      if (falta <= 0 && !document.hidden) { vence.current = Date.now() + 5000; renovar(); }
    }, 250);
    return () => clearInterval(t);
  }, [valida, renovar]);

  const [txt, clase] = ESTADO[estado] ?? ESTADO.valido;
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-slate-900 p-4 sm:flex-row">
      <div className="mx-auto flex w-[13.5rem] shrink-0 flex-col items-center sm:mx-0">
        <div className="relative rounded-xl bg-white p-1">
          <canvas ref={lienzo} width={208} height={208} className={`h-[13rem] w-[13rem] ${valida ? '' : 'opacity-10'}`} aria-label={`Código QR de la boleta ${b.id}`} />
          {!valida && <div className="absolute inset-0 grid place-items-center text-center text-sm font-bold text-slate-700">{txt}</div>}
        </div>
        {valida && (
          <div className="mt-2 w-full" aria-hidden="true">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-emerald-500 transition-[width] duration-200" style={{ width: `${resto == null ? 0 : (resto / 30000) * 100}%` }} /></div>
            <div className="mt-1 text-center text-[11px] text-slate-400">Se renueva en {resto == null ? '…' : Math.ceil(resto / 1000)} s</div>
          </div>
        )}
        {error && <p className="mt-1 text-center text-xs text-red-400">{error}</p>}
      </div>
      <div className="min-w-0 flex-1">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${clase}`}>{txt}</span>
        <h2 className="mt-2 text-lg font-semibold leading-snug">{b.evento.nombre}</h2>
        <div className="text-sm capitalize text-slate-300">{fecha(b.evento.fechaInicio)}</div>
        <div className="text-sm text-slate-400">{b.evento.recinto} · {b.evento.ciudad}</div>
        <div className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-sm"><div className="text-xs uppercase tracking-wide text-slate-400">Tu puesto</div>{b.lugar}</div>
        <div className="mt-2 text-xs text-slate-400">{cop(b.precio)} · Venta #{b.ventaId} · {b.titular}</div>
      </div>
    </article>
  );
}
