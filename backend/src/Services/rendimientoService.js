const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Rendimiento de un evento (boletos vendidos, asistentes e ingresos), recalculado desde las ventas y los accesos y guardado en RendimientosEvento. */
async function calcular(eventoId) {
  const [e] = await sel('SELECT id, nombre FROM dbo.Eventos WHERE id = :id', { id: eventoId });
  if (!e) throw new ErrorHttp(404, 'Evento no encontrado');
  const [r] = await sel(
    `SELECT COUNT(CASE WHEN b.estado <> 'anulado' THEN 1 END) AS vendidos, COUNT(CASE WHEN b.estado = 'usado' THEN 1 END) AS asistentes,
            COALESCE(SUM(CASE WHEN b.estado <> 'anulado' THEN i.Precio END), 0) AS ingresos
       FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos i ON i.id = b.asientoId JOIN dbo.Ventas v ON v.id = b.ventaId
      WHERE i.eventoId = :e AND v.estado = 'pagada'`, { e: eventoId });
  const [ya] = await sel('SELECT id FROM dbo.RendimientosEvento WHERE eventoId = :e', { e: eventoId });
  const valores = { e: eventoId, v: r.vendidos, a: r.asistentes, i: r.ingresos };
  if (ya) await sequelize.query('UPDATE dbo.RendimientosEvento SET boletosVendidos = :v, asistentes = :a, ingresos = :i, actualizadoEn = SYSUTCDATETIME() WHERE eventoId = :e', { replacements: valores, logging: false });
  else await sequelize.query('INSERT INTO dbo.RendimientosEvento (eventoId, boletosVendidos, asistentes, ingresos) VALUES (:e, :v, :a, :i)', { replacements: valores, logging: false });
  const [fila] = await sel('SELECT eventoId, boletosVendidos, asistentes, ingresos, actualizadoEn FROM dbo.RendimientosEvento WHERE eventoId = :e', { e: eventoId });
  return { evento: e.nombre, ...fila, asistencia: fila.boletosVendidos ? Math.round((fila.asistentes / fila.boletosVendidos) * 1000) / 10 : 0 };
}

const listar = () => sel(
  `SELECT r.eventoId, e.nombre AS evento, e.fechaInicio, r.boletosVendidos, r.asistentes, r.ingresos, r.actualizadoEn
     FROM dbo.RendimientosEvento r JOIN dbo.Eventos e ON e.id = r.eventoId ORDER BY e.fechaInicio DESC`);

module.exports = { calcular, listar };
