// Reembolsos totales y parciales: boletas anuladas, puestos liberados, registro del dinero devuelto y devolución por Wompi.
process.env.NODE_ENV = 'test';
process.env.PORT = '3106';
process.env.ADMIN_TOKEN = 'clave-de-prueba';
process.env.BARRIDO_MS = '60000';
process.env.RESERVA_SEGUNDOS = '600';

const test = require('node:test');
const assert = require('node:assert/strict');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');

const API = 'http://localhost:3106/api';
const ADMIN = { 'x-admin-token': 'clave-de-prueba' };
const sufijo = `${Date.now()}`;
const json = (t, extra = {}) => ({ 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...extra });
const llamar = (m, r, { token, cuerpo, extra } = {}) => fetch(`${API}${r}`, { method: m, headers: json(token, extra), body: cuerpo ? JSON.stringify(cuerpo) : undefined });
const sel = (sql, r) => sequelize.query(sql, { replacements: r, type: 'SELECT', logging: false });

// Intercepta solo la API de Wompi
const wompi = { llamadas: [], respuesta: { status: 200, cuerpo: { data: { id: 'void-123' } } } };
const fetchReal = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url).includes('wompi.co/v1/transactions/')) { wompi.llamadas.push({ url: String(url), cuerpo: JSON.parse(opts.body), auth: opts.headers.Authorization }); return new Response(JSON.stringify(wompi.respuesta.cuerpo), { status: wompi.respuesta.status }); }
  return fetchReal(url, opts);
};

let evento, asientos, ana;
async function comprar(ids) {
  assert.equal((await llamar('POST', `/eventos/${evento}/reservar-temporal`, { token: ana.token, cuerpo: { asientoIds: ids, sessionId: 'x-12345678' } })).status, 201);
  const c = await llamar('POST', `/eventos/${evento}/comprar`, { token: ana.token, cuerpo: { sessionId: 'x-12345678' } });
  assert.equal(c.status, 201); return c.json();
}
const detalle = async (id) => (await llamar('GET', `/ventas/${id}`, { extra: ADMIN })).json();
const estadoAsiento = async (id) => (await sel('SELECT estado FROM dbo.InventarioAsientos WHERE id = :i', { i: id }))[0].estado;
const reembolsar = (id, cuerpo) => llamar('POST', `/ventas/${id}/reembolso`, { extra: ADMIN, cuerpo });

test.before(async () => {
  await iniciar();
  const [{ id: ub }] = await sel("SELECT id FROM dbo.UbicacionesEvento WHERE Slug = 'atanasio-girardot'");
  const r = await fetch(`${API}/eventos`, { method: 'POST', headers: json(null, ADMIN), body: JSON.stringify({ ubicacionId: ub, nombre: `Reembolsos ${sufijo}`, fechaInicio: new Date(Date.now() + 6 * 864e5).toISOString(), tipo: 'FUTBOL', precios: [{ tribuna: 'Oriental_Alta', precio: 40000 }] }) });
  assert.equal(r.status, 201); evento = (await r.json()).id;
  asientos = (await sel("SELECT TOP 12 id FROM dbo.InventarioAsientos WHERE eventoId = :e AND estado = 'disponible' ORDER BY id", { e: evento })).map((x) => x.id);
  ana = await (await llamar('POST', '/auth/registro', { cuerpo: { nombre: 'Ana', email: `ana-${sufijo}@reembolsos.test`, clave: 'clave-segura-123' } })).json();
});
test.after(async () => {
  global.fetch = fetchReal;
  const us = (await sel('SELECT id FROM dbo.Usuarios WHERE email LIKE :p', { p: `%${sufijo}@reembolsos.test` })).map((u) => u.id);
  const vs = us.length ? (await sel('SELECT id FROM dbo.Ventas WHERE usuarioId IN (:u)', { u: us })).map((v) => v.id) : [];
  if (vs.length) {
    await sequelize.query('DELETE FROM dbo.Reembolsos WHERE ventaId IN (:v)', { replacements: { v: vs }, logging: false });
    for (const t of ['BoletosEmitidos', 'PagosTokenizados', 'VentaAsientos']) await sequelize.query(`DELETE FROM dbo.${t} WHERE ventaId IN (:v)`, { replacements: { v: vs }, logging: false });
    await sequelize.query('DELETE FROM dbo.Ventas WHERE id IN (:v)', { replacements: { v: vs }, logging: false });
  }
  if (us.length) await sequelize.query('DELETE FROM dbo.Usuarios WHERE id IN (:u)', { replacements: { u: us }, logging: false });
  await sequelize.query('DELETE FROM dbo.Clientes WHERE email LIKE :p', { replacements: { p: `%${sufijo}@reembolsos.test` }, logging: false });
  await fetch(`${API}/eventos/${evento}`, { method: 'DELETE', headers: ADMIN }).catch(() => {});
  await apagar();
});

test('parcial: devuelve solo las boletas elegidas, libera sus puestos y la venta sigue pagada', async () => {
  const c = await comprar([asientos[0], asientos[1], asientos[2]]);
  const d0 = await detalle(c.ventaId);
  const [b1, b2, b3] = d0.boletos;
  assert.equal((await reembolsar(c.ventaId, { boletoIds: [999999999] })).status, 400, 'boleta ajena');
  const r = await reembolsar(c.ventaId, { boletoIds: [b1.id], motivo: 'No puede asistir' });
  assert.equal(r.status, 200);
  const j = await r.json(); const precio = Number(b1.precio);
  assert.equal(j.monto, precio); assert.equal(j.parcial, true); assert.equal(j.estado, 'pagada'); assert.equal(j.puestosLiberados, 1);
  const d = await detalle(c.ventaId);
  assert.equal(d.estado, 'pagada'); assert.equal(Number(d.reembolsado), precio);
  assert.deepEqual(d.boletos.map((b) => b.estado), ['anulado', 'valido', 'valido']);
  assert.equal(d.reembolsos.length, 1); assert.equal(d.reembolsos[0].motivo, 'No puede asistir'); assert.equal(Number(d.reembolsos[0].monto), precio);
  assert.equal(await estadoAsiento(asientos[0]), 'disponible'); assert.equal(await estadoAsiento(asientos[1]), 'vendido');
  assert.equal((await llamar('GET', `/boletos/${b1.id}/qr`, { token: ana.token })).status, 409, 'su QR ya no funciona');
  assert.equal((await llamar('GET', `/boletos/${b2.id}/qr`, { token: ana.token })).status, 200, 'las otras siguen válidas');
  assert.equal((await reembolsar(c.ventaId, { boletoIds: [b1.id] })).status, 409, 'no se devuelve dos veces');
  // «todo» sobre lo que queda: cierra la venta
  const rest = await (await reembolsar(c.ventaId, {})).json();
  assert.equal(rest.estado, 'reembolsada'); assert.equal(rest.monto, precio * 2); assert.equal(rest.puestosLiberados, 2);
  const f = await detalle(c.ventaId);
  assert.equal(Number(f.reembolsado), precio * 3); assert.equal(f.estado, 'reembolsada'); assert.ok(f.pagos.every((p) => p.estado === 'reembolsado')); assert.equal(f.reembolsos.length, 2);
  assert.equal((await reembolsar(c.ventaId, {})).status, 409);
  assert.equal((await llamar('POST', `/ventas/${c.ventaId}/reembolso`, { token: ana.token })).status, 403, 'un cliente no reembolsa');
});

test('una boleta usada no se reembolsa, ni sola ni dentro de «todo»', async () => {
  const c = await comprar([asientos[3], asientos[4]]);
  const [b1, b2] = (await detalle(c.ventaId)).boletos;
  await sequelize.query("UPDATE dbo.BoletosEmitidos SET estado = 'usado', UsadoEn = SYSUTCDATETIME() WHERE id = :i", { replacements: { i: b1.id }, logging: false });
  assert.equal((await reembolsar(c.ventaId, { boletoIds: [b1.id] })).status, 409);
  assert.equal((await reembolsar(c.ventaId, {})).status, 409, '«todo» incluye una usada');
  const ok = await reembolsar(c.ventaId, { boletoIds: [b2.id] });
  assert.equal(ok.status, 200); assert.equal((await ok.json()).estado, 'pagada', 'queda la usada: la venta sigue pagada');
});

test('manual: se registra la devolución hecha por fuera de la pasarela', async () => {
  const c = await comprar([asientos[5]]);
  const r = await (await reembolsar(c.ventaId, { manual: true, motivo: 'Devuelto en efectivo' })).json();
  assert.equal(r.manual, true); assert.equal(r.estado, 'reembolsada');
  const [reg] = (await detalle(c.ventaId)).reembolsos; assert.equal(!!reg.manual, true);
});

test('con Wompi: anula la transacción por el monto devuelto, y si Wompi falla no cambia nada', async () => {
  const c = await comprar([asientos[6], asientos[7]]);
  await sequelize.query("UPDATE dbo.PagosTokenizados SET Proveedor = 'wompi', ProveedorTxId = 'tx-abc' WHERE ventaId = :v", { replacements: { v: c.ventaId }, logging: false });
  const [b1] = (await detalle(c.ventaId)).boletos;
  delete process.env.WOMPI_PRIVATE_KEY;
  const sinClave = await reembolsar(c.ventaId, { boletoIds: [b1.id] });
  assert.equal(sinClave.status, 409); assert.match((await sinClave.json()).error, /WOMPI_PRIVATE_KEY/);

  process.env.WOMPI_PUBLIC_KEY = 'pub_test_x'; process.env.WOMPI_PRIVATE_KEY = 'prv_test_secreto';
  wompi.respuesta = { status: 422, cuerpo: { error: { type: 'INPUT_VALIDATION_ERROR', reason: 'La transacción no se puede anular' } } };
  const falla = await reembolsar(c.ventaId, { boletoIds: [b1.id] });
  assert.equal(falla.status, 424); assert.match((await falla.json()).error, /no pudo devolver/i);
  assert.equal((await detalle(c.ventaId)).boletos[0].estado, 'valido', 'Wompi falló: la boleta sigue válida');
  assert.equal(await estadoAsiento(asientos[6]), 'vendido');

  wompi.respuesta = { status: 200, cuerpo: { data: { id: 'void-123' } } }; wompi.llamadas.length = 0;
  const ok = await reembolsar(c.ventaId, { boletoIds: [b1.id] });
  assert.equal(ok.status, 200);
  assert.equal(wompi.llamadas.length, 1); assert.match(wompi.llamadas[0].url, /\/transactions\/tx-abc\/void$/);
  assert.deepEqual(wompi.llamadas[0].cuerpo, { amount_in_cents: Math.round(Number(b1.precio) * 100) }); assert.equal(wompi.llamadas[0].auth, 'Bearer prv_test_secreto');
  assert.equal((await sel('SELECT proveedorRef FROM dbo.Reembolsos WHERE ventaId = :v', { v: c.ventaId }))[0].proveedorRef, 'void-123');
  delete process.env.WOMPI_PUBLIC_KEY; delete process.env.WOMPI_PRIVATE_KEY;
});
