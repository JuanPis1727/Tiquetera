const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('Personal', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  documento: { type: DataTypes.STRING(30), allowNull: false, unique: true },
  cargo: { type: DataTypes.STRING(80), allowNull: false },
  tarifaHora: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true }
}, { tableName: 'Personal', timestamps: false });
