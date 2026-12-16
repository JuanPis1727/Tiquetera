const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('Usuario', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(120), allowNull: false },
  email: { type: DataTypes.STRING(160), allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING(255), allowNull: false },
  rol: { type: DataTypes.STRING(20), defaultValue: 'operador' },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
  creadoEn: { type: DataTypes.DATE }
}, { tableName: 'Usuarios', timestamps: false });
