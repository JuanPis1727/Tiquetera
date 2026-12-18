-- La portada cuenta puestos libres y precio mínimo por evento: un índice cubriente evita recorrer toda la tabla.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Inventario_evento_estado' AND object_id = OBJECT_ID('dbo.InventarioAsientos'))
  CREATE INDEX IX_Inventario_evento_estado ON dbo.InventarioAsientos (eventoId, estado) INCLUDE (Precio);
