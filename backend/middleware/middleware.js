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
function soloAdmin(req, _res, next) {
  const esperado = process.env.ADMIN_TOKEN;
  if (!esperado) {
    if (process.env.NODE_ENV === 'production') return next(new ErrorHttp(403, 'Administración deshabilitada: falta ADMIN_TOKEN en el servidor'));
    return next();
  }
  const dado = Buffer.from(String(req.headers['x-admin-token'] || ''));
  const ok = Buffer.from(esperado);
  if (dado.length !== ok.length || !crypto.timingSafeEqual(dado, ok)) return next(new ErrorHttp(401, 'Clave de administrador inválida'));
  next();
}

module.exports = { ErrorHttp, asyncHandler, validar, noEncontrado, manejarErrores, soloAdmin };
