// Asistente concierge: Claude con herramientas (tool use) sobre la BD Tiquetera y el estado de la cámara 3D.
// Solo lee (SELECT parametrizados). Nunca reserva ni compra: eso lo hace la persona en la interfaz.
const sequelize = require('../../config/db.config');
const { catalogoDeRecinto } = require('./eventosService');
const { ErrorHttp } = require('../../middleware/middleware');

const MODELO = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const MAX_VUELTAS = 6;
const Q = sequelize.QueryTypes;

const SISTEMA = `Eres el concierge de boletería de Tiquetera. Ayudas a elegir puestos en un estadio con vista 3D interactiva.
Reglas:
- Usa SIEMPRE las herramientas para consultar disponibilidad y precios reales; nunca inventes puestos ni precios.
- Los precios están en pesos colombianos (COP). Habla en español, breve y cálido.
- Cuando recomiendes puestos, llama a volar_camara con los ids de la mejor opción para que el visor 3D se lo muestre a la persona.
- No puedes reservar ni comprar: la persona selecciona el puesto en el visor y paga allí. Dilo si lo pide.
- "Buena vista" = cerca del escenario o cancha, bajo y centrado; "barato" = menor precio. Si faltan datos clave (cuántos puestos), pregúntalo.
- Si no hay resultados, explica por qué y ofrece una alternativa (otra localidad o un presupuesto mayor).`;

const HERRAMIENTAS = [
  {
    name: 'buscar_asientos',
    description: 'Busca puestos disponibles del evento y devuelve las mejores opciones. Con juntos=true devuelve grupos de puestos contiguos en la misma fila.',
    input_schema: {
      type: 'object',
      properties: {
        cantidad: { type: 'integer', minimum: 1, maximum: 10, description: 'Cuántos puestos necesita la persona' },
        juntos: { type: 'boolean', description: 'true = contiguos en la misma fila (por defecto true)' },
        tribuna: { type: 'string', description: 'Localidad, p. ej. "Occidental Alta", "Oriental Baja", "Norte", "Sur", "VIP"' },
        precio_max_por_puesto: { type: 'integer', description: 'Presupuesto máximo POR PUESTO en COP' },
        prioridad: { type: 'string', enum: ['vista', 'precio'], description: 'vista = mejor vista al escenario (por defecto); precio = más barato' },
      },
      required: ['cantidad'],
    },
  },
  {
    name: 'resumen_disponibilidad',
    description: 'Cuántos puestos libres hay por localidad y su rango de precios. Úsalo para orientar antes de buscar.',
    input_schema: { type: 'object', properties: { tribuna: { type: 'string' } } },
  },
  {
    name: 'volar_camara',
    description: 'Mueve la cámara del visor 3D hasta los puestos indicados y los resalta. Usa los asiento_ids que devolvió buscar_asientos.',
    input_schema: { type: 'object', properties: { asiento_ids: { type: 'array', items: { type: 'integer' }, minItems: 1, maxItems: 10 } }, required: ['asiento_ids'] },
  },
  {
    name: 'obtener_estado_camara',
    description: 'Dónde está mirando la persona ahora (nivel de cámara, sector y puesto actual).',
    input_schema: { type: 'object', properties: {} },
  },
];

const normaliza = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[_\s]+/g, ' ').trim();
const redondea = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

async function cargarEvento(eventoId) {
  const [ev] = await sequelize.query(
    'SELECT id, nombre, estado, ubicacionId, TipoEscenario, TargetX, TargetY, TargetZ FROM dbo.Eventos WHERE id = :id',
    { replacements: { id: eventoId }, type: Q.SELECT, logging: false });
  if (!ev) throw new ErrorHttp(404, 'Evento no encontrado');
  return ev;
}

// Las tribunas se comparan por palabras: "occidental alta" -> Occidental_Alta (y la Platea VIP si dice "vip").
function coincideTribuna(tribuna, filtro) {
  if (!filtro) return true;
  const t = normaliza(tribuna), f = normaliza(filtro);
  return f.split(' ').every((w) => t.includes(w));
}

// La geometría sale del catálogo en memoria (se cachea por recinto); a la BD solo se le pide lo que cambia:
// qué asientos de ESTA fecha están libres y a qué precio.
async function librePorEvento(ev, tribuna, precioMax) {
  const cat = (await catalogoDeRecinto(ev.ubicacionId)).datos;
  const a = cat.asientos;
  const posicion = new Map(a.id.map((id, i) => [id, i]));
  const sectores = new Map(cat.sectores.map((x) => [x.id, x]));
  const libres = await sequelize.query(
    `SELECT id, catalogoAsientoId, Precio AS precio FROM dbo.InventarioAsientos
      WHERE eventoId = :e AND estado = 'disponible' AND (:p IS NULL OR Precio <= :p)`,
    { replacements: { e: ev.id, p: precioMax ?? null }, type: Q.SELECT, logging: false });
  const out = [];
  for (const l of libres) {
    const i = posicion.get(l.catalogoAsientoId);
    if (i === undefined) continue;
    const sec = sectores.get(a.sectorId[i]);
    if (!coincideTribuna(sec.tribuna, tribuna)) continue;
    out.push({ id: l.id, sectorId: a.sectorId[i], fila: a.fila[i], numero: a.numero[i], precio: l.precio, x: a.x[i], y: a.y[i], z: a.z[i], tribuna: sec.tribuna, sector: sec.numeroSector });
  }
  return out;
}

// Puntaje de vista 0–100: cerca del punto de mira, bajo y centrado.
function puntajeVista(pt, objetivo) {
  const dh = Math.hypot(pt.x - objetivo[0], pt.z - objetivo[2]);
  const elev = (Math.atan2(pt.y - objetivo[1], Math.max(dh, 1)) * 180) / Math.PI;
  const dist = Math.hypot(dh, pt.y - objetivo[1]);
  const p = 100 - dist * 0.55 - elev * 0.6;
  return { puntaje: Math.max(0, Math.min(100, redondea(p))), distancia: redondea(dist), elevacion: redondea(elev) };
}

function centroide(lista) {
  const n = lista.length;
  return { x: lista.reduce((s, a) => s + a.x, 0) / n, y: lista.reduce((s, a) => s + a.y, 0) / n, z: lista.reduce((s, a) => s + a.z, 0) / n };
}

async function buscarAsientos(ev, { cantidad, juntos = true, tribuna, precio_max_por_puesto: precioMax, prioridad = 'vista' }) {
  const n = Math.max(1, Math.min(10, Number(cantidad) || 1));
  const objetivo = [ev.TargetX, ev.TargetY, ev.TargetZ];
  const libres = await librePorEvento(ev, tribuna, precioMax);
  if (!libres.length) return { opciones: [], nota: 'No hay puestos disponibles con esos criterios.' };

  const opciones = [];
  if (juntos && n > 1) {
    const filas = new Map();
    for (const a of libres) { const k = `${a.sectorId}|${a.fila}`; (filas.get(k) || filas.set(k, []).get(k)).push(a); }
    for (const lista of filas.values()) {
      lista.sort((p, q) => p.numero - q.numero);
      for (let i = 0; i + n <= lista.length; i++) {
        const w = lista.slice(i, i + n);
        if (w[n - 1].numero - w[0].numero !== n - 1) continue;   // deben ser consecutivos
        opciones.push({ w, c: centroide(w) });
      }
    }
  } else {
    for (const a of libres) opciones.push({ w: [a], c: a });
  }
  if (!opciones.length) return { opciones: [], nota: `No hay ${n} puestos contiguos disponibles con esos criterios.` };

  for (const o of opciones) { o.vista = puntajeVista(o.c, objetivo); o.total = o.w.reduce((s, a) => s + Number(a.precio), 0); }
  opciones.sort((p, q) => (prioridad === 'precio' ? p.total - q.total || q.vista.puntaje - p.vista.puntaje : q.vista.puntaje - p.vista.puntaje || p.total - q.total));

  let elegidas = opciones;
  if (!(juntos && n > 1)) { // sueltos: los n mejores puestos distintos
    elegidas = opciones.slice(0, n);
    const w = elegidas.map((o) => o.w[0]);
    elegidas = [{ w, c: centroide(w), vista: { puntaje: redondea(w.reduce((s, a) => s + puntajeVista(a, objetivo).puntaje, 0) / w.length), distancia: 0 }, total: w.reduce((s, a) => s + Number(a.precio), 0) }];
  }
  return {
    escenario: ev.TipoEscenario,
    opciones: elegidas.slice(0, 5).map((o) => ({
      asiento_ids: o.w.map((a) => a.id),
      localidad: o.w[0].tribuna.replaceAll('_', ' '),
      sector: o.w[0].sector,
      fila: [...new Set(o.w.map((a) => a.fila))].join(', '),
      puestos: o.w.map((a) => a.numero),
      precio_por_puesto: Number(o.w[0].precio),
      total_cop: o.total,
      puntaje_vista: o.vista.puntaje,
      distancia_al_centro_m: o.vista.distancia,
    })),
  };
}

async function resumenDisponibilidad(ev, { tribuna }) {
  const filas = await sequelize.query(
    `SELECT sr.Tribuna AS tribuna, COUNT(*) AS libres, MIN(a.Precio) AS desde, MAX(a.Precio) AS hasta
       FROM dbo.InventarioAsientos a JOIN dbo.CatalogoAsientosRecinto c ON c.id = a.catalogoAsientoId JOIN dbo.SectoresRecinto sr ON sr.id = c.sectorId
      WHERE a.eventoId = :e AND a.estado = 'disponible' GROUP BY sr.Tribuna ORDER BY sr.Tribuna`,
    { replacements: { e: ev.id }, type: Q.SELECT, logging: false });
  return { evento: ev.nombre, localidades: filas.filter((f) => coincideTribuna(f.tribuna, tribuna)).map((f) => ({ localidad: f.tribuna.replaceAll('_', ' '), libres: f.libres, precio_desde: Number(f.desde), precio_hasta: Number(f.hasta) })) };
}

/** Ejecuta una herramienta y devuelve su resultado JSON. `ctx` acumula las acciones para el frontend. */
async function ejecutarHerramienta(nombre, entrada, ctx) {
  switch (nombre) {
    case 'buscar_asientos': return buscarAsientos(ctx.evento, entrada || {});
    case 'resumen_disponibilidad': return resumenDisponibilidad(ctx.evento, entrada || {});
    case 'volar_camara': {
      const ids = (entrada?.asiento_ids || []).map(Number).filter(Number.isInteger).slice(0, 10);
      if (!ids.length) return { error: 'asiento_ids vacío' };
      // Solo se mueve la cámara a asientos de ESTE evento (evita que el modelo apunte a ids ajenos)
      const ok = await sequelize.query('SELECT id FROM dbo.InventarioAsientos WHERE eventoId = :e AND id IN (:ids)', { replacements: { e: ctx.evento.id, ids }, type: Q.SELECT, logging: false });
      const validos = ok.map((r) => r.id);
      if (!validos.length) return { error: 'Esos puestos no pertenecen al evento' };
      ctx.acciones.push({ tipo: 'volar_a_asientos', asientoIds: validos });
      return { ok: true, mensaje: 'La cámara del visor se moverá a esos puestos.' };
    }
    case 'obtener_estado_camara': return ctx.camara || { nivel: 'general' };
    default: return { error: `Herramienta desconocida: ${nombre}` };
  }
}

// Valida lo que llega del navegador: roles, longitud y cantidad de mensajes.
function limpiarMensajes(mensajes) {
  if (!Array.isArray(mensajes) || !mensajes.length) throw new ErrorHttp(400, 'mensajes requeridos');
  const m = mensajes.slice(-20).map((x) => ({ role: x?.role === 'assistant' ? 'assistant' : 'user', content: String(x?.content ?? '').slice(0, 2000) })).filter((x) => x.content.trim());
  if (!m.length || m[m.length - 1].role !== 'user') throw new ErrorHttp(400, 'el último mensaje debe ser del usuario');
  while (m[0].role !== 'user') m.shift();
  return m;
}

function crearConcierge({ client } = {}) {
  let sdk = client;
  const obtenerCliente = () => {
    if (sdk) return sdk;
    if (!process.env.ANTHROPIC_API_KEY) throw new ErrorHttp(503, 'El asistente no está configurado: falta ANTHROPIC_API_KEY en el servidor');
    const Anthropic = require('@anthropic-ai/sdk');
    sdk = new (Anthropic.default || Anthropic)();
    return sdk;
  };

  return async function chat({ eventoId, mensajes, camara }) {
    const cliente = obtenerCliente();
    const evento = await cargarEvento(eventoId);
    const ctx = { evento, camara, acciones: [] };
    const conversacion = limpiarMensajes(mensajes);
    const sistema = `${SISTEMA}\n\nEvento actual: «${evento.nombre}» (${evento.TipoEscenario}).`;

    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const r = await cliente.messages.create({ model: MODELO, max_tokens: 1024, system: sistema, tools: HERRAMIENTAS, messages: conversacion });
      if (r.stop_reason !== 'tool_use') {
        const texto = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        return { texto: texto || 'Listo.', acciones: ctx.acciones };
      }
      conversacion.push({ role: 'assistant', content: r.content });
      const resultados = [];
      for (const b of r.content.filter((x) => x.type === 'tool_use')) {
        let contenido, esError = false;
        try { contenido = JSON.stringify(await ejecutarHerramienta(b.name, b.input, ctx)); } catch (e) { esError = true; contenido = JSON.stringify({ error: e.message }); }
        resultados.push({ type: 'tool_result', tool_use_id: b.id, content: contenido, ...(esError ? { is_error: true } : {}) });
      }
      conversacion.push({ role: 'user', content: resultados });
    }
    return { texto: 'No logré completar la búsqueda. ¿Puedes reformular lo que necesitas?', acciones: ctx.acciones };
  };
}

module.exports = { crearConcierge, ejecutarHerramienta, cargarEvento, HERRAMIENTAS, MODELO };
