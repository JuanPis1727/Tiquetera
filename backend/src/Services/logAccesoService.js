const sequelize = require('../../config/db.config');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Registro de la puerta: cada lectura de QR, con su resultado (permitido, duplicado o denegado). */
const listar = ({ eventoId, resultado, limite = 200 } = {}) => sel(
  `SELECT TOP (:limite) l.id, l.fecha, l.resultado, l.detalle, l.boletoId, u.nombre AS operador, e.nombre AS evento
     FROM dbo.LogAcceso l
     LEFT JOIN dbo.Usuarios u ON u.id = l.usuarioId
     LEFT JOIN dbo.BoletosEmitidos b ON b.id = l.boletoId
     LEFT JOIN dbo.InventarioAsientos i ON i.id = b.asientoId
     LEFT JOIN dbo.Eventos e ON e.id = i.eventoId
    WHERE (:eventoId IS NULL OR i.eventoId = :eventoId) AND (:resultado IS NULL OR l.resultado = :resultado)
    ORDER BY l.fecha DESC`, { limite, eventoId: eventoId ?? null, resultado: resultado ?? null });

module.exports = { listar };
