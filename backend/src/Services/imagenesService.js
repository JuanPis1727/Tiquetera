const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const portada = require('./portadaService');

const CARPETA = path.join(__dirname, '..', '..', '..', 'public', 'uploads', 'eventos');
const MAX_BYTES = 4 * 1024 * 1024;

// El tipo se decide por los primeros bytes del archivo, no por lo que declare el cliente.
function detectar(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });
const quitarArchivo = (url) => { if (url && /^\/uploads\/eventos\/[\w.-]+$/.test(url)) fs.promises.unlink(path.join(CARPETA, path.basename(url))).catch(() => {}); };

async function guardar(eventoId, buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new ErrorHttp(400, 'Falta la imagen (envíala como JPG, PNG o WebP)');
  if (buffer.length > MAX_BYTES) throw new ErrorHttp(413, 'La imagen pesa más de 4 MB');
  const ext = detectar(buffer);
  if (!ext) throw new ErrorHttp(415, 'El archivo no es una imagen JPG, PNG o WebP válida');
  const [ev] = await sel('SELECT id, ImagenUrl FROM dbo.Eventos WHERE id = :e', { e: eventoId });
  if (!ev) throw new ErrorHttp(404, 'Evento no encontrado');
  await fs.promises.mkdir(CARPETA, { recursive: true });
  const nombre = `${eventoId}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  await fs.promises.writeFile(path.join(CARPETA, nombre), buffer);
  const url = `/uploads/eventos/${nombre}`;
  await sequelize.query('UPDATE dbo.Eventos SET ImagenUrl = :u WHERE id = :e', { replacements: { u: url, e: eventoId }, logging: false });
  quitarArchivo(ev.ImagenUrl);
  portada.invalidar();
  return { imagenUrl: url };
}

async function quitar(eventoId) {
  const [ev] = await sel('SELECT ImagenUrl FROM dbo.Eventos WHERE id = :e', { e: eventoId });
  if (!ev) throw new ErrorHttp(404, 'Evento no encontrado');
  await sequelize.query('UPDATE dbo.Eventos SET ImagenUrl = NULL WHERE id = :e', { replacements: { e: eventoId }, logging: false });
  quitarArchivo(ev.ImagenUrl);
  portada.invalidar();
}

module.exports = { guardar, quitar, quitarArchivo };
