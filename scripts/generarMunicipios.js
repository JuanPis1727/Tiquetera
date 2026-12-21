// Genera frontend/src/lib/municipios.json (departamento -> municipios) desde el listado oficial DIVIPOLA del DANE
// publicado en datos.gov.co. Uso: node scripts/generarMunicipios.js
const fs = require('fs');
const path = require('path');

const URL = 'https://www.datos.gov.co/resource/gdxc-w37w.json?$limit=2000';
// Nombres de departamento como los usa el resto de la app
const DEPTO = { 'BOGOTÁ, D.C.': 'Bogotá D.C.', 'ARCHIPIÉLAGO DE SAN ANDRÉS, PROVIDENCIA Y SANTA CATALINA': 'San Andrés y Providencia' };
const MUNICIPIO = { 'BOGOTÁ, D.C.': 'Bogotá' };
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e']);

const titulo = (t) => t.toLowerCase().split(' ').map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.replace(/(^|[-(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(' ');

(async () => {
  const filas = await (await fetch(URL)).json();
  const salida = {};
  for (const f of filas) {
    const dep = DEPTO[f.dpto] ?? titulo(f.dpto);
    const mun = MUNICIPIO[f.nom_mpio] ?? titulo(f.nom_mpio);
    (salida[dep] ??= []).push(mun);
  }
  for (const d of Object.keys(salida)) salida[d] = [...new Set(salida[d])].sort((a, b) => a.localeCompare(b, 'es'));
  const ordenado = Object.fromEntries(Object.keys(salida).sort((a, b) => a.localeCompare(b, 'es')).map((d) => [d, salida[d]]));
  fs.writeFileSync(path.join(__dirname, '..', 'frontend', 'src', 'lib', 'municipios.json'), JSON.stringify(ordenado));
  console.log(`${Object.keys(ordenado).length} departamentos, ${Object.values(ordenado).flat().length} municipios`);
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
