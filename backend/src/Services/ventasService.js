const crypto = require('crypto');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const realtime = require('../realtime/socket');

const Q = sequelize.QueryTypes;

/**
 * Confirma la compra de los asientos que `sessionId` tiene reservados y vigentes en el evento.
 * Todo ocurre en una transacción: Venta -> PagoTokenizado -> BoletosEmitidos -> asientos 'vendido'.
 * NOTA: no hay pasarela de pago real; se registra el token entregado por el cliente como aprobado.
 */
async function comprar(eventoId, { sessionId, cliente, pago, usuarioId = null }) {
  const r = await sequelize.transaction(async (t) => {
    const asientos = await sequelize.query(
      `SELECT a.id, a.Precio AS precio
         FROM dbo.InventarioAsientos a WITH (UPDLOCK, ROWLOCK)
         JOIN dbo.Secciones s ON s.id = a.seccionId
        WHERE s.eventoId = :eventoId AND a.estado = 'reservado' AND a.ReservadoPorSessionId = :sid
          AND a.BloqueoExpiraEn > SYSUTCDATETIME()
        ORDER BY a.id`,
      { replacements: { eventoId, sid: sessionId }, type: Q.SELECT, transaction: t, logging: false },
    );
    if (!asientos.length) throw new ErrorHttp(409, 'No hay asientos reservados vigentes para esta sesión (la reserva pudo expirar)');
    const total = asientos.reduce((s, a) => s + Number(a.precio), 0);

    // Cliente: se busca por email y se crea si no existe.
    let [c] = await sequelize.query('SELECT id FROM dbo.Clientes WHERE email = :email', { replacements: { email: cliente.email }, type: Q.SELECT, transaction: t, logging: false });
    if (!c) {
      await sequelize.query(
        'INSERT INTO dbo.Clientes (nombre, apellido, email, telefono, documento) VALUES (:nombre, :apellido, :email, :telefono, :documento)',
        { replacements: { telefono: null, documento: null, ...cliente }, transaction: t, logging: false },
      );
      [c] = await sequelize.query('SELECT id FROM dbo.Clientes WHERE email = :email', { replacements: { email: cliente.email }, type: Q.SELECT, transaction: t, logging: false });
    }

    const [venta] = await sequelize.query(
      `INSERT INTO dbo.Ventas (clienteId, usuarioId, total, estado) OUTPUT inserted.id, inserted.fecha VALUES (:c, :u, :total, 'pagada')`,
      { replacements: { c: c.id, u: usuarioId, total }, type: Q.SELECT, transaction: t, logging: false },
    );
    await sequelize.query(
      `INSERT INTO dbo.PagosTokenizados (ventaId, token, marca, ultimos4, monto, estado) VALUES (:v, :token, :marca, :u4, :monto, 'aprobado')`,
      { replacements: { v: venta.id, token: pago.token, marca: pago.marca || null, u4: pago.ultimos4 || null, monto: total }, transaction: t, logging: false },
    );
    const boletos = asientos.map((a) => ({ asientoId: a.id, codigo: crypto.randomUUID().replace(/-/g, ''), secreto: crypto.randomBytes(32).toString('hex') }));
    for (const b of boletos) {
      await sequelize.query(
        `INSERT INTO dbo.BoletosEmitidos (ventaId, asientoId, codigo, SecretoQR) VALUES (:v, :a, :cod, :sec)`,
        { replacements: { v: venta.id, a: b.asientoId, cod: b.codigo, sec: b.secreto }, transaction: t, logging: false },
      );
    }
    await sequelize.query(
      `UPDATE dbo.InventarioAsientos SET estado = 'vendido', BloqueoExpiraEn = NULL, ReservadoPorSessionId = NULL WHERE id IN (:ids)`,
      { replacements: { ids: asientos.map((a) => a.id) }, transaction: t, logging: false },
    );
    return { ventaId: venta.id, fecha: venta.fecha, clienteId: c.id, total, boletos: boletos.map(({ secreto, ...b }) => b) };
  });

  realtime.asientoActualizado(eventoId, r.boletos.map((b) => ({ id: b.asientoId, estado: 'vendido' })));
  return r;
}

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
  const [v] = await sel(`SELECT v.id, v.total, v.estado, v.fecha, c.nombre + ' ' + c.apellido AS cliente, c.email, c.telefono, u.email AS cuenta
    FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId LEFT JOIN dbo.Usuarios u ON u.id = v.usuarioId WHERE v.id = :id`, { id });
  if (!v) throw new ErrorHttp(404, 'Venta no encontrada');
  const pagos = await sel('SELECT id, marca, ultimos4, monto, estado, fecha FROM dbo.PagosTokenizados WHERE ventaId = :id', { id }); // el token de la pasarela no se expone
  const { describir, SQL_BOLETO } = require('./boletosService');
  const boletos = (await sel(`${SQL_BOLETO} WHERE b.ventaId = :id ORDER BY b.id`, { id })).map(describir);
  return { ...v, pagos, boletos };
}

/** Reembolso total: la venta pasa a «reembolsada», las boletas se anulan (también su QR) y los puestos vuelven a estar disponibles. */
async function reembolsar(id) {
  const liberados = await sequelize.transaction(async (t) => {
    const [v] = await sequelize.query('SELECT id, estado FROM dbo.Ventas WITH (UPDLOCK) WHERE id = :id', { replacements: { id }, type: Q.SELECT, transaction: t, logging: false });
    if (!v) throw new ErrorHttp(404, 'Venta no encontrada');
    if (v.estado !== 'pagada') throw new ErrorHttp(409, 'Solo se reembolsan ventas pagadas');
    const [usada] = await sequelize.query("SELECT TOP 1 id FROM dbo.BoletosEmitidos WHERE ventaId = :id AND estado = 'usado'", { replacements: { id }, type: Q.SELECT, transaction: t, logging: false });
    if (usada) throw new ErrorHttp(409, 'No se puede reembolsar: ya se usaron boletas de esta venta');
    const filas = await sequelize.query(
      'SELECT i.id, i.eventoId FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos i ON i.id = b.asientoId WHERE b.ventaId = :id',
      { replacements: { id }, type: Q.SELECT, transaction: t, logging: false });
    await sequelize.query("UPDATE dbo.Ventas SET estado = 'reembolsada' WHERE id = :id", { replacements: { id }, transaction: t, logging: false });
    await sequelize.query("UPDATE dbo.PagosTokenizados SET estado = 'reembolsado' WHERE ventaId = :id", { replacements: { id }, transaction: t, logging: false });
    await sequelize.query("UPDATE dbo.BoletosEmitidos SET estado = 'anulado' WHERE ventaId = :id", { replacements: { id }, transaction: t, logging: false });
    if (filas.length) await sequelize.query("UPDATE dbo.InventarioAsientos SET estado = 'disponible' WHERE id IN (:ids)", { replacements: { ids: filas.map((f) => f.id) }, transaction: t, logging: false });
    return filas;
  });
  const porEvento = new Map();
  for (const f of liberados) { const l = porEvento.get(f.eventoId) || []; l.push({ id: f.id, estado: 'disponible' }); porEvento.set(f.eventoId, l); }
  for (const [ev, lista] of porEvento) realtime.asientoActualizado(ev, lista);
  return { ventaId: id, estado: 'reembolsada', puestosLiberados: liberados.length };
}

module.exports = { comprar, listar, detalle, reembolsar };
