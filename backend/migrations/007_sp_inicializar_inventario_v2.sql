-- Clona el catálogo físico del recinto en el inventario de un evento (fecha), en una sola operación por conjuntos.
--   @Reemplazar = 1 vuelve a crearlo (se niega si ya hay boletos emitidos).
--   @PreciosJson = '[{"tribuna":"Oriental_Alta","precio":95000}, ...]' sobrescribe la plantilla (SectoresRecinto.PrecioBase).
-- Los sectores ocultos por el TipoEscenario del evento quedan 'oculto_escenario'.
CREATE OR ALTER PROCEDURE dbo.sp_InicializarInventarioEvento
  @EventoId INT,
  @Reemplazar BIT = 0,
  @PreciosJson NVARCHAR(MAX) = NULL
AS
BEGIN
  SET NOCOUNT ON; SET XACT_ABORT ON;
  DECLARE @ubic INT, @tipo NVARCHAR(20), @t0 DATETIME2 = SYSUTCDATETIME();
  SELECT @ubic = ubicacionId, @tipo = TipoEscenario FROM dbo.Eventos WHERE id = @EventoId;
  IF @ubic IS NULL THROW 50001, 'Evento no encontrado', 1;
  IF NOT EXISTS (SELECT 1 FROM dbo.CatalogoAsientosRecinto WHERE ubicacionId = @ubic)
    THROW 50002, 'El recinto del evento no tiene catálogo de asientos', 1;

  BEGIN TRAN;
  IF EXISTS (SELECT 1 FROM dbo.InventarioAsientos WHERE eventoId = @EventoId)
  BEGIN
    IF @Reemplazar = 0 THROW 50003, 'El evento ya tiene inventario (use @Reemplazar = 1)', 1;
    IF EXISTS (SELECT 1 FROM dbo.BoletosEmitidos b JOIN dbo.InventarioAsientos a ON a.id = b.asientoId WHERE a.eventoId = @EventoId)
      THROW 50004, 'El evento ya tiene boletos emitidos: no se puede reemplazar el inventario', 1;
    DELETE FROM dbo.InventarioAsientos WHERE eventoId = @EventoId;
  END;

  -- Secciones del evento = sectores del recinto con el precio de la plantilla (o el override del JSON)
  MERGE dbo.Secciones AS d
  USING (
    SELECT sr.id AS sectorId, sr.NombreMesh, sr.Tribuna, sr.NumeroSector, sr.ColorHex, sr.TieneEspaldar, sr.Capacidad,
           COALESCE(p.precio, sr.PrecioBase) AS precio
      FROM dbo.SectoresRecinto sr
      LEFT JOIN OPENJSON(ISNULL(@PreciosJson, '[]')) WITH (tribuna NVARCHAR(80) '$.tribuna', precio DECIMAL(12,2) '$.precio') p
             ON p.tribuna = sr.Tribuna
     WHERE sr.ubicacionId = @ubic
  ) AS s ON d.eventoId = @EventoId AND d.NombreMesh = s.NombreMesh
  WHEN MATCHED THEN UPDATE SET precio = s.precio, capacidad = s.Capacidad, Tribuna = s.Tribuna, NumeroSector = s.NumeroSector,
                               ColorHex = s.ColorHex, TieneEspaldar = s.TieneEspaldar, SectorRecintoId = s.sectorId
  WHEN NOT MATCHED THEN INSERT (eventoId, nombre, precio, capacidad, NombreMesh, Tribuna, NumeroSector, ColorHex, TieneEspaldar, SectorRecintoId)
       VALUES (@EventoId, s.NombreMesh, s.precio, s.Capacidad, s.NombreMesh, s.Tribuna, s.NumeroSector, s.ColorHex, s.TieneEspaldar, s.sectorId);

  INSERT INTO dbo.InventarioAsientos WITH (TABLOCK) (seccionId, fila, numero, estado, eventoId, catalogoAsientoId, Precio)
  SELECT sec.id, CAST(c.Fila AS NVARCHAR(10)), c.Numero,
         CASE WHEN o.sectorId IS NULL THEN 'disponible' ELSE 'oculto_escenario' END,
         @EventoId, c.id, sec.precio
    FROM dbo.CatalogoAsientosRecinto c
    JOIN dbo.Secciones sec ON sec.eventoId = @EventoId AND sec.SectorRecintoId = c.sectorId
    LEFT JOIN dbo.EscenarioSectorOculto o ON o.ubicacionId = @ubic AND o.TipoEscenario = @tipo AND o.sectorId = c.sectorId
   WHERE c.ubicacionId = @ubic;

  -- El evento hereda el punto de mira del escenario (editable luego por evento)
  UPDATE e SET TargetX = er.TargetX, TargetY = er.TargetY, TargetZ = er.TargetZ
    FROM dbo.Eventos e JOIN dbo.EscenarioRecinto er ON er.ubicacionId = e.ubicacionId AND er.TipoEscenario = e.TipoEscenario
   WHERE e.id = @EventoId;
  COMMIT;

  SELECT @EventoId AS eventoId, @tipo AS tipoEscenario,
         COUNT(*) AS asientos,
         SUM(CASE WHEN estado = 'oculto_escenario' THEN 1 ELSE 0 END) AS ocultos,
         DATEDIFF(MILLISECOND, @t0, SYSUTCDATETIME()) AS ms
    FROM dbo.InventarioAsientos WHERE eventoId = @EventoId;
END
