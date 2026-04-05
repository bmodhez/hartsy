param(
	[ValidateSet("asgi", "wsgi")]
	[string]$ServerType = "asgi",
	[string]$HostAddress = "0.0.0.0",
	[int]$Port = 8000,
	[switch]$SkipMigrate,
	[switch]$SkipCollectStatic
)

$ErrorActionPreference = "Stop"

Set-Location $PSScriptRoot

$pythonExe = Join-Path $PSScriptRoot "venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
	$pythonExe = "python"
}

# Force production process mode for this session.
$env:DJANGO_ENV = "production"
$env:DJANGO_DEBUG = "0"

Write-Host "Starting Django in production mode..." -ForegroundColor Cyan
Write-Host "Server type: $ServerType | Host: $HostAddress | Port: $Port" -ForegroundColor DarkCyan

if (-not $SkipMigrate) {
	Write-Host "Running migrations..." -ForegroundColor Yellow
	& $pythonExe manage.py migrate
}

if (-not $SkipCollectStatic) {
	Write-Host "Collecting static files..." -ForegroundColor Yellow
	& $pythonExe manage.py collectstatic --noinput
}

if ($ServerType -eq "asgi") {
	Write-Host "Launching Daphne (ASGI)..." -ForegroundColor Green
	& $pythonExe -m daphne -b $HostAddress -p $Port config.asgi:application
	exit $LASTEXITCODE
}

Write-Host "Launching Waitress (WSGI)..." -ForegroundColor Green
Write-Host "Note: WSGI mode does not support websocket chat; use ASGI for realtime chat." -ForegroundColor DarkYellow
& $pythonExe -m waitress --listen "$HostAddress`:$Port" config.wsgi:application
