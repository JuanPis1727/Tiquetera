const s = require('../Services/usuariosService');
const { asyncHandler } = require('../../middleware/middleware');

exports.registro = asyncHandler(async (req, res) => { res.status(201).json(await s.registrar(req.body)); });
exports.login = asyncHandler(async (req, res) => { res.json(await s.iniciarSesion({ ...req.body, ip: req.ip })); });
exports.google = asyncHandler(async (req, res) => { res.json(await s.conGoogle(req.body.credential)); });
exports.config = (_req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null });
exports.yo = asyncHandler(async (req, res) => { res.json(await s.yo(req.usuario.id)); });
exports.listar = asyncHandler(async (req, res) => { res.json(await s.listar(req.query)); });
exports.crear = asyncHandler(async (req, res) => { res.status(201).json(await s.crearPersonal(req.body)); });
exports.eliminar = asyncHandler(async (req, res) => { await s.eliminar(Number(req.params.id), req.usuario?.id); res.status(204).end(); });
exports.actualizar = asyncHandler(async (req, res) => { res.json(await s.actualizar(Number(req.params.id), req.body, req.usuario?.id)); });
