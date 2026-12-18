const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/clientesService');
router.get('/', soloAdmin, query('q').optional().isString().isLength({ max: 80 }), query('limite').optional().isInt({ min: 1, max: 500 }).toInt(), validar, asyncHandler(async (req, res) => { res.json(await s.listar(req.query)); }));
module.exports = router;
