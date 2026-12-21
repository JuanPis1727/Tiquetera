import municipios from './municipios.json';

// Listas para los selectores de ubicación. Colombia trae todos sus departamentos y municipios;
// en los demás países el departamento y la ciudad se escriben a mano (los campos aceptan cualquier texto).
export const PAISES = [
  'Colombia', 'Argentina', 'Bolivia', 'Brasil', 'Canadá', 'Chile', 'Costa Rica', 'Cuba', 'Ecuador', 'El Salvador', 'España',
  'Estados Unidos', 'Francia', 'Guatemala', 'Honduras', 'Italia', 'México', 'Nicaragua', 'Panamá', 'Paraguay', 'Perú', 'Portugal',
  'Puerto Rico', 'Reino Unido', 'República Dominicana', 'Uruguay', 'Venezuela',
].sort((a, b) => (a === 'Colombia' ? -1 : b === 'Colombia' ? 1 : a.localeCompare(b, 'es')));

// Los 1.122 municipios por departamento (DIVIPOLA, DANE): se regenera con node scripts/generarMunicipios.js
export const COLOMBIA = municipios;

/** Minúsculas y sin tildes, para comparar «bogota» con «Bogotá». */
export const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const departamentosDe = (pais) => (norm(pais) === 'colombia' ? Object.keys(COLOMBIA) : []);

/** Ciudades sugeridas: las del departamento si está elegido; si no, todas las del país (en orden alfabético). */
export function ciudadesDe(pais, departamento) {
  if (norm(pais) !== 'colombia') return [];
  const dep = Object.keys(COLOMBIA).find((d) => norm(d) === norm(departamento));
  if (dep) return COLOMBIA[dep];
  return [...new Set(Object.values(COLOMBIA).flat())].sort((a, b) => a.localeCompare(b, 'es'));
}

/** Departamento al que pertenece una ciudad (si es una sola coincidencia), para completarlo al elegirla. */
export function departamentoDe(pais, ciudad) {
  if (norm(pais) !== 'colombia') return null;
  const en = Object.entries(COLOMBIA).filter(([, l]) => l.some((c) => norm(c) === norm(ciudad)));
  return en.length === 1 ? en[0][0] : null;
}
