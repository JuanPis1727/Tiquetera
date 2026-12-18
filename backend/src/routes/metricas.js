const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/dashboardService');
router.get('/resumen', soloAdmin, query('dias').optional().isInt({ min: 1, max: 365 }).toInt(), validar, asyncHandler(async (req, res) => { res.json(await s.resumen(req.query)); }));
module.exports = router;
