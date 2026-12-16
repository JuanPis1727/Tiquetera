# Ejecutar como ADMINISTRADOR. Prepara SQL Server Express local para la app Tiquetera:
#  - habilita autenticación mixta y TCP/IP en el puerto 1433
#  - crea el login 'tiquetera_app' (db_owner en Tiquetera) con contraseña aleatoria
#  - escribe la configuración en .env
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$inst = 'MSSQL16.SQLEXPRESS'
$base = "HKLM:\SOFTWARE\Microsoft\Microsoft SQL Server\$inst\MSSQLServer"

Set-ItemProperty $base -Name LoginMode -Value 2
$tcp = "$base\SuperSocketNetLib\Tcp"
Set-ItemProperty $tcp -Name Enabled -Value 1
Set-ItemProperty "$tcp\IPAll" -Name TcpPort -Value '1433'
Set-ItemProperty "$tcp\IPAll" -Name TcpDynamicPorts -Value ''
Restart-Service 'MSSQL$SQLEXPRESS' -Force

$pwd = -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 24 | % { [char]$_ }) + 'aA1!'
$c = New-Object System.Data.SqlClient.SqlConnection 'Server=localhost\SQLEXPRESS;Database=master;Integrated Security=True;TrustServerCertificate=True'
$c.Open(); $cmd = $c.CreateCommand()
$cmd.CommandText = "IF DB_ID('Tiquetera') IS NULL CREATE DATABASE Tiquetera;
IF SUSER_ID('tiquetera_app') IS NULL CREATE LOGIN tiquetera_app WITH PASSWORD='$pwd', CHECK_POLICY=OFF; ELSE ALTER LOGIN tiquetera_app WITH PASSWORD='$pwd';"
[void]$cmd.ExecuteNonQuery()
$cmd.CommandText = "USE Tiquetera; IF USER_ID('tiquetera_app') IS NULL CREATE USER tiquetera_app FOR LOGIN tiquetera_app; ALTER ROLE db_owner ADD MEMBER tiquetera_app;"
[void]$cmd.ExecuteNonQuery(); $c.Close()

@"
NODE_ENV=development
PORT=3000

DB_SERVER=localhost
DB_PORT=1433
DB_NAME=Tiquetera
DB_AUTH=sql
DB_DOMAIN=
DB_USER=tiquetera_app
DB_PASSWORD=$pwd
DB_ENCRYPT=true
DB_TRUST_CERT=true
"@ | Set-Content "$root\.env" -Encoding utf8
Write-Host 'Listo. .env actualizado (no se sube a git).'
