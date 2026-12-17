// Recintos y creación de eventos por el organizador (recinto, fecha, precios por localidad, tarima personalizada).
process.env.NODE_ENV = 'test';
process.env.PORT = '3101';
process.env.ADMIN_TOKEN = 'clave-de-prueba';
process.env.BARRIDO_MS = '60000';

const test = require('node:test');
const assert = require('node:assert/strict');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');

const API = 'http://localhost:3101/api';
const H = { 'Content-Type': 'application/json', 'x-admin-token': 'clave-de-prueba' };
const post = (body, headers = H) => fetch(`${API}/eventos`, { method: 'POST', headers, body: JSON.stringify(body) });
const manana = () => new Date(Date.now() + 7 * 864e5).toISOString();
const creados = [];
let UB, sectores;

test.before(async () => {
  await iniciar();
  [{ id: UB }] = await sequelize.query("SELECT id FROM dbo.UbicacionesEvento WHERE Slug = 'atanasio-girardot'", { type: 'SELECT', logging: false });
  sectores = await sequelize.query('SELECT id, Tribuna FROM dbo.SectoresRecinto WHERE ubicacionId = :u', { replacements: { u: UB }, type: 'SELECT', logging: false });
});
test.after(async () => {
  for (const id of creados) await fetch(`${API}/eventos/${id}`, { method: 'DELETE', headers: H }).catch(() => {});
  await apagar();
});

const base = () => ({
  ubicacionId: UB, nombre: 'Concierto de prueba', fechaInicio: manana(), tipo: 'CONCIERTO',
  tarima: { x: 0, z: 60, giro: Math.PI, ancho: 30, fondo: 12, alto: 3 },
  precios: [{ tribuna: 'Oriental_Alta', precio: 77000 }, { tribuna: 'Sur_Baja', precio: 333000 }],
});

test('GET /recintos: lista estadios con y sin modelo 3D', async () => {
  const r = await fetch(`${API}/recintos`);
  assert.equal(r.status, 200);
  const lista = await r.json();
  assert.ok(lista.length >= 10, 'varios estadios de Colombia');
  const atanasio = lista.find((x) => x.slug === 'atanasio-girardot');
  assert.equal(atanasio.tiene3D, true);
  assert.equal(atanasio.ciudad, 'Medellín');
  assert.ok(lista.some((x) => !x.tiene3D), 'hay recintos pendientes de modelo 3D');
});

test('el catálogo trae precioBase por sector y datos de cancha', async () => {
  const r = await fetch(`${API}/recintos/${UB}/catalogo`, { headers: { 'Accept-Encoding': 'gzip' } });
  const cat = await r.json(); // fetch ya descomprime el gzip
  assert.ok(cat.sectores.every((s) => s.precioBase > 0));
  assert.equal(cat.recinto.tiene3D, true);
  assert.equal(cat.recinto.escalaCancha, 0.8);
  assert.ok(cat.recinto.cancha.largo > 0);
});

test('seguridad: sin clave o con clave errónea no se puede crear', async () => {
  assert.equal((await post(base(), { 'Content-Type': 'application/json' })).status, 401);
  assert.equal((await post(base(), { ...H, 'x-admin-token': 'otra' })).status, 401);
});

test('validaciones: fecha pasada, precio fuera de rango, localidad falsa, tarima absurda, recinto sin modelo', async () => {
  const casos = [
    [{ ...base(), fechaInicio: '2020-01-01T10:00:00Z' }, 400, /futura/],
    [{ ...base(), precios: [{ tribuna: 'Oriental_Alta', precio: 5 }] }, 400, /fuera de rango/],
    [{ ...base(), precios: [{ tribuna: 'Luna_Alta', precio: 50000 }] }, 400, /desconocida/],
    [{ ...base(), tarima: { x: 0, z: 60, giro: 0, ancho: 500, fondo: 12, alto: 3 } }, 400, /ancho/],
    [{ ...base(), tarima: undefined }, 400, /tarima/],
    [{ ...base(), sectoresOcultos: [999999] }, 400, /no pertenece/],
    [{ ...base(), tipo: 'OTRO' }, 400, /./],
  ];
  for (const [cuerpo, status, re] of casos) {
    const r = await post(cuerpo);
    assert.equal(r.status, status, JSON.stringify(cuerpo).slice(0, 80));
    assert.match(JSON.stringify(await r.json()), re);
  }
  const [{ id: sinModelo }] = await sequelize.query("SELECT TOP 1 id FROM dbo.UbicacionesEvento WHERE Tiene3D = 0", { type: 'SELECT', logging: false });
  const r = await post({ ...base(), ubicacionId: sinModelo });
  assert.equal(r.status, 409);
});

test('concierto con tarima propia: inventario completo, sectores ocultos y precios por localidad', async () => {
  const ocultos = sectores.filter((s) => s.Tribuna === 'Sur_Baja').map((s) => s.id);
  const t0 = Date.now();
  const r = await post({ ...base(), sectoresOcultos: ocultos });
  const ms = Date.now() - t0;
  assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
  const ev = await r.json();
  creados.push(ev.id);
  assert.equal(ev.asientos, 44826);
  assert.equal(ev.ocultos, 4100);
  console.log(`   evento ${ev.id} creado en ${ms} ms (SP ${ev.ms} ms)`);

  const d = await (await fetch(`${API}/eventos/${ev.id}/disponibilidad`)).json();
  assert.equal(d.evento.tipoEscenario, 'PERSONALIZADO');
  assert.deepEqual([d.tarima.x, d.tarima.z, d.tarima.ancho, d.tarima.fondo, d.tarima.alto], [0, 60, 30, 12, 3]);
  assert.ok(Math.abs(d.tarima.giro - Math.PI) < 1e-9);
  assert.deepEqual(d.target, [0, 4.7, 60]);
  assert.equal(d.sectoresOcultos.length, ocultos.length);

  // precios por localidad: los dos indicados; el resto usa la plantilla del recinto
  const porTribuna = new Map(sectores.map((s) => [s.id, s.Tribuna]));
  for (const s of d.secciones) {
    if (porTribuna.get(s.sectorId) === 'Oriental_Alta') assert.equal(s.precio, 77000);
    if (porTribuna.get(s.sectorId) === 'Sur_Baja') assert.equal(s.precio, 333000);
    if (porTribuna.get(s.sectorId) === 'Occidental_Baja') assert.equal(s.precio, 220000);
  }
  // un asiento oculto no se puede reservar
  const [{ id: oculto }] = await sequelize.query("SELECT TOP 1 id FROM dbo.InventarioAsientos WHERE eventoId = :e AND estado = 'oculto_escenario'", { replacements: { e: ev.id }, type: 'SELECT', logging: false });
  const rr = await fetch(`${API}/eventos/${ev.id}/reservar-temporal`, { method: 'POST', headers: H, body: JSON.stringify({ sessionId: 'sesion-admin-prueba', asientoIds: [oculto] }) });
  assert.equal(rr.status, 409);
});

test('partido de fútbol: usa el escenario del recinto, sin tarima', async () => {
  const r = await post({ ubicacionId: UB, nombre: 'Partido de prueba', fechaInicio: manana(), tipo: 'FUTBOL', precios: [{ tribuna: 'Norte_Alta', precio: 45000 }] });
  assert.equal(r.status, 201);
  const ev = await r.json();
  creados.push(ev.id);
  assert.equal(ev.ocultos, 0);
  const d = await (await fetch(`${API}/eventos/${ev.id}/disponibilidad`)).json();
  assert.equal(d.tarima, null);
  assert.equal(d.evento.tipoEscenario, 'FUTBOL_360');
});

test('eliminar: borra el evento y su inventario; con boletos se niega', async () => {
  const r = await post({ ...base(), nombre: 'Para borrar' });
  const ev = await r.json();
  assert.equal((await fetch(`${API}/eventos/${ev.id}`, { method: 'DELETE', headers: H })).status, 204);
  const [{ n }] = await sequelize.query('SELECT COUNT(*) n FROM dbo.InventarioAsientos WHERE eventoId = :e', { replacements: { e: ev.id }, type: 'SELECT', logging: false });
  assert.equal(n, 0);
  assert.equal((await fetch(`${API}/eventos/${ev.id}/disponibilidad`)).status, 404);
  assert.equal((await fetch(`${API}/eventos/${ev.id}`, { method: 'DELETE', headers: H })).status, 404);
});

test('panel: /eventos/admin/resumen exige clave y trae ocupación por evento', async () => {
  assert.equal((await fetch(`${API}/eventos/admin/resumen`)).status, 401);
  const r = await fetch(`${API}/eventos/admin/resumen`, { headers: H });
  assert.equal(r.status, 200);
  const lista = await r.json();
  assert.ok(lista.length >= 3);
  const e = lista[0];
  for (const k of ['id', 'nombre', 'estado', 'recinto', 'ciudad', 'aforo', 'vendidos', 'reservados']) assert.ok(k in e, k);
});
