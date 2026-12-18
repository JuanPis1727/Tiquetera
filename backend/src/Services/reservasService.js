const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');
const realtime = require('../realtime/socket');

const SEGUNDOS_RESERVA = Number(process.env.RESERVA_SEGUNDOS || 300); // 5 minutos
const MAX_ASIENTOS_POR_SESION = Number(process.env.MAX_ASIENTOS_POR_SESION || 12);
const Q = sequelize.QueryTypes;

// Bloquea (UPDLOCK) las filas pedidas, en orden de id para evitar interbloqueos entre transacciones.
const bloquear = (ids, eventoId, t) => sequelize.query(
  `SELECT a.id, a.estado, a.BloqueoExpiraEn, a.ReservadoPorSessionId, a.Precio AS precio
     FROM dbo.InventarioAsientos a WITH (UPDLOCK, ROWLOCK)
     JOIN dbo.Secciones s ON s.id = a.seccionId
    WHERE a.id IN (:ids) AND s.eventoId = :eventoId
    ORDER BY a.id`,
  { replacements: { ids, eventoId }, type: Q.SELECT, transaction: t, logging: false },
);

const libre = (a, sessionId, ahora) =>
  a.estado === 'disponible' ||
  (a.estado === 'reservado' && (a.ReservadoPorSessionId === sessionId || new Date(a.BloqueoExpiraEn) <= ahora));

async function reservar(eventoId, asientoIds, sessionId) {
  const ids = [...new Set(asientoIds)].sort((a, b) => a - b);
  const resultado = await sequelize.transaction(async (t) => {
    const [{ ahora }] = await sequelize.query('SELECT SYSUTCDATETIME() AS ahora', { type: Q.SELECT, transaction: t, logging: false });
    const [ev] = await sequelize.query('SELECT estado FROM dbo.Eventos WHERE id = :id', { replacements: { id: eventoId }, type: Q.SELECT, transaction: t, logging: false });
    if (!ev) throw new ErrorHttp(404, 'Evento no encontrado');
    if (ev.estado !== 'publicado') throw new ErrorHttp(409, `El evento no está a la venta (estado: ${ev.estado})`);

    const filas = await bloquear(ids, eventoId, t);
    if (filas.length !== ids.length) {
      const hallados = new Set(filas.map((f) => f.id));
      throw new ErrorHttp(404, 'Hay asientos que no pertenecen a este evento', { inexistentes: ids.filter((i) => !hallados.has(i)) });
    }
    const ocupados = filas.filter((a) => !libre(a, sessionId, new Date(ahora)));
    if (ocupados.length) {
      throw new ErrorHttp(409, 'Algunos asientos ya no están disponibles', { noDisponibles: ocupados.map((a) => a.id) });
    }
    // Tope por sesión: lo ya reservado por esta sesión (fuera de la petición) + lo nuevo.
    // Los puestos de palco no cuentan: el palco se puede comprar completo, tenga los puestos que tenga.
    const [{ n }] = await sequelize.query(
      `SELECT COUNT(*) AS n FROM dbo.InventarioAsientos a JOIN dbo.Secciones s ON s.id = a.seccionId
          LEFT JOIN dbo.EventoArea ar ON ar.id = s.AreaId
        WHERE s.eventoId = :eventoId AND a.estado = 'reservado' AND a.ReservadoPorSessionId = :sid AND COALESCE(ar.tipo, '') <> 'PALCO'
          AND a.BloqueoExpiraEn > SYSUTCDATETIME() AND a.id NOT IN (:ids)`,
      { replacements: { eventoId, sid: sessionId, ids }, type: Q.SELECT, transaction: t, logging: false },
    );
    const [{ nuevos }] = await sequelize.query(
      `SELECT COUNT(*) AS nuevos FROM dbo.InventarioAsientos a JOIN dbo.Secciones s ON s.id = a.seccionId
          LEFT JOIN dbo.EventoArea ar ON ar.id = s.AreaId WHERE a.id IN (:ids) AND COALESCE(ar.tipo, '') <> 'PALCO'`,
      { replacements: { ids }, type: Q.SELECT, transaction: t, logging: false },
    );
    if (n + nuevos > MAX_ASIENTOS_POR_SESION) {
      throw new ErrorHttp(422, `Máximo ${MAX_ASIENTOS_POR_SESION} asientos por compra (sin contar palcos completos)`);
    }
    await sequelize.query(
      `UPDATE dbo.InventarioAsientos
          SET estado = 'reservado', ReservadoPorSessionId = :sid, BloqueoExpiraEn = DATEADD(SECOND, :seg, SYSUTCDATETIME())
        WHERE id IN (:ids)`,
      { replacements: { sid: sessionId, seg: SEGUNDOS_RESERVA, ids }, transaction: t, logging: false },
    );
    const [{ expiraEn }] = await sequelize.query('SELECT DATEADD(SECOND, :seg, SYSUTCDATETIME()) AS expiraEn', { replacements: { seg: SEGUNDOS_RESERVA }, type: Q.SELECT, transaction: t, logging: false });
    return { expiraEn, total: filas.reduce((s, a) => s + Number(a.precio), 0) };
  });

  realtime.asientoActualizado(eventoId, ids.map((id) => ({ id, estado: 'reservado', expiraEn: resultado.expiraEn })));
  return { asientoIds: ids, expiraEn: resultado.expiraEn, segundos: SEGUNDOS_RESERVA, total: resultado.total };
}

// Libera lo que esta sesión tenga reservado (todo, o solo los ids indicados).
async function liberarSesion(eventoId, sessionId, asientoIds) {
  const filtro = asientoIds && asientoIds.length ? 'AND a.id IN (:ids)' : '';
  const liberados = await sequelize.query(
    `UPDATE a SET estado = 'disponible', BloqueoExpiraEn = NULL, ReservadoPorSessionId = NULL
     OUTPUT inserted.id
       FROM dbo.InventarioAsientos a JOIN dbo.Secciones s ON s.id = a.seccionId
      WHERE s.eventoId = :eventoId AND a.estado = 'reservado' AND a.ReservadoPorSessionId = :sid ${filtro}`,
    { replacements: { eventoId, sid: sessionId, ids: asientoIds || [0] }, type: Q.SELECT, logging: false },
  );
  const ids = liberados.map((r) => r.id);
  realtime.asientoActualizado(eventoId, ids.map((id) => ({ id, estado: 'disponible' })));
  return ids;
}

// Barrido: libera reservas vencidas y avisa por Socket.io a cada sala de evento.
async function liberarVencidas() {
  const filas = await sequelize.query(
    `UPDATE a SET estado = 'disponible', BloqueoExpiraEn = NULL, ReservadoPorSessionId = NULL
     OUTPUT inserted.id, s.eventoId
       FROM dbo.InventarioAsientos a JOIN dbo.Secciones s ON s.id = a.seccionId
      WHERE a.estado = 'reservado' AND a.BloqueoExpiraEn <= SYSUTCDATETIME()`,
    { type: Q.SELECT, logging: false },
  );
  const porEvento = new Map();
  for (const f of filas) {
    if (!porEvento.has(f.eventoId)) porEvento.set(f.eventoId, []);
    porEvento.get(f.eventoId).push({ id: f.id, estado: 'disponible' });
  }
  for (const [eventoId, cambios] of porEvento) realtime.asientoActualizado(eventoId, cambios);
  return filas.length;
}

let timer = null;
function iniciarBarrido(cadaMs = Number(process.env.BARRIDO_MS || 5000)) {
  timer = setInterval(() => liberarVencidas().catch((e) => console.error('[barrido]', e.message)), cadaMs);
  timer.unref();
}
const detenerBarrido = () => clearInterval(timer);

module.exports = { reservar, liberarSesion, liberarVencidas, iniciarBarrido, detenerBarrido, bloquear, libre, SEGUNDOS_RESERVA };
