import { useMemo, useState } from 'react';
import Crud from '../../components/panel/Crud.jsx';
import { Aviso, botonPrimario, campoLleno, entrada, useAviso, useCarga } from '../../components/panel/Ui.jsx';
import { api } from '../../api.js';
import { PAISES, ciudadesDe, departamentosDe } from '../../lib/geografia.js';
import { cop } from '../../lib/estados.js';

const fechaHora = (f) => (f ? new Date(f).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const nulo = (t) => { const x = String(t ?? '').trim(); return x === '' ? null : x; };
const insignia = (texto, clase) => <span className={`rounded-full px-2 py-0.5 text-xs ${clase}`}>{texto}</span>;
const VERDE = 'bg-emerald-500/15 text-emerald-300', GRIS = 'bg-slate-500/20 text-slate-300', AMBAR = 'bg-amber-500/15 text-amber-300', ROJO = 'bg-red-500/15 text-red-300';

// ── Recintos ───────────────────────────────────────────────────────────────────────────────────
export function Recintos({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  return (
    <Crud titulo="Recintos" nombreUno="recinto" descripcion="Los recintos nuevos quedan «con modelo 3D pendiente»: el modelo se agrega con el importador."
      cargar={() => api.recintos()} deps={[admin]}
      columnas={[
        { t: 'Recinto', v: (r) => <span className="font-medium">{r.nombre}</span> },
        { t: 'Ubicación', v: (r) => <span className="text-slate-300">{[r.ciudad, r.departamento, r.pais].filter(Boolean).join(', ')}</span> },
        { t: 'Capacidad', v: (r) => (r.capacidad ? r.capacidad.toLocaleString('es-CO') : '—') },
        { t: 'Modelo', v: (r) => (r.tiene3D ? insignia(`3D · ${r.eventos} evento(s)`, VERDE) : insignia('3D pendiente', AMBAR)) },
      ]}
      campos={[
        { k: 'nombre', t: 'Nombre', requerido: true, minLen: 3, maxLen: 150 },
        { k: 'pais', t: 'País', tipo: 'auto', opciones: () => PAISES },
        { k: 'departamento', t: 'Departamento', tipo: 'auto', opciones: (v) => departamentosDe(v.pais) },
        { k: 'ciudad', t: 'Ciudad', tipo: 'auto', opciones: (v) => ciudadesDe(v.pais, v.departamento) },
        { k: 'direccion', t: 'Dirección', maxLen: 200 },
        { k: 'capacidad', t: 'Capacidad (puestos)', tipo: 'number', min: 1, max: 500000 },
      ]}
      vacio={{ nombre: '', pais: 'Colombia', departamento: '', ciudad: '', direccion: '', capacidad: '' }}
      desdeFila={(r) => ({ nombre: r.nombre, pais: r.pais ?? '', departamento: r.departamento ?? '', ciudad: r.ciudad ?? '', direccion: r.direccion ?? '', capacidad: r.capacidad ?? '' })}
      guardar={(v, fila) => {
        if (!nulo(v.ciudad)) throw new Error('La ciudad es obligatoria');
        const cuerpo = { nombre: v.nombre.trim(), ciudad: v.ciudad.trim(), departamento: nulo(v.departamento), pais: nulo(v.pais), direccion: nulo(v.direccion), capacidad: v.capacidad === '' ? null : Number(v.capacidad) };
        return admin.enviar(fila ? 'PATCH' : 'POST', fila ? `/recintos/${fila.id}` : '/recintos', cuerpo);
      }}
      eliminar={(r) => admin.enviar('DELETE', `/recintos/${r.id}`)}
      textoBorrar={(r) => `¿Eliminar el recinto «${r.nombre}»?`} buscarEn={(r) => [r.nombre, r.ciudad, r.departamento, r.pais]} />
  );
}

// ── Clientes ───────────────────────────────────────────────────────────────────────────────────
export function Clientes({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  return (
    <Crud titulo="Clientes" nombreUno="cliente" descripcion="Quienes han comprado. Un cliente con ventas no se elimina: el historial se conserva."
      cargar={() => admin.get('/clientes?limite=500')} deps={[admin]}
      columnas={[
        { t: 'Cliente', v: (c) => <span className="font-medium">{c.nombre} {c.apellido}</span> },
        { t: 'Correo', v: (c) => <span className="text-slate-300">{c.email}</span> },
        { t: 'Teléfono', v: (c) => c.telefono || '—' },
        { t: 'Documento', v: (c) => c.documento || '—' },
        { t: 'Compras', v: (c) => c.compras },
        { t: 'Gastado', v: (c) => cop(Number(c.gastado)) },
      ]}
      campos={[
        { k: 'nombre', t: 'Nombre', requerido: true, maxLen: 100 }, { k: 'apellido', t: 'Apellido', requerido: true, maxLen: 100 },
        { k: 'email', t: 'Correo', tipo: 'email', requerido: true, maxLen: 160 },
        { k: 'telefono', t: 'Teléfono', tipo: 'tel', maxLen: 30 }, { k: 'documento', t: 'Documento', maxLen: 30 },
      ]}
      vacio={{ nombre: '', apellido: '', email: '', telefono: '', documento: '' }}
      desdeFila={(c) => ({ nombre: c.nombre, apellido: c.apellido, email: c.email, telefono: c.telefono ?? '', documento: c.documento ?? '' })}
      guardar={(v, fila) => {
        const cuerpo = { nombre: v.nombre.trim(), apellido: v.apellido.trim(), email: v.email.trim(), telefono: nulo(v.telefono), documento: nulo(v.documento) };
        return admin.enviar(fila ? 'PATCH' : 'POST', fila ? `/clientes/${fila.id}` : '/clientes', cuerpo);
      }}
      eliminar={(c) => admin.enviar('DELETE', `/clientes/${c.id}`)}
      textoBorrar={(c) => `¿Eliminar al cliente ${c.nombre} ${c.apellido} (${c.email})?`} buscarEn={(c) => [c.nombre, c.apellido, c.email, c.documento, c.telefono]} />
  );
}

// ── Cuentas ────────────────────────────────────────────────────────────────────────────────────
const ROLES = ['cliente', 'admin', 'operador', 'vendedor', 'portero'];
export function Cuentas({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  return (
    <Crud titulo="Cuentas" nombreUno="cuenta de personal" descripcion="Acceso a la plataforma. Los clientes se registran solos; aquí se crea el personal (administrador, operador, vendedor o portero)."
      cargar={() => admin.get('/usuarios')} deps={[admin]}
      columnas={[
        { t: 'Nombre', v: (u) => <span className="font-medium">{u.nombre}{u.conGoogle ? <span className="ml-2 rounded bg-white/10 px-1.5 text-[10px] text-slate-300">Google</span> : null}</span> },
        { t: 'Correo', v: (u) => <span className="text-slate-300">{u.email}</span> },
        { t: 'Rol', v: (u) => insignia(u.rol, u.rol === 'admin' ? AMBAR : u.rol === 'cliente' ? GRIS : VERDE) },
        { t: 'Estado', v: (u) => (u.activo ? insignia('Activa', VERDE) : insignia('Desactivada', ROJO)) },
        { t: 'Creada', v: (u) => fechaHora(u.creadoEn) },
      ]}
      campos={[
        { k: 'nombre', t: 'Nombre', requerido: true, minLen: 2, maxLen: 100 },
        { k: 'email', t: 'Correo', tipo: 'email', requerido: true, maxLen: 160 },
        { k: 'rol', t: 'Rol', tipo: 'select', opciones: ROLES },
        { k: 'clave', t: 'Clave', tipo: 'password', minLen: 8, maxLen: 100, ayuda: 'Mínimo 8 caracteres. Al editar, déjala vacía para conservar la actual; si escribes una, se restablece.' },
        { k: 'activo', t: 'Estado', tipo: 'check', ayuda: 'Cuenta activa (si la desactivas, ya no puede iniciar sesión)', soloEditar: true },
      ]}
      vacio={{ nombre: '', email: '', rol: 'portero', clave: '', activo: true }}
      desdeFila={(u) => ({ nombre: u.nombre, email: u.email, rol: u.rol, clave: '', activo: !!u.activo })}
      guardar={(v, fila) => {
        if (!fila && v.clave.length < 8) throw new Error('La clave debe tener al menos 8 caracteres');
        if (fila) return admin.enviar('PATCH', `/usuarios/${fila.id}`, { nombre: v.nombre.trim(), email: v.email.trim(), rol: v.rol, activo: v.activo, ...(v.clave ? { clave: v.clave } : {}) });
        return admin.enviar('POST', '/usuarios', { nombre: v.nombre.trim(), email: v.email.trim(), rol: v.rol, clave: v.clave });
      }}
      eliminar={(u) => admin.enviar('DELETE', `/usuarios/${u.id}`)}
      textoBorrar={(u) => `¿Eliminar la cuenta de ${u.nombre} (${u.email})? Si ya tiene compras o lecturas de acceso, desactívala en su lugar.`} buscarEn={(u) => [u.nombre, u.email, u.rol]} />
  );
}

// ── Personal y nómina ──────────────────────────────────────────────────────────────────────────
export function Personal({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  return (
    <div className="space-y-8">
      <Crud titulo="Personal" nombreUno="persona" descripcion="Personal que trabaja en los eventos. Quien ya tiene nómina no se elimina: se desactiva."
        cargar={() => admin.get('/personal')} deps={[admin]}
        columnas={[
          { t: 'Nombre', v: (p) => <span className="font-medium">{p.nombre}</span> },
          { t: 'Documento', v: (p) => p.documento }, { t: 'Cargo', v: (p) => p.cargo },
          { t: 'Tarifa/hora', v: (p) => cop(Number(p.tarifaHora)) },
          { t: 'Estado', v: (p) => (p.activo ? insignia('Activo', VERDE) : insignia('Inactivo', GRIS)) },
        ]}
        campos={[
          { k: 'nombre', t: 'Nombre', requerido: true, minLen: 2, maxLen: 120 }, { k: 'documento', t: 'Documento', requerido: true, minLen: 3, maxLen: 30 },
          { k: 'cargo', t: 'Cargo', requerido: true, minLen: 2, maxLen: 80 }, { k: 'tarifaHora', t: 'Tarifa por hora (COP)', tipo: 'number', requerido: true, min: 0, step: 500 },
          { k: 'activo', t: 'Estado', tipo: 'check', ayuda: 'Activo (disponible para nómina)', soloEditar: true },
        ]}
        vacio={{ nombre: '', documento: '', cargo: '', tarifaHora: '', activo: true }}
        desdeFila={(p) => ({ nombre: p.nombre, documento: p.documento, cargo: p.cargo, tarifaHora: Number(p.tarifaHora), activo: !!p.activo })}
        guardar={(v, fila) => {
          const cuerpo = { nombre: v.nombre.trim(), documento: v.documento.trim(), cargo: v.cargo.trim(), tarifaHora: Number(v.tarifaHora) };
          return fila ? admin.enviar('PATCH', `/personal/${fila.id}`, { ...cuerpo, activo: v.activo }) : admin.enviar('POST', '/personal', cuerpo);
        }}
        eliminar={(p) => admin.enviar('DELETE', `/personal/${p.id}`)}
        textoBorrar={(p) => `¿Eliminar a ${p.nombre} (${p.documento})?`} buscarEn={(p) => [p.nombre, p.documento, p.cargo]} />
      <Nomina admin={admin} />
    </div>
  );
}

function Nomina({ admin }) {
  const [eventos] = useCarga(() => admin.get('/eventos/admin/resumen'), [admin]);
  const [personal] = useCarga(() => admin.get('/personal?soloActivos=true'), [admin]);
  const [eventoId, setEventoId] = useState('');
  const [nomina, errorN, recargar] = useCarga(() => (eventoId ? admin.get(`/nominas/${eventoId}`) : Promise.resolve(null)), [admin, eventoId]);
  const [aviso, ok, fallo] = useAviso();
  const [nueva, setNueva] = useState({ personalId: '', horas: '' });
  const [horas, setHoras] = useState({});

  const poner = async (personalId, h) => {
    try { await admin.enviar('PUT', `/nominas/${eventoId}`, { personalId: Number(personalId), horas: Number(h) }); ok('Nómina guardada.'); setNueva({ personalId: '', horas: '' }); setHoras({}); recargar(); }
    catch (e) { fallo(e.detalle?.[0]?.msg ? `${e.message}: ${e.detalle[0].msg}` : e.message); }
  };
  const quitar = async (personalId) => {
    try { await admin.enviar('DELETE', `/nominas/${eventoId}/${personalId}`); ok('Quitado de la nómina.'); recargar(); } catch (e) { fallo(e.message); }
  };

  return (
    <section>
      <h2 className="text-lg font-semibold">Nómina por evento</h2>
      <p className="mb-3 text-xs text-slate-400">El valor de cada línea es horas × tarifa por hora de la persona.</p>
      <select aria-label="Evento de la nómina" value={eventoId} onChange={(e) => setEventoId(e.target.value)} className={`${campoLleno} mb-3 max-w-md`}>
        <option value="">Elige un evento…</option>
        {(eventos ?? []).map((e) => <option key={e.id} value={e.id}>{e.nombre} · {fechaHora(e.fechaInicio)}</option>)}
      </select>
      <Aviso aviso={aviso} />
      {errorN && <p role="alert" className="mb-3 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{errorN}</p>}
      {eventoId && (<>
        <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); poner(nueva.personalId, nueva.horas); }}>
          <select aria-label="Persona" required value={nueva.personalId} onChange={(e) => setNueva({ ...nueva, personalId: e.target.value })} className={`${entrada} w-56`}>
            <option value="">Persona…</option>{(personal ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.cargo}</option>)}
          </select>
          <input aria-label="Horas" required type="number" min="0.5" max="400" step="0.5" placeholder="Horas" value={nueva.horas} onChange={(e) => setNueva({ ...nueva, horas: e.target.value })} className={`${entrada} w-28`} />
          <button className={botonPrimario}>Agregar a la nómina</button>
        </form>
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="tabla-movil w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className="px-4 py-2">Persona</th><th className="px-4 py-2">Cargo</th><th className="px-4 py-2">Horas</th><th className="px-4 py-2 text-right">Valor</th><th className="px-4 py-2" /></tr></thead>
            <tbody className="divide-y divide-white/5">
              {nomina && !nomina.filas.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Este evento aún no tiene nómina.</td></tr>}
              {nomina?.filas.map((f) => (
                <tr key={f.id}>
                  <td data-label="Persona" className="px-4 py-2 font-medium">{f.nombre}</td>
                  <td data-label="Cargo" className="px-4 py-2 text-slate-300">{f.cargo}</td>
                  <td data-label="Horas" className="px-4 py-2"><input aria-label={`Horas de ${f.nombre}`} type="number" min="0.5" max="400" step="0.5" value={horas[f.personalId] ?? Number(f.horas)} onChange={(e) => setHoras({ ...horas, [f.personalId]: e.target.value })} className={`${entrada} w-24 py-1`} /></td>
                  <td data-label="Valor" className="px-4 py-2 text-right">{cop(Number(f.valor))}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    {horas[f.personalId] !== undefined && Number(horas[f.personalId]) !== Number(f.horas) && <button type="button" onClick={() => poner(f.personalId, horas[f.personalId])} className="text-xs text-emerald-300 hover:underline">Guardar</button>}
                    <button type="button" onClick={() => quitar(f.personalId)} className="ml-3 text-xs text-slate-400 hover:text-red-300">Quitar</button>
                  </td>
                </tr>
              ))}
            </tbody>
            {nomina?.filas.length > 0 && <tfoot><tr className="bg-slate-900/60 font-semibold"><td colSpan={3} className="px-4 py-2 text-right">Total nómina</td><td className="px-4 py-2 text-right">{cop(nomina.total)}</td><td /></tr></tfoot>}
          </table>
        </div>
      </>)}
    </section>
  );
}

// ── Reportes ───────────────────────────────────────────────────────────────────────────────────
export function Reportes({ clave }) {
  const admin = useMemo(() => api.admin(clave), [clave]);
  const [aviso, ok, fallo] = useAviso();
  const [periodo, setPeriodo] = useState(() => new Date().toISOString().slice(0, 7));
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [reportes, errR, recR] = useCarga(() => admin.get('/reportes'), [admin]);
  const [ingresos, errI, recI] = useCarga(() => admin.get(`/ingresos/${anio}`), [admin, anio]);
  const [rend, , recRend] = useCarga(() => admin.get('/rendimientos'), [admin]);
  const [eventos] = useCarga(() => admin.get('/eventos/admin/resumen'), [admin]);
  const [accesos, errA, recA] = useCarga(() => admin.get('/accesos?limite=50'), [admin]);
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const porMes = new Map((ingresos ?? []).map((m) => [m.mes, Number(m.total)]));
  const maxMes = Math.max(1, ...porMes.values());
  const rendPorEvento = new Map((rend ?? []).map((r) => [r.eventoId, r]));
  const caja = 'rounded-xl border border-white/10 bg-slate-900 p-4';
  const th = 'px-4 py-2';

  const generar = async (e) => {
    e.preventDefault();
    try { await admin.enviar('POST', '/reportes', { periodo }); ok(`Reporte de ${periodo} generado.`); recR(); } catch (err) { fallo(err.detalle?.[0]?.msg ?? err.message); }
  };
  const calcular = async (id) => {
    try { await admin.enviar('POST', `/rendimientos/${id}/calcular`); ok('Rendimiento calculado.'); recRend(); } catch (err) { fallo(err.message); }
  };

  return (
    <div className="space-y-8">
      <Aviso aviso={aviso} />
      <section>
        <h2 className="mb-1 text-lg font-semibold">Reporte financiero</h2>
        <p className="mb-3 text-xs text-slate-400">Ingresos (ventas pagadas del mes) menos egresos (nómina de los eventos del mes). Volver a generar un mes reemplaza el anterior.</p>
        <form onSubmit={generar} className="mb-3 flex flex-wrap gap-2">
          <input aria-label="Periodo" type="month" required value={periodo} onChange={(e) => setPeriodo(e.target.value)} className={`${entrada} w-44`} />
          <button className={botonPrimario}>Generar reporte</button>
        </form>
        {errR && <p role="alert" className="mb-3 text-sm text-red-300">{errR}</p>}
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="tabla-movil w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className={th}>Periodo</th><th className={th}>Ingresos</th><th className={th}>Egresos</th><th className={th}>Utilidad</th><th className={th}>Generado</th></tr></thead>
            <tbody className="divide-y divide-white/5">
              {reportes?.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Aún no hay reportes.</td></tr>}
              {reportes?.map((r) => (
                <tr key={r.id}><td data-label="Periodo" className={`${th} font-medium`}>{r.periodo}</td><td data-label="Ingresos" className={th}>{cop(Number(r.ingresos))}</td><td data-label="Egresos" className={th}>{cop(Number(r.egresos))}</td>
                  <td data-label="Utilidad" className={`${th} font-semibold ${Number(r.utilidad) < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{cop(Number(r.utilidad))}</td><td data-label="Generado" className={`${th} text-slate-400`}>{fechaHora(r.generadoEn)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={caja}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="flex-1 text-lg font-semibold">Ingresos mensuales</h2>
          <input aria-label="Año" type="number" min="2000" max="2100" value={anio} onChange={(e) => setAnio(Number(e.target.value) || anio)} className={`${entrada} w-28`} />
          <button type="button" onClick={recI} className={botonPrimario}>Recalcular</button>
        </div>
        {errI && <p role="alert" className="mb-2 text-sm text-red-300">{errI}</p>}
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-12" role="img" aria-label={`Ingresos por mes de ${anio}`}>
          {MESES.map((m, i) => (
            <div key={m} className="flex flex-col items-center gap-1" title={`${m}: ${cop(porMes.get(i + 1) ?? 0)}`}>
              <div className="flex h-24 w-full items-end"><div className="w-full rounded-t bg-emerald-500/80" style={{ height: `${Math.max(porMes.get(i + 1) ? 6 : 0, ((porMes.get(i + 1) ?? 0) / maxMes) * 100)}%` }} /></div>
              <span className="text-[11px] text-slate-400">{m}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-300">Total {anio}: <span className="font-semibold">{cop([...porMes.values()].reduce((t, x) => t + x, 0))}</span></p>
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Rendimiento por evento</h2>
        <p className="mb-3 text-xs text-slate-400">Boletas vendidas, asistentes (las que pasaron por la puerta) e ingresos. Pulsa «Calcular» para actualizar.</p>
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="tabla-movil w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className={th}>Evento</th><th className={th}>Vendidas</th><th className={th}>Asistentes</th><th className={th}>Ingresos</th><th className={th}>Actualizado</th><th className={th} /></tr></thead>
            <tbody className="divide-y divide-white/5">
              {(eventos ?? []).map((e) => { const r = rendPorEvento.get(e.id); return (
                <tr key={e.id}><td data-label="Evento" className={`${th} font-medium`}>{e.nombre}</td>
                  <td data-label="Vendidas" className={th}>{r ? r.boletosVendidos : '—'}</td>
                  <td data-label="Asistentes" className={th}>{r ? `${r.asistentes}${r.boletosVendidos ? ` (${Math.round((r.asistentes / r.boletosVendidos) * 100)}%)` : ''}` : '—'}</td>
                  <td data-label="Ingresos" className={th}>{r ? cop(Number(r.ingresos)) : '—'}</td>
                  <td data-label="Actualizado" className={`${th} text-slate-400`}>{r ? fechaHora(r.actualizadoEn) : 'sin calcular'}</td>
                  <td className={`${th} text-right`}><button type="button" onClick={() => calcular(e.id)} className="text-xs text-emerald-300 hover:underline">Calcular</button></td></tr>); })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-3"><h2 className="flex-1 text-lg font-semibold">Registro de accesos</h2><button type="button" onClick={recA} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20">Actualizar</button></div>
        {errA && <p role="alert" className="mb-2 text-sm text-red-300">{errA}</p>}
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="tabla-movil w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400"><tr><th className={th}>Fecha</th><th className={th}>Resultado</th><th className={th}>Evento</th><th className={th}>Detalle</th><th className={th}>Operador</th></tr></thead>
            <tbody className="divide-y divide-white/5">
              {accesos?.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">Aún no hay lecturas de QR.</td></tr>}
              {accesos?.map((a) => (
                <tr key={a.id}><td data-label="Fecha" className={th}>{fechaHora(a.fecha)}</td>
                  <td data-label="Resultado" className={th}>{insignia(a.resultado, a.resultado === 'permitido' ? VERDE : a.resultado === 'duplicado' ? AMBAR : ROJO)}</td>
                  <td data-label="Evento" className={th}>{a.evento ?? '—'}</td><td data-label="Detalle" className={`${th} text-slate-300`}>{a.detalle}</td><td data-label="Operador" className={th}>{a.operador ?? '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
