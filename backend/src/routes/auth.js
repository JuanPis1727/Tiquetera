const { Router } = require('express');
const { body } = require('express-validator');
const c = require('../Controllers/usuariosController');
const { validar, requiereLogin } = require('../../middleware/middleware');

const router = Router();
const email = body('email').isEmail().normalizeEmail({ gmail_remove_dots: false }).isLength({ max: 160 });

router.get('/config', c.config);
router.post('/registro', body('nombre').isString().trim().isLength({ min: 2, max: 100 }), email,
  body('clave').isString().isLength({ min: 8, max: 100 }).withMessage('La clave debe tener entre 8 y 100 caracteres'), validar, c.registro);
router.post('/login', email, body('clave').isString().isLength({ min: 1, max: 100 }), validar, c.login);
router.post('/google', body('credential').isString().isLength({ min: 20, max: 4000 }), validar, c.google);
router.get('/yo', requiereLogin, c.yo);
const token = body('token').isString().isLength({ min: 20, max: 100 });
router.post('/olvide', email, validar, c.olvide);
router.post('/restablecer', token, body('clave').isString().isLength({ min: 8, max: 100 }).withMessage('La clave debe tener entre 8 y 100 caracteres'), validar, c.restablecer);
router.post('/verificar', token, validar, c.verificar);
router.post('/reenviar-verificacion', requiereLogin, c.reenviar);

module.exports = router;
