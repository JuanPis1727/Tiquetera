const sequelize = require('../../config/db.config');
const Usuario = require('./Usuario');
const Cliente = require('./Cliente');
const UbicacionEvento = require('./UbicacionEvento');
const Evento = require('./Evento');
const Seccion = require('./Seccion');
const InventarioAsiento = require('./InventarioAsiento');
const Venta = require('./Venta');
const PagoTokenizado = require('./PagoTokenizado');
const BoletoEmitido = require('./BoletoEmitido');
const LogAcceso = require('./LogAcceso');
const Personal = require('./Personal');
const NominaEvento = require('./NominaEvento');
const IngresoMensual = require('./IngresoMensual');
const RendimientoEvento = require('./RendimientoEvento');
const ReporteFinanciero = require('./ReporteFinanciero');

UbicacionEvento.hasMany(Evento, { foreignKey: 'ubicacionId' });
Evento.belongsTo(UbicacionEvento, { foreignKey: 'ubicacionId' });
Evento.hasMany(Seccion, { foreignKey: 'eventoId' });
Seccion.belongsTo(Evento, { foreignKey: 'eventoId' });
Seccion.hasMany(InventarioAsiento, { foreignKey: 'seccionId' });
InventarioAsiento.belongsTo(Seccion, { foreignKey: 'seccionId' });
Cliente.hasMany(Venta, { foreignKey: 'clienteId' });
Venta.belongsTo(Cliente, { foreignKey: 'clienteId' });
Usuario.hasMany(Venta, { foreignKey: 'usuarioId' });
Venta.belongsTo(Usuario, { foreignKey: 'usuarioId' });
Venta.hasMany(PagoTokenizado, { foreignKey: 'ventaId' });
PagoTokenizado.belongsTo(Venta, { foreignKey: 'ventaId' });
Venta.hasMany(BoletoEmitido, { foreignKey: 'ventaId' });
BoletoEmitido.belongsTo(Venta, { foreignKey: 'ventaId' });
InventarioAsiento.hasOne(BoletoEmitido, { foreignKey: 'asientoId' });
BoletoEmitido.belongsTo(InventarioAsiento, { foreignKey: 'asientoId' });
BoletoEmitido.hasMany(LogAcceso, { foreignKey: 'boletoId' });
LogAcceso.belongsTo(BoletoEmitido, { foreignKey: 'boletoId' });
Usuario.hasMany(LogAcceso, { foreignKey: 'usuarioId' });
LogAcceso.belongsTo(Usuario, { foreignKey: 'usuarioId' });
Evento.hasMany(NominaEvento, { foreignKey: 'eventoId' });
NominaEvento.belongsTo(Evento, { foreignKey: 'eventoId' });
Personal.hasMany(NominaEvento, { foreignKey: 'personalId' });
NominaEvento.belongsTo(Personal, { foreignKey: 'personalId' });
Evento.hasOne(RendimientoEvento, { foreignKey: 'eventoId' });
RendimientoEvento.belongsTo(Evento, { foreignKey: 'eventoId' });

module.exports = {
  sequelize, Usuario, Cliente, UbicacionEvento, Evento, Seccion, InventarioAsiento, Venta,
  PagoTokenizado, BoletoEmitido, LogAcceso, Personal, NominaEvento, IngresoMensual,
  RendimientoEvento, ReporteFinanciero,
};
