const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('BoletoEmitido', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ventaId: { type: DataTypes.INTEGER, allowNull: false },
  asientoId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  codigo: { type: DataTypes.STRING(64), allowNull: false, unique: true },
  estado: { type: DataTypes.STRING(15), defaultValue: 'valido' },
  emitidoEn: { type: DataTypes.DATE }
}, { tableName: 'BoletosEmitidos', timestamps: false });
