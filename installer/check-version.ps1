param([string]$Tag = '')

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..')).Path
function Read-Text([string]$rel) { [IO.File]::ReadAllText((Join-Path $root $rel)) }

$csxs = [xml](Read-Text 'CSXS/manifest.xml')
$found = [ordered]@{
    'version.json'                   = (Read-Text 'version.json' | ConvertFrom-Json).version
    'package.json'                   = (Read-Text 'package.json' | ConvertFrom-Json).version
    'manifest.xml'                   = ([xml](Read-Text 'manifest.xml')).BlackmagicDesign.Plugin.Version
    'CSXS/manifest.xml bundle'       = $csxs.ExtensionManifest.ExtensionBundleVersion
    'CSXS/manifest.xml extension'    = $csxs.ExtensionManifest.ExtensionList.Extension.Version
    'index.html'                     = [regex]::Match((Read-Text 'index.html'), 'id="aboutVersion">Version ([^<]*)').Groups[1].Value
}
if ($Tag) { $found['git tag'] = $Tag -replace '^v', '' }

$expected = $found['version.json']
$bad = @($found.GetEnumerator() | Where-Object { $_.Value -ne $expected })
$found.GetEnumerator() | ForEach-Object { '{0,-30} {1}' -f $_.Key, $_.Value }
if ($bad.Count) {
    Write-Host ''
    $files = @($bad | Where-Object { $_.Key -ne 'git tag' })
    if ($files.Count) { Write-Host ('Version mismatch in ' + (($files | ForEach-Object { $_.Key }) -join ', ') + '. Run installer\set-version.ps1 ' + $expected) }
    else { Write-Host ('Tag ' + $Tag + ' does not match version ' + $expected + '. Run installer\set-version.ps1 ' + $found['git tag'] + ', commit, then tag again.') }
    exit 1
}
Write-Host ''
Write-Host "All versions are $expected"
exit 0
