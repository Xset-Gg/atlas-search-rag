<#
.SYNOPSIS
  Starts the Atlas Search backend (FastAPI) and frontend (Next.js) on localhost.

.DESCRIPTION
  - Reads ports and settings from .env (copied from .env.example on first run).
  - Refuses to start when a port is already in use, and reports the owner.
    It never stops a program it did not start.
  - Creates .venv and installs Python dependencies, installs npm packages and builds the
    frontend when needed.
  - Records the PIDs it starts in .runtime\processes.json so stop.ps1 can stop exactly those.

  Run from the project folder:
    powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
#>
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Runtime = Join-Path $Root ".runtime"
$StateFile = Join-Path $Runtime "processes.json"
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null

function Write-Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Fail($msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

# --- Configuration -------------------------------------------------------------------------------
$envPath = Join-Path $Root ".env"
if (-not (Test-Path $envPath)) {
  Copy-Item (Join-Path $Root ".env.example") $envPath
  Write-Step "Created .env from .env.example"
}
$dotenv = @{}
foreach ($line in Get-Content $envPath) {
  $t = $line.Trim()
  if ($t -and -not $t.StartsWith("#") -and $t -match '^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
    $dotenv[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
  }
}
function Get-Setting($name, $default) {
  if ($dotenv.ContainsKey($name) -and $dotenv[$name] -ne "") { return $dotenv[$name] }
  return $default
}
$BackendPort = [int](Get-Setting "BACKEND_PORT" "8000")
$FrontendPort = [int](Get-Setting "FRONTEND_PORT" "3000")
# Derived from the ports so that changing BACKEND_PORT / FRONTEND_PORT is enough.
$ApiUrl = "http://localhost:$BackendPort/api"
$CorsOrigins = "http://localhost:$FrontendPort,http://127.0.0.1:$FrontendPort"

# --- Port checks (report only; never terminate anything) -----------------------------------------
function Get-PortOwner([int]$port) {
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $conn) { return $null }
  $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
  $name = if ($proc) { $proc.ProcessName } else { "unknown" }
  return "PID $($conn.OwningProcess) ($name)"
}
foreach ($pair in @(@{ Port = $BackendPort; Label = "backend" }, @{ Port = $FrontendPort; Label = "frontend" })) {
  $owner = Get-PortOwner $pair.Port
  if ($owner) {
    Write-Fail ("Port $($pair.Port) needed by the $($pair.Label) is already in use by $owner. " +
      "If that is an earlier copy of this app, run .\stop.ps1 first. Otherwise stop that program " +
      "or change BACKEND_PORT / FRONTEND_PORT in .env. This script does not stop unrelated programs.")
  }
}

# --- Tooling -------------------------------------------------------------------------------------
Write-Step "Checking Python 3.10+ and Node.js 18.18+"
$pythonCandidates = @(
  @{ Exe = "py"; Args = @("-3") },
  @{ Exe = "python"; Args = @() },
  @{ Exe = "python3"; Args = @() }
)
$python = $null
foreach ($c in $pythonCandidates) {
  if (-not (Get-Command $c.Exe -ErrorAction SilentlyContinue)) { continue }
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"   # Windows PowerShell 5.1 can turn native stderr into a terminating error
  $v = & $c.Exe @($c.Args) --version 2>&1
  $ErrorActionPreference = $prevPref
  if ($LASTEXITCODE -eq 0 -and "$v" -match "Python 3\.(\d+)" -and [int]$matches[1] -ge 10) { $python = $c; break }
}
if (-not $python) { Write-Fail "Python 3.10+ was not found. Install it from python.org and tick 'Add to PATH'." }

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Write-Fail "Node.js was not found. Install the LTS version from nodejs.org."
}
$nodeVersion = (node --version).TrimStart("v")
$nodeParts = $nodeVersion.Split(".")
if ([int]$nodeParts[0] -lt 18 -or ([int]$nodeParts[0] -eq 18 -and [int]$nodeParts[1] -lt 18)) {
  Write-Fail "Node.js $nodeVersion is too old. Install Node.js 18.18 or newer."
}

# --- Backend dependencies --------------------------------------------------------------------------
$venvDir = Join-Path $Root ".venv"
$venvPython = Join-Path $venvDir "Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
  Write-Step "Creating Python virtual environment in .venv"
  & $python.Exe @($python.Args) -m venv $venvDir
  if ($LASTEXITCODE -ne 0) { Write-Fail "Could not create .venv" }
}
$depsStamp = Join-Path $Runtime "python-deps.stamp"
$reqFile = Join-Path $Root "requirements.txt"
if (-not (Test-Path $depsStamp) -or (Get-Item $reqFile).LastWriteTime -gt (Get-Item $depsStamp).LastWriteTime) {
  Write-Step "Installing Python dependencies (first run can take a few minutes)"
  & $venvPython -m pip install --quiet --upgrade pip
  & $venvPython -m pip install --quiet -r $reqFile
  if ($LASTEXITCODE -ne 0) { Write-Fail "pip install failed. See the output above." }
  Set-Content -Path $depsStamp -Value (Get-Date -Format o)
}

# --- Frontend dependencies and build ---------------------------------------------------------------
$frontend = Join-Path $Root "frontend"
$nextBin = Join-Path $frontend "node_modules\next\dist\bin\next"
if (-not (Test-Path $nextBin)) {
  Write-Step "Installing frontend packages (npm)"
  Push-Location $frontend
  try {
    if (Test-Path (Join-Path $frontend "package-lock.json")) { npm ci --no-audit --no-fund } else { npm install --no-audit --no-fund }
    if ($LASTEXITCODE -ne 0) { Write-Fail "npm install failed." }
  } finally { Pop-Location }
}
$buildStamp = Join-Path $Runtime "frontend-build.txt"
$buildKey = "$ApiUrl"
$needsBuild = -not (Test-Path (Join-Path $frontend ".next\BUILD_ID")) -or
  -not (Test-Path $buildStamp) -or ((Get-Content $buildStamp -Raw).Trim() -ne $buildKey)
if ($needsBuild) {
  Write-Step "Building the frontend for $ApiUrl"
  $env:NEXT_PUBLIC_API_URL = $ApiUrl
  Push-Location $frontend
  try {
    & node $nextBin build
    if ($LASTEXITCODE -ne 0) { Write-Fail "Frontend build failed. See the output above." }
  } finally { Pop-Location }
  Set-Content -Path $buildStamp -Value $buildKey
}

# --- Start the processes -----------------------------------------------------------------------------
$env:CORS_ORIGINS = $CorsOrigins
$started = @()
function Stop-Started {
  foreach ($s in $started) { Stop-Process -Id $s.Pid -Force -ErrorAction SilentlyContinue }
}

Write-Step "Starting backend on http://localhost:$BackendPort"
$backend = Start-Process -FilePath $venvPython `
  -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$BackendPort") `
  -WorkingDirectory (Join-Path $Root "backend") -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $Runtime "backend.log") -RedirectStandardError (Join-Path $Runtime "backend.err.log")
$started += [pscustomobject]@{ Name = "backend"; Pid = $backend.Id; Port = $BackendPort; StartTime = $backend.StartTime.ToUniversalTime().ToString("o") }

Write-Step "Starting frontend on http://localhost:$FrontendPort"
$frontendProc = Start-Process -FilePath "node" `
  -ArgumentList @($nextBin, "start", "-p", "$FrontendPort") `
  -WorkingDirectory $frontend -WindowStyle Hidden -PassThru `
  -RedirectStandardOutput (Join-Path $Runtime "frontend.log") -RedirectStandardError (Join-Path $Runtime "frontend.err.log")
$started += [pscustomobject]@{ Name = "frontend"; Pid = $frontendProc.Id; Port = $FrontendPort; StartTime = $frontendProc.StartTime.ToUniversalTime().ToString("o") }
ConvertTo-Json -InputObject @($started) | Set-Content -Path $StateFile

function Wait-Http($url, $proc, $label) {
  for ($i = 0; $i -lt 60; $i++) {
    if ($proc.HasExited) { return $false }
    try {
      $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
      if ($r.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Seconds 1
  }
  return $false
}
Write-Step "Waiting for the services to respond"
if (-not (Wait-Http "http://127.0.0.1:$BackendPort/api/health" $backend "backend")) {
  Stop-Started
  Remove-Item $StateFile -ErrorAction SilentlyContinue
  Write-Fail "Backend did not start. See .runtime\backend.err.log"
}
if (-not (Wait-Http "http://127.0.0.1:$FrontendPort/" $frontendProc "frontend")) {
  Stop-Started
  Remove-Item $StateFile -ErrorAction SilentlyContinue
  Write-Fail "Frontend did not start. See .runtime\frontend.err.log"
}

Write-Host ""
Write-Host "Atlas Search is running:" -ForegroundColor Green
Write-Host "  App:      http://localhost:$FrontendPort"
Write-Host "  API docs: http://localhost:$BackendPort/docs"
Write-Host "  Stop with: .\stop.ps1"
