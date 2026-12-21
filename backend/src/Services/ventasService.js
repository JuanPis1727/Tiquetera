const crypto = require('crypto');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const realtime = require('../realtime/socket');

const Q = sequelize.QueryTypes;

/** Inicia la compra de los asientos reservados por la sesión (ver pagosService: pasarela o modo demostración). */
const comprar = (eventoId, datos) => require('./pagosService').iniciarCompra(eventoId, datos);

// ── Consulta y reembolsos (administración) ───────────────────────────────────────────────────────
const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: Q.SELECT, logging: false });

const listar = ({ eventoId, estado, desde, hasta, limite = 100 } = {}) => sel(
  `SELECT TOP (:limite) v.id, v.total, v.estado, v.fecha, c.nombre + ' ' + c.apellido AS cliente, c.email, u.nombre AS cuenta,
          (SELECT COUNT(*) FROM dbo.BoletosEmitidos b WHERE b.ventaId = v.id) AS boletos,
          (SELECT TOP 1 e.nombre FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos i ON i.id = b.asientoId JOIN dbo.Eventos e ON e.id = i.eventoId WHERE b.ventaId = v.id) AS evento
     FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId LEFT JOIN dbo.Usuarios u ON u.id = v.usuarioId
    WHERE (:estado IS NULL OR v.estado = :estado) AND (:desde IS NULL OR v.fecha >= :desde) AND (:hasta IS NULL OR v.fecha < :hasta)
      AND (:eventoId IS NULL OR EXISTS (SELECT 1 FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos i ON i.id = b.asientoId WHERE b.ventaId = v.id AND i.eventoId = :eventoId))
    ORDER BY v.fecha DESC`, { limite, eventoId: eventoId ?? null, estado: estado ?? null, desde: desde ?? null, hasta: hasta ?? null });

async function detalle(id) {
  const [v] = await sel(`SELECT v.id, v.total, v.Reembolsado AS reembolsado, v.estado, v.fecha, c.nombre + ' ' + c.apellido AS cliente, c.email, c.telefono, u.email AS cuenta
    FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId LEFT JOIN dbo.Usuarios u ON u.id = v.usuarioId WHERE v.id = :id`, { id });
  if (!v) throw new ErrorHttp(404, 'Venta no encontrada');
  const pagos = await sel('SELECT id, marca, ultimos4, monto, estado, fecha FROM dbo.PagosTokenizados WHERE ventaId = :id', { id }); // el token de la pasarela no se expone
  const { describir, SQL_BOLETO } = require('./boletosService');
  const boletos = (await sel(`${SQL_BOLETO} WHERE b.ventaId = :id ORDER BY b.id`, { id })).map(describir);
  const reembolsos = await sel('SELECT id, monto, boletos, motivo, manual, creadoEn FROM dbo.Reembolsos WHERE ventaId = :id ORDER BY id DESC', { id });
  return { ...v, pagos, boletos, reembolsos };
}

/**
 * Reembolso total o parcial. Sin `boletoIds` devuelve todas las boletas de la venta; con ellos, solo esas.
 * Las boletas devueltas se anulan (también su QR) y sus puestos vuelven a estar disponibles. Si la venta se pagó con la pasarela,
 * el dinero se devuelve por ella; con `manual: true` se registra que se devolvió por otro medio (efectivo, transferencia…).
 */
async function reembolsar(id, { boletoIds, motivo, manual = false } = {}, usuarioId = null) {
  const [v] = await sel('SELECT id, estado, total FROM dbo.Ventas WHERE id = :id', { id });
  if (!v) throw new ErrorHttp(404, 'Venta no encontrada');
  if (v.estado !== 'pagada') throw new ErrorHttp(409, 'Solo se reembolsan ventas pagadas');

  const todas = await sel(`SELECT b.id, b.estado, i.id AS asientoId, i.eventoId, i.Precio AS precio FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos i ON i.id = b.asientoId WHERE b.ventaId = :id ORDER BY b.id`, { id });
  const elegidas = boletoIds?.length ? boletoIds.map((bid) => todas.find((b) => b.id === bid) ?? null) : todas.filter((b) => b.estado !== 'anulado');
  if (elegidas.some((b) => !b)) throw new ErrorHttp(400, 'Hay boletas que no pertenecen a esta venta');
  if (!elegidas.length) throw new ErrorHttp(409, 'No quedan boletas por reembolsar en esta venta');
  if (elegidas.some((b) => b.estado === 'usado')) throw new ErrorHttp(409, 'No se puede reembolsar: ya se usaron boletas de esta venta');
  if (elegidas.some((b) => b.estado === 'anulado')) throw new ErrorHttp(409, 'Alguna boleta ya fue reembolsada');
  const monto = elegidas.reduce((t, b) => t + Number(b.precio), 0);

  // El dinero primero: si la pasarela no lo devuelve, no se toca nada
  const [pago] = await sel("SELECT Proveedor, ProveedorTxId FROM dbo.PagosTokenizados WHERE ventaId = :id AND estado IN ('aprobado', 'reembolsado')", { id });
  let proveedorRef = null;
  if (!manual && pago?.Proveedor === 'wompi') proveedorRef = await require('./pagosService').devolverEnWompi(pago.ProveedorTxId, monto);

  const quedan = todas.length - elegidas.length;
  const sinValidas = todas.filter((b) => !elegidas.includes(b)).every((b) => b.estado === 'anulado');
  await sequelize.transaction(async (t) => {
    const ids = elegidas.map((b) => b.id);
    await sequelize.query("UPDATE dbo.BoletosEmitidos SET estado = 'anulado' WHERE id IN (:ids) AND estado = 'valido'", { replacements: { ids }, transaction: t, logging: false });
    await sequelize.query("UPDATE dbo.InventarioAsientos SET estado = 'disponible' WHERE id IN (:ids)", { replacements: { ids: elegidas.map((b) => b.asientoId) }, transaction: t, logging: false });
    await sequelize.query('INSERT INTO dbo.Reembolsos (ventaId, monto, boletos, motivo, manual, proveedorRef, usuarioId) VALUES (:v, :m, :b, :mo, :man, :ref, :u)',
      { replacements: { v: id, m: monto, b: ids.join(','), mo: motivo?.slice(0, 200) ?? null, man: manual ? 1 : 0, ref: proveedorRef, u: usuarioId }, transaction: t, logging: false });
    await sequelize.query('UPDATE dbo.Ventas SET Reembolsado = Reembolsado + :m, estado = CASE WHEN :todo = 1 THEN \'reembolsada\' ELSE estado END WHERE id = :id', { replacements: { m: monto, todo: sinValidas ? 1 : 0, id }, transaction: t, logging: false });
    if (sinValidas) await sequelize.query("UPDATE dbo.PagosTokenizados SET estado = 'reembolsado' WHERE ventaId = :id AND estado = 'aprobado'", { replacements: { id }, transaction: t, logging: false });
  });

  const porEvento = new Map();
  for (const b of elegidas) { const l = porEvento.get(b.eventoId) || []; l.push({ id: b.asientoId, estado: 'disponible' }); porEvento.set(b.eventoId, l); }
  for (const [ev, lista] of porEvento) realtime.asientoActualizado(ev, lista);

  // Aviso por correo a quien compró
  (async () => {
    const [c] = await sel('SELECT c.nombre, c.email FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId WHERE v.id = :id', { id });
    const { SQL_BOLETO, describir } = require('./boletosService');
    const detalles = (await sel(`${SQL_BOLETO} WHERE b.id IN (:ids)`, { ids: elegidas.map((b) => b.id) })).map(describir);
    if (c) await require('./emailService').notificar('reembolso', c.email, { nombre: c.nombre, ventaId: id, monto, boletos: detalles, total: sinValidas && !quedan });
  })().catch((e) => console.error('[correo] reembolso:', e.message));

  return { ventaId: id, estado: sinValidas ? 'reembolsada' : 'pagada', puestosLiberados: elegidas.length, monto, parcial: !sinValidas, manual };
}

module.exports = { comprar, listar, detalle, reembolsar };
