$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $config = docker compose config --format json
    if ($LASTEXITCODE -ne 0) { throw 'Compose validation failed.' }
    $services = ($config | ConvertFrom-Json).services
    $ports = @($services.web.ports)
    if ($services.api.ports -or $services.ollama.ports -or
        $services.whisper.ports -or $services.piper.ports -or $ports.Count -ne 1 -or
        $ports[0].host_ip -ne '127.0.0.1' -or $ports[0].target -ne 4200) {
        throw 'Expected only a loopback web port and no published API, inference or speech ports.'
    }

    $binding = docker compose port web 4200
    if ($LASTEXITCODE -ne 0 -or $binding -ne "127.0.0.1:$($ports[0].published)") {
        throw 'Check the running web service and WEB_PORT.'
    }
    $url = "http://$binding"
    $page = Invoke-WebRequest -UseBasicParsing -Uri "$url/" -TimeoutSec 10 -MaximumRedirection 0
    if ($page.StatusCode -ne 200 -or $page.Content -notmatch 'id="root"') {
        throw 'Expected the Assistant Web page.'
    }
    $response = Invoke-RestMethod -Uri "$url/api" -TimeoutSec 10 -MaximumRedirection 0
    if ($response.message -ne 'Hello API') { throw 'Unexpected API response.' }
    Write-Output "Web and API proxy checks passed at $url."
}
finally {
    Pop-Location
}
