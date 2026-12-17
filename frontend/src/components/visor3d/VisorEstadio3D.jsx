import { forwardRef, Suspense, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import AreasEvento, { ojosEn } from './AreasEvento.jsx';
import Tarima from './TarimaModelos.jsx';
import { MATERIAL_SILLA, SILLA, SILLA_ANCHO, SILLA_FONDO, SILLA_SIN } from './SillaEvento.js';
import { ALTURA_CENTRO_SILLA, ALTURA_OJOS_SENTADO, COLOR, E } from '../../lib/estados.js';

const VISTA_GENERAL = { pos: [170, 130, 190], mira: [0, 0, 0] };
// La cancha de algunos modelos se ve grande respecto a las tribunas: cada recinto trae su escala (EscalaCancha).
const esCancha = (n) => /^(Cancha_Franja_|Lineas_Cancha|Arco_|Red_Arco_)/.test(n);
function ajustarCancha(scene, escala = 1) {
  if (scene.userData.canchaAjustada || escala === 1) return; // la escena está en caché: se ajusta una sola vez
  scene.userData.canchaAjustada = true;
  scene.traverse((o) => {
    if (!esCancha(o.name)) return;
    o.position.x *= escala; o.position.z *= escala;
    if (/^(Cancha_Franja_|Lineas_Cancha)/.test(o.name)) o.scale.multiplyScalar(escala); // los arcos conservan su tamaño real
  });
}
const LIBRE_RADIO_CLICK = 5; // px: más que esto se considera arrastre, no clic

const GRIS_AGOTADO = new THREE.Color('#3a4352');
/** Marca y pinta de gris los sectores sin un puesto libre (ni mío). Fuera del componente: muta las mallas del modelo. */
function pintarAgotados(sectores, porSector, est, mias) {
  for (const m of sectores) {
    const ids = porSector.get(m.userData.sectorId) ?? [];
    let vendibles = 0, libres = 0, mio = false;
    for (const i of ids) { const e = est[i]; if (e !== E.OCULTO) vendibles++; if (e === E.LIBRE) libres++; if (mias.has(i)) mio = true; }
    const agotado = (vendibles > 0 && libres === 0 && !mio) || (ids.length > 0 && vendibles === 0); // agotado, o sin vista por la tarima
    m.userData.agotado = agotado;
    m.userData.base = agotado ? GRIS_AGOTADO : m.userData.original;
    if (m.material.color && m.userData.base) m.material.color.copy(m.userData.base);
  }
}
const tmp = new THREE.Object3D();
const color = new THREE.Color();
const MAX_DETALLE = 9000; // sillas detalladas a la vez (≈ 750 mil triángulos)
const BLANCO = new THREE.Color('#ffffff');

/** Color de un puesto según su estado, selección, recomendación y filtros. `c` es el contexto de pintado. */
function colorPuesto(idx, c, out) {
  const e = c.est[idx];
  if (c.marcados.has(idx)) return out.set(COLOR.destacada);
  if (c.mias.has(idx)) return out.set(COLOR.mia);
  if (e !== E.LIBRE) return out.set(COLOR.ocupada);
  const pasa = (!c.filtro.tribuna || tribunaDe(c.catalogo, c.a.sectorId[idx]) === c.filtro.tribuna) && (c.filtro.precioMax == null || c.precio[idx] <= c.filtro.precioMax);
  if (!pasa) return out.set(COLOR.atenuada);
  return c.modoColor === 'real' ? out.copy(c.coloresSector.get(c.a.sectorId[idx])) : out.set(COLOR.libre);
}

/** Escena 3D: estadio (.glb), sillas instanciadas, sectores interactivos, tarima y cámara. */
const Escena = ({ apiRef, glbUrl, catalogo, disp, estado, version, precio, mias, modoColor, filtro, destacados, nivel, onNivel, onSector, onHoverSector, onHoverSeat, onSeat, onArea, areaSel, sectorEnfoque }) => {
  const { scene } = useLoader(GLTFLoader, glbUrl, (loader) => loader.setMeshoptDecoder(MeshoptDecoder));
  ajustarCancha(scene, catalogo.recinto.escalaCancha);
  const { gl, camera, raycaster } = useThree();
  const controlsRef = useRef(null);
  const conRef = useRef(null);
  const sinRef = useRef(null);
  const detConRef = useRef(null);   // sillas detalladas con espaldar del sector en el que se está y sus vecinos
  const detSinRef = useRef(null);   // ... y sin espaldar (tribunas Norte y Sur)
  const ctxRef = useRef(null);      // contexto de pintado, para recolorear un puesto suelto
  const areasRef = useRef(null);
  const areas = useMemo(() => disp.areas ?? [], [disp.areas]);

  const a = catalogo.asientos;
  const n = a.id.length;

  // Maestras de silla (dos mallas) y su matriz de nodo: el .glb está cuantizado (meshopt), así que
  // la transformación del nodo forma parte de la geometría y se compone con la de cada instancia.
  const maestras = useMemo(() => {
    const con = scene.getObjectByName('Silla_Maestra_ConEspaldar'), sin = scene.getObjectByName('Silla_Maestra_SinEspaldar');
    [con, sin].forEach((m) => { if (m) { m.visible = false; m.updateWorldMatrix(true, false); } });
    return { con, sin };
  }, [scene]);

  // Índices del catálogo por tipo de silla y por sector
  const grupos = useMemo(() => {
    const con = [], sin = [], porSector = new Map();
    for (let i = 0; i < n; i++) {
      (a.espaldar[i] ? con : sin).push(i);
      const l = porSector.get(a.sectorId[i]); if (l) l.push(i); else porSector.set(a.sectorId[i], [i]);
    }
    return { con: Int32Array.from(con), sin: Int32Array.from(sin), porSector };
  }, [a, n]);

  // Sillas detalladas solo para el sector en el que se está (LOD): las 44.826 del estadio siguen siendo simples
  // Centro en planta de cada sector
  const centros = useMemo(() => {
    const m = new Map();
    for (const [id, ids] of grupos.porSector) { let cx = 0, cz = 0; for (const i of ids) { cx += a.x[i]; cz += a.z[i]; } m.set(id, [cx / ids.length, cz / ids.length]); }
    return m;
  }, [grupos, a]);
  // El sector enfocado y los cercanos (hasta 9.000 sillas) se dibujan con la silla detallada, para que no se noten dos modelos
  const { detIds, detSectores } = useMemo(() => {
    const ids = [], set = new Set(), c0 = sectorEnfoque != null ? centros.get(sectorEnfoque) : null;
    if (!c0) return { detIds: ids, detSectores: set };
    const orden = [...centros].map(([id, c]) => [id, Math.hypot(c[0] - c0[0], c[1] - c0[1])]).filter(([, d]) => d <= 90).sort((p, q) => p[1] - q[1]);
    for (const [id] of orden) {
      const l = grupos.porSector.get(id);
      if (ids.length + l.length > MAX_DETALLE) break;
      for (const i of l) ids.push(i);
      set.add(id);
    }
    return { detIds: ids, detSectores: set };
  }, [centros, grupos, sectorEnfoque]);
  const detCon = useMemo(() => detIds.filter((i) => a.espaldar[i]), [detIds, a]);
  const detSin = useMemo(() => detIds.filter((i) => !a.espaldar[i]), [detIds, a]);
  const maxDet = Math.min(n, MAX_DETALLE);
  const medida = useMemo(() => { // huella y base de la silla maestra, para que la detallada ocupe lo mismo
    const nodo = maestras.con ?? maestras.sin; if (!nodo) return null;
    const g = nodo.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox.clone().applyMatrix4(nodo.matrixWorld), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    return { ox: c.x, oy: b.min.y, oz: c.z, s: THREE.MathUtils.clamp(Math.min(sz.x / SILLA_ANCHO, sz.z / SILLA_FONDO) * 0.95, 0.3, 2.5) };
  }, [maestras]);

  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, metalness: 0.05 }), []);

  // Sectores interactivos: solo ellos reciben raycast (el resto del estadio se ignora para mantener los 60 FPS)
  const sectores = useMemo(() => {
    const porMesh = new Map(catalogo.sectores.map((s) => [s.nombreMesh, s]));
    const lista = [];
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const s = porMesh.get(o.name);
      if (s) {
        o.material = o.material.clone();
        o.userData = { sectorId: s.id, base: o.material.color?.clone(), original: o.material.color?.clone() };
        lista.push(o);
      } else {
        o.raycast = () => {};
      }
    });
    return lista;
  }, [scene, catalogo]);

  // Hacia dónde mira cada silla: perpendicular a su fila (según sus vecinas) y hacia la cancha, así las filas quedan derechas
  const giros = useMemo(() => {
    const c = catalogo.recinto.cancha, esc = catalogo.recinto.escalaCancha || 1;
    const hx = ((c?.ancho ?? 54) / 2) * esc, hz = ((c?.largo ?? 84) / 2) * esc;
    const out = new Float32Array(n), filas = new Map();
    for (let i = 0; i < n; i++) { const k = a.sectorId[i] + '|' + a.fila[i]; const l = filas.get(k); if (l) l.push(i); else filas.set(k, [i]); }
    for (const l of filas.values()) {
      l.sort((p, q) => a.numero[p] - a.numero[q]);
      for (let j = 0; j < l.length; j++) {
        const i = l[j], p0 = l[Math.max(0, j - 2)], p1 = l[Math.min(l.length - 1, j + 2)];
        const px = THREE.MathUtils.clamp(a.x[i], -hx, hx) - a.x[i], pz = THREE.MathUtils.clamp(a.z[i], -hz, hz) - a.z[i]; // hacia la cancha
        let tx = a.x[p1] - a.x[p0], tz = a.z[p1] - a.z[p0];
        const len = Math.hypot(tx, tz);
        let nx = px, nz = pz;
        if (len > 0.01) { tx /= len; tz /= len; nx = -tz; nz = tx; if (nx * px + nz * pz < 0) { nx = -nx; nz = -nz; } }
        out[i] = Math.atan2(nx, nz);
      }
    }
    return out;
  }, [catalogo, a, n]);

  const objetivo = useMemo(() => new THREE.Vector3(...disp.target), [disp.target]);

  // Posición y orientación de cada silla (solo se recalcula si cambia la fecha/escenario)
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    for (const [mesh, ids, nodo] of [[conRef.current, grupos.con, maestras.con], [sinRef.current, grupos.sin, maestras.sin]]) {
      if (!mesh || !nodo) continue;
      ids.forEach((idx, k) => {
        const y = a.y[idx] - ALTURA_CENTRO_SILLA;
        tmp.position.set(a.x[idx], y, a.z[idx]);
        tmp.rotation.set(0, giros[idx], 0); // derechas: perpendiculares a su fila
        tmp.scale.setScalar(detSectores.has(a.sectorId[idx]) ? 0 : 1); // donde hay silla detallada se oculta la simple
        tmp.updateMatrix();
        m.multiplyMatrices(tmp.matrix, nodo.matrixWorld);
        mesh.setMatrixAt(k, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (medida) {
      const loc = new THREE.Matrix4().compose(new THREE.Vector3(medida.ox, medida.oy, medida.oz), new THREE.Quaternion(), new THREE.Vector3(medida.s, medida.s, medida.s));
      for (const [det, ids] of [[detConRef.current, detCon], [detSinRef.current, detSin]]) {
        if (!det) continue;
        ids.forEach((idx, k) => {
          const y = a.y[idx] - ALTURA_CENTRO_SILLA;
          tmp.position.set(a.x[idx], y, a.z[idx]); tmp.rotation.set(0, giros[idx], 0); tmp.scale.setScalar(1); tmp.updateMatrix();
          m.multiplyMatrices(tmp.matrix, loc); det.setMatrixAt(k, m);
        });
        det.count = ids.length; det.instanceMatrix.needsUpdate = true;
        det.boundingSphere = null; det.boundingBox = null; // el raycast reutiliza la esfera: hay que recalcularla
      }
    }
  }, [a, grupos, maestras, giros, detSectores, detCon, detSin, medida]);

  // Colores según estado / modo / filtros: solo se tocan los colores, nunca la geometría
  const coloresSector = useMemo(() => new Map(catalogo.sectores.map((s) => [s.id, new THREE.Color(s.colorHex || '#888888')])), [catalogo]);
  useLayoutEffect(() => {
    const est = estado.current;
    if (!est) return;
    const ctx = { est, marcados: destacados, mias, filtro, precio, catalogo, a, modoColor, coloresSector };
    ctxRef.current = ctx;
    for (const [mesh, ids] of [[conRef.current, grupos.con], [sinRef.current, grupos.sin], [detConRef.current, detCon], [detSinRef.current, detSin]]) {
      if (!mesh) continue;
      ids.forEach((idx, k) => { colorPuesto(idx, ctx, color); mesh.setColorAt(k, color); });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, mias, modoColor, filtro, destacados, grupos, precio, catalogo, detCon, detSin]);

  // Sector agotado (sin un puesto libre ni mío): toda su estructura en gris
  useLayoutEffect(() => {
    const est = estado.current; if (!est) return;
    pintarAgotados(sectores, grupos.porSector, est, mias);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectores, grupos, version, mias]);

  // ── Cámara: tres niveles ──────────────────────────────────────────────────────────────────────
  const soltarLimites = useCallback(() => {
    const c = controlsRef.current; if (!c) return;
    c.minAzimuthAngle = -Infinity; c.maxAzimuthAngle = Infinity;
    c.minPolarAngle = 0.05; c.maxPolarAngle = Math.PI / 2.05;
    c.minDistance = 12; c.maxDistance = 450;
    c.dollySpeed = 1; c.truckSpeed = 2;
  }, []);

  const centroDe = useCallback((ids) => {
    const c = new THREE.Vector3();
    ids.forEach((i) => c.add(tmp.position.set(a.x[i], a.y[i], a.z[i])));
    return c.divideScalar(ids.length || 1);
  }, [a]);

  const volarA = useCallback((centro, atras, alto) => {
    const c = controlsRef.current; if (!c) return;
    soltarLimites();
    const dir = new THREE.Vector3(-centro.x, 0, -centro.z).normalize();
    return c.setLookAt(centro.x + dir.x * atras, centro.y + alto, centro.z + dir.z * atras, centro.x, centro.y, centro.z, true);
  }, [soltarLimites]);

  // Pone la cámara en los ojos de alguien y la orienta hacia el escenario; desde ahí se puede mirar 180° sin desplazarse
  const mirarDesde = useCallback(async (ojos, sectorId) => {
    const c = controlsRef.current; if (!c) return;
    soltarLimites(); c.minDistance = 0.01; c.maxDistance = 60;
    const dir = objetivo.clone().sub(ojos).normalize();
    onNivel('pov', sectorId);
    await c.setLookAt(ojos.x, ojos.y, ojos.z, ojos.x + dir.x * 0.01, ojos.y + dir.y * 0.01, ojos.z + dir.z * 0.01, true);
    c.dollySpeed = 0; c.truckSpeed = 0;
    c.minAzimuthAngle = c.azimuthAngle - Math.PI / 2; c.maxAzimuthAngle = c.azimuthAngle + Math.PI / 2;
    c.minPolarAngle = Math.PI * 0.18; c.maxPolarAngle = Math.PI * 0.82;
  }, [objetivo, onNivel, soltarLimites]);

  useImperativeHandle(apiRef, () => ({
    general() { soltarLimites(); onNivel('general', null); controlsRef.current?.setLookAt(...VISTA_GENERAL.pos, ...VISTA_GENERAL.mira, true); },
    sector(sectorId) {
      const ids = grupos.porSector.get(sectorId); if (!ids?.length) return;
      const centro = centroDe(ids); let r = 0; ids.forEach((i) => { r = Math.max(r, Math.hypot(a.x[i] - centro.x, a.z[i] - centro.z)); });
      onNivel('sector', sectorId); volarA(centro, 16 + r * 1.5, 8 + r * 0.7); // encuadra todo el sector, con sus sillas legibles
    },
    grupo(idxs) {
      if (!idxs.length) return;
      const centro = centroDe(idxs);
      let r = 0; idxs.forEach((i) => { r = Math.max(r, Math.hypot(a.x[i] - centro.x, a.z[i] - centro.z)); });
      onNivel('sector', a.sectorId[idxs[0]]); volarA(centro, 14 + r * 2, 7);
    },
    punto(x, z) { onNivel('sector', null); volarA(new THREE.Vector3(x, 1, z), 34, 24); },
    puesto(idx) {
      const ojos = new THREE.Vector3(a.x[idx], a.y[idx] - ALTURA_CENTRO_SILLA + ALTURA_OJOS_SENTADO, a.z[idx]);
      return mirarDesde(ojos, a.sectorId[idx]);
    },
    // Vista desde una zona de cancha, un palco o una de sus sillas hacia la tarima
    areaPOV(ai, u) {
      const ar = areas[ai]; if (!ar) return;
      return mirarDesde(ojosEn(ar, u), null);
    },
  }), [a, areas, grupos, onNivel, soltarLimites, volarA, centroDe, mirarDesde]);

  useEffect(() => { // posición inicial
    soltarLimites();
    controlsRef.current?.setLookAt(...VISTA_GENERAL.pos, ...VISTA_GENERAL.mira, false);
  }, [soltarLimites]);

  // ── Picking manual (clic y hover de sectores) ─────────────────────────────────────────────────
  useEffect(() => {
    const el = gl.domElement;
    const ndc = new THREE.Vector2();
    let ultimo = null, desde = null, hoverTimer = 0, hover = null;
    const silla = { k: -1, malla: null };
    const apuntar = (ev) => {
      const r = el.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
    };
    const pintarHover = (sectorId) => {
      sectores.forEach((m) => {
        const on = m.userData.sectorId === sectorId;
        if (m.material.color && m.userData.base) m.material.color.copy(m.userData.base).offsetHSL(0, 0, on && !m.userData.agotado ? 0.18 : 0);
      });
    };
    const down = (ev) => { desde = { x: ev.clientX, y: ev.clientY }; };
    const up = (ev) => {
      if (!desde || Math.hypot(ev.clientX - desde.x, ev.clientY - desde.y) > LIBRE_RADIO_CLICK) return;
      apuntar(ev);
      if (areasRef.current) { // zonas de cancha y palcos: se pueden tocar desde cualquier nivel
        const h = raycaster.intersectObject(areasRef.current, true).find((x) => x.object.userData.areaIdx !== undefined);
        if (h) {
          const u = h.object.userData;
          if (u.sillas && h.instanceId !== undefined && onSeat) onSeat(u.inicio + h.instanceId); else onArea?.(u.areaIdx);
          return;
        }
      }
      if (nivel !== 'general') {
        const hits = raycaster.intersectObjects([detConRef.current, detSinRef.current, conRef.current, sinRef.current].filter(Boolean), false);
        for (const h of hits) {
          const lista = h.object === detConRef.current ? detCon : h.object === detSinRef.current ? detSin : h.object === conRef.current ? grupos.con : grupos.sin;
          const idx = lista[h.instanceId];
          if (idx !== undefined && estado.current[idx] !== E.OCULTO) { onSeat(idx); return; }
        }
      }
      const h = raycaster.intersectObjects(sectores, false)[0];
      if (h && estado.current) onSector(h.object.userData.sectorId);
    };
    const move = (ev) => {
      ultimo = ev;
      if (hoverTimer || nivel === 'pov') return;
      hoverTimer = window.setTimeout(() => {
        hoverTimer = 0;
        apuntar(ultimo);
        const dets = [[detConRef.current, detCon], [detSinRef.current, detSin]].filter(([d]) => d && d.count);
        if (dets.length && nivel === 'sector') { // en un sector: la silla bajo el mouse se resalta y muestra su fila, puesto y precio
          const hs = raycaster.intersectObjects(dets.map(([d]) => d), false)[0];
          const malla = hs ? hs.object : null, k = hs ? hs.instanceId : -1;
          if (malla !== silla.malla || k !== silla.k) {
            if (silla.malla && silla.k >= 0 && ctxRef.current) {
              colorPuesto((silla.malla === detConRef.current ? detCon : detSin)[silla.k], ctxRef.current, color); silla.malla.setColorAt(silla.k, color); silla.malla.instanceColor.needsUpdate = true;
            }
            if (malla) { malla.setColorAt(k, BLANCO); malla.instanceColor.needsUpdate = true; }
            silla.malla = malla; silla.k = k;
          }
          onHoverSeat?.(malla ? { idx: (malla === detConRef.current ? detCon : detSin)[k], x: ultimo.clientX, y: ultimo.clientY } : null);
        } else if (silla.k >= 0) { silla.k = -1; silla.malla = null; onHoverSeat?.(null); }
        const h = raycaster.intersectObjects(sectores, false)[0];
        const id = h ? h.object.userData.sectorId : null;
        if (id !== hover) { hover = id; pintarHover(id); }
        onHoverSector(id == null ? null : { sectorId: id, x: ultimo.clientX, y: ultimo.clientY });
      }, 60);
    };
    const salir = () => { hover = null; pintarHover(null); onHoverSector(null); onHoverSeat?.(null); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up);
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', salir);
    return () => {
      clearTimeout(hoverTimer);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up);
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', salir);
    };
  }, [gl, camera, raycaster, sectores, grupos, estado, nivel, onSeat, onArea, onSector, onHoverSector, onHoverSeat, detCon, detSin, n]);

  // ── Liberación de memoria WebGL al desmontar ──────────────────────────────────────────────────
  // El modelo (scene) pertenece a la caché de useLoader y se comparte entre montajes: no se libera aquí
  // (borrar la caché en el cleanup provoca recargas infinitas con StrictMode). Se liberan los recursos propios.
  useEffect(() => () => {
    material.dispose();
    conRef.current?.dispose(); sinRef.current?.dispose(); detConRef.current?.dispose(); detSinRef.current?.dispose();
  }, [material]);

  const t = disp.tarima;
  return (
    <>
      <color attach="background" args={['#0b1220']} />
      <hemisphereLight args={['#cfe3ff', '#1b2433', 1.1]} />
      <directionalLight position={[120, 220, 90]} intensity={1.4} />
      <CameraControls ref={controlsRef} makeDefault smoothTime={0.35} draggingSmoothTime={0.12} />
      <primitive object={scene} />
      {maestras.con && <instancedMesh key={`con-${n}-${maestras.con.uuid}`} ref={conRef} args={[maestras.con.geometry, material, grupos.con.length]} frustumCulled={false} />}
      {maestras.sin && <instancedMesh key={`sin-${n}-${maestras.sin.uuid}`} ref={sinRef} args={[maestras.sin.geometry, material, grupos.sin.length]} frustumCulled={false} />}
      <instancedMesh key={`detc-${maxDet}`} ref={detConRef} args={[SILLA, MATERIAL_SILLA, maxDet]} count={0} frustumCulled={false} />
      <instancedMesh key={`dets-${maxDet}`} ref={detSinRef} args={[SILLA_SIN, MATERIAL_SILLA, maxDet]} count={0} frustumCulled={false} />
      {areas.length > 0 && <AreasEvento grupoRef={areasRef} areas={areas} desde={n} estado={estado} version={version} mias={mias} seleccionada={areaSel} mira={t ? [t.x, t.z] : null} />}
      {t && <Tarima t={t} />}
    </>
  );
};

const cacheTribuna = new WeakMap();
function tribunaDe(catalogo, sectorId) {
  let m = cacheTribuna.get(catalogo);
  if (!m) { m = new Map(catalogo.sectores.map((s) => [s.id, s.tribuna])); cacheTribuna.set(catalogo, m); }
  return m.get(sectorId);
}

const VisorEstadio3D = forwardRef(function VisorEstadio3D(props, ref) {
  return (
    <Canvas dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance' }} camera={{ fov: 50, near: 0.05, far: 1500 }}>
      <Suspense fallback={null}>
        <Escena apiRef={ref} {...props} />
      </Suspense>
    </Canvas>
  );
});

export default VisorEstadio3D;
