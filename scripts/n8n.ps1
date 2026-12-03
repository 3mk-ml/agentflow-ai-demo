param(
  [ValidateSet('start','version','import','export','execute','publish','unpublish','install')]
  [string]$Action = 'start',
  [string]$WorkflowId
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $projectRoot '.runtime/n8n'
$n8nEntry = Join-Path $runtimeRoot 'node_modules/n8n/bin/n8n'
$supabaseCa = Join-Path $projectRoot '.agentflow/supabase-ca.crt'
if (Test-Path -LiteralPath $supabaseCa) { $env:NODE_EXTRA_CA_CERTS = $supabaseCa }
if ($Action -eq 'install') {
  $env:NODE_OPTIONS = "$env:NODE_OPTIONS --max-old-space-size=1024".Trim()
  npm install --prefix $runtimeRoot n8n@2.45.4 --legacy-peer-deps --maxsockets=2 --prefer-offline --no-audit --no-fund
  exit $LASTEXITCODE
}
if (-not (Test-Path -LiteralPath $n8nEntry)) {
  throw 'Native n8n is not installed. Run: powershell -ExecutionPolicy Bypass -File scripts/n8n.ps1 install'
}
$env:N8N_USER_FOLDER = Join-Path $projectRoot '.runtime/n8n-state'
$env:N8N_DIAGNOSTICS_ENABLED = 'false'
$env:N8N_VERSION_NOTIFICATIONS_ENABLED = 'false'
$env:N8N_PERSONALIZATION_ENABLED = 'false'
$env:N8N_HOST = '127.0.0.1'
$env:N8N_LISTEN_ADDRESS = '127.0.0.1'
$env:N8N_PORT = '5678'
$env:N8N_PROTOCOL = 'http'
$env:N8N_WEBHOOK_URL = 'http://127.0.0.1:5678/'
$env:N8N_SECURE_COOKIE = 'false'
switch ($Action) {
  'start' { node $n8nEntry start }
  'version' { node $n8nEntry --version }
  'import' {
    $workflowDirectory = Join-Path $projectRoot 'workflows'
    node $n8nEntry import:workflow --separate "--input=$workflowDirectory"
  }
  'export' {
    $exportRoot = Join-Path $projectRoot '.runtime/workflow-exports'
    New-Item -ItemType Directory -Force -Path $exportRoot | Out-Null
    node $n8nEntry export:workflow --all --separate "--output=$exportRoot"
  }
  'execute' {
    if (-not $WorkflowId) { throw 'Use -WorkflowId with execute.' }
    node $n8nEntry execute --id=$WorkflowId
  }
  'publish' {
    if (-not $WorkflowId) { throw 'Use -WorkflowId with publish.' }
    node $n8nEntry publish:workflow --id=$WorkflowId
  }
  'unpublish' {
    if (-not $WorkflowId) { throw 'Use -WorkflowId with unpublish.' }
    node $n8nEntry unpublish:workflow --id=$WorkflowId
  }
}
exit $LASTEXITCODE
