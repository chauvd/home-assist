[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('Start', 'Stop', 'Refresh')]
    [string]$Action,
    [ValidateSet('Docker', 'External')]
    [string]$HomeAssistantProvider,
    [switch]$ProvisionWorkstation
)

$ErrorActionPreference = 'Stop'
if (!$HomeAssistantProvider) {
    $HomeAssistantProvider = if (Test-Path -LiteralPath "$PSScriptRoot/external-home-assistant.local") {
        'External'
    } else {
        'Docker'
    }
}
$manageAutomation = $HomeAssistantProvider -eq 'Docker'
$target = if ($manageAutomation) { 'Home Assistant and development applications' } else { 'Development applications only' }
$automation = @('-p', 'home-assist-automation', '-f', 'deployment/local/compose.home-assistant.yaml')
$apps = @('-p', 'home-assist', '-f', 'compose.yaml', '-f', 'compose.override.yaml')

if (Test-Path -LiteralPath "$PSScriptRoot/../config/local" -PathType Container) {
    $apps += @('-f', 'deployment/local/compose.settings.yaml')
}

if (Test-Path -LiteralPath "$PSScriptRoot/speech-gpu.local" -PathType Leaf) {
    $apps += @('-f', 'deployment/local/compose.speech-gpu.yaml')
}

if (Test-Path -LiteralPath "$PSScriptRoot/../private/compose-haos.env" -PathType Leaf) {
    $apps += @('-f', 'deployment/local/compose.household.yaml')
}
if (Test-Path -LiteralPath "$PSScriptRoot/../private/satellites.json" -PathType Leaf) {
    if (!(Test-Path -LiteralPath "$PSScriptRoot/../private/compose-haos.env" -PathType Leaf)) {
        throw 'Home Assistant satellite authentication requires the integrated household overlay.'
    }
    if ($ProvisionWorkstation) { throw 'Home Assistant sign-in replaces workstation provisioning.' }
    $apps += @('-f', 'deployment/local/compose.identity.yaml')
}
if (Test-Path -LiteralPath "$PSScriptRoot/../private/persistence.local" -PathType Leaf) {
    if (!(Test-Path -LiteralPath "$PSScriptRoot/../private/satellites.json" -PathType Leaf)) {
        throw 'Persistence requires Home Assistant satellite authentication.'
    }
    $apps += @('-f', 'deployment/local/compose.persistence.yaml')
}
function Invoke-PlatformCompose {
    param([string[]]$Project, [string[]]$Command)
    docker compose @Project @Command
    if ($LASTEXITCODE -ne 0) {
        throw "Compose failed for $($Project[1]) during $($Command[0]) (exit $LASTEXITCODE)."
    }
}

Push-Location (Join-Path $PSScriptRoot '..')
try {
    if (!$PSCmdlet.ShouldProcess($target, $Action)) {
        return
    }

    if ($manageAutomation) { Invoke-PlatformCompose $automation @('config', '--quiet') }
    Invoke-PlatformCompose $apps @('config', '--quiet')

    if ($Action -eq 'Stop') {
        # Compose stop ignores absent and stopped containers, retaining their volumes.
        Invoke-PlatformCompose $apps @('stop')
        if ($manageAutomation) { Invoke-PlatformCompose $automation @('stop') }
        return
    }

    $mode = '--no-recreate'
    if ($Action -eq 'Refresh') {
        # Prepare both projects before interrupting any running service.
        Invoke-PlatformCompose $apps @('build', '--pull', '--no-cache')
        if ($manageAutomation) { Invoke-PlatformCompose $automation @('pull') }
        $mode = '--force-recreate'
    }

    # Compose leaves running containers alone on normal startup and waits for health.
    $up = @('up', '-d', $mode, '--wait', '--wait-timeout', '300')
    if ($manageAutomation) { Invoke-PlatformCompose $automation $up }
    Invoke-PlatformCompose $apps $up
    if ($ProvisionWorkstation) { & "$PSScriptRoot/setup-workstation.ps1" }
}
finally {
    Pop-Location
}
