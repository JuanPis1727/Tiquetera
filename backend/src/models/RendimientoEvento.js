const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('RendimientoEvento', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  eventoId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  boletosVendidos: { type: DataTypes.INTEGER, defaultValue: 0 },
  asistentes: { type: DataTypes.INTEGER, defaultValue: 0 },
  ingresos: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  actualizadoEn: { type: DataTypes.DATE }
}, { tableName: 'RendimientosEvento', timestamps: false });
