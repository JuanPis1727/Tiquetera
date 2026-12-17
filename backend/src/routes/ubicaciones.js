const { Router } = require('express');
const { param } = require('express-validator');
const c = require('../Controllers/eventoscontroller');
const { validar } = require('../../middleware/middleware');

const router = Router();
// Lista de recintos (estadios) registrados, con o sin modelo 3D
router.get('/', c.listarRecintos);
// Catálogo físico del recinto (asientos + sectores + escenarios): se descarga una sola vez, con ETag.
router.get('/:ubicacionId/catalogo', param('ubicacionId').isInt({ min: 1 }).toInt(), validar, c.catalogoRecinto);
module.exports = router;
