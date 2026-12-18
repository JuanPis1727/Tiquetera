import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { cop } from '../lib/estados.js';

const campo = 'rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400';
const fechaHora = (f) => new Date(f).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const ESTADO = { pagada: 'bg-emerald-500/15 text-emerald-300', reembolsada: 'bg-amber-500/15 text-amber-300', pendiente: 'bg-slate-500/20 text-slate-300', cancelada: 'bg-red-500/15 text-red-300' };

function useCarga(fn, dependencias) {
  const [estado, setEstado] = useState({ datos: null, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    fn().then((datos) => vivo && setEstado({ datos, error: null })).catch((e) => vivo && setEstado({ datos: null, error: e.message }));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencias, n]);
  return [estado.datos, estado.error, () => setN((x) => x + 1)];
}

function Tarjeta({ titulo, valor, nota }) {
  return <div className="rounded-xl border border-white/10 bg-slate-900 p-4"><div className="text-xs uppercase tracking-wide text-slate-400">{titulo}</div><div className="mt-1 text-2xl font-semibold">{valor}</div>{nota && <div className="text-xs text-slate-500">{nota}</div>}</div>;
}

/** Pestaña «Ventas»: tablero con los totales de la base, ocupación por evento y las ventas con opción de reembolso. */
export function Ventas({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  const [t, errorT, recargarT] = useCarga(() => admin.get('/metricas/resumen'), [admin]);
  const [filtro, setFiltro] = useState('');
  const [ventas, errorV, recargarV] = useCarga(() => admin.get(`/ventas${filtro ? `?estado=${filtro}` : ''}`), [admin, filtro]);
  const [confirmando, setConfirmando] = useState(null);
  const [aviso, setAviso] = useState(null);

  const reembolsar = async (id) => {
    try { const r = await admin.enviar('POST', `/ventas/${id}/reembolso`); setAviso(`Venta #${id} reembolsada: ${r.puestosLiberados} puesto(s) liberado(s).`); }
    catch (e) { setAviso(e.message); }
    setConfirmando(null); recargarV(); recargarT();
  };
  const maxDia = Math.max(1, ...(t?.porDia ?? []).map((d) => Number(d.ingresos)));
  const x = t?.totales;

  return (
    <section>
      <h2 className="mb-4 text-lg font-semibold">Ventas</h2>
      {(errorT || errorV) && <p role="alert" className="mb-3 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{errorT || errorV}</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tarjeta titulo="Ingresos" valor={x ? cop(Number(x.ingresos)) : '—'} nota={x && `${cop(Number(x.ingresos24h))} en 24 h`} />
        <Tarjeta titulo="Ventas pagadas" valor={x?.ventas ?? '—'} nota={x && `${x.reembolsos} reembolsada(s)`} />
        <Tarjeta titulo="Boletas emitidas" valor={x ? Number(x.emitidos).toLocaleString('es-CO') : '—'} nota={x && `${x.usados} ya ingresaron`} />
        <Tarjeta titulo="Clientes" valor={x?.clientes ?? '—'} nota={x && `${x.cuentas} cuenta(s) registradas`} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-300">Ingresos por día (30 días)</h3>
          {!t?.porDia.length ? <p className="py-6 text-center text-sm text-slate-500">Sin ventas en el periodo.</p> : (
            <div className="flex h-32 items-end gap-1" role="img" aria-label="Ingresos por día">
              {t.porDia.map((d) => <div key={d.dia} title={`${d.dia}: ${cop(Number(d.ingresos))} (${d.ventas} venta/s)`} className="flex-1 rounded-t bg-emerald-500/80 hover:bg-emerald-400" style={{ height: `${Math.max(4, (Number(d.ingresos) / maxDia) * 100)}%` }} />)}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-300">Ocupación por evento</h3>
          <ul className="max-h-40 space-y-2 overflow-y-auto pr-1 text-sm">
            {t?.eventos.map((e) => {
              const pct = e.aforo ? Math.round((e.vendidos / e.aforo) * 100) : 0;
              return <li key={e.id}><div className="flex justify-between gap-2"><span className="truncate">{e.nombre}</span><span className="shrink-0 text-xs text-slate-400">{Number(e.vendidos).toLocaleString('es-CO')} / {Number(e.aforo).toLocaleString('es-CO')} · {cop(Number(e.ingresos))}</span></div>
                <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div></li>;
            })}
            {t && !t.eventos.length && <li className="text-slate-500">Sin eventos recientes.</li>}
          </ul>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 className="flex-1 text-sm font-semibold text-slate-300">Últimas ventas</h3>
        <select aria-label="Estado de la venta" value={filtro} onChange={(e) => setFiltro(e.target.value)} className={campo}>
          <option value="">Todas</option><option value="pagada">Pagadas</option><option value="reembolsada">Reembolsadas</option>
        </select>
      </div>
      {aviso && <p role="status" className="mb-3 rounded-lg bg-white/10 p-3 text-sm">{aviso}</p>}
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-4 py-2">#</th><th className="px-4 py-2">Cliente</th><th className="px-4 py-2">Evento</th><th className="px-4 py-2 text-right">Boletas</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Estado</th><th className="px-4 py-2">Fecha</th><th className="px-4 py-2" /></tr></thead>
          <tbody className="divide-y divide-white/5">
            {!ventas && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Cargando…</td></tr>}
            {ventas?.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">No hay ventas.</td></tr>}
            {ventas?.map((v) => (
              <tr key={v.id} className="hover:bg-white/5">
                <td className="px-4 py-2 text-slate-400">{v.id}</td>
                <td className="px-4 py-2"><div className="font-medium">{v.cliente}</div><div className="text-xs text-slate-400">{v.email}</div></td>
                <td className="px-4 py-2 text-slate-300">{v.evento ?? '—'}</td>
                <td className="px-4 py-2 text-right">{v.boletos}</td>
                <td className="px-4 py-2 text-right">{cop(Number(v.total))}</td>
                <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO[v.estado]}`}>{v.estado}</span></td>
                <td className="px-4 py-2 text-slate-300">{fechaHora(v.fecha)}</td>
                <td className="px-4 py-2 text-right">
                  {v.estado === 'pagada' && (confirmando === v.id
                    ? <span className="inline-flex items-center gap-2 text-xs">¿Reembolsar?
                        <button type="button" onClick={() => reembolsar(v.id)} className="rounded bg-red-500/80 px-2 py-1 font-semibold hover:bg-red-500">Sí</button>
                        <button type="button" onClick={() => setConfirmando(null)} className="rounded bg-white/10 px-2 py-1 hover:bg-white/20">No</button></span>
                    : <button type="button" onClick={() => setConfirmando(v.id)} className="text-xs text-slate-400 hover:text-red-300">Reembolsar</button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const ROLES = ['cliente', 'admin', 'operador', 'vendedor', 'portero'];

/** Pestaña «Configuración»: cuentas y roles, y el personal del evento. */
export function Configuracion({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  const [cuentas, errorC, recargarC] = useCarga(() => admin.get('/usuarios'), [admin]);
  const [personal, errorP, recargarP] = useCarga(() => admin.get('/personal'), [admin]);
  const [aviso, setAviso] = useState(null);
  const [nuevo, setNuevo] = useState({ nombre: '', email: '', clave: '', rol: 'portero' });
  const [persona, setPersona] = useState({ nombre: '', documento: '', cargo: '', tarifaHora: '' });

  const hacer = useCallback(async (fn, ok, despues) => {
    try { await fn(); setAviso(ok); despues(); } catch (e) { setAviso(e.detalle?.[0]?.msg ?? e.message); }
  }, []);

  return (
    <section className="space-y-8">
      {(errorC || errorP) && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{errorC || errorP}</p>}
      {aviso && <p role="status" className="rounded-lg bg-white/10 p-3 text-sm">{aviso}</p>}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Cuentas y roles</h2>
        <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); hacer(() => admin.enviar('POST', '/usuarios', nuevo), 'Cuenta creada.', () => { setNuevo({ ...nuevo, nombre: '', email: '', clave: '' }); recargarC(); }); }}>
          <input required placeholder="Nombre" aria-label="Nombre" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} className={`${campo} w-44`} />
          <input required type="email" placeholder="Correo" aria-label="Correo" value={nuevo.email} onChange={(e) => setNuevo({ ...nuevo, email: e.target.value })} className={`${campo} w-56`} />
          <input required type="password" minLength={8} placeholder="Clave (mín. 8)" aria-label="Clave" value={nuevo.clave} onChange={(e) => setNuevo({ ...nuevo, clave: e.target.value })} className={`${campo} w-40`} />
          <select aria-label="Rol" value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value })} className={campo}>{ROLES.filter((r) => r !== 'cliente').map((r) => <option key={r}>{r}</option>)}</select>
          <button className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">Crear cuenta de personal</button>
        </form>
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-4 py-2">Nombre</th><th className="px-4 py-2">Correo</th><th className="px-4 py-2">Rol</th><th className="px-4 py-2">Activa</th><th className="px-4 py-2">Creada</th></tr></thead>
            <tbody className="divide-y divide-white/5">
              {!cuentas && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Cargando…</td></tr>}
              {cuentas?.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Aún no hay cuentas.</td></tr>}
              {cuentas?.map((u) => (
                <tr key={u.id} className="hover:bg-white/5">
                  <td className="px-4 py-2 font-medium">{u.nombre}{u.conGoogle ? <span className="ml-2 rounded bg-white/10 px-1.5 text-[10px] text-slate-300">Google</span> : null}</td>
                  <td className="px-4 py-2 text-slate-300">{u.email}</td>
                  <td className="px-4 py-2"><select aria-label={`Rol de ${u.nombre}`} value={u.rol} onChange={(e) => hacer(() => admin.enviar('PATCH', `/usuarios/${u.id}`, { rol: e.target.value }), 'Rol actualizado.', recargarC)} className={`${campo} py-1`}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
                  <td className="px-4 py-2"><input type="checkbox" aria-label={`Cuenta activa de ${u.nombre}`} checked={!!u.activo} onChange={(e) => hacer(() => admin.enviar('PATCH', `/usuarios/${u.id}`, { activo: e.target.checked }), e.target.checked ? 'Cuenta activada.' : 'Cuenta desactivada.', recargarC)} /></td>
                  <td className="px-4 py-2 text-slate-400">{fechaHora(u.creadoEn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Personal de eventos</h2>
        <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); hacer(() => admin.enviar('POST', '/personal', { ...persona, tarifaHora: Number(persona.tarifaHora) }), 'Persona agregada.', () => { setPersona({ nombre: '', documento: '', cargo: '', tarifaHora: '' }); recargarP(); }); }}>
          <input required placeholder="Nombre" aria-label="Nombre de la persona" value={persona.nombre} onChange={(e) => setPersona({ ...persona, nombre: e.target.value })} className={`${campo} w-44`} />
          <input required placeholder="Documento" aria-label="Documento" value={persona.documento} onChange={(e) => setPersona({ ...persona, documento: e.target.value })} className={`${campo} w-36`} />
          <input required placeholder="Cargo" aria-label="Cargo" value={persona.cargo} onChange={(e) => setPersona({ ...persona, cargo: e.target.value })} className={`${campo} w-36`} />
          <input required type="number" min="0" placeholder="Tarifa por hora" aria-label="Tarifa por hora" value={persona.tarifaHora} onChange={(e) => setPersona({ ...persona, tarifaHora: e.target.value })} className={`${campo} w-36`} />
          <button className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">Agregar</button>
        </form>
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-4 py-2">Nombre</th><th className="px-4 py-2">Documento</th><th className="px-4 py-2">Cargo</th><th className="px-4 py-2 text-right">Tarifa/hora</th><th className="px-4 py-2">Activo</th></tr></thead>
            <tbody className="divide-y divide-white/5">
              {personal?.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Aún no hay personal registrado.</td></tr>}
              {personal?.map((p) => (
                <tr key={p.id} className="hover:bg-white/5">
                  <td className="px-4 py-2 font-medium">{p.nombre}</td><td className="px-4 py-2 text-slate-300">{p.documento}</td><td className="px-4 py-2 text-slate-300">{p.cargo}</td>
                  <td className="px-4 py-2 text-right">{cop(Number(p.tarifaHora))}</td>
                  <td className="px-4 py-2"><input type="checkbox" aria-label={`${p.nombre} activo`} checked={!!p.activo} onChange={(e) => hacer(() => admin.enviar('PATCH', `/personal/${p.id}`, { activo: e.target.checked }), 'Personal actualizado.', recargarP)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
