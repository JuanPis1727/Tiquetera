# Reinicia SQL Express local y le fija memoria minima/maxima para que Windows no se la quite
# (en este equipo, con ~800 MB libres, el servidor se quedaba sin responder).
# Requiere PowerShell como administrador.
$ErrorActionPreference = 'Stop'
Restart-Service 'MSSQL$SQLEXPRESS' -Force
Start-Sleep 8
$c = New-Object System.Data.SqlClient.SqlConnection 'Server=localhost,1433;Database=master;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=60'
$c.Open()
$m = $c.CreateCommand()
$m.CommandText = "EXEC sp_configure 'show advanced options',1; RECONFIGURE; EXEC sp_configure 'min server memory (MB)',768; EXEC sp_configure 'max server memory (MB)',1280; RECONFIGURE;"
$m.ExecuteNonQuery() | Out-Null
$m.CommandText = "SELECT name, value_in_use FROM sys.configurations WHERE name LIKE '%server memory%'"
$r = $m.ExecuteReader(); while ($r.Read()) { "$($r[0]) = $($r[1])" }
$c.Close()
