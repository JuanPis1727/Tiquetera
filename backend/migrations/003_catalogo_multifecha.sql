-- Modelo multi-fecha / multi-escenario.
--   Catálogo físico del recinto (UNA vez):  SectoresRecinto + CatalogoAsientosRecinto
--   Inventario por fecha (clonado):         InventarioAsientos (eventoId + catalogoAsientoId + Precio + Estado)
--   Escenarios del recinto:                 EscenarioRecinto + EscenarioSectorOculto
-- Idempotente. Todo lo que referencia columnas recién creadas va en EXEC() para que el lote compile.

IF OBJECT_ID('dbo.SectoresRecinto') IS NULL
CREATE TABLE dbo.SectoresRecinto (
  id            INT IDENTITY(1,1) PRIMARY KEY,
  ubicacionId   INT NOT NULL REFERENCES dbo.UbicacionesEvento(id),
  NombreMesh    NVARCHAR(100) NOT NULL,
  Tribuna       NVARCHAR(80)  NOT NULL,
  NumeroSector  INT NOT NULL,
  ColorHex      VARCHAR(10) NULL,
  TieneEspaldar BIT NOT NULL DEFAULT 1,
  PrecioBase    DECIMAL(12,2) NOT NULL DEFAULT 0,   -- plantilla de precios por defecto del sector
  Capacidad     INT NOT NULL DEFAULT 0,
  CONSTRAINT UQ_SectoresRecinto UNIQUE (ubicacionId, NombreMesh)
);

IF OBJECT_ID('dbo.CatalogoAsientosRecinto') IS NULL
CREATE TABLE dbo.CatalogoAsientosRecinto (
  id            INT IDENTITY(1,1) PRIMARY KEY,
  ubicacionId   INT NOT NULL REFERENCES dbo.UbicacionesEvento(id),
  sectorId      INT NOT NULL REFERENCES dbo.SectoresRecinto(id) ON DELETE CASCADE,
  Fila          INT NOT NULL,
  Numero        INT NOT NULL,
  PosX          FLOAT NOT NULL,
  PosY          FLOAT NOT NULL,
  PosZ          FLOAT NOT NULL,
  TieneEspaldar BIT NOT NULL,
  CONSTRAINT UQ_CatalogoAsiento UNIQUE (sectorId, Fila, Numero)
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Catalogo_Ubicacion')
  CREATE INDEX IX_Catalogo_Ubicacion ON dbo.CatalogoAsientosRecinto (ubicacionId) INCLUDE (sectorId);

IF OBJECT_ID('dbo.EscenarioRecinto') IS NULL
CREATE TABLE dbo.EscenarioRecinto (
  ubicacionId    INT NOT NULL REFERENCES dbo.UbicacionesEvento(id),
  TipoEscenario  NVARCHAR(20) NOT NULL CHECK (TipoEscenario IN ('FUTBOL_360','CONCIERTO_SUR','CONCIERTO_NORTE','CONCIERTO_CENTRO')),
  TargetX FLOAT NOT NULL, TargetY FLOAT NOT NULL, TargetZ FLOAT NOT NULL,   -- hacia dónde miran sillas y cámara POV
  TarimaX FLOAT NULL, TarimaY FLOAT NULL, TarimaZ FLOAT NULL,               -- centro de la base de la tarima (NULL = sin tarima)
  TarimaAncho FLOAT NULL, TarimaFondo FLOAT NULL, TarimaAlto FLOAT NULL,
  PRIMARY KEY (ubicacionId, TipoEscenario)
);

IF OBJECT_ID('dbo.EscenarioSectorOculto') IS NULL
CREATE TABLE dbo.EscenarioSectorOculto (
  ubicacionId    INT NOT NULL,
  TipoEscenario  NVARCHAR(20) NOT NULL,
  sectorId       INT NOT NULL REFERENCES dbo.SectoresRecinto(id) ON DELETE CASCADE,
  PRIMARY KEY (ubicacionId, TipoEscenario, sectorId),
  FOREIGN KEY (ubicacionId, TipoEscenario) REFERENCES dbo.EscenarioRecinto(ubicacionId, TipoEscenario)
);

-- Eventos: tipos de escenario ampliados
IF OBJECT_ID('dbo.CK_Evt_Tipo') IS NOT NULL ALTER TABLE dbo.Eventos DROP CONSTRAINT CK_Evt_Tipo;
IF OBJECT_ID('dbo.DF_Evt_Tipo') IS NOT NULL ALTER TABLE dbo.Eventos DROP CONSTRAINT DF_Evt_Tipo;
EXEC('UPDATE dbo.Eventos SET TipoEscenario = CASE TipoEscenario WHEN ''FUTBOL'' THEN ''FUTBOL_360'' WHEN ''CONCIERTO'' THEN ''CONCIERTO_CENTRO'' ELSE TipoEscenario END');
IF COL_LENGTH('dbo.Eventos','TipoEscenario') IS NOT NULL AND COL_LENGTH('dbo.Eventos','TipoEscenario') < 40
  ALTER TABLE dbo.Eventos ALTER COLUMN TipoEscenario NVARCHAR(20) NOT NULL;
IF OBJECT_ID('dbo.CK_Evt_Escenario') IS NULL
  ALTER TABLE dbo.Eventos ADD CONSTRAINT CK_Evt_Escenario CHECK (TipoEscenario IN ('FUTBOL_360','CONCIERTO_SUR','CONCIERTO_NORTE','CONCIERTO_CENTRO'));
IF OBJECT_ID('dbo.DF_Evt_Escenario') IS NULL
  ALTER TABLE dbo.Eventos ADD CONSTRAINT DF_Evt_Escenario DEFAULT 'FUTBOL_360' FOR TipoEscenario;

-- Secciones (por evento) apuntan al sector físico del recinto
IF COL_LENGTH('dbo.Secciones','SectorRecintoId') IS NULL ALTER TABLE dbo.Secciones ADD SectorRecintoId INT NULL;
IF OBJECT_ID('dbo.FK_Secciones_SectorRecinto') IS NULL
  EXEC('ALTER TABLE dbo.Secciones ADD CONSTRAINT FK_Secciones_SectorRecinto FOREIGN KEY (SectorRecintoId) REFERENCES dbo.SectoresRecinto(id)');

-- Inventario por fecha: el inventario antiguo era dato de prueba con la geometría duplicada; se descarta
-- (si ya hubiera boletos emitidos la migración se detiene en lugar de borrar nada).
IF COL_LENGTH('dbo.InventarioAsientos','catalogoAsientoId') IS NULL
BEGIN
  IF EXISTS (SELECT 1 FROM dbo.BoletosEmitidos)
    THROW 50010, 'Hay boletos emitidos: migre el inventario manualmente antes de aplicar 003.', 1;
  DELETE FROM dbo.InventarioAsientos;
  ALTER TABLE dbo.InventarioAsientos ADD eventoId INT NOT NULL CONSTRAINT DF_Inv_evt DEFAULT 0;
  ALTER TABLE dbo.InventarioAsientos ADD catalogoAsientoId INT NULL;
  ALTER TABLE dbo.InventarioAsientos ADD Precio DECIMAL(12,2) NOT NULL CONSTRAINT DF_Inv_precio DEFAULT 0;
  ALTER TABLE dbo.InventarioAsientos DROP CONSTRAINT DF_Inv_evt;
END;
IF COL_LENGTH('dbo.InventarioAsientos','PosX') IS NOT NULL ALTER TABLE dbo.InventarioAsientos DROP COLUMN PosX;
IF COL_LENGTH('dbo.InventarioAsientos','PosY') IS NOT NULL ALTER TABLE dbo.InventarioAsientos DROP COLUMN PosY;
IF COL_LENGTH('dbo.InventarioAsientos','PosZ') IS NOT NULL ALTER TABLE dbo.InventarioAsientos DROP COLUMN PosZ;

IF OBJECT_ID('dbo.FK_Inv_Evento') IS NULL
  EXEC('ALTER TABLE dbo.InventarioAsientos ADD CONSTRAINT FK_Inv_Evento FOREIGN KEY (eventoId) REFERENCES dbo.Eventos(id)');
IF OBJECT_ID('dbo.FK_Inv_Catalogo') IS NULL
  EXEC('ALTER TABLE dbo.InventarioAsientos ADD CONSTRAINT FK_Inv_Catalogo FOREIGN KEY (catalogoAsientoId) REFERENCES dbo.CatalogoAsientosRecinto(id)');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='UQ_Inv_Evento_Catalogo')
  EXEC('CREATE UNIQUE INDEX UQ_Inv_Evento_Catalogo ON dbo.InventarioAsientos (eventoId, catalogoAsientoId) WHERE catalogoAsientoId IS NOT NULL');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='IX_Inv_Evento_Estado')
  EXEC('CREATE INDEX IX_Inv_Evento_Estado ON dbo.InventarioAsientos (eventoId, estado) INCLUDE (BloqueoExpiraEn, ReservadoPorSessionId)');

-- Estado: se añade 'oculto_escenario' (sector tapado por la tarima, no vendible)
DECLARE @ck sysname = (SELECT TOP 1 name FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('dbo.InventarioAsientos') AND definition LIKE '%disponible%' AND name <> 'CK_Inv_Estado');
IF @ck IS NOT NULL EXEC('ALTER TABLE dbo.InventarioAsientos DROP CONSTRAINT ' + @ck);
IF OBJECT_ID('dbo.CK_Inv_Estado') IS NULL
  ALTER TABLE dbo.InventarioAsientos ADD CONSTRAINT CK_Inv_Estado CHECK (estado IN ('disponible','reservado','vendido','bloqueado','oculto_escenario'));
