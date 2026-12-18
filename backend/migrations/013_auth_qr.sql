-- Cuentas de usuario (clientes y personal), inicio de sesion con Google y secreto por boleta para el QR rotativo.

-- passwordHash puede ser nulo: las cuentas creadas con Google no tienen clave.
ALTER TABLE dbo.Usuarios ALTER COLUMN passwordHash NVARCHAR(255) NULL;
GO
ALTER TABLE dbo.Usuarios ADD GoogleSub NVARCHAR(64) NULL;
GO

-- El rol 'cliente' (quien compra) se suma a admin, operador, vendedor y portero.
DECLARE @ck sysname = (SELECT name FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('dbo.Usuarios') AND definition LIKE '%portero%');
IF @ck IS NOT NULL EXEC('ALTER TABLE dbo.Usuarios DROP CONSTRAINT ' + @ck);
GO
ALTER TABLE dbo.Usuarios ADD CONSTRAINT CK_Usuarios_rol CHECK (rol IN ('cliente','admin','operador','vendedor','portero'));
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Usuarios_email' AND object_id = OBJECT_ID('dbo.Usuarios'))
  CREATE UNIQUE INDEX UX_Usuarios_email ON dbo.Usuarios(email);
GO
CREATE UNIQUE INDEX UX_Usuarios_google ON dbo.Usuarios(GoogleSub) WHERE GoogleSub IS NOT NULL;
GO

-- Cada boleta lleva su propio secreto: el QR es un codigo que cambia cada 30 s y solo el servidor puede firmarlo.
ALTER TABLE dbo.BoletosEmitidos ADD SecretoQR NVARCHAR(64) NULL, UsadoEn DATETIME2 NULL;
GO
UPDATE dbo.BoletosEmitidos SET SecretoQR = LOWER(CONVERT(NVARCHAR(64), HASHBYTES('SHA2_256', CONCAT(codigo, CONVERT(NVARCHAR(40), NEWID()))), 2)) WHERE SecretoQR IS NULL;
GO
CREATE INDEX IX_Ventas_usuario ON dbo.Ventas(usuarioId, fecha DESC);
GO
