import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { cop } from '../lib/estados.js';
import { Modal } from '../components/panel/Ui.jsx';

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
  const [detalle, setDetalle] = useState(null);   // venta abierta en el detalle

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
        <table className="tabla-movil w-full text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-4 py-2">#</th><th className="px-4 py-2">Cliente</th><th className="px-4 py-2">Evento</th><th className="px-4 py-2 text-right">Boletas</th><th className="px-4 py-2 text-right">Total</th><th className="px-4 py-2">Estado</th><th className="px-4 py-2">Fecha</th><th className="px-4 py-2" /></tr></thead>
          <tbody className="divide-y divide-white/5">
            {!ventas && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Cargando…</td></tr>}
            {ventas?.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">No hay ventas.</td></tr>}
            {ventas?.map((v) => (
              <tr key={v.id} className="hover:bg-white/5">
                <td data-label="#" className="px-4 py-2 text-slate-400">{v.id}</td>
                <td data-label="Cliente" className="px-4 py-2"><div className="font-medium">{v.cliente}</div><div className="text-xs text-slate-400">{v.email}</div></td>
                <td data-label="Evento" className="px-4 py-2 text-slate-300">{v.evento ?? '—'}</td>
                <td data-label="Boletas" className="px-4 py-2 text-right">{v.boletos}</td>
                <td data-label="Total" className="px-4 py-2 text-right">{cop(Number(v.total))}</td>
                <td data-label="Estado" className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO[v.estado]}`}>{v.estado}</span></td>
                <td data-label="Fecha" className="px-4 py-2 text-slate-300">{fechaHora(v.fecha)}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <button type="button" onClick={() => setDetalle(v.id)} className="mr-3 text-xs text-emerald-300 hover:underline">Detalle</button>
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
      {detalle && <DetalleVenta id={detalle} admin={admin} onCerrar={() => setDetalle(null)} />}
    </section>
  );
}

function DetalleVenta({ id, admin, onCerrar }) {
  const [v, error] = useCarga(() => admin.get(`/ventas/${id}`), [admin, id]);
  const dato = (t, x) => <div><dt className="text-[11px] uppercase tracking-wide text-slate-400">{t}</dt><dd className="text-sm">{x || '—'}</dd></div>;
  return (
    <Modal titulo={`Venta #${id}`} onCerrar={onCerrar} ancho="max-w-2xl">
      {error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
      {!v && !error && <p className="text-slate-400">Cargando…</p>}
      {v && (<>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {dato('Cliente', v.cliente)}{dato('Correo', v.email)}{dato('Teléfono', v.telefono)}{dato('Cuenta', v.cuenta)}
          {dato('Estado', <span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO[v.estado]}`}>{v.estado}</span>)}{dato('Fecha', fechaHora(v.fecha))}{dato('Total', cop(Number(v.total)))}
        </dl>
        <h4 className="mb-2 mt-5 text-sm font-semibold text-slate-300">Pagos</h4>
        <ul className="space-y-1 text-sm">
          {v.pagos.map((p) => <li key={p.id} className="flex justify-between rounded-lg bg-white/5 px-3 py-2"><span>{p.marca} ····{p.ultimos4}</span><span>{cop(Number(p.monto))} · {p.estado}</span></li>)}
          {!v.pagos.length && <li className="text-slate-400">Sin pagos registrados.</li>}
        </ul>
        <h4 className="mb-2 mt-5 text-sm font-semibold text-slate-300">Boletas ({v.boletos.length})</h4>
        <ul className="space-y-1 text-sm">
          {v.boletos.map((b) => <li key={b.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white/5 px-3 py-2"><span><span className="font-medium">{b.evento.nombre}</span> · {b.lugar}</span><span className="text-slate-400">{cop(b.precio)} · {b.estado}</span></li>)}
        </ul>
      </>)}
    </Modal>
  );
}
