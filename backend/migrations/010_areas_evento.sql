-- Fase B: áreas que el organizador define para UN evento (concierto): zonas de cancha y palcos.
-- Cada área vende "unidades" que son filas normales de InventarioAsientos (sin catalogoAsientoId), colgadas de una
-- sección propia del evento: así reservas, vencimiento, compra, boletos y tiempo real funcionan sin cambios.
--   ZONA_GENERAL  → de pie; capacidad = aforo (una unidad por persona)
--   ZONA_NUMERADA → sillas en cuadrícula filas × columnas
--   PALCO         → capacidad de 2 a 10 puestos, vendidos por puesto
CREATE TABLE dbo.EventoArea (
  id         INT IDENTITY(1,1) PRIMARY KEY,
  eventoId   INT NOT NULL REFERENCES dbo.Eventos(id) ON DELETE CASCADE,
  tipo       NVARCHAR(20) NOT NULL CONSTRAINT CK_Area_Tipo CHECK (tipo IN ('ZONA_GENERAL','ZONA_NUMERADA','PALCO')),
  nombre     NVARCHAR(60) NOT NULL,
  x          FLOAT NOT NULL,
  z          FLOAT NOT NULL,
  giro       FLOAT NOT NULL CONSTRAINT DF_Area_giro DEFAULT 0,
  ancho      FLOAT NOT NULL CONSTRAINT CK_Area_ancho CHECK (ancho BETWEEN 2 AND 200),
  fondo      FLOAT NOT NULL CONSTRAINT CK_Area_fondo CHECK (fondo BETWEEN 2 AND 200),
  alto       FLOAT NOT NULL CONSTRAINT DF_Area_alto DEFAULT 0 CONSTRAINT CK_Area_alto CHECK (alto BETWEEN 0 AND 12),
  color      VARCHAR(9) NOT NULL CONSTRAINT DF_Area_color DEFAULT '#22c55e',
  precio     DECIMAL(12,2) NOT NULL CONSTRAINT CK_Area_precio CHECK (precio >= 0),
  capacidad  INT NOT NULL CONSTRAINT CK_Area_cap CHECK (capacidad > 0),
  filas      INT NULL,
  columnas   INT NULL
);
CREATE UNIQUE INDEX UX_Area_evento_nombre ON dbo.EventoArea (eventoId, nombre);
GO
ALTER TABLE dbo.Secciones ADD AreaId INT NULL;
GO
ALTER TABLE dbo.Secciones ADD CONSTRAINT FK_Secciones_Area FOREIGN KEY (AreaId) REFERENCES dbo.EventoArea(id);
GO
