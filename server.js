const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const sequelize = require('./backend/config/db.config');
const realtime = require('./backend/src/realtime/socket');
const reservas = require('./backend/src/Services/reservasService');
const { noEncontrado, manejarErrores } = require('./backend/middleware/middleware');

const PORT = Number(process.env.PORT || 3000);
const CORS_ORIGIN = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',');

const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: CORS_ORIGIN }));
app.use(compression());
app.use(express.json({ limit: '100kb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.get('/api/salud', async (_req, res) => {
  await sequelize.query('SELECT 1', { logging: false });
  res.json({ ok: true });
});
app.use('/api/eventos', require('./backend/src/routes/Eventos'));
app.use('/api/recintos', require('./backend/src/routes/ubicaciones'));
app.use('/api/concierge', require('./backend/src/routes/concierge'));
app.use(express.static(path.join(__dirname, 'public'))); // /models/*.glb, /data/*.json
app.use(noEncontrado);
app.use(manejarErrores);

const server = http.createServer(app);
realtime.iniciar(server, CORS_ORIGIN);

async function iniciar() {
  await sequelize.authenticate();
  reservas.iniciarBarrido();
  await new Promise((r) => server.listen(PORT, r));
  console.log(`API Tiquetera escuchando en http://localhost:${PORT}`);
}

async function apagar() {
  reservas.detenerBarrido();
  await realtime.cerrar();
  server.close();
  await sequelize.close();
}

if (require.main === module) {
  iniciar().catch((e) => { console.error('No se pudo iniciar:', e.message); process.exit(1); });
  process.on('SIGINT', () => apagar().finally(() => process.exit(0)));
}

module.exports = { app, server, iniciar, apagar };
