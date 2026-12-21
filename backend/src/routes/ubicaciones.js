const { Router } = require('express');
const { param, body } = require('express-validator');
const { asyncHandler, soloAdmin } = require('../../middleware/middleware');
const crud = require('../Services/crudAdminService');
const c = require('../Controllers/eventoscontroller');
const { validar } = require('../../middleware/middleware');

const router = Router();
// Lista de recintos (estadios) registrados, con o sin modelo 3D
router.get('/', c.listarRecintos);
// Catálogo físico del recinto (asientos + sectores + escenarios): se descarga una sola vez, con ETag.
router.get('/:ubicacionId/catalogo', param('ubicacionId').isInt({ min: 1 }).toInt(), validar, c.catalogoRecinto);

// Administración de recintos (sin modelo 3D: el modelo se agrega con el importador)
const datos = [
  body('nombre').optional().isString().trim().isLength({ min: 3, max: 150 }),
  body('ciudad').optional().isString().trim().isLength({ min: 2, max: 100 }),
  body('departamento').optional({ nullable: true }).isString().trim().isLength({ max: 80 }),
  body('pais').optional({ nullable: true }).isString().trim().isLength({ max: 80 }),
  body('direccion').optional({ nullable: true }).isString().trim().isLength({ max: 200 }),
  body('capacidad').optional({ nullable: true }).isInt({ min: 1, max: 500000 }).toInt(),
];
router.post('/', soloAdmin, body('nombre').exists(), body('ciudad').exists(), ...datos, validar,
  asyncHandler(async (req, res) => { res.status(201).json(await crud.crearRecinto(req.body)); }));
router.patch('/:ubicacionId', soloAdmin, param('ubicacionId').isInt({ min: 1 }).toInt(), ...datos, validar,
  asyncHandler(async (req, res) => { res.json(await crud.actualizarRecinto(req.params.ubicacionId, req.body)); }));
router.delete('/:ubicacionId', soloAdmin, param('ubicacionId').isInt({ min: 1 }).toInt(), validar,
  asyncHandler(async (req, res) => { await crud.eliminarRecinto(req.params.ubicacionId); res.status(204).end(); }));

module.exports = router;
