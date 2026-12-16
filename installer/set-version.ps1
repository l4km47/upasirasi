param([Parameter(Mandatory = $true)][string]$Version)

$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Use a version like 3.0.1" }
$root = (Resolve-Path (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..')).Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Set-InFile([string]$rel, [string]$pattern, [string]$replacement) {
    $path = Join-Path $root $rel
    $text = [IO.File]::ReadAllText($path)
    $new = [regex]::Replace($text, $pattern, $replacement)
    if ($new -eq $text -and $text -notmatch [regex]::Escape($Version)) { throw "No version found in $rel" }
    [IO.File]::WriteAllText($path, $new, $utf8)
}

Set-InFile 'version.json' '"version":\s*"[^"]*"' ('"version": "' + $Version + '"')
Set-InFile 'package.json' '(?m)^(\s*"version":\s*)"[^"]*"' ('${1}"' + $Version + '"')
Set-InFile 'manifest.xml' '<Version>[^<]*</Version>' ('<Version>' + $Version + '</Version>')
Set-InFile 'CSXS/manifest.xml' 'ExtensionBundleVersion="[^"]*"' ('ExtensionBundleVersion="' + $Version + '"')
Set-InFile 'CSXS/manifest.xml' '(<Extension Id="[^"]+" Version=)"[^"]*"' ('${1}"' + $Version + '"')
Set-InFile 'index.html' '(id="aboutVersion">Version )[^<]*' ('${1}' + $Version)

& (Join-Path $PSScriptRoot 'check-version.ps1')
