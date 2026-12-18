import { useSyncExternalStore } from 'react';

// Sesión de la cuenta: se guarda en este navegador (el token vence a los 7 días y el servidor lo revalida en cada llamada).
const KEY = 'tiquetera.sesion';
const leer = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
let sesion = leer();
let dialogo = null;                       // null = cerrado; { mensaje } = pidiendo iniciar sesión
const oyentes = new Set();
const avisar = () => oyentes.forEach((f) => f());
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };

export const tokenActual = () => sesion?.token ?? null;
export function entrar(r) { sesion = { token: r.token, usuario: r.usuario }; localStorage.setItem(KEY, JSON.stringify(sesion)); dialogo = null; avisar(); }
export function salir() { sesion = null; localStorage.removeItem(KEY); avisar(); }
export function abrirLogin(mensaje = null) { dialogo = { mensaje }; avisar(); }
export function cerrarLogin() { dialogo = null; avisar(); }
export const useSesion = () => useSyncExternalStore(suscribir, () => sesion);
export const useDialogoLogin = () => useSyncExternalStore(suscribir, () => dialogo);
export const esPersonal = (u) => !!u && ['admin', 'operador', 'portero'].includes(u.rol);
