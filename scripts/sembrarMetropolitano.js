// Siembra el recinto Estadio Metropolitano Roberto Meléndez (Barranquilla, versión remodelada):
// sectores, catálogo físico de asientos y escenarios. Idempotente. Uso: npm run seed:metropolitano
// El modelo y el catálogo salen de scripts/blender/metropolitano.py (ver ese archivo para regenerarlos).
const sequelize = require('../backend/config/db.config');
const asientos = require('./data/metropolitano_asientos.json');

const LOTE = 1000;
const SLUG = 'metropolitano-barranquilla';
const MODELO = '/models/metropolitano_barranquilla.glb';

// Plantilla de precios DEMO en COP por tribuna: reemplazar por la tarifa real.
const PRECIOS = {
  Occidental_Baja: 220000, Occidental_Alta: 140000, Oriental_Baja: 150000, Oriental_Media: 120000, Oriental_Alta: 95000,
  Norte_Baja: 80000, Sur_Baja: 80000, Norte_Alta: 55000, Sur_Alta: 55000,
};
// Cancha reglamentaria 105 × 68 m (z = largo, x = ancho). Tarima: x, y, z, ancho, fondo, alto (centro de la base).
const ESCENARIOS = {
  FUTBOL_360:       { target: [0, 1, 0],     tarima: null,                     ocultos: [] },
  CONCIERTO_SUR:    { target: [0, 4.2, 44],  tarima: [0, 0, 44, 40, 16, 2.5],   ocultos: ['Sur_Baja'] },
  CONCIERTO_NORTE:  { target: [0, 4.2, -44], tarima: [0, 0, -44, 40, 16, 2.5],  ocultos: ['Norte_Baja'] },
  CONCIERTO_CENTRO: { target: [0, 4.2, 0],   tarima: [0, 0, 0, 24, 16, 2.5],    ocultos: [] },
};

const q = (sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction, logging: false });
const one = async (sql, rep, t) => (await q(sql, rep, t))[0][0];

(async () => {
  const t0 = Date.now();
  await sequelize.transaction(async (t) => {
    const u = await one('SELECT id FROM dbo.UbicacionesEvento WHERE Slug = :s', { s: SLUG }, t);
    if (!u) throw new Error(`No existe el recinto con slug «${SLUG}» (corre npm run migrate).`);
    const ubicacionId = u.id;
    await q(`UPDATE dbo.UbicacionesEvento SET ModeloGlbUrl = :glb, capacidad = :cap, Tiene3D = 1, CanchaLargo = 105, CanchaAncho = 68, EscalaCancha = 1,
             TargetDefaultX = 0, TargetDefaultY = 1, TargetDefaultZ = 0 WHERE id = :id`, { glb: MODELO, cap: asientos.length, id: ubicacionId }, t);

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

    const { n: enCatalogo } = await one('SELECT COUNT(*) n FROM dbo.CatalogoAsientosRecinto WHERE ubicacionId = :u', { u: ubicacionId }, t);
    if (enCatalogo === asientos.length && !process.argv.includes('--forzar')) {
      console.log(`Catálogo ya sembrado (${enCatalogo} asientos).`);
    } else {
      const eventos = await one('SELECT COUNT(*) n FROM dbo.Eventos WHERE ubicacionId = :u', { u: ubicacionId }, t);
      if (eventos.n > 0) throw new Error(`El recinto ya tiene ${eventos.n} evento(s): cambiar el catálogo borraría su inventario. Elimínalos antes de usar --forzar.`);
      await q('DELETE FROM dbo.CatalogoAsientosRecinto WHERE ubicacionId = :u', { u: ubicacionId }, t);
      for (let i = 0; i < asientos.length; i += LOTE) {
        const vals = asientos.slice(i, i + LOTE)
          .map((a) => `(${ubicacionId},${sectorId.get(a.sector)},${a.fila},${a.numero},${a.x},${a.y},${a.z},${a.tiene_espaldar ? 1 : 0})`).join(',');
        await q(`INSERT INTO dbo.CatalogoAsientosRecinto (ubicacionId, sectorId, Fila, Numero, PosX, PosY, PosZ, TieneEspaldar) VALUES ${vals}`, undefined, t);
      }
      console.log(`Catálogo: ${asientos.length} asientos, ${sectores.size} sectores.`);
    }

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
  });
  console.log(`Listo en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await sequelize.close();
})().catch((e) => { console.error('Error en el seeder:', e.message); process.exit(1); });
