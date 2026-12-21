-- Pagos con pasarela, reembolsos parciales y tokens de cuenta (recuperar clave y verificar correo).

-- Pago: de qué pasarela vino, referencia única que se envía a la pasarela y el id de su transacción
IF COL_LENGTH('dbo.PagosTokenizados', 'Proveedor') IS NULL ALTER TABLE dbo.PagosTokenizados ADD Proveedor NVARCHAR(20) NULL;
IF COL_LENGTH('dbo.PagosTokenizados', 'Referencia') IS NULL ALTER TABLE dbo.PagosTokenizados ADD Referencia NVARCHAR(60) NULL;
IF COL_LENGTH('dbo.PagosTokenizados', 'ProveedorTxId') IS NULL ALTER TABLE dbo.PagosTokenizados ADD ProveedorTxId NVARCHAR(80) NULL;
IF COL_LENGTH('dbo.PagosTokenizados', 'MetodoPago') IS NULL ALTER TABLE dbo.PagosTokenizados ADD MetodoPago NVARCHAR(40) NULL;
IF COL_LENGTH('dbo.Ventas', 'Reembolsado') IS NULL ALTER TABLE dbo.Ventas ADD Reembolsado DECIMAL(12,2) NOT NULL CONSTRAINT DF_Ventas_Reembolsado DEFAULT 0;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Pagos_Referencia' AND object_id = OBJECT_ID('dbo.PagosTokenizados'))
  CREATE UNIQUE INDEX UX_Pagos_Referencia ON dbo.PagosTokenizados (Referencia) WHERE Referencia IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Ventas_estado_fecha' AND object_id = OBJECT_ID('dbo.Ventas'))
  CREATE INDEX IX_Ventas_estado_fecha ON dbo.Ventas (estado, fecha);

-- Asientos de una venta pendiente de pago (aún no hay boletas): se retienen hasta que la pasarela confirme
IF OBJECT_ID('dbo.VentaAsientos', 'U') IS NULL
CREATE TABLE dbo.VentaAsientos (
  ventaId   INT NOT NULL CONSTRAINT FK_VentaAsientos_Venta FOREIGN KEY REFERENCES dbo.Ventas(id) ON DELETE CASCADE,
  asientoId INT NOT NULL CONSTRAINT FK_VentaAsientos_Asiento FOREIGN KEY REFERENCES dbo.InventarioAsientos(id),
  precio    DECIMAL(12,2) NOT NULL,
  CONSTRAINT PK_VentaAsientos PRIMARY KEY (ventaId, asientoId)
);

-- Reembolsos (totales o parciales): cada fila es una devolución de dinero de una o varias boletas
IF OBJECT_ID('dbo.Reembolsos', 'U') IS NULL
CREATE TABLE dbo.Reembolsos (
  id            INT IDENTITY PRIMARY KEY,
  ventaId       INT NOT NULL CONSTRAINT FK_Reembolsos_Venta FOREIGN KEY REFERENCES dbo.Ventas(id),
  monto         DECIMAL(12,2) NOT NULL CONSTRAINT CK_Reembolsos_monto CHECK (monto > 0),
  boletos       NVARCHAR(400) NULL,           -- ids de las boletas devueltas, separados por coma
  motivo        NVARCHAR(200) NULL,
  manual        BIT NOT NULL DEFAULT 0,       -- 1 = el dinero se devolvió por fuera de la pasarela
  proveedorRef  NVARCHAR(80) NULL,
  usuarioId     INT NULL,
  creadoEn      DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Tokens de un solo uso para recuperar la clave y verificar el correo (se guarda solo el hash)
IF OBJECT_ID('dbo.TokensCuenta', 'U') IS NULL
CREATE TABLE dbo.TokensCuenta (
  id         INT IDENTITY PRIMARY KEY,
  usuarioId  INT NOT NULL CONSTRAINT FK_TokensCuenta_Usuario FOREIGN KEY REFERENCES dbo.Usuarios(id) ON DELETE CASCADE,
  tipo       NVARCHAR(12) NOT NULL CONSTRAINT CK_TokensCuenta_tipo CHECK (tipo IN ('reset', 'verificar')),
  hash       CHAR(64) NOT NULL,
  expiraEn   DATETIME2 NOT NULL,
  usadoEn    DATETIME2 NULL,
  creadoEn   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_TokensCuenta_hash' AND object_id = OBJECT_ID('dbo.TokensCuenta'))
  CREATE UNIQUE INDEX UX_TokensCuenta_hash ON dbo.TokensCuenta (hash);

-- Correo verificado: las cuentas que ya existían quedan verificadas
IF COL_LENGTH('dbo.Usuarios', 'EmailVerificado') IS NULL ALTER TABLE dbo.Usuarios ADD EmailVerificado BIT NOT NULL CONSTRAINT DF_Usuarios_EmailVerificado DEFAULT 0;
GO
UPDATE dbo.Usuarios SET EmailVerificado = 1 WHERE EmailVerificado = 0 AND creadoEn < SYSUTCDATETIME();
