const crypto = require('crypto');
const sequelize = require('../../config/db.config');
const { ErrorHttp } = require('../../middleware/middleware');

const Q = sequelize.QueryTypes;
const sel = (sql, replacements) => sequelize.query(sql, { replacements, type: Q.SELECT, logging: false });

/** El QR cambia cada 30 s: se firma (HMAC con el secreto de la boleta) el número de ventana de tiempo. */
const VENTANA_SEG = 30;
const ventanaActual = (ahora = Date.now()) => Math.floor(ahora / 1000 / VENTANA_SEG);
const macDe = (secreto, boletoId, ventana) => crypto.createHmac('sha256', secreto).update(`${boletoId}.${ventana}`).digest('base64url').slice(0, 16);
const payloadDe = (boleto, ventana) => `TQ1.${boleto.id}.${ventana}.${macDe(boleto.SecretoQR, boleto.id, ventana)}`;

// Texto de la ubicación: «Oriental Alta · Sector 8 · Fila 4 · Puesto 12» o «Palco 1 · Puesto 3»
const SQL_BOLETO = `
  SELECT b.id, b.codigo, b.estado, b.emitidoEn, b.UsadoEn, b.SecretoQR, v.id AS ventaId, v.usuarioId, v.estado AS ventaEstado,
         e.id AS eventoId, e.nombre AS evento, e.fechaInicio, u.nombre AS recinto, u.ciudad,
         s.Tribuna AS tribuna, s.NumeroSector AS sector, ar.nombre AS area, ar.tipo AS areaTipo, i.fila, i.numero, i.Precio AS precio,
         c.nombre + ' ' + c.apellido AS titular
    FROM dbo.BoletosEmitidos b
    JOIN dbo.Ventas v ON v.id = b.ventaId
    JOIN dbo.Clientes c ON c.id = v.clienteId
    JOIN dbo.InventarioAsientos i ON i.id = b.asientoId
    JOIN dbo.Secciones s ON s.id = i.seccionId
    JOIN dbo.Eventos e ON e.id = i.eventoId
    JOIN dbo.UbicacionesEvento u ON u.id = e.ubicacionId
    LEFT JOIN dbo.EventoArea ar ON ar.id = s.AreaId`;

function describir(b) {
  const lugar = b.area
    ? (b.areaTipo === 'ZONA_GENERAL' ? `${b.area} · entrada general` : `${b.area} · Puesto ${b.numero}`)
    : `${String(b.tribuna).replaceAll('_', ' ')} · Sector ${b.sector} · Fila ${b.fila} · Puesto ${b.numero}`;
  return {
    id: b.id, codigo: b.codigo, estado: b.estado, usadoEn: b.UsadoEn, ventaId: b.ventaId, emitidoEn: b.emitidoEn,
    evento: { id: b.eventoId, nombre: b.evento, fechaInicio: b.fechaInicio, recinto: b.recinto, ciudad: b.ciudad },
    lugar, precio: Number(b.precio), titular: b.titular,
  };
}

/** Boletas de una cuenta, las próximas primero. */
async function misBoletos(usuarioId) {
  const filas = await sel(`${SQL_BOLETO} WHERE v.usuarioId = :u AND v.estado = 'pagada' ORDER BY e.fechaInicio DESC, b.id`, { u: usuarioId });
  return filas.map(describir);
}

/** QR vigente de una boleta (solo su dueño o un administrador). */
async function qrDeBoleto(boletoId, usuario) {
  const [b] = await sel(`${SQL_BOLETO} WHERE b.id = :id`, { id: boletoId });
  if (!b || (b.usuarioId !== usuario.id && usuario.rol !== 'admin')) throw new ErrorHttp(404, 'Boleta no encontrada');
  if (b.estado !== 'valido') throw new ErrorHttp(409, b.estado === 'usado' ? 'Esta boleta ya fue usada' : 'Esta boleta fue anulada');
  const w = ventanaActual();
  return { boletoId: b.id, payload: payloadDe(b, w), ventana: w, segundos: VENTANA_SEG, expiraEn: (w + 1) * VENTANA_SEG * 1000, ahora: Date.now() };
}

/**
 * Puerta de acceso: valida el QR leído, marca la boleta como usada (una sola vez) y deja el registro en LogAcceso.
 * Se acepta la ventana actual y la anterior, para tolerar el retraso entre que se muestra y se lee el código.
 */
async function validarQR(payload, operador) {
  const log = (boletoId, resultado, detalle) => sequelize.query(
    'INSERT INTO dbo.LogAcceso (boletoId, usuarioId, resultado, detalle) VALUES (:b, :u, :r, :d)',
    { replacements: { b: boletoId, u: operador.id, r: resultado, d: String(detalle).slice(0, 255) }, logging: false });
  const partes = String(payload || '').split('.');
  if (partes.length !== 4 || partes[0] !== 'TQ1' || !/^\d+$/.test(partes[1]) || !/^\d+$/.test(partes[2])) { await log(null, 'denegado', 'QR con formato desconocido'); return { resultado: 'denegado', motivo: 'Código no reconocido' }; }
  const id = Number(partes[1]), w = Number(partes[2]);
  const [b] = await sel(`${SQL_BOLETO} WHERE b.id = :id`, { id });
  if (!b) { await log(null, 'denegado', `Boleta ${id} inexistente`); return { resultado: 'denegado', motivo: 'Boleta inexistente' }; }

  const esperado = Buffer.from(macDe(b.SecretoQR, b.id, w)), dado = Buffer.from(partes[3]);
  const firmaOk = esperado.length === dado.length && crypto.timingSafeEqual(esperado, dado);
  const actual = ventanaActual();
  if (!firmaOk) { await log(b.id, 'denegado', 'Firma inválida'); return { resultado: 'denegado', motivo: 'Código falso', boleto: describir(b) }; }
  if (w > actual + 1 || w < actual - 1) { await log(b.id, 'denegado', 'QR vencido (captura de pantalla)'); return { resultado: 'denegado', motivo: 'QR vencido: pide al cliente que lo actualice', boleto: describir(b) }; }
  if (b.estado === 'anulado' || b.ventaEstado !== 'pagada') { await log(b.id, 'denegado', 'Boleta anulada'); return { resultado: 'denegado', motivo: 'Boleta anulada o reembolsada', boleto: describir(b) }; }

  // Cambio atómico: si dos puertas leen a la vez, solo una gana
  const gano = (await sel("UPDATE dbo.BoletosEmitidos SET estado = 'usado', UsadoEn = SYSUTCDATETIME() OUTPUT inserted.id WHERE id = :id AND estado = 'valido'", { id: b.id })).length > 0;
  if (b.estado === 'usado' || !gano) {
    await log(b.id, 'duplicado', `Ya usada el ${b.UsadoEn ? new Date(b.UsadoEn).toISOString() : 'antes'}`);
    return { resultado: 'duplicado', motivo: 'Esta boleta ya fue usada', boleto: describir(b) };
  }
  await log(b.id, 'permitido', 'Ingreso');
  return { resultado: 'permitido', motivo: 'Adelante', boleto: describir({ ...b, estado: 'usado' }) };
}

module.exports = { misBoletos, qrDeBoleto, validarQR, describir, SQL_BOLETO, VENTANA_SEG, ventanaActual, macDe };
