const { validationResult } = require('express-validator');

class ErrorHttp extends Error {
  constructor(status, mensaje, detalle) {
    super(mensaje);
    this.status = status;
    this.detalle = detalle;
  }
}

// Envuelve handlers async para que los errores lleguen al manejador central.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Corta la petición con 400 si express-validator encontró errores.
const validar = (req, _res, next) => {
  const r = validationResult(req);
  if (!r.isEmpty()) {
    return next(new ErrorHttp(400, 'Datos inválidos', r.array().map((e) => ({ campo: e.path, mensaje: e.msg }))));
  }
  next();
};

const noEncontrado = (req, _res, next) => next(new ErrorHttp(404, `Ruta no encontrada: ${req.method} ${req.originalUrl}`));

// eslint-disable-next-line no-unused-vars
const manejarErrores = (err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({
    error: status >= 500 ? 'Error interno del servidor' : err.message,
    ...(err.detalle ? { detalle: err.detalle } : {}),
  });
};

// Acceso de organizador (crear/eliminar eventos). Con ADMIN_TOKEN definido exige la cabecera x-admin-token;
// sin él solo se permite fuera de producción (desarrollo). Aún no hay inicio de sesión de usuarios.
const crypto = require('crypto');
const tokens = require('../src/Services/tokens');

/** Si llega un token válido en Authorization: Bearer, deja el usuario en req.usuario; si no, sigue como visitante. */
function autenticar(req, _res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const p = m ? tokens.verificar(m[1]) : null;
  if (p) req.usuario = { id: p.id, rol: p.rol, email: p.email, nombre: p.nombre };
  next();
}

/** Exige sesión iniciada (y cuenta activa). */
async function requiereLogin(req, _res, next) {
  try {
    if (!req.usuario) return next(new ErrorHttp(401, 'Inicia sesión para continuar'));
    const sequelize = require('../config/db.config');
    const [u] = await sequelize.query('SELECT rol, activo FROM dbo.Usuarios WHERE id = :id', { replacements: { id: req.usuario.id }, type: sequelize.QueryTypes.SELECT, logging: false });
    if (!u || !u.activo) return next(new ErrorHttp(401, 'La cuenta no existe o está desactivada'));
    req.usuario.rol = u.rol; // el rol vigente manda sobre el del token
    next();
  } catch (e) { next(e); }
}

/** Exige sesión con uno de los roles dados. */
const requiereRol = (...roles) => [requiereLogin, (req, _res, next) => (roles.includes(req.usuario.rol) ? next() : next(new ErrorHttp(403, 'No tienes permiso para esto')))];

function soloAdmin(req, res, next) {
  // Sesión de un administrador, o la clave ADMIN_TOKEN (cabecera x-admin-token)
  if (req.usuario?.rol === 'admin') return requiereLogin(req, res, (e) => (e ? next(e) : req.usuario.rol === 'admin' ? next() : next(new ErrorHttp(403, 'No tienes permiso para esto'))));
  const esperado = process.env.ADMIN_TOKEN;
  const claveValida = () => {
    const dado = Buffer.from(String(req.headers['x-admin-token'] || ''));
    const ok = Buffer.from(esperado);
    return dado.length === ok.length && crypto.timingSafeEqual(dado, ok);
  };
  // Quien inició sesión con otro rol (cliente, portero…) nunca administra, ni siquiera en desarrollo sin ADMIN_TOKEN
  if (req.usuario && !(esperado && claveValida())) return next(new ErrorHttp(403, 'No tienes permiso para esto'));
  if (!esperado) {
    if (process.env.NODE_ENV === 'production') return next(new ErrorHttp(403, 'Administración deshabilitada: falta ADMIN_TOKEN en el servidor'));
    return next(); // desarrollo sin sesión: abierto, para el laboratorio
  }
  if (!claveValida()) return next(new ErrorHttp(401, 'Clave de administrador inválida'));
  next();
}

module.exports = { ErrorHttp, asyncHandler, validar, noEncontrado, manejarErrores, soloAdmin, autenticar, requiereLogin, requiereRol };
