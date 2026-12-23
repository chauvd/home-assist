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

$automation = 'compose -p home-assist-automation -f deployment/local/compose.home-assistant.yaml'
$apps = 'compose -p home-assist -f compose.yaml -f compose.override.yaml'
if (Test-Path -LiteralPath "$PSScriptRoot/../config/local" -PathType Container) {
    $apps += ' -f deployment/local/compose.settings.yaml'
}
if (Test-Path -LiteralPath "$PSScriptRoot/speech-gpu.local" -PathType Leaf) {
    $apps += ' -f deployment/local/compose.speech-gpu.yaml'
}
if (Test-Path -LiteralPath "$PSScriptRoot/../private/compose-haos.env" -PathType Leaf) {
    $apps += ' -f deployment/local/compose.household.yaml'
}
if (Test-Path -LiteralPath "$PSScriptRoot/../private/satellites.json" -PathType Leaf) {
    $apps += ' -f deployment/local/compose.identity.yaml'
}
if (Test-Path -LiteralPath "$PSScriptRoot/../private/persistence.local" -PathType Leaf) {
    $apps += ' -f deployment/local/compose.persistence.yaml'
}
$checks = @("$automation config --quiet", "$apps config --quiet")
$prepare = @("$apps build --pull --no-cache", "$automation pull")

& "$PSScriptRoot/platform.ps1" Start -HomeAssistantProvider Docker
Assert-PlatformCalls ($checks + @(
    "$automation up -d --no-recreate --wait --wait-timeout 300",
    "$apps up -d --no-recreate --wait --wait-timeout 300"
))

& "$PSScriptRoot/platform.ps1" Stop -HomeAssistantProvider Docker
Assert-PlatformCalls ($checks + @("$apps stop", "$automation stop"))

& "$PSScriptRoot/platform.ps1" Refresh -HomeAssistantProvider Docker
Assert-PlatformCalls ($checks + $prepare + @(
    "$automation up -d --force-recreate --wait --wait-timeout 300",
    "$apps up -d --force-recreate --wait --wait-timeout 300"
))

& "$PSScriptRoot/platform.ps1" Start -HomeAssistantProvider External
Assert-PlatformCalls @("$apps config --quiet", "$apps up -d --no-recreate --wait --wait-timeout 300")
& "$PSScriptRoot/platform.ps1" Stop -HomeAssistantProvider External
Assert-PlatformCalls @("$apps config --quiet", "$apps stop")
& "$PSScriptRoot/platform.ps1" Refresh -HomeAssistantProvider External
Assert-PlatformCalls @("$apps config --quiet", "$apps build --pull --no-cache", "$apps up -d --force-recreate --wait --wait-timeout 300")

$failOn = '* pull'
try {
    & "$PSScriptRoot/platform.ps1" Refresh -HomeAssistantProvider Docker
    throw 'A failed image pull should interrupt refresh.'
}
catch {
    if ($_.Exception.Message -notlike 'Compose failed*pull*') { throw }
}
Assert-PlatformCalls ($checks + $prepare)
Write-Output 'Platform command checks passed.'
