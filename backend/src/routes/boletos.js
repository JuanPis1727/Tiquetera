const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/boletosService');

// Mis boletas (de la cuenta con sesión iniciada) y el QR vigente de cada una: cambia cada 30 s
router.get('/mios', requiereLogin, asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json(await s.misBoletos(req.usuario.id)); }));
router.get('/:id/qr', requiereLogin, id(), validar, asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json(await s.qrDeBoleto(req.params.id, req.usuario)); }));

module.exports = router;
