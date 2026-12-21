// Cuentas, compra solo con sesión, boletas con QR rotativo (30 s), puerta de acceso y API de administración.
process.env.NODE_ENV = 'test';
process.env.PORT = '3102';
process.env.ADMIN_TOKEN = 'clave-de-prueba';
process.env.BARRIDO_MS = '60000';
process.env.RESERVA_SEGUNDOS = '120';

const test = require('node:test');
const assert = require('node:assert/strict');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');
const boletos = require('../src/Services/boletosService');
const usuarios = require('../src/Services/usuariosService');

const API = 'http://localhost:3102/api';
const ADMIN = { 'x-admin-token': 'clave-de-prueba' };
const sufijo = `${Date.now()}`;
const correo = (n) => `${n}-${sufijo}@authqr.test`;
const json = (token, extra = {}) => ({ 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra });
const llamar = (metodo, ruta, { token, cuerpo, extra } = {}) => fetch(`${API}${ruta}`, { method: metodo, headers: json(token, extra), body: cuerpo ? JSON.stringify(cuerpo) : undefined });
const sel = (sql, r) => sequelize.query(sql, { replacements: r, type: 'SELECT', logging: false });

let evento, asientos = [], ana, beto, portero;
let compra1, compra2;

async function registrar(nombre, clave = 'clave-segura-123') {
  const r = await llamar('POST', '/auth/registro', { cuerpo: { nombre, email: correo(nombre.toLowerCase()), clave } });
  assert.equal(r.status, 201);
  return r.json();
}
async function reservarYComprar(sesion, asientoIds) {
  const r = await llamar('POST', `/eventos/${evento}/reservar-temporal`, { token: sesion.token, cuerpo: { asientoIds, sessionId: 'cualquiera-12345' } });
  assert.equal(r.status, 201);
  const c = await llamar('POST', `/eventos/${evento}/comprar`, { token: sesion.token, cuerpo: { sessionId: 'cualquiera-12345', pago: { token: 'tok_prueba_12345678', marca: 'visa', ultimos4: '4242' } } });
  assert.equal(c.status, 201);
  return c.json();
}

test.before(async () => {
  await iniciar();
  const [{ id: ub }] = await sel("SELECT id FROM dbo.UbicacionesEvento WHERE Slug = 'atanasio-girardot'");
  const r = await fetch(`${API}/eventos`, {
    method: 'POST', headers: json(null, ADMIN),
    body: JSON.stringify({ ubicacionId: ub, nombre: `Evento QR ${sufijo}`, fechaInicio: new Date(Date.now() + 5 * 864e5).toISOString(), tipo: 'FUTBOL', precios: [{ tribuna: 'Oriental_Alta', precio: 50000 }] }),
  });
  assert.equal(r.status, 201);
  evento = (await r.json()).id;
  asientos = (await sel("SELECT TOP 6 id FROM dbo.InventarioAsientos WHERE eventoId = :e AND estado = 'disponible' ORDER BY id", { e: evento })).map((x) => x.id);
  ana = await registrar('Ana');
  beto = await registrar('Beto');
  const p = await usuarios.crearPersonal({ nombre: 'Portero Pruebas', email: correo('portero'), clave: 'clave-segura-123', rol: 'portero' });
  portero = { token: require('../src/Services/tokens').firmar(p) };
});

test.after(async () => {
  const ids = (await sel('SELECT id FROM dbo.Usuarios WHERE email LIKE :p', { p: `%${sufijo}@authqr.test` })).map((u) => u.id);
  if (ids.length) {
    const ventas = (await sel('SELECT id FROM dbo.Ventas WHERE usuarioId IN (:ids)', { ids })).map((v) => v.id);
    if (ventas.length) {
      await sequelize.query('DELETE FROM dbo.Reembolsos WHERE ventaId IN (:v)', { replacements: { v: ventas }, logging: false });
      const bol = (await sel('SELECT id FROM dbo.BoletosEmitidos WHERE ventaId IN (:v)', { v: ventas })).map((b) => b.id);
      if (bol.length) await sequelize.query('DELETE FROM dbo.LogAcceso WHERE boletoId IN (:b)', { replacements: { b: bol }, logging: false });
      await sequelize.query('DELETE FROM dbo.LogAcceso WHERE usuarioId IN (:ids)', { replacements: { ids }, logging: false });
      await sequelize.query('DELETE FROM dbo.BoletosEmitidos WHERE ventaId IN (:v)', { replacements: { v: ventas }, logging: false });
      await sequelize.query('DELETE FROM dbo.PagosTokenizados WHERE ventaId IN (:v)', { replacements: { v: ventas }, logging: false });
      await sequelize.query('DELETE FROM dbo.Ventas WHERE id IN (:v)', { replacements: { v: ventas }, logging: false });
    }
    await sequelize.query('DELETE FROM dbo.LogAcceso WHERE usuarioId IN (:ids)', { replacements: { ids }, logging: false });
    await sequelize.query('DELETE FROM dbo.Usuarios WHERE id IN (:ids)', { replacements: { ids }, logging: false });
  }
  await sequelize.query('DELETE FROM dbo.Clientes WHERE email LIKE :p', { replacements: { p: `%${sufijo}@authqr.test` }, logging: false });
  await fetch(`${API}/eventos/${evento}`, { method: 'DELETE', headers: ADMIN }).catch(() => {});
  await apagar();
});

test('la portada es pública y lista los eventos programados con su precio y puestos libres', async () => {
  const r = await fetch(`${API}/portada`);
  assert.equal(r.status, 200);
  const lista = await r.json();
  const e = lista.find((x) => x.id === evento);
  assert.ok(e, 'el evento nuevo aparece en la portada');
  assert.equal(e.tipo, 'FUTBOL'); assert.ok(e.libres > 40000); assert.equal(e.desde, 50000); assert.ok(e.recinto.nombre);
  assert.equal((await (await fetch(`${API}/portada?tipo=CONCIERTO`)).json()).some((x) => x.id === evento), false);
  assert.equal((await (await fetch(`${API}/portada?q=${encodeURIComponent('Evento QR ' + sufijo)}`)).json()).length, 1);
  assert.equal((await fetch(`${API}/portada?tipo=OTRO`)).status, 400);
});

test('registro, inicio de sesión y sesión: claves guardadas con hash y errores sin pistas', async () => {
  assert.equal(ana.usuario.rol, 'cliente');
  assert.equal((await llamar('POST', '/auth/registro', { cuerpo: { nombre: 'Ana', email: correo('ana'), clave: 'otra-clave-123' } })).status, 409);
  assert.equal((await llamar('POST', '/auth/registro', { cuerpo: { nombre: 'X', email: 'no-es-correo', clave: '123' } })).status, 400);
  const ok = await llamar('POST', '/auth/login', { cuerpo: { email: correo('ana'), clave: 'clave-segura-123' } });
  assert.equal(ok.status, 200);
  const mal = await llamar('POST', '/auth/login', { cuerpo: { email: correo('ana'), clave: 'incorrecta-123' } });
  const noExiste = await llamar('POST', '/auth/login', { cuerpo: { email: correo('nadie'), clave: 'incorrecta-123' } });
  assert.equal(mal.status, 401); assert.equal(noExiste.status, 401);
  assert.equal((await mal.json()).error, (await noExiste.json()).error);
  const [{ passwordHash }] = await sel('SELECT passwordHash FROM dbo.Usuarios WHERE email = :e', { e: correo('ana') });
  assert.match(passwordHash, /^scrypt\$/); assert.ok(!passwordHash.includes('clave-segura'));
  const yo = await (await llamar('GET', '/auth/yo', { token: ana.token })).json();
  assert.equal(yo.email, correo('ana'));
  assert.equal((await llamar('GET', '/auth/yo')).status, 401);
  assert.equal((await llamar('GET', '/auth/yo', { token: ana.token.slice(0, -3) + 'abc' })).status, 401);
  assert.equal((await llamar('POST', '/auth/google', { cuerpo: { credential: 'x'.repeat(40) } })).status, 503, 'sin GOOGLE_CLIENT_ID el inicio con Google queda deshabilitado');
});

test('se puede navegar sin cuenta, pero reservar y comprar exigen sesión', async () => {
  assert.equal((await fetch(`${API}/eventos/${evento}/disponibilidad`)).status, 200);
  assert.equal((await llamar('POST', `/eventos/${evento}/reservar-temporal`, { cuerpo: { asientoIds: [asientos[0]], sessionId: 'visitante-12345' } })).status, 401);
  assert.equal((await llamar('POST', `/eventos/${evento}/comprar`, { cuerpo: { sessionId: 'visitante-12345', pago: { token: 'tok_prueba_12345678' } } })).status, 401);
  assert.equal((await llamar('GET', '/boletos/mios')).status, 401);
});

test('comprar deja boletas ligadas a la cuenta, con el correo de la cuenta, sin exponer el secreto del QR', async () => {
  compra1 = await reservarYComprar(ana, [asientos[0], asientos[1]]);
  assert.equal(compra1.boletos.length, 2);
  assert.ok(compra1.boletos.every((b) => b.codigo && !('secreto' in b) && !('SecretoQR' in b)));
  const [v] = await sel('SELECT v.usuarioId, c.email FROM dbo.Ventas v JOIN dbo.Clientes c ON c.id = v.clienteId WHERE v.id = :v', { v: compra1.ventaId });
  assert.equal(v.email, correo('ana'));
  const mias = await (await llamar('GET', '/boletos/mios', { token: ana.token })).json();
  assert.equal(mias.length, 2);
  assert.equal(mias[0].evento.id, evento); assert.match(mias[0].lugar, /Sector \d+ · Fila .+ · Puesto/);
  assert.equal((await (await llamar('GET', '/boletos/mios', { token: beto.token })).json()).length, 0);
});

test('el QR solo lo ve su dueño y cambia cada 30 segundos', async () => {
  const [b] = await (await llamar('GET', '/boletos/mios', { token: ana.token })).json();
  const uno = await (await llamar('GET', `/boletos/${b.id}/qr`, { token: ana.token })).json();
  assert.match(uno.payload, /^TQ1\.\d+\.\d+\.[\w-]{16}$/);
  assert.equal(uno.segundos, 30); assert.ok(uno.expiraEn > Date.now() - 1000 && uno.expiraEn <= Date.now() + 30000 + 1000);
  const otra = (await sel('SELECT SecretoQR FROM dbo.BoletosEmitidos WHERE id = :i', { i: b.id }))[0].SecretoQR;
  const siguiente = `TQ1.${b.id}.${uno.ventana + 1}.${boletos.macDe(otra, b.id, uno.ventana + 1)}`;
  assert.notEqual(siguiente, uno.payload, 'la ventana siguiente produce otro código');
  assert.equal((await llamar('GET', `/boletos/${b.id}/qr`, { token: beto.token })).status, 404, 'otra cuenta no puede pedir el QR');
  assert.equal((await llamar('GET', `/boletos/${b.id}/qr`)).status, 401);
});

test('puerta: acepta el QR vigente una sola vez, rechaza capturas viejas y códigos falsos', async () => {
  const [b1, b2] = await (await llamar('GET', '/boletos/mios', { token: ana.token })).json();
  const secreto = async (id) => (await sel('SELECT SecretoQR FROM dbo.BoletosEmitidos WHERE id = :i', { i: id }))[0].SecretoQR;
  const w = boletos.ventanaActual();
  const con = (id, s, ventana, mac) => `TQ1.${id}.${ventana}.${mac ?? boletos.macDe(s, id, ventana)}`;
  const validar = async (payload, token = portero.token) => { const r = await llamar('POST', '/accesos/validar', { token, cuerpo: { payload } }); return { status: r.status, cuerpo: await r.json() }; };

  assert.equal((await validar(con(b1.id, 'x', w), ana.token)).status, 403, 'un cliente no puede validar boletas');
  assert.equal((await validar(con(b1.id, 'x', w), null)).status, 401);

  const s1 = await secreto(b1.id);
  const vieja = await validar(con(b1.id, s1, w - 3));                       // captura de hace más de un minuto
  assert.equal(vieja.cuerpo.resultado, 'denegado'); assert.match(vieja.cuerpo.motivo, /vencido/i);
  const falsa = await validar(con(b1.id, s1, w, 'AAAAAAAAAAAAAAAA'));
  assert.equal(falsa.cuerpo.resultado, 'denegado'); assert.match(falsa.cuerpo.motivo, /falso/i);
  assert.equal((await validar('basura')).cuerpo.resultado, 'denegado');

  const ok = await validar(con(b1.id, s1, w));
  assert.equal(ok.cuerpo.resultado, 'permitido'); assert.equal(ok.cuerpo.boleto.evento.id, evento);
  const otraVez = await validar(con(b1.id, s1, w - 1));                      // aún dentro de la tolerancia: la boleta ya se usó
  assert.equal(otraVez.cuerpo.resultado, 'duplicado');

  const s2 = await secreto(b2.id);
  const carrera = await Promise.all([validar(con(b2.id, s2, w)), validar(con(b2.id, s2, w))]); // dos puertas leen a la vez
  assert.deepEqual(carrera.map((x) => x.cuerpo.resultado).sort(), ['duplicado', 'permitido']);

  const log = await (await llamar('GET', `/accesos?eventoId=${evento}`, { token: portero.token })).json();
  assert.ok(['permitido', 'duplicado', 'denegado'].every((r) => log.some((x) => x.resultado === r)));
  const qrUsada = await llamar('GET', `/boletos/${b1.id}/qr`, { token: ana.token });
  assert.equal(qrUsada.status, 409, 'una boleta usada ya no entrega QR');
});

test('reembolso: anula las boletas, devuelve los puestos y no procede si ya se usaron', async () => {
  assert.equal((await llamar('POST', `/ventas/${compra1.ventaId}/reembolso`, { extra: ADMIN })).status, 409, 'compra1 tiene boletas usadas');
  compra2 = await reservarYComprar(beto, [asientos[2], asientos[3]]);
  assert.equal((await llamar('POST', `/ventas/${compra2.ventaId}/reembolso`, { token: beto.token })).status, 403, 'un cliente no reembolsa');
  const r = await llamar('POST', `/ventas/${compra2.ventaId}/reembolso`, { extra: ADMIN });
  assert.equal(r.status, 200); assert.equal((await r.json()).puestosLiberados, 2);
  const estados = await sel('SELECT estado FROM dbo.InventarioAsientos WHERE id IN (:a, :b)', { a: asientos[2], b: asientos[3] });
  assert.deepEqual(estados.map((e) => e.estado), ['disponible', 'disponible']);
  assert.equal((await llamar('POST', `/ventas/${compra2.ventaId}/reembolso`, { extra: ADMIN })).status, 409);
  const misBeto = await (await llamar('GET', '/boletos/mios', { token: beto.token })).json();
  assert.equal(misBeto.length, 0, 'las boletas reembolsadas no aparecen');
  const d = await (await llamar('GET', `/ventas/${compra2.ventaId}`, { extra: ADMIN })).json();
  assert.equal(d.estado, 'reembolsada'); assert.ok(d.pagos.every((p) => p.estado === 'reembolsado' && !('token' in p)));
});

test('administración: ventas, tablero, clientes, cuentas, personal, nómina y reportes salen de la base', async () => {
  const get = async (ruta) => { const r = await llamar('GET', ruta, { extra: ADMIN }); assert.equal(r.status, 200, ruta); return r.json(); };
  const ventas = await get(`/ventas?eventoId=${evento}`);
  assert.ok(ventas.length >= 2 && ventas.every((v) => v.evento === `Evento QR ${sufijo}`));
  const tablero = await get('/metricas/resumen');
  assert.ok(tablero.totales.ventas >= 1 && Array.isArray(tablero.porDia) && Array.isArray(tablero.eventos) && tablero.ultimas.length >= 1);
  assert.ok((await get('/clientes?q=Ana')).some((c) => c.email === correo('ana')));
  const inv = await get(`/inventario/${evento}`);
  assert.ok(inv.porEstado.vendido >= 2 && inv.secciones.length > 0);
  assert.equal((await llamar('GET', '/ventas')).status, 401, 'sin clave ni sesión de administrador no se ven las ventas');

  const cuentas = await get(`/usuarios?q=${sufijo}`);
  assert.ok(cuentas.length >= 3);
  const ana2 = cuentas.find((c) => c.email === correo('ana'));
  const cambio = await llamar('PATCH', `/usuarios/${ana2.id}`, { extra: ADMIN, cuerpo: { rol: 'vendedor' } });
  assert.equal((await cambio.json()).rol, 'vendedor');
  const sin = await llamar('PATCH', `/usuarios/${ana2.id}`, { extra: ADMIN, cuerpo: { activo: false } });
  assert.equal((await sin.json()).activo, false);
  assert.equal((await llamar('GET', '/auth/yo', { token: ana.token })).status, 401, 'una cuenta desactivada pierde la sesión');
  assert.equal((await llamar('POST', '/auth/login', { cuerpo: { email: correo('ana'), clave: 'clave-segura-123' } })).status, 403);

  const doc = `T${sufijo}`.slice(0, 20);
  const p = await (await llamar('POST', '/personal', { extra: ADMIN, cuerpo: { nombre: 'Seguridad Prueba', documento: doc, cargo: 'Seguridad', tarifaHora: 20000 } })).json();
  assert.equal((await llamar('POST', '/personal', { extra: ADMIN, cuerpo: { nombre: 'Otro', documento: doc, cargo: 'Aseo', tarifaHora: 1 } })).status, 409);
  const n = await (await llamar('PUT', `/nominas/${evento}`, { extra: ADMIN, cuerpo: { personalId: p.id, horas: 6 } })).json();
  assert.equal(Number(n.valor), 120000);
  const nom = await get(`/nominas/${evento}`);
  assert.equal(nom.total, 120000);
  const rend = await (await llamar('POST', `/rendimientos/${evento}/calcular`, { extra: ADMIN })).json();
  assert.equal(rend.boletosVendidos, 2); assert.equal(rend.asistentes, 2); assert.equal(rend.asistencia, 100);
  const ing = await (await llamar('POST', '/ingresos/recalcular', { extra: ADMIN, cuerpo: { anio: new Date().getFullYear() } })).json();
  assert.ok(ing.length >= 1);
  const periodo = new Date().toISOString().slice(0, 7);
  const repRes = await llamar('POST', '/reportes', { extra: ADMIN, cuerpo: { periodo } });
  assert.equal(repRes.status, 201);
  const rep = await repRes.json();
  assert.ok(Number(rep.egresos) >= 120000);
  assert.equal(Number(rep.utilidad), Number(rep.ingresos) - Number(rep.egresos));
  assert.equal((await llamar('POST', '/reportes', { extra: ADMIN, cuerpo: { periodo: '2026-13' } })).status, 400);
  await llamar('DELETE', `/nominas/${evento}/${p.id}`, { extra: ADMIN });
  await sequelize.query('DELETE FROM dbo.Personal WHERE id = :i', { replacements: { i: p.id }, logging: false });
  await sequelize.query('DELETE FROM dbo.RendimientosEvento WHERE eventoId = :e', { replacements: { e: evento }, logging: false });
  await sequelize.query('DELETE FROM dbo.ReportesFinancieros WHERE periodo = :p', { replacements: { p: periodo }, logging: false });
});
