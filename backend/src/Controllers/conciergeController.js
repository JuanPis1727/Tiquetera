const { crearConcierge } = require('../Services/conciergeService');
const { asyncHandler, ErrorHttp } = require('../../middleware/middleware');

const chat = crearConcierge();

// Límite sencillo por sesión (en memoria): protege el gasto de la API de Claude.
const VENTANA_MS = 60_000, MAX_POR_VENTANA = Number(process.env.CONCIERGE_MAX_POR_MINUTO || 12);
const usos = new Map();
function limitar(sessionId) {
  const ahora = Date.now();
  const l = (usos.get(sessionId) || []).filter((t) => ahora - t < VENTANA_MS);
  if (l.length >= MAX_POR_VENTANA) throw new ErrorHttp(429, 'Demasiadas consultas seguidas, espera un momento');
  l.push(ahora); usos.set(sessionId, l);
  if (usos.size > 5000) usos.clear();
}

exports.chat = asyncHandler(async (req, res) => {
  const { eventoId, sessionId, mensajes, camara } = req.body;
  limitar(sessionId);
  res.json(await chat({ eventoId, mensajes, camara }));
});

exports.limiteReiniciar = () => usos.clear();
