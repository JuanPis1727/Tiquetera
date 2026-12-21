const sequelize = require('../../config/db.config');

const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT, logging: false });

let cache = { en: 0, datos: null };
let version = 0; // sube al invalidar: una consulta lenta que empezó antes no puede dejar datos viejos en la caché

/**
 * Portada pública: los eventos programados (los próximos y los de hoy) con recinto, precio desde y puestos libres.
 * Se guarda 15 s en memoria: la portada la ve todo el mundo y el conteo recorre el inventario.
 */
async function eventosProgramados({ q, tipo, ciudad } = {}) {
  if (!cache.datos || Date.now() - cache.en > 15e3) {
    const v = version;
    const datos = await sel(
        `SELECT e.id, e.nombre, e.descripcion, e.fechaInicio, e.ImagenUrl AS imagenUrl, e.TipoEscenario AS tipoEscenario, u.id AS ubicacionId, u.nombre AS recinto, u.ciudad,
                SUM(CASE WHEN i.estado = 'disponible' THEN 1 ELSE 0 END) AS libres,
                SUM(CASE WHEN i.estado <> 'oculto_escenario' THEN 1 ELSE 0 END) AS aforo,
                MIN(CASE WHEN i.estado = 'disponible' THEN i.Precio END) AS desde
           FROM dbo.Eventos e
           JOIN dbo.UbicacionesEvento u ON u.id = e.ubicacionId
           LEFT JOIN dbo.InventarioAsientos i ON i.eventoId = e.id
          WHERE e.estado = 'publicado' AND e.fechaInicio >= DATEADD(hour, -12, SYSUTCDATETIME())
          GROUP BY e.id, e.nombre, e.descripcion, e.fechaInicio, e.ImagenUrl, e.TipoEscenario, u.id, u.nombre, u.ciudad
          ORDER BY e.fechaInicio, e.id`);
    if (v === version) cache = { en: Date.now(), datos };
    else return filtrar(datos, { q, tipo, ciudad }); // se invalidó mientras consultaba: se responde con lo leído sin guardarlo
  }
  return filtrar(cache.datos, { q, tipo, ciudad });
}

function filtrar(origen, { q, tipo, ciudad }) {
  const norm = (t) => String(t || '').toLowerCase();
  return origen
    .map((e) => ({
      id: e.id, nombre: e.nombre, descripcion: e.descripcion, fechaInicio: e.fechaInicio, imagenUrl: e.imagenUrl,
      tipo: e.tipoEscenario === 'FUTBOL_360' ? 'FUTBOL' : 'CONCIERTO',
      recinto: { id: e.ubicacionId, nombre: e.recinto, ciudad: e.ciudad },
      aforo: Number(e.aforo), libres: Number(e.libres), desde: e.desde == null ? null : Number(e.desde), agotado: Number(e.aforo) > 0 && Number(e.libres) === 0,
    }))
    .filter((e) => (!tipo || e.tipo === tipo) && (!ciudad || norm(e.recinto.ciudad) === norm(ciudad)) && (!q || norm(`${e.nombre} ${e.recinto.nombre} ${e.recinto.ciudad}`).includes(norm(q))));
}

const invalidar = () => { version++; cache = { en: 0, datos: null }; };

module.exports = { eventosProgramados, invalidar };
