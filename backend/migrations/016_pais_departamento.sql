-- País y departamento de cada recinto (la ciudad ya existía), para ubicarlo al crear un evento.
IF COL_LENGTH('dbo.UbicacionesEvento', 'Pais') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD Pais NVARCHAR(80) NULL;
IF COL_LENGTH('dbo.UbicacionesEvento', 'Departamento') IS NULL ALTER TABLE dbo.UbicacionesEvento ADD Departamento NVARCHAR(80) NULL;
GO
UPDATE dbo.UbicacionesEvento SET Pais = N'Colombia' WHERE Pais IS NULL;
UPDATE u SET Departamento = m.dep
  FROM dbo.UbicacionesEvento u
  JOIN (VALUES (N'Medellín', N'Antioquia'), (N'Bogotá', N'Bogotá D.C.'), (N'Barranquilla', N'Atlántico'), (N'Cali', N'Valle del Cauca'),
               (N'Palmira', N'Valle del Cauca'), (N'Pereira', N'Risaralda'), (N'Manizales', N'Caldas'), (N'Bucaramanga', N'Santander'),
               (N'Cartagena', N'Bolívar'), (N'Armenia', N'Quindío'), (N'Ibagué', N'Tolima'), (N'Neiva', N'Huila'), (N'Valledupar', N'Cesar')) AS m(ciudad, dep)
    ON m.ciudad = u.ciudad
 WHERE u.Departamento IS NULL;
