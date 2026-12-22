[CmdletBinding(SupportsShouldProcess)]
param()

$ErrorActionPreference = 'Stop'
if (!$PSCmdlet.ShouldProcess('Whisper and Piper', 'Download configured speech models and start offline services')) { return }
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $setup = @('compose', '-f', 'compose.yaml', '-f', 'deployment/local/compose.speech-setup.yaml', '--profile', 'speech')
    docker @setup config --quiet
    if ($LASTEXITCODE) { throw 'Invalid speech download configuration.' }
    try {
        docker @setup up -d --no-deps --wait --wait-timeout 300 whisper piper
        if ($LASTEXITCODE) { throw 'Speech model preparation failed. Check model names and registry access.' }
    }
    finally {
        docker @setup stop whisper piper
        if ($LASTEXITCODE) { throw 'Check the speech setup containers. Shutdown failed.' }
    }
    $offline = @('compose', '-f', 'compose.yaml')
    if (Test-Path -LiteralPath "$PSScriptRoot/speech-gpu.local" -PathType Leaf) {
        $offline += @('-f', 'deployment/local/compose.speech-gpu.yaml')
    }
    docker @offline --profile speech up -d --no-deps --wait --wait-timeout 180 whisper piper
    if ($LASTEXITCODE) { throw 'Offline speech startup failed. Check the configured models and Docker resources.' }
}
finally {
    Pop-Location
}
