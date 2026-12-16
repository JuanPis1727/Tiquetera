const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('Venta', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  clienteId: { type: DataTypes.INTEGER, allowNull: false },
  usuarioId: DataTypes.INTEGER,
  total: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  estado: { type: DataTypes.STRING(15), defaultValue: 'pendiente' },
  fecha: { type: DataTypes.DATE }
}, { tableName: 'Ventas', timestamps: false });
