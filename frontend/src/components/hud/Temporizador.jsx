import { useEffect, useState } from 'react';
import { reloj } from '../../api.js';

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Cuenta atrás hasta el vencimiento más próximo de las reservas de esta sesión. */
export default function Temporizador({ mias, onVence }) {
  const [ahora, setAhora] = useState(() => reloj.ahora());
  useEffect(() => {
    if (!mias.size) return undefined;
    const t = setInterval(() => setAhora(reloj.ahora()), 500);
    return () => clearInterval(t);
  }, [mias]);

  const vence = mias.size ? Math.min(...[...mias.values()].map((v) => new Date(v).getTime())) : null;
  const restante = vence ? Math.max(0, Math.ceil((vence - ahora) / 1000)) : null;

  useEffect(() => { if (vence && restante === 0) onVence(); }, [vence, restante, onVence]);

  if (restante == null) return null;
  const urgente = restante <= 60;
  return (
    <div className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums ${urgente ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
      <span className="text-xs font-normal uppercase tracking-wide opacity-80">Reserva</span>
      {fmt(restante)}
    </div>
  );
}
