const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/ventasService');
router.use(soloAdmin);
router.get('/', query('eventoId').optional().isInt({ min: 1 }).toInt(), query('estado').optional().isIn(['pendiente', 'pagada', 'cancelada', 'reembolsada']),
  query('desde').optional().isISO8601(), query('hasta').optional().isISO8601(), query('limite').optional().isInt({ min: 1, max: 500 }).toInt(), validar,
  asyncHandler(async (req, res) => { res.json(await s.listar(req.query)); }));
router.get('/:id', id(), validar, asyncHandler(async (req, res) => { res.json(await s.detalle(req.params.id)); }));
router.post('/:id/reembolso', id(), body('boletoIds').optional().isArray({ min: 1, max: 200 }), body('boletoIds.*').isInt({ min: 1 }).toInt(),
  body('motivo').optional({ nullable: true }).isString().isLength({ max: 200 }), body('manual').optional().isBoolean().toBoolean(), validar,
  asyncHandler(async (req, res) => { res.json(await s.reembolsar(req.params.id, req.body, req.usuario?.id ?? null)); }));
module.exports = router;
