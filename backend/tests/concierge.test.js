// Asistente concierge: herramientas contra la BD real y el bucle de tool use con un cliente de Claude simulado.
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const sequelize = require('../config/db.config');
const { crearConcierge, ejecutarHerramienta, cargarEvento, HERRAMIENTAS, MODELO } = require('../src/Services/conciergeService');

let EV, ev;
test.before(async () => {
  [{ id: EV }] = await sequelize.query("SELECT id FROM dbo.Eventos WHERE nombre LIKE 'Fecha 1%'", { type: 'SELECT', logging: false });
  ev = await cargarEvento(EV);
});
test.after(() => sequelize.close());

const buscar = (args) => ejecutarHerramienta('buscar_asientos', args, { evento: ev, acciones: [] });

test('modelo y herramientas declaradas', () => {
  assert.equal(MODELO, 'claude-sonnet-5-5');
  assert.deepEqual(HERRAMIENTAS.map((h) => h.name), ['buscar_asientos', 'resumen_disponibilidad', 'volar_camara', 'obtener_estado_camara']);
});

test('"2 puestos juntos en Occidental Alta, buena vista, hasta $150.000"', async () => {
  const r = await buscar({ cantidad: 2, juntos: true, tribuna: 'Occidental Alta', precio_max_por_puesto: 150000, prioridad: 'vista' });
  assert.ok(r.opciones.length > 0);
  for (const o of r.opciones) {
    assert.equal(o.asiento_ids.length, 2);
    assert.match(o.localidad, /^Occidental Alta$/);
    assert.ok(o.precio_por_puesto <= 150000);
    assert.equal(o.puestos[1] - o.puestos[0], 1, 'deben ser contiguos');
    assert.ok(!o.fila.includes(','), 'misma fila');
  }
  const p = r.opciones.map((o) => o.puntaje_vista);
  assert.deepEqual(p, [...p].sort((a, b) => b - a), 'ordenadas de mejor a peor vista');
  console.log(`   mejor: ${r.opciones[0].localidad} S${r.opciones[0].sector} fila ${r.opciones[0].fila} puestos ${r.opciones[0].puestos} | vista ${r.opciones[0].puntaje_vista} | ${r.opciones[0].distancia_al_centro_m} m`);
});

test('prioridad precio, sin resultados y presupuesto imposible', async () => {
  const barato = await buscar({ cantidad: 4, prioridad: 'precio' });
  assert.equal(barato.opciones[0].precio_por_puesto, 50000);
  const nada = await buscar({ cantidad: 2, tribuna: 'Occidental Alta', precio_max_por_puesto: 1000 });
  assert.equal(nada.opciones.length, 0);
});

test('un asiento reservado por otro no se ofrece', async () => {
  const antes = await buscar({ cantidad: 1, juntos: false, tribuna: 'Occidental Platea VIP', prioridad: 'vista' });
  const id = antes.opciones[0].asiento_ids[0];
  await sequelize.query("UPDATE dbo.InventarioAsientos SET estado='vendido' WHERE id=:id", { replacements: { id }, logging: false });
  try {
    const despues = await buscar({ cantidad: 1, juntos: false, tribuna: 'Occidental Platea VIP', prioridad: 'vista' });
    assert.ok(!despues.opciones[0].asiento_ids.includes(id));
  } finally { await sequelize.query("UPDATE dbo.InventarioAsientos SET estado='disponible' WHERE id=:id", { replacements: { id }, logging: false }); }
});

test('volar_camara rechaza ids ajenos al evento', async () => {
  const ctx = { evento: ev, acciones: [] };
  const r = await ejecutarHerramienta('volar_camara', { asiento_ids: [999999999] }, ctx);
  assert.ok(r.error);
  assert.equal(ctx.acciones.length, 0);
});

test('bucle de tool use: busca, recomienda y vuela la cámara', async () => {
  const guion = [];
  const cliente = { messages: { create: async (p) => {
    guion.push(p);
    const ult = p.messages[p.messages.length - 1];
    assert.equal(p.model, 'claude-sonnet-5-5');
    assert.ok(p.tools.length === 4 && p.system.includes('Tiquetera'));
    if (guion.length === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'buscar_asientos', input: { cantidad: 2, tribuna: 'Occidental Alta', precio_max_por_puesto: 150000 } }] };
    if (guion.length === 2) {
      const res = JSON.parse(ult.content[0].content);
      return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'volar_camara', input: { asiento_ids: res.opciones[0].asiento_ids } }] };
    }
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Te llevo a los mejores puestos.' }] };
  } } };
  const chat = crearConcierge({ client: cliente });
  const r = await chat({ eventoId: EV, mensajes: [{ role: 'user', content: 'Busco 2 puestos juntos en Occidental Alta con buena vista por menos de $150.000' }], camara: { nivel: 'general' } });
  assert.equal(r.texto, 'Te llevo a los mejores puestos.');
  assert.equal(r.acciones.length, 1);
  assert.equal(r.acciones[0].tipo, 'volar_a_asientos');
  assert.equal(r.acciones[0].asientoIds.length, 2);
  assert.equal(guion.length, 3);
});

test('entrada inválida y sin API key', async () => {
  const chat = crearConcierge({ client: { messages: { create: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] }) } } });
  await assert.rejects(() => chat({ eventoId: EV, mensajes: [] }), /mensajes requeridos/);
  await assert.rejects(() => chat({ eventoId: EV, mensajes: [{ role: 'assistant', content: 'hola' }] }), /usuario/);
  await assert.rejects(() => chat({ eventoId: 999999, mensajes: [{ role: 'user', content: 'hola' }] }), /Evento no encontrado/);
  const previa = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  try { await assert.rejects(() => crearConcierge()({ eventoId: EV, mensajes: [{ role: 'user', content: 'hola' }] }), /ANTHROPIC_API_KEY/); } finally { if (previa) process.env.ANTHROPIC_API_KEY = previa; }
});
