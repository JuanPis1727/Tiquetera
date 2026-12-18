-- Foto de portada del evento (ruta pública dentro de /uploads/eventos).
IF COL_LENGTH('dbo.Eventos', 'ImagenUrl') IS NULL ALTER TABLE dbo.Eventos ADD ImagenUrl NVARCHAR(300) NULL;
