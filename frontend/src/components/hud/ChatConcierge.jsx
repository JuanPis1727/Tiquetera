import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';

const SUGERENCIAS = ['2 puestos juntos en Occidental Alta con buena vista por menos de $150.000', 'Lo más barato para 4 personas'];

/** Asistente concierge: conversa con el backend (Claude + herramientas sobre la BD) y puede mover la cámara 3D. */
export default function ChatConcierge({ eventoId, camara, onAcciones }) {
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState([]);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const fin = useRef(null);
  useEffect(() => { fin.current?.scrollIntoView({ behavior: 'smooth' }); }, [mensajes, pensando]);

  const enviar = async (contenido) => {
    const t = contenido.trim();
    if (!t || pensando) return;
    const historial = [...mensajes, { role: 'user', content: t }];
    setMensajes(historial); setTexto(''); setPensando(true);
    try {
      const r = await api.concierge(eventoId, historial, camara);
      setMensajes([...historial, { role: 'assistant', content: r.texto }]);
      if (r.acciones?.length) onAcciones(r.acciones);
    } catch (e) {
      setMensajes([...historial, { role: 'assistant', content: `No pude responder: ${e.message}`, error: true }]);
    } finally { setPensando(false); }
  };

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)}
        className="pointer-events-auto self-end rounded-full bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg hover:bg-emerald-400 md:px-5 md:py-3 md:text-base">
        Asistente<span className="hidden sm:inline"> de puestos</span>
      </button>
    );
  }
  return (
    <section className="pointer-events-auto flex h-[min(26rem,55dvh)] w-full flex-col md:w-96 rounded-2xl border border-white/10 bg-slate-900/95 shadow-2xl backdrop-blur">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="text-sm font-semibold">Asistente de puestos</h2>
        <button type="button" aria-label="Cerrar asistente" onClick={() => setAbierto(false)} className="text-slate-400 hover:text-white">✕</button>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {!mensajes.length && (
          <div className="space-y-2 text-slate-400">
            <p>Cuéntame qué buscas y te llevo a los mejores puestos.</p>
            {SUGERENCIAS.map((s) => (
              <button key={s} type="button" onClick={() => enviar(s)} className="block w-full rounded-lg bg-white/5 px-3 py-2 text-left text-xs hover:bg-white/10">{s}</button>
            ))}
          </div>
        )}
        {mensajes.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
            <span className={`inline-block max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${m.role === 'user' ? 'bg-emerald-500 text-slate-950' : m.error ? 'bg-red-500/20 text-red-200' : 'bg-white/10'}`}>{m.content}</span>
          </div>
        ))}
        {pensando && <p className="text-xs text-slate-400">Buscando puestos…</p>}
        <div ref={fin} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); enviar(texto); }} className="flex gap-2 border-t border-white/10 p-3">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: 2 puestos juntos, buena vista…"
          className="flex-1 rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400" />
        <button disabled={pensando} className="rounded-lg bg-emerald-500 px-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60">Enviar</button>
      </form>
    </section>
  );
}
