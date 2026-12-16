const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('Evento', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(200), allowNull: false },
  descripcion: DataTypes.TEXT,
  fechaInicio: { type: DataTypes.DATE, allowNull: false },
  fechaFin: DataTypes.DATE,
  ubicacionId: { type: DataTypes.INTEGER, allowNull: false },
  estado: { type: DataTypes.STRING(20), defaultValue: 'borrador' },
  creadoEn: { type: DataTypes.DATE },
  TipoEscenario: { type: DataTypes.STRING(10), defaultValue: 'FUTBOL' },
  TargetX: { type: DataTypes.FLOAT, defaultValue: 0 },
  TargetY: { type: DataTypes.FLOAT, defaultValue: 1 },
  TargetZ: { type: DataTypes.FLOAT, defaultValue: 0 }
}, { tableName: 'Eventos', timestamps: false });
