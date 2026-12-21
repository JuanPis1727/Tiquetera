const eventosService = require('../Services/eventosService');
const reservasService = require('../Services/reservasService');
const ventasService = require('../Services/ventasService');
const eventosAdminService = require('../Services/eventosAdminService');
const { asyncHandler } = require('../../middleware/middleware');

const eventoId = (req) => Number(req.params.eventoId);
// Con sesión iniciada, las reservas pertenecen a la cuenta (no a un sessionId elegido por el cliente)
const sesionDe = (req, dado) => (req.usuario ? `u:${req.usuario.id}` : dado);
const aceptaGzip = (req) => /\bgzip\b/.test(req.headers['accept-encoding'] || '');

// Envía un cuerpo ya comprimido (o texto plano) sin pasar por el middleware de compresión.
function enviarJson(res, { gzip, cuerpo }, cache = 'no-store') {
  res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, Vary: 'Accept-Encoding' });
  if (gzip) res.set('Content-Encoding', 'gzip');
  res.send(cuerpo);
}

exports.listar = asyncHandler(async (req, res) => {
  res.json(await eventosService.listarEventos({ ubicacionId: req.query.ubicacionId ? Number(req.query.ubicacionId) : null }));
});

exports.mapa3d = asyncHandler(async (req, res) => {
  enviarJson(res, await eventosService.mapa3d(eventoId(req), sesionDe(req, req.query.sessionId), aceptaGzip(req)));
});

exports.disponibilidad = asyncHandler(async (req, res) => {
  enviarJson(res, await eventosService.disponibilidad(eventoId(req), sesionDe(req, req.query.sessionId), aceptaGzip(req)));
});

exports.catalogoRecinto = asyncHandler(async (req, res) => {
  const cat = await eventosService.catalogoDeRecinto(Number(req.params.ubicacionId));
  if (req.headers['if-none-match'] === cat.etag) return res.status(304).end();
  res.set('ETag', cat.etag);
  const gzip = aceptaGzip(req);
  enviarJson(res, { gzip, cuerpo: gzip ? cat.gz : cat.json }, 'public, no-cache');
});

exports.reservarTemporal = asyncHandler(async (req, res) => {
  const { asientoIds, sessionId } = req.body;
  res.status(201).json(await reservasService.reservar(eventoId(req), asientoIds, sesionDe(req, sessionId)));
});

exports.liberarReserva = asyncHandler(async (req, res) => {
  const { sessionId, asientoIds } = req.body;
  res.json({ liberados: await reservasService.liberarSesion(eventoId(req), sesionDe(req, sessionId), asientoIds) });
});

exports.comprar = asyncHandler(async (req, res) => {
  await require('../Services/usuariosService').exigirCorreoVerificado(req.usuario.id);
  const [nombre, ...resto] = String(req.usuario.nombre).trim().split(/\s+/);
  const cliente = { ...req.body.cliente, nombre: req.body.cliente?.nombre || nombre, apellido: req.body.cliente?.apellido || resto.join(' ') || '-', email: req.usuario.email }; // el correo es el de la cuenta
  res.status(201).json(await ventasService.comprar(eventoId(req), { ...req.body, sessionId: sesionDe(req, req.body.sessionId), cliente, usuarioId: req.usuario.id }));
});

exports.listarAdmin = asyncHandler(async (_req, res) => { res.json(await eventosAdminService.listarEventosAdmin()); });

exports.listarRecintos = asyncHandler(async (_req, res) => { res.json(await eventosAdminService.listarRecintos()); });

exports.crearEvento = asyncHandler(async (req, res) => { res.status(201).json(await eventosAdminService.crearEvento(req.body)); });

exports.eliminarEvento = asyncHandler(async (req, res) => { await eventosAdminService.eliminarEvento(eventoId(req)); res.status(204).end(); });
