/**
 * Portada visual de un evento, dibujada en SVG (no hay fotos cargadas): césped y focos para el fútbol, haces de luz y
 * humo para los conciertos. La semilla (id del evento) cambia el tono para que no todas las tarjetas se vean iguales.
 */
const TONOS_CONCIERTO = [['#8b5cf6', '#ec4899'], ['#3b82f6', '#8b5cf6'], ['#ec4899', '#fb923c'], ['#06b6d4', '#8b5cf6']];

export default function EventoArte({ tipo, semilla = 0, className = '' }) {
  const id = `a${tipo}${semilla}`;
  if (tipo === 'FUTBOL') {
    return (
      <svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#e0f2fe" /></linearGradient>
          <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#16a34a" /><stop offset="1" stopColor="#4ade80" /></linearGradient>
        </defs>
        <rect width="400" height="220" fill={`url(#${id}s)`} />
        <circle cx="330" cy="38" r="22" fill="#fef08a" opacity=".9" />
        <ellipse cx="90" cy="48" rx="46" ry="12" fill="#fff" opacity=".8" /><ellipse cx="140" cy="40" rx="30" ry="9" fill="#fff" opacity=".7" />
        <path d="M0 100 Q200 66 400 100 V220 H0Z" fill="#64748b" />
        {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M0 ${104 + i * 6} Q200 ${72 + i * 6} 400 ${104 + i * 6}`} stroke={i % 2 ? '#f97316' : '#fde047'} strokeWidth="3" fill="none" opacity=".75" />)}
        <path d="M-20 140 Q200 108 420 140 V240 H-20Z" fill={`url(#${id}c)`} />
        <g stroke="#fff" strokeOpacity=".85" strokeWidth="1.8" fill="none"><path d="M60 215 L120 148 H280 L340 215Z" /><path d="M200 148 V215" /><ellipse cx="200" cy="181" rx="26" ry="9" /></g>
      </svg>
    );
  }
  const [a, b] = TONOS_CONCIERTO[semilla % TONOS_CONCIERTO.length];
  return (
    <svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
        <radialGradient id={`${id}h`} cx=".5" cy="1" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="400" height="220" fill={`url(#${id}g)`} />
      {[-70, -35, 0, 35, 70].map((g) => <path key={g} d={`M${200 + g * 0.4} 205 L${200 + g * 5} -20 L${200 + g * 5 + 36} -20Z`} fill="#fff" opacity=".2" />)}
      <ellipse cx="200" cy="214" rx="190" ry="44" fill={`url(#${id}h)`} />
      <rect x="120" y="164" width="160" height="10" rx="2" fill="#312e81" opacity=".85" /><rect x="135" y="146" width="130" height="18" rx="2" fill="#4338ca" opacity=".85" />
      {Array.from({ length: 26 }, (_, i) => <circle key={i} cx={(i * 53 + semilla * 17) % 400} cy={190 + ((i * 29) % 30)} r="7" fill="#1e1b4b" opacity=".8" />)}
    </svg>
  );
}
