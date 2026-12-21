import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import CreadorEvento from './CreadorEvento.jsx';
import { useSesion } from '../lib/sesion.js';
import { Ventas } from './PanelGestion.jsx';
import { Clientes, Cuentas, Personal, Recintos, Reportes } from './panel/Secciones.jsx';
import { Modal, botonPrimario, botonSecundario, campoLleno } from '../components/panel/Ui.jsx';
import { FOTO_MAX, FOTO_TIPOS } from '../components/evento/SelectorFoto.jsx';

const CLAVE_KEY = 'tiquetera.claveAdmin';
const PESTANAS = [
  { id: 'eventos', titulo: 'Eventos' },
  { id: 'recintos', titulo: 'Recintos' },
  { id: 'ventas', titulo: 'Ventas' },
  { id: 'clientes', titulo: 'Clientes' },
  { id: 'personal', titulo: 'Personal' },
  { id: 'cuentas', titulo: 'Cuentas' },
  { id: 'reportes', titulo: 'Reportes' },
];
const campo = 'w-full rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400';
const ESTADO_EVENTO = { publicado: 'bg-emerald-500/15 text-emerald-300', borrador: 'bg-slate-500/20 text-slate-300', agotado: 'bg-amber-500/15 text-amber-300', finalizado: 'bg-blue-500/15 text-blue-300', cancelado: 'bg-red-500/15 text-red-300' };
const TIPO = { PERSONALIZADO: 'Concierto', FUTBOL_360: 'Fútbol', CONCIERTO_SUR: 'Concierto', CONCIERTO_NORTE: 'Concierto', CONCIERTO_CENTRO: 'Concierto' };
const fecha = (f) => new Date(f).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

/** Panel del organizador: pestañas para gestionar eventos, recintos y (próximamente) ventas y configuración. */
export default function Panel() {
  const [claveGuardada, setClave] = useState(() => sessionStorage.getItem(CLAVE_KEY));
  // Una cuenta de administrador con sesión iniciada entra sin la clave del organizador (el servidor valida su rol)
  const esAdmin = useSesion()?.usuario.rol === 'admin';
  const clave = claveGuardada ?? (esAdmin ? '' : null);
  const [pestana, setPestana] = useState('eventos');
  const [creando, setCreando] = useState(false);
  const [version, setVersion] = useState(0);

  const salir = () => { sessionStorage.removeItem(CLAVE_KEY); setClave(null); };

  if (clave === null) return <Acceso onEntrar={(c) => { sessionStorage.setItem(CLAVE_KEY, c); setClave(c); }} />;
  if (creando) {
    return <CreadorEvento clave={clave} onCerrar={() => setCreando(false)} onCreado={() => { setCreando(false); setPestana('eventos'); setVersion((v) => v + 1); }} />;
  }

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center gap-4 border-b border-white/10 bg-slate-900 px-5 py-3">
        <h1 className="text-base font-semibold">Panel del organizador</h1>
        <nav className="sin-barra order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:w-auto lg:flex-1" aria-label="Secciones">
          {PESTANAS.map((p) => (
            <button key={p.id} type="button" onClick={() => setPestana(p.id)} aria-current={pestana === p.id ? 'page' : undefined}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${pestana === p.id ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-300 hover:bg-white/10'}`}>
              {p.titulo}{p.pronto && <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">pronto</span>}
            </button>
          ))}
        </nav>
        <a href="#/" className="text-sm text-slate-300 hover:text-white">Ver tienda</a>
        <button type="button" onClick={salir} className="text-sm text-slate-400 hover:text-white">Salir</button>
      </header>
      <main className="flex-1 overflow-y-auto p-5">
        {pestana === 'eventos' && <Eventos clave={clave} version={version} onNuevo={() => setCreando(true)} onClaveInvalida={salir} />}
        {pestana === 'recintos' && <Recintos clave={clave} />}
        {pestana === 'ventas' && <Ventas clave={clave} />}
        {pestana === 'clientes' && <Clientes clave={clave} />}
        {pestana === 'personal' && <Personal clave={clave} />}
        {pestana === 'cuentas' && <Cuentas clave={clave} />}
        {pestana === 'reportes' && <Reportes clave={clave} />}
        {PESTANAS.find((p) => p.id === pestana)?.pronto && (
          <div className="grid h-64 place-items-center rounded-2xl border border-dashed border-white/10 text-center text-slate-400">
            <div><div className="text-lg font-medium text-slate-200">{PESTANAS.find((p) => p.id === pestana).titulo}</div><p className="mt-1 text-sm">Esta sección se construye en la siguiente fase.</p></div>
          </div>
        )}
      </main>
    </div>
  );
}

function Acceso({ onEntrar }) {
  const [valor, setValor] = useState('');
  const [error, setError] = useState(null);
  const [probando, setProbando] = useState(false);
  const entrar = async (e) => {
    e.preventDefault();
    setProbando(true); setError(null);
    try { await api.adminEventos(valor); onEntrar(valor); }
    catch (err) { setError(err.status === 401 || err.status === 403 ? 'Clave incorrecta o acceso no habilitado.' : err.message); }
    finally { setProbando(false); }
  };
  return (
    <div className="grid h-full place-items-center bg-slate-950 p-6">
      <form onSubmit={entrar} className="w-80 space-y-3 rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <h1 className="text-lg font-semibold">Panel del organizador</h1>
        <label htmlFor="clave-admin" className="block text-xs font-medium uppercase tracking-wide text-slate-400">Clave de administrador</label>
        <input id="clave-admin" type="password" autoComplete="off" autoFocus className={campo} value={valor} onChange={(e) => setValor(e.target.value)} />
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={probando} className="w-full rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60">{probando ? 'Verificando…' : 'Entrar'}</button>
        <a href="#/" className="block text-center text-xs text-slate-400 hover:text-white">Volver a la tienda</a>
      </form>
    </div>
  );
}

function Eventos({ clave, version, onNuevo, onClaveInvalida }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);
  const [borrando, setBorrando] = useState(null); // id pendiente de confirmar
  const [editando, setEditando] = useState(null); // evento en edición
  const [n, setN] = useState(0);

  useEffect(() => {
    let vivo = true;
    api.adminEventos(clave).then((l) => vivo && (setLista(l), setError(null)))
      .catch((e) => { if (!vivo) return; if (e.status === 401 || e.status === 403) onClaveInvalida(); else setError(e.message); });
    return () => { vivo = false; };
  }, [clave, version, n, onClaveInvalida]);

  const cambiarFoto = async (id, ev) => {
    const f = ev.target.files?.[0]; ev.target.value = '';
    if (!f) return;
    if (!FOTO_TIPOS.includes(f.type) || f.size > FOTO_MAX) { setError('La foto debe ser JPG, PNG o WebP de máximo 4 MB.'); return; }
    try { await api.subirImagen(id, f, clave); setN((x) => x + 1); } catch (err) { setError(err.message); }
  };
  const eliminar = useCallback(async (id) => {
    try { await api.eliminarEvento(id, clave); setBorrando(null); setN((x) => x + 1); }
    catch (e) { setError(e.status === 409 ? 'No se puede eliminar: el evento ya tiene boletos vendidos.' : e.message); setBorrando(null); }
  }, [clave]);

  const totales = (lista ?? []).reduce((t, e) => ({ vendidos: t.vendidos + e.vendidos, reservados: t.reservados + e.reservados }), { vendidos: 0, reservados: 0 });
  const proximos = (lista ?? []).filter((e) => new Date(e.fechaInicio) > new Date()).length;

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-lg font-semibold">Eventos</h2>
        <button type="button" onClick={onNuevo} className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400">+ Nuevo evento</button>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[['Eventos', lista?.length ?? '—'], ['Próximos', lista ? proximos : '—'], ['Boletos vendidos', lista ? totales.vendidos.toLocaleString('es-CO') : '—'], ['Reservas activas', lista ? totales.reservados.toLocaleString('es-CO') : '—']].map(([t, v]) => (
          <div key={t} className="rounded-xl border border-white/10 bg-slate-900 p-4"><div className="text-xs uppercase tracking-wide text-slate-400">{t}</div><div className="mt-1 text-2xl font-semibold">{v}</div></div>
        ))}
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="tabla-movil w-full text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
            <tr><th className="px-4 py-2">Evento</th><th className="px-4 py-2">Recinto</th><th className="px-4 py-2">Fecha</th><th className="px-4 py-2">Tipo</th><th className="px-4 py-2">Estado</th><th className="px-4 py-2 text-right">Ocupación</th><th className="px-4 py-2" /></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {!lista && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Cargando…</td></tr>}
            {lista?.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400">Aún no hay eventos. Crea el primero con «+ Nuevo evento».</td></tr>}
            {lista?.map((e) => {
              const pct = e.aforo ? Math.round((e.vendidos / e.aforo) * 100) : 0;
              return (
                <tr key={e.id} className="hover:bg-white/5">
                  <td data-label="Evento" className="px-4 py-2.5 font-medium">
                    <div className="flex items-center gap-3">
                      <label className="group relative block h-10 w-16 shrink-0 cursor-pointer overflow-hidden rounded-md border border-white/10 bg-white/5" title="Cambiar la foto de la cartelera">
                        {e.imagenUrl ? <img src={e.imagenUrl} alt={`Foto de ${e.nombre}`} className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-[10px] text-slate-400">+ foto</span>}
                        <input type="file" accept={FOTO_TIPOS.join(',')} className="sr-only" aria-label={`Foto de ${e.nombre}`} onChange={(ev) => cambiarFoto(e.id, ev)} />
                      </label>
                      <span>{e.nombre}</span>
                    </div>
                  </td>
                  <td data-label="Recinto" className="px-4 py-2.5 text-slate-300">{e.recinto} · {e.ciudad}</td>
                  <td data-label="Fecha" className="px-4 py-2.5 text-slate-300">{fecha(e.fechaInicio)}</td>
                  <td data-label="Tipo" className="px-4 py-2.5 text-slate-300">{TIPO[e.tipoEscenario] ?? e.tipoEscenario}</td>
                  <td data-label="Estado" className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO_EVENTO[e.estado] ?? ''}`}>{e.estado}</span></td>
                  <td data-label="Ocupación" className="px-4 py-2.5 text-right text-slate-300">{e.vendidos.toLocaleString('es-CO')} / {e.aforo.toLocaleString('es-CO')} <span className="text-slate-500">({pct}%)</span></td>
                  <td className="px-4 py-2.5 text-right">
                    {borrando === e.id ? (
                      <span className="inline-flex items-center gap-2 text-xs">¿Eliminar?
                        <button type="button" onClick={() => eliminar(e.id)} className="rounded bg-red-500/80 px-2 py-1 font-semibold hover:bg-red-500">Sí</button>
                        <button type="button" onClick={() => setBorrando(null)} className="rounded bg-white/10 px-2 py-1 hover:bg-white/20">No</button>
                      </span>
                    ) : (<>
                      <button type="button" onClick={() => setEditando(e)} className="mr-3 text-xs text-emerald-300 hover:underline">Editar</button>
                      <button type="button" onClick={() => setBorrando(e.id)} className="text-xs text-slate-400 hover:text-red-300">Eliminar</button>
                    </>)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editando && <EditarEvento evento={editando} clave={clave} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); setN((x) => x + 1); }} />}
    </section>
  );
}

const aLocal = (f) => new Date(f).toISOString().slice(0, 16); // la hora se guarda como hora local del recinto: se muestra tal cual

/** Edita nombre, fecha, estado y descripción de un evento (el recinto, la tarima y los precios no cambian). */
function EditarEvento({ evento, clave, onCerrar, onGuardado }) {
  const [v, setV] = useState({ nombre: evento.nombre, fecha: aLocal(evento.fechaInicio), estado: evento.estado, descripcion: evento.descripcion ?? '' });
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (e) => {
    e.preventDefault(); setOcupado(true); setError(null);
    try {
      await api.admin(clave).enviar('PATCH', `/eventos/${evento.id}`, { nombre: v.nombre.trim(), fechaInicio: new Date(v.fecha).toISOString(), estado: v.estado, descripcion: v.descripcion.trim() || null });
      onGuardado();
    } catch (err) { setError(err.detalle?.[0]?.msg ? `${err.message}: ${err.detalle[0].msg}` : err.message); setOcupado(false); }
  };
  const etiqueta = 'mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400';
  return (
    <Modal titulo="Editar evento" onCerrar={onCerrar}>
      <form onSubmit={enviar} className="space-y-3">
        <div><label htmlFor="ed-nombre" className={etiqueta}>Nombre *</label><input id="ed-nombre" required minLength={3} maxLength={200} className={campoLleno} value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="ed-fecha" className={etiqueta}>Fecha y hora *</label><input id="ed-fecha" type="datetime-local" required className={campoLleno} value={v.fecha} onChange={(e) => setV({ ...v, fecha: e.target.value })} /></div>
          <div><label htmlFor="ed-estado" className={etiqueta}>Estado</label>
            <select id="ed-estado" className={campoLleno} value={v.estado} onChange={(e) => setV({ ...v, estado: e.target.value })}>{['borrador', 'publicado', 'agotado', 'finalizado', 'cancelado'].map((x) => <option key={x}>{x}</option>)}</select></div>
        </div>
        <p className="text-[11px] text-slate-500">Solo los eventos «publicado» salen en la cartelera. El recinto, la tarima y los precios no se cambian aquí.</p>
        <div><label htmlFor="ed-desc" className={etiqueta}>Descripción</label><textarea id="ed-desc" rows={3} maxLength={1000} className={campoLleno} value={v.descripcion} onChange={(e) => setV({ ...v, descripcion: e.target.value })} /></div>
        {error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onCerrar} className={botonSecundario}>Cancelar</button><button disabled={ocupado} className={botonPrimario}>{ocupado ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Modal>
  );
}
