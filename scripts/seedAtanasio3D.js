// Siembra el recinto Atanasio Girardot (catálogo físico ÚNICO de 44.826 asientos), sus escenarios,
// y 3 fechas demo cuyo inventario se clona con dbo.sp_InicializarInventarioEvento.
// Idempotente. Uso: npm run seed:3d
const sequelize = require('../backend/config/db.config');
const asientos = require('../public/data/atanasio_asientos.json');

const LOTE = 1000; // máximo de filas por INSERT ... VALUES en SQL Server
const RECINTO = 'Estadio Atanasio Girardot';
const MODELO = '/models/atanasio_girardot.glb';

// Plantilla de precios DEMO en COP por tribuna (SectoresRecinto.PrecioBase): reemplazar por la tarifa real.
const PRECIOS = {
  Occidental_Platea_VIP: 350000, Occidental_Baja: 220000, Occidental_Alta: 150000,
  Oriental_Baja: 120000, Oriental_Alta: 90000,
  Norte_Baja: 70000, Sur_Baja: 70000, Norte_Alta: 50000, Sur_Alta: 50000,
};

// Escenarios. La cancha mide ≈ ±43 m en x y ±58 m en z (inicio de las bandejas bajas).
// Tarima: centro de su base, ancho (x), fondo (z), alto. Target = punto al que miran sillas y cámara POV.
const ESCENARIOS = {
  FUTBOL_360:       { target: [0, 1, 0],    tarima: null,                    ocultos: [] },
  CONCIERTO_SUR:    { target: [0, 4.2, 44], tarima: [0, 0, 44, 40, 16, 2.5],  ocultos: ['Sur_Baja'] },
  CONCIERTO_NORTE:  { target: [0, 4.2, -44], tarima: [0, 0, -44, 40, 16, 2.5], ocultos: ['Norte_Baja'] },
  CONCIERTO_CENTRO: { target: [0, 4.2, 0],  tarima: [0, 0, 0, 24, 16, 2.5],   ocultos: [] },
};

// Fechas demo: una función por día; cada una con su escenario.
const FECHAS = [
  { nombre: 'Fecha 1 - Viernes (partido)', dias: 30, tipo: 'FUTBOL_360' },
  { nombre: 'Fecha 2 - Sábado (concierto, tarima Sur)', dias: 31, tipo: 'CONCIERTO_SUR' },
  { nombre: 'Fecha 3 - Domingo (concierto, tarima Norte)', dias: 32, tipo: 'CONCIERTO_NORTE' },
];
const NOMBRE_LEGADO = 'Evento demo - Estadio Atanasio Girardot (3D)';

const q = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction, logging: false });
const one = async (sql, rep, t) => (await q(sql, rep, t))[0][0];

(async () => {
  const t0 = Date.now();
  const ids = [];
  await sequelize.transaction(async (t) => {
    // 1) Recinto
    let u = await one('SELECT id FROM dbo.UbicacionesEvento WHERE nombre = :n', { n: RECINTO }, t);
    if (!u) {
      await q(`INSERT INTO dbo.UbicacionesEvento (nombre, direccion, ciudad, capacidad, ModeloGlbUrl, TargetDefaultX, TargetDefaultY, TargetDefaultZ)
               VALUES (:n, 'Calle 48 # 73-10', 'Medellín', :cap, :glb, 0, 1, 0)`, { n: RECINTO, cap: asientos.length, glb: MODELO }, t);
      u = await one('SELECT id FROM dbo.UbicacionesEvento WHERE nombre = :n', { n: RECINTO }, t);
    } else {
      await q('UPDATE dbo.UbicacionesEvento SET ModeloGlbUrl = :glb, capacidad = :cap WHERE id = :id', { glb: MODELO, cap: asientos.length, id: u.id }, t);
    }
    // En una base nueva la migración 008 corre ANTES de que exista este recinto, así que su UPDATE no lo alcanza:
    // se marca aquí como recinto con modelo 3D (slug, medidas de la cancha y escala del visor).
    await q(`UPDATE dbo.UbicacionesEvento SET Slug = 'atanasio-girardot', Tiene3D = 1, CanchaLargo = 83.8, CanchaAncho = 54.4, EscalaCancha = 0.8 WHERE id = :id`, { id: u.id }, t);
    const ubicacionId = u.id;

    // 2) Sectores del recinto (119)
    const sectores = new Map();
    for (const a of asientos) {
      if (!sectores.has(a.sector)) sectores.set(a.sector, { ...a, capacidad: 0 });
      sectores.get(a.sector).capacidad++;
    }
    for (const s of sectores.values()) {
      await q(`MERGE dbo.SectoresRecinto AS d USING (SELECT :u AS ubicacionId, :n AS NombreMesh) AS s ON d.ubicacionId = s.ubicacionId AND d.NombreMesh = s.NombreMesh
               WHEN MATCHED THEN UPDATE SET Tribuna = :tri, NumeroSector = :ns, ColorHex = :c, TieneEspaldar = :esp, PrecioBase = :p, Capacidad = :cap
               WHEN NOT MATCHED THEN INSERT (ubicacionId, NombreMesh, Tribuna, NumeroSector, ColorHex, TieneEspaldar, PrecioBase, Capacidad)
                 VALUES (:u, :n, :tri, :ns, :c, :esp, :p, :cap);`,
      { u: ubicacionId, n: s.sector, tri: s.tribuna, ns: s.numero_sector, c: s.color_hex, esp: s.tiene_espaldar ? 1 : 0, p: PRECIOS[s.tribuna] ?? 50000, cap: s.capacidad }, t);
    }
    const [sec] = await q('SELECT id, NombreMesh FROM dbo.SectoresRecinto WHERE ubicacionId = :u', { u: ubicacionId }, t);
    const sectorId = new Map(sec.map((x) => [x.NombreMesh, x.id]));

    // 3) Catálogo físico (una sola vez por recinto)
    const { n: enCatalogo } = await one('SELECT COUNT(*) n FROM dbo.CatalogoAsientosRecinto WHERE ubicacionId = :u', { u: ubicacionId }, t);
    if (enCatalogo === asientos.length && !process.argv.includes('--forzar')) {
      console.log(`Catálogo ya sembrado (${enCatalogo} asientos).`);
    } else {
      await q('DELETE FROM dbo.InventarioAsientos WHERE eventoId IN (SELECT id FROM dbo.Eventos WHERE ubicacionId = :u)', { u: ubicacionId }, t);
      await q('DELETE FROM dbo.CatalogoAsientosRecinto WHERE ubicacionId = :u', { u: ubicacionId }, t);
      for (let i = 0; i < asientos.length; i += LOTE) {
        const vals = asientos.slice(i, i + LOTE)
          .map((a) => `(${ubicacionId},${sectorId.get(a.sector)},${a.fila},${a.numero},${a.x},${a.y},${a.z},${a.tiene_espaldar ? 1 : 0})`).join(',');
        await q(`INSERT INTO dbo.CatalogoAsientosRecinto (ubicacionId, sectorId, Fila, Numero, PosX, PosY, PosZ, TieneEspaldar) VALUES ${vals}`, undefined, t);
      }
      console.log(`Catálogo: ${asientos.length} asientos en lotes de ${LOTE}.`);
    }

    // 4) Escenarios y sectores ocultos por escenario
    for (const [tipo, e] of Object.entries(ESCENARIOS)) {
      const [tx, ty, tz] = e.target; const tar = e.tarima || [null, null, null, null, null, null];
      await q(`MERGE dbo.EscenarioRecinto AS d USING (SELECT :u AS ubicacionId, :tipo AS TipoEscenario) AS s ON d.ubicacionId = s.ubicacionId AND d.TipoEscenario = s.TipoEscenario
               WHEN MATCHED THEN UPDATE SET TargetX=:tx, TargetY=:ty, TargetZ=:tz, TarimaX=:a0, TarimaY=:a1, TarimaZ=:a2, TarimaAncho=:a3, TarimaFondo=:a4, TarimaAlto=:a5
               WHEN NOT MATCHED THEN INSERT (ubicacionId, TipoEscenario, TargetX, TargetY, TargetZ, TarimaX, TarimaY, TarimaZ, TarimaAncho, TarimaFondo, TarimaAlto)
                 VALUES (:u, :tipo, :tx, :ty, :tz, :a0, :a1, :a2, :a3, :a4, :a5);`,
      { u: ubicacionId, tipo, tx, ty, tz, a0: tar[0], a1: tar[1], a2: tar[2], a3: tar[3], a4: tar[4], a5: tar[5] }, t);
      await q('DELETE FROM dbo.EscenarioSectorOculto WHERE ubicacionId = :u AND TipoEscenario = :tipo', { u: ubicacionId, tipo }, t);
      for (const [mesh, id] of sectorId) {
        if (e.ocultos.some((tri) => mesh.startsWith(`${tri}_S`))) {
          await q('INSERT INTO dbo.EscenarioSectorOculto (ubicacionId, TipoEscenario, sectorId) VALUES (:u, :tipo, :s)', { u: ubicacionId, tipo, s: id }, t);
        }
      }
    }

    // 5) Fechas: cada una es un evento del mismo recinto con su inventario clonado del catálogo
    const legado = await one('SELECT id FROM dbo.Eventos WHERE nombre = :n', { n: NOMBRE_LEGADO }, t);
    if (legado) await q('UPDATE dbo.Eventos SET nombre = :n WHERE id = :id', { n: FECHAS[0].nombre, id: legado.id }, t);
    for (const f of FECHAS) {
      let ev = await one('SELECT id FROM dbo.Eventos WHERE nombre = :n', { n: f.nombre }, t);
      if (!ev) {
        await q(`INSERT INTO dbo.Eventos (nombre, descripcion, fechaInicio, ubicacionId, estado, TipoEscenario)
                 VALUES (:n, 'Fecha demo de la vista 3D', DATEADD(DAY, :d, CAST(SYSUTCDATETIME() AS DATE)), :u, 'publicado', :tipo)`, { n: f.nombre, d: f.dias, u: ubicacionId, tipo: f.tipo }, t);
        ev = await one('SELECT id FROM dbo.Eventos WHERE nombre = :n', { n: f.nombre }, t);
      } else {
        await q('UPDATE dbo.Eventos SET TipoEscenario = :tipo WHERE id = :id', { tipo: f.tipo, id: ev.id }, t);
      }
      ids.push({ id: ev.id, nombre: f.nombre });
    }
  });

  // El procedimiento es atómico por sí mismo: se ejecuta fuera de la transacción de arriba.
  for (const ev of ids) {
    const { n } = await one('SELECT COUNT(*) n FROM dbo.InventarioAsientos WHERE eventoId = :e', { e: ev.id });
    if (n === asientos.length) { console.log(`Evento #${ev.id} «${ev.nombre}»: inventario ya creado.`); continue; }
    const r = await one('EXEC dbo.sp_InicializarInventarioEvento @EventoId = :e, @Reemplazar = 1', { e: ev.id });
    console.log(`Evento #${ev.id} «${ev.nombre}» [${r.tipoEscenario}]: ${r.asientos} asientos (${r.ocultos} ocultos) en ${r.ms} ms`);
  }
  console.log(`Listo en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await sequelize.close();
})().catch((e) => { console.error('Error en el seeder:', e.message); process.exit(1); });
