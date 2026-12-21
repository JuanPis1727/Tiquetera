const { Router } = require('express');
const { body, param, query } = require('express-validator');
const { asyncHandler, validar, soloAdmin, requiereLogin, requiereRol } = require('../../middleware/middleware');
const router = Router();
const id = (n = 'id') => param(n).isInt({ min: 1 }).toInt();
const s = require('../Services/clientesService');
router.get('/', soloAdmin, query('q').optional().isString().isLength({ max: 80 }), query('limite').optional().isInt({ min: 1, max: 500 }).toInt(), validar, asyncHandler(async (req, res) => { res.json(await s.listar(req.query)); }));
const crud = require('../Services/crudAdminService');
const datos = [
  body('nombre').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('apellido').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('email').optional().isEmail().normalizeEmail({ gmail_remove_dots: false }).isLength({ max: 160 }),
  body('telefono').optional({ nullable: true }).isString().trim().isLength({ max: 30 }),
  body('documento').optional({ nullable: true }).isString().trim().isLength({ max: 30 }),
];
router.post('/', soloAdmin, body('nombre').exists(), body('apellido').exists(), body('email').exists(), ...datos, validar,
  asyncHandler(async (req, res) => { res.status(201).json(await crud.crearCliente(req.body)); }));
router.patch('/:id', soloAdmin, id(), ...datos, validar, asyncHandler(async (req, res) => { res.json(await crud.actualizarCliente(req.params.id, req.body)); }));
router.delete('/:id', soloAdmin, id(), validar, asyncHandler(async (req, res) => { await crud.eliminarCliente(req.params.id); res.status(204).end(); }));
module.exports = router;
