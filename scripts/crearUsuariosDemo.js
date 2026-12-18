// Crea (o restablece) una cuenta de demostración por cada vista y guarda sus claves, generadas al azar,
// en credenciales-demo.txt (ignorado por Git). Uso: npm run usuarios:demo
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sequelize = require('../backend/config/db.config');
const { hashClave } = require('../backend/src/Services/usuariosService');

const CUENTAS = [
  { rol: 'cliente', nombre: 'Cliente Demo', email: 'cliente@jizpass.test', vista: 'Cartelera, compra y «Mis boletas» (#/boletos)' },
  { rol: 'portero', nombre: 'Portero Demo', email: 'portero@jizpass.test', vista: 'Puerta: validar QR (#/acceso)' },
  { rol: 'operador', nombre: 'Operador Demo', email: 'operador@jizpass.test', vista: 'Puerta: validar QR (#/acceso)' },
  { rol: 'admin', nombre: 'Administrador Demo', email: 'admin@jizpass.test', vista: 'Panel del organizador (#/admin) y todo lo demás' },
];

(async () => {
  const lineas = ['CUENTAS DE DEMOSTRACIÓN (solo desarrollo; no subir a Git)', `Generado: ${new Date().toLocaleString('es-CO')}`, ''];
  for (const c of CUENTAS) {
    const clave = crypto.randomBytes(9).toString('base64url');
    const hash = await hashClave(clave);
    const [r] = await sequelize.query(
      `MERGE dbo.Usuarios AS d USING (SELECT :email AS email) AS s ON d.email = s.email
       WHEN MATCHED THEN UPDATE SET nombre = :nombre, passwordHash = :hash, rol = :rol, activo = 1
       WHEN NOT MATCHED THEN INSERT (nombre, email, passwordHash, rol) VALUES (:nombre, :email, :hash, :rol)
       OUTPUT $action AS accion;`,
      { replacements: { ...c, hash }, type: sequelize.QueryTypes.SELECT, logging: false });
    lineas.push(`${c.rol.toUpperCase()}  (${r.accion === 'INSERT' ? 'creada' : 'clave restablecida'})`, `  Correo: ${c.email}`, `  Clave:  ${clave}`, `  Vista:  ${c.vista}`, '');
  }
  const archivo = path.join(__dirname, '..', 'credenciales-demo.txt');
  fs.writeFileSync(archivo, lineas.join('\n'));
  console.log(`Cuentas listas. Claves en ${archivo}`);
  await sequelize.close();
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
