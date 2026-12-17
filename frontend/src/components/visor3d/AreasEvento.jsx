import { useLayoutEffect, useMemo, useRef } from 'react';
import { Edges, Html } from '@react-three/drei';
import * as THREE from 'three';
import { COLOR, E } from '../../lib/estados.js';

// Altura del césped del modelo: las zonas flotan sobre él para no quedar enterradas bajo la cancha
export const Y_SUELO = 0.7;
const tmp = new THREE.Object3D();
const color = new THREE.Color();

/** Posición (desde 0) de la primera unidad de cada área dentro de los arreglos de estado y precio, tras las sillas del catálogo. */
export const inicios = (areas) => { let k = 0; return areas.map((a) => { const i = k; k += a.capacidad; return i; }); };

// Sillas de una zona numerada (cuadrícula) o de un palco (1–2 filas junto al fondo): posición local de la unidad u.
export function posicionLocal(a, u) {
  if (a.tipo === 'PALCO') {
    const filas = a.capacidad > 6 ? 2 : 1, cols = Math.ceil(a.capacidad / filas);
    const r = Math.floor(u / cols), c = u % cols;
    const sep = Math.min(1.2, (a.ancho - 1.2) / cols);
    return { x: (c - (cols - 1) / 2) * sep, y: 0.45, z: -a.fondo * 0.18 + (r - (filas - 1) / 2) * 1.1 };
  }
  const r = Math.floor(u / a.columnas), c = u % a.columnas;
  return { x: ((c + 0.5) / a.columnas - 0.5) * a.ancho, y: 0.5, z: ((r + 0.5) / a.filas - 0.5) * a.fondo };
}

/** Dónde pone los ojos quien mira desde esa área (o desde una de sus sillas) — mundo. */
export function ojosEn(a, u) {
  let lx = 0, lz = 0, y = Y_SUELO + 1.7;           // de pie en la zona general
  if (a.tipo === 'ZONA_NUMERADA' && u != null) { const p = posicionLocal(a, u); lx = p.x; lz = p.z; y = Y_SUELO + 1.3; }
  else if (a.tipo === 'PALCO') { lz = a.fondo * 0.12; y = Y_SUELO + 1.5; } // al frente de las sillas, para no mirar a través de ellas
  const g = a.giro || 0;                           // rotación en Y de three: x' = x·cos + z·sin ; z' = −x·sin + z·cos
  return new THREE.Vector3(a.x + lx * Math.cos(g) + lz * Math.sin(g), y, a.z - lx * Math.sin(g) + lz * Math.cos(g));
}

/** Zonas de cancha y palcos de un concierto. Sus unidades son índices consecutivos a partir de `desde` (n del catálogo). */
export default function AreasEvento({ grupoRef, areas, desde, estado, version, mias, seleccionada }) {
  const comienzos = useMemo(() => inicios(areas), [areas]);
  return (
    <group ref={grupoRef}>
      {areas.map((a, ai) => (
        <Area key={`${a.id ?? a.nombre}-${ai}`} a={a} ai={ai} inicio={desde + comienzos[ai]} estado={estado} version={version} mias={mias} activa={seleccionada === ai} />
      ))}
    </group>
  );
}

function Area({ a, ai, inicio, estado, version, mias, activa }) {
  const sillas = useRef(null);
  const base = useMemo(() => new THREE.Color(a.color), [a.color]);
  const ud = { areaIdx: ai, inicio };
  const esPalco = a.tipo === 'PALCO';
  const conSillas = esPalco || a.tipo === 'ZONA_NUMERADA';

  // Libres de esta área (para la etiqueta) — se recalcula con cada cambio de estado
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const libres = useMemo(() => { let l = 0; const e = estado.current; if (e) for (let u = 0; u < a.capacidad; u++) if (e[inicio + u] === E.LIBRE) l++; return l; }, [version, a.capacidad, inicio]);

  useLayoutEffect(() => {
    const m = sillas.current; if (!m || !conSillas) return;
    const escala = esPalco ? 0.75 : Math.min(1, (a.ancho / a.columnas) * 0.6, (a.fondo / a.filas) * 0.6);
    for (let u = 0; u < a.capacidad; u++) {
      const p = posicionLocal(a, u);
      tmp.position.set(p.x, p.y, p.z); tmp.scale.setScalar(escala); tmp.updateMatrix();
      m.setMatrixAt(u, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [a, conSillas, esPalco]);

  useLayoutEffect(() => {
    const m = sillas.current; const e = estado.current; if (!m || !e) return;
    for (let u = 0; u < a.capacidad; u++) {
      const i = inicio + u;
      if (mias.has(i)) color.set(COLOR.mia); else if (e[i] === E.LIBRE) color.copy(base); else color.set(COLOR.ocupada);
      m.setColorAt(u, color);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, mias, base, a.capacidad, inicio]);

  const agotada = libres === 0;
  const tono = agotada ? COLOR.ocupada : a.color;
  const rotulo = esPalco ? a.nombre : `${a.nombre} · ${a.tipo === 'ZONA_GENERAL' ? 'de pie' : 'numerada'}`;
  const sillasMesh = conSillas && (
    <instancedMesh key={`${a.capacidad}-${a.columnas}`} ref={sillas} args={[undefined, undefined, a.capacidad]} frustumCulled={false} userData={{ ...ud, sillas: true }}>
      <boxGeometry args={[0.8, 0.8, 0.8]} /><meshStandardMaterial roughness={0.6} />
    </instancedMesh>
  );
  const etiqueta = (y) => (
    <Html position={[0, y, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium shadow-lg ${activa ? 'bg-white text-slate-900' : 'bg-slate-900/80 text-white'}`}>
        {rotulo}{activa || !esPalco ? ` · ${libres}/${a.capacidad}` : ''}
      </div>
    </Html>
  );

  if (!esPalco) { // zona de cancha: suelo translúcido con borde
    return (
      <group position={[a.x, Y_SUELO, a.z]} rotation={[0, a.giro || 0, 0]}>
        <mesh position={[0, 0.1, 0]} userData={ud}>
          <boxGeometry args={[a.ancho, 0.2, a.fondo]} />
          <meshStandardMaterial color={tono} transparent opacity={a.tipo === 'ZONA_GENERAL' ? 0.38 : 0.3} depthWrite={false} emissive={a.color} emissiveIntensity={activa ? 0.8 : 0.12} />
          <Edges color={activa ? '#ffffff' : a.color} />
        </mesh>
        {sillasMesh}
        {etiqueta(3)}
      </group>
    );
  }

  // Palco a ras de piso, sin techo: piso de color, baranda baja alrededor y sillas adentro
  const { ancho, fondo } = a;
  const px = ancho / 2, pz = fondo / 2;
  return (
    <group position={[a.x, Y_SUELO, a.z]} rotation={[0, a.giro || 0, 0]}>
      <mesh position={[0, 0.07, 0]} userData={ud}>
        <boxGeometry args={[ancho, 0.14, fondo]} />
        <meshStandardMaterial color={tono} roughness={0.7} emissive={a.color} emissiveIntensity={activa ? 0.6 : 0.05} />
        {activa && <Edges color="#ffffff" />}
      </mesh>
      {[[0, -pz, ancho, 0.08], [0, pz, ancho, 0.08], [-px, 0, 0.08, fondo], [px, 0, 0.08, fondo]].map(([x, z, w, d], i) => (
        <mesh key={`b${i}`} position={[x, 0.6, z]} userData={ud}>
          <boxGeometry args={[w, 0.9, d]} /><meshStandardMaterial color={a.color} transparent opacity={0.5} depthWrite={false} />
        </mesh>
      ))}
      {[[-px, -pz], [px, -pz], [-px, pz], [px, pz]].map(([x, z], i) => (
        <mesh key={`p${i}`} position={[x, 0.65, z]} userData={ud}>
          <boxGeometry args={[0.16, 1.2, 0.16]} /><meshStandardMaterial color="#e2e8f0" metalness={0.3} roughness={0.4} />
        </mesh>
      ))}
      {sillasMesh}
      {etiqueta(3)}
    </group>
  );
}
