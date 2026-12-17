require('dotenv').config();
const { Sequelize } = require('sequelize');

const {
  DB_SERVER,
  DB_PORT,
  DB_NAME,
  DB_AUTH,        // 'windows' (NTLM) | 'sql'
  DB_DOMAIN,
  DB_USER,
  DB_PASSWORD,
  DB_ENCRYPT,
  DB_TRUST_CERT,
} = process.env;

const faltantes = ['DB_SERVER', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].filter((k) => !process.env[k]);
if (faltantes.length) {
  throw new Error(`Faltan variables de entorno para la BD: ${faltantes.join(', ')} (revisa tu archivo .env)`);
}

const usaWindows = (DB_AUTH || 'windows').toLowerCase() === 'windows';

const dialectOptions = {
  options: {
    // "Cifrar: Obligatorio" en SSMS/Azure Data Studio => encrypt=true
    encrypt: (DB_ENCRYPT || 'true') === 'true',
    trustServerCertificate: (DB_TRUST_CERT || 'false') === 'true',
    // Node reciente + SQL Server: el handshake TLS 1.3 falla de forma intermitente; se fija TLS 1.2.
    cryptoCredentialsDetails: { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' },
    // Un login que se cuelga se corta pronto y se reintenta (ver más abajo) en vez de esperar 15 s.
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 4000),
    requestTimeout: Number(process.env.DB_REQUEST_TIMEOUT_MS || 15000),
  },
};

if (usaWindows) {
  // Autenticación de Windows vía NTLM (tedious no soporta SSPI nativo)
  dialectOptions.authentication = {
    type: 'ntlm',
    options: {
      domain: DB_DOMAIN,
      userName: DB_USER,
      password: DB_PASSWORD,
    },
  };
}

const sequelize = new Sequelize(DB_NAME, usaWindows ? null : DB_USER, usaWindows ? null : DB_PASSWORD, {
  dialect: 'mssql',
  host: DB_SERVER,
  port: DB_PORT ? Number(DB_PORT) : 1433,
  dialectOptions,
  logging: process.env.NODE_ENV === 'development' ? console.log : false,
  pool: { max: 10, min: 2, acquire: 30000, idle: 60000 },
});

// Reintenta la apertura de conexiones nuevas: en este entorno (Node reciente + SQL Server local)
// algunos handshakes TLS se quedan colgados y el segundo intento entra de inmediato.
const gestor = sequelize.connectionManager;
const conectar = gestor.connect.bind(gestor);
gestor.connect = async (config) => {
  for (let intento = 1; ; intento++) {
    try {
      return await conectar(config);
    } catch (e) {
      if (intento >= 4 || !/Failed to connect|timeout|ECONNRESET|closed by remote/i.test(e.message)) throw e;
    }
  }
};

module.exports = sequelize;
