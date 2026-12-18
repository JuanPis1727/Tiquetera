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
// Reservar exige sesión: una cuenta de cliente por cada sessionId de prueba (se borran al terminar)
const tokens = require('../src/Services/tokens');
const cuentas = new Map(); let contador = 0;
async function conSesion(sessionId) {
  if (!cuentas.has(sessionId)) {
    const e = `admin-${process.pid}-${Date.now()}-${contador++}@eventosadmin.test`;
    const [u] = await sequelize.query("INSERT INTO dbo.Usuarios (nombre, email, passwordHash, rol) OUTPUT inserted.id, inserted.nombre, inserted.email, inserted.rol VALUES ('Prueba Admin', :e, NULL, 'cliente')", { replacements: { e }, type: 'SELECT', logging: false });
    cuentas.set(sessionId, u);
  }
  return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokens.firmar(cuentas.get(sessionId)) };
}
let UB, sectores;

test.before(async () => {
  await iniciar();
  [{ id: UB }] = await sequelize.query("SELECT id FROM dbo.UbicacionesEvento WHERE Slug = 'atanasio-girardot'", { type: 'SELECT', logging: false });
  sectores = await sequelize.query('SELECT id, Tribuna FROM dbo.SectoresRecinto WHERE ubicacionId = :u', { replacements: { u: UB }, type: 'SELECT', logging: false });
});
test.after(async () => {
  for (const id of creados) await fetch(`${API}/eventos/${id}`, { method: 'DELETE', headers: H }).catch(() => {});
  await sequelize.query("DELETE FROM dbo.Usuarios WHERE email LIKE '%@eventosadmin.test'", { logging: false });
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
  const rr = await fetch(`${API}/eventos/${ev.id}/reservar-temporal`, { method: 'POST', headers: await conSesion('sesion-admin-prueba'), body: JSON.stringify({ sessionId: 'sesion-admin-prueba', asientoIds: [oculto] }) });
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

const area = (extra) => ({ tipo: 'ZONA_GENERAL', nombre: 'General', x: 0, z: 0, ancho: 30, fondo: 20, precio: 90000, capacidad: 500, color: '#ef4444', ...extra });

test('áreas: validaciones de zonas y palcos', async () => {
  const casos = [
    [[area({ tipo: 'OTRA' })], /tipo/],
    [[area({ capacidad: 0 })], /capacidad/],
    [[area({ capacidad: 50000 })], /capacidad/],
    [[area({ tipo: 'PALCO', capacidad: 501 })], /capacidad/],
    [[area({ precio: 10 })], /precio/],
    [[area({ color: 'rojo' })], /color/],
    [[area(), area()], /repetido/],
    [[area({ tipo: 'ZONA_NUMERADA', filas: 30, columnas: 5 })], /filas/],
  ];
  for (const [areas, re] of casos) {
    const r = await post({ ...base(), areas });
    assert.equal(r.status, 400, JSON.stringify(areas).slice(0, 70));
    assert.match(JSON.stringify(await r.json()), re);
  }
  const f = await post({ ubicacionId: UB, nombre: 'Partido con zonas', fechaInicio: manana(), tipo: 'FUTBOL', precios: [{ tribuna: 'Norte_Alta', precio: 45000 }], areas: [area()] });
  assert.equal(f.status, 400);
});

test('áreas: zona general, numerada y palco se crean, se reservan y se liberan como cualquier puesto', async () => {
  const areas = [
    area(),
    area({ tipo: 'ZONA_NUMERADA', nombre: 'Platea cancha', x: 0, z: -10, filas: 3, columnas: 10, precio: 150000, color: '#3b82f6' }),
    area({ tipo: 'PALCO', nombre: 'Palco Oro', x: 20, z: 0, ancho: 6, fondo: 4, alto: 3, capacidad: 6, precio: 400000, color: '#eab308' }),
  ];
  const r = await post({ ...base(), nombre: 'Concierto con zonas', areas });
  assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
  const ev = await r.json();
  creados.push(ev.id);
  assert.equal(ev.asientos, 44826);
  assert.equal(ev.areas, 3);
  assert.equal(ev.unidades, 500 + 30 + 6);

  const d = await (await fetch(`${API}/eventos/${ev.id}/disponibilidad?sessionId=sesion-areas-1`)).json();
  assert.equal(d.areas.length, 3);
  const [gen, num, palco] = d.areas;
  assert.equal(gen.inventarioId.length, 500);
  assert.equal(num.inventarioId.length, 30);
  assert.equal(num.etiquetas[0], 'A1');
  assert.equal(num.etiquetas[29], 'C10');
  assert.equal(palco.inventarioId.length, 6);
  assert.equal(palco.precio, 400000);
  assert.equal(d.secciones.length, d.secciones.filter((s) => s.sectorId).length, 'las áreas no se mezclan con las secciones del estadio');

  // reservar 2 de la zona general + 1 silla numerada: el flujo es el mismo de cualquier puesto
  const ids = [gen.inventarioId[0], gen.inventarioId[1], num.inventarioId[5]];
  const rr = await fetch(`${API}/eventos/${ev.id}/reservar-temporal`, { method: 'POST', headers: await conSesion('sesion-areas-1'), body: JSON.stringify({ sessionId: 'sesion-areas-1', asientoIds: ids }) });
  assert.equal(rr.status, 201);
  assert.equal((await rr.json()).total, 90000 * 2 + 150000);

  // otra sesión ve esas unidades ocupadas y no puede tomarlas
  const d2 = await (await fetch(`${API}/eventos/${ev.id}/disponibilidad?sessionId=sesion-areas-2`)).json();
  for (const id of ids) assert.ok(d2.noDisponibles.reservado.includes(id));
  const choque = await fetch(`${API}/eventos/${ev.id}/reservar-temporal`, { method: 'POST', headers: await conSesion('sesion-areas-2'), body: JSON.stringify({ sessionId: 'sesion-areas-2', asientoIds: [ids[0]] }) });
  assert.equal(choque.status, 409);

  // liberar
  const lib = await fetch(`${API}/eventos/${ev.id}/reservar-temporal`, { method: 'DELETE', headers: await conSesion('sesion-areas-1'), body: JSON.stringify({ sessionId: 'sesion-areas-1' }) });
  assert.ok(lib.status < 300);
  const d3 = await (await fetch(`${API}/eventos/${ev.id}/disponibilidad?sessionId=sesion-areas-2`)).json();
  assert.equal(d3.noDisponibles.reservado.length, 0);
});

test('áreas: eliminar el evento borra también sus zonas, palcos y unidades', async () => {
  const r = await post({ ...base(), nombre: 'Para borrar con zonas', areas: [area({ capacidad: 100 })] });
  const ev = await r.json();
  assert.equal((await fetch(`${API}/eventos/${ev.id}`, { method: 'DELETE', headers: H })).status, 204);
  const [{ n }] = await sequelize.query('SELECT (SELECT COUNT(*) FROM dbo.EventoArea WHERE eventoId = :e) + (SELECT COUNT(*) FROM dbo.InventarioAsientos WHERE eventoId = :e) n', { replacements: { e: ev.id }, type: 'SELECT', logging: false });
  assert.equal(n, 0);
});

test('tarima con pasarela e isla: se valida, se guarda y se devuelve', async () => {
  const mala = await post({ ...base(), tarima: { ...base().tarima, pasarelaLargo: 200 } });
  assert.equal(mala.status, 400);
  assert.match(JSON.stringify(await mala.json()), /pasarelaLargo/);
  const r = await post({ ...base(), nombre: 'Con pasarela', tarima: { x: 0, z: -34, giro: 0, ancho: 24, fondo: 10, alto: 2.5, pasarelaLargo: 40, pasarelaAncho: 4, islaAncho: 12, islaFondo: 8 } });
  assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
  const ev = await r.json();
  creados.push(ev.id);
  const d = await (await fetch(`${API}/eventos/${ev.id}/disponibilidad`)).json();
  assert.deepEqual([d.tarima.pasarelaLargo, d.tarima.pasarelaAncho, d.tarima.islaAncho, d.tarima.islaFondo], [40, 4, 12, 8]);
  // sin pasarela, la isla se ignora
  const r2 = await post({ ...base(), nombre: 'Sin pasarela', tarima: { ...base().tarima, islaAncho: 12 } });
  const ev2 = await r2.json(); creados.push(ev2.id);
  const d2 = await (await fetch(`${API}/eventos/${ev2.id}/disponibilidad`)).json();
  assert.equal(d2.tarima.pasarelaLargo, 0);
  assert.equal(d2.tarima.islaAncho, 0);
  assert.equal(d2.tarima.modelo, 'FESTIVAL');
  const m = await post({ ...base(), tarima: { ...base().tarima, modelo: 'ARCO' } });
  assert.equal(m.status, 201);
  const em = await m.json(); creados.push(em.id);
  assert.equal((await (await fetch(`${API}/eventos/${em.id}/disponibilidad`)).json()).tarima.modelo, 'ARCO');
  assert.equal((await post({ ...base(), tarima: { ...base().tarima, modelo: 'CASTILLO' } })).status, 400);
});

test('una zona o palco no puede cruzarse con la tarima ni con su pasarela', async () => {
  const t = { ...base().tarima, x: 0, z: -34, giro: 0, ancho: 26, fondo: 11, pasarelaLargo: 30, pasarelaAncho: 4 };
  const area = (x, z) => ({ tipo: 'ZONA_NUMERADA', nombre: 'Platea', x, z, ancho: 26, fondo: 10, filas: 3, columnas: 10, precio: 200000, color: '#3b82f6' });
  const sobre = await post({ ...base(), tarima: t, areas: [area(0, -6)] });   // la pasarela cruza por el medio
  assert.equal(sobre.status, 400);
  assert.match((await sobre.json()).error || '', /se cruza con la tarima/);
  const al_lado = await post({ ...base(), tarima: t, areas: [area(0, 14)] }); // pasada la pasarela
  assert.equal(al_lado.status, 201);
  creados.push((await al_lado.json()).id);
});

test('foto de portada: se sube, aparece en la cartelera, rechaza lo que no es imagen y se borra con el evento', async () => {
  const r = await post(base());
  assert.equal(r.status, 201);
  const { id } = await r.json(); creados.push(id);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const put = (cuerpo, tipo = 'image/png', h = H) => fetch(`${API}/eventos/${id}/imagen`, { method: 'PUT', headers: { ...h, 'Content-Type': tipo }, body: cuerpo });
  assert.equal((await put(png, 'image/png', {})).status, 401, 'sin clave de administrador no se sube');
  assert.equal((await put(Buffer.from('<html>no soy imagen</html> relleno relleno'), 'image/png')).status, 415, 'el contenido manda, no el tipo declarado');
  const ok = await put(png);
  assert.equal(ok.status, 200);
  const { imagenUrl } = await ok.json();
  assert.match(imagenUrl, /^\/uploads\/eventos\/\d+-[0-9a-f]{12}\.png$/);
  const archivo = await fetch(`http://localhost:3101${imagenUrl}`);
  assert.equal(archivo.status, 200); assert.equal(archivo.headers.get('content-type'), 'image/png');
  const lista = await (await fetch(`${API}/portada`)).json();
  assert.equal(lista.find((e) => e.id === id)?.imagenUrl, imagenUrl);
  assert.equal((await fetch(`${API}/eventos/${id}/imagen`, { method: 'DELETE', headers: H })).status, 204);
  assert.equal((await fetch(`http://localhost:3101${imagenUrl}`)).status, 404, 'al quitar la foto se borra el archivo');
});
