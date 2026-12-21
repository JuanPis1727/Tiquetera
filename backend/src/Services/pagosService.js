// Cobro con pasarela. Flujo con Wompi:
//   1. «Pagar» crea una venta PENDIENTE (con sus asientos retenidos) y devuelve el enlace del checkout de Wompi.
//   2. El cliente paga en Wompi y vuelve a la app. Wompi avisa al webhook (firmado) y/o la app concilia consultando la API.
//   3. APROBADO -> se emiten las boletas, los asientos pasan a «vendido» y sale el correo. RECHAZADO -> se liberan los asientos.
// Sin claves de Wompi, fuera de producción, el pago se aprueba al instante («demo»), como antes.
const crypto = require('crypto');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const realtime = require('../realtime/socket');
const email = require('./emailService');

const Q = sequelize.QueryTypes;
const sel = (sql, replacements, transaction) => sequelize.query(sql, { replacements, type: Q.SELECT, transaction, logging: false });
const run = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction, logging: false });
const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');

const VENTANA_MIN = () => Number(process.env.PAGO_VENTANA_MIN || 15);   // minutos que se retienen los asientos mientras se paga
const APP_URL = () => (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
const API_URL = () => (process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');

// ── Wompi ──────────────────────────────────────────────────────────────────────────────────────
const wompiConfigurado = () => !!(process.env.WOMPI_PUBLIC_KEY && process.env.WOMPI_INTEGRITY_SECRET && process.env.WOMPI_EVENTS_SECRET);
const wompiBase = () => (String(process.env.WOMPI_PUBLIC_KEY || '').startsWith('pub_prod_') ? 'https://production.wompi.co/v1' : 'https://sandbox.wompi.co/v1');

function proveedor() {
  if (wompiConfigurado()) return 'wompi';
  if (process.env.NODE_ENV === 'production') throw new ErrorHttp(503, 'Los pagos no están configurados en el servidor (faltan las claves de Wompi)');
  return 'demo';
}
const proveedorActual = () => { try { return proveedor(); } catch { return null; } };

/** Enlace del checkout alojado por Wompi, con la firma de integridad (referencia + monto + moneda + secreto). */
function urlCheckout({ referencia, total, email: correo, nombre }) {
  const centavos = Math.round(total * 100);
  const q = new URLSearchParams({
    'public-key': process.env.WOMPI_PUBLIC_KEY, currency: 'COP', 'amount-in-cents': String(centavos), reference: referencia,
    'signature:integrity': sha256(`${referencia}${centavos}COP${process.env.WOMPI_INTEGRITY_SECRET}`),
    'redirect-url': `${API_URL()}/api/pagos/retorno?ref=${encodeURIComponent(referencia)}`,
  });
  if (correo) q.set('customer-data:email', correo);
  if (nombre) q.set('customer-data:full-name', nombre);
  return `https://checkout.wompi.co/p/?${q}`;
}

/** Checksum de un evento del webhook: SHA256(valores de signature.properties + timestamp + secreto de eventos). */
function checksumEvento(evento, secreto = process.env.WOMPI_EVENTS_SECRET) {
  const valores = (evento.signature?.properties ?? []).map((p) => p.split('.').reduce((o, k) => o?.[k], evento.data));
  return sha256(`${valores.join('')}${evento.timestamp}${secreto}`);
}
function firmaValida(evento) {
  const dado = String(evento?.signature?.checksum || '').toLowerCase();
  const esperado = checksumEvento(evento);
  return dado.length === esperado.length && crypto.timingSafeEqual(Buffer.from(dado), Buffer.from(esperado));
}

// ── Crear la venta pendiente ───────────────────────────────────────────────────────────────────
async function iniciarCompra(eventoId, { sessionId, cliente, pago = {}, usuarioId = null }) {
  const prov = proveedor();
  const r = await sequelize.transaction(async (t) => {
    const asientos = await sel(
      `SELECT a.id, a.Precio AS precio FROM dbo.InventarioAsientos a WITH (UPDLOCK, ROWLOCK) JOIN dbo.Secciones s ON s.id = a.seccionId
        WHERE s.eventoId = :eventoId AND a.estado = 'reservado' AND a.ReservadoPorSessionId = :sid AND a.BloqueoExpiraEn > SYSUTCDATETIME() ORDER BY a.id`,
      { eventoId, sid: sessionId }, t);
    if (!asientos.length) throw new ErrorHttp(409, 'No hay asientos reservados vigentes para esta sesión (la reserva pudo expirar)');
    const total = asientos.reduce((s, a) => s + Number(a.precio), 0);
    if (total <= 0) throw new ErrorHttp(400, 'El total de la compra debe ser mayor que cero');

    // Un intento nuevo reemplaza a los pendientes anteriores de esta persona en este evento
    if (usuarioId) {
      const previos = await sel(
        `SELECT v.id FROM dbo.Ventas v WHERE v.estado = 'pendiente' AND v.usuarioId = :u
            AND EXISTS (SELECT 1 FROM dbo.VentaAsientos va JOIN dbo.InventarioAsientos a ON a.id = va.asientoId WHERE va.ventaId = v.id AND a.eventoId = :e)`, { u: usuarioId, e: eventoId }, t);
      if (previos.length) {
        const ids = previos.map((p) => p.id);
        await run("UPDATE dbo.Ventas SET estado = 'cancelada' WHERE id IN (:ids)", { ids }, t);
        await run("UPDATE dbo.PagosTokenizados SET estado = 'rechazado' WHERE estado = 'pendiente' AND ventaId IN (:ids)", { ids }, t);
      }
    }

    let [c] = await sel('SELECT id FROM dbo.Clientes WHERE email = :email', { email: cliente.email }, t);
    if (!c) {
      await run('INSERT INTO dbo.Clientes (nombre, apellido, email, telefono, documento) VALUES (:nombre, :apellido, :email, :telefono, :documento)', { telefono: null, documento: null, ...cliente }, t);
      [c] = await sel('SELECT id FROM dbo.Clientes WHERE email = :email', { email: cliente.email }, t);
    }
    const [venta] = await sel("INSERT INTO dbo.Ventas (clienteId, usuarioId, total, estado) OUTPUT inserted.id, inserted.fecha VALUES (:c, :u, :total, 'pendiente')", { c: c.id, u: usuarioId, total }, t);
    for (const a of asientos) await run('INSERT INTO dbo.VentaAsientos (ventaId, asientoId, precio) VALUES (:v, :a, :p)', { v: venta.id, a: a.id, p: a.precio }, t);
    const referencia = `JZP${venta.id}X${crypto.randomBytes(4).toString('hex')}`;
    await run("INSERT INTO dbo.PagosTokenizados (ventaId, token, marca, ultimos4, monto, estado, Proveedor, Referencia) VALUES (:v, :ref, :marca, :u4, :monto, 'pendiente', :prov, :ref)",
      { v: venta.id, ref: referencia, marca: pago.marca || null, u4: pago.ultimos4 || null, monto: total, prov }, t);
    // Mientras se paga fuera de la app, los asientos siguen retenidos más allá de los 5 minutos normales
    if (prov === 'wompi') {
      await run("UPDATE dbo.InventarioAsientos SET BloqueoExpiraEn = DATEADD(MINUTE, :min, SYSUTCDATETIME()) WHERE id IN (:ids)", { min: VENTANA_MIN(), ids: asientos.map((a) => a.id) }, t);
    }
    return { ventaId: venta.id, referencia, total, clienteId: c.id };
  });

  if (prov === 'demo') return aprobarVenta(r.referencia, { proveedorTxId: 'demo', metodo: 'demo', marca: pago.marca || 'demo', ultimos4: pago.ultimos4 || '0000' });
  return { pendiente: true, ventaId: r.ventaId, referencia: r.referencia, total: r.total, checkoutUrl: urlCheckout({ referencia: r.referencia, total: r.total, email: cliente.email, nombre: `${cliente.nombre} ${cliente.apellido}`.trim() }) };
}

// ── Aprobar / rechazar (idempotentes: Wompi puede repetir el aviso y la app también concilia) ──
async function aprobarVenta(referencia, datos = {}) {
  const r = await sequelize.transaction(async (t) => {
    const [p] = await sel(
      `SELECT p.id AS pagoId, p.ventaId, v.estado AS ventaEstado, v.usuarioId, v.clienteId, v.total
         FROM dbo.PagosTokenizados p WITH (UPDLOCK) JOIN dbo.Ventas v WITH (UPDLOCK) ON v.id = p.ventaId WHERE p.Referencia = :ref`, { ref: referencia }, t);
    if (!p) throw new ErrorHttp(404, 'Pago no encontrado');
    if (p.ventaEstado === 'pagada') return { yaPagada: true, ventaId: p.ventaId };

    const asientos = await sel(
      `SELECT va.asientoId AS id, va.precio, a.estado, a.ReservadoPorSessionId AS sid, a.eventoId
         FROM dbo.VentaAsientos va JOIN dbo.InventarioAsientos a WITH (UPDLOCK) ON a.id = va.asientoId WHERE va.ventaId = :v ORDER BY va.asientoId`, { v: p.ventaId }, t);
    const sid = `u:${p.usuarioId}`;
    const sigueLibre = asientos.length > 0 && asientos.every((a) => (a.estado === 'reservado' && a.sid === sid) || a.estado === 'disponible');
    if (!sigueLibre) {
      // El dinero ya entró pero los asientos se perdieron (el pago tardó más de la retención): hay que devolverlo
      await run("UPDATE dbo.Ventas SET estado = 'cancelada' WHERE id = :v", { v: p.ventaId }, t);
      await run("UPDATE dbo.PagosTokenizados SET estado = 'aprobado', ProveedorTxId = :tx, MetodoPago = :m WHERE id = :id", { id: p.pagoId, tx: datos.proveedorTxId ?? null, m: datos.metodo ?? null }, t);
      return { conflicto: true, ventaId: p.ventaId };
    }

    const boletos = asientos.map((a) => ({ asientoId: a.id, codigo: crypto.randomUUID().replace(/-/g, ''), secreto: crypto.randomBytes(32).toString('hex') }));
    for (const b of boletos) {
      await run('INSERT INTO dbo.BoletosEmitidos (ventaId, asientoId, codigo, SecretoQR) VALUES (:v, :a, :cod, :sec)', { v: p.ventaId, a: b.asientoId, cod: b.codigo, sec: b.secreto }, t);
    }
    await run("UPDATE dbo.InventarioAsientos SET estado = 'vendido', BloqueoExpiraEn = NULL, ReservadoPorSessionId = NULL WHERE id IN (:ids)", { ids: asientos.map((a) => a.id) }, t);
    await run("UPDATE dbo.PagosTokenizados SET estado = 'aprobado', ProveedorTxId = :tx, MetodoPago = :m, marca = COALESCE(:marca, marca), ultimos4 = COALESCE(:u4, ultimos4), fecha = SYSUTCDATETIME() WHERE id = :id",
      { id: p.pagoId, tx: datos.proveedorTxId ?? null, m: datos.metodo ?? null, marca: datos.marca ?? null, u4: datos.ultimos4 ?? null }, t);
    const [v] = await sel("UPDATE dbo.Ventas SET estado = 'pagada' OUTPUT inserted.fecha WHERE id = :v", { v: p.ventaId }, t);
    await run('DELETE FROM dbo.VentaAsientos WHERE ventaId = :v', { v: p.ventaId }, t);
    return { ventaId: p.ventaId, fecha: v.fecha, clienteId: p.clienteId, total: Number(p.total), eventoId: asientos[0].eventoId, usuarioId: p.usuarioId, boletos };
  });

  if (r.yaPagada) return { ventaId: r.ventaId, yaPagada: true };
  if (r.conflicto) { console.error(`[pagos] CONFLICTO: la venta #${r.ventaId} se pagó pero sus asientos ya no estaban disponibles; devolver el dinero.`); return r; }
  realtime.asientoActualizado(r.eventoId, r.boletos.map((b) => ({ id: b.asientoId, estado: 'vendido' })));
  enviarCorreoCompra(r.ventaId).catch((e) => console.error('[correo] compra:', e.message));
  return { ventaId: r.ventaId, fecha: r.fecha, clienteId: r.clienteId, total: r.total, boletos: r.boletos.map(({ secreto, ...b }) => b) };
}

async function enviarCorreoCompra(ventaId) {
  const { SQL_BOLETO, describir } = require('./boletosService');
  const [c] = await sel("SELECT c.nombre, c.email, v.total FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId WHERE v.id = :v", { v: ventaId });
  const boletos = (await sel(`${SQL_BOLETO} WHERE b.ventaId = :v ORDER BY b.id`, { v: ventaId })).map(describir);
  if (c) await email.notificar('compra', c.email, { nombre: c.nombre, ventaId, total: c.total, boletos });
}

/** Cierra una venta pendiente (rechazada, vencida o reemplazada) y libera sus asientos. */
async function cerrarPendiente(referencia, { conservarAsientos = false } = {}) {
  const r = await sequelize.transaction(async (t) => {
    const [p] = await sel(
      `SELECT p.id AS pagoId, p.ventaId, v.estado, v.usuarioId FROM dbo.PagosTokenizados p WITH (UPDLOCK) JOIN dbo.Ventas v WITH (UPDLOCK) ON v.id = p.ventaId WHERE p.Referencia = :ref`, { ref: referencia }, t);
    if (!p || p.estado !== 'pendiente') return { ignorado: true };
    await run("UPDATE dbo.Ventas SET estado = 'cancelada' WHERE id = :v", { v: p.ventaId }, t);
    await run("UPDATE dbo.PagosTokenizados SET estado = 'rechazado' WHERE id = :id", { id: p.pagoId }, t);
    // Solo se liberan los asientos que no estén retenidos por otra venta pendiente
    const liberados = await sel(
      `UPDATE a SET estado = 'disponible', BloqueoExpiraEn = NULL, ReservadoPorSessionId = NULL OUTPUT inserted.id, inserted.eventoId
         FROM dbo.InventarioAsientos a JOIN dbo.VentaAsientos va ON va.asientoId = a.id
        WHERE va.ventaId = :v AND a.estado = 'reservado' AND a.ReservadoPorSessionId = :sid
          AND NOT EXISTS (SELECT 1 FROM dbo.VentaAsientos v2 JOIN dbo.Ventas vv ON vv.id = v2.ventaId WHERE v2.asientoId = a.id AND vv.estado = 'pendiente' AND vv.id <> :v)`,
      { v: p.ventaId, sid: `u:${p.usuarioId}` }, t);
    if (!conservarAsientos) await run('DELETE FROM dbo.VentaAsientos WHERE ventaId = :v', { v: p.ventaId }, t);
    return { liberados };
  });
  if (r.liberados) {
    const porEvento = new Map();
    for (const a of r.liberados) { const l = porEvento.get(a.eventoId) || []; l.push({ id: a.id, estado: 'disponible' }); porEvento.set(a.eventoId, l); }
    for (const [ev, cambios] of porEvento) realtime.asientoActualizado(ev, cambios);
  }
  return r;
}

/** Ventas pendientes que superaron la retención + 5 min de gracia: se cancelan (se conservan sus asientos por si el pago llega tarde). */
async function expirarPendientes() {
  const vencidas = await sel(
    `SELECT p.Referencia AS ref FROM dbo.PagosTokenizados p JOIN dbo.Ventas v ON v.id = p.ventaId
      WHERE v.estado = 'pendiente' AND p.estado = 'pendiente' AND p.Referencia IS NOT NULL AND p.fecha < DATEADD(MINUTE, :min, SYSUTCDATETIME())`, { min: -(VENTANA_MIN() + 5) });
  for (const v of vencidas) await cerrarPendiente(v.ref, { conservarAsientos: true });
  return vencidas.length;
}

let timer = null;
function iniciarBarrido(cadaMs = Number(process.env.BARRIDO_PAGOS_MS || 60_000)) {
  timer = setInterval(() => expirarPendientes().catch((e) => console.error('[barrido pagos]', e.message)), cadaMs);
  timer.unref();
}
const detenerBarrido = () => clearInterval(timer);

// ── Aviso de Wompi y conciliación ──────────────────────────────────────────────────────────────
async function aplicarTransaccion(tx) {
  const [p] = await sel('SELECT p.monto, p.estado FROM dbo.PagosTokenizados p WHERE p.Referencia = :ref', { ref: tx.reference });
  if (!p) return { ignorado: 'referencia desconocida' };
  if (Math.round(Number(p.monto) * 100) !== Number(tx.amount_in_cents)) {
    console.error(`[pagos] monto distinto en ${tx.reference}: esperado ${p.monto}, Wompi ${tx.amount_in_cents / 100}`);
    return { ignorado: 'monto distinto' };
  }
  if (tx.status === 'APPROVED') return aprobarVenta(tx.reference, { proveedorTxId: tx.id, metodo: tx.payment_method_type ?? null, marca: tx.payment_method?.extra?.brand ?? null, ultimos4: tx.payment_method?.extra?.last_four ?? null });
  if (['DECLINED', 'VOIDED', 'ERROR'].includes(tx.status)) return cerrarPendiente(tx.reference);
  return { pendiente: true }; // PENDING: se espera el siguiente aviso
}

async function procesarWebhookWompi(evento) {
  if (!wompiConfigurado()) throw new ErrorHttp(503, 'Wompi no está configurado');
  if (!firmaValida(evento)) throw new ErrorHttp(401, 'Firma del evento inválida');
  const tx = evento?.data?.transaction;
  if (evento.event !== 'transaction.updated' || !tx?.reference) return { ignorado: 'evento sin transacción' };
  return aplicarTransaccion(tx);
}

/** Consulta a Wompi el estado de una referencia (si el aviso se perdió o llega tarde). */
async function conciliar(referencia) {
  if (!wompiConfigurado() || !process.env.WOMPI_PRIVATE_KEY) return null;
  const r = await fetch(`${wompiBase()}/transactions?reference=${encodeURIComponent(referencia)}`, { headers: { Authorization: `Bearer ${process.env.WOMPI_PRIVATE_KEY}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const lista = (await r.json()).data ?? [];
  const tx = lista.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  return tx ? aplicarTransaccion(tx) : null;
}

/** Devuelve (total o parcialmente) un pago aprobado con tarjeta anulando la transacción en Wompi. */
async function devolverEnWompi(transaccionId, monto) {
  if (!transaccionId || transaccionId === 'demo') return null;
  if (!process.env.WOMPI_PRIVATE_KEY) throw new ErrorHttp(409, 'Falta WOMPI_PRIVATE_KEY en el servidor para devolver el dinero por Wompi. Si ya lo devolviste por otro medio, regístralo como reembolso manual.');
  const r = await fetch(`${wompiBase()}/transactions/${encodeURIComponent(transaccionId)}/void`, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.WOMPI_PRIVATE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount_in_cents: Math.round(monto * 100) }), signal: AbortSignal.timeout(15_000),
  }).catch((e) => { throw new ErrorHttp(424, `No se pudo contactar a Wompi: ${e.message}`); });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorHttp(424, `Wompi no pudo devolver el dinero (${r.status}): ${cuerpo?.error?.reason ?? cuerpo?.error?.type ?? 'sin detalle'}. Si lo devolviste por otro medio, regístralo como reembolso manual.`);
  return cuerpo?.data?.id ?? transaccionId;
}

/** Estado de un pago para la pantalla de retorno; solo lo ve su dueño o un administrador. */
async function estadoPago(referencia, usuario) {
  const leer = () => sel(
    `SELECT p.Referencia AS referencia, p.estado AS pago, v.id AS ventaId, v.estado AS venta, v.total, v.usuarioId,
            (SELECT COUNT(*) FROM dbo.BoletosEmitidos b WHERE b.ventaId = v.id) AS boletos
       FROM dbo.PagosTokenizados p JOIN dbo.Ventas v ON v.id = p.ventaId WHERE p.Referencia = :ref`, { ref: referencia });
  let [p] = await leer();
  if (!p || (p.usuarioId !== usuario.id && usuario.rol !== 'admin')) throw new ErrorHttp(404, 'Pago no encontrado');
  if (p.venta === 'pendiente') { await conciliar(referencia).catch((e) => console.error('[pagos] conciliar:', e.message)); [p] = await leer(); }
  const estado = p.venta === 'pagada' ? 'aprobado' : p.venta === 'pendiente' ? 'pendiente' : p.pago === 'aprobado' ? 'conflicto' : 'rechazado';
  return { referencia: p.referencia, estado, ventaId: p.ventaId, total: Number(p.total), boletos: p.boletos };
}

module.exports = { devolverEnWompi, iniciarCompra, aprobarVenta, cerrarPendiente, expirarPendientes, iniciarBarrido, detenerBarrido, procesarWebhookWompi, estadoPago, proveedorActual, checksumEvento, wompiConfigurado, urlCheckout, APP_URL };
