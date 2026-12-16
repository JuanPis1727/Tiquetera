CREATE TABLE Usuarios (
  id            INT IDENTITY(1,1) PRIMARY KEY,
  nombre        NVARCHAR(120) NOT NULL,
  email         NVARCHAR(160) NOT NULL UNIQUE,
  passwordHash  NVARCHAR(255) NOT NULL,
  rol           NVARCHAR(20)  NOT NULL DEFAULT 'operador' CHECK (rol IN ('admin','operador','vendedor','portero')),
  activo        BIT NOT NULL DEFAULT 1,
  creadoEn      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE Clientes (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  nombre     NVARCHAR(100) NOT NULL,
  apellido   NVARCHAR(100) NOT NULL,
  email      NVARCHAR(160) NOT NULL UNIQUE,
  telefono   NVARCHAR(30) NULL,
  documento  NVARCHAR(30) NULL,
  creadoEn   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE UbicacionesEvento (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  nombre     NVARCHAR(150) NOT NULL,
  direccion  NVARCHAR(200) NULL,
  ciudad     NVARCHAR(100) NOT NULL,
  capacidad  INT NOT NULL CHECK (capacidad > 0)
);

CREATE TABLE Eventos (
  id           INT IDENTITY(1,1) PRIMARY KEY,
  nombre       NVARCHAR(200) NOT NULL,
  descripcion  NVARCHAR(MAX) NULL,
  fechaInicio  DATETIME2 NOT NULL,
  fechaFin     DATETIME2 NULL,
  ubicacionId  INT NOT NULL REFERENCES UbicacionesEvento(id),
  estado       NVARCHAR(20) NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicado','agotado','finalizado','cancelado')),
  creadoEn     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_Eventos_fechas CHECK (fechaFin IS NULL OR fechaFin >= fechaInicio)
);
CREATE INDEX IX_Eventos_fechaInicio ON Eventos(fechaInicio);

CREATE TABLE Secciones (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  eventoId   INT NOT NULL REFERENCES Eventos(id) ON DELETE CASCADE,
  nombre     NVARCHAR(100) NOT NULL,
  precio     DECIMAL(12,2) NOT NULL CHECK (precio >= 0),
  capacidad  INT NOT NULL CHECK (capacidad > 0),
  CONSTRAINT UQ_Secciones_evento_nombre UNIQUE (eventoId, nombre)
);

CREATE TABLE InventarioAsientos (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  seccionId  INT NOT NULL REFERENCES Secciones(id) ON DELETE CASCADE,
  fila       NVARCHAR(10) NOT NULL,
  numero     INT NOT NULL,
  estado     NVARCHAR(15) NOT NULL DEFAULT 'disponible' CHECK (estado IN ('disponible','reservado','vendido','bloqueado')),
  CONSTRAINT UQ_Asiento UNIQUE (seccionId, fila, numero)
);

CREATE TABLE Ventas (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  clienteId  INT NOT NULL REFERENCES Clientes(id),
  usuarioId  INT NULL REFERENCES Usuarios(id),
  total      DECIMAL(12,2) NOT NULL CHECK (total >= 0),
  estado     NVARCHAR(15) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','pagada','cancelada','reembolsada')),
  fecha      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_Ventas_cliente ON Ventas(clienteId);
CREATE INDEX IX_Ventas_fecha ON Ventas(fecha);

-- Solo se guarda el token del procesador de pagos, nunca el número de tarjeta.
CREATE TABLE PagosTokenizados (
  id       INT IDENTITY(1,1) PRIMARY KEY,
  ventaId  INT NOT NULL REFERENCES Ventas(id),
  token    NVARCHAR(255) NOT NULL,
  marca    NVARCHAR(20) NULL,
  ultimos4 CHAR(4) NULL,
  monto    DECIMAL(12,2) NOT NULL CHECK (monto > 0),
  estado   NVARCHAR(15) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aprobado','rechazado','reembolsado')),
  fecha    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_Pagos_venta ON PagosTokenizados(ventaId);

CREATE TABLE BoletosEmitidos (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  ventaId    INT NOT NULL REFERENCES Ventas(id),
  asientoId  INT NOT NULL UNIQUE REFERENCES InventarioAsientos(id),
  codigo     NVARCHAR(64) NOT NULL UNIQUE,
  estado     NVARCHAR(15) NOT NULL DEFAULT 'valido' CHECK (estado IN ('valido','usado','anulado')),
  emitidoEn  DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE LogAcceso (
  id         BIGINT IDENTITY(1,1) PRIMARY KEY,
  boletoId   INT NULL REFERENCES BoletosEmitidos(id),
  usuarioId  INT NULL REFERENCES Usuarios(id),
  resultado  NVARCHAR(15) NOT NULL CHECK (resultado IN ('permitido','denegado','duplicado')),
  detalle    NVARCHAR(255) NULL,
  fecha      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_LogAcceso_fecha ON LogAcceso(fecha);

CREATE TABLE Personal (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  nombre     NVARCHAR(150) NOT NULL,
  documento  NVARCHAR(30) NOT NULL UNIQUE,
  cargo      NVARCHAR(80) NOT NULL,
  tarifaHora DECIMAL(10,2) NOT NULL CHECK (tarifaHora >= 0),
  activo     BIT NOT NULL DEFAULT 1
);

CREATE TABLE NominasEvento (
  id          INT IDENTITY(1,1) PRIMARY KEY,
  eventoId    INT NOT NULL REFERENCES Eventos(id),
  personalId  INT NOT NULL REFERENCES Personal(id),
  horas       DECIMAL(6,2) NOT NULL CHECK (horas >= 0),
  valor       DECIMAL(12,2) NOT NULL CHECK (valor >= 0),
  CONSTRAINT UQ_Nomina UNIQUE (eventoId, personalId)
);

CREATE TABLE IngresosMensuales (
  id     INT IDENTITY(1,1) PRIMARY KEY,
  anio   SMALLINT NOT NULL,
  mes    TINYINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
  total  DECIMAL(14,2) NOT NULL DEFAULT 0,
  CONSTRAINT UQ_Ingreso_mes UNIQUE (anio, mes)
);

CREATE TABLE RendimientosEvento (
  id               INT IDENTITY(1,1) PRIMARY KEY,
  eventoId         INT NOT NULL UNIQUE REFERENCES Eventos(id),
  boletosVendidos  INT NOT NULL DEFAULT 0,
  asistentes       INT NOT NULL DEFAULT 0,
  ingresos         DECIMAL(14,2) NOT NULL DEFAULT 0,
  actualizadoEn    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE ReportesFinancieros (
  id           INT IDENTITY(1,1) PRIMARY KEY,
  periodo      NVARCHAR(20) NOT NULL UNIQUE,
  ingresos     DECIMAL(14,2) NOT NULL DEFAULT 0,
  egresos      DECIMAL(14,2) NOT NULL DEFAULT 0,
  utilidad     AS (ingresos - egresos) PERSISTED,
  generadoEn   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
