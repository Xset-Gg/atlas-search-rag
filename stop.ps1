<#
.SYNOPSIS
  Stops the backend and frontend that start.ps1 started. Nothing else is touched.

.DESCRIPTION
  Reads .runtime\processes.json. For each recorded process it checks that the PID still belongs
  to the same process (same start time) before stopping it, so a reused PID is never killed.
#>
$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$StateFile = Join-Path $Root ".runtime\processes.json"

if (-not (Test-Path $StateFile)) {
  Write-Host "start.ps1 has not recorded any running processes. Nothing to stop."
  exit 0
}

$records = @(Get-Content $StateFile -Raw | ConvertFrom-Json)
foreach ($r in $records) {
  $proc = Get-Process -Id $r.Pid -ErrorAction SilentlyContinue
  if (-not $proc) {
    Write-Host "$($r.Name) (PID $($r.Pid)) is already stopped."
    continue
  }
  $startNow = $proc.StartTime.ToUniversalTime().ToString("o")
  if ($startNow -ne $r.StartTime) {
    Write-Host "PID $($r.Pid) now belongs to another program; leaving it running."
    continue
  }
  Stop-Process -Id $r.Pid -Force
  Write-Host "Stopped $($r.Name) (PID $($r.Pid), port $($r.Port))."
}
Remove-Item $StateFile -Force
Write-Host "Done."
