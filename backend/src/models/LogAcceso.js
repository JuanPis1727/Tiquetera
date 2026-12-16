const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('LogAcceso', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  boletoId: DataTypes.INTEGER,
  usuarioId: DataTypes.INTEGER,
  resultado: { type: DataTypes.STRING(15), allowNull: false },
  detalle: DataTypes.STRING(255),
  fecha: { type: DataTypes.DATE }
}, { tableName: 'LogAcceso', timestamps: false });
