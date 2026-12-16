& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $repo = 'l4km47/upasirasi'
    $api = if ($env:UPASIRASI_API) { $env:UPASIRASI_API } else { 'https://api.github.com' }
    $headers = @{ 'User-Agent' = 'Upasirasi-Installer'; 'Accept' = 'application/vnd.github+json' }

    Write-Host 'Looking for the latest Upasirasi release...'
    try {
        $release = Invoke-RestMethod -Uri "$api/repos/$repo/releases/latest" -Headers $headers -UseBasicParsing
    } catch {
        Write-Host "Could not get the latest release from GitHub. $($_.Exception.Message)" -ForegroundColor Red
        return
    }
    $exe = $release.assets | Where-Object { $_.name -like 'Upasirasi-Setup-*.exe' } | Select-Object -First 1
    if (-not $exe) {
        Write-Host "Release $($release.tag_name) has no Windows installer." -ForegroundColor Red
        return
    }
    $sums = $release.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1

    $dir = Join-Path ([IO.Path]::GetTempPath()) ('upasirasi-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $dir | Out-Null
    try {
        $file = Join-Path $dir $exe.name
        Write-Host "Downloading $($exe.name)..."
        Invoke-WebRequest -Uri $exe.browser_download_url -OutFile $file -Headers $headers -UseBasicParsing

        if ($sums) {
            $sumFile = Join-Path $dir 'SHA256SUMS.txt'
            Invoke-WebRequest -Uri $sums.browser_download_url -OutFile $sumFile -Headers $headers -UseBasicParsing
            $line = Get-Content $sumFile | Where-Object { $_ -match ('\s\*?' + [regex]::Escape($exe.name) + '\s*$') } | Select-Object -First 1
            $expected = if ($line) { ($line -split '\s+')[0].ToLower() } else { '' }
            $actual = (Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
            if ($expected -ne $actual) {
                Write-Host 'The download does not match its checksum. Nothing was installed.' -ForegroundColor Red
                return
            }
            Write-Host 'Checksum OK.'
        }

        Write-Host 'Starting the installer...'
        if ($env:UPASIRASI_SETUP_ARGS) {
            $p = Start-Process -FilePath $file -ArgumentList $env:UPASIRASI_SETUP_ARGS -Wait -PassThru
        } else {
            $p = Start-Process -FilePath $file -Wait -PassThru
        }
        if ($p.ExitCode -ne 0) { Write-Host "The installer exited with code $($p.ExitCode)." -ForegroundColor Red }
    } finally {
        Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue
    }
}
