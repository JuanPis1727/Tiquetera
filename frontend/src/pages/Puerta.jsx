import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Cabecera from '../components/Cabecera.jsx';
import { abrirLogin, esPersonal, useSesion } from '../lib/sesion.js';

const ASPECTO = {
  permitido: ['ADELANTE', 'bg-emerald-600'],
  duplicado: ['YA USADA', 'bg-amber-600'],
  denegado: ['DENEGADA', 'bg-red-600'],
};
const hora = (f) => new Date(f).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Puerta del evento: el personal escanea (o pega) el QR del cliente y ve al instante si puede entrar. */
export default function Puerta() {
  const sesion = useSesion();
  const [texto, setTexto] = useState('');
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const [log, setLog] = useState([]);
  const [camara, setCamara] = useState(false);
  const entrada = useRef(null);
  const permitido = esPersonal(sesion?.usuario);
  const soportaCamara = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  const cargarLog = useCallback(() => api.accesos().then(setLog).catch(() => {}), []);
  useEffect(() => { if (permitido) cargarLog(); }, [permitido, cargarLog]);

  const validar = useCallback(async (payload) => {
    setError(null);
    try { setRes(await api.validarQR(payload.trim())); cargarLog(); }
    catch (e) { setRes(null); setError(e.message); }
    finally { setTexto(''); entrada.current?.focus(); }
  }, [cargarLog]);

  // Cámara (donde el navegador lo permite): lee el QR y lo valida; evita repetir el mismo código seguido
  const video = useRef(null);
  useEffect(() => {
    if (!camara) return undefined;
    let vivo = true, flujo, ultimo = '';
    (async () => {
      try {
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!vivo) { flujo.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = flujo; await video.current.play();
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        while (vivo) {
          const [c] = await det.detect(video.current).catch(() => []);
          if (c && c.rawValue !== ultimo) { ultimo = c.rawValue; await validar(c.rawValue); setTimeout(() => { ultimo = ''; }, 4000); }
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch { if (vivo) { setError('No se pudo abrir la cámara.'); setCamara(false); } }
    })();
    return () => { vivo = false; flujo?.getTracks().forEach((t) => t.stop()); };
  }, [camara, validar]);

  return (
    <div className="h-full overflow-y-auto bg-slate-950 text-slate-100">
      <Cabecera seccion="Puerta" />
      <main className="mx-auto max-w-3xl px-5 py-8">
        {!permitido ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-12 text-center">
            <h1 className="text-xl font-semibold">Acceso solo para el personal de puerta</h1>
            <p className="mt-2 text-sm text-slate-400">{sesion ? 'Tu cuenta no tiene permiso para validar boletas.' : 'Inicia sesión con una cuenta de portero, operador o administrador.'}</p>
            {!sesion && <button type="button" onClick={() => abrirLogin()} className="mt-4 rounded-lg bg-emerald-500 px-5 py-2 font-semibold text-slate-950 hover:bg-emerald-400">Ingresar</button>}
          </div>
        ) : (<>
          <h1 className="text-2xl font-bold">Validar boleta</h1>
          <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) validar(texto); }}>
            <input ref={entrada} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escanea o pega el código (TQ1.…)" aria-label="Código QR"
              className="flex-1 rounded-lg border border-white/10 bg-slate-800 px-3 py-2.5 font-mono text-sm outline-none focus:border-emerald-400" />
            <button className="rounded-lg bg-emerald-500 px-5 font-semibold text-slate-950 hover:bg-emerald-400">Validar</button>
            {soportaCamara && <button type="button" onClick={() => setCamara((c) => !c)} className="rounded-lg bg-white/10 px-4 text-sm hover:bg-white/20">{camara ? 'Cerrar cámara' : 'Cámara'}</button>}
          </form>
          <p className="mt-1 text-xs text-slate-500">Un lector de códigos USB funciona directo: escribe el código y pulsa Enter.</p>
          {camara && <video ref={video} muted playsInline className="mt-4 max-h-64 w-full rounded-xl bg-black object-cover" />}
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
          {res && (
            <div role="status" className={`mt-4 rounded-2xl p-6 ${ASPECTO[res.resultado][1]}`}>
              <div className="text-3xl font-black tracking-wide">{ASPECTO[res.resultado][0]}</div>
              <div className="mt-1 text-lg">{res.motivo}</div>
              {res.boleto && <div className="mt-3 rounded-lg bg-black/25 p-3 text-sm"><div className="font-semibold">{res.boleto.evento.nombre}</div><div>{res.boleto.lugar}</div><div className="opacity-80">Titular: {res.boleto.titular}</div></div>}
            </div>
          )}
          <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-400">Últimas lecturas</h2>
          <ul className="divide-y divide-white/5 rounded-xl border border-white/10 text-sm">
            {!log.length && <li className="px-4 py-3 text-slate-400">Aún no hay lecturas.</li>}
            {log.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-2">
                <span className={`w-20 rounded px-2 py-0.5 text-center text-[11px] font-bold uppercase ${ASPECTO[l.resultado][1]}`}>{l.resultado}</span>
                <span className="flex-1 truncate text-slate-300">{l.evento ?? '—'} · {l.detalle}</span>
                <span className="text-xs text-slate-500">{hora(l.fecha)}</span>
              </li>
            ))}
          </ul>
        </>)}
      </main>
    </div>
  );
}
