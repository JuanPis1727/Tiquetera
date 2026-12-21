// Cobro con Wompi: venta pendiente, webhook firmado, rechazo, idempotencia, pago tardío y vencimiento.
process.env.NODE_ENV = 'test';
process.env.PORT = '3104';
process.env.ADMIN_TOKEN = 'clave-de-prueba';
process.env.BARRIDO_MS = '60000';
process.env.BARRIDO_PAGOS_MS = '3600000';
process.env.RESERVA_SEGUNDOS = '600';
process.env.WOMPI_PUBLIC_KEY = 'pub_test_abc123';
process.env.WOMPI_INTEGRITY_SECRET = 'test_integrity_secreto';
process.env.WOMPI_EVENTS_SECRET = 'test_events_secreto';
process.env.PUBLIC_API_URL = 'http://localhost:3104';
process.env.APP_URL = 'http://localhost:5173';
process.env.RESEND_API_KEY = 're_clave_de_prueba';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');
const pagos = require('../src/Services/pagosService');

// La API de Resend se intercepta: se guarda lo que se «envió»
const enviados = [];
const fetchReal = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.resend.com/')) { enviados.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ id: 'msg' }), { status: 200 }); }
  return fetchReal(url, opts);
};

const API = 'http://localhost:3104/api';
const ADMIN = { 'x-admin-token': 'clave-de-prueba' };
const sufijo = `${Date.now()}`;
const json = (t, extra = {}) => ({ 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...extra });
const llamar = (m, r, { token, cuerpo, extra } = {}) => fetch(`${API}${r}`, { method: m, headers: json(token, extra), body: cuerpo ? JSON.stringify(cuerpo) : undefined, redirect: 'manual' });
const sel = (sql, r) => sequelize.query(sql, { replacements: r, type: 'SELECT', logging: false });
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

/** Evento firmado como lo envía Wompi (transaction.updated). */
function eventoWompi({ referencia, estado, centavos, id = `tx-${crypto.randomBytes(4).toString('hex')}`, secreto = process.env.WOMPI_EVENTS_SECRET }) {
  const ev = { event: 'transaction.updated', data: { transaction: { id, status: estado, amount_in_cents: centavos, reference: referencia, payment_method_type: 'CARD', payment_method: { extra: { brand: 'VISA', last_four: '4242' } } } },
    environment: 'test', signature: { properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'] }, timestamp: Math.floor(Date.now() / 1000) };
  ev.signature.checksum = sha(`${id}${estado}${centavos}${ev.timestamp}${secreto}`);
  return ev;
}
const webhook = (ev) => fetch(`${API}/pagos/wompi/webhook`, { method: 'POST', headers: json(), body: JSON.stringify(ev) });

let evento, asientos = [], ana, beto;
async function registrar(nombre) {
  const r = await llamar('POST', '/auth/registro', { cuerpo: { nombre, email: `${nombre.toLowerCase()}-${sufijo}@pagos.test`, clave: 'clave-segura-123' } });
  assert.equal(r.status, 201); const s = await r.json();
  await sequelize.query('UPDATE dbo.Usuarios SET EmailVerificado = 1 WHERE id = :i', { replacements: { i: s.usuario.id }, logging: false }); // con correos activos hay que verificar para comprar
  return s;
}
async function pagarAhora(sesion, ids) { // reserva y pide el checkout
  assert.equal((await llamar('POST', `/eventos/${evento}/reservar-temporal`, { token: sesion.token, cuerpo: { asientoIds: ids, sessionId: 'x-12345678' } })).status, 201);
  const c = await llamar('POST', `/eventos/${evento}/comprar`, { token: sesion.token, cuerpo: { sessionId: 'x-12345678' } });
  assert.equal(c.status, 201);
  return c.json();
}
const estadoAsiento = async (id) => (await sel('SELECT estado FROM dbo.InventarioAsientos WHERE id = :i', { i: id }))[0].estado;

test.before(async () => {
  await iniciar();
  const [{ id: ub }] = await sel("SELECT id FROM dbo.UbicacionesEvento WHERE Slug = 'atanasio-girardot'");
  const r = await fetch(`${API}/eventos`, { method: 'POST', headers: json(null, ADMIN), body: JSON.stringify({ ubicacionId: ub, nombre: `Pagos ${sufijo}`, fechaInicio: new Date(Date.now() + 6 * 864e5).toISOString(), tipo: 'FUTBOL', precios: [{ tribuna: 'Oriental_Alta', precio: 50000 }] }) });
  assert.equal(r.status, 201); evento = (await r.json()).id;
  asientos = (await sel("SELECT TOP 8 id FROM dbo.InventarioAsientos WHERE eventoId = :e AND estado = 'disponible' ORDER BY id", { e: evento })).map((x) => x.id);
  ana = await registrar('Ana'); beto = await registrar('Beto');
});
test.after(async () => {
  global.fetch = fetchReal;
  const us = (await sel('SELECT id FROM dbo.Usuarios WHERE email LIKE :p', { p: `%${sufijo}@pagos.test` })).map((u) => u.id);
  if (us.length) {
    const vs = (await sel('SELECT id FROM dbo.Ventas WHERE usuarioId IN (:u)', { u: us })).map((v) => v.id);
    if (vs.length) for (const t of ['BoletosEmitidos', 'PagosTokenizados', 'VentaAsientos']) await sequelize.query(`DELETE FROM dbo.${t} WHERE ventaId IN (:v)`, { replacements: { v: vs }, logging: false });
    if (vs.length) await sequelize.query('DELETE FROM dbo.Ventas WHERE id IN (:v)', { replacements: { v: vs }, logging: false });
    await sequelize.query('DELETE FROM dbo.Usuarios WHERE id IN (:u)', { replacements: { u: us }, logging: false });
  }
  await sequelize.query('DELETE FROM dbo.Clientes WHERE email LIKE :p', { replacements: { p: `%${sufijo}@pagos.test` }, logging: false });
  await fetch(`${API}/eventos/${evento}`, { method: 'DELETE', headers: ADMIN }).catch(() => {});
  await apagar();
});

test('comprar con Wompi deja la venta pendiente, retiene los asientos y devuelve un checkout firmado', async () => {
  assert.equal((await (await fetch(`${API}/pagos/config`)).json()).proveedor, 'wompi');
  const r = await pagarAhora(ana, [asientos[0], asientos[1]]);
  assert.equal(r.pendiente, true); assert.equal(r.total, 100000); assert.match(r.referencia, /^JZP\d+X[0-9a-f]{8}$/);
  const u = new URL(r.checkoutUrl);
  assert.equal(u.origin + u.pathname, 'https://checkout.wompi.co/p/');
  assert.equal(u.searchParams.get('amount-in-cents'), '10000000'); assert.equal(u.searchParams.get('currency'), 'COP'); assert.equal(u.searchParams.get('reference'), r.referencia);
  assert.equal(u.searchParams.get('signature:integrity'), sha(`${r.referencia}10000000COP${process.env.WOMPI_INTEGRITY_SECRET}`));
  assert.equal(u.searchParams.get('redirect-url'), `http://localhost:3104/api/pagos/retorno?ref=${r.referencia}`);
  assert.equal(await estadoAsiento(asientos[0]), 'reservado', 'sigue retenido, no vendido');
  assert.equal((await sel('SELECT COUNT(*) n FROM dbo.BoletosEmitidos WHERE ventaId = :v', { v: r.ventaId }))[0].n, 0, 'aún no hay boletas');
  const [lim] = await sel('SELECT DATEDIFF(MINUTE, SYSUTCDATETIME(), BloqueoExpiraEn) AS min FROM dbo.InventarioAsientos WHERE id = :i', { i: asientos[0] });
  assert.ok(lim.min >= 13, 'la retención se amplió a la ventana de pago');

  const ok = await (await llamar('GET', `/pagos/${r.referencia}`, { token: ana.token })).json();
  assert.equal(ok.estado, 'pendiente');
  assert.equal((await llamar('GET', `/pagos/${r.referencia}`, { token: beto.token })).status, 404, 'otra cuenta no ve el pago');
  assert.equal((await llamar('GET', `/pagos/${r.referencia}`)).status, 401);
  const volver = await fetch(`${API}/pagos/retorno?ref=${r.referencia}`, { redirect: 'manual' });
  assert.equal(volver.status, 302); assert.equal(volver.headers.get('location'), `http://localhost:5173/#/pago?ref=${r.referencia}`);
  ana.ref1 = r.referencia;
});

test('webhook: firma falsa se rechaza y un pago RECHAZADO libera los asientos', async () => {
  const falso = eventoWompi({ referencia: ana.ref1, estado: 'APPROVED', centavos: 10000000, secreto: 'otro-secreto' });
  assert.equal((await webhook(falso)).status, 401);
  assert.equal(await estadoAsiento(asientos[0]), 'reservado', 'un aviso falso no cambia nada');
  assert.equal((await webhook(eventoWompi({ referencia: ana.ref1, estado: 'DECLINED', centavos: 10000000 }))).status, 200);
  assert.equal(await estadoAsiento(asientos[0]), 'disponible'); assert.equal(await estadoAsiento(asientos[1]), 'disponible');
  assert.equal((await (await llamar('GET', `/pagos/${ana.ref1}`, { token: ana.token })).json()).estado, 'rechazado');
  const [v] = await sel("SELECT v.estado, p.estado AS pago FROM dbo.PagosTokenizados p JOIN dbo.Ventas v ON v.id = p.ventaId WHERE p.Referencia = :r", { r: ana.ref1 });
  assert.equal(v.estado, 'cancelada'); assert.equal(v.pago, 'rechazado');
});

test('webhook APROBADO: ignora montos alterados, emite las boletas una sola vez y marca vendidos', async () => {
  const r = await pagarAhora(ana, [asientos[2], asientos[3]]);
  assert.equal((await webhook(eventoWompi({ referencia: r.referencia, estado: 'APPROVED', centavos: 100 }))).status, 200);
  assert.equal(await estadoAsiento(asientos[2]), 'reservado', 'monto distinto: no se aprueba');
  const ev = eventoWompi({ referencia: r.referencia, estado: 'APPROVED', centavos: 10000000 });
  assert.equal((await webhook(ev)).status, 200);
  assert.equal((await webhook(ev)).status, 200, 'Wompi repite avisos');
  assert.equal((await webhook(eventoWompi({ referencia: r.referencia, estado: 'APPROVED', centavos: 10000000 }))).status, 200);
  assert.equal(await estadoAsiento(asientos[2]), 'vendido');
  assert.equal((await sel('SELECT COUNT(*) n FROM dbo.BoletosEmitidos WHERE ventaId = :v', { v: r.ventaId }))[0].n, 2, 'sin boletas duplicadas');
  const [p] = await sel('SELECT estado, MetodoPago, marca, ultimos4, ProveedorTxId FROM dbo.PagosTokenizados WHERE Referencia = :r', { r: r.referencia });
  assert.equal(p.estado, 'aprobado'); assert.equal(p.MetodoPago, 'CARD'); assert.equal(p.marca, 'VISA'); assert.equal(p.ultimos4, '4242'); assert.ok(p.ProveedorTxId.startsWith('tx-'));
  const e = await (await llamar('GET', `/pagos/${r.referencia}`, { token: ana.token })).json();
  assert.equal(e.estado, 'aprobado'); assert.equal(e.boletos, 2);
  assert.equal((await (await llamar('GET', '/boletos/mios', { token: ana.token })).json()).length, 2);
  await new Promise((x) => setTimeout(x, 400));
  const mail = [...enviados].reverse().find((m) => m.to.includes(`ana-${sufijo}@pagos.test`) && /boletas/i.test(m.subject));
  assert.ok(mail, 'salió el correo de confirmación'); assert.match(mail.subject, new RegExp(`venta #${r.ventaId}`));
  assert.match(mail.html, /Pagos \d+/); assert.match(mail.html, /#\/boletos/); assert.doesNotMatch(mail.html, /SecretoQR|secreto/i, 'el correo no lleva el secreto del QR');
  // un rechazo tardío no deshace una venta ya pagada
  await webhook(eventoWompi({ referencia: r.referencia, estado: 'DECLINED', centavos: 10000000 }));
  assert.equal(await estadoAsiento(asientos[2]), 'vendido');
});

test('pago tardío: si los asientos ya no están disponibles la venta queda en conflicto (hay que devolver el dinero)', async () => {
  const r = await pagarAhora(beto, [asientos[4]]);
  // simula que la retención venció y otra persona tomó el asiento
  await sequelize.query("UPDATE dbo.InventarioAsientos SET ReservadoPorSessionId = 'u:999999' WHERE id = :i", { replacements: { i: asientos[4] }, logging: false });
  assert.equal((await webhook(eventoWompi({ referencia: r.referencia, estado: 'APPROVED', centavos: 5000000 }))).status, 200);
  assert.equal(await estadoAsiento(asientos[4]), 'reservado', 'no se le quita a quien lo tiene');
  assert.equal((await (await llamar('GET', `/pagos/${r.referencia}`, { token: beto.token })).json()).estado, 'conflicto');
  assert.equal((await sel('SELECT COUNT(*) n FROM dbo.BoletosEmitidos WHERE ventaId = :v', { v: r.ventaId }))[0].n, 0);
  await sequelize.query("UPDATE dbo.InventarioAsientos SET estado = 'disponible', ReservadoPorSessionId = NULL, BloqueoExpiraEn = NULL WHERE id = :i", { replacements: { i: asientos[4] }, logging: false });
});

test('una venta pendiente que nunca se paga vence y libera los asientos; un intento nuevo reemplaza al anterior', async () => {
  const a = await pagarAhora(beto, [asientos[5]]);
  await sequelize.query("UPDATE dbo.PagosTokenizados SET fecha = DATEADD(MINUTE, -40, SYSUTCDATETIME()) WHERE Referencia = :r", { replacements: { r: a.referencia }, logging: false });
  assert.ok((await pagos.expirarPendientes()) >= 1);
  assert.equal(await estadoAsiento(asientos[5]), 'disponible');
  assert.equal((await (await llamar('GET', `/pagos/${a.referencia}`, { token: beto.token })).json()).estado, 'rechazado');

  const b = await pagarAhora(beto, [asientos[6]]);
  const c = await llamar('POST', `/eventos/${evento}/comprar`, { token: beto.token, cuerpo: { sessionId: 'x-12345678' } });
  assert.equal(c.status, 201); const c2 = await c.json();
  assert.notEqual(c2.referencia, b.referencia);
  assert.equal((await (await llamar('GET', `/pagos/${b.referencia}`, { token: beto.token })).json()).estado, 'rechazado', 'el intento anterior queda cancelado');
  assert.equal(await estadoAsiento(asientos[6]), 'reservado', 'los asientos siguen retenidos por el intento vigente');
});
