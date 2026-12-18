const sequelize = require('../../config/db.config');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Tablero del panel: totales, ventas por día, ocupación por evento y últimas ventas. Todo sale de Ventas, BoletosEmitidos e InventarioAsientos. */
async function resumen({ dias = 30 } = {}) {
  const [tot] = await sel(`
    SELECT COALESCE(SUM(CASE WHEN v.estado = 'pagada' THEN v.total END), 0) AS ingresos,
           COUNT(CASE WHEN v.estado = 'pagada' THEN 1 END) AS ventas,
           COALESCE(SUM(CASE WHEN v.estado = 'pagada' AND v.fecha >= DATEADD(day, -1, SYSUTCDATETIME()) THEN v.total END), 0) AS ingresos24h,
           COUNT(CASE WHEN v.estado = 'reembolsada' THEN 1 END) AS reembolsos
      FROM dbo.Ventas v`);
  const [bol] = await sel(`SELECT COUNT(CASE WHEN estado <> 'anulado' THEN 1 END) AS emitidos, COUNT(CASE WHEN estado = 'usado' THEN 1 END) AS usados FROM dbo.BoletosEmitidos`);
  const [cli] = await sel('SELECT (SELECT COUNT(*) FROM dbo.Clientes) AS clientes, (SELECT COUNT(*) FROM dbo.Usuarios WHERE rol = \'cliente\') AS cuentas');
  const porDia = await sel(`
    SELECT CONVERT(varchar(10), CAST(v.fecha AS date), 23) AS dia, COUNT(*) AS ventas, SUM(v.total) AS ingresos
      FROM dbo.Ventas v WHERE v.estado = 'pagada' AND v.fecha >= DATEADD(day, :atras, SYSUTCDATETIME())
     GROUP BY CAST(v.fecha AS date) ORDER BY 1`, { atras: -Math.abs(Number(dias) || 30) });
  const eventos = await sel(`
    SELECT e.id, e.nombre, e.fechaInicio,
           SUM(CASE WHEN i.estado = 'vendido' THEN 1 ELSE 0 END) AS vendidos,
           SUM(CASE WHEN i.estado = 'reservado' THEN 1 ELSE 0 END) AS reservados,
           SUM(CASE WHEN i.estado <> 'oculto_escenario' THEN 1 ELSE 0 END) AS aforo,
           COALESCE(SUM(CASE WHEN i.estado = 'vendido' THEN i.Precio END), 0) AS ingresos
      FROM dbo.Eventos e LEFT JOIN dbo.InventarioAsientos i ON i.eventoId = e.id
     WHERE e.fechaInicio >= DATEADD(day, -30, SYSUTCDATETIME()) GROUP BY e.id, e.nombre, e.fechaInicio ORDER BY e.fechaInicio`);
  const ultimas = await sel(`
    SELECT TOP 10 v.id, v.total, v.estado, v.fecha, c.nombre + ' ' + c.apellido AS cliente, c.email,
           (SELECT COUNT(*) FROM dbo.BoletosEmitidos b WHERE b.ventaId = v.id) AS boletos
      FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId ORDER BY v.fecha DESC`);
  return { totales: { ...tot, ...bol, ...cli }, porDia, eventos, ultimas };
}

module.exports = { resumen };
