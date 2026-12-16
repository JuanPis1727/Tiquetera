-- Columnas para la vista 3D / selección de puestos. Idempotente: cada ADD se omite si la columna ya existe.

-- Recinto
IF COL_LENGTH('dbo.UbicacionesEvento','ModeloGlbUrl') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD ModeloGlbUrl NVARCHAR(255) NULL;
IF COL_LENGTH('dbo.UbicacionesEvento','TargetDefaultX') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD TargetDefaultX FLOAT NOT NULL CONSTRAINT DF_Ubic_TX DEFAULT 0;
IF COL_LENGTH('dbo.UbicacionesEvento','TargetDefaultY') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD TargetDefaultY FLOAT NOT NULL CONSTRAINT DF_Ubic_TY DEFAULT 0;
IF COL_LENGTH('dbo.UbicacionesEvento','TargetDefaultZ') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD TargetDefaultZ FLOAT NOT NULL CONSTRAINT DF_Ubic_TZ DEFAULT 0;

-- Evento (fútbol: mirar al centro de la cancha [0,1,0]; concierto: coordenadas de la tarima)
IF COL_LENGTH('dbo.Eventos','TipoEscenario') IS NULL ALTER TABLE dbo.Eventos ADD TipoEscenario NVARCHAR(10) NOT NULL CONSTRAINT DF_Evt_Tipo DEFAULT 'FUTBOL' CONSTRAINT CK_Evt_Tipo CHECK (TipoEscenario IN ('FUTBOL','CONCIERTO'));
IF COL_LENGTH('dbo.Eventos','TargetX') IS NULL ALTER TABLE dbo.Eventos ADD TargetX FLOAT NOT NULL CONSTRAINT DF_Evt_TX DEFAULT 0;
IF COL_LENGTH('dbo.Eventos','TargetY') IS NULL ALTER TABLE dbo.Eventos ADD TargetY FLOAT NOT NULL CONSTRAINT DF_Evt_TY DEFAULT 1;
IF COL_LENGTH('dbo.Eventos','TargetZ') IS NULL ALTER TABLE dbo.Eventos ADD TargetZ FLOAT NOT NULL CONSTRAINT DF_Evt_TZ DEFAULT 0;

-- Sección = sector/tribuna del modelo 3D
IF COL_LENGTH('dbo.Secciones','NombreMesh') IS NULL ALTER TABLE dbo.Secciones ADD NombreMesh NVARCHAR(100) NULL;
IF COL_LENGTH('dbo.Secciones','Tribuna') IS NULL ALTER TABLE dbo.Secciones ADD Tribuna NVARCHAR(80) NULL;
IF COL_LENGTH('dbo.Secciones','NumeroSector') IS NULL ALTER TABLE dbo.Secciones ADD NumeroSector INT NULL;
IF COL_LENGTH('dbo.Secciones','ColorHex') IS NULL ALTER TABLE dbo.Secciones ADD ColorHex VARCHAR(10) NULL;
IF COL_LENGTH('dbo.Secciones','TieneEspaldar') IS NULL ALTER TABLE dbo.Secciones ADD TieneEspaldar BIT NOT NULL CONSTRAINT DF_Secc_Esp DEFAULT 1;

-- Asiento: posición 3D y bloqueo temporal
IF COL_LENGTH('dbo.InventarioAsientos','PosX') IS NULL ALTER TABLE dbo.InventarioAsientos ADD PosX FLOAT NULL;
IF COL_LENGTH('dbo.InventarioAsientos','PosY') IS NULL ALTER TABLE dbo.InventarioAsientos ADD PosY FLOAT NULL;
IF COL_LENGTH('dbo.InventarioAsientos','PosZ') IS NULL ALTER TABLE dbo.InventarioAsientos ADD PosZ FLOAT NULL;
IF COL_LENGTH('dbo.InventarioAsientos','BloqueoExpiraEn') IS NULL ALTER TABLE dbo.InventarioAsientos ADD BloqueoExpiraEn DATETIME2 NULL;
IF COL_LENGTH('dbo.InventarioAsientos','ReservadoPorSessionId') IS NULL ALTER TABLE dbo.InventarioAsientos ADD ReservadoPorSessionId NVARCHAR(100) NULL;

-- Los índices que usan columnas recién creadas van en EXEC (si no, el lote no compila)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Asientos_Reservas_Expiran')
  EXEC('CREATE INDEX IX_Asientos_Reservas_Expiran ON dbo.InventarioAsientos (BloqueoExpiraEn) INCLUDE (seccionId) WHERE BloqueoExpiraEn IS NOT NULL');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Asientos_Seccion_Estado')
  EXEC('CREATE INDEX IX_Asientos_Seccion_Estado ON dbo.InventarioAsientos (seccionId, estado)');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_Secciones_Mesh_Evento')
  EXEC('CREATE UNIQUE INDEX UQ_Secciones_Mesh_Evento ON dbo.Secciones (eventoId, NombreMesh) WHERE NombreMesh IS NOT NULL');
