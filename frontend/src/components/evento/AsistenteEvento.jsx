import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { cop, nombreTribuna } from '../../lib/estados.js';
import { geometriaSectores, presetTarima, sugerirOcultos } from '../../lib/escenario.js';
import MapaPlanta from './MapaPlanta.jsx';

const CLAVE_KEY = 'tiquetera.claveAdmin';
const campo = 'w-full rounded-lg border border-white/10 bg-slate-800 px-3 py-2 text-sm outline-none focus:border-emerald-400';
const etiqueta = 'mb-1 block text-xs font-medium uppercase tracking-wide text-slate-400';
const PRESETS = [['SUR', 'Sur'], ['NORTE', 'Norte'], ['ORIENTAL', 'Oriental'], ['OCCIDENTAL', 'Occidental'], ['CENTRO', 'Centro']];

const fechaLocalMin = () => { const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };

/** Asistente para crear un evento: recinto → datos → tarima (conciertos) → precios por localidad → resumen. */
export default function AsistenteEvento({ recintos, ubicacionId, onUbicacion, catalogo, sinModelo, onBorrador, onCerrar, onCreado }) {
  const [paso, setPaso] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  const [datos, setDatos] = useState({ nombre: '', tipo: 'CONCIERTO', fecha: '', descripcion: '' });
  const [tarima, setTarima] = useState(null);
  const [manual, setManual] = useState(null); // null = sectores ocultos sugeridos; Set = ajustados a mano
  const [catPrevio, setCatPrevio] = useState(null);
  const [incluirAltas, setIncluirAltas] = useState(false);
  const [precios, setPrecios] = useState({});
  const [clave, setClave] = useState(() => sessionStorage.getItem(CLAVE_KEY) || '');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  const esConcierto = datos.tipo === 'CONCIERTO';
  const pasos = useMemo(() => (esConcierto ? ['Recinto', 'Evento', 'Tarima', 'Precios', 'Resumen'] : ['Recinto', 'Evento', 'Precios', 'Resumen']), [esConcierto]);
  const actual = pasos[paso];

  const geo = useMemo(() => (catalogo ? geometriaSectores(catalogo) : new Map()), [catalogo]);

  // Cada recinto nuevo reinicia la tarima (preset Sur), los ocultos y los precios (plantilla del recinto)
  if (catalogo !== catPrevio) {
    setCatPrevio(catalogo);
    if (catalogo) {
      setTarima(presetTarima('SUR', catalogo.recinto.cancha));
      setManual(null);
      const p = {};
      for (const s of catalogo.sectores) if (!(s.tribuna in p)) p[s.tribuna] = s.precioBase;
      setPrecios(p);
    }
  }
  const auto = manual === null;
  // Con la sugerencia activa, mover la tarima recalcula los sectores sin vista
  const ocultos = useMemo(() => manual ?? (catalogo && tarima ? sugerirOcultos(catalogo, tarima, { incluirAltas }) : new Set()), [manual, catalogo, tarima, incluirAltas]);

  // El visor 3D muestra el borrador en vivo
  useEffect(() => { onBorrador(catalogo ? { tarima: esConcierto ? tarima : null, ocultos: esConcierto ? ocultos : new Set() } : null); }, [catalogo, tarima, ocultos, esConcierto, onBorrador]);
  useEffect(() => () => onBorrador(null), [onBorrador]);

  const localidades = useMemo(() => {
    if (!catalogo) return [];
    const m = new Map();
    for (const s of catalogo.sectores) {
      const r = m.get(s.tribuna) || { tribuna: s.tribuna, sectores: 0, aforo: 0, vendible: 0 };
      r.sectores++; r.aforo += s.capacidad;
      if (!(esConcierto && ocultos.has(s.id))) r.vendible += s.capacidad;
      m.set(s.tribuna, r);
    }
    return [...m.values()];
  }, [catalogo, ocultos, esConcierto]);
  const vendible = localidades.reduce((t, l) => t + l.vendible, 0);
  const ingreso = localidades.reduce((t, l) => t + l.vendible * (Number(precios[l.tribuna]) || 0), 0);

  const recinto = recintos.find((r) => r.id === ubicacionId);
  const visibles = recintos.filter((r) => `${r.nombre} ${r.ciudad}`.toLowerCase().includes(busqueda.toLowerCase()));

  const puedeAvanzar = () => {
    if (actual === 'Recinto') return !!catalogo && !sinModelo;
    if (actual === 'Evento') return datos.nombre.trim().length >= 3 && datos.fecha && new Date(datos.fecha) > new Date();
    if (actual === 'Precios') return localidades.every((l) => Number(precios[l.tribuna]) >= 1000);
    return true;
  };

  const crear = async () => {
    setEnviando(true); setError(null);
    sessionStorage.setItem(CLAVE_KEY, clave);
    try {
      const r = await api.crearEvento({
        ubicacionId, nombre: datos.nombre.trim(), descripcion: datos.descripcion.trim() || null, fechaInicio: new Date(datos.fecha).toISOString(), tipo: datos.tipo,
        tarima: esConcierto ? tarima : undefined, sectoresOcultos: esConcierto ? [...ocultos] : [],
        precios: localidades.map((l) => ({ tribuna: l.tribuna, precio: Number(precios[l.tribuna]) })),
      }, clave);
      onCreado(r.id);
    } catch (e) {
      setError(e.detalle?.length ? `${e.message}: ${e.detalle.map((d) => d.msg).join(', ')}` : e.message);
    } finally { setEnviando(false); }
  };

  const num = (k, min, max, paso1 = 1) => (
    <input type="number" className={campo} min={min} max={max} step={paso1} value={k === 'giro' ? Math.round((tarima[k] * 180) / Math.PI) : tarima[k]}
      onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setTarima({ ...tarima, [k]: k === 'giro' ? (v * Math.PI) / 180 : v }); }} />
  );
  const sectoresOcultos = [...ocultos].map((id) => geo.get(id)).filter(Boolean);

  return (
    <section className="pointer-events-auto flex max-h-full w-[30rem] max-w-[96vw] flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900/95 shadow-2xl backdrop-blur" aria-label="Crear evento">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h2 className="text-sm font-semibold">Nuevo evento</h2>
        <button type="button" aria-label="Cerrar" onClick={onCerrar} className="text-slate-400 hover:text-white">✕</button>
      </header>
      <ol className="flex gap-1 border-b border-white/10 px-4 py-2 text-[11px]">
        {pasos.map((p, i) => (
          <li key={p} className={`flex-1 rounded px-1 py-1 text-center ${i === paso ? 'bg-emerald-500/20 text-emerald-300' : i < paso ? 'text-slate-300' : 'text-slate-500'}`}>{i + 1}. {p}</li>
        ))}
      </ol>

      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {actual === 'Recinto' && (
          <>
            <input className={campo} placeholder="Buscar estadio o ciudad…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {visibles.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => onUbicacion(r.id)}
                    className={`w-full rounded-lg border px-3 py-2 text-left ${r.id === ubicacionId ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                    <div className="font-medium">{r.nombre}</div>
                    <div className="text-xs text-slate-400">{r.ciudad}{r.capacidad ? ` · ${r.capacidad.toLocaleString('es-CO')} puestos` : ''} · {r.tiene3D ? `${r.eventos} evento(s)` : 'modelo 3D pendiente'}</div>
                  </button>
                </li>
              ))}
              {!visibles.length && <li className="py-3 text-slate-400">Ningún recinto coincide.</li>}
            </ul>
            {sinModelo && <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-300">«{recinto?.nombre}» aún no tiene modelo 3D, así que todavía no se pueden crear eventos ahí. Se agrega con el importador de recintos.</p>}
            {!sinModelo && !catalogo && <p className="text-xs text-slate-400">Cargando el modelo del recinto…</p>}
          </>
        )}

        {actual === 'Evento' && (
          <>
            <div><label className={etiqueta} htmlFor="ev-nombre">Nombre</label>
              <input id="ev-nombre" className={campo} maxLength={200} value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} placeholder="Ej.: Concierto aniversario" /></div>
            <div><span className={etiqueta}>Tipo de evento</span>
              <div className="grid grid-cols-2 gap-2">
                {[['CONCIERTO', 'Concierto'], ['FUTBOL', 'Partido de fútbol']].map(([v, t]) => (
                  <button key={v} type="button" onClick={() => setDatos({ ...datos, tipo: v })} className={`rounded-lg border px-3 py-2 ${datos.tipo === v ? 'border-emerald-400 bg-emerald-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>{t}</button>
                ))}
              </div></div>
            <div><label className={etiqueta} htmlFor="ev-fecha">Fecha y hora</label>
              <input id="ev-fecha" type="datetime-local" min={fechaLocalMin()} className={campo} value={datos.fecha} onChange={(e) => setDatos({ ...datos, fecha: e.target.value })} /></div>
            <div><label className={etiqueta} htmlFor="ev-desc">Descripción (opcional)</label>
              <textarea id="ev-desc" rows={2} maxLength={1000} className={campo} value={datos.descripcion} onChange={(e) => setDatos({ ...datos, descripcion: e.target.value })} /></div>
          </>
        )}

        {actual === 'Tarima' && tarima && (
          <>
            <p className="text-xs text-slate-400">Arrastra la tarima en la planta o usa los valores. La vista 3D de fondo se actualiza al instante. Toca un sector para ocultarlo o mostrarlo.</p>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map(([k, t]) => <button key={k} type="button" onClick={() => { setTarima(presetTarima(k, catalogo.recinto.cancha)); setManual(null); }} className="rounded-md bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20">{t}</button>)}
            </div>
            <MapaPlanta catalogo={catalogo} tarima={tarima} ocultos={ocultos} onTarima={setTarima}
              onToggleSector={(id) => { const n = new Set(ocultos); if (n.has(id)) n.delete(id); else n.add(id); setManual(n); }} />
            <div className="grid grid-cols-3 gap-2">
              <div><label className={etiqueta}>Ancho (m)</label>{num('ancho', 2, 120)}</div>
              <div><label className={etiqueta}>Fondo (m)</label>{num('fondo', 2, 80)}</div>
              <div><label className={etiqueta}>Alto (m)</label>{num('alto', 0, 30, 0.5)}</div>
              <div><label className={etiqueta}>Giro (°)</label>{num('giro', -360, 360, 5)}</div>
              <div><label className={etiqueta}>Posición X</label>{num('x', -200, 200, 0.5)}</div>
              <div><label className={etiqueta}>Posición Z</label>{num('z', -200, 200, 0.5)}</div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={incluirAltas} onChange={(e) => { setIncluirAltas(e.target.checked); setManual(null); }} /> Ocultar también las bandejas altas detrás de la tarima
            </label>
            <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs">
              <span>{sectoresOcultos.length} sector(es) sin vista ocultos{auto ? ' (sugeridos)' : ' (ajustados a mano)'}</span>
              {!auto && <button type="button" className="text-emerald-300 hover:underline" onClick={() => setManual(null)}>Sugerir de nuevo</button>}
            </div>
          </>
        )}

        {actual === 'Precios' && (
          <>
            <p className="text-xs text-slate-400">Precio por puesto en cada localidad. Parte de la tarifa base del recinto.</p>
            <ul className="space-y-2">
              {localidades.map((l) => (
                <li key={l.tribuna} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
                  <div className="flex-1">
                    <div className="font-medium">{nombreTribuna(l.tribuna)}</div>
                    <div className="text-xs text-slate-400">{l.vendible.toLocaleString('es-CO')} de {l.aforo.toLocaleString('es-CO')} puestos a la venta</div>
                  </div>
                  <input aria-label={`Precio ${nombreTribuna(l.tribuna)}`} type="number" min={1000} step={1000} className={`${campo} w-32 text-right`} value={precios[l.tribuna] ?? ''}
                    onChange={(e) => setPrecios({ ...precios, [l.tribuna]: e.target.value })} />
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t border-white/10 pt-2 text-xs text-slate-300"><span>Aforo a la venta</span><span>{vendible.toLocaleString('es-CO')}</span></div>
            <div className="flex justify-between text-xs text-slate-300"><span>Ingreso potencial (todo vendido)</span><span>{cop(ingreso)}</span></div>
          </>
        )}

        {actual === 'Resumen' && (
          <>
            <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
              <dt className="text-slate-400">Recinto</dt><dd>{recinto?.nombre} · {recinto?.ciudad}</dd>
              <dt className="text-slate-400">Evento</dt><dd>{datos.nombre} ({esConcierto ? 'concierto' : 'fútbol'})</dd>
              <dt className="text-slate-400">Fecha</dt><dd>{datos.fecha && new Date(datos.fecha).toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short' })}</dd>
              {esConcierto && <><dt className="text-slate-400">Tarima</dt><dd>{tarima.ancho}×{tarima.fondo}×{tarima.alto} m en ({tarima.x}, {tarima.z})</dd></>}
              <dt className="text-slate-400">Aforo</dt><dd>{vendible.toLocaleString('es-CO')} puestos a la venta</dd>
              <dt className="text-slate-400">Ingreso pot.</dt><dd>{cop(ingreso)}</dd>
            </dl>
            <div><label className={etiqueta} htmlFor="ev-clave">Clave de administrador</label>
              <input id="ev-clave" type="password" autoComplete="off" className={campo} value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Solo si el servidor la exige" /></div>
            {error && <p role="alert" className="rounded-lg bg-red-500/15 p-3 text-sm text-red-300">{error}</p>}
          </>
        )}
      </div>

      <footer className="flex gap-2 border-t border-white/10 p-3">
        <button type="button" disabled={paso === 0} onClick={() => setPaso(paso - 1)} className="rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/20 disabled:opacity-40">Atrás</button>
        <div className="flex-1" />
        {actual !== 'Resumen'
          ? <button type="button" disabled={!puedeAvanzar()} onClick={() => setPaso(paso + 1)} className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400">Siguiente</button>
          : <button type="button" disabled={enviando} onClick={crear} className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60">{enviando ? 'Creando…' : 'Crear evento'}</button>}
      </footer>
    </section>
  );
}
