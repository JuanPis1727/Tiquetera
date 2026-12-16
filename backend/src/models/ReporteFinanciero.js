const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('ReporteFinanciero', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  periodo: { type: DataTypes.STRING(20), allowNull: false, unique: true },
  ingresos: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  egresos: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  utilidad: { type: DataTypes.VIRTUAL, get() { return Number(this.ingresos) - Number(this.egresos); } },
  generadoEn: { type: DataTypes.DATE }
}, { tableName: 'ReportesFinancieros', timestamps: false });
