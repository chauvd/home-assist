# Exercise command selection without starting or stopping any real containers.
$ErrorActionPreference = 'Stop'
$calls = [Collections.Generic.List[string]]::new()
$failOn = ''

function docker {
    $command = $args -join ' '
    $calls.Add($command)
    $script:LASTEXITCODE = [int]($command -like $failOn)
}

function Assert-PlatformCalls([string[]]$Expected) {
    if (($calls -join "`n") -ne ($Expected -join "`n")) {
        throw "Unexpected Docker commands: $($calls -join ', ')"
    }
    $calls.Clear()
}

$automation = 'compose -p home-assist-automation -f compose.home-assistant.yaml'
$apps = 'compose -p home-assist -f compose.yaml -f compose.override.yaml'
$checks = @("$automation config --quiet", "$apps config --quiet")
$prepare = @("$apps build --pull --no-cache", "$automation pull")

& "$PSScriptRoot/platform.ps1" Start
Assert-PlatformCalls ($checks + @(
    "$automation up -d --no-recreate --wait --wait-timeout 300",
    "$apps up -d --no-recreate --wait --wait-timeout 300"
))

& "$PSScriptRoot/platform.ps1" Stop
Assert-PlatformCalls ($checks + @("$apps stop", "$automation stop"))

& "$PSScriptRoot/platform.ps1" Refresh
Assert-PlatformCalls ($checks + $prepare + @(
    "$automation up -d --force-recreate --wait --wait-timeout 300",
    "$apps up -d --force-recreate --wait --wait-timeout 300"
))

$failOn = '* pull'
try {
    & "$PSScriptRoot/platform.ps1" Refresh
    throw 'A failed image pull should interrupt refresh.'
}
catch {
    if ($_.Exception.Message -notlike 'Compose failed*pull*') { throw }
}
Assert-PlatformCalls ($checks + $prepare)
Write-Output 'Platform command checks passed.'
