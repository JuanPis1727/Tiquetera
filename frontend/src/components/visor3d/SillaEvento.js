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
    pieza(0.5, 0.52, 0.09, 0, 0.82, -0.23, COJIN),          // espaldar acolchado
    pieza(0.06, 0.06, 0.42, -0.29, 0.62, 0.0, MARCO),       // brazo izquierdo
    pieza(0.06, 0.06, 0.42, 0.29, 0.62, 0.0, MARCO),        // brazo derecho
    pieza(0.05, 0.62, 0.46, -0.285, 0.31, 0.0, MARCO),      // costado izquierdo, del piso al brazo
    pieza(0.05, 0.62, 0.46, 0.285, 0.31, 0.0, MARCO),       // costado derecho
  ];
  const g = mergeGeometries(partes, false);
  g.computeBoundingBox();
  return g;
})();
// Sin espaldar (tribunas Norte y Sur): asiento acolchado con costados bajos y un travesaño trasero
export const SILLA_SIN = (() => {
  const g = mergeGeometries([
    pieza(0.5, 0.1, 0.48, 0, 0.46, 0.02, COJIN),
    pieza(0.05, 0.4, 0.46, -0.285, 0.2, 0.0, MARCO),
    pieza(0.05, 0.4, 0.46, 0.285, 0.2, 0.0, MARCO),
    pieza(0.52, 0.12, 0.05, 0, 0.3, -0.22, MARCO),
  ], false);
  g.computeBoundingBox();
  return g;
})();
export const SILLA_ANCHO = 0.64, SILLA_FONDO = 0.6; // huella con brazos y marco
export const MATERIAL_SILLA = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
