# Offline test. Shadow OpenSSH and the identity lookup in this script scope.
$ErrorActionPreference = 'Stop'
$calls = [Collections.Generic.List[string]]::new()
$launcher = Join-Path $PSScriptRoot 'haos-tunnel.ps1'
$bytes = [byte[]](1..51)
$blob = [Convert]::ToBase64String($bytes)
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $fingerprint = 'SHA256:' + [Convert]::ToBase64String($sha.ComputeHash($bytes)).TrimEnd('=')
} finally {
    $sha.Dispose()
}
function Test-Path { return $true }
function ssh-keyscan {
    $script:LASTEXITCODE = 0
    "test.invalid ssh-ed25519 $blob"
}
function ssh {
    $calls.Add(($args -join ' '))
    $script:LASTEXITCODE = 0
}
try {
    & $launcher -Server test.invalid -HostFingerprint ('SHA256:' + 'A' * 43)
    throw 'Unexpected acceptance of mismatched host.'
} catch {
    if ($_.Exception.Message -notlike 'HAOS host fingerprint mismatch*') { throw }
}
if ($calls.Count) { throw 'Attempted authentication before verification.' }
& $launcher -Server test.invalid -CorePort 80 -HostFingerprint $fingerprint
if ($calls.Count -ne 1) { throw 'Expected one SSH call.' }
foreach ($expected in @('-L 127.0.0.1:18123:homeassistant:80', 'StrictHostKeyChecking=yes',
        'ExitOnForwardFailure=yes', 'IdentityAgent=none', 'BatchMode=yes', 'root@test.invalid')) {
    if (!$calls[0].Contains($expected)) { throw "Missing SSH option $expected" }
}
Write-Output 'Offline HAOS tunnel checks passed.'
