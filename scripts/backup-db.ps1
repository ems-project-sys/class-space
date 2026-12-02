param(
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$BackupDir = ".\backups",
  [int]$RetentionDays = 14
)

if (-not $DatabaseUrl) {
  Write-Error "Podaj parametr -DatabaseUrl lub ustaw zmienną środowiskową DATABASE_URL."
  exit 1
}

$pgDump = "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe"
if (-not (Test-Path $pgDump)) { $pgDump = "pg_dump" }

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$outFile = Join-Path $BackupDir "classspace_$timestamp.dump"

& $pgDump --format=custom --no-owner --no-acl --file="$outFile" "$DatabaseUrl"
if ($LASTEXITCODE -ne 0) {
  Write-Error "Tworzenie kopii zapasowej nie powiodło się."
  exit $LASTEXITCODE
}

Get-ChildItem -Path $BackupDir -Filter "classspace_*.dump" |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$RetentionDays) } |
  Remove-Item -Force

Write-Host "Kopia zapasowa zapisana: $outFile"
