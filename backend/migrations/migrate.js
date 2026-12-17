// Aplica en orden los archivos .sql de esta carpeta que aún no se hayan ejecutado.
const fs = require('fs');
const path = require('path');
const sequelize = require('../config/db.config');

(async () => {
  await sequelize.query(`IF OBJECT_ID('MigracionesAplicadas') IS NULL
    CREATE TABLE MigracionesAplicadas (nombre NVARCHAR(200) PRIMARY KEY, aplicadaEn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME())`);
  const [hechas] = await sequelize.query('SELECT nombre FROM MigracionesAplicadas');
  const ya = new Set(hechas.map((r) => r.nombre));

  const archivos = fs.readdirSync(__dirname).filter((f) => f.endsWith('.sql')).sort();
  for (const f of archivos) {
    if (ya.has(f)) { console.log(`= ${f} (ya aplicada)`); continue; }
    const sql = fs.readFileSync(path.join(__dirname, f), 'utf8');
    await sequelize.transaction(async (t) => {
      // Lotes separados por una línea con solo GO (como en sqlcmd); sin GO, el archivo es un único lote.
      for (const lote of sql.split(/^\s*GO\s*$/im).map((x) => x.trim()).filter(Boolean)) await sequelize.query(lote, { transaction: t });
      await sequelize.query('INSERT INTO MigracionesAplicadas (nombre) VALUES (:f)', { replacements: { f }, transaction: t });
    });
    console.log(`+ ${f} aplicada`);
  }
  await sequelize.close();
})().catch((e) => { console.error('Error en migración:', e.message); process.exit(1); });
