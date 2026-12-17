import { useCallback, useMemo, useRef, useState } from 'react';
import VisorEstadio3D from '../components/visor3d/VisorEstadio3D.jsx';
import AsistenteEvento from '../components/evento/AsistenteEvento.jsx';
import { useEstadio } from '../hooks/useEstadio.js';
import { useDebounced } from '../lib/useDebounced.js';
import { capacidadDe, dispBorrador } from '../lib/escenario.js';
import { E } from '../lib/estados.js';

const NADA = new Map();
const SIN_FILTRO = { tribuna: null, precioMax: null };
const SIN_DESTACADOS = new Set();

/** Pantalla completa de creación: el visor 3D del recinto elegido con el asistente encima (vista previa en vivo). */
export default function CreadorEvento({ clave, onCerrar, onCreado }) {
  const d = useEstadio();
  const visor = useRef(null);
  const [nivel, setNivel] = useState('general');
  const [borrador, setBorrador] = useState(null);
  const cambiarArea = useRef(null); // el asistente registra aquí cómo seleccionar un área al tocarla en 3D
  const lento = useDebounced(borrador, 150); // no recolocar 45.000 sillas en cada fotograma de un arrastre

  const vista = useMemo(() => {
    if (!lento || !d.catalogo) return null;
    const sectorId = d.catalogo.asientos.sectorId;
    const areas = lento.areas ?? [];
    const extra = areas.reduce((t, a) => t + capacidadDe(a), 0);
    const est = new Uint8Array(sectorId.length + extra);
    for (let i = 0; i < sectorId.length; i++) if (lento.ocultos.has(sectorId[i])) est[i] = E.OCULTO;
    const firma = JSON.stringify(areas) + [...lento.ocultos].join(',');
    let version = 7; for (let i = 0; i < firma.length; i++) version = (version * 31 + firma.charCodeAt(i)) | 0;
    return { disp: dispBorrador(lento.tarima, lento.ocultos, areas), estado: { current: est }, precio: new Float32Array(sectorId.length + extra), version };
  }, [lento, d.catalogo]);

  const cambiarNivel = useCallback((n) => setNivel(n), []);
  if (d.error) return <div className="grid h-full place-items-center p-6 text-center"><div><h1 className="text-xl font-semibold">No se pudo cargar el recinto</h1><p className="mt-2 text-slate-400">{d.error}</p></div></div>;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="absolute inset-0">
        {vista ? (
          <VisorEstadio3D key={d.ubicacionId} ref={visor} glbUrl={d.catalogo.recinto.modeloGlbUrl} catalogo={d.catalogo}
            disp={vista.disp} estado={vista.estado} version={vista.version} precio={vista.precio} mias={NADA} modoColor="real"
            filtro={SIN_FILTRO} destacados={SIN_DESTACADOS} nivel={nivel} onNivel={cambiarNivel} onSector={(id) => visor.current?.sector(id)} onHoverSector={() => {}} areaSel={borrador?.areaSel} onArea={(i) => { cambiarArea.current?.(i); }} />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-slate-400">
            {d.sinModelo ? 'Este recinto aún no tiene modelo 3D.' : 'Elige un recinto con modelo 3D para ver la vista previa.'}
          </div>
        )}
      </div>
      {vista && <button type="button" onClick={() => visor.current?.general()} className="absolute right-3 top-3 rounded-lg border border-white/10 bg-slate-900/90 px-3 py-1.5 text-sm hover:bg-slate-700">Vista general</button>}
      <div className="pointer-events-none absolute inset-0 flex p-3">
        <AsistenteEvento clave={clave} recintos={d.recintos} ubicacionId={d.ubicacionId} onUbicacion={(id) => { setNivel('general'); d.setUbicacionId(id); }}
          catalogo={d.catalogo} sinModelo={d.sinModelo} onBorrador={setBorrador} registrarSeleccion={(f) => { cambiarArea.current = f; }} verDesde={(i) => visor.current?.areaPOV(i)} onCerrar={onCerrar} onCreado={onCreado} />
      </div>
    </div>
  );
}
