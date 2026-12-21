const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/logAccesoService');
const boletos = require('../Services/boletosService');
const puerta = requiereRol('portero', 'admin', 'operador');

// Puerta: valida el QR que muestra el cliente (portero, operador o administrador)
router.post('/validar', puerta, body('payload').isString().isLength({ min: 5, max: 200 }), validar,
  asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json(await boletos.validarQR(req.body.payload, req.usuario)); }));
const verRegistro = (req, res, next) => (req.usuario && ['portero', 'operador', 'admin'].includes(req.usuario.rol) ? requiereLogin(req, res, next) : soloAdmin(req, res, next));
router.get('/', verRegistro, query('eventoId').optional().isInt({ min: 1 }).toInt(), query('resultado').optional().isIn(['permitido', 'duplicado', 'denegado']),
  query('limite').optional().isInt({ min: 1, max: 1000 }).toInt(), validar, asyncHandler(async (req, res) => { res.json(await s.listar(req.query)); }));

module.exports = router;
