const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/inventarioService');
router.get('/:eventoId', soloAdmin, id('eventoId'), validar, asyncHandler(async (req, res) => { res.json((await s.resumen(req.params.eventoId)).secciones); }));
module.exports = router;
