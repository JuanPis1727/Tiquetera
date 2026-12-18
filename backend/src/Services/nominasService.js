const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Nómina de un evento: horas trabajadas por el personal; el valor es horas × tarifa por hora. */
async function listar(eventoId) {
  const filas = await sel(
    `SELECT n.id, n.eventoId, n.personalId, p.nombre, p.cargo, n.horas, n.valor
       FROM dbo.NominasEvento n JOIN dbo.Personal p ON p.id = n.personalId WHERE n.eventoId = :eventoId ORDER BY p.nombre`, { eventoId });
  return { filas, total: filas.reduce((t, f) => t + Number(f.valor), 0) };
}

async function registrar(eventoId, { personalId, horas }) {
  const [e] = await sel('SELECT id FROM dbo.Eventos WHERE id = :id', { id: eventoId });
  if (!e) throw new ErrorHttp(404, 'Evento no encontrado');
  const [p] = await sel('SELECT id, tarifaHora, activo FROM dbo.Personal WHERE id = :id', { id: personalId });
  if (!p) throw new ErrorHttp(404, 'Persona no encontrada');
  if (!p.activo) throw new ErrorHttp(409, 'La persona está inactiva');
  const valor = Math.round(Number(p.tarifaHora) * horas * 100) / 100;
  const [ya] = await sel('SELECT id FROM dbo.NominasEvento WHERE eventoId = :e AND personalId = :p', { e: eventoId, p: personalId });
  const [r] = ya
    ? await sel('UPDATE dbo.NominasEvento SET horas = :h, valor = :v OUTPUT inserted.* WHERE id = :id', { h: horas, v: valor, id: ya.id })
    : await sel('INSERT INTO dbo.NominasEvento (eventoId, personalId, horas, valor) OUTPUT inserted.* VALUES (:e, :p, :h, :v)', { e: eventoId, p: personalId, h: horas, v: valor });
  return r;
}

async function quitar(eventoId, personalId) {
  await sequelize.query('DELETE FROM dbo.NominasEvento WHERE eventoId = :e AND personalId = :p', { replacements: { e: eventoId, p: personalId }, logging: false });
}

module.exports = { listar, registrar, quitar };
