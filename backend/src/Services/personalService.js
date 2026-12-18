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

async function actualizar(id, { nombre, cargo, tarifaHora, activo }) {
  const [p] = await sel('SELECT id FROM dbo.Personal WHERE id = :id', { id });
  if (!p) throw new ErrorHttp(404, 'Persona no encontrada');
  const [r] = await sel(
    `UPDATE dbo.Personal SET nombre = COALESCE(:nombre, nombre), cargo = COALESCE(:cargo, cargo), tarifaHora = COALESCE(:tarifa, tarifaHora), activo = COALESCE(:activo, activo)
     OUTPUT inserted.* WHERE id = :id`, { id, nombre: nombre ?? null, cargo: cargo ?? null, tarifa: tarifaHora ?? null, activo: activo === undefined ? null : activo ? 1 : 0 });
  return r;
}

module.exports = { listar, crear, actualizar };
