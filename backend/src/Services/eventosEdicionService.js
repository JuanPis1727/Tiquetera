// Cambios a un evento ya creado: precios, escenario (tarima y localidades ocultas) y zonas/palcos.
// Regla de oro: lo ya vendido o reservado nunca cambia de precio ni se mueve; esos cambios se rechazan con un mensaje claro.
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const eventosService = require('./eventosService');
const portada = require('./portadaService');
const { _comun: c } = require('./eventosAdminService');

const sel = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, transaction, logging: false });
const run = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction, logging: false });
const refrescar = (eventoId) => { eventosService.invalidarCache(eventoId); portada.invalidar(); };

async function evento(eventoId) {
  const [e] = await sel('SELECT id, nombre, ubicacionId, TipoEscenario AS tipoEscenario, estado FROM dbo.Eventos WHERE id = :id', { id: eventoId });
  if (!e) throw new ErrorHttp(404, 'Evento no encontrado');
  return e;
}
const tarimaActual = async (eventoId) => (await sel(
  `SELECT TarimaX AS x, TarimaZ AS z, TarimaGiro AS giro, TarimaAncho AS ancho, TarimaFondo AS fondo, TarimaAlto AS alto, PasarelaLargo AS pasarelaLargo,
          PasarelaAncho AS pasarelaAncho, IslaAncho AS islaAncho, IslaFondo AS islaFondo, TarimaModelo AS modelo FROM dbo.EventoEscenario WHERE eventoId = :e`, { e: eventoId }))[0] ?? null;

const SQL_AREAS = `SELECT a.id, a.tipo, a.nombre, a.x, a.z, a.giro, a.ancho, a.fondo, a.alto, a.color, a.precio, a.capacidad, a.filas, a.columnas,
  (SELECT COUNT(*) FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.AreaId = a.id AND i.estado = 'vendido') AS vendidas,
  (SELECT COUNT(*) FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.AreaId = a.id AND i.estado = 'reservado') AS reservadas
  FROM dbo.EventoArea a WHERE a.eventoId = :e`;

/** Todo lo editable de un evento, con lo vendido de cada parte (para saber qué se puede cambiar). */
async function configuracion(eventoId) {
  const e = await evento(eventoId);
  const precios = await sel(
    `SELECT s.Tribuna AS tribuna, MAX(s.precio) AS precio,
            SUM(CASE WHEN i.estado = 'vendido' THEN 1 ELSE 0 END) AS vendidas, SUM(CASE WHEN i.estado = 'reservado' THEN 1 ELSE 0 END) AS reservadas,
            SUM(CASE WHEN i.estado <> 'oculto_escenario' THEN 1 ELSE 0 END) AS vendibles
       FROM dbo.Secciones s LEFT JOIN dbo.InventarioAsientos i ON i.seccionId = s.id WHERE s.eventoId = :e AND s.AreaId IS NULL GROUP BY s.Tribuna ORDER BY s.Tribuna`, { e: eventoId });
  const esConcierto = e.tipoEscenario === 'PERSONALIZADO';
  const tribunas = esConcierto ? await sel(
    `SELECT sr.Tribuna AS tribuna, COUNT(*) AS sectores, SUM(CASE WHEN o.sectorId IS NOT NULL THEN 1 ELSE 0 END) AS ocultos
       FROM dbo.SectoresRecinto sr LEFT JOIN dbo.EventoSectorOculto o ON o.sectorId = sr.id AND o.eventoId = :e WHERE sr.ubicacionId = :u GROUP BY sr.Tribuna ORDER BY sr.Tribuna`, { e: eventoId, u: e.ubicacionId }) : [];
  return { evento: e, esConcierto, precios, tarima: esConcierto ? await tarimaActual(eventoId) : null, tribunas, areas: esConcierto ? await sel(`${SQL_AREAS} ORDER BY a.id`, { e: eventoId }) : [] };
}

// ── Precios ───────────────────────────────────────────────────────────────────────────────────
async function actualizarPrecios(eventoId, { precios = [], areas = [] }) {
  await evento(eventoId);
  const valida = (p, rotulo) => { const x = Number(p); if (!Number.isFinite(x) || x < c.PRECIO_MIN || x > c.PRECIO_MAX) throw new ErrorHttp(400, `Precio de ${rotulo} fuera de rango (${c.PRECIO_MIN} a ${c.PRECIO_MAX})`); return x; };
  const existentes = new Set((await sel('SELECT DISTINCT Tribuna FROM dbo.Secciones WHERE eventoId = :e AND AreaId IS NULL', { e: eventoId })).map((s) => s.Tribuna));
  const idsArea = new Set((await sel('SELECT id FROM dbo.EventoArea WHERE eventoId = :e', { e: eventoId })).map((a) => a.id));
  for (const p of precios) if (!existentes.has(p.tribuna)) throw new ErrorHttp(400, `Localidad desconocida en este evento: ${p.tribuna}`);
  for (const a of areas) if (!idsArea.has(a.id)) throw new ErrorHttp(400, `La zona ${a.id} no pertenece a este evento`);
  await sequelize.transaction(async (t) => {
    for (const p of precios) {
      const x = valida(p.precio, p.tribuna);
      await run('UPDATE dbo.Secciones SET precio = :p WHERE eventoId = :e AND Tribuna = :t AND AreaId IS NULL', { p: x, e: eventoId, t: p.tribuna }, t);
      // Lo vendido y lo reservado conserva el precio con el que se tomó
      await run(`UPDATE i SET Precio = :p FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId
                  WHERE s.eventoId = :e AND s.Tribuna = :t AND s.AreaId IS NULL AND i.estado IN ('disponible', 'oculto_escenario')`, { p: x, e: eventoId, t: p.tribuna }, t);
    }
    for (const a of areas) {
      const x = valida(a.precio, `la zona ${a.id}`);
      await run('UPDATE dbo.EventoArea SET precio = :p WHERE id = :id', { p: x, id: a.id }, t);
      await run('UPDATE dbo.Secciones SET precio = :p WHERE AreaId = :id', { p: x, id: a.id }, t);
      await run("UPDATE i SET Precio = :p FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.AreaId = :id AND i.estado = 'disponible'", { p: x, id: a.id }, t);
    }
  });
  refrescar(eventoId);
  return { precios: precios.length, areas: areas.length };
}

// ── Escenario: tarima y localidades ocultas ───────────────────────────────────────────────────
async function actualizarEscenario(eventoId, { tarima, tribunasOcultas }) {
  const e = await evento(eventoId);
  if (e.tipoEscenario !== 'PERSONALIZADO') throw new ErrorHttp(409, 'Solo los conciertos tienen tarima configurable');
  const areas = await sel(`${SQL_AREAS}`, { e: eventoId });
  const nueva = tarima ? c.validarTarima(tarima) : null;
  if (nueva) {
    for (const a of areas) {
      if (c.huellasTarima(nueva).some((h) => c.seCruzan(c.rect(a.x, a.z, a.ancho, a.fondo, a.giro), h))) throw new ErrorHttp(400, `La tarima nueva se cruza con «${a.nombre}»: muévela o cambia esa zona primero`);
    }
  }
  let aOcultar = [], aMostrar = [];
  if (tribunasOcultas) {
    const estado = await sel(
      `SELECT sr.id, sr.Tribuna AS tribuna, CASE WHEN o.sectorId IS NULL THEN 0 ELSE 1 END AS oculto
         FROM dbo.SectoresRecinto sr LEFT JOIN dbo.EventoSectorOculto o ON o.sectorId = sr.id AND o.eventoId = :e WHERE sr.ubicacionId = :u`, { e: eventoId, u: e.ubicacionId });
    const conocidas = new Set(estado.map((s) => s.tribuna));
    for (const tri of tribunasOcultas) if (!conocidas.has(tri)) throw new ErrorHttp(400, `Localidad desconocida: ${tri}`);
    const pedidas = new Set(tribunasOcultas);
    for (const tri of conocidas) {
      const sectores = estado.filter((s) => s.tribuna === tri), ocultas = sectores.filter((s) => s.oculto).length;
      const hoyOculta = ocultas > 0, quiere = pedidas.has(tri);
      if (quiere && !hoyOculta) aOcultar.push(...sectores.map((s) => s.id));       // se oculta la localidad completa
      if (!quiere && hoyOculta) aMostrar.push(...sectores.filter((s) => s.oculto).map((s) => s.id));
    }
    if (aOcultar.length) {
      const [{ n }] = await sel(
        `SELECT COUNT(*) AS n FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId
          WHERE s.eventoId = :e AND s.SectorRecintoId IN (:ids) AND i.estado IN ('reservado', 'vendido')`, { e: eventoId, ids: aOcultar });
      if (n > 0) throw new ErrorHttp(409, `No se pueden ocultar esas localidades: ya tienen ${n} puesto(s) vendidos o reservados`);
    }
  }
  await sequelize.transaction(async (t) => {
    if (nueva) {
      await run(
        `UPDATE dbo.EventoEscenario SET TarimaX = :x, TarimaZ = :z, TarimaAncho = :a, TarimaFondo = :f, TarimaAlto = :h, TarimaGiro = :g, PasarelaLargo = :pl, PasarelaAncho = :pa,
                IslaAncho = :ia, IslaFondo = :if, TarimaModelo = :modelo WHERE eventoId = :e`,
        { e: eventoId, x: nueva.x, z: nueva.z, a: nueva.ancho, f: nueva.fondo, h: nueva.alto, g: nueva.giro, pl: nueva.pasarelaLargo, pa: nueva.pasarelaAncho, ia: nueva.islaAncho, if: nueva.islaFondo, modelo: nueva.modelo }, t);
      await run('UPDATE dbo.Eventos SET TargetX = :x, TargetY = :y, TargetZ = :z WHERE id = :e', { e: eventoId, x: nueva.x, y: nueva.alto + c.ALTO_PUNTO_DE_MIRA, z: nueva.z }, t);
    }
    if (aOcultar.length) {
      for (const id of aOcultar) await run('INSERT INTO dbo.EventoSectorOculto (eventoId, sectorId) VALUES (:e, :s)', { e: eventoId, s: id }, t);
      await run(`UPDATE i SET estado = 'oculto_escenario' FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.eventoId = :e AND s.SectorRecintoId IN (:ids) AND i.estado = 'disponible'`, { e: eventoId, ids: aOcultar }, t);
    }
    if (aMostrar.length) {
      await run('DELETE FROM dbo.EventoSectorOculto WHERE eventoId = :e AND sectorId IN (:ids)', { e: eventoId, ids: aMostrar }, t);
      await run(`UPDATE i SET estado = 'disponible' FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.eventoId = :e AND s.SectorRecintoId IN (:ids) AND i.estado = 'oculto_escenario'`, { e: eventoId, ids: aMostrar }, t);
    }
  });
  refrescar(eventoId);
  return { tarima: !!nueva, sectoresOcultados: aOcultar.length, sectoresMostrados: aMostrar.length };
}

// ── Zonas de cancha y palcos ──────────────────────────────────────────────────────────────────
async function exigirConcierto(eventoId) {
  const e = await evento(eventoId);
  if (e.tipoEscenario !== 'PERSONALIZADO') throw new ErrorHttp(409, 'Las zonas y los palcos solo aplican a conciertos');
  return e;
}
async function sinChoqueConTarima(eventoId, a) {
  const tar = await tarimaActual(eventoId);
  if (tar && c.huellasTarima(tar).some((h) => c.seCruzan(c.rect(a.x, a.z, a.ancho, a.fondo, a.giro), h))) throw new ErrorHttp(400, `«${a.nombre}» se cruza con la tarima, la pasarela o la isla`);
}

async function agregarAreas(eventoId, areas) {
  await exigirConcierto(eventoId);
  const actuales = await sel('SELECT nombre FROM dbo.EventoArea WHERE eventoId = :e', { e: eventoId });
  if (actuales.length + areas.length > c.MAX_AREAS) throw new ErrorHttp(400, `Máximo ${c.MAX_AREAS} áreas por evento`);
  const nuevas = c.validarAreas(areas);
  for (const a of nuevas) {
    if (actuales.some((x) => x.nombre.toLowerCase() === a.nombre.toLowerCase())) throw new ErrorHttp(400, `Ya existe una zona llamada «${a.nombre}»`);
    await sinChoqueConTarima(eventoId, a);
  }
  const unidades = await c.insertarAreas(eventoId, nuevas);
  refrescar(eventoId);
  return { areas: nuevas.length, unidades };
}

async function areaDe(eventoId, areaId) {
  const [a] = await sel(`${SQL_AREAS} AND a.id = :id`, { e: eventoId, id: areaId });
  if (!a) throw new ErrorHttp(404, 'Zona no encontrada en este evento');
  return a;
}
const libre = (a) => Number(a.vendidas) === 0 && Number(a.reservadas) === 0;

async function actualizarArea(eventoId, areaId, cambios) {
  await exigirConcierto(eventoId);
  const a = await areaDe(eventoId, areaId);
  const fusion = { tipo: a.tipo, nombre: a.nombre, color: a.color, x: a.x, z: a.z, giro: a.giro, ancho: a.ancho, fondo: a.fondo, precio: a.precio, capacidad: a.capacidad, filas: a.filas, columnas: a.columnas, ...cambios };
  if (cambios.tipo && cambios.tipo !== a.tipo) throw new ErrorHttp(400, 'No se cambia el tipo de una zona: elimínala y crea otra');
  const [v] = c.validarAreas([fusion]);
  const otro = await sel('SELECT id FROM dbo.EventoArea WHERE eventoId = :e AND id <> :id AND LOWER(nombre) = LOWER(:n)', { e: eventoId, id: areaId, n: v.nombre });
  if (otro.length) throw new ErrorHttp(400, `Ya existe una zona llamada «${v.nombre}»`);
  await sinChoqueConTarima(eventoId, v);

  const estructural = v.capacidad !== a.capacidad || (v.filas ?? null) !== (a.filas ?? null) || (v.columnas ?? null) !== (a.columnas ?? null);
  if (estructural) {
    if (!libre(a)) throw new ErrorHttp(409, `«${a.nombre}» ya tiene ${Number(a.vendidas)} vendido(s) y ${Number(a.reservadas)} reservado(s): no se puede cambiar su capacidad`);
    await sequelize.transaction(async (t) => {   // sin ventas: se vuelve a crear con la capacidad nueva
      await run('DELETE FROM dbo.VentaAsientos WHERE asientoId IN (SELECT i.id FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.AreaId = :id)', { id: areaId }, t);
      await run('DELETE FROM dbo.InventarioAsientos WHERE seccionId IN (SELECT id FROM dbo.Secciones WHERE AreaId = :id)', { id: areaId }, t);
      await run('DELETE FROM dbo.Secciones WHERE AreaId = :id', { id: areaId }, t);
      await run('DELETE FROM dbo.EventoArea WHERE id = :id', { id: areaId }, t);
    });
    await c.insertarAreas(eventoId, [v]);
  } else {
    await sequelize.transaction(async (t) => {
      await run('UPDATE dbo.EventoArea SET nombre = :n, color = :co, x = :x, z = :z, giro = :g, ancho = :an, fondo = :fo, precio = :p WHERE id = :id', { id: areaId, n: v.nombre, co: v.color, x: v.x, z: v.z, g: v.giro, an: v.ancho, fo: v.fondo, p: v.precio }, t);
      await run('UPDATE dbo.Secciones SET nombre = :n, precio = :p WHERE AreaId = :id', { id: areaId, n: v.nombre, p: v.precio }, t);
      await run("UPDATE i SET Precio = :p FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.AreaId = :id AND i.estado = 'disponible'", { id: areaId, p: v.precio }, t);
    });
  }
  refrescar(eventoId);
  return { recreada: estructural };
}

async function eliminarArea(eventoId, areaId) {
  await exigirConcierto(eventoId);
  const a = await areaDe(eventoId, areaId);
  if (!libre(a)) throw new ErrorHttp(409, `«${a.nombre}» ya tiene ${Number(a.vendidas)} vendido(s) y ${Number(a.reservadas)} reservado(s): no se puede eliminar`);
  await sequelize.transaction(async (t) => {
    await run('DELETE FROM dbo.VentaAsientos WHERE asientoId IN (SELECT i.id FROM dbo.InventarioAsientos i JOIN dbo.Secciones s ON s.id = i.seccionId WHERE s.AreaId = :id)', { id: areaId }, t);
    await run('DELETE FROM dbo.InventarioAsientos WHERE seccionId IN (SELECT id FROM dbo.Secciones WHERE AreaId = :id)', { id: areaId }, t);
    await run('DELETE FROM dbo.Secciones WHERE AreaId = :id', { id: areaId }, t);
    await run('DELETE FROM dbo.EventoArea WHERE id = :id', { id: areaId }, t);
  });
  refrescar(eventoId);
}

module.exports = { configuracion, actualizarPrecios, actualizarEscenario, agregarAreas, actualizarArea, eliminarArea };
