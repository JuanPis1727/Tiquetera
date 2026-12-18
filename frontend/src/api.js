import { tokenActual } from './lib/sesion.js';

// Cliente HTTP. El sessionId identifica a este navegador en las reservas temporales.
const SESSION_KEY = 'tiquetera.sessionId';
export const sessionId = (() => {
  let s = localStorage.getItem(SESSION_KEY);
  if (!s) { s = `web-${crypto.randomUUID()}`; localStorage.setItem(SESSION_KEY, s); }
  return s;
})();

// Desfase entre el reloj del servidor y el de este navegador (cabecera Date): los vencimientos de las
// reservas se miden con la hora del servidor, no con la del equipo del usuario.
export const reloj = { desfase: 0, ahora: () => Date.now() + reloj.desfase };

async function pedir(url, opciones = {}) {
  const t = tokenActual();
  const r = await fetch(url, t ? { ...opciones, headers: { ...opciones.headers, Authorization: `Bearer ${t}` } } : opciones);
  const fechaServidor = Date.parse(r.headers.get('date') || '');
  if (!Number.isNaN(fechaServidor)) reloj.desfase = fechaServidor - Date.now();
  const cuerpo = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) {
    const e = new Error(cuerpo?.error || `Error ${r.status}`);
    e.status = r.status; e.detalle = cuerpo?.detalle;
    throw e;
  }
  return cuerpo;
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const api = {
  recintos: () => pedir('/api/recintos'),
  fechas: (ubicacionId) => pedir(`/api/eventos${ubicacionId ? `?ubicacionId=${ubicacionId}` : ''}`),
  adminEventos: (clave) => pedir('/api/eventos/admin/resumen', { headers: { 'x-admin-token': clave } }),
  eliminarEvento: (id, clave) => pedir(`/api/eventos/${id}`, { method: 'DELETE', headers: { 'x-admin-token': clave } }),
  crearEvento: (cuerpo, claveAdmin) => pedir('/api/eventos', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(claveAdmin ? { 'x-admin-token': claveAdmin } : {}) }, body: JSON.stringify(cuerpo) }),
  // Foto de portada del evento: el cuerpo es el archivo (JPG, PNG o WebP, hasta 4 MB)
  subirImagen: (id, archivo, claveAdmin) => pedir(`/api/eventos/${id}/imagen`, { method: 'PUT', headers: { 'Content-Type': archivo.type, ...(claveAdmin ? { 'x-admin-token': claveAdmin } : {}) }, body: archivo }),
  quitarImagen: (id, claveAdmin) => pedir(`/api/eventos/${id}/imagen`, { method: 'DELETE', headers: claveAdmin ? { 'x-admin-token': claveAdmin } : {} }),
  catalogo: (ubicacionId) => pedir(`/api/recintos/${ubicacionId}/catalogo`),
  disponibilidad: (eventoId) => pedir(`/api/eventos/${eventoId}/disponibilidad?sessionId=${encodeURIComponent(sessionId)}`),
  reservar: (eventoId, asientoIds) => pedir(`/api/eventos/${eventoId}/reservar-temporal`, json('POST', { asientoIds, sessionId })),
  liberar: (eventoId, asientoIds) => pedir(`/api/eventos/${eventoId}/reservar-temporal`, json('DELETE', { asientoIds, sessionId })),
  comprar: (eventoId, cliente) => pedir(`/api/eventos/${eventoId}/comprar`, json('POST', {
    sessionId, cliente,
    // Demo: sin pasarela real; el backend registra este token tal cual.
    pago: { token: `tok_demo_${crypto.randomUUID().slice(0, 12)}`, marca: 'demo', ultimos4: '0000' },
  })),
  // Cuentas y sesión
  authConfig: () => pedir('/api/auth/config'),
  registro: (cuerpo) => pedir('/api/auth/registro', json('POST', cuerpo)),
  login: (cuerpo) => pedir('/api/auth/login', json('POST', cuerpo)),
  google: (credential) => pedir('/api/auth/google', json('POST', { credential })),
  yo: () => pedir('/api/auth/yo'),
  // Portada pública, boletas con QR rotativo y puerta
  portada: (q) => pedir(`/api/portada${q ? `?${new URLSearchParams(q)}` : ''}`),
  misBoletos: () => pedir('/api/boletos/mios'),
  qr: (id) => pedir(`/api/boletos/${id}/qr`),
  validarQR: (payload) => pedir('/api/accesos/validar', json('POST', { payload })),
  accesos: () => pedir('/api/accesos?limite=30'),
  // Administración (clave del organizador o cuenta de administrador)
  admin: (clave) => ({
    get: (ruta) => pedir(`/api${ruta}`, { headers: clave ? { 'x-admin-token': clave } : {} }),
    enviar: (metodo, ruta, cuerpo) => pedir(`/api${ruta}`, { method: metodo, headers: { 'Content-Type': 'application/json', ...(clave ? { 'x-admin-token': clave } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }),
  }),
  concierge: (eventoId, mensajes, camara) => pedir('/api/concierge/chat', json('POST', { eventoId, sessionId, mensajes, camara })),
};
