const sequelize = require('../../config/db.config');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/**
 * Reporte financiero de un periodo «AAAA-MM»: ingresos (ventas pagadas del mes) menos egresos (nómina de los eventos del mes).
 * Se guarda en ReportesFinancieros; generarlo de nuevo reemplaza el anterior del mismo periodo.
 */
async function generar(periodo) {
  const [anio, mes] = periodo.split('-').map(Number);
  const [ing] = await sel("SELECT COALESCE(SUM(total), 0) AS total FROM dbo.Ventas WHERE estado = 'pagada' AND YEAR(fecha) = :a AND MONTH(fecha) = :m", { a: anio, m: mes });
  const [egr] = await sel(
    `SELECT COALESCE(SUM(n.valor), 0) AS total FROM dbo.NominasEvento n JOIN dbo.Eventos e ON e.id = n.eventoId WHERE YEAR(e.fechaInicio) = :a AND MONTH(e.fechaInicio) = :m`, { a: anio, m: mes });
  const ingresos = Number(ing.total), egresos = Number(egr.total);
  await sequelize.query('DELETE FROM dbo.ReportesFinancieros WHERE periodo = :p', { replacements: { p: periodo }, logging: false });
  const [r] = await sel('INSERT INTO dbo.ReportesFinancieros (periodo, ingresos, egresos) OUTPUT inserted.* VALUES (:p, :i, :e)', { p: periodo, i: ingresos, e: egresos }); // utilidad es columna calculada
  return r;
}

const listar = () => sel('SELECT id, periodo, ingresos, egresos, utilidad, generadoEn FROM dbo.ReportesFinancieros ORDER BY periodo DESC');

module.exports = { generar, listar };
