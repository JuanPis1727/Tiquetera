-- (seccionId, estado) quedó redundante: las consultas del inventario filtran por eventoId (IX_Inv_Evento_Estado).
-- Menos índices = clonado del inventario más rápido.
DROP INDEX IF EXISTS IX_Asientos_Seccion_Estado ON dbo.InventarioAsientos;
