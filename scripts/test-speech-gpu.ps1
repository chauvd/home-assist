# Exercise both running services with synthetic inputs before checking loaded libraries.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    node --env-file-if-exists=.env scripts/test-speech.mjs
    if ($LASTEXITCODE) { throw 'Synthetic speech checks failed.' }

    $libraries = @{
        whisper = @('libcublas.so.12')
        piper = @('libonnxruntime_providers_cuda.so', 'libcudnn_engines')
    }
    foreach ($service in $libraries.Keys) {
        foreach ($library in $libraries[$service]) {
            docker compose --profile speech exec -T $service sh -c 'grep -Fqs "$1" /proc/[0-9]*/maps' sh $library
            if ($LASTEXITCODE) { throw "$service did not load $library during inference." }
        }
        Write-Output "$service loaded CUDA libraries."
    }
}
finally {
    Pop-Location
}
