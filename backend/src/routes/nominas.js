const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/nominasService');
router.use(soloAdmin);
router.get('/:eventoId', id('eventoId'), validar, asyncHandler(async (req, res) => { res.json(await s.listar(req.params.eventoId)); }));
router.put('/:eventoId', id('eventoId'), body('personalId').isInt({ min: 1 }).toInt(), body('horas').isFloat({ min: 0.5, max: 400 }).toFloat(), validar,
  asyncHandler(async (req, res) => { res.json(await s.registrar(req.params.eventoId, req.body)); }));
router.delete('/:eventoId/:personalId', id('eventoId'), id('personalId'), validar, asyncHandler(async (req, res) => { await s.quitar(req.params.eventoId, req.params.personalId); res.status(204).end(); }));
module.exports = router;
