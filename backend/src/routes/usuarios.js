const { Router } = require('express');
const { body, param, query } = require('express-validator');
const c = require('../Controllers/usuariosController');
const { validar, soloAdmin } = require('../../middleware/middleware');
const { ROLES } = require('../Services/usuariosService');

const router = Router();
router.use(soloAdmin);
router.get('/', query('rol').optional().isIn(ROLES), query('q').optional().isString().isLength({ max: 80 }), validar, c.listar);
router.post('/', body('nombre').isString().trim().isLength({ min: 2, max: 100 }), body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }),
  body('clave').isString().isLength({ min: 8, max: 100 }), body('rol').isIn(ROLES), validar, c.crear);
router.patch('/:id', param('id').isInt({ min: 1 }).toInt(), body('rol').optional().isIn(ROLES), body('activo').optional().isBoolean().toBoolean(),
  body('nombre').optional().isString().trim().isLength({ min: 2, max: 100 }), body('email').optional().isEmail().normalizeEmail({ gmail_remove_dots: false }).isLength({ max: 160 }),
  body('clave').optional().isString().isLength({ min: 8, max: 100 }), validar, c.actualizar);
router.delete('/:id', param('id').isInt({ min: 1 }).toInt(), validar, c.eliminar);

module.exports = router;
