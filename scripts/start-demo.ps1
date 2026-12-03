param()
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$logDirectory = Join-Path $projectRoot '.runtime/demo'
$nodeExecutable = (Get-Command node -ErrorAction Stop).Source
$shellExecutable = (Get-Command powershell.exe -ErrorAction Stop).Source

if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.next/BUILD_ID'))) {
  throw 'A production build is required. Run npm ci and npm run build first.'
}
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.runtime/n8n/node_modules/n8n/bin/n8n'))) {
  throw 'Install native n8n first: powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 install'
}
New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null

function Test-DemoService([string]$Uri) {
  try {
    $response = Invoke-WebRequest -Uri $Uri -UseBasicParsing -TimeoutSec 3
    return $response.StatusCode -eq 200
  } catch { return $false }
}

if (-not (Test-DemoService 'http://127.0.0.1:3000/api/settings')) {
  $appProcess = Start-Process -FilePath $nodeExecutable -ArgumentList @(
    'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1'
  ) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logDirectory 'app.out.log') `
    -RedirectStandardError (Join-Path $logDirectory 'app.err.log')
  Set-Content -LiteralPath (Join-Path $logDirectory 'app.pid') -Value $appProcess.Id
}

if (-not (Test-DemoService 'http://127.0.0.1:5678/healthz')) {
  $workflowProcess = Start-Process -FilePath $shellExecutable -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/n8n.ps1', '-Action', 'start'
  ) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logDirectory 'n8n.out.log') `
    -RedirectStandardError (Join-Path $logDirectory 'n8n.err.log')
  Set-Content -LiteralPath (Join-Path $logDirectory 'n8n.pid') -Value $workflowProcess.Id
}

$deadline = (Get-Date).AddSeconds(120)
do {
  $appReady = Test-DemoService 'http://127.0.0.1:3000/api/settings'
  $workflowReady = Test-DemoService 'http://127.0.0.1:5678/healthz'
  if ($appReady -and $workflowReady) { break }
  Start-Sleep -Seconds 1
} while ((Get-Date) -lt $deadline)

if (-not ($appReady -and $workflowReady)) {
  throw 'A service did not become ready. Inspect .runtime/demo/ logs and check ports 3000 and 5678.'
}
Write-Output 'AgentFlow: http://127.0.0.1:3000'
Write-Output 'Settings: http://127.0.0.1:3000/settings'
Write-Output 'n8n: http://127.0.0.1:5678'
Write-Output 'Services are running. Verify Supabase, Gemini and the n8n chat webhook before recording.'
