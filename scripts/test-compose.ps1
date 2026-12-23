param([switch]$Satellite)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $config = docker compose config --format json
    if ($LASTEXITCODE -ne 0) { throw 'Compose validation failed.' }
    $services = ($config | ConvertFrom-Json).services
    if (Test-Path -LiteralPath 'private/persistence.local' -PathType Leaf) {
        $storage = docker compose -f compose.yaml -f deployment/local/compose.persistence.yaml config --no-env-resolution --format json
        if ($LASTEXITCODE) { throw 'Persistence overlay validation failed.' }
        $project = $storage | ConvertFrom-Json
        $worker = $project.services.'postgres-backup'
        if (!$project.services.postgres -or $project.services.postgres.ports -or
            !$worker -or $worker.ports -or !$worker.read_only -or
            $worker.networks.PSObject.Properties.Name -notcontains 'storage' -or
            $worker.secrets.Count -ne 1 -or $worker.secrets[0].source -ne 'postgres_backup' -or
            !$project.networks.storage.internal -or
            $project.services.api.networks.PSObject.Properties.Name -notcontains 'storage' -or
            $project.services.postgres.networks.PSObject.Properties.Name -notcontains 'storage') {
            throw 'Expected an internal database in the application project with no published ports.'
        }
        foreach ($service in @('postgres', 'postgres-backup')) {
            $ready = docker compose -p home-assist -f compose.yaml --profile persistence ps $service --format '{{.Health}}'
            if ($LASTEXITCODE -ne 0 -or $ready -ne 'healthy') { throw "$service is not healthy." }
        }
    }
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
    $reference = Invoke-WebRequest -UseBasicParsing -Uri "$url/api/docs" -TimeoutSec 10 -MaximumRedirection 0
    if ($reference.Content -notmatch 'href="/api/openapi.json"') {
        throw 'Expected the API reference with a link to the OpenAPI document.'
    }
    $spec = Invoke-RestMethod -Uri "$url/api/openapi.json" -TimeoutSec 10 -MaximumRedirection 0
    if (!$spec.openapi -or !$spec.paths.'/api/health'.get -or !$spec.paths.'/api/docs'.get) {
        throw 'Missing OpenAPI routes. Check whether the API image needs a rebuild.'
    }
    if ($Satellite) {
        $satellitePage = Invoke-WebRequest -UseBasicParsing -Uri "$url/satellite" -TimeoutSec 10 -MaximumRedirection 0
        if ($satellitePage.Content -notmatch 'id="root"') { throw 'Missing satellite page.' }
        $worklet = Invoke-WebRequest -UseBasicParsing -Uri "$url/wake-frames.js" -TimeoutSec 10 -MaximumRedirection 0
        if ($worklet.Content -notmatch 'registerProcessor') { throw 'Missing wake audio worklet.' }
        node scripts/setup-wake.mjs --verify-served $ports[0].published
        if ($LASTEXITCODE -ne 0) { throw 'Satellite model check failed.' }
    }
    Write-Output "Web, API proxy and OpenAPI discovery checks passed at $url."
}
finally {
    Pop-Location
}
