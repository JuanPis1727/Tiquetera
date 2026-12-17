import { useMemo, useRef } from 'react';
import { geometriaSectores } from '../../lib/escenario.js';

/**
 * Vista en planta del recinto: sectores, cancha y tarima. La tarima se arrastra; un clic en un sector
 * lo oculta/muestra (sectores sin vista). Coordenadas del visor: x → derecha, z → abajo.
 */
export default function MapaPlanta({ catalogo, tarima, ocultos, onTarima, onToggleSector, areas = [], areaSel = null, onArea, onAreaMover }) {
  const svg = useRef(null);
  const geo = useMemo(() => [...geometriaSectores(catalogo).values()], [catalogo]);
  const { x0, z0, w, h } = useMemo(() => {
    const xs = geo.flatMap((g) => g.hull.map((p) => p[0])), zs = geo.flatMap((g) => g.hull.map((p) => p[1]));
    const pad = 8;
    return { x0: Math.min(...xs) - pad, z0: Math.min(...zs) - pad, w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...zs) - Math.min(...zs) + 2 * pad };
  }, [geo]);
  const cancha = catalogo.recinto.cancha;

  const aPlano = (ev) => {
    const m = svg.current.getScreenCTM().inverse();
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
    return { x: p.x, z: p.y };
  };
  const arrastrar = (ev) => {
    if (!onTarima) return;
    ev.preventDefault();
    const el = ev.currentTarget; // el evento sintético pierde currentTarget al terminar el manejador
    el.setPointerCapture(ev.pointerId);
    const ini = aPlano(ev), t0 = { x: tarima.x, z: tarima.z };
    const mover = (e) => {
      const p = aPlano(e);
      onTarima({ ...tarima, x: +Math.max(x0, Math.min(x0 + w, t0.x + p.x - ini.x)).toFixed(1), z: +Math.max(z0, Math.min(z0 + h, t0.z + p.z - ini.z)).toFixed(1) });
    };
    const fin = () => { el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', fin); };
    el.addEventListener('pointermove', mover); el.addEventListener('pointerup', fin);
  };

  const arrastrarArea = (ev, ai) => {
    ev.preventDefault(); ev.stopPropagation();
    onArea?.(ai);
    if (!onAreaMover) return;
    const el = ev.currentTarget; el.setPointerCapture(ev.pointerId);
    const ini = aPlano(ev), a0 = { x: areas[ai].x, z: areas[ai].z };
    const mover = (e) => { const p = aPlano(e); onAreaMover(ai, +Math.max(x0, Math.min(x0 + w, a0.x + p.x - ini.x)).toFixed(1), +Math.max(z0, Math.min(z0 + h, a0.z + p.z - ini.z)).toFixed(1)); };
    const fin = () => { el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', fin); };
    el.addEventListener('pointermove', mover); el.addEventListener('pointerup', fin);
  };

  return (
    <svg ref={svg} viewBox={`${x0} ${z0} ${w} ${h}`} className="w-full touch-none select-none rounded-xl bg-slate-950/70" role="img" aria-label="Planta del recinto">
      <defs>
        <pattern id="rayas" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.2" height="3" fill="#ef4444" opacity="0.7" /></pattern>
      </defs>
      {geo.map((g) => {
        const oculto = ocultos?.has(g.id);
        return (
          <g key={g.id} onClick={() => onToggleSector?.(g.id)} className={onToggleSector ? 'cursor-pointer' : ''}>
            <polygon points={g.hull.map((p) => p.join(',')).join(' ')} fill={g.color} fillOpacity={oculto ? 0.15 : 0.7} stroke={oculto ? '#ef4444' : '#0f172a'} strokeWidth={0.4} strokeDasharray={oculto ? '1.5 1' : undefined}>
              <title>{`${g.tribuna.replaceAll('_', ' ')} · sector ${g.numero}${oculto ? ' (oculto)' : ''}`}</title>
            </polygon>
            {oculto && <polygon points={g.hull.map((p) => p.join(',')).join(' ')} fill="url(#rayas)" pointerEvents="none" />}
          </g>
        );
      })}
      {cancha && <rect x={-cancha.ancho / 2} y={-cancha.largo / 2} width={cancha.ancho} height={cancha.largo} rx="1" fill="#15803d" fillOpacity="0.85" stroke="#dcfce7" strokeWidth="0.5" pointerEvents="none" />}
      {areas.map((a, ai) => (
        <g key={ai} transform={`translate(${a.x} ${a.z}) rotate(${(-(a.giro || 0) * 180) / Math.PI})`} onPointerDown={(e) => arrastrarArea(e, ai)} className="cursor-move">
          <rect x={-a.ancho / 2} y={-a.fondo / 2} width={a.ancho} height={a.fondo} fill={a.color} fillOpacity={a.tipo === 'PALCO' ? 0.9 : 0.55} stroke={ai === areaSel ? '#fff' : a.color} strokeWidth={ai === areaSel ? 0.8 : 0.4} />
          <text y="1.4" textAnchor="middle" fontSize="3.6" fill="#fff" pointerEvents="none" transform={`rotate(${((a.giro || 0) * 180) / Math.PI})`}>{a.nombre}</text>
        </g>
      ))}
      {tarima && (
        <g transform={`translate(${tarima.x} ${tarima.z}) rotate(${(-tarima.giro * 180) / Math.PI})`} onPointerDown={arrastrar} className="cursor-move">
          <rect x={-tarima.ancho / 2} y={-tarima.fondo / 2} width={tarima.ancho} height={tarima.fondo} fill="#7c3aed" stroke="#ddd6fe" strokeWidth="0.6" />
          <polygon points={`${-3},${tarima.fondo / 2} ${3},${tarima.fondo / 2} 0,${tarima.fondo / 2 + 5}`} fill="#ddd6fe" />
          <text y="1.6" textAnchor="middle" fontSize="5" fill="#fff" pointerEvents="none" transform={`rotate(${(tarima.giro * 180) / Math.PI})`}>TARIMA</text>
        </g>
      )}
    </svg>
  );
}
