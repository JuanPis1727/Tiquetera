const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('IngresoMensual', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  anio: { type: DataTypes.SMALLINT, allowNull: false },
  mes: { type: DataTypes.TINYINT, allowNull: false },
  total: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 }
}, { tableName: 'IngresosMensuales', timestamps: false });
