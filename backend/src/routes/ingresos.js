const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/ingresosService');
router.post('/recalcular', soloAdmin, body('anio').isInt({ min: 2000, max: 2100 }).toInt(), validar, asyncHandler(async (req, res) => { res.json(await s.recalcular(req.body.anio)); }));
router.get('/:anio', soloAdmin, id('anio'), validar, asyncHandler(async (req, res) => { res.json(await s.recalcular(req.params.anio)); }));
module.exports = router;
