const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/personalService');
router.use(soloAdmin);
router.get('/', query('soloActivos').optional().isBoolean().toBoolean(), validar, asyncHandler(async (req, res) => { res.json(await s.listar(req.query)); }));
router.post('/', body('nombre').isString().trim().isLength({ min: 2, max: 120 }), body('documento').isString().trim().isLength({ min: 3, max: 30 }),
  body('cargo').isString().trim().isLength({ min: 2, max: 80 }), body('tarifaHora').isFloat({ min: 0, max: 1e7 }).toFloat(), validar,
  asyncHandler(async (req, res) => { res.status(201).json(await s.crear(req.body)); }));
router.patch('/:id', id(), body('nombre').optional().isString().trim().isLength({ min: 2, max: 120 }), body('cargo').optional().isString().trim().isLength({ min: 2, max: 80 }),
  body('tarifaHora').optional().isFloat({ min: 0, max: 1e7 }).toFloat(), body('activo').optional().isBoolean().toBoolean(), validar,
  asyncHandler(async (req, res) => { res.json(await s.actualizar(req.params.id, req.body)); }));
module.exports = router;
