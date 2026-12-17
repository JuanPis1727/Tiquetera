-- Multi-recinto (todos los estadios de Colombia) y eventos con escenario propio (tarima configurable).

-- 1) Recintos: datos para listarlos y para dibujar la cancha. Los recintos sin modelo 3D quedan en Tiene3D = 0.
IF COL_LENGTH('dbo.UbicacionesEvento', 'Slug') IS NULL
  ALTER TABLE dbo.UbicacionesEvento ADD
    Slug         NVARCHAR(80) NULL,
    Tiene3D      BIT NOT NULL CONSTRAINT DF_Ubic_Tiene3D DEFAULT 0,
    CanchaLargo  FLOAT NULL,                                          -- metros, ya con EscalaCancha aplicada
    CanchaAncho  FLOAT NULL,
    EscalaCancha FLOAT NOT NULL CONSTRAINT DF_Ubic_EscalaCancha DEFAULT 1;   -- reducción aplicada a los nodos de cancha del .glb
GO

-- capacidad puede ser desconocida mientras no exista el modelo del recinto
DECLARE @ck SYSNAME = (SELECT name FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('dbo.UbicacionesEvento') AND definition LIKE '%capacidad%');
IF @ck IS NOT NULL EXEC('ALTER TABLE dbo.UbicacionesEvento DROP CONSTRAINT ' + @ck);
ALTER TABLE dbo.UbicacionesEvento ALTER COLUMN capacidad INT NULL;
IF OBJECT_ID('dbo.CK_Ubic_Capacidad') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD CONSTRAINT CK_Ubic_Capacidad CHECK (capacidad IS NULL OR capacidad > 0);
GO

EXEC('UPDATE dbo.UbicacionesEvento SET Slug = ''atanasio-girardot'', Tiene3D = 1, CanchaLargo = 83.8, CanchaAncho = 54.4, EscalaCancha = 0.8 WHERE id = 1 AND Slug IS NULL');
EXEC('CREATE UNIQUE INDEX UX_Ubic_Slug ON dbo.UbicacionesEvento (Slug) WHERE Slug IS NOT NULL');
GO

-- Estadios de Colombia ya registrados; su modelo 3D se agrega con el importador (npm run recinto:importar) cuando exista.
EXEC('
INSERT INTO dbo.UbicacionesEvento (nombre, ciudad, capacidad, Slug, TargetDefaultX, TargetDefaultY, TargetDefaultZ)
SELECT v.nombre, v.ciudad, NULL, v.slug, 0, 1, 0
  FROM (VALUES
    (N''Estadio Nemesio Camacho El Campín'', N''Bogotá'', ''el-campin''),
    (N''Estadio Metropolitano Roberto Meléndez'', N''Barranquilla'', ''metropolitano-barranquilla''),
    (N''Estadio Olímpico Pascual Guerrero'', N''Cali'', ''pascual-guerrero''),
    (N''Estadio Deportivo Cali'', N''Palmira'', ''deportivo-cali''),
    (N''Estadio Hernán Ramírez Villegas'', N''Pereira'', ''hernan-ramirez-villegas''),
    (N''Estadio Palogrande'', N''Manizales'', ''palogrande''),
    (N''Estadio Alfonso López'', N''Bucaramanga'', ''alfonso-lopez''),
    (N''Estadio Jaime Morón León'', N''Cartagena'', ''jaime-moron-leon''),
    (N''Estadio Centenario'', N''Armenia'', ''centenario-armenia''),
    (N''Estadio Manuel Murillo Toro'', N''Ibagué'', ''murillo-toro''),
    (N''Estadio Guillermo Plazas Alcid'', N''Neiva'', ''plazas-alcid''),
    (N''Estadio Armando Maestre Pavajeau'', N''Valledupar'', ''maestre-pavajeau'')
  ) v(nombre, ciudad, slug)
 WHERE NOT EXISTS (SELECT 1 FROM dbo.UbicacionesEvento u WHERE u.Slug = v.slug)');
GO

-- 2) Eventos con escenario propio (TipoEscenario = PERSONALIZADO): tarima y sectores ocultos por evento.
IF OBJECT_ID('dbo.CK_Evt_Escenario') IS NOT NULL ALTER TABLE dbo.Eventos DROP CONSTRAINT CK_Evt_Escenario;
ALTER TABLE dbo.Eventos ADD CONSTRAINT CK_Evt_Escenario
  CHECK (TipoEscenario IN ('FUTBOL_360','CONCIERTO_SUR','CONCIERTO_NORTE','CONCIERTO_CENTRO','PERSONALIZADO'));
GO

IF OBJECT_ID('dbo.EventoEscenario') IS NULL
CREATE TABLE dbo.EventoEscenario (
  eventoId   INT NOT NULL PRIMARY KEY REFERENCES dbo.Eventos(id),
  TarimaX    FLOAT NOT NULL, TarimaY FLOAT NOT NULL, TarimaZ FLOAT NOT NULL,
  TarimaAncho FLOAT NOT NULL, TarimaFondo FLOAT NOT NULL, TarimaAlto FLOAT NOT NULL,
  TarimaGiro  FLOAT NOT NULL CONSTRAINT DF_EvtEsc_Giro DEFAULT 0,      -- radianes, rotación en Y (el frente de la tarima mira hacia +Z local)
  CONSTRAINT CK_EvtEsc_Dim CHECK (TarimaAncho BETWEEN 2 AND 120 AND TarimaFondo BETWEEN 2 AND 80 AND TarimaAlto BETWEEN 0 AND 30)
);
IF OBJECT_ID('dbo.EventoSectorOculto') IS NULL
CREATE TABLE dbo.EventoSectorOculto (
  eventoId INT NOT NULL REFERENCES dbo.Eventos(id),
  sectorId INT NOT NULL REFERENCES dbo.SectoresRecinto(id),
  PRIMARY KEY (eventoId, sectorId)
);
GO
