const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('Seccion', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  eventoId: { type: DataTypes.INTEGER, allowNull: false },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  precio: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  capacidad: { type: DataTypes.INTEGER, allowNull: false },
  NombreMesh: DataTypes.STRING(100),
  Tribuna: DataTypes.STRING(80),
  NumeroSector: DataTypes.INTEGER,
  ColorHex: DataTypes.STRING(10),
  TieneEspaldar: { type: DataTypes.BOOLEAN, defaultValue: true }
}, { tableName: 'Secciones', timestamps: false });
