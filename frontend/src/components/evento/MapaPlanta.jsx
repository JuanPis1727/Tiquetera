import { useMemo, useRef } from 'react';
import { geometriaSectores } from '../../lib/escenario.js';

const snap = (v) => Math.round(v * 2) / 2; // a 0,5 m
const limitar = (v, min, max) => Math.max(min, Math.min(max, v));

/** Manijas de un objeto con centro (x, z), giro y tamaño; `aplicar(parche)` recibe los campos que cambian. `u`: tamaño de manija en unidades del plano. */
function Manijas({ svgRef, obj, aplicar, lim, u }) {
  const aPlano = (ev) => {
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svgRef.current.getScreenCTM().inverse());
    return { x: p.x, z: p.y };
  };
  const th = -(obj.giro || 0), c = Math.cos(th), s = Math.sin(th);
  const aLocal = (p, o) => ({ x: (p.x - o.x) * c + (p.z - o.z) * s, y: -(p.x - o.x) * s + (p.z - o.z) * c });
  const redimensionar = (ev, sx, sy) => {
    ev.preventDefault(); ev.stopPropagation();
    const el = ev.currentTarget; el.setPointerCapture(ev.pointerId);
    const o0 = { x: obj.x, z: obj.z, ancho: obj.ancho, fondo: obj.fondo };
    const mover = (e) => {
      const q = aLocal(aPlano(e), o0); // el borde opuesto queda fijo; el centro se desplaza la mitad de lo que crece
      let ancho = o0.ancho, fondo = o0.fondo, cx = 0, cy = 0;
      if (sx) { ancho = limitar(snap(sx * q.x + o0.ancho / 2), lim.min, lim.anchoMax); cx = (sx * (ancho - o0.ancho)) / 2; }
      if (sy) { fondo = limitar(snap(sy * q.y + o0.fondo / 2), lim.min, lim.fondoMax); cy = (sy * (fondo - o0.fondo)) / 2; }
      aplicar({ ancho, fondo, x: +(o0.x + cx * c - cy * s).toFixed(2), z: +(o0.z + cx * s + cy * c).toFixed(2) });
    };
    const fin = () => { el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', fin); };
    el.addEventListener('pointermove', mover); el.addEventListener('pointerup', fin);
  };
  const girar = (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    const el = ev.currentTarget; el.setPointerCapture(ev.pointerId);
    const mover = (e) => {
      const p = aPlano(e);
      let giro = -(Math.atan2(p.z - obj.z, p.x - obj.x) + Math.PI / 2); // el círculo apunta hacia el puntero
      giro = Math.round(giro / (Math.PI / 36)) * (Math.PI / 36);       // de 5° en 5°
      aplicar({ giro: ((giro + Math.PI * 3) % (Math.PI * 2)) - Math.PI });
    };
    const fin = () => { el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', fin); };
    el.addEventListener('pointermove', mover); el.addEventListener('pointerup', fin);
  };
  const puntos = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  const cursor = (sx, sy) => (sx && sy ? (sx * sy > 0 ? 'nwse-resize' : 'nesw-resize') : sx ? 'ew-resize' : 'ns-resize');
  return (
    <g transform={`translate(${obj.x} ${obj.z}) rotate(${(th * 180) / Math.PI})`}>
      <rect x={-obj.ancho / 2} y={-obj.fondo / 2} width={obj.ancho} height={obj.fondo} fill="none" stroke="#fff" strokeWidth={0.5 * u} strokeDasharray={`${2 * u} ${1.5 * u}`} pointerEvents="none" />
      <line x1="0" y1={-obj.fondo / 2} x2="0" y2={-obj.fondo / 2 - 6 * u} stroke="#fff" strokeWidth={0.5 * u} pointerEvents="none" />
      <circle cx="0" cy={-obj.fondo / 2 - 7.5 * u} r={2.2 * u} fill="#10b981" stroke="#fff" strokeWidth={0.6 * u} style={{ cursor: 'grab' }} onPointerDown={girar}><title>Girar</title></circle>
      {puntos.map(([sx, sy]) => (
        <rect key={`${sx},${sy}`} x={(sx * obj.ancho) / 2 - 1.6 * u} y={(sy * obj.fondo) / 2 - 1.6 * u} width={3.2 * u} height={3.2 * u} fill="#fff" stroke="#0f172a" strokeWidth={0.5 * u}
          style={{ cursor: cursor(sx, sy) }} onPointerDown={(e) => redimensionar(e, sx, sy)}><title>Arrastra para cambiar el tamaño</title></rect>
      ))}
    </g>
  );
}

/**
 * Vista en planta del recinto: sectores, cancha y tarima. La tarima se arrastra; un clic en un sector
 * lo oculta/muestra (sectores sin vista). El objeto activo (tarima o área seleccionada) muestra manijas como una imagen
 * de Word: esquinas y bordes para agrandar, y un círculo para girar. Coordenadas del visor: x → derecha, z → abajo.
 */
export default function MapaPlanta({ catalogo, tarima, ocultos, onTarima, onToggleSector, areas = [], areaSel = null, onArea, onAreaMover, onAreaCambio }) {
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
          <rect x={-tarima.ancho / 2} y={-tarima.fondo / 2} width={tarima.ancho} height={tarima.fondo} fill="#334155" stroke="#22d3ee" strokeWidth="0.6" />
          {tarima.pasarelaLargo > 0 && <rect x={-tarima.pasarelaAncho / 2} y={tarima.fondo / 2} width={tarima.pasarelaAncho} height={tarima.pasarelaLargo} fill="#475569" stroke="#22d3ee" strokeWidth="0.4" />}
          {tarima.pasarelaLargo > 0 && tarima.islaAncho > 0 && <rect x={-tarima.islaAncho / 2} y={tarima.fondo / 2 + tarima.pasarelaLargo} width={tarima.islaAncho} height={tarima.islaFondo} fill="#334155" stroke="#22d3ee" strokeWidth="0.4" />}
          {!tarima.pasarelaLargo && <polygon points={`${-3},${tarima.fondo / 2} ${3},${tarima.fondo / 2} 0,${tarima.fondo / 2 + 5}`} fill="#ddd6fe" />}
          <text y="1.6" textAnchor="middle" fontSize="5" fill="#fff" pointerEvents="none" transform={`rotate(${(tarima.giro * 180) / Math.PI})`}>TARIMA</text>
        </g>
      )}
      {onTarima && tarima && <Manijas svgRef={svg} u={w / 110} obj={tarima} aplicar={(patch) => onTarima({ ...tarima, ...patch })} lim={{ min: 2, anchoMax: 120, fondoMax: 80 }} />}
      {onAreaCambio && areas[areaSel] && <Manijas svgRef={svg} u={w / 110} obj={areas[areaSel]} aplicar={(patch) => onAreaCambio(areaSel, patch)} lim={{ min: 2, anchoMax: 200, fondoMax: 200 }} />}
    </svg>
  );
}
