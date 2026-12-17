import { Edges } from '@react-three/drei';

/**
 * Biblioteca de tarimas. Cada modelo se dibuja con las medidas del organizador (ancho × fondo × altura de la tarima),
 * así que sirve para cualquier tamaño. El frente de la tarima es +Z local; el fondo, −Z.
 * Para sumar un modelo: agregarlo a MODELOS_TARIMA, a MODELO en este archivo y a la restricción CK_EvtEsc_modelo (migración).
 */
export const MODELOS_TARIMA = [
  { id: 'FESTIVAL', nombre: 'Festival', descripcion: 'Cubierta con estructura, pantalla LED trasera y torres laterales con pantallas y sonido.' },
  { id: 'ARCO', nombre: 'Arco', descripcion: 'Arco luminoso sobre la tarima, pantalla LED y columnas de sonido.' },
  { id: 'PLATAFORMA', nombre: 'Plataforma', descripcion: 'Tarima abierta con pórtico de luces, telón negro y parlantes.' },
];

const METAL = { color: '#9ca3af', metalness: 0.65, roughness: 0.4 };
const NEGRO = { color: '#0b0f19', metalness: 0.2, roughness: 0.7 };

function Caja({ p, s, c = '#111827', e, ei = 0.8, metal, borde }) {
  return (
    <mesh position={p}>
      <boxGeometry args={s} />
      {metal ? <meshStandardMaterial {...metal} /> : <meshStandardMaterial color={c} emissive={e ?? '#000000'} emissiveIntensity={e ? ei : 0} roughness={0.6} />}
      {borde && <Edges color={borde} />}
    </mesh>
  );
}

/** Torre de truss: poste con anillos cada 1,5 m. */
function Torre({ x, z, desde, h, w = 0.55 }) {
  const anillos = Math.max(1, Math.floor(h / 1.5));
  return (
    <group position={[x, 0, z]}>
      <Caja p={[0, desde + h / 2, 0]} s={[w, h, w]} metal={METAL} borde="#e5e7eb" />
      {Array.from({ length: anillos }, (_, i) => <Caja key={i} p={[0, desde + 0.75 + i * 1.5, 0]} s={[w + 0.14, 0.08, w + 0.14]} metal={METAL} />)}
    </group>
  );
}

/** Columna de parlantes (line array): cajas apiladas, colgada o apoyada. */
function Parlantes({ x, z, y, n = 6 }) {
  return (
    <group position={[x, y, z]}>
      {Array.from({ length: n }, (_, i) => <Caja key={i} p={[0, -i * 1.12, 0]} s={[1.5 - i * 0.04, 1.05, 1.15]} metal={NEGRO} borde="#374151" />)}
    </group>
  );
}

/** Pantalla LED: marco oscuro con superficie luminosa. */
function Pantalla({ p, s, color = '#2563eb' }) {
  return (
    <group position={p}>
      <Caja p={[0, 0, 0]} s={[s[0] + 0.3, s[1] + 0.3, s[2]]} c="#0b0f19" />
      <Caja p={[0, 0, s[2] / 2 + 0.02]} s={[s[0], s[1], 0.06]} c="#1e3a8a" e={color} ei={1} />
    </group>
  );
}

function Luces({ ancho, y, z, color = '#fde68a' }) {
  const n = Math.max(3, Math.floor(ancho / 2.4));
  return Array.from({ length: n }, (_, i) => (
    <Caja key={i} p={[(i - (n - 1) / 2) * (ancho / n), y, z]} s={[0.5, 0.5, 0.7]} c="#111827" e={i % 3 === 1 ? '#f472b6' : color} ei={1.4} />
  ));
}

/** Piso de la tarima: cuerpo oscuro, tapa y franja luminosa al frente. */
function Piso({ ancho, fondo, alto }) {
  return (
    <>
      <Caja p={[0, alto / 2, 0]} s={[ancho, alto, fondo]} c="#111827" />
      <Caja p={[0, alto + 0.03, 0]} s={[ancho - 0.2, 0.06, fondo - 0.2]} c="#374151" />
      <Caja p={[0, alto * 0.5, fondo / 2 + 0.03]} s={[ancho, Math.min(0.2, alto * 0.4), 0.05]} c="#0e7490" e="#22d3ee" ei={1.2} />
    </>
  );
}

function Festival({ ancho, fondo, alto, sinBarrera }) {
  const H = Math.min(16, Math.max(7, 6 + ancho * 0.12));
  const top = alto + H;
  const tx = ancho / 2 + 0.4, tz = fondo / 2 - 0.3;
  const lado = ancho / 2 + ancho * 0.14 + 1.5; // torres laterales de pantallas y sonido
  return (
    <>
      <Piso ancho={ancho} fondo={fondo} alto={alto} />
      {[[-tx, -tz], [tx, -tz], [-tx, tz], [tx, tz]].map(([x, z], i) => <Torre key={i} x={x} z={z} desde={alto} h={H} />)}
      {[-tz, tz].map((z) => <Caja key={z} p={[0, top, z]} s={[ancho + 1.4, 0.55, 0.55]} metal={METAL} borde="#e5e7eb" />)}
      {[-tx, tx].map((x) => <Caja key={x} p={[x, top, 0]} s={[0.55, 0.55, fondo - 0.2]} metal={METAL} borde="#e5e7eb" />)}
      <Caja p={[0, top + 0.45, 0]} s={[ancho + 2.6, 0.25, fondo + 1.4]} c="#1f2937" />
      <Pantalla p={[0, alto + 0.5 + (H * 0.6) / 2, -fondo / 2 + 0.7]} s={[ancho * 0.72, H * 0.6, 0.35]} />
      <Luces ancho={ancho} y={top - 0.7} z={tz} />
      <Luces ancho={ancho} y={top - 0.7} z={-tz + 1.2} color="#bae6fd" />
      {[-1, 1].map((k) => (
        <group key={k}>
          <Torre x={k * lado} z={fondo / 2 - 1} desde={0} h={alto + H - 1} w={0.8} />
          <Pantalla p={[k * lado, alto + H * 0.42, fondo / 2 - 0.35]} s={[ancho * 0.12, H * 0.5, 0.3]} />
          <Parlantes x={k * (lado - ancho * 0.12 - 1.2)} z={fondo / 2 - 1} y={top - 0.5} />
        </group>
      ))}
      {!sinBarrera && <Caja p={[0, 0.58, fondo / 2 + 2.4]} s={[ancho + 8, 1.15, 0.12]} c="#cbd5e1" />}
    </>
  );
}

function Arco({ ancho, fondo, alto, sinBarrera }) {
  const R = (ancho / 2) * 0.96;
  return (
    <>
      <Piso ancho={ancho} fondo={fondo} alto={alto} />
      <mesh position={[0, alto, -fondo / 2 + 1]}>
        <torusGeometry args={[R, 0.45, 14, 64, Math.PI]} />
        <meshStandardMaterial color="#e5e7eb" emissive="#22d3ee" emissiveIntensity={0.9} metalness={0.4} roughness={0.35} />
      </mesh>
      <mesh position={[0, alto, -fondo / 2 + 1]}>
        <torusGeometry args={[R * 0.82, 0.25, 12, 64, Math.PI]} />
        <meshStandardMaterial color="#e9d5ff" emissive="#a78bfa" emissiveIntensity={1} />
      </mesh>
      <Pantalla p={[0, alto + R * 0.36, -fondo / 2 + 0.6]} s={[ancho * 0.78, R * 0.7, 0.3]} color="#7c3aed" />
      <Luces ancho={ancho * 0.9} y={alto + 0.4} z={fondo / 2 - 0.6} color="#bae6fd" />
      {[-1, 1].map((k) => <Parlantes key={k} x={k * (ancho / 2 + 2)} z={fondo / 2 - 1} y={alto + 6.2} n={5} />)}
      {[-1, 1].map((k) => <Torre key={`t${k}`} x={k * (ancho / 2 + 2)} z={fondo / 2 - 1} desde={0} h={alto + 6.4} w={0.6} />)}
      {!sinBarrera && <Caja p={[0, 0.58, fondo / 2 + 2.4]} s={[ancho + 8, 1.15, 0.12]} c="#cbd5e1" />}
    </>
  );
}

function Plataforma({ ancho, fondo, alto, sinBarrera }) {
  const H = Math.min(9, 4.5 + ancho * 0.06);
  const top = alto + H;
  return (
    <>
      <Piso ancho={ancho} fondo={fondo} alto={alto} />
      {[-1, 1].map((k) => <Torre key={k} x={k * (ancho / 2 - 0.4)} z={-fondo / 2 + 0.4} desde={alto} h={H} w={0.5} />)}
      <Caja p={[0, top, -fondo / 2 + 0.4]} s={[ancho, 0.5, 0.5]} metal={METAL} borde="#e5e7eb" />
      <Caja p={[0, top, fondo * 0.1]} s={[ancho, 0.45, 0.45]} metal={METAL} borde="#e5e7eb" />
      {[-1, 1].map((k) => <Caja key={`l${k}`} p={[k * (ancho / 2 - 0.4), top, -fondo * 0.2]} s={[0.45, 0.45, fondo * 0.6 + 0.2]} metal={METAL} />)}
      <Caja p={[0, alto + (H - 0.8) / 2 + 0.1, -fondo / 2 + 0.2]} s={[ancho - 0.9, H - 0.8, 0.15]} c="#05070d" />
      <Luces ancho={ancho - 1} y={top - 0.6} z={fondo * 0.1} />
      {[-1, 1].map((k) => <Caja key={`p${k}`} p={[k * (ancho / 2 + 1.4), 1.3, fondo / 2 - 1]} s={[1.3, 2.6, 1.2]} metal={NEGRO} borde="#374151" />)}
      {!sinBarrera && <Caja p={[0, 0.58, fondo / 2 + 2.4]} s={[ancho + 6, 1.15, 0.12]} c="#cbd5e1" />}
    </>
  );
}

const MODELO = { FESTIVAL: Festival, ARCO: Arco, PLATAFORMA: Plataforma };

/** Tarima del evento: modelo de la biblioteca + pasarela hacia el centro de la cancha e isla (escenario B). */
export default function Tarima({ t }) {
  const largo = t.pasarelaLargo || 0, anchoP = t.pasarelaAncho || 0, islaA = t.islaAncho || 0, islaF = t.islaFondo || 0;
  const alto = Math.max(t.alto, 0.4);
  const Modelo = MODELO[t.modelo] ?? Festival;
  const deck = { color: '#1f2937', roughness: 0.6 };
  return (
    <group position={[t.x, t.y || 0, t.z]} rotation={[0, t.giro || 0, 0]}>
      <Modelo ancho={t.ancho} fondo={t.fondo} alto={alto} sinBarrera={largo > 0} />
      {largo > 0 && anchoP > 0 && (
        <mesh position={[0, alto * 0.45, t.fondo / 2 + largo / 2]}>
          <boxGeometry args={[anchoP, alto * 0.9, largo]} /><meshStandardMaterial {...deck} />
          <Edges color="#22d3ee" />
        </mesh>
      )}
      {largo > 0 && islaA > 0 && islaF > 0 && (
        <group position={[0, 0, t.fondo / 2 + largo + islaF / 2]}>
          <mesh position={[0, alto * 0.45, 0]}>
            <boxGeometry args={[islaA, alto * 0.9, islaF]} /><meshStandardMaterial {...deck} />
            <Edges color="#22d3ee" />
          </mesh>
          {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
            <Caja key={i} p={[x * (islaA / 2 - 0.3), alto * 0.9 + 0.7, z * (islaF / 2 - 0.3)]} s={[0.2, 1.4, 0.2]} c="#111827" e="#f472b6" ei={1.2} />
          ))}
        </group>
      )}
    </group>
  );
}
