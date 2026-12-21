const crypto = require('crypto');
const { promisify } = require('util');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const tokens = require('./tokens');
const correo = require('./emailService');

const scrypt = promisify(crypto.scrypt);
const Q = sequelize.QueryTypes;
const ROLES = ['cliente', 'admin', 'operador', 'vendedor', 'portero'];
const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: Q.SELECT, logging: false });
const publico = (u) => ({ id: u.id, nombre: u.nombre, email: u.email, rol: u.rol, ...(u.emailVerificado === undefined ? {} : { emailVerificado: !!u.emailVerificado }) });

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

async function crear({ nombre, email, clave, rol = 'cliente', googleSub = null, verificado = false }) {
  if (!ROLES.includes(rol)) throw new ErrorHttp(400, 'Rol inválido');
  const hash = clave ? await hashClave(clave) : null;
  const [u] = await sel(
    `INSERT INTO dbo.Usuarios (nombre, email, passwordHash, rol, GoogleSub, EmailVerificado) OUTPUT inserted.id, inserted.nombre, inserted.email, inserted.rol, inserted.EmailVerificado AS emailVerificado
     VALUES (:nombre, :email, :hash, :rol, :g, :v)`, { nombre, email, hash, rol, g: googleSub, v: verificado ? 1 : 0 });
  return u;
}

async function registrar({ nombre, email, clave }) {
  const [ya] = await sel('SELECT id, passwordHash FROM dbo.Usuarios WHERE email = :email', { email });
  if (ya) throw new ErrorHttp(409, ya.passwordHash ? 'Ya existe una cuenta con ese correo. Inicia sesión.' : 'Ese correo ya tiene cuenta con Google. Entra con Google.');
  const u = await crear({ nombre, email, clave });
  enviarVerificacion(u).catch((e) => console.error('[correo] verificación:', e.message));
  return { token: tokens.firmar(u), usuario: publico(u) };
}

async function iniciarSesion({ email, clave, ip }) {
  const f = frenar(`${email}|${ip}`);
  const [u] = await sel('SELECT id, nombre, email, rol, activo, passwordHash, EmailVerificado AS emailVerificado FROM dbo.Usuarios WHERE email = :email', { email });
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
  let [u] = await sel('SELECT id, nombre, email, rol, activo, GoogleSub, EmailVerificado AS emailVerificado FROM dbo.Usuarios WHERE GoogleSub = :s OR email = :email', { s: info.sub, email });
  if (!u) u = await crear({ nombre: info.name || email.split('@')[0], email, googleSub: info.sub, verificado: true });
  else {
    if (!u.activo) throw new ErrorHttp(403, 'La cuenta está desactivada');
    if (!u.GoogleSub) await sequelize.query('UPDATE dbo.Usuarios SET GoogleSub = :s, EmailVerificado = 1 WHERE id = :id', { replacements: { s: info.sub, id: u.id }, logging: false });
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
  return publico(await crear({ nombre, email, clave, rol, verificado: true }));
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

const yo = async (id) => { const [u] = await sel('SELECT id, nombre, email, rol, EmailVerificado AS emailVerificado FROM dbo.Usuarios WHERE id = :id AND activo = 1', { id }); return u || null; };

async function eliminar(id, quien) {
  if (id === quien) throw new ErrorHttp(400, 'No puedes eliminar tu propia cuenta');
  const [u] = await sel('SELECT id FROM dbo.Usuarios WHERE id = :id', { id });
  if (!u) throw new ErrorHttp(404, 'Usuario no encontrado');
  const [{ n }] = await sel('SELECT (SELECT COUNT(*) FROM dbo.Ventas WHERE usuarioId = :id) + (SELECT COUNT(*) FROM dbo.LogAcceso WHERE usuarioId = :id) AS n', { id });
  if (n > 0) throw new ErrorHttp(409, 'La cuenta tiene compras o lecturas de acceso registradas: desactívala en vez de eliminarla');
  await sequelize.query('DELETE FROM dbo.Usuarios WHERE id = :id', { replacements: { id }, logging: false });
}

// ── Tokens de cuenta: recuperar clave y verificar correo ───────────────────────────────────────
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
async function crearTokenCuenta(usuarioId, tipo, minutos) {
  const token = crypto.randomBytes(32).toString('base64url');
  await sequelize.query("UPDATE dbo.TokensCuenta SET usadoEn = SYSUTCDATETIME() WHERE usuarioId = :u AND tipo = :t AND usadoEn IS NULL", { replacements: { u: usuarioId, t: tipo }, logging: false }); // el nuevo invalida los anteriores
  await sequelize.query('INSERT INTO dbo.TokensCuenta (usuarioId, tipo, hash, expiraEn) VALUES (:u, :t, :h, DATEADD(MINUTE, :m, SYSUTCDATETIME()))', { replacements: { u: usuarioId, t: tipo, h: hashToken(token), m: minutos }, logging: false });
  return token;
}
/** Consume un token válido (existe, del tipo, sin usar y sin vencer) y devuelve su usuario; si no, 400. */
async function consumirToken(token, tipo) {
  const [t] = await sel("SELECT id, usuarioId FROM dbo.TokensCuenta WHERE hash = :h AND tipo = :t AND usadoEn IS NULL AND expiraEn > SYSUTCDATETIME()", { h: hashToken(String(token)), t: tipo });
  if (!t) throw new ErrorHttp(400, 'El enlace no es válido o ya venció. Pide uno nuevo.');
  const [gano] = await sel("UPDATE dbo.TokensCuenta SET usadoEn = SYSUTCDATETIME() OUTPUT inserted.id WHERE id = :id AND usadoEn IS NULL", { id: t.id });
  if (!gano) throw new ErrorHttp(400, 'El enlace no es válido o ya venció. Pide uno nuevo.');
  return t.usuarioId;
}

async function enviarVerificacion(u) {
  const token = await crearTokenCuenta(u.id, 'verificar', 48 * 60);
  await correo.notificar('verificar', u.email, { nombre: u.nombre, token });
}
async function reenviarVerificacion(usuarioId) {
  const [u] = await sel('SELECT id, nombre, email, EmailVerificado AS v FROM dbo.Usuarios WHERE id = :id', { id: usuarioId });
  if (!u) throw new ErrorHttp(404, 'Usuario no encontrado');
  if (u.v) return { yaVerificado: true };
  const [reciente] = await sel("SELECT TOP 1 id FROM dbo.TokensCuenta WHERE usuarioId = :id AND tipo = 'verificar' AND creadoEn > DATEADD(SECOND, -60, SYSUTCDATETIME())", { id: usuarioId });
  if (reciente) throw new ErrorHttp(429, 'Ya te enviamos un correo hace un momento. Revisa tu bandeja o espera un minuto.');
  await enviarVerificacion(u);
  return { enviado: true, simulado: !correo.activo() };
}
async function verificarCorreo(token) {
  const id = await consumirToken(token, 'verificar');
  await sequelize.query('UPDATE dbo.Usuarios SET EmailVerificado = 1 WHERE id = :id', { replacements: { id }, logging: false });
  return { verificado: true };
}
/** Sin verificar el correo no se compra, pero solo cuando los correos están activos (si no, nadie podría verificarlo). */
async function exigirCorreoVerificado(usuarioId) {
  if (!correo.activo()) return;
  const [u] = await sel('SELECT EmailVerificado AS v FROM dbo.Usuarios WHERE id = :id', { id: usuarioId });
  if (!u?.v) { const e = new ErrorHttp(403, 'Verifica tu correo para comprar: te enviamos un enlace al registrarte.'); e.detalle = { codigo: 'email_no_verificado' }; throw e; }
}

const olvidos = new Map();
async function pedirRestablecer({ email, ip }) {
  const clave = `${email}|${ip}`, ahora = Date.now(), r = olvidos.get(clave);
  if (r && r.hasta > ahora && r.n >= 5) throw new ErrorHttp(429, 'Demasiadas solicitudes. Intenta de nuevo en un rato.');
  olvidos.set(clave, r && r.hasta > ahora ? { n: r.n + 1, hasta: r.hasta } : { n: 1, hasta: ahora + 3600e3 });
  const [u] = await sel('SELECT id, nombre, email FROM dbo.Usuarios WHERE email = :email AND activo = 1', { email });
  if (u) { const token = await crearTokenCuenta(u.id, 'reset', 60); await correo.notificar('restablecer', u.email, { nombre: u.nombre, token }); }
  return { ok: true }; // la respuesta es la misma exista o no la cuenta: no revela qué correos están registrados
}
async function restablecerClave({ token, clave }) {
  const id = await consumirToken(token, 'reset');
  const hash = await hashClave(clave);
  await sequelize.query('UPDATE dbo.Usuarios SET passwordHash = :hash, EmailVerificado = 1 WHERE id = :id', { replacements: { hash, id }, logging: false }); // abrir el enlace prueba que el correo es suyo
  const [u] = await sel('SELECT id, nombre, email, rol, EmailVerificado AS emailVerificado FROM dbo.Usuarios WHERE id = :id', { id });
  return { token: tokens.firmar(u), usuario: publico(u) };
}

module.exports = { pedirRestablecer, restablecerClave, verificarCorreo, reenviarVerificacion, exigirCorreoVerificado, eliminar, hashClave, registrar, iniciarSesion, conGoogle, listar, crearPersonal, actualizar, yo, ROLES };
