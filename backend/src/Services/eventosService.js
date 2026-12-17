const zlib = require('zlib');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');

const Q = sequelize.QueryTypes;
const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: Q.SELECT, logging: false });

// ── Cachés ──────────────────────────────────────────────────────────────────────────────────────
// Catálogo físico del recinto: se serializa y comprime UNA vez por recinto (la geometría no se duplica por fecha).
const cacheCatalogo = new Map();   // ubicacionId -> { datos, json, gz, etag }
// Parte estática de una fecha (secciones/precios + ids de inventario): una vez por evento.
const cacheEvento = new Map();     // eventoId -> { datos, json, gz, ... }

const gzipAsync = require('util').promisify(zlib.gzip);
const gz = (s, level = 9) => zlib.gzipSync(s, { level });

async function catalogoDeRecinto(ubicacionId) {
  const hit = cacheCatalogo.get(ubicacionId);
  if (hit) return hit;
  const [u] = await sel('SELECT id, nombre, ModeloGlbUrl, Tiene3D, CanchaLargo, CanchaAncho, EscalaCancha FROM dbo.UbicacionesEvento WHERE id = :id', { id: ubicacionId });
  if (!u) throw new ErrorHttp(404, 'Recinto no encontrado');
  const sectores = await sel(
    `SELECT id, NombreMesh, Tribuna, NumeroSector, ColorHex, TieneEspaldar, Capacidad, PrecioBase FROM dbo.SectoresRecinto WHERE ubicacionId = :id ORDER BY id`, { id: ubicacionId });
  const filas = await sel(
    `SELECT id, sectorId, Fila, Numero, PosX, PosY, PosZ, TieneEspaldar FROM dbo.CatalogoAsientosRecinto WHERE ubicacionId = :id ORDER BY id`, { id: ubicacionId });
  const esc = await sel('SELECT * FROM dbo.EscenarioRecinto WHERE ubicacionId = :id', { id: ubicacionId });
  const ocultos = await sel('SELECT TipoEscenario, sectorId FROM dbo.EscenarioSectorOculto WHERE ubicacionId = :id', { id: ubicacionId });

  const escenarios = {};
  for (const e of esc) {
    escenarios[e.TipoEscenario] = {
      target: [e.TargetX, e.TargetY, e.TargetZ],
      tarima: e.TarimaAncho == null ? null : { x: e.TarimaX, y: e.TarimaY, z: e.TarimaZ, ancho: e.TarimaAncho, fondo: e.TarimaFondo, alto: e.TarimaAlto },
      sectoresOcultos: ocultos.filter((o) => o.TipoEscenario === e.TipoEscenario).map((o) => o.sectorId),
    };
  }
  // Formato columnar: un arreglo por campo.
  const asientos = { id: [], sectorId: [], fila: [], numero: [], x: [], y: [], z: [], espaldar: [] };
  for (const f of filas) {
    asientos.id.push(f.id); asientos.sectorId.push(f.sectorId); asientos.fila.push(f.Fila); asientos.numero.push(f.Numero);
    asientos.x.push(f.PosX); asientos.y.push(f.PosY); asientos.z.push(f.PosZ); asientos.espaldar.push(f.TieneEspaldar ? 1 : 0);
  }
  const datos = {
    recinto: { id: u.id, nombre: u.nombre, modeloGlbUrl: u.ModeloGlbUrl, tiene3D: !!u.Tiene3D, escalaCancha: u.EscalaCancha, cancha: u.CanchaLargo ? { largo: u.CanchaLargo, ancho: u.CanchaAncho } : null },
    escenarios,
    sectores: sectores.map((s) => ({ id: s.id, nombreMesh: s.NombreMesh, tribuna: s.Tribuna, numeroSector: s.NumeroSector, colorHex: s.ColorHex, tieneEspaldar: !!s.TieneEspaldar, capacidad: s.Capacidad, precioBase: Number(s.PrecioBase) })),
    asientos,
  };
  const json = JSON.stringify(datos);
  const entrada = { datos, json, gz: gz(json), etag: `"cat-${ubicacionId}-${filas.length}-${Buffer.byteLength(json)}"` };
  cacheCatalogo.set(ubicacionId, entrada);
  return entrada;
}

async function infoEvento(eventoId) {
  const [ev] = await sel(
    `SELECT e.id, e.nombre, e.estado, e.fechaInicio, e.ubicacionId, e.TipoEscenario, e.TargetX, e.TargetY, e.TargetZ
       FROM dbo.Eventos e WHERE e.id = :id`, { id: eventoId });
  if (!ev) throw new ErrorHttp(404, 'Evento no encontrado');
  return ev;
}

// Zonas de cancha y palcos del evento (geometría + ids de inventario de cada unidad, en orden fila/número).
async function areasDeEvento(eventoId) {
  const areas = await sel(`SELECT id, tipo, nombre, x, z, giro, ancho, fondo, alto, color, precio, capacidad, filas, columnas
                              FROM dbo.EventoArea WHERE eventoId = :id ORDER BY id`, { id: eventoId });
  if (!areas.length) return [];
  const unidades = await sel(`SELECT s.AreaId AS areaId, i.id, i.fila, i.numero FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId
                                WHERE i.eventoId = :id AND s.AreaId IS NOT NULL ORDER BY s.AreaId, i.fila, i.numero`, { id: eventoId });
  const porArea = new Map();
  for (const u of unidades) { if (!porArea.has(u.areaId)) porArea.set(u.areaId, []); porArea.get(u.areaId).push(u); }
  return areas.map((a) => ({ ...a, precio: Number(a.precio), inventarioId: (porArea.get(a.id) || []).map((u) => u.id),
    ...(a.tipo === 'ZONA_NUMERADA' ? { etiquetas: (porArea.get(a.id) || []).map((u) => u.fila + u.numero) } : {}) }));
}

// Parte estática de una fecha: precios por sección y mapa catálogo→inventario.
async function estaticoEvento(eventoId) {
  const hit = cacheEvento.get(eventoId);
  if (hit) return hit;
  const ev = await infoEvento(eventoId);
  const cat = await catalogoDeRecinto(ev.ubicacionId);
  const secciones = await sel('SELECT id, SectorRecintoId, precio FROM dbo.Secciones WHERE eventoId = :id AND AreaId IS NULL ORDER BY id', { id: eventoId });
  const areas = await areasDeEvento(eventoId);
  const inv = await sel('SELECT id, catalogoAsientoId, seccionId FROM dbo.InventarioAsientos WHERE eventoId = :id', { id: eventoId });
  const porCatalogo = new Map(inv.map((r) => [r.catalogoAsientoId, r]));
  const inventarioId = cat.datos.asientos.id.map((cid) => porCatalogo.get(cid)?.id ?? 0); // alineado con el catálogo
  const seccionId = cat.datos.asientos.id.map((cid) => porCatalogo.get(cid)?.seccionId ?? 0);
  let escenario = cat.datos.escenarios[ev.TipoEscenario] || null;
  if (ev.TipoEscenario === 'PERSONALIZADO') { // la tarima la definió el organizador para este evento
    const [t] = await sel('SELECT TarimaX, TarimaY, TarimaZ, TarimaAncho, TarimaFondo, TarimaAlto, TarimaGiro, PasarelaLargo, PasarelaAncho, IslaAncho, IslaFondo, TarimaModelo FROM dbo.EventoEscenario WHERE eventoId = :id', { id: eventoId });
    escenario = t ? { tarima: { x: t.TarimaX, y: t.TarimaY, z: t.TarimaZ, ancho: t.TarimaAncho, fondo: t.TarimaFondo, alto: t.TarimaAlto, giro: t.TarimaGiro, modelo: t.TarimaModelo, pasarelaLargo: t.PasarelaLargo, pasarelaAncho: t.PasarelaAncho, islaAncho: t.IslaAncho, islaFondo: t.IslaFondo } } : null;
  }
  const datos = {
    evento: { id: ev.id, nombre: ev.nombre, estado: ev.estado, fechaInicio: ev.fechaInicio, ubicacionId: ev.ubicacionId, tipoEscenario: ev.TipoEscenario },
    target: [ev.TargetX, ev.TargetY, ev.TargetZ],
    tarima: escenario ? escenario.tarima : null,
    secciones: secciones.map((s) => ({ id: s.id, sectorId: s.SectorRecintoId, precio: Number(s.precio) })),
    inventarioId,
    areas,
  };
  const entrada = { datos, seccionId, head: null, headGz: null };
  cacheEvento.set(eventoId, entrada);
  return entrada;
}

// Parte dinámica: solo lo que NO está disponible (una reserva vencida cuenta como disponible
// aunque el barrido aún no la libere) y los sectores ocultos por el escenario.
async function dinamico(eventoId, sessionId) {
  const [filas, ocultas, mias] = await Promise.all([
    sel(`SELECT id, estado FROM dbo.InventarioAsientos
          WHERE eventoId = :id AND estado IN ('reservado','vendido','bloqueado')
            AND NOT (estado = 'reservado' AND BloqueoExpiraEn <= SYSUTCDATETIME())`, { id: eventoId }),
    sel(`SELECT DISTINCT s.SectorRecintoId AS sectorId FROM dbo.InventarioAsientos a JOIN dbo.Secciones s ON s.id = a.seccionId
          WHERE a.eventoId = :id AND a.estado = 'oculto_escenario'`, { id: eventoId }),
    sessionId
      ? sel(`SELECT id, BloqueoExpiraEn AS expiraEn FROM dbo.InventarioAsientos
              WHERE eventoId = :id AND estado = 'reservado' AND ReservadoPorSessionId = :sid AND BloqueoExpiraEn > SYSUTCDATETIME()`, { id: eventoId, sid: sessionId })
      : [],
  ]);
  const noDisponibles = { reservado: [], vendido: [], bloqueado: [] };
  for (const r of filas) noDisponibles[r.estado].push(r.id);
  return { noDisponibles, sectoresOcultos: ocultas.map((o) => o.sectorId), misReservas: mias };
}

// Respuesta = cabecera estática (serializada y comprimida una vez) + cola dinámica pequeña.
// OJO: el gzip multi-miembro (RFC 1952) no sirve: los navegadores solo descomprimen el primer miembro.
// Se comprime el cuerpo completo en un único flujo (nivel 1, asíncrono para no bloquear el event loop).
async function gzComprimido(est, tail) {
  const clave = tail + est.head.length + est.head.slice(0, 200);
  let buf = cacheGz.get(clave);
  if (!buf) {
    buf = await gzipAsync(est.head + tail, { level: 1 });
    if (cacheGz.size >= 64) cacheGz.delete(cacheGz.keys().next().value);
    cacheGz.set(clave, buf);
  }
  return buf;
}

// Caché del cuerpo ya comprimido por (cabecera estática + cola): si no cambió nada, se reutiliza.
const cacheGz = new Map();
async function responder(est, dyn, aceptaGzip) {
  const tail = `,"noDisponibles":${JSON.stringify(dyn.noDisponibles)},"sectoresOcultos":${JSON.stringify(dyn.sectoresOcultos)},"misReservas":${JSON.stringify(dyn.misReservas)}}`;
  return aceptaGzip
    ? { gzip: true, cuerpo: await gzComprimido(est, tail) }
    : { gzip: false, cuerpo: est.head + tail };
}

// GET /eventos/:id/disponibilidad — SOLO estados y precios de una fecha (el visor ya tiene geometría y .glb).
async function disponibilidad(eventoId, sessionId, aceptaGzip) {
  const est = await estaticoEvento(eventoId);
  if (!est.head) {
    est.head = JSON.stringify({ leyendaEstados: ['disponible', 'reservado', 'vendido', 'bloqueado', 'oculto_escenario'], ...est.datos }).slice(0, -1);
    est.headGz = gz(est.head);
  }
  return responder(est, await dinamico(eventoId, sessionId), aceptaGzip);
}

// GET /eventos/:id/mapa-3d — todo en uno (recinto + geometría + fecha); compatible con la Fase 2.
async function mapa3d(eventoId, sessionId, aceptaGzip) {
  const est = await estaticoEvento(eventoId);
  if (!est.completoHead) {
    const cat = await catalogoDeRecinto(est.datos.evento.ubicacionId);
    const a = cat.datos.asientos;
    const completo = {
      evento: est.datos.evento,
      recinto: { modeloGlbUrl: cat.datos.recinto.modeloGlbUrl, target: est.datos.target, tarima: est.datos.tarima },
      leyendaEstados: ['disponible', 'reservado', 'vendido', 'bloqueado', 'oculto_escenario'],
      secciones: est.datos.secciones.map((s) => {
        const sec = cat.datos.sectores.find((x) => x.id === s.sectorId);
        return { id: s.id, sectorId: s.sectorId, nombreMesh: sec?.nombreMesh, tribuna: sec?.tribuna, numeroSector: sec?.numeroSector, colorHex: sec?.colorHex, tieneEspaldar: sec?.tieneEspaldar, precio: s.precio, capacidad: sec?.capacidad };
      }),
      asientos: { id: est.datos.inventarioId, catalogoId: a.id, seccionId: est.seccionId, fila: a.fila, numero: a.numero, x: a.x, y: a.y, z: a.z, espaldar: a.espaldar },
    };
    est.completoHead = JSON.stringify(completo).slice(0, -1);
    est.completoHeadGz = gz(est.completoHead);
  }
  return responder({ head: est.completoHead, headGz: est.completoHeadGz }, await dinamico(eventoId, sessionId), aceptaGzip);
}

async function listarEventos({ ubicacionId, soloPublicados = true }) {
  return sel(
    `SELECT id, nombre, fechaInicio, ubicacionId, estado, TipoEscenario AS tipoEscenario
       FROM dbo.Eventos WHERE (:u IS NULL OR ubicacionId = :u) AND (:p = 0 OR estado = 'publicado') ORDER BY fechaInicio, id`,
    { u: ubicacionId ?? null, p: soloPublicados ? 1 : 0 });
}

const invalidarCache = (eventoId) => { cacheGz.clear(); return eventoId ? cacheEvento.delete(eventoId) : (cacheEvento.clear(), cacheCatalogo.clear()); };

module.exports = { catalogoDeRecinto, disponibilidad, mapa3d, listarEventos, invalidarCache };
