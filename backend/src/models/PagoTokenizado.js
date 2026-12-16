const { DataTypes } = require('sequelize');
const sequelize = require('../../config/db.config');

module.exports = sequelize.define('PagoTokenizado', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  ventaId: { type: DataTypes.INTEGER, allowNull: false },
  token: { type: DataTypes.STRING(255), allowNull: false },
  marca: DataTypes.STRING(20),
  ultimos4: DataTypes.CHAR(4),
  monto: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  estado: { type: DataTypes.STRING(15), defaultValue: 'pendiente' },
  fecha: { type: DataTypes.DATE }
}, { tableName: 'PagosTokenizados', timestamps: false });
