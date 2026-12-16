const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('UbicacionEvento', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  direccion: DataTypes.STRING(200),
  ciudad: { type: DataTypes.STRING(100), allowNull: false },
  capacidad: { type: DataTypes.INTEGER, allowNull: false },
  ModeloGlbUrl: DataTypes.STRING(255),
  TargetDefaultX: { type: DataTypes.FLOAT, defaultValue: 0 },
  TargetDefaultY: { type: DataTypes.FLOAT, defaultValue: 0 },
  TargetDefaultZ: { type: DataTypes.FLOAT, defaultValue: 0 }
}, { tableName: 'UbicacionesEvento', timestamps: false });
