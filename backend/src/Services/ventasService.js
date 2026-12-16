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
async function comprar(eventoId, { sessionId, cliente, pago }) {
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
      `INSERT INTO dbo.Ventas (clienteId, total, estado) OUTPUT inserted.id, inserted.fecha VALUES (:c, :total, 'pagada')`,
      { replacements: { c: c.id, total }, type: Q.SELECT, transaction: t, logging: false },
    );
    await sequelize.query(
      `INSERT INTO dbo.PagosTokenizados (ventaId, token, marca, ultimos4, monto, estado) VALUES (:v, :token, :marca, :u4, :monto, 'aprobado')`,
      { replacements: { v: venta.id, token: pago.token, marca: pago.marca || null, u4: pago.ultimos4 || null, monto: total }, transaction: t, logging: false },
    );
    const boletos = asientos.map((a) => ({ asientoId: a.id, codigo: crypto.randomUUID().replace(/-/g, '') }));
    for (const b of boletos) {
      await sequelize.query(
        `INSERT INTO dbo.BoletosEmitidos (ventaId, asientoId, codigo) VALUES (:v, :a, :cod)`,
        { replacements: { v: venta.id, a: b.asientoId, cod: b.codigo }, transaction: t, logging: false },
      );
    }
    await sequelize.query(
      `UPDATE dbo.InventarioAsientos SET estado = 'vendido', BloqueoExpiraEn = NULL, ReservadoPorSessionId = NULL WHERE id IN (:ids)`,
      { replacements: { ids: asientos.map((a) => a.id) }, transaction: t, logging: false },
    );
    return { ventaId: venta.id, fecha: venta.fecha, clienteId: c.id, total, boletos };
  });

  realtime.asientoActualizado(eventoId, r.boletos.map((b) => ({ id: b.asientoId, estado: 'vendido' })));
  return r;
}

module.exports = { comprar };
