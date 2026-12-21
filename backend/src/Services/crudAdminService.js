// Operaciones de administración que completan el CRUD del panel: editar eventos, recintos y clientes.
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const portada = require('./portadaService');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });
const run = (sql, replacements) => sequelize.query(sql, { replacements, logging: false });
const ESTADOS_EVENTO = ['borrador', 'publicado', 'agotado', 'finalizado', 'cancelado'];
const limpio = (t) => (t == null ? null : String(t).trim() || null);

// ── Eventos ───────────────────────────────────────────────────────────────────────────────────
async function actualizarEvento(id, { nombre, descripcion, fechaInicio, estado }) {
  const [e] = await sel('SELECT id FROM dbo.Eventos WHERE id = :id', { id });
  if (!e) throw new ErrorHttp(404, 'Evento no encontrado');
  if (estado !== undefined && !ESTADOS_EVENTO.includes(estado)) throw new ErrorHttp(400, `estado debe ser uno de: ${ESTADOS_EVENTO.join(', ')}`);
  let inicio = null;
  if (fechaInicio !== undefined) {
    inicio = new Date(fechaInicio);
    if (Number.isNaN(inicio.getTime())) throw new ErrorHttp(400, 'fechaInicio inválida');
  }
  await run(
    `UPDATE dbo.Eventos SET nombre = COALESCE(:nombre, nombre), descripcion = CASE WHEN :setDesc = 1 THEN :desc ELSE descripcion END,
            fechaInicio = COALESCE(:inicio, fechaInicio), estado = COALESCE(:estado, estado) WHERE id = :id`,
    { id, nombre: limpio(nombre), setDesc: descripcion === undefined ? 0 : 1, desc: limpio(descripcion), inicio, estado: estado ?? null });
  portada.invalidar();
  const [r] = await sel('SELECT id, nombre, descripcion, fechaInicio, estado FROM dbo.Eventos WHERE id = :id', { id });
  return r;
}

// ── Recintos ──────────────────────────────────────────────────────────────────────────────────
const slugDe = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'recinto';

async function crearRecinto({ nombre, direccion, ciudad, departamento, pais, capacidad }) {
  const [ya] = await sel('SELECT id FROM dbo.UbicacionesEvento WHERE nombre = :n AND ciudad = :c', { n: nombre, c: ciudad });
  if (ya) throw new ErrorHttp(409, 'Ya existe un recinto con ese nombre en esa ciudad');
  let slug = slugDe(`${nombre} ${ciudad}`), k = 1;
  while ((await sel('SELECT 1 AS x FROM dbo.UbicacionesEvento WHERE Slug = :s', { s: slug })).length) slug = `${slugDe(`${nombre} ${ciudad}`)}-${++k}`;
  const [r] = await sel(
    `INSERT INTO dbo.UbicacionesEvento (nombre, direccion, ciudad, Departamento, Pais, capacidad, Slug, Tiene3D, TargetDefaultX, TargetDefaultY, TargetDefaultZ, EscalaCancha)
     OUTPUT inserted.id, inserted.nombre, inserted.ciudad, inserted.Departamento AS departamento, inserted.Pais AS pais, inserted.capacidad, inserted.Slug AS slug, inserted.Tiene3D AS tiene3D
     VALUES (:nombre, :direccion, :ciudad, :departamento, :pais, :capacidad, :slug, 0, 0, 1, 0, 1)`,
    { nombre, direccion: limpio(direccion), ciudad, departamento: limpio(departamento), pais: limpio(pais) ?? 'Colombia', capacidad: capacidad ?? null, slug });
  return r;
}

async function actualizarRecinto(id, { nombre, direccion, ciudad, departamento, pais, capacidad }) {
  const [u] = await sel('SELECT id FROM dbo.UbicacionesEvento WHERE id = :id', { id });
  if (!u) throw new ErrorHttp(404, 'Recinto no encontrado');
  await run(
    `UPDATE dbo.UbicacionesEvento SET nombre = COALESCE(:nombre, nombre), ciudad = COALESCE(:ciudad, ciudad),
            direccion = CASE WHEN :sd = 1 THEN :direccion ELSE direccion END, Departamento = CASE WHEN :sp = 1 THEN :departamento ELSE Departamento END,
            Pais = CASE WHEN :sa = 1 THEN :pais ELSE Pais END, capacidad = CASE WHEN :sc = 1 THEN :capacidad ELSE capacidad END WHERE id = :id`,
    { id, nombre: limpio(nombre), ciudad: limpio(ciudad), sd: direccion === undefined ? 0 : 1, direccion: limpio(direccion), sp: departamento === undefined ? 0 : 1, departamento: limpio(departamento),
      sa: pais === undefined ? 0 : 1, pais: limpio(pais), sc: capacidad === undefined ? 0 : 1, capacidad: capacidad ?? null });
  portada.invalidar();
  const [r] = await sel('SELECT id, nombre, direccion, ciudad, Departamento AS departamento, Pais AS pais, capacidad, Slug AS slug, Tiene3D AS tiene3D FROM dbo.UbicacionesEvento WHERE id = :id', { id });
  return r;
}

async function eliminarRecinto(id) {
  const [u] = await sel('SELECT id, nombre, Tiene3D FROM dbo.UbicacionesEvento WHERE id = :id', { id });
  if (!u) throw new ErrorHttp(404, 'Recinto no encontrado');
  if (u.Tiene3D) throw new ErrorHttp(409, `«${u.nombre}» tiene modelo 3D y catálogo de asientos: no se elimina desde el panel`);
  const [{ n }] = await sel('SELECT COUNT(*) AS n FROM dbo.Eventos WHERE ubicacionId = :id', { id });
  if (n > 0) throw new ErrorHttp(409, `El recinto tiene ${n} evento(s): elimínalos primero`);
  await run('DELETE FROM dbo.UbicacionesEvento WHERE id = :id', { id });
}

// ── Clientes ──────────────────────────────────────────────────────────────────────────────────
async function correoLibre(email, exceptoId = 0) {
  const [x] = await sel('SELECT id FROM dbo.Clientes WHERE email = :email AND id <> :id', { email, id: exceptoId });
  if (x) throw new ErrorHttp(409, 'Ya existe un cliente con ese correo');
}
const SEL_CLIENTE = `SELECT c.id, c.nombre, c.apellido, c.email, c.telefono, c.documento, c.creadoEn,
  (SELECT COUNT(*) FROM dbo.Ventas v WHERE v.clienteId = c.id AND v.estado = 'pagada') AS compras FROM dbo.Clientes c WHERE c.id = :id`;

async function crearCliente({ nombre, apellido, email, telefono, documento }) {
  await correoLibre(email);
  const [r] = await sel('INSERT INTO dbo.Clientes (nombre, apellido, email, telefono, documento) OUTPUT inserted.id VALUES (:nombre, :apellido, :email, :telefono, :documento)',
    { nombre, apellido, email, telefono: limpio(telefono), documento: limpio(documento) });
  return (await sel(SEL_CLIENTE, { id: r.id }))[0];
}

async function actualizarCliente(id, { nombre, apellido, email, telefono, documento }) {
  const [c] = await sel('SELECT id FROM dbo.Clientes WHERE id = :id', { id });
  if (!c) throw new ErrorHttp(404, 'Cliente no encontrado');
  if (email !== undefined) await correoLibre(email, id);
  await run(
    `UPDATE dbo.Clientes SET nombre = COALESCE(:nombre, nombre), apellido = COALESCE(:apellido, apellido), email = COALESCE(:email, email),
            telefono = CASE WHEN :st = 1 THEN :telefono ELSE telefono END, documento = CASE WHEN :sd = 1 THEN :documento ELSE documento END WHERE id = :id`,
    { id, nombre: limpio(nombre), apellido: limpio(apellido), email: limpio(email), st: telefono === undefined ? 0 : 1, telefono: limpio(telefono), sd: documento === undefined ? 0 : 1, documento: limpio(documento) });
  return (await sel(SEL_CLIENTE, { id }))[0];
}

async function eliminarCliente(id) {
  const [c] = await sel('SELECT id FROM dbo.Clientes WHERE id = :id', { id });
  if (!c) throw new ErrorHttp(404, 'Cliente no encontrado');
  const [{ n }] = await sel('SELECT COUNT(*) AS n FROM dbo.Ventas WHERE clienteId = :id', { id });
  if (n > 0) throw new ErrorHttp(409, `El cliente tiene ${n} venta(s) registradas: no se puede eliminar (el historial de ventas debe conservarse)`);
  await run('DELETE FROM dbo.Clientes WHERE id = :id', { id });
}

module.exports = { actualizarEvento, crearRecinto, actualizarRecinto, eliminarRecinto, crearCliente, actualizarCliente, eliminarCliente, ESTADOS_EVENTO };
