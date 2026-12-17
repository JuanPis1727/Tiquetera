import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Silla de evento (zonas numeradas y palcos): asiento acolchado, espaldar, brazos, patas y travesaño.
 * Medidas reales en metros, con el frente hacia +Z y la base en y = 0. Los colores van en los vértices:
 * el cojín es blanco (toma el color del área) y la estructura queda gris oscuro.
 */
function pieza(ancho, alto, fondo, x, y, z, hex) {
  const g = new THREE.BoxGeometry(ancho, alto, fondo).toNonIndexed();
  g.translate(x, y, z);
  const c = new THREE.Color(hex), n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

const MARCO = '#1f2937', COJIN = '#ffffff';
export const SILLA = (() => {
  const partes = [
    pieza(0.5, 0.1, 0.48, 0, 0.46, 0.02, COJIN),            // asiento
    pieza(0.5, 0.5, 0.09, 0, 0.82, -0.23, COJIN),           // espaldar acolchado
    pieza(0.56, 0.06, 0.52, 0, 0.39, 0.02, MARCO),          // bastidor bajo el asiento
    pieza(0.06, 0.06, 0.4, -0.29, 0.62, 0.0, MARCO),        // brazo izquierdo
    pieza(0.06, 0.06, 0.4, 0.29, 0.62, 0.0, MARCO),         // brazo derecho
    pieza(0.05, 0.22, 0.05, -0.29, 0.5, 0.12, MARCO),       // apoyo del brazo izq.
    pieza(0.05, 0.22, 0.05, 0.29, 0.5, 0.12, MARCO),        // apoyo del brazo der.
    pieza(0.58, 0.62, 0.05, 0, 0.77, -0.29, MARCO),         // marco trasero del espaldar
    pieza(0.05, 0.36, 0.05, -0.25, 0.18, 0.22, MARCO),      // patas
    pieza(0.05, 0.36, 0.05, 0.25, 0.18, 0.22, MARCO),
    pieza(0.05, 0.36, 0.05, -0.25, 0.18, -0.24, MARCO),
    pieza(0.05, 0.36, 0.05, 0.25, 0.18, -0.24, MARCO),
    pieza(0.5, 0.04, 0.04, 0, 0.12, 0.22, MARCO),           // travesaño
  ];
  const g = mergeGeometries(partes, false);
  g.computeBoundingBox();
  return g;
})();
export const SILLA_ANCHO = 0.64, SILLA_FONDO = 0.6; // huella con brazos y marco
export const MATERIAL_SILLA = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
