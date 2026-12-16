const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('InventarioAsiento', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  seccionId: { type: DataTypes.INTEGER, allowNull: false },
  fila: { type: DataTypes.STRING(10), allowNull: false },
  numero: { type: DataTypes.INTEGER, allowNull: false },
  estado: { type: DataTypes.STRING(15), defaultValue: 'disponible' },
  PosX: DataTypes.FLOAT,
  PosY: DataTypes.FLOAT,
  PosZ: DataTypes.FLOAT,
  BloqueoExpiraEn: DataTypes.DATE,
  ReservadoPorSessionId: DataTypes.STRING(100)
}, { tableName: 'InventarioAsientos', timestamps: false });
