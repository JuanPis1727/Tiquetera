// Correos transaccionales con Resend (https://resend.com) por su API web: no necesita ninguna dependencia.
// Sin RESEND_API_KEY el correo no sale: queda escrito en la consola (útil en desarrollo) y la función devuelve { simulado: true }.
const APP_URL = () => (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
const DESDE = () => process.env.EMAIL_FROM || 'JIZPass <onboarding@resend.dev>';
const activo = () => !!process.env.RESEND_API_KEY;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fechaLarga = (f) => new Date(f).toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' });
const cop = (n) => `$ ${Math.round(Number(n)).toLocaleString('es-CO')}`;

/** Marco común de todos los correos (colores de la marca, ancho móvil). */
function plantilla({ titulo, intro, cuerpo = '', boton, pie }) {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0b0f19;padding:18px 24px"><span style="font-size:22px;font-weight:800;color:#fff">JIZ</span><span style="font-size:22px;font-weight:500;color:#10b981">Pass</span></td></tr>
<tr><td style="padding:28px 24px">
<h1 style="margin:0 0 12px;font-size:22px">${esc(titulo)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#334155">${intro}</p>
${cuerpo}
${boton ? `<p style="margin:24px 0 0"><a href="${esc(boton.url)}" style="display:inline-block;background:#10b981;color:#052e1f;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px">${esc(boton.texto)}</a></p>
<p style="margin:14px 0 0;font-size:12px;color:#64748b">Si el botón no funciona, copia este enlace en tu navegador:<br><span style="word-break:break-all">${esc(boton.url)}</span></p>` : ''}
</td></tr>
<tr><td style="padding:16px 24px;background:#f8fafc;font-size:12px;color:#64748b">${pie ?? 'Recibes este correo porque tienes una cuenta en JIZPass.'}</td></tr>
</table></td></tr></table></body></html>`;
}

async function enviar({ para, asunto, html }) {
  if (!activo()) {
    console.log(`[correo simulado] Para: ${para} · Asunto: ${asunto}\n${html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400)}`);
    return { simulado: true };
  }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: DESDE(), to: [para], subject: asunto, html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Resend respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return { id: (await r.json()).id };
}

/** Los correos nunca deben romper un flujo (compra, registro): un fallo se registra y se sigue. */
const enSegundoPlano = (promesa, etiqueta) => promesa.catch((e) => console.error(`[correo] ${etiqueta}:`, e.message));

const plantillas = {
  verificar: ({ nombre, token }) => ({
    asunto: 'Confirma tu correo en JIZPass',
    html: plantilla({ titulo: `Hola, ${esc(nombre)}`, intro: 'Confirma tu correo para poder comprar boletas. El enlace vale 48 horas.', boton: { texto: 'Confirmar mi correo', url: `${APP_URL()}/#/verificar?token=${token}` } }),
  }),
  restablecer: ({ nombre, token }) => ({
    asunto: 'Restablece tu clave de JIZPass',
    html: plantilla({ titulo: 'Restablecer tu clave', intro: `Hola, ${esc(nombre)}. Recibimos una solicitud para cambiar tu clave. El enlace vale 1 hora y solo se puede usar una vez.`,
      boton: { texto: 'Elegir una clave nueva', url: `${APP_URL()}/#/restablecer?token=${token}` }, pie: 'Si no fuiste tú, ignora este correo: tu clave no cambia.' }),
  }),
  compra: ({ nombre, ventaId, total, boletos }) => ({
    asunto: `Tus boletas de JIZPass · venta #${ventaId}`,
    html: plantilla({
      titulo: '¡Compra confirmada!', intro: `Hola, ${esc(nombre)}. Recibimos tu pago de <b>${cop(total)}</b>. Tus boletas ya están en tu cuenta.`,
      cuerpo: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e2e8f0">${boletos.map((b) => `<tr><td style="padding:12px 0;border-bottom:1px solid #e2e8f0;font-size:14px"><b>${esc(b.evento.nombre)}</b><br><span style="color:#475569">${esc(fechaLarga(b.evento.fechaInicio))} · ${esc(b.evento.recinto)}, ${esc(b.evento.ciudad)}</span><br><span style="color:#0f172a">${esc(b.lugar)}</span></td></tr>`).join('')}</table>
<p style="margin:16px 0 0;font-size:13px;color:#475569">Muestra el código QR desde «Mis boletas»: se renueva cada 30 segundos, así que una captura de pantalla no sirve.</p>`,
      boton: { texto: 'Ver mis boletas', url: `${APP_URL()}/#/boletos` },
    }),
  }),
  reembolso: ({ nombre, ventaId, monto, boletos, total }) => ({
    asunto: `Reembolso de tu venta #${ventaId}`,
    html: plantilla({
      titulo: 'Reembolso registrado',
      intro: `Hola, ${esc(nombre)}. Registramos un reembolso de <b>${cop(monto)}</b> de tu venta #${ventaId}${total ? ' (venta completa)' : ''}. Las boletas devueltas dejan de ser válidas.`,
      cuerpo: boletos.length ? `<ul style="margin:0;padding-left:18px;font-size:14px;color:#334155">${boletos.map((b) => `<li>${esc(b.evento.nombre)} · ${esc(b.lugar)}</li>`).join('')}</ul>` : '',
      pie: 'El dinero vuelve al medio de pago original; según tu banco puede tardar unos días hábiles.',
    }),
  }),
};

/** Envía una plantilla sin esperar el resultado. */
function notificar(nombrePlantilla, para, datos) {
  const { asunto, html } = plantillas[nombrePlantilla](datos);
  return enSegundoPlano(enviar({ para, asunto, html }), nombrePlantilla);
}

module.exports = { activo, enviar, notificar, plantillas, plantilla };
