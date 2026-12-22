[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or !$env:LOCALAPPDATA) { throw 'Use a Windows workstation profile.' }
$folder = Join-Path $env:LOCALAPPDATA 'HomeAssist'
if (!$PSCmdlet.ShouldProcess($folder, 'Install the provisioned workstation credential')) { return }

$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
$acl.AddAccessRule($rule)
if (!(Test-Path -LiteralPath $folder)) {
    New-Item -ItemType Directory -Path $folder -ErrorAction Stop | Out-Null
}
$item = Get-Item -LiteralPath $folder -Force
if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    (Get-Acl -LiteralPath $folder).GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $identity.Value) {
    throw 'Expected a private local HomeAssist directory owned by the current user.'
}
if ($PSVersionTable.PSEdition -eq 'Desktop') {
    $item.SetAccessControl($acl)
} else {
    [IO.FileSystemAclExtensions]::SetAccessControl($item, $acl)
}
$stage = Join-Path $folder ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
$source = Join-Path $stage 'workstation.key'
$target = Join-Path $folder 'workstation.key'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    docker compose run --no-deps --rm -T -v "${stage}:/delivery" provision node scripts/provision-client.mts deliver
    if ($LASTEXITCODE -ne 0) { throw 'Workstation delivery failed. Check provisioning and revocation state.' }
    if (Test-Path -LiteralPath $target) {
        if ((Get-Item -LiteralPath $target -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing linked credential.' }
    }
    $fileAcl = New-Object Security.AccessControl.FileSecurity
    $fileAcl.SetAccessRuleProtection($true, $false)
    $fileAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'Allow'))
    $keyItem = Get-Item -LiteralPath $source
    if ($PSVersionTable.PSEdition -eq 'Desktop') {
        $keyItem.SetAccessControl($fileAcl)
    } else {
        [IO.FileSystemAclExtensions]::SetAccessControl($keyItem, $fileAcl)
    }
    Move-Item -LiteralPath $source -Destination $target -Force
    Write-Output 'Workstation credential installed.'
} finally {
    Pop-Location
    if (Test-Path -LiteralPath $source) { Remove-Item -LiteralPath $source -Force }
    [IO.Directory]::Delete($stage)
}
