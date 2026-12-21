const crypto = require('crypto');
const { promisify } = require('util');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const tokens = require('./tokens');

const scrypt = promisify(crypto.scrypt);
const Q = sequelize.QueryTypes;
const ROLES = ['cliente', 'admin', 'operador', 'vendedor', 'portero'];
const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: Q.SELECT, logging: false });
const publico = (u) => ({ id: u.id, nombre: u.nombre, email: u.email, rol: u.rol });

async function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(clave, sal, 64);
  return `scrypt$${sal.toString('hex')}$${h.toString('hex')}`;
}
async function claveValida(clave, guardado) {
  const [alg, sal, h] = String(guardado || '').split('$');
  if (alg !== 'scrypt' || !sal || !h) return false;
  const esperado = Buffer.from(h, 'hex'), dado = await scrypt(clave, Buffer.from(sal, 'hex'), esperado.length);
  return esperado.length === dado.length && crypto.timingSafeEqual(esperado, dado);
}

// Freno a la fuerza bruta: 8 intentos fallidos por correo y dirección cada 15 minutos
const intentos = new Map();
function frenar(clave) {
  const ahora = Date.now(), r = intentos.get(clave);
  if (r && r.hasta > ahora && r.n >= 8) throw new ErrorHttp(429, 'Demasiados intentos. Espera unos minutos e intenta de nuevo.');
  return {
    fallo() { const v = r && r.hasta > ahora ? r : { n: 0, hasta: ahora + 15 * 60e3 }; v.n++; intentos.set(clave, v); },
    ok() { intentos.delete(clave); },
  };
}

async function crear({ nombre, email, clave, rol = 'cliente', googleSub = null }) {
  if (!ROLES.includes(rol)) throw new ErrorHttp(400, 'Rol inválido');
  const hash = clave ? await hashClave(clave) : null;
  const [u] = await sel(
    `INSERT INTO dbo.Usuarios (nombre, email, passwordHash, rol, GoogleSub) OUTPUT inserted.id, inserted.nombre, inserted.email, inserted.rol
     VALUES (:nombre, :email, :hash, :rol, :g)`, { nombre, email, hash, rol, g: googleSub });
  return u;
}

async function registrar({ nombre, email, clave }) {
  const [ya] = await sel('SELECT id, passwordHash FROM dbo.Usuarios WHERE email = :email', { email });
  if (ya) throw new ErrorHttp(409, ya.passwordHash ? 'Ya existe una cuenta con ese correo. Inicia sesión.' : 'Ese correo ya tiene cuenta con Google. Entra con Google.');
  const u = await crear({ nombre, email, clave });
  return { token: tokens.firmar(u), usuario: publico(u) };
}

async function iniciarSesion({ email, clave, ip }) {
  const f = frenar(`${email}|${ip}`);
  const [u] = await sel('SELECT id, nombre, email, rol, activo, passwordHash FROM dbo.Usuarios WHERE email = :email', { email });
  // Se calcula el hash aunque no exista la cuenta: el tiempo de respuesta no revela qué correos están registrados
  const ok = await claveValida(clave, u?.passwordHash ?? 'scrypt$00$00');
  if (!u || !ok) { f.fallo(); throw new ErrorHttp(401, u && !u.passwordHash ? 'Esa cuenta entra con Google' : 'Correo o clave incorrectos'); }
  if (!u.activo) throw new ErrorHttp(403, 'La cuenta está desactivada');
  f.ok();
  return { token: tokens.firmar(u), usuario: publico(u) };
}

/** Inicio de sesión con Google: se valida el ID token con Google y debe estar emitido para nuestro GOOGLE_CLIENT_ID. */
async function conGoogle(credential) {
  const cliente = process.env.GOOGLE_CLIENT_ID;
  if (!cliente) throw new ErrorHttp(503, 'El inicio de sesión con Google no está configurado (falta GOOGLE_CLIENT_ID)');
  let info;
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { signal: AbortSignal.timeout(8000) });
    info = await r.json();
    if (!r.ok) throw new Error(info.error_description || 'rechazado');
  } catch { throw new ErrorHttp(401, 'Google no validó la sesión'); }
  if (info.aud !== cliente || !(info.email_verified === true || info.email_verified === 'true') || !info.email || !info.sub) throw new ErrorHttp(401, 'Credencial de Google no válida');
  const email = String(info.email).toLowerCase();
  let [u] = await sel('SELECT id, nombre, email, rol, activo, GoogleSub FROM dbo.Usuarios WHERE GoogleSub = :s OR email = :email', { s: info.sub, email });
  if (!u) u = await crear({ nombre: info.name || email.split('@')[0], email, googleSub: info.sub });
  else {
    if (!u.activo) throw new ErrorHttp(403, 'La cuenta está desactivada');
    if (!u.GoogleSub) await sequelize.query('UPDATE dbo.Usuarios SET GoogleSub = :s WHERE id = :id', { replacements: { s: info.sub, id: u.id }, logging: false });
  }
  return { token: tokens.firmar(u), usuario: publico(u) };
}

// ── Administración de cuentas ─────────────────────────────────────────────────────────────────
const listar = ({ rol, q } = {}) => sel(
  `SELECT TOP 500 id, nombre, email, rol, activo, creadoEn, CASE WHEN GoogleSub IS NULL THEN 0 ELSE 1 END AS conGoogle
     FROM dbo.Usuarios WHERE (:rol IS NULL OR rol = :rol) AND (:q IS NULL OR nombre LIKE :like OR email LIKE :like) ORDER BY creadoEn DESC`,
  { rol: rol || null, q: q || null, like: `%${q || ''}%` });

async function crearPersonal({ nombre, email, clave, rol }) {
  if (rol === 'cliente') throw new ErrorHttp(400, 'Usa el registro para crear clientes');
  const [ya] = await sel('SELECT id FROM dbo.Usuarios WHERE email = :email', { email });
  if (ya) throw new ErrorHttp(409, 'Ya existe una cuenta con ese correo');
  return publico(await crear({ nombre, email, clave, rol }));
}

async function actualizar(id, { rol, activo, nombre, email, clave }, quien) {
  if (id === quien && ((rol && rol !== 'admin') || activo === false)) throw new ErrorHttp(400, 'No puedes quitarte el rol de administrador ni desactivar tu propia cuenta');
  if (rol !== undefined && !ROLES.includes(rol)) throw new ErrorHttp(400, 'Rol inválido');
  const [u] = await sel('SELECT id FROM dbo.Usuarios WHERE id = :id', { id });
  if (!u) throw new ErrorHttp(404, 'Usuario no encontrado');
  if (email !== undefined) {
    const [otro] = await sel('SELECT id FROM dbo.Usuarios WHERE email = :email AND id <> :id', { email, id });
    if (otro) throw new ErrorHttp(409, 'Ya existe una cuenta con ese correo');
  }
  const hash = clave ? await hashClave(clave) : null; // restablecer la clave
  await sequelize.query('UPDATE dbo.Usuarios SET rol = COALESCE(:rol, rol), activo = COALESCE(:activo, activo), nombre = COALESCE(:nombre, nombre), email = COALESCE(:email, email), passwordHash = COALESCE(:hash, passwordHash) WHERE id = :id',
    { replacements: { id, rol: rol ?? null, activo: activo === undefined ? null : activo ? 1 : 0, nombre: nombre ?? null, email: email ?? null, hash }, logging: false });
  const [r] = await sel('SELECT id, nombre, email, rol, activo FROM dbo.Usuarios WHERE id = :id', { id });
  return r;
}

const yo = async (id) => { const [u] = await sel('SELECT id, nombre, email, rol FROM dbo.Usuarios WHERE id = :id AND activo = 1', { id }); return u || null; };

async function eliminar(id, quien) {
  if (id === quien) throw new ErrorHttp(400, 'No puedes eliminar tu propia cuenta');
  const [u] = await sel('SELECT id FROM dbo.Usuarios WHERE id = :id', { id });
  if (!u) throw new ErrorHttp(404, 'Usuario no encontrado');
  const [{ n }] = await sel('SELECT (SELECT COUNT(*) FROM dbo.Ventas WHERE usuarioId = :id) + (SELECT COUNT(*) FROM dbo.LogAcceso WHERE usuarioId = :id) AS n', { id });
  if (n > 0) throw new ErrorHttp(409, 'La cuenta tiene compras o lecturas de acceso registradas: desactívala en vez de eliminarla');
  await sequelize.query('DELETE FROM dbo.Usuarios WHERE id = :id', { replacements: { id }, logging: false });
}

module.exports = { eliminar, hashClave, registrar, iniciarSesion, conGoogle, listar, crearPersonal, actualizar, yo, ROLES };
