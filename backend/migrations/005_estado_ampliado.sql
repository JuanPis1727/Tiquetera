-- 'oculto_escenario' (16 caracteres) no cabía en estado NVARCHAR(15).
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.InventarioAsientos') AND name = 'estado' AND max_length < 40)
BEGIN
  IF OBJECT_ID('dbo.CK_Inv_Estado') IS NOT NULL ALTER TABLE dbo.InventarioAsientos DROP CONSTRAINT CK_Inv_Estado;
  DECLARE @df sysname = (SELECT dc.name FROM sys.default_constraints dc JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
                          WHERE dc.parent_object_id = OBJECT_ID('dbo.InventarioAsientos') AND c.name = 'estado');
  IF @df IS NOT NULL EXEC('ALTER TABLE dbo.InventarioAsientos DROP CONSTRAINT ' + @df);
  DROP INDEX IF EXISTS IX_Asientos_Seccion_Estado ON dbo.InventarioAsientos;
  DROP INDEX IF EXISTS IX_Inv_Evento_Estado ON dbo.InventarioAsientos;
  ALTER TABLE dbo.InventarioAsientos ALTER COLUMN estado NVARCHAR(20) NOT NULL;
  ALTER TABLE dbo.InventarioAsientos ADD CONSTRAINT DF_Inv_estado DEFAULT 'disponible' FOR estado;
  ALTER TABLE dbo.InventarioAsientos ADD CONSTRAINT CK_Inv_Estado CHECK (estado IN ('disponible','reservado','vendido','bloqueado','oculto_escenario'));
  EXEC('CREATE INDEX IX_Asientos_Seccion_Estado ON dbo.InventarioAsientos (seccionId, estado)');
  EXEC('CREATE INDEX IX_Inv_Evento_Estado ON dbo.InventarioAsientos (eventoId, estado) INCLUDE (BloqueoExpiraEn, ReservadoPorSessionId)');
END
