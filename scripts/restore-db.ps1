param(
  [Parameter(Mandatory = $true)]
  [string]$BackupFile,
  [string]$DatabaseUrl = $env:DATABASE_URL
)

if (-not (Test-Path $BackupFile)) {
  Write-Error "Nie znaleziono pliku kopii: $BackupFile"
  exit 1
}
if (-not $DatabaseUrl) {
  Write-Error "Podaj parametr -DatabaseUrl lub ustaw zmienną środowiskową DATABASE_URL."
  exit 1
}

$pgRestore = "C:\Program Files\PostgreSQL\16\bin\pg_restore.exe"
if (-not (Test-Path $pgRestore)) { $pgRestore = "pg_restore" }

& $pgRestore --clean --if-exists --no-owner --no-acl --dbname="$DatabaseUrl" "$BackupFile"
if ($LASTEXITCODE -ne 0) {
  Write-Error "Odtwarzanie bazy danych nie powiodło się."
  exit $LASTEXITCODE
}

Write-Host "Baza danych została odtworzona z pliku: $BackupFile"
