import { useMemo, useState } from 'react';
import Autocompletar from '../evento/Autocompletar.jsx';
import { Aviso, ConfirmarBorrado, Modal, botonPrimario, botonSecundario, campoLleno, entrada, useAviso, useCarga } from './Ui.jsx';

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Sección de administración completa (listar, buscar, crear, editar y eliminar) dirigida por una configuración:
 *  cargar():            promesa con las filas
 *  columnas:            [{ t, v(fila) }]  (v puede devolver texto o JSX)
 *  campos:              [{ k, t, tipo, requerido, soloCrear, soloEditar, opciones, min, max, ayuda, auto }]
 *  vacio:               valores iniciales al crear
 *  desdeFila(fila):     valores del formulario al editar
 *  guardar(vals, fila): crea (fila = null) o actualiza
 *  eliminar(fila):      borra; si falla, el mensaje del servidor se muestra en la confirmación
 *  acciones(fila, ctx): botones extra por fila
 */
export default function Crud({ titulo, descripcion, nombreUno, cargar, deps = [], columnas, campos, vacio, desdeFila, guardar, eliminar, acciones, textoBorrar, buscarEn, extra }) {
  const [filas, errorCarga, recargar] = useCarga(cargar, deps);
  const [aviso, ok, fallo] = useAviso();
  const [q, setQ] = useState('');
  const [form, setForm] = useState(null);       // { fila|null, valores }
  const [borrando, setBorrando] = useState(null);

  const visibles = useMemo(() => (filas ?? []).filter((f) => !q || norm(JSON.stringify(buscarEn ? buscarEn(f) : f)).includes(norm(q))), [filas, q, buscarEn]);
  const abrir = (fila) => setForm({ fila, valores: fila ? desdeFila(fila) : { ...vacio } });

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex-1"><h2 className="text-lg font-semibold">{titulo}</h2>{descripcion && <p className="text-xs text-slate-400">{descripcion}</p>}</div>
        <input type="search" aria-label={`Buscar en ${titulo}`} placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} className={`${entrada} w-44`} />
        {guardar && <button type="button" onClick={() => abrir(null)} className={botonPrimario}>+ Nuevo {nombreUno}</button>}
      </div>
      {extra}
      <Aviso aviso={aviso} />
      {errorCarga && <p role="alert" className="mb-3 rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{errorCarga}</p>}
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="tabla-movil w-full text-left text-sm">
          <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
            <tr>{columnas.map((c) => <th key={c.t} className="px-4 py-2">{c.t}</th>)}<th className="px-4 py-2" /></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {!filas && !errorCarga && <tr><td colSpan={columnas.length + 1} className="px-4 py-6 text-center text-slate-400">Cargando…</td></tr>}
            {filas && !visibles.length && <tr><td colSpan={columnas.length + 1} className="px-4 py-6 text-center text-slate-400">{filas.length ? 'Nada coincide con la búsqueda.' : `Aún no hay ${titulo.toLowerCase()}.`}</td></tr>}
            {visibles.map((f) => (
              <tr key={f.id} className="hover:bg-white/5">
                {columnas.map((c) => <td key={c.t} data-label={c.t} className="px-4 py-2.5">{c.v(f)}</td>)}
                <td className="whitespace-nowrap px-4 py-2.5 text-right">
                  {acciones?.(f, { recargar, ok, fallo })}
                  {guardar && <button type="button" onClick={() => abrir(f)} className="ml-3 text-xs text-emerald-300 hover:underline">Editar</button>}
                  {eliminar && <button type="button" onClick={() => setBorrando(f)} className="ml-3 text-xs text-slate-400 hover:text-red-300">Eliminar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <Formulario titulo={`${form.fila ? 'Editar' : 'Nuevo'} ${nombreUno}`} campos={campos} inicial={form.valores} editando={!!form.fila}
          onCerrar={() => setForm(null)}
          onGuardar={async (vals) => { await guardar(vals, form.fila); ok(form.fila ? 'Cambios guardados.' : `${nombreUno[0].toUpperCase()}${nombreUno.slice(1)} creado.`); setForm(null); recargar(); }} />
      )}
      {borrando && (
        <ConfirmarBorrado mensaje={textoBorrar(borrando)} onCancelar={() => setBorrando(null)}
          onConfirmar={async () => { await eliminar(borrando); ok('Eliminado.'); setBorrando(null); recargar(); }} />
      )}
    </section>
  );
}

function Formulario({ titulo, campos, inicial, editando, onCerrar, onGuardar }) {
  const [v, setV] = useState(inicial);
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const visibles = campos.filter((c) => !(editando ? c.soloCrear : c.soloEditar));
  const poner = (k) => (val) => setV((x) => ({ ...x, [k]: val }));

  const enviar = async (e) => {
    e.preventDefault(); setOcupado(true); setError(null);
    try { await onGuardar(v); } catch (err) { setError(err.detalle?.[0]?.msg ? `${err.message}: ${err.detalle.map((d) => `${d.path ?? ''} ${d.msg}`).join(', ')}` : err.message); setOcupado(false); }
  };
  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <form onSubmit={enviar} className="space-y-3">
        {visibles.map((c) => {
          const id = `crud-${c.k}`;
          return (
            <div key={c.k}>
              {c.tipo === 'auto' ? (
                <Autocompletar etiqueta={c.t} valor={v[c.k] ?? ''} onCambio={(t) => poner(c.k)(t)} opciones={c.opciones(v)} placeholder={c.ph} />
              ) : (<>
                <label htmlFor={id} className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400">{c.t}{c.requerido && ' *'}</label>
                {c.tipo === 'select' ? (
                  <select id={id} className={campoLleno} value={v[c.k] ?? ''} onChange={(e) => poner(c.k)(e.target.value)}>{c.opciones.map((o) => <option key={o.v ?? o} value={o.v ?? o}>{o.t ?? o}</option>)}</select>
                ) : c.tipo === 'area' ? (
                  <textarea id={id} rows={3} maxLength={c.max} className={campoLleno} value={v[c.k] ?? ''} onChange={(e) => poner(c.k)(e.target.value)} />
                ) : c.tipo === 'check' ? (
                  <label className="flex items-center gap-2 text-sm"><input id={id} type="checkbox" checked={!!v[c.k]} onChange={(e) => poner(c.k)(e.target.checked)} />{c.ayuda}</label>
                ) : (
                  <input id={id} type={c.tipo ?? 'text'} required={c.requerido} min={c.min} max={c.max} minLength={c.minLen} maxLength={c.maxLen} step={c.step} autoComplete={c.tipo === 'password' ? 'new-password' : 'off'}
                    className={campoLleno} value={v[c.k] ?? ''} onChange={(e) => poner(c.k)(e.target.value)} placeholder={c.ph} />
                )}
              </>)}
              {c.ayuda && c.tipo !== 'check' && <p className="mt-1 text-[11px] text-slate-500">{c.ayuda}</p>}
            </div>
          );
        })}
        {error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCerrar} className={botonSecundario}>Cancelar</button>
          <button disabled={ocupado} className={botonPrimario}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}
