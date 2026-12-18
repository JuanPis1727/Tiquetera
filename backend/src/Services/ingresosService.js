const sequelize = require('../../config/db.config');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Ingresos por mes de las ventas pagadas; se recalculan y se guardan en IngresosMensuales. */
async function recalcular(anio) {
  const meses = await sel(
    `SELECT MONTH(fecha) AS mes, SUM(total) AS total FROM dbo.Ventas WHERE estado = 'pagada' AND YEAR(fecha) = :anio GROUP BY MONTH(fecha)`, { anio });
  await sequelize.transaction(async (t) => {
    await sequelize.query('DELETE FROM dbo.IngresosMensuales WHERE anio = :anio', { replacements: { anio }, transaction: t, logging: false });
    for (const m of meses) {
      await sequelize.query('INSERT INTO dbo.IngresosMensuales (anio, mes, total) VALUES (:anio, :mes, :total)', { replacements: { anio, mes: m.mes, total: m.total }, transaction: t, logging: false });
    }
  });
  return sel('SELECT anio, mes, total FROM dbo.IngresosMensuales WHERE anio = :anio ORDER BY mes', { anio });
}

module.exports = { recalcular };
