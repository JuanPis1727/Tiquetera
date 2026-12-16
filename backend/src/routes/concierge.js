const { Router } = require('express');
const { body } = require('express-validator');
const c = require('../Controllers/conciergeController');
const { validar } = require('../../middleware/middleware');

const router = Router();
router.post('/chat',
  body('eventoId').isInt({ min: 1 }).toInt(),
  body('sessionId').isString().trim().isLength({ min: 8, max: 100 }),
  body('mensajes').isArray({ min: 1, max: 40 }),
  body('camara').optional().isObject(),
  validar, c.chat);
module.exports = router;
