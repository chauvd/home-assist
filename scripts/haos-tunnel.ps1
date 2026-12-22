[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$')]
    [string]$Server,
    [Parameter(Mandatory)]
    [ValidatePattern('^SHA256:[A-Za-z0-9+/]{43}$')]
    [string]$HostFingerprint,
    [ValidateRange(1, 65535)][int]$SshPort = 22,
    [ValidateRange(1, 65535)][int]$CorePort = 8123,
    [ValidateRange(1024, 65535)][int]$LocalPort = 18123
)
$ErrorActionPreference = 'Stop'
$forward = "127.0.0.1:${LocalPort}:homeassistant:${CorePort}"
if (!$PSCmdlet.ShouldProcess("${Server}:${SshPort}", "Open SSH tunnel $forward")) { return }

$identity = Join-Path $HOME '.ssh/home-assist-haos-tunnel'
if (!(Test-Path -LiteralPath $identity -PathType Leaf)) { throw 'Missing dedicated HAOS tunnel key.' }

# Compare with the fingerprint obtained independently in the trusted HAOS console.
# Windows PowerShell treats the SSH banner on stderr as an error under Stop.
try {
    $ErrorActionPreference = 'Continue'
    $keys = @(ssh-keyscan -T 5 -p $SshPort -t ed25519 $Server 2>$null)
} finally {
    $ErrorActionPreference = 'Stop'
}
if ($LASTEXITCODE -ne 0 -or $keys.Count -ne 1 -or
    $keys[0] -cnotmatch '^\S+ ssh-ed25519 ([a-zA-Z0-9+/]{68})$') {
    throw 'Could not retrieve a single HAOS Ed25519 host key.'
}
$key = $Matches[1]
$hash = [Security.Cryptography.SHA256]::Create()
try {
    $digest = $hash.ComputeHash([Convert]::FromBase64String($key))
    $actual = 'SHA256:' + [Convert]::ToBase64String($digest).TrimEnd('=')
} finally {
    $hash.Dispose()
}
if ($actual -cne $HostFingerprint) { throw 'HAOS host fingerprint mismatch. Connection refused.' }

$pin = [IO.Path]::GetTempFileName()
try {
    [IO.File]::WriteAllText($pin, "haos-tunnel ssh-ed25519 $key`n", [Text.Encoding]::ASCII)
    $knownHosts = 'UserKnownHostsFile=' + $pin.Replace('\','/').Replace(' ', '\ ')
    ssh -F none -N -T -p $SshPort -i $identity -L $forward -o $knownHosts `
        -o GlobalKnownHostsFile=none -o HostKeyAlias=haos-tunnel -o StrictHostKeyChecking=yes `
        -o HostKeyAlgorithms=ssh-ed25519 -o UpdateHostKeys=no -o IdentitiesOnly=yes `
        -o IdentityAgent=none -o BatchMode=yes -o ExitOnForwardFailure=yes `
        -o ConnectTimeout=5 -o ServerAliveInterval=15 -o ServerAliveCountMax=2 "root@$Server"
    if ($LASTEXITCODE -ne 0) { throw 'SSH tunnel ended with an error.' }
} finally {
    [IO.File]::Delete($pin)
}
