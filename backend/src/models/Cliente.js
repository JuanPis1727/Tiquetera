const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('Cliente', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  apellido: { type: DataTypes.STRING(100), allowNull: false },
  email: { type: DataTypes.STRING(160), allowNull: false, unique: true },
  telefono: DataTypes.STRING(30),
  documento: DataTypes.STRING(30),
  creadoEn: { type: DataTypes.DATE }
}, { tableName: 'Clientes', timestamps: false });
