const sequelize = require('../../config/db.config');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

/** Clientes (quienes han comprado) con el número de compras y lo gastado. */
const listar = ({ q, limite = 200 } = {}) => sel(
  `SELECT TOP (:limite) c.id, c.nombre, c.apellido, c.email, c.telefono, c.documento, c.creadoEn,
          COUNT(CASE WHEN v.estado = 'pagada' THEN 1 END) AS compras, COALESCE(SUM(CASE WHEN v.estado = 'pagada' THEN v.total END), 0) AS gastado
     FROM dbo.Clientes c LEFT JOIN dbo.Ventas v ON v.clienteId = c.id
    WHERE (:q IS NULL OR c.nombre LIKE :like OR c.apellido LIKE :like OR c.email LIKE :like)
    GROUP BY c.id, c.nombre, c.apellido, c.email, c.telefono, c.documento, c.creadoEn ORDER BY gastado DESC, c.creadoEn DESC`,
  { limite, q: q || null, like: `%${q || ''}%` });

module.exports = { listar };
