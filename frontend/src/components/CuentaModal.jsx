import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { cerrarLogin, entrar, salir, useDialogoLogin, useSesion } from '../lib/sesion.js';

const campo = 'w-full rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400';

/** Ventana de ingreso y registro. Se abre desde cualquier parte con abrirLogin(); «Entrar con Google» aparece solo si el servidor tiene GOOGLE_CLIENT_ID. */
export default function CuentaModal() {
  const dialogo = useDialogoLogin();
  if (!dialogo) return null;
  return <Formulario mensaje={dialogo.mensaje} />;
}

function Formulario({ mensaje }) {
  const [modo, setModo] = useState('login');
  const [form, setForm] = useState({ nombre: '', email: '', clave: '' });
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [googleId, setGoogleId] = useState(null);
  const botonGoogle = useRef(null);

  useEffect(() => { api.authConfig().then((c) => setGoogleId(c.googleClientId)).catch(() => {}); }, []);
  useEffect(() => {
    const alTecla = (e) => e.key === 'Escape' && cerrarLogin();
    window.addEventListener('keydown', alTecla);
    return () => window.removeEventListener('keydown', alTecla);
  }, []);

  // Botón oficial de Google (Google Identity Services): entrega un ID token que el servidor valida
  useEffect(() => {
    if (!googleId || !botonGoogle.current) return undefined;
    let vivo = true;
    const pintar = () => {
      if (!vivo || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleId,
        callback: async ({ credential }) => { try { entrar(await api.google(credential)); } catch (e) { setError(e.message); } },
      });
      window.google.accounts.id.renderButton(botonGoogle.current, { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', width: 280 });
    };
    if (window.google?.accounts?.id) pintar();
    else {
      const sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = pintar;
      document.head.appendChild(sc);
    }
    return () => { vivo = false; };
  }, [googleId]);

  const enviar = async (e) => {
    e.preventDefault(); setEnviando(true); setError(null);
    try {
      entrar(modo === 'login' ? await api.login({ email: form.email, clave: form.clave }) : await api.registro(form));
    } catch (err) {
      setError(err.detalle?.[0]?.msg ?? err.message);
    } finally { setEnviando(false); }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && cerrarLogin()}>
      <form onSubmit={enviar} role="dialog" aria-modal="true" aria-label="Cuenta" className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="flex rounded-lg bg-slate-800 p-1 text-sm" role="tablist">
          {[['login', 'Iniciar sesión'], ['registro', 'Crear cuenta']].map(([id, t]) => (
            <button key={id} type="button" role="tab" aria-selected={modo === id} onClick={() => { setModo(id); setError(null); }}
              className={`flex-1 rounded-md py-1.5 font-medium ${modo === id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'}`}>{t}</button>
          ))}
        </div>
        {mensaje && <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-xs text-amber-200">{mensaje}</p>}
        {modo === 'registro' && <input required minLength={2} autoComplete="name" placeholder="Tu nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={campo} />}
        <input required type="email" autoComplete="email" placeholder="Correo" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={campo} />
        <input required type="password" minLength={modo === 'registro' ? 8 : 1} autoComplete={modo === 'login' ? 'current-password' : 'new-password'}
          placeholder={modo === 'registro' ? 'Clave (mínimo 8 caracteres)' : 'Clave'} value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} className={campo} />
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button disabled={enviando} className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60">
          {enviando ? 'Un momento…' : modo === 'login' ? 'Entrar' : 'Crear mi cuenta'}
        </button>
        {!googleId && (<>
          <div className="flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-white/10" />o<span className="h-px flex-1 bg-white/10" /></div>
          <button type="button" onClick={() => setError('El inicio con Google aún no está activado en este servidor: falta configurar GOOGLE_CLIENT_ID.')}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100">
            <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.9 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
            Continuar con Google</button>
        </>)}
        {googleId && (<>
          <div className="flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-white/10" />o<span className="h-px flex-1 bg-white/10" /></div>
          <div ref={botonGoogle} className="flex justify-center" />
        </>)}
        <button type="button" onClick={cerrarLogin} className="w-full text-xs text-slate-400 hover:text-white">Seguir navegando sin cuenta</button>
      </form>
    </div>
  );
}

/** Botón de cuenta para los encabezados: «Ingresar» o el nombre con acceso a boletas, puerta y panel. */
export function BotonCuenta({ onIngresar }) {
  const s = useSesion();
  const [abierto, setAbierto] = useState(false);
  if (!s) return <button type="button" onClick={onIngresar} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400">Ingresar</button>;
  const u = s.usuario;
  const item = 'block rounded-lg px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/10';
  return (
    <div className="relative">
      <button type="button" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)} className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-800/90 px-3 py-1.5 text-sm hover:bg-slate-700">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-xs font-bold text-slate-950">{u.nombre.slice(0, 1).toUpperCase()}</span>
        <span className="max-w-[9rem] truncate">{u.nombre}</span>
      </button>
      {abierto && (
        <div className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-white/10 bg-slate-900 p-1.5 shadow-xl" onClick={() => setAbierto(false)}>
          <div className="px-3 py-1.5 text-xs text-slate-400">{u.email}<br />Rol: {u.rol}</div>
          <a href="#/boletos" className={item}>Mis boletas</a>
          {['admin', 'operador', 'portero'].includes(u.rol) && <a href="#/acceso" className={item}>Puerta (validar QR)</a>}
          {u.rol === 'admin' && <a href="#/admin" className={item}>Panel del organizador</a>}
          <button type="button" onClick={salir} className={`${item} w-full text-slate-400`}>Cerrar sesión</button>
        </div>
      )}
    </div>
  );
}
