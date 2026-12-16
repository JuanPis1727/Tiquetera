const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('NominaEvento', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  eventoId: { type: DataTypes.INTEGER, allowNull: false },
  personalId: { type: DataTypes.INTEGER, allowNull: false },
  horas: { type: DataTypes.DECIMAL(6, 2), allowNull: false },
  valor: { type: DataTypes.DECIMAL(12, 2), allowNull: false }
}, { tableName: 'NominasEvento', timestamps: false });
