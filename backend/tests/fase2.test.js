// Prueba de integración contra SQL Server real. Uso: npm test
process.env.NODE_ENV = 'test';
process.env.PORT = '3100';
process.env.RESERVA_SEGUNDOS = '4';
process.env.BARRIDO_MS = '1000';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { io: cliente } = require('socket.io-client');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');

const BASE = 'http://localhost:3100/api/eventos';
const sid = (n) => `sesion-prueba-${n}-${Date.now()}`;
const tokens = require('../src/Services/tokens');
// Reservar y comprar exigen sesión: cada sessionId de la prueba es una cuenta de cliente distinta (comprador concurrente)
const cuentas = new Map(); let contador = 0;
async function cabeceras(sessionId) {
  if (!sessionId) return {};
  let t = cuentas.get(sessionId);
  if (!t) {
    const n = ++contador;
    const [u] = await sequelize.query("INSERT INTO dbo.Usuarios (nombre, email, passwordHash, rol) OUTPUT inserted.id, inserted.nombre, inserted.email, inserted.rol VALUES (:n, :e, NULL, 'cliente')",
      { replacements: { n: 'Prueba Automatica ' + n, e: n + '-' + Date.now() + '@fase2.test' }, type: 'SELECT', logging: false });
    t = tokens.firmar(u); cuentas.set(sessionId, t);
  }
  return { Authorization: 'Bearer ' + t };
}
const post = async (url, body, method = 'POST') => fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(await cabeceras(body.sessionId)) }, body: JSON.stringify(body) });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let EV, EV_SUR, UB, ids, socket;

test.before(async () => {
  await iniciar();
  [{ id: EV, ubicacionId: UB }] = await sequelize.query("SELECT id, ubicacionId FROM dbo.Eventos WHERE nombre LIKE 'Fecha 1%'", { type: 'SELECT', logging: false });
  [{ id: EV_SUR }] = await sequelize.query("SELECT id FROM dbo.Eventos WHERE TipoEscenario = 'CONCIERTO_SUR' AND nombre LIKE 'Fecha 2%'", { type: 'SELECT', logging: false });
  ids = (await sequelize.query('SELECT TOP 30 a.id FROM dbo.InventarioAsientos a WHERE a.eventoId=:e AND a.estado=\'disponible\' ORDER BY a.id DESC', { replacements: { e: EV }, type: 'SELECT', logging: false })).map((r) => r.id);
  socket = cliente('http://localhost:3100');
  await new Promise((r) => socket.on('connect', r));
  socket.emit('evento:unirse', EV);
  await esperar(200);
});

test.after(async () => {
  // limpieza de todo lo que crearon las pruebas
  await sequelize.query(`DELETE FROM dbo.BoletosEmitidos WHERE asientoId IN (:ids);
    DELETE FROM dbo.PagosTokenizados WHERE ventaId IN (SELECT v.id FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId WHERE c.email LIKE '%@fase2.test');
    DELETE FROM dbo.Ventas WHERE clienteId IN (SELECT id FROM dbo.Clientes WHERE email LIKE '%@fase2.test') AND id NOT IN (SELECT ventaId FROM dbo.BoletosEmitidos);
    DELETE FROM dbo.Clientes WHERE email LIKE '%@fase2.test' AND id NOT IN (SELECT clienteId FROM dbo.Ventas);
    DELETE FROM dbo.Usuarios WHERE email LIKE '%@fase2.test';
    UPDATE dbo.InventarioAsientos SET estado='disponible', BloqueoExpiraEn=NULL, ReservadoPorSessionId=NULL WHERE id IN (:ids)`,
  { replacements: { ids }, logging: false });
  socket.close();
  await apagar();
});

test('GET /mapa-3d: forma, tamaño y latencia < 300 ms', async () => {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/${EV}/mapa-3d`, { headers: { 'Accept-Encoding': 'gzip' } });
  const frio = Date.now() - t0;
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.asientos.id.length, 44826);
  assert.deepEqual(Object.keys(body.noDisponibles), ['reservado', 'vendido', 'bloqueado']);
  assert.equal(body.secciones.length, 119);
  assert.deepEqual(body.recinto.target, [0, 1, 0]);
  assert.equal(body.recinto.modeloGlbUrl, '/models/atanasio_girardot.glb');
  assert.equal(body.asientos.x.length, 44826);
  assert.equal(body.asientos.espaldar.reduce((a, b) => a + b, 0), 24276);

  const tiempos = [];
  let bytes = 0;
  for (let i = 0; i < 30; i++) {
    const s = Date.now();
    const rr = await fetch(`${BASE}/${EV}/mapa-3d`, { headers: { 'Accept-Encoding': 'gzip' } });
    bytes = (await rr.arrayBuffer()).byteLength;
    tiempos.push(Date.now() - s);
  }
  tiempos.sort((a, b) => a - b);
  console.log(`   mapa-3d: 1.ª (frío) ${frio} ms | mediana ${tiempos[15]} ms | p95 ${tiempos[28]} ms | ${(bytes / 1024).toFixed(0)} KB (gzip)`);
  assert.ok(tiempos[28] < 300, `p95 ${tiempos[14]} ms ≥ 300 ms`);
});

test('validación y 404', async () => {
  assert.equal((await fetch(`${BASE}/999999/mapa-3d`)).status, 404);
  assert.equal((await fetch(`${BASE}/abc/mapa-3d`)).status, 400);
  assert.equal((await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [], sessionId: 'x' })).status, 400);
  assert.equal((await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [999999999], sessionId: sid(0) })).status, 404);
});

test('concurrencia: 25 sesiones reservan el MISMO asiento -> exactamente 1 gana', async () => {
  const objetivo = ids[1];
  const rs = await Promise.all(Array.from({ length: 25 }, (_, i) => post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [objetivo], sessionId: sid(`c${i}`) })));
  const estados = rs.map((r) => r.status);
  const ok = estados.filter((s) => s === 201).length, conflictos = estados.filter((s) => s === 409).length;
  console.log(`   25 peticiones simultáneas -> ${ok}×201, ${conflictos}×409`);
  assert.equal(ok, 1);
  assert.equal(conflictos, 24);
  const [{ n }] = await sequelize.query("SELECT COUNT(*) n FROM dbo.InventarioAsientos WHERE id=:id AND estado='reservado'", { replacements: { id: objetivo }, type: 'SELECT', logging: false });
  assert.equal(n, 1);
});

test('reservas cruzadas en orden distinto no se interbloquean', async () => {
  const [a, b] = [ids[2], ids[3]];
  const rs = await Promise.all([
    post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [a, b], sessionId: sid('x1') }),
    post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [b, a], sessionId: sid('x2') }),
  ]);
  const s = rs.map((r) => r.status).sort();
  assert.deepEqual(s, [201, 409]);
});

test('Socket.io: avisa la reserva y la liberación automática al expirar (4 s)', async () => {
  const eventos = [];
  socket.on('asiento:actualizado', (m) => eventos.push(m));
  const t0 = Date.now();
  const r = await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [ids[4]], sessionId: sid('s') });
  assert.equal(r.status, 201);
  await esperar(300);
  assert.ok(eventos.some((m) => m.cambios.some((c) => c.id === ids[4] && c.estado === 'reservado')), 'no llegó el evento de reserva');
  while (!eventos.some((m) => m.cambios.some((c) => c.id === ids[4] && c.estado === 'disponible')) && Date.now() - t0 < 12000) await esperar(250);
  const seg = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`   liberación automática notificada a los ${seg} s`);
  assert.ok(Date.now() - t0 < 12000, 'no se liberó por expiración');
  const [{ estado }] = await sequelize.query('SELECT estado FROM dbo.InventarioAsientos WHERE id=:id', { replacements: { id: ids[4] }, type: 'SELECT', logging: false });
  assert.equal(estado, 'disponible');
  socket.off('asiento:actualizado');
});

test('compra: Venta + Pago + Boletos y asientos vendidos', async () => {
  const s = sid('compra');
  assert.equal((await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [ids[5], ids[6]], sessionId: s })).status, 201);
  const cuerpo = { sessionId: s, cliente: { nombre: 'Prueba', apellido: 'Automática', email: 'prueba@tiquetera.test' }, pago: { token: 'tok_prueba_12345678', marca: 'visa', ultimos4: '4242' } };
  const r = await post(`${BASE}/${EV}/comprar`, cuerpo);
  const venta = await r.json();
  assert.equal(r.status, 201, JSON.stringify(venta));
  assert.equal(venta.boletos.length, 2);
  const [[v]] = await sequelize.query('SELECT (SELECT COUNT(*) FROM dbo.BoletosEmitidos WHERE ventaId=:v) b, (SELECT COUNT(*) FROM dbo.PagosTokenizados WHERE ventaId=:v AND estado=\'aprobado\') p, (SELECT total FROM dbo.Ventas WHERE id=:v) total', { replacements: { v: venta.ventaId }, logging: false });
  assert.equal(v.b, 2); assert.equal(v.p, 1); assert.ok(Number(v.total) > 0);
  // asiento vendido ya no se puede reservar ni volver a comprar
  assert.equal((await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [ids[5]], sessionId: sid('otro') })).status, 409);
  assert.equal((await post(`${BASE}/${EV}/comprar`, cuerpo)).status, 409);
  const mapa = await (await fetch(`${BASE}/${EV}/mapa-3d`)).json();
  assert.ok(mapa.noDisponibles.vendido.includes(ids[5]));
});

test('compra sin reserva vigente -> 409', async () => {
  const r = await post(`${BASE}/${EV}/comprar`, { sessionId: sid('nada'), cliente: { nombre: 'A', apellido: 'B', email: 'prueba@tiquetera.test' }, pago: { token: 'tok_prueba_00000000' } });
  assert.equal(r.status, 409);
});

test('liberar manualmente (DELETE) y mis reservas en el mapa', async () => {
  const s = sid('lib');
  await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [ids[7]], sessionId: s });
  const mapa = await (await fetch(`${BASE}/${EV}/mapa-3d?sessionId=${s}`, { headers: await cabeceras(s) })).json();
  assert.equal(mapa.misReservas.length, 1);
  const r = await (await post(`${BASE}/${EV}/reservar-temporal`, { sessionId: s }, 'DELETE')).json();
  assert.deepEqual(r.liberados, [ids[7]]);
});

test('GET /recintos/:id/catalogo: 44.826 asientos, ETag y 304', async () => {
  const r = await fetch(`http://localhost:3100/api/recintos/${UB}/catalogo`);
  const cat = await r.json();
  const etag = r.headers.get('etag');
  assert.equal(r.status, 200);
  assert.equal(cat.asientos.id.length, 44826);
  assert.equal(cat.sectores.length, 119);
  assert.deepEqual(Object.keys(cat.escenarios).sort(), ['CONCIERTO_CENTRO', 'CONCIERTO_NORTE', 'CONCIERTO_SUR', 'FUTBOL_360']);
  assert.ok(etag);
  const r2 = await fetch(`http://localhost:3100/api/recintos/${UB}/catalogo`, { headers: { 'If-None-Match': etag } });
  assert.equal(r2.status, 304);
});

test('lista de fechas del recinto', async () => {
  const fechas = await (await fetch(`${BASE}?ubicacionId=${UB}`)).json();
  assert.ok(fechas.length >= 3);
  assert.ok(fechas.some((f) => f.tipoEscenario === 'CONCIERTO_SUR'));
});

test('cambio de fecha: /disponibilidad es liviano (< 300 ms), con escenario, tarima y sectores ocultos', async () => {
  const t = [];
  let d, bytes = 0;
  for (let i = 0; i < 20; i++) {
    const s0 = Date.now();
    const r = await fetch(`${BASE}/${EV_SUR}/disponibilidad`, { headers: { 'Accept-Encoding': 'gzip' } });
    const buf = await r.arrayBuffer(); bytes = buf.byteLength; d = JSON.parse(Buffer.from(buf).toString());
    t.push(Date.now() - s0);
  }
  t.sort((a, b) => a - b);
  console.log(`   disponibilidad: mediana ${t[10]} ms | p95 ${t[18]} ms | ${(bytes / 1024).toFixed(0)} KB (gzip)`);
  assert.equal(d.evento.tipoEscenario, 'CONCIERTO_SUR');
  assert.deepEqual(d.target, [0, 4.2, 44]);
  assert.ok(d.tarima && d.tarima.z === 44);
  assert.equal(d.inventarioId.length, 44826);
  assert.equal(d.sectoresOcultos.length, 12);   // Sur_Baja
  assert.ok(t[18] < 300, 'p95 ' + t[18]);
});

test('sector oculto por la tarima no se puede reservar y las fechas son independientes', async () => {
  const [{ id: oculto }] = await sequelize.query("SELECT TOP 1 id FROM dbo.InventarioAsientos WHERE eventoId=:e AND estado='oculto_escenario'", { replacements: { e: EV_SUR }, type: 'SELECT', logging: false });
  const r = await post(`${BASE}/${EV_SUR}/reservar-temporal`, { asientoIds: [oculto], sessionId: sid('oc') });
  assert.equal(r.status, 409);
  // reservar en Fecha 1 no toca la Fecha 2 (mismo catálogo físico, inventario distinto)
  const [{ catalogoAsientoId }] = await sequelize.query('SELECT catalogoAsientoId FROM dbo.InventarioAsientos WHERE id=:id', { replacements: { id: ids[20] }, type: 'SELECT', logging: false });
  assert.equal((await post(`${BASE}/${EV}/reservar-temporal`, { asientoIds: [ids[20]], sessionId: sid('f1') })).status, 201);
  const [{ estado }] = await sequelize.query("SELECT estado FROM dbo.InventarioAsientos WHERE eventoId=:e AND catalogoAsientoId=:c", { replacements: { e: EV_SUR, c: catalogoAsientoId }, type: 'SELECT', logging: false });
  assert.notEqual(estado, 'reservado');
});
