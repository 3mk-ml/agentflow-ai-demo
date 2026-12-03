$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$n8nEntry = Join-Path $projectRoot '.runtime/n8n/node_modules/n8n/bin/n8n'
if (-not (Test-Path -LiteralPath $n8nEntry)) { throw 'Native n8n is not installed.' }
$env:N8N_USER_FOLDER = Join-Path $projectRoot '.runtime/n8n-state'
$env:N8N_DIAGNOSTICS_ENABLED = 'false'
$env:N8N_VERSION_NOTIFICATIONS_ENABLED = 'false'
$env:N8N_PERSONALIZATION_ENABLED = 'false'
$workflowPath = Join-Path $projectRoot '.runtime/n8n-smoke-workflow.json'
$workflow = @{
  id = 'af00RuntimeSmoke'
  name = 'AF-00 - Native runtime verification (test only)'
  active = $false
  settings = @{ executionOrder = 'v1' }
  nodes = @(
    @{ id = 'smoke-trigger'; name = 'Manual verification'; type = 'n8n-nodes-base.manualTrigger'; typeVersion = 1; position = @(0,0); parameters = @{} },
    @{ id = 'smoke-set'; name = 'Verified result'; type = 'n8n-nodes-base.set'; typeVersion = 3.4; position = @(250,0); parameters = @{ assignments = @{ assignments = @(@{id='native-result'; name='nativeRuntime'; type='boolean'; value=$true}) }; options = @{} } }
  )
  connections = @{ 'Manual verification' = @{ main = ,@(@{node='Verified result'; type='main'; index=0}) } }
}
[System.IO.File]::WriteAllText($workflowPath, ($workflow | ConvertTo-Json -Depth 20), [System.Text.UTF8Encoding]::new($false))
$importOutput = & node $n8nEntry import:workflow --input=$workflowPath 2>&1
$importOutput | Set-Content -LiteralPath (Join-Path $projectRoot '.runtime/n8n-smoke-import.log')
if ($LASTEXITCODE -ne 0) { $importOutput | Write-Output; throw 'n8n smoke import failed.' }
$executeOutput = & node $n8nEntry execute --id=af00RuntimeSmoke 2>&1
$executeOutput | Set-Content -LiteralPath (Join-Path $projectRoot '.runtime/n8n-smoke-execution.log')
$executeOutput | Write-Output
if ($LASTEXITCODE -ne 0) { throw 'n8n smoke execution failed.' }
if (($executeOutput -join "`n") -notmatch 'nativeRuntime') { throw 'n8n execution did not return the expected result field.' }
Write-Output 'PASS: native n8n imported and executed an actual workflow. This does not verify Gemini or Supabase.'
