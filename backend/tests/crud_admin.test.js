// CRUD completo del panel de administración: eventos, recintos, clientes, personal, nómina y cuentas.
process.env.NODE_ENV = 'test';
process.env.PORT = '3103';
process.env.ADMIN_TOKEN = 'clave-de-prueba';
process.env.BARRIDO_MS = '60000';

const test = require('node:test');
const assert = require('node:assert/strict');
const sequelize = require('../config/db.config');
const { iniciar, apagar } = require('../../server');

const API = 'http://localhost:3103/api';
const H = { 'Content-Type': 'application/json', 'x-admin-token': 'clave-de-prueba' };
const sufijo = `${Date.now()}`;
const llamar = (metodo, ruta, cuerpo, headers = H) => fetch(`${API}${ruta}`, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
const sel = (sql, r) => sequelize.query(sql, { replacements: r, type: 'SELECT', logging: false });
const limpiar = [];
let evento, ub3d;

test.before(async () => {
  await iniciar();
  [{ id: ub3d }] = await sel("SELECT id FROM dbo.UbicacionesEvento WHERE Slug = 'atanasio-girardot'");
  const r = await llamar('POST', '/eventos', { ubicacionId: ub3d, nombre: `CRUD ${sufijo}`, fechaInicio: new Date(Date.now() + 9 * 864e5).toISOString(), tipo: 'FUTBOL', precios: [{ tribuna: 'Oriental_Alta', precio: 50000 }] });
  assert.equal(r.status, 201);
  evento = (await r.json()).id;
});
test.after(async () => {
  await llamar('DELETE', `/eventos/${evento}`).catch(() => {});
  await sequelize.query("DELETE FROM dbo.Personal WHERE documento LIKE :p", { replacements: { p: `CRUD${sufijo}%` }, logging: false });
  await sequelize.query("DELETE FROM dbo.Clientes WHERE email LIKE :p", { replacements: { p: `%${sufijo}@crud.test` }, logging: false });
  await sequelize.query("DELETE FROM dbo.Usuarios WHERE email LIKE :p", { replacements: { p: `%${sufijo}@crud.test` }, logging: false });
  await sequelize.query("DELETE FROM dbo.UbicacionesEvento WHERE nombre LIKE :p", { replacements: { p: `CRUD ${sufijo}%` }, logging: false });
  await apagar();
});

test('evento: editar nombre, fecha, descripción y estado; la portada respeta el estado', async () => {
  assert.equal((await llamar('PATCH', `/eventos/${evento}`, { nombre: 'X' })).status, 400, 'nombre muy corto');
  assert.equal((await llamar('PATCH', `/eventos/${evento}`, { estado: 'inventado' })).status, 400);
  assert.equal((await llamar('PATCH', `/eventos/${evento}`, { nombre: 'Nuevo' }, { 'Content-Type': 'application/json' })).status, 401, 'solo administrador');
  assert.equal((await llamar('PATCH', '/eventos/999999', { nombre: 'Nuevo nombre' })).status, 404);
  const nueva = new Date(Date.now() + 20 * 864e5).toISOString();
  const r = await llamar('PATCH', `/eventos/${evento}`, { nombre: `CRUD ${sufijo} editado`, descripcion: 'Descripción nueva', fechaInicio: nueva });
  assert.equal(r.status, 200);
  const e = await r.json();
  assert.equal(e.nombre, `CRUD ${sufijo} editado`); assert.equal(e.descripcion, 'Descripción nueva'); // la app guarda la hora local de Colombia (UTC-5), igual que al crear un evento
  assert.equal(new Date(e.fechaInicio).getTime(), new Date(nueva).getTime() - 5 * 3600e3);
  assert.ok((await (await fetch(`${API}/portada`)).json()).some((x) => x.id === evento), 'publicado: aparece en la cartelera');
  await llamar('PATCH', `/eventos/${evento}`, { estado: 'borrador' });
  assert.ok(!(await (await fetch(`${API}/portada`)).json()).some((x) => x.id === evento), 'borrador: sale de la cartelera');
  await llamar('PATCH', `/eventos/${evento}`, { estado: 'publicado' });
});

test('recintos: crear, editar y eliminar (los de 3D y los que tienen eventos se protegen)', async () => {
  const c = await llamar('POST', '/recintos', { nombre: `CRUD ${sufijo} Arena`, ciudad: 'El Santuario', departamento: 'Antioquia', pais: 'Colombia', capacidad: 5000, direccion: 'Calle 1 # 2-3' });
  assert.equal(c.status, 201);
  const r = await c.json();
  assert.equal(r.tiene3D, false); assert.match(r.slug, /^crud-\d+-arena-el-santuario/);
  assert.equal((await llamar('POST', '/recintos', { nombre: `CRUD ${sufijo} Arena`, ciudad: 'El Santuario' })).status, 409, 'mismo nombre y ciudad');
  assert.equal((await llamar('POST', '/recintos', { nombre: 'ab', ciudad: 'X' })).status, 400);
  const p = await llamar('PATCH', `/recintos/${r.id}`, { capacidad: 6200, direccion: null, ciudad: 'Medellín' });
  assert.equal(p.status, 200);
  const e = await p.json(); assert.equal(e.capacidad, 6200); assert.equal(e.direccion, null); assert.equal(e.ciudad, 'Medellín'); assert.equal(e.departamento, 'Antioquia');
  const lista = await (await fetch(`${API}/recintos`)).json();
  assert.ok(lista.some((x) => x.id === r.id && x.departamento === 'Antioquia'));
  assert.equal((await llamar('DELETE', `/recintos/${ub3d}`)).status, 409, 'con modelo 3D no se elimina');
  assert.equal((await llamar('DELETE', `/recintos/${r.id}`, undefined, { 'Content-Type': 'application/json' })).status, 401);
  assert.equal((await llamar('DELETE', `/recintos/${r.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/recintos/${r.id}`)).status, 404);
});

test('clientes: crear, editar, correo único y eliminar (solo si no tiene ventas)', async () => {
  const email = `ana-${sufijo}@crud.test`;
  const c = await llamar('POST', '/clientes', { nombre: 'Ana', apellido: 'Prueba', email, telefono: '3001234567' });
  assert.equal(c.status, 201);
  const cli = await c.json(); assert.equal(cli.compras, 0);
  assert.equal((await llamar('POST', '/clientes', { nombre: 'Otra', apellido: 'Persona', email })).status, 409);
  const p = await llamar('PATCH', `/clientes/${cli.id}`, { apellido: 'Editada', telefono: null, documento: '12345' });
  assert.equal(p.status, 200);
  const e = await p.json(); assert.equal(e.apellido, 'Editada'); assert.equal(e.telefono, null); assert.equal(e.documento, '12345');
  const otro = await (await llamar('POST', '/clientes', { nombre: 'Beto', apellido: 'Dos', email: `beto-${sufijo}@crud.test` })).json();
  assert.equal((await llamar('PATCH', `/clientes/${otro.id}`, { email })).status, 409, 'no puede tomar el correo de otro');
  // con ventas no se elimina: se usa un cliente que ya compró
  const [conVentas] = await sel('SELECT TOP 1 clienteId AS id FROM dbo.Ventas');
  if (conVentas) assert.equal((await llamar('DELETE', `/clientes/${conVentas.id}`)).status, 409);
  assert.equal((await llamar('DELETE', `/clientes/${cli.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/clientes/${otro.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/clientes/${cli.id}`)).status, 404);
});

test('personal y nómina: editar, documento único, nómina del evento y borrado protegido', async () => {
  const doc = `CRUD${sufijo}`;
  const p = await (await llamar('POST', '/personal', { nombre: 'Guardia', documento: doc, cargo: 'Seguridad', tarifaHora: 15000 })).json();
  const q = await (await llamar('POST', '/personal', { nombre: 'Taquilla', documento: `${doc}b`, cargo: 'Taquilla', tarifaHora: 12000 })).json();
  assert.equal((await llamar('PATCH', `/personal/${q.id}`, { documento: doc })).status, 409, 'documento repetido');
  const e = await (await llamar('PATCH', `/personal/${q.id}`, { nombre: 'Taquillera Jefe', documento: `${doc}c`, tarifaHora: 18000 })).json();
  assert.equal(e.nombre, 'Taquillera Jefe'); assert.equal(e.documento, `${doc}c`); assert.equal(Number(e.tarifaHora), 18000);
  const n = await (await llamar('PUT', `/nominas/${evento}`, { personalId: p.id, horas: 5 })).json();
  assert.equal(Number(n.valor), 75000);
  const n2 = await (await llamar('PUT', `/nominas/${evento}`, { personalId: p.id, horas: 8 })).json();
  assert.equal(Number(n2.valor), 120000, 'editar las horas recalcula el valor');
  assert.equal((await llamar('DELETE', `/personal/${p.id}`)).status, 409, 'con nómina no se elimina');
  assert.equal((await llamar('DELETE', `/nominas/${evento}/${p.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/personal/${p.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/personal/${q.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/personal/${q.id}`)).status, 404);
});

test('cuentas: editar datos, restablecer clave, desactivar y eliminar', async () => {
  const email = `staff-${sufijo}@crud.test`;
  const u = await (await llamar('POST', '/usuarios', { nombre: 'Staff Prueba', email, clave: 'clave-inicial-1', rol: 'portero' })).json();
  assert.equal((await llamar('PATCH', `/usuarios/${u.id}`, { clave: 'corta' })).status, 400);
  const nuevoEmail = `staff2-${sufijo}@crud.test`;
  const e = await (await llamar('PATCH', `/usuarios/${u.id}`, { nombre: 'Staff Editado', email: nuevoEmail, clave: 'clave-nueva-123', rol: 'operador' })).json();
  assert.equal(e.nombre, 'Staff Editado'); assert.equal(e.email, nuevoEmail); assert.equal(e.rol, 'operador');
  const login = (clave) => fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: nuevoEmail, clave }) });
  assert.equal((await login('clave-inicial-1')).status, 401, 'la clave anterior ya no sirve');
  assert.equal((await login('clave-nueva-123')).status, 200);
  const otro = await (await llamar('POST', '/usuarios', { nombre: 'Otro', email: `otro-${sufijo}@crud.test`, clave: 'otra-clave-123', rol: 'portero' })).json();
  assert.equal((await llamar('PATCH', `/usuarios/${otro.id}`, { email: nuevoEmail })).status, 409);
  assert.equal((await llamar('DELETE', `/usuarios/${u.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/usuarios/${otro.id}`)).status, 204);
  assert.equal((await llamar('DELETE', `/usuarios/${u.id}`)).status, 404);
  const [conCompras] = await sel('SELECT TOP 1 usuarioId AS id FROM dbo.Ventas WHERE usuarioId IS NOT NULL');
  if (conCompras) assert.equal((await llamar('DELETE', `/usuarios/${conCompras.id}`)).status, 409, 'con compras: desactivar en vez de eliminar');
});

test('lecturas del panel con la clave del organizador: registro de accesos, reportes e ingresos', async () => {
  assert.equal((await llamar('GET', '/accesos?limite=5')).status, 200);
  assert.equal((await llamar('GET', '/accesos?limite=5', undefined, { 'Content-Type': 'application/json' })).status, 401);
  assert.equal((await llamar('GET', '/reportes')).status, 200);
  assert.equal((await llamar('GET', '/rendimientos')).status, 200);
  assert.equal((await llamar('GET', `/ingresos/${new Date().getFullYear()}`)).status, 200);
});
