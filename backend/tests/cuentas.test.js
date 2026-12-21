// Verificación de correo, recuperación de clave y envío de correos (la API de Resend se intercepta, no se envía nada real).
process.env.NODE_ENV = 'test';
process.env.PORT = '3105';
process.env.BARRIDO_MS = '60000';
process.env.RESEND_API_KEY = 're_clave_de_prueba';
process.env.APP_URL = 'http://localhost:5173';

const test = require('node:test');
const assert = require('node:assert/strict');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');

const API = 'http://localhost:3105/api';
const sufijo = `${Date.now()}`;
const correo = (n) => `${n}-${sufijo}@cuentas.test`;

// Intercepta solo las llamadas a Resend: guarda lo que se "envió" y deja pasar el resto
const enviados = [];
let fallar = false;
const fetchReal = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.resend.com/')) {
    if (fallar) return new Response('boom', { status: 500 });
    enviados.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ id: `msg_${enviados.length}` }), { status: 200 });
  }
  return fetchReal(url, opts);
};
const ultimoPara = (email) => [...enviados].reverse().find((m) => m.to.includes(email));
const tokenDe = (m) => /token=([\w-]+)/.exec(m.html)[1];
const post = (ruta, cuerpo, token) => fetch(`${API}${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(cuerpo ?? {}) });

test.before(async () => { await iniciar(); });
test.after(async () => {
  global.fetch = fetchReal;
  await sequelize.query('DELETE FROM dbo.Usuarios WHERE email LIKE :p', { replacements: { p: `%${sufijo}@cuentas.test` }, logging: false });
  await apagar();
});

test('registro: envía el correo de verificación, y sin verificar no se puede comprar', async () => {
  const r = await post('/auth/registro', { nombre: 'Ana', email: correo('ana'), clave: 'clave-segura-123' });
  assert.equal(r.status, 201);
  const sesion = await r.json();
  assert.equal(sesion.usuario.emailVerificado, false);
  await new Promise((x) => setTimeout(x, 300));
  const m = ultimoPara(correo('ana'));
  assert.ok(m, 'salió el correo'); assert.match(m.subject, /Confirma tu correo/); assert.match(m.html, /#\/verificar\?token=/); assert.match(m.from, /JIZPass/);

  const compra = await post('/eventos/1/comprar', { sessionId: 'x-12345678' }, sesion.token);
  assert.equal(compra.status, 403);
  assert.equal((await compra.json()).detalle.codigo, 'email_no_verificado');

  assert.equal((await post('/auth/verificar', { token: 'x'.repeat(43) })).status, 400, 'token inventado');
  assert.equal((await post('/auth/verificar', { token: tokenDe(m) })).status, 200);
  assert.equal((await post('/auth/verificar', { token: tokenDe(m) })).status, 400, 'el enlace sirve una sola vez');
  const yo = await (await fetch(`${API}/auth/yo`, { headers: { Authorization: `Bearer ${sesion.token}` } })).json();
  assert.equal(yo.emailVerificado, true);
  assert.notEqual((await post('/eventos/1/comprar', { sessionId: 'x-12345678' }, sesion.token)).status, 403, 'verificado: ya pasa esa puerta');
  assert.deepEqual(await (await post('/auth/reenviar-verificacion', {}, sesion.token)).json(), { yaVerificado: true });
});

test('reenviar la verificación tiene un enfriamiento de un minuto', async () => {
  const s = await (await post('/auth/registro', { nombre: 'Beto', email: correo('beto'), clave: 'clave-segura-123' })).json();
  assert.equal((await post('/auth/reenviar-verificacion', {}, s.token)).status, 429, 'acaba de recibir el del registro');
  await sequelize.query("UPDATE dbo.TokensCuenta SET creadoEn = DATEADD(MINUTE, -5, SYSUTCDATETIME()) WHERE usuarioId = :u", { replacements: { u: s.usuario.id }, logging: false });
  const antes = enviados.length;
  const r = await post('/auth/reenviar-verificacion', {}, s.token);
  assert.equal(r.status, 200); assert.equal((await r.json()).enviado, true);
  assert.equal(enviados.length, antes + 1);
  const viejo = (await sequelize.query("SELECT COUNT(*) n FROM dbo.TokensCuenta WHERE usuarioId = :u AND tipo = 'verificar' AND usadoEn IS NULL", { replacements: { u: s.usuario.id }, type: 'SELECT', logging: false }))[0].n;
  assert.equal(viejo, 1, 'el enlace nuevo invalida al anterior');
});

test('recuperar clave: respuesta idéntica exista o no la cuenta, enlace de un solo uso y clave nueva', async () => {
  const antes = enviados.length;
  const noExiste = await post('/auth/olvide', { email: correo('nadie') });
  const existe = await post('/auth/olvide', { email: correo('ana') });
  assert.equal(noExiste.status, 200); assert.equal(existe.status, 200);
  assert.deepEqual(await noExiste.json(), await existe.json(), 'no revela qué correos están registrados');
  await new Promise((x) => setTimeout(x, 300));
  assert.equal(enviados.length, antes + 1, 'solo se escribió a la cuenta real');
  assert.equal((await post('/auth/olvide', { email: 'no-es-correo' })).status, 400);

  const m = ultimoPara(correo('ana'));
  assert.match(m.subject, /Restablece/); const token = tokenDe(m);
  assert.equal((await post('/auth/restablecer', { token, clave: 'corta' })).status, 400);
  const r = await post('/auth/restablecer', { token, clave: 'clave-nueva-456' });
  assert.equal(r.status, 200);
  const s = await r.json(); assert.ok(s.token); assert.equal(s.usuario.email, correo('ana'));
  assert.equal((await post('/auth/restablecer', { token, clave: 'otra-clave-789' })).status, 400, 'un solo uso');
  assert.equal((await post('/auth/login', { email: correo('ana'), clave: 'clave-segura-123' })).status, 401, 'la clave vieja ya no entra');
  assert.equal((await post('/auth/login', { email: correo('ana'), clave: 'clave-nueva-456' })).status, 200);
});

test('limita las solicitudes de recuperación y un fallo del servicio de correo no rompe el registro', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await post('/auth/olvide', { email: correo('limite') })).status, 200);
  assert.equal((await post('/auth/olvide', { email: correo('limite') })).status, 429);
  fallar = true;
  const r = await post('/auth/registro', { nombre: 'Caro', email: correo('caro'), clave: 'clave-segura-123' });
  assert.equal(r.status, 201, 'aunque Resend responda 500 la cuenta se crea');
  fallar = false;
});
