// Creación y baja de eventos por parte de un organizador: recinto, fecha, precios por localidad y escenario (tarima).
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const eventosService = require('./eventosService');

const Q = sequelize.QueryTypes;
const sel = (sql, replacements, t) => sequelize.query(sql, { replacements, type: Q.SELECT, transaction: t, logging: false });
const run = (sql, replacements, t) => sequelize.query(sql, { replacements, transaction: t, logging: false });

const PRECIO_MIN = 1000, PRECIO_MAX = 50_000_000;
const ALTO_PUNTO_DE_MIRA = 1.7; // el público mira a la altura de los artistas: techo de la tarima + 1,7 m

async function listarRecintos() {
  return sel(
    `SELECT u.id, u.nombre, u.ciudad, u.capacidad, u.Slug AS slug, u.Tiene3D AS tiene3D,
            (SELECT COUNT(*) FROM dbo.Eventos e WHERE e.ubicacionId = u.id AND e.estado = 'publicado') AS eventos
       FROM dbo.UbicacionesEvento u ORDER BY u.Tiene3D DESC, u.ciudad, u.nombre`);
}

// Panel de administración: todos los eventos (cualquier estado) con su ocupación.
async function listarEventosAdmin() {
  return sel(
    `SELECT e.id, e.nombre, e.estado, e.fechaInicio, e.TipoEscenario AS tipoEscenario, u.id AS ubicacionId, u.nombre AS recinto, u.ciudad,
            SUM(CASE WHEN i.estado IN ('disponible','reservado','vendido') THEN 1 ELSE 0 END) AS aforo,
            SUM(CASE WHEN i.estado = 'vendido' THEN 1 ELSE 0 END) AS vendidos,
            SUM(CASE WHEN i.estado = 'reservado' THEN 1 ELSE 0 END) AS reservados
       FROM dbo.Eventos e
       JOIN dbo.UbicacionesEvento u ON u.id = e.ubicacionId
       LEFT JOIN dbo.InventarioAsientos i ON i.eventoId = e.id
      GROUP BY e.id, e.nombre, e.estado, e.fechaInicio, e.TipoEscenario, u.id, u.nombre, u.ciudad
      ORDER BY e.fechaInicio DESC, e.id DESC`);
}

function validarTarima(t) {
  const n = (v, min, max, campo) => {
    const x = Number(v);
    if (!Number.isFinite(x) || x < min || x > max) throw new ErrorHttp(400, `tarima.${campo} fuera de rango (${min} a ${max})`);
    return x;
  };
  return {
    x: n(t.x, -200, 200, 'x'), z: n(t.z, -200, 200, 'z'), giro: n(t.giro ?? 0, -Math.PI * 2, Math.PI * 2, 'giro'),
    ancho: n(t.ancho, 2, 120, 'ancho'), fondo: n(t.fondo, 2, 80, 'fondo'), alto: n(t.alto, 0, 30, 'alto'),
  };
}

async function crearEvento({ ubicacionId, nombre, descripcion, fechaInicio, tipo, tarima, sectoresOcultos = [], precios = [] }) {
  const [rec] = await sel('SELECT id, nombre, Tiene3D FROM dbo.UbicacionesEvento WHERE id = :id', { id: ubicacionId });
  if (!rec) throw new ErrorHttp(404, 'Recinto no encontrado');
  if (!rec.Tiene3D) throw new ErrorHttp(409, `El recinto «${rec.nombre}» aún no tiene modelo 3D: no se pueden crear eventos en él`);

  const inicio = new Date(fechaInicio);
  if (Number.isNaN(inicio.getTime())) throw new ErrorHttp(400, 'fechaInicio inválida');
  if (inicio.getTime() < Date.now() - 60_000) throw new ErrorHttp(400, 'La fecha del evento debe ser futura');

  const sectores = await sel('SELECT id, Tribuna FROM dbo.SectoresRecinto WHERE ubicacionId = :u', { u: ubicacionId });
  const tribunas = new Set(sectores.map((s) => s.Tribuna));
  const idsSector = new Set(sectores.map((s) => s.id));

  const vistos = new Set();
  for (const p of precios) {
    if (!tribunas.has(p.tribuna)) throw new ErrorHttp(400, `Localidad desconocida: ${p.tribuna}`);
    if (vistos.has(p.tribuna)) throw new ErrorHttp(400, `Localidad repetida: ${p.tribuna}`);
    vistos.add(p.tribuna);
    if (!Number.isFinite(Number(p.precio)) || p.precio < PRECIO_MIN || p.precio > PRECIO_MAX) {
      throw new ErrorHttp(400, `Precio de ${p.tribuna} fuera de rango (${PRECIO_MIN} a ${PRECIO_MAX})`);
    }
  }
  for (const id of sectoresOcultos) if (!idsSector.has(id)) throw new ErrorHttp(400, `El sector ${id} no pertenece al recinto`);

  const esConcierto = tipo === 'CONCIERTO';
  let tar = null, tipoEscenario = 'FUTBOL_360';
  if (esConcierto) {
    if (!tarima) throw new ErrorHttp(400, 'Un concierto requiere la configuración de la tarima');
    tar = validarTarima(tarima);
    tipoEscenario = 'PERSONALIZADO';
  } else {
    const [f] = await sel("SELECT 1 AS ok FROM dbo.EscenarioRecinto WHERE ubicacionId = :u AND TipoEscenario = 'FUTBOL_360'", { u: ubicacionId });
    if (!f) throw new ErrorHttp(409, 'El recinto no tiene escenario de fútbol configurado');
  }

  const eventoId = await sequelize.transaction(async (t) => {
    const [{ id }] = await sel(
      `INSERT INTO dbo.Eventos (nombre, descripcion, fechaInicio, ubicacionId, estado, TipoEscenario, TargetX, TargetY, TargetZ)
       OUTPUT INSERTED.id AS id
       VALUES (:n, :d, :f, :u, 'publicado', :tipo, :tx, :ty, :tz)`,
      { n: nombre, d: descripcion || null, f: inicio, u: ubicacionId, tipo: tipoEscenario, tx: tar ? tar.x : 0, ty: tar ? tar.alto + ALTO_PUNTO_DE_MIRA : 1, tz: tar ? tar.z : 0 }, t);
    if (tar) {
      await run(
        `INSERT INTO dbo.EventoEscenario (eventoId, TarimaX, TarimaY, TarimaZ, TarimaAncho, TarimaFondo, TarimaAlto, TarimaGiro)
         VALUES (:e, :x, 0, :z, :a, :f, :h, :g)`, { e: id, x: tar.x, z: tar.z, a: tar.ancho, f: tar.fondo, h: tar.alto, g: tar.giro }, t);
      for (const s of new Set(sectoresOcultos)) await run('INSERT INTO dbo.EventoSectorOculto (eventoId, sectorId) VALUES (:e, :s)', { e: id, s }, t);
    }
    return id;
  });

  try {
    const [r] = await sel('EXEC dbo.sp_InicializarInventarioEvento @EventoId = :e, @PreciosJson = :p', { e: eventoId, p: JSON.stringify(precios.map((p) => ({ tribuna: p.tribuna, precio: Number(p.precio) }))) });
    eventosService.invalidarCache(eventoId);
    return { id: eventoId, nombre, tipoEscenario, asientos: r.asientos, ocultos: r.ocultos, ms: r.ms };
  } catch (e) {
    await borrarEvento(eventoId).catch(() => {});
    throw e;
  }
}

async function borrarEvento(eventoId) {
  await sequelize.transaction(async (t) => {
    await run('DELETE FROM dbo.InventarioAsientos WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.Secciones WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.EventoSectorOculto WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.EventoEscenario WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.Eventos WHERE id = :e', { e: eventoId }, t);
  });
  eventosService.invalidarCache(eventoId);
}

async function eliminarEvento(eventoId) {
  const [ev] = await sel('SELECT id FROM dbo.Eventos WHERE id = :e', { e: eventoId });
  if (!ev) throw new ErrorHttp(404, 'Evento no encontrado');
  const [{ n }] = await sel('SELECT COUNT(*) AS n FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos a ON a.id = b.asientoId WHERE a.eventoId = :e', { e: eventoId });
  if (n > 0) throw new ErrorHttp(409, 'El evento ya tiene boletos emitidos: no se puede eliminar');
  await borrarEvento(eventoId);
}

module.exports = { listarEventosAdmin, listarRecintos, crearEvento, eliminarEvento };
