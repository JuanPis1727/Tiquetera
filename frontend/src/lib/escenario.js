// Geometría del escenario de un evento: huellas de sectores en planta, tarimas predefinidas y
// sugerencia de sectores que quedan detrás de la tarima. Coordenadas del visor: x, z en planta; y = altura.

export const DIM_TARIMA = { ancho: 24, fondo: 12, alto: 2.5 };
export const ALTO_PUNTO_DE_MIRA = 1.7; // igual que el servidor: techo de la tarima + 1,7 m

const cache = new WeakMap();

function casco(puntos) { // cadena monótona de Andrew
  const p = [...puntos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const mitad = (lista) => {
    const h = [];
    for (const q of lista) { while (h.length >= 2 && cruz(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); }
    h.pop();
    return h;
  };
  return [...mitad(p), ...mitad(p.reverse())];
}

/** Por sector: centroide en planta, huella (casco convexo) y si es de bandeja baja. Se calcula una vez por catálogo. */
export function geometriaSectores(catalogo) {
  let g = cache.get(catalogo);
  if (g) return g;
  const a = catalogo.asientos;
  const acum = new Map();
  for (let i = 0; i < a.id.length; i++) {
    let r = acum.get(a.sectorId[i]);
    if (!r) { r = { sx: 0, sz: 0, n: 0, pts: [] }; acum.set(a.sectorId[i], r); }
    r.sx += a.x[i]; r.sz += a.z[i]; r.n++;
    if (r.n % 8 === 0) r.pts.push([a.x[i], a.z[i]]);
  }
  g = new Map();
  for (const s of catalogo.sectores) {
    const r = acum.get(s.id);
    if (!r) continue;
    g.set(s.id, { id: s.id, tribuna: s.tribuna, numero: s.numeroSector, color: s.colorHex || '#64748b', cx: r.sx / r.n, cz: r.sz / r.n, hull: casco(r.pts), baja: /_Baja$/.test(s.tribuna) });
  }
  cache.set(catalogo, g);
  return g;
}

/** Tarimas predefinidas, pegadas a un extremo de la cancha y mirando al centro. El frente de la tarima es +Z local girado `giro`. */
export function presetTarima(nombre, cancha) {
  const largo = cancha?.largo ?? 84, ancho = cancha?.ancho ?? 54;
  const { ancho: w, fondo: f, alto: h } = DIM_TARIMA;
  const zEnd = largo / 2 - f / 2, xEnd = ancho / 2 - f / 2;
  const base = { ancho: w, fondo: f, alto: h, modelo: 'FESTIVAL' };
  switch (nombre) {
    case 'SUR': return { ...base, x: 0, z: zEnd, giro: Math.PI };
    case 'NORTE': return { ...base, x: 0, z: -zEnd, giro: 0 };
    case 'ORIENTAL': return { ...base, x: xEnd, z: 0, giro: -Math.PI / 2 };
    case 'OCCIDENTAL': return { ...base, x: -xEnd, z: 0, giro: Math.PI / 2 };
    default: return { ...base, x: 0, z: 0, giro: Math.PI }; // CENTRO
  }
}

/** Sectores que quedan detrás de la tarima (sin vista): se sugieren ocultos; el organizador puede cambiarlos. */
export function sugerirOcultos(catalogo, t, { incluirAltas = false } = {}) {
  const ocultos = new Set();
  if (!t || Math.hypot(t.x, t.z) < 20) return ocultos; // tarima central: el público la rodea
  const f = { x: Math.sin(t.giro), z: Math.cos(t.giro) };
  const lat = { x: f.z, z: -f.x };
  for (const s of geometriaSectores(catalogo).values()) {
    const vx = s.cx - t.x, vz = s.cz - t.z;
    const delante = vx * f.x + vz * f.z, lado = vx * lat.x + vz * lat.z;
    if (delante < -t.fondo / 2 && Math.abs(lado) < t.ancho / 2 + 22 && (incluirAltas || s.baja)) ocultos.add(s.id);
  }
  return ocultos;
}

/** `disp` sintético para previsualizar un evento que aún no existe (todo disponible salvo lo oculto). */
export const capacidadDe = (a) => (a.tipo === 'ZONA_NUMERADA' ? (Number(a.filas) || 0) * (Number(a.columnas) || 0) : Number(a.capacidad) || 0);

export function dispBorrador(tarima, ocultos, areas = []) {
  return {
    evento: { id: 0, nombre: 'Borrador', tipoEscenario: tarima ? 'PERSONALIZADO' : 'FUTBOL_360' },
    target: tarima ? [tarima.x, tarima.alto + ALTO_PUNTO_DE_MIRA, tarima.z] : [0, 1, 0],
    tarima: tarima ? { x: tarima.x, y: 0, z: tarima.z, ancho: tarima.ancho, fondo: tarima.fondo, alto: tarima.alto, giro: tarima.giro, modelo: tarima.modelo || 'FESTIVAL', pasarelaLargo: tarima.pasarelaLargo || 0, pasarelaAncho: tarima.pasarelaAncho || 0, islaAncho: tarima.islaAncho || 0, islaFondo: tarima.islaFondo || 0 } : null,
    sectoresOcultos: [...ocultos].sort((a, b) => a - b),
    areas: areas.map((a) => ({ ...a, capacidad: capacidadDe(a), inventarioId: [] })),
    secciones: [], inventarioId: [], noDisponibles: { reservado: [], vendido: [], bloqueado: [] }, misReservas: [],
  };
}
