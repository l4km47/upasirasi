$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = (Resolve-Path (Join-Path $here '..')).Path
$dist = Join-Path $src 'dist'
$obj = Join-Path $here 'obj'
$version = (Get-Content (Join-Path $src 'version.json') -Raw | ConvertFrom-Json).version
New-Item -ItemType Directory -Force -Path $dist, $obj | Out-Null

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zipPath = Join-Path $obj 'payload.zip'
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
$stream = [IO.File]::Open($zipPath, [IO.FileMode]::Create)
$zip = New-Object IO.Compression.ZipArchive($stream, [IO.Compression.ZipArchiveMode]::Create)
$bytes = 0
$count = 0
Get-ChildItem -Path $src -Recurse -File -Force | ForEach-Object {
    $rel = $_.FullName.Substring($src.Length + 1).Replace('\', '/')
    if ($rel -eq '.debug' -or $rel -like 'installer/*' -or $rel -like 'dist/*' -or $rel -like 'local-ai/*' -or $rel -like 'docs/*' -or $rel -like '.git/*' -or $rel -like '.git*' -or $rel -like '*.md' -or $rel -eq 'install.ps1' -or $rel -eq 'install.sh') { return }
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    $bytes += $_.Length
    $count++
}
$zip.Dispose()
$stream.Dispose()

$sizeKb = [int][Math]::Ceiling($bytes / 1024)
@"
using System.Reflection;
[assembly: AssemblyTitle("Upasirasi Setup")]
[assembly: AssemblyProduct("Upasirasi")]
[assembly: AssemblyCopyright("Copyright (C) 2026 l4km47. GPL-3.0")]
[assembly: AssemblyDescription("Installs Upasirasi for Premiere Pro and DaVinci Resolve Studio")]
[assembly: AssemblyVersion("$version.0")]
[assembly: AssemblyFileVersion("$version.0")]
[assembly: AssemblyInformationalVersion("$version")]
namespace UpasirasiSetup { static class Info { public const string Version = "$version"; public const int SizeKb = $sizeKb; } }
"@ | Set-Content -Encoding UTF8 -Path (Join-Path $obj 'Version.cs')

$fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
if (-not (Test-Path (Join-Path $fw 'csc.exe'))) { $fw = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319' }
$out = Join-Path (Resolve-Path $dist).Path "Upasirasi-Setup-$version.exe"
& (Join-Path $fw 'csc.exe') /nologo /target:winexe /optimize+ /platform:anycpu "/out:$out" `
    "/win32icon:$here\setup.ico" "/win32manifest:$here\app.manifest" "/resource:$zipPath,payload.zip" `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$fw\System.IO.Compression.dll" "/r:$fw\System.IO.Compression.FileSystem.dll" `
    "$here\Setup.cs" (Join-Path $obj 'Version.cs')
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
Write-Host "Packed $count files ($sizeKb KB) from $src"
Write-Host "Built $out"
