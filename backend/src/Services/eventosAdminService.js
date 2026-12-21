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
    `SELECT u.id, u.nombre, u.ciudad, u.Departamento AS departamento, u.Pais AS pais, u.capacidad, u.Slug AS slug, u.Tiene3D AS tiene3D,
            (SELECT COUNT(*) FROM dbo.Eventos e WHERE e.ubicacionId = u.id AND e.estado = 'publicado') AS eventos
       FROM dbo.UbicacionesEvento u ORDER BY u.Tiene3D DESC, u.ciudad, u.nombre`);
}

// Panel de administración: todos los eventos (cualquier estado) con su ocupación.
async function listarEventosAdmin() {
  return sel(
    `SELECT e.id, e.nombre, e.descripcion, e.estado, e.fechaInicio, e.ImagenUrl AS imagenUrl, e.TipoEscenario AS tipoEscenario, u.id AS ubicacionId, u.nombre AS recinto, u.ciudad,
            SUM(CASE WHEN i.estado IN ('disponible','reservado','vendido') THEN 1 ELSE 0 END) AS aforo,
            SUM(CASE WHEN i.estado = 'vendido' THEN 1 ELSE 0 END) AS vendidos,
            SUM(CASE WHEN i.estado = 'reservado' THEN 1 ELSE 0 END) AS reservados
       FROM dbo.Eventos e
       JOIN dbo.UbicacionesEvento u ON u.id = e.ubicacionId
       LEFT JOIN dbo.InventarioAsientos i ON i.eventoId = e.id
      GROUP BY e.id, e.nombre, e.descripcion, e.estado, e.fechaInicio, e.ImagenUrl, e.TipoEscenario, u.id, u.nombre, u.ciudad
      ORDER BY e.fechaInicio DESC, e.id DESC`);
}

const MODELOS_TARIMA = ['FESTIVAL', 'ARCO', 'PLATAFORMA'];
function validarTarima(t) {
  const n = (v, min, max, campo) => {
    const x = Number(v);
    if (!Number.isFinite(x) || x < min || x > max) throw new ErrorHttp(400, `tarima.${campo} fuera de rango (${min} a ${max})`);
    return x;
  };
  const pasarelaLargo = n(t.pasarelaLargo ?? 0, 0, 80, 'pasarelaLargo');
  const pasarelaAncho = pasarelaLargo > 0 ? n(t.pasarelaAncho ?? 4, 1, 20, 'pasarelaAncho') : 0;
  const islaAncho = pasarelaLargo > 0 ? n(t.islaAncho ?? 0, 0, 40, 'islaAncho') : 0;
  const islaFondo = islaAncho > 0 ? n(t.islaFondo ?? islaAncho, 1, 40, 'islaFondo') : 0;
  const modelo = String(t.modelo ?? 'FESTIVAL');
  if (!MODELOS_TARIMA.includes(modelo)) throw new ErrorHttp(400, `tarima.modelo desconocido: ${modelo}`);
  return {
    modelo, pasarelaLargo, pasarelaAncho, islaAncho, islaFondo,
    x: n(t.x, -200, 200, 'x'), z: n(t.z, -200, 200, 'z'), giro: n(t.giro ?? 0, -Math.PI * 2, Math.PI * 2, 'giro'),
    ancho: n(t.ancho, 2, 120, 'ancho'), fondo: n(t.fondo, 2, 80, 'fondo'), alto: n(t.alto, 0, 30, 'alto'),
  };
}

const TIPOS_AREA = ['ZONA_GENERAL', 'ZONA_NUMERADA', 'PALCO'];
const MAX_AREAS = 30, MAX_AFORO_ZONA = 20_000, MAX_PUESTOS_PALCO = 500; // sin tope de negocio: cada palco define sus puestos (500 es solo un límite técnico)


// ── Choque de una zona/palco con la tarima, su pasarela o su isla (las sillas que queden debajo no se verían) ──
const rect = (cx, cz, w, d, giro) => ({ cx, cz, w, d, c: Math.cos(giro || 0), s: Math.sin(giro || 0) });
const aMundo = (t, lx, lz) => [t.x + lx * Math.cos(t.giro || 0) + lz * Math.sin(t.giro || 0), t.z - lx * Math.sin(t.giro || 0) + lz * Math.cos(t.giro || 0)];
function huellasTarima(t) {
  const lista = [rect(t.x, t.z, t.ancho, t.fondo, t.giro)];
  const L = Number(t.pasarelaLargo) || 0, P = Number(t.pasarelaAncho) || 0, IA = Number(t.islaAncho) || 0, IF = Number(t.islaFondo) || 0;
  if (L > 0 && P > 0) {
    const [px, pz] = aMundo(t, 0, t.fondo / 2 + L / 2); lista.push(rect(px, pz, P, L, t.giro));
    if (IA > 0 && IF > 0) { const [ix, iz] = aMundo(t, 0, t.fondo / 2 + L + IF / 2); lista.push(rect(ix, iz, IA, IF, t.giro)); }
  }
  return lista;
}
function seCruzan(A, B) { // teorema del eje separador entre dos rectángulos girados
  const ejes = [[A.c, -A.s], [A.s, A.c], [B.c, -B.s], [B.s, B.c]];
  const esq = (R) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [R.cx + (i * R.w / 2) * R.c + (j * R.d / 2) * R.s, R.cz - (i * R.w / 2) * R.s + (j * R.d / 2) * R.c]);
  const ca = esq(A), cb = esq(B);
  for (const [ex, ez] of ejes) {
    const pa = ca.map(([x, z]) => x * ex + z * ez), pb = cb.map(([x, z]) => x * ex + z * ez);
    if (Math.max(...pa) <= Math.min(...pb) + 0.01 || Math.max(...pb) <= Math.min(...pa) + 0.01) return false;
  }
  return true;
}

// Zonas de cancha y palcos que coloca el organizador (solo conciertos).
function validarAreas(areas) {
  if (!Array.isArray(areas)) throw new ErrorHttp(400, 'areas debe ser un arreglo');
  if (areas.length > MAX_AREAS) throw new ErrorHttp(400, `Máximo ${MAX_AREAS} áreas por evento`);
  const nombres = new Set();
  return areas.map((a, i) => {
    const rotulo = `áreas[${i}]`;
    if (!a || !TIPOS_AREA.includes(a.tipo)) throw new ErrorHttp(400, `${rotulo}.tipo inválido`);
    const nombre = String(a.nombre ?? '').trim();
    if (nombre.length < 2 || nombre.length > 60) throw new ErrorHttp(400, `${rotulo}.nombre debe tener de 2 a 60 caracteres`);
    if (nombres.has(nombre.toLowerCase())) throw new ErrorHttp(400, `Nombre de área repetido: ${nombre}`);
    nombres.add(nombre.toLowerCase());
    const n = (v, min, max, campo) => {
      const x = Number(v);
      if (!Number.isFinite(x) || x < min || x > max) throw new ErrorHttp(400, `${nombre}: ${campo} fuera de rango (${min} a ${max})`);
      return x;
    };
    const ent = (v, min, max, campo) => { const x = n(v, min, max, campo); if (!Number.isInteger(x)) throw new ErrorHttp(400, `${nombre}: ${campo} debe ser entero`); return x; };
    const color = a.color ?? '#22c55e';
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new ErrorHttp(400, `${nombre}: color inválido`);
    const r = {
      tipo: a.tipo, nombre, color, x: n(a.x, -200, 200, 'x'), z: n(a.z, -200, 200, 'z'), giro: n(a.giro ?? 0, -Math.PI * 2, Math.PI * 2, 'giro'),
      ancho: n(a.ancho, 2, 200, 'ancho'), fondo: n(a.fondo, 2, 200, 'fondo'), alto: 0, precio: n(a.precio, PRECIO_MIN, PRECIO_MAX, 'precio'),
      capacidad: 0, filas: null, columnas: null,
    };
    if (a.tipo === 'ZONA_GENERAL') r.capacidad = ent(a.capacidad, 1, MAX_AFORO_ZONA, 'capacidad');
    else if (a.tipo === 'ZONA_NUMERADA') {
      r.filas = ent(a.filas, 1, 26, 'filas'); r.columnas = ent(a.columnas, 1, 60, 'columnas'); r.capacidad = r.filas * r.columnas;
    } else { r.capacidad = ent(a.capacidad, 2, MAX_PUESTOS_PALCO, 'capacidad'); r.alto = 0; /* los palcos van a ras de piso */ }
    return r;
  });
}

// Crea EventoArea + Sección propia + una fila de inventario por unidad vendible (todo en una transacción).
async function insertarAreas(eventoId, areas) {
  let unidades = 0;
  await sequelize.transaction(async (t) => {
    for (const a of areas) {
      const [{ id: areaId }] = await sel(
        `INSERT INTO dbo.EventoArea (eventoId, tipo, nombre, x, z, giro, ancho, fondo, alto, color, precio, capacidad, filas, columnas)
         OUTPUT INSERTED.id AS id VALUES (:e, :tipo, :nombre, :x, :z, :giro, :ancho, :fondo, :alto, :color, :precio, :capacidad, :filas, :columnas)`, { e: eventoId, ...a }, t);
      const [{ id: seccionId }] = await sel(
        `INSERT INTO dbo.Secciones (eventoId, nombre, precio, capacidad, AreaId) OUTPUT INSERTED.id AS id VALUES (:e, :nombre, :precio, :cap, :area)`,
        { e: eventoId, nombre: a.nombre, precio: a.precio, cap: a.capacidad, area: areaId }, t);
      // Unidades 1..capacidad generadas por conjuntos (una sola sentencia, aunque sean miles)
      const fila = a.tipo === 'ZONA_NUMERADA' ? 'CHAR(65 + (n.k - 1) / :cols)' : (a.tipo === 'PALCO' ? "'P'" : "'GA'");
      const numero = a.tipo === 'ZONA_NUMERADA' ? '((n.k - 1) % :cols) + 1' : 'n.k';
      await run(
        `INSERT INTO dbo.InventarioAsientos (seccionId, eventoId, fila, numero, estado, catalogoAsientoId, Precio)
         SELECT :sec, :e, ${fila}, ${numero}, 'disponible', NULL, :precio
           FROM (SELECT TOP (:cap) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS k FROM sys.all_objects x CROSS JOIN sys.all_objects y) n`,
        { sec: seccionId, e: eventoId, precio: a.precio, cap: a.capacidad, cols: a.columnas || 1 }, t);
      unidades += a.capacidad;
    }
  });
  return unidades;
}

async function crearEvento({ ubicacionId, nombre, descripcion, fechaInicio, tipo, tarima, sectoresOcultos = [], precios = [], areas = [] }) {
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
    if (areas.length) throw new ErrorHttp(400, 'Las zonas de cancha y los palcos solo aplican a conciertos');
    const [f] = await sel("SELECT 1 AS ok FROM dbo.EscenarioRecinto WHERE ubicacionId = :u AND TipoEscenario = 'FUTBOL_360'", { u: ubicacionId });
    if (!f) throw new ErrorHttp(409, 'El recinto no tiene escenario de fútbol configurado');
  }

  const areasOk = validarAreas(areas);
  if (tar) for (const a of areasOk) if (huellasTarima(tar).some((h) => seCruzan(rect(a.x, a.z, a.ancho, a.fondo, a.giro), h))) throw new ErrorHttp(400, `"${a.nombre}" se cruza con la tarima, la pasarela o la isla`);

  const eventoId = await sequelize.transaction(async (t) => {
    const [{ id }] = await sel(
      `INSERT INTO dbo.Eventos (nombre, descripcion, fechaInicio, ubicacionId, estado, TipoEscenario, TargetX, TargetY, TargetZ)
       OUTPUT INSERTED.id AS id
       VALUES (:n, :d, :f, :u, 'publicado', :tipo, :tx, :ty, :tz)`,
      { n: nombre, d: descripcion || null, f: inicio, u: ubicacionId, tipo: tipoEscenario, tx: tar ? tar.x : 0, ty: tar ? tar.alto + ALTO_PUNTO_DE_MIRA : 1, tz: tar ? tar.z : 0 }, t);
    if (tar) {
      await run(
        `INSERT INTO dbo.EventoEscenario (eventoId, TarimaX, TarimaY, TarimaZ, TarimaAncho, TarimaFondo, TarimaAlto, TarimaGiro, PasarelaLargo, PasarelaAncho, IslaAncho, IslaFondo, TarimaModelo)
         VALUES (:e, :x, 0, :z, :a, :f, :h, :g, :pl, :pa, :ia, :if, :modelo)`, { modelo: tar.modelo, e: id, x: tar.x, z: tar.z, a: tar.ancho, f: tar.fondo, h: tar.alto, g: tar.giro, pl: tar.pasarelaLargo, pa: tar.pasarelaAncho, ia: tar.islaAncho, if: tar.islaFondo }, t);
      for (const s of new Set(sectoresOcultos)) await run('INSERT INTO dbo.EventoSectorOculto (eventoId, sectorId) VALUES (:e, :s)', { e: id, s }, t);
    }
    return id;
  });

  try {
    const [r] = await sel('EXEC dbo.sp_InicializarInventarioEvento @EventoId = :e, @PreciosJson = :p', { e: eventoId, p: JSON.stringify(precios.map((p) => ({ tribuna: p.tribuna, precio: Number(p.precio) }))) });
    const unidades = areasOk.length ? await insertarAreas(eventoId, areasOk) : 0;
    eventosService.invalidarCache(eventoId);
    return { id: eventoId, nombre, tipoEscenario, asientos: r.asientos, ocultos: r.ocultos, areas: areasOk.length, unidades, ms: r.ms };
  } catch (e) {
    await borrarEvento(eventoId).catch(() => {});
    throw e;
  }
}

async function borrarEvento(eventoId) {
  await sequelize.transaction(async (t) => {
    await run('DELETE FROM dbo.VentaAsientos WHERE asientoId IN (SELECT id FROM dbo.InventarioAsientos WHERE eventoId = :e)', { e: eventoId }, t);
    await run('DELETE FROM dbo.NominasEvento WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.RendimientosEvento WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.InventarioAsientos WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.Secciones WHERE eventoId = :e', { e: eventoId }, t);
    await run('DELETE FROM dbo.EventoArea WHERE eventoId = :e', { e: eventoId }, t);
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
  const [{ ImagenUrl }] = await sel('SELECT ImagenUrl FROM dbo.Eventos WHERE id = :e', { e: eventoId });
  await borrarEvento(eventoId);
  require('./imagenesService').quitarArchivo(ImagenUrl);
}

module.exports = { listarEventosAdmin, listarRecintos, crearEvento, eliminarEvento, _comun: { validarTarima, validarAreas, insertarAreas, huellasTarima, seCruzan, rect, PRECIO_MIN, PRECIO_MAX, MAX_AREAS, ALTO_PUNTO_DE_MIRA } };
