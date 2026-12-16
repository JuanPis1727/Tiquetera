const { Router } = require('express');
const { body, param, query } = require('express-validator');
const c = require('../Controllers/eventoscontroller');
const { validar } = require('../../middleware/middleware');

const router = Router();
const idEvento = param('eventoId').isInt({ min: 1 }).toInt().withMessage('eventoId inválido');
const session = body('sessionId').isString().trim().isLength({ min: 8, max: 100 }).withMessage('sessionId requerido (8–100 caracteres)');

router.get('/', query('ubicacionId').optional().isInt({ min: 1 }), validar, c.listar);

router.get('/:eventoId/disponibilidad', idEvento, query('sessionId').optional().isString().isLength({ max: 100 }), validar, c.disponibilidad);

router.get('/:eventoId/mapa-3d', idEvento, query('sessionId').optional().isString().isLength({ max: 100 }), validar, c.mapa3d);

router.post('/:eventoId/reservar-temporal', idEvento, session,
  body('asientoIds').isArray({ min: 1, max: 50 }).withMessage('asientoIds debe ser un arreglo de 1 a 50 ids'),
  body('asientoIds.*').isInt({ min: 1 }).toInt(),
  validar, c.reservarTemporal);

router.delete('/:eventoId/reservar-temporal', idEvento, session,
  body('asientoIds').optional().isArray({ max: 50 }), body('asientoIds.*').isInt({ min: 1 }).toInt(),
  validar, c.liberarReserva);

router.post('/:eventoId/comprar', idEvento, session,
  body('cliente.nombre').isString().trim().notEmpty(),
  body('cliente.apellido').isString().trim().notEmpty(),
  body('cliente.email').isEmail().normalizeEmail(),
  body('pago.token').isString().trim().isLength({ min: 8, max: 255 }).withMessage('pago.token requerido'),
  body('pago.marca').optional().isString().isLength({ max: 20 }),
  body('pago.ultimos4').optional().matches(/^\d{4}$/),
  validar, c.comprar);

module.exports = router;
