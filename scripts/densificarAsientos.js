// Densifica scripts/data/atanasio_asientos_base.json (30.444 sillas reconstruidas del .blend)
// hasta el aforo oficial del Atanasio Girardot (44.826), interpolando filas y puestos por sector.
// Uso: node scripts/densificarAsientos.js
const fs = require('fs');
const path = require('path');

// Aforo oficial por bandeja (Platea VIP S06–S10 cuenta dentro de Occidental Alta).
const OBJETIVOS = {
  Oriental_Alta: 7450, Oriental_Baja: 5400,
  Occidental_Alta: 6326, Occidental_Baja: 5100,
  Norte_Alta: 6175, Norte_Baja: 4100,
  Sur_Alta: 6175, Sur_Baja: 4100,
};
const TARGET = Object.values(OBJETIVOS).reduce((a, b) => a + b, 0); // 44.826
const ESPACIADO_IDEAL = 0.45;
const grupoDe = (tribuna) => (tribuna === 'Occidental_Platea_VIP' ? 'Occidental_Alta' : tribuna);
const MAX_FILAS = 26;
const UMBRAL_HUECO = 1.9; // un salto > 1,9 sillas normales entre vecinas se considera un acceso, no una silla faltante
const base = require('./data/atanasio_asientos_base.json');

// Accesos del estadio (Vomitorio_Brocal_*): huella en planta exportada del .blend (scripts/blender/extraer_accesos.py).
// Ninguna silla puede quedar dentro de ellos (ni a menos de MARGEN_ACCESO de su borde).
const MARGEN_ACCESO = 0.3;
const ACCESOS = require('./data/accesos_estadio.json').filter((a) => a.nombre.startsWith('Vomitorio_Brocal_')).map((a) => {
  const xs = a.poligono.map((q) => q[0]), ys = a.poligono.map((q) => q[1]);
  return { ...a, minX: Math.min(...xs) - MARGEN_ACCESO, maxX: Math.max(...xs) + MARGEN_ACCESO, minY: Math.min(...ys) - MARGEN_ACCESO, maxY: Math.max(...ys) + MARGEN_ACCESO };
});
const enPoligono = (px, py, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c; } return c; };
const sobreAcceso = (p) => { // p en coordenadas three (x, y=altura, z); en Blender el plano es (x, -z)
  const bx = p.x, by = -p.z;
  for (const a of ACCESOS) {
    if (bx < a.minX || bx > a.maxX || by < a.minY || by > a.maxY || p.y < a.zmin - 1.5 || p.y > a.zmax + 0.5) continue;
    for (const [dx, dy] of [[0, 0], [MARGEN_ACCESO, 0], [-MARGEN_ACCESO, 0], [0, MARGEN_ACCESO], [0, -MARGEN_ACCESO]]) if (enPoligono(bx + dx, by + dy, a.poligono)) return true;
  }
  return false;
};

const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const lerp = (a, b, t) => a + (b - a) * t;

// curva de una fila parametrizada por longitud de arco, con extrapolación lineal en los extremos
function curva(fila, s0) {
  const pts = fila.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  const acum = [0];
  for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + dist(pts[i - 1], pts[i]));
  const L = acum[acum.length - 1];
  const ext = L + s0; // cada silla ocupa s0 centrado en su punto
  // Huecos = tramos entre dos sillas consecutivas mucho mas separadas que lo normal (accesos, pasillos, escaleras).
  // Ahi no se coloca ninguna silla. Se guardan normalizados en u = (arco + s0/2) / ext.
  const huecos = [];
  for (let i = 1; i < pts.length; i++) {
    const d = acum[i] - acum[i - 1];
    if (d > UMBRAL_HUECO * s0) huecos.push([(acum[i - 1] + s0 * 0.5 + s0 / 2) / ext, (acum[i] - s0 * 0.5 + s0 / 2) / ext]);
  }
  const at = (a) => {
    // a en [-s0/2, L + s0/2]
    let i = 1;
    if (pts.length === 1) return { ...pts[0] };
    if (a <= 0) i = 1; else if (a >= L) i = pts.length - 1; else { while (acum[i] < a) i++; }
    const seg = acum[i] - acum[i - 1] || 1e-9;
    const t = (a - acum[i - 1]) / seg;
    return { x: lerp(pts[i - 1].x, pts[i].x, t), y: lerp(pts[i - 1].y, pts[i].y, t), z: lerp(pts[i - 1].z, pts[i].z, t) };
  };
  return { ext, s0, at, huecos };
}

function s0De(filas) {
  const d = [];
  for (const f of filas) for (let i = 1; i < f.length; i++) d.push(dist(f[i - 1], f[i]));
  if (!d.length) return 0.55;
  d.sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)]; // mediana: no la inflan los accesos
}

// 1) sectores -> filas ordenadas -> curvas densificadas
const sectores = new Map();
for (const s of base) {
  if (!sectores.has(s.sector)) sectores.set(s.sector, { meta: s, filas: new Map() });
  const f = sectores.get(s.sector).filas;
  if (!f.has(s.fila)) f.set(s.fila, []);
  f.get(s.fila).push(s);
}
const orden0 = [];
for (const [sector, { meta, filas }] of sectores) {
  const orden = [...filas.keys()].sort((a, b) => a - b).map((k) => filas.get(k).sort((a, b) => a.numero - b.numero));
  const s0 = s0De(orden);
  orden0.push({ sector, meta, curvas: orden.map((f) => curva(f, s0)) });
}
function unirHuecos(a, b) {
  const l = [...a, ...b].sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const h of l) { const u = out[out.length - 1]; if (u && h[0] <= u[1]) u[1] = Math.max(u[1], h[1]); else out.push([h[0], h[1]]); }
  return out;
}
// t en [0,1] sobre la parte libre de la fila -> u real saltando los huecos
function libreAU(t, huecos, neto) {
  let resto = t * neto, u = 0;
  for (const [h0, h1] of huecos) {
    const libre = h0 - u;
    if (resto <= libre) return u + resto;
    resto -= libre; u = h1;
  }
  return u + resto;
}
function construirFilas(grupo, factor) {
  const res = [];
  for (const { sector, meta, curvas } of orden0) {
    if (grupoDe(meta.tribuna) !== grupo) continue;
    const R = curvas.length;
    const objetivo = R === 1 ? 1 : Math.max(R, Math.min(MAX_FILAS, Math.round(R * factor)));
    for (let r = 0; r < objetivo; r++) {
      const rho = objetivo === 1 ? 0 : (r * (R - 1)) / (objetivo - 1);
      const i = Math.min(Math.floor(rho), Math.max(R - 2, 0)), w = R === 1 ? 0 : rho - i;
      const A = curvas[i], B = curvas[Math.min(i + 1, R - 1)];
      const at0 = (u) => { const a = A.at(-A.s0 / 2 + u * A.ext), b = B.at(-B.s0 / 2 + u * B.ext); return { x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w), z: lerp(a.z, b.z, w) }; };
      const bloqueos = [];
      const PASOS = Math.ceil(lerp(A.ext, B.ext, w) / 0.1);
      for (let k = 0, ini = null; k <= PASOS; k++) {
        const u = k / PASOS, ocupado = k < PASOS && sobreAcceso(at0(u));
        if (ocupado && ini === null) ini = u; else if (!ocupado && ini !== null) { bloqueos.push([ini, u]); ini = null; }
      }
      const huecos = unirHuecos(unirHuecos(A.huecos, B.huecos), bloqueos).map(([h0, h1]) => [Math.max(0, h0), Math.min(1, h1)]);
      const neto = Math.max(0.05, 1 - huecos.reduce((t, h) => t + (h[1] - h[0]), 0));
      const ext = lerp(A.ext, B.ext, w) * neto; // longitud util (sin accesos)
      const at = (u) => {
        const a = A.at(-A.s0 / 2 + u * A.ext), b = B.at(-B.s0 / 2 + u * B.ext);
        return { x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w), z: lerp(a.z, b.z, w) };
      };
      res.push({ sector, meta, fila: r + 1, ext, at, huecos, neto });
    }
  }
  return res;
}

// 2) por bandeja: se elige el nº de filas (tope 26) que deje el espaciado más cercano a 0,45 m
//    y se reparten exactamente los puestos oficiales por mayor resto.
const filasNuevas = [], cuotas = [], espaciados = {};
for (const [grupo, objetivo] of Object.entries(OBJETIVOS)) {
  let mejor = null;
  for (let f = 1.0; f <= 1.6; f += 0.02) {
    const filas = construirFilas(grupo, f);
    const sp = filas.reduce((t, x) => t + x.ext, 0) / objetivo;
    if (!mejor || Math.abs(sp - ESPACIADO_IDEAL) < Math.abs(mejor.sp - ESPACIADO_IDEAL)) mejor = { filas, sp };
  }
  espaciados[grupo] = mejor.sp;
  const base = filasNuevas.length;
  mejor.filas.forEach((f) => filasNuevas.push(f));
  const parte = mejor.filas.map((f, i) => ({ i: base + i, exacto: f.ext / mejor.sp }));
  parte.forEach((c) => { c.n = Math.floor(c.exacto); c.resto = c.exacto - c.n; });
  const faltan = objetivo - parte.reduce((t, c) => t + c.n, 0);
  [...parte].sort((a, b) => b.resto - a.resto).slice(0, faltan).forEach((c) => c.n++);
  parte.forEach((c) => cuotas.push(c));
}
const s = TARGET; // (compatibilidad con el log de abajo)

// 3) generar asientos
const out = [];
for (const c of cuotas) {
  const f = filasNuevas[c.i];
  for (let j = 0; j < c.n; j++) {
    const p = f.at(libreAU((j + 0.5) / c.n, f.huecos, f.neto));
    const m = f.meta;
    out.push({
      tribuna: m.tribuna, sector: m.sector, numero_sector: m.numero_sector,
      color_bloque: m.color_bloque, color_hex: m.color_hex,
      tiene_espaldar: /^(Oriental|Occidental)/.test(m.tribuna),
      fila: f.fila, numero: j + 1,
      x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
    });
  }
}
const dest = path.join(__dirname, '..', 'public', 'data', 'atanasio_asientos.json');
fs.writeFileSync(dest, JSON.stringify(out));

const porTribuna = {};
out.forEach((a) => { const t = porTribuna[a.tribuna] = porTribuna[a.tribuna] || { sillas: 0, sectores: new Set(), filas: 0 }; t.sillas++; t.sectores.add(a.sector); t.filas = Math.max(t.filas, a.fila); });
for (const [g, sp] of Object.entries(espaciados)) console.log(`espaciado ${g.padEnd(16)} ${sp.toFixed(3)} m | objetivo ${OBJETIVOS[g]}`);
for (const [t, v] of Object.entries(porTribuna)) console.log(`${t.padEnd(22)} sectores=${v.sectores.size} filas_max=${v.filas} sillas=${v.sillas}`);
console.log('TOTAL', out.length, '| con espaldar', out.filter((a) => a.tiene_espaldar).length, '| sin espaldar', out.filter((a) => !a.tiene_espaldar).length);
