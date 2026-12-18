const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Inventario de un evento por estado, y por sección (localidad, zona o palco): aforo, vendidas, reservadas y libres. */
async function resumen(eventoId) {
  const [e] = await sel('SELECT id, nombre, fechaInicio FROM dbo.Eventos WHERE id = :id', { id: eventoId });
  if (!e) throw new ErrorHttp(404, 'Evento no encontrado');
  const porEstado = await sel('SELECT estado, COUNT(*) AS n FROM dbo.InventarioAsientos WHERE eventoId = :id GROUP BY estado', { id: eventoId });
  const secciones = await sel(
    `SELECT s.id, s.Tribuna AS tribuna, s.NumeroSector AS sector, s.precio, ar.nombre AS area, ar.tipo AS areaTipo,
            SUM(CASE WHEN i.estado <> 'oculto_escenario' THEN 1 ELSE 0 END) AS aforo,
            SUM(CASE WHEN i.estado = 'vendido' THEN 1 ELSE 0 END) AS vendidas,
            SUM(CASE WHEN i.estado = 'reservado' THEN 1 ELSE 0 END) AS reservadas,
            SUM(CASE WHEN i.estado = 'disponible' THEN 1 ELSE 0 END) AS libres
       FROM dbo.Secciones s
       LEFT JOIN dbo.EventoArea ar ON ar.id = s.AreaId
       LEFT JOIN dbo.InventarioAsientos i ON i.seccionId = s.id
      WHERE s.eventoId = :id GROUP BY s.id, s.Tribuna, s.NumeroSector, s.precio, ar.nombre, ar.tipo ORDER BY s.Tribuna, s.NumeroSector, ar.nombre`, { id: eventoId });
  return { evento: e, porEstado: Object.fromEntries(porEstado.map((r) => [r.estado, r.n])), secciones };
}

module.exports = { resumen };
