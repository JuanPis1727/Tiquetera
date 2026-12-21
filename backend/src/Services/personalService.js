const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

const listar = ({ soloActivos } = {}) => sel('SELECT id, nombre, documento, cargo, tarifaHora, activo FROM dbo.Personal WHERE (:a = 0 OR activo = 1) ORDER BY nombre', { a: soloActivos ? 1 : 0 });

async function crear({ nombre, documento, cargo, tarifaHora }) {
  const [ya] = await sel('SELECT id FROM dbo.Personal WHERE documento = :d', { d: documento });
  if (ya) throw new ErrorHttp(409, 'Ya hay una persona con ese documento');
  const [p] = await sel('INSERT INTO dbo.Personal (nombre, documento, cargo, tarifaHora) OUTPUT inserted.* VALUES (:nombre, :documento, :cargo, :tarifaHora)', { nombre, documento, cargo, tarifaHora });
  return p;
}

async function actualizar(id, { nombre, documento, cargo, tarifaHora, activo }) {
  const [p] = await sel('SELECT id FROM dbo.Personal WHERE id = :id', { id });
  if (!p) throw new ErrorHttp(404, 'Persona no encontrada');
  if (documento !== undefined) {
    const [otro] = await sel('SELECT id FROM dbo.Personal WHERE documento = :d AND id <> :id', { d: documento, id });
    if (otro) throw new ErrorHttp(409, 'Ya hay una persona con ese documento');
  }
  const [r] = await sel(
    `UPDATE dbo.Personal SET nombre = COALESCE(:nombre, nombre), documento = COALESCE(:documento, documento), cargo = COALESCE(:cargo, cargo), tarifaHora = COALESCE(:tarifa, tarifaHora), activo = COALESCE(:activo, activo)
     OUTPUT inserted.* WHERE id = :id`, { id, nombre: nombre ?? null, documento: documento ?? null, cargo: cargo ?? null, tarifa: tarifaHora ?? null, activo: activo === undefined ? null : activo ? 1 : 0 });
  return r;
}

async function eliminar(id) {
  const [p] = await sel('SELECT id FROM dbo.Personal WHERE id = :id', { id });
  if (!p) throw new ErrorHttp(404, 'Persona no encontrada');
  const [{ n }] = await sel('SELECT COUNT(*) AS n FROM dbo.NominasEvento WHERE personalId = :id', { id });
  if (n > 0) throw new ErrorHttp(409, `Tiene nómina en ${n} evento(s): desactívala en vez de eliminarla`);
  await sequelize.query('DELETE FROM dbo.Personal WHERE id = :id', { replacements: { id }, logging: false });
}

module.exports = { listar, crear, actualizar, eliminar };
