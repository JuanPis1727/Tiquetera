const express = require('express');
const { Router } = express;
const imagenes = require('../Services/imagenesService');
const crud = require('../Services/crudAdminService');
const { asyncHandler } = require('../../middleware/middleware');
const { body, param, query } = require('express-validator');
const c = require('../Controllers/eventoscontroller');
const { validar, soloAdmin, requiereLogin } = require('../../middleware/middleware');

const router = Router();
const idEvento = param('eventoId').isInt({ min: 1 }).toInt().withMessage('eventoId inválido');
const session = body('sessionId').isString().trim().isLength({ min: 8, max: 100 }).withMessage('sessionId requerido (8–100 caracteres)');

router.get('/', query('ubicacionId').optional().isInt({ min: 1 }), validar, c.listar);

// Panel de administración: todos los eventos con su ocupación (también sirve para validar la clave)
router.get('/admin/resumen', soloAdmin, c.listarAdmin);

// Organizador: crear un evento (recinto, fecha, precios por localidad y, si es concierto, tarima y sectores ocultos)
router.post('/', soloAdmin,
  body('ubicacionId').isInt({ min: 1 }).toInt(),
  body('nombre').isString().trim().isLength({ min: 3, max: 200 }),
  body('descripcion').optional({ nullable: true }).isString().isLength({ max: 1000 }),
  body('fechaInicio').isISO8601(),
  body('tipo').isIn(['FUTBOL', 'CONCIERTO']),
  body('tarima').optional({ nullable: true }).isObject(),
  body('sectoresOcultos').optional().isArray({ max: 200 }), body('sectoresOcultos.*').isInt({ min: 1 }).toInt(),
  body('precios').isArray({ min: 1, max: 50 }),
  body('precios.*.tribuna').isString().trim().isLength({ min: 1, max: 80 }),
  body('precios.*.precio').isFloat({ min: 1 }).toFloat(),
  body('areas').optional().isArray({ max: 30 }),
  validar, c.crearEvento);

router.delete('/:eventoId', soloAdmin, idEvento, validar, c.eliminarEvento);

// Organizador: editar nombre, descripción, fecha y estado de un evento
router.patch('/:eventoId', soloAdmin, idEvento,
  body('nombre').optional().isString().trim().isLength({ min: 3, max: 200 }),
  body('descripcion').optional({ nullable: true }).isString().isLength({ max: 1000 }),
  body('fechaInicio').optional().isISO8601(),
  body('estado').optional().isIn(crud.ESTADOS_EVENTO), validar,
  asyncHandler(async (req, res) => { res.json(await crud.actualizarEvento(req.params.eventoId, req.body)); }));

// Foto de portada: el cuerpo es el archivo mismo (image/jpeg, image/png o image/webp), hasta 4 MB
router.put('/:eventoId/imagen', soloAdmin, idEvento, validar, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '4mb' }),
  asyncHandler(async (req, res) => { res.json(await imagenes.guardar(req.params.eventoId, req.body)); }));
router.delete('/:eventoId/imagen', soloAdmin, idEvento, validar, asyncHandler(async (req, res) => { await imagenes.quitar(req.params.eventoId); res.status(204).end(); }));

router.get('/:eventoId/disponibilidad', idEvento, query('sessionId').optional().isString().isLength({ max: 100 }), validar, c.disponibilidad);

router.get('/:eventoId/mapa-3d', idEvento, query('sessionId').optional().isString().isLength({ max: 100 }), validar, c.mapa3d);

router.post('/:eventoId/reservar-temporal', requiereLogin, idEvento, session,
  body('asientoIds').isArray({ min: 1, max: 50 }).withMessage('asientoIds debe ser un arreglo de 1 a 50 ids'),
  body('asientoIds.*').isInt({ min: 1 }).toInt(),
  validar, c.reservarTemporal);

router.delete('/:eventoId/reservar-temporal', requiereLogin, idEvento, session,
  body('asientoIds').optional().isArray({ max: 50 }), body('asientoIds.*').isInt({ min: 1 }).toInt(),
  validar, c.liberarReserva);

router.post('/:eventoId/comprar', requiereLogin, idEvento, session,
  body('cliente.nombre').optional().isString().trim().notEmpty(),
  body('cliente.apellido').optional().isString().trim(),
  body('pago').optional().isObject(),
  body('pago.token').optional().isString().trim().isLength({ min: 8, max: 255 }), // solo el modo demostración lo envía
  body('pago.marca').optional().isString().isLength({ max: 20 }),
  body('pago.ultimos4').optional().matches(/^\d{4}$/),
  validar, c.comprar);

module.exports = router;
