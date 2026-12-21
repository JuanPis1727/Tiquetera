const { Router } = require('express');
const { param, query } = require('express-validator');
const { asyncHandler, validar, requiereLogin } = require('../../middleware/middleware');
const pagos = require('../Services/pagosService');

const router = Router();

// Qué pasarela está activa (la pantalla de pago se adapta)
router.get('/config', (_req, res) => res.json({ proveedor: pagos.proveedorActual() }));

// Aviso de Wompi (webhook). Es público, pero solo se acepta con la firma correcta del evento.
router.post('/wompi/webhook', asyncHandler(async (req, res) => {
  const r = await pagos.procesarWebhookWompi(req.body);
  res.json({ ok: true, resultado: r.ignorado ?? (r.pendiente ? 'pendiente' : 'procesado') });
}));

// Wompi devuelve al cliente aquí (sin # en la URL): se redirige a la pantalla de la app
router.get('/retorno', query('ref').isString().isLength({ min: 3, max: 60 }).matches(/^[\w-]+$/), validar,
  (req, res) => res.redirect(`${pagos.APP_URL()}/#/pago?ref=${encodeURIComponent(req.query.ref)}`));

// Estado de un pago (concilia con Wompi si sigue pendiente)
router.get('/:referencia', requiereLogin, param('referencia').isString().matches(/^[\w-]{3,60}$/), validar,
  asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json(await pagos.estadoPago(req.params.referencia, req.usuario)); }));

module.exports = router;
