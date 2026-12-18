const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/portadaService');
// Pública: cualquiera puede ver y navegar los eventos programados; para comprar hace falta iniciar sesión.
router.get('/', query('q').optional().isString().isLength({ max: 80 }), query('tipo').optional().isIn(['FUTBOL', 'CONCIERTO']), query('ciudad').optional().isString().isLength({ max: 80 }), validar,
  asyncHandler(async (req, res) => { res.set('Cache-Control', 'public, max-age=10').json(await s.eventosProgramados(req.query)); }));
module.exports = router;
