// Sesiones sin estado: un token firmado (HMAC-SHA256) con el usuario y su vencimiento. Sin dependencias externas.
const crypto = require('crypto');

const DIAS_SESION = 7;
const b64u = (b) => Buffer.from(b).toString('base64url');

function secreto() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') throw new Error('Falta JWT_SECRET en el servidor');
  return 'secreto-solo-para-desarrollo'; // fuera de producción las sesiones sobreviven a los reinicios
}

const firma = (texto) => crypto.createHmac('sha256', secreto()).update(texto).digest('base64url');

function firmar(usuario) {
  const cuerpo = b64u(JSON.stringify({ id: usuario.id, rol: usuario.rol, email: usuario.email, nombre: usuario.nombre, exp: Date.now() + DIAS_SESION * 864e5 }));
  return `${cuerpo}.${firma(cuerpo)}`;
}

/** Devuelve el contenido del token, o null si es inválido o venció. */
function verificar(token) {
  if (typeof token !== 'string') return null;
  const [cuerpo, f] = token.split('.');
  if (!cuerpo || !f) return null;
  const esperado = Buffer.from(firma(cuerpo)), dado = Buffer.from(f);
  if (esperado.length !== dado.length || !crypto.timingSafeEqual(esperado, dado)) return null;
  try {
    const p = JSON.parse(Buffer.from(cuerpo, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

module.exports = { firmar, verificar, firma, b64u };
