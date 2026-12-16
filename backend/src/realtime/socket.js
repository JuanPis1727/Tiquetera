const { Server } = require('socket.io');

let io = null;
const sala = (eventoId) => `evento:${eventoId}`;

function iniciar(httpServer, corsOrigin) {
  io = new Server(httpServer, { cors: { origin: corsOrigin, methods: ['GET', 'POST'] } });
  io.on('connection', (socket) => {
    socket.on('evento:unirse', (eventoId) => {
      const id = Number(eventoId);
      if (Number.isInteger(id) && id > 0) socket.join(sala(id));
    });
    socket.on('evento:salir', (eventoId) => socket.leave(sala(Number(eventoId))));
  });
  return io;
}

// Notifica a todos los clientes de la sala del evento el nuevo estado de uno o varios asientos.
// cambios: [{ id, estado, expiraEn? }]
function asientoActualizado(eventoId, cambios) {
  if (io && cambios.length) io.to(sala(eventoId)).emit('asiento:actualizado', { eventoId, cambios });
}

const cerrar = () => new Promise((r) => (io ? io.close(r) : r()));

module.exports = { iniciar, asientoActualizado, cerrar };
