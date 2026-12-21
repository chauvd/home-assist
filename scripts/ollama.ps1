[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('Import', 'List', 'Status', 'Verify')]
    [string]$Action,
    [string]$Source = $env:OLLAMA_MODELS
)

$ErrorActionPreference = 'Stop'
$compose = @('compose', '-p', 'home-assist', '-f', 'compose.yaml')
Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (!$PSCmdlet.ShouldProcess('Docker Ollama', $Action)) { return }
    if ($Action -eq 'Import') {
        if (!$Source) { $Source = Join-Path $HOME '.ollama/models' }
        $path = (Resolve-Path -LiteralPath $Source).Path
        if (!(Test-Path -LiteralPath (Join-Path $path 'blobs') -PathType Container)) {
            throw 'Select the native Ollama models directory.'
        }
        $running = docker @compose ps --status running -q ollama
        if ($LASTEXITCODE) { throw 'Cannot determine Ollama state.' }
        if ($running) { throw 'Stop the Docker ollama service before importing.' }
        docker @compose -f deployment/local/compose.import.yaml run --rm --no-deps -T -v "${path}:/source:ro" model-import
    } elseif ($Action -eq 'List') {
        docker @compose exec -T ollama ollama list
    } elseif ($Action -eq 'Status') {
        docker @compose exec -T ollama ollama ps
    } else {
        docker @compose exec -T ollama nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
        if ($LASTEXITCODE) { throw 'GPU unavailable.' }
        docker @compose exec -T api node -e "fetch('http://127.0.0.1:3000/api/inference/health',{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).then(({status})=>{console.log(status);if(status!=='ready')process.exitCode=1})"
    }
    if ($LASTEXITCODE) { throw "Ollama $Action failed." }
} finally {
    Pop-Location
}
