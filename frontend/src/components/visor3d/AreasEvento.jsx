import { useLayoutEffect, useMemo, useRef } from 'react';
import { Edges, Html } from '@react-three/drei';
import * as THREE from 'three';
import { COLOR, E } from '../../lib/estados.js';

// Altura del césped del modelo: las zonas flotan sobre él para no quedar enterradas bajo la cancha
const Y_SUELO = 0.7;
const tmp = new THREE.Object3D();
const color = new THREE.Color();

/** Posición (desde 0) de la primera unidad de cada área dentro de los arreglos de estado y precio, tras las sillas del catálogo. */
export const inicios = (areas) => { let k = 0; return areas.map((a) => { const i = k; k += a.capacidad; return i; }); };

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

  // Libres de esta área (para la etiqueta) — se recalcula con cada cambio de estado
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const libres = useMemo(() => { let l = 0; const e = estado.current; if (e) for (let u = 0; u < a.capacidad; u++) if (e[inicio + u] === E.LIBRE) l++; return l; }, [version, a.capacidad, inicio]);

  // Sillas de la zona numerada: cuadrícula filas × columnas dentro del rectángulo
  useLayoutEffect(() => {
    const m = sillas.current; if (!m || a.tipo !== 'ZONA_NUMERADA') return;
    for (let u = 0; u < a.capacidad; u++) {
      const r = Math.floor(u / a.columnas), c = u % a.columnas;
      tmp.position.set(((c + 0.5) / a.columnas - 0.5) * a.ancho, 0.5, ((r + 0.5) / a.filas - 0.5) * a.fondo);
      tmp.scale.setScalar(Math.min(1, (a.ancho / a.columnas) * 0.6, (a.fondo / a.filas) * 0.6));
      tmp.updateMatrix();
      m.setMatrixAt(u, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [a.tipo, a.capacidad, a.columnas, a.filas, a.ancho, a.fondo]);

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

  const esPalco = a.tipo === 'PALCO';
  const alto = esPalco ? a.alto : 0.25;
  const agotada = libres === 0;
  const etiqueta = a.tipo === 'ZONA_GENERAL' ? 'De pie' : a.tipo === 'ZONA_NUMERADA' ? 'Numerada' : 'Palco';

  return (
    <group position={[a.x, Y_SUELO, a.z]} rotation={[0, a.giro || 0, 0]}>
      <mesh position={[0, alto / 2, 0]} userData={{ areaIdx: ai, inicio }}>
        <boxGeometry args={[a.ancho, alto, a.fondo]} />
        <meshStandardMaterial color={agotada ? COLOR.ocupada : a.color} transparent opacity={esPalco ? 0.55 : 0.4} depthWrite={false} emissive={a.color} emissiveIntensity={activa ? 0.9 : 0.15} />
        <Edges color={activa ? '#ffffff' : a.color} />
      </mesh>
      {a.tipo === 'ZONA_NUMERADA' && <instancedMesh position={[0, 0, 0]} key={`${a.capacidad}-${a.columnas}`} ref={sillas} args={[undefined, undefined, a.capacidad]} frustumCulled={false} userData={{ areaIdx: ai, inicio, sillas: true }}>
        <boxGeometry args={[0.8, 0.8, 0.8]} /><meshStandardMaterial roughness={0.6} />
      </instancedMesh>}
      <Html position={[0, alto + 2.5, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
        <div className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium shadow ${activa ? 'bg-white text-slate-900' : 'bg-slate-900/85 text-white'}`}>
          {a.nombre} · {etiqueta} · {libres}/{a.capacidad}
        </div>
      </Html>
    </group>
  );
}
