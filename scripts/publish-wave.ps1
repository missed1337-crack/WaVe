param([switch]$PrepareOnly)
$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot
$root = Split-Path $project
Set-Location -LiteralPath $root
$version = (Get-Content "$project/package.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$line = Get-Content "$project/.env.local" | Where-Object { $_ -match '^VITE_NUVO_SYNC_SERVER=' } | Select-Object -First 1
$url = [uri](($line -split '=',2)[1].Trim().Trim('"').Trim("'"))
if ($url.Scheme -ne 'https' -or !$url.Host) { throw 'Missing HTTPS server address' }
$base = $url.GetLeftPart([UriPartial]::Authority) + '/releases'
$files = foreach ($suffix in 'Android-universal.apk','DotMatrix-Setup.exe') {
    Get-Item -LiteralPath "$root/Builds/WaVe-$version-$suffix"
}
Write-Host "[1/4] Preparing WaVe $version (Windows + Android)"
& "$project/scripts/package-sync-release.ps1"
$bundle = Get-Item -LiteralPath "$root/Upload/WaVe-apps.tar.gz"
$sha = (Get-FileHash -LiteralPath $bundle.FullName).Hash.ToLowerInvariant()
$script = @'
set -eu
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
cat > release.tar.gz
echo '[3/4] Checking upload and installing files'
echo 'HASH  release.tar.gz' | sha256sum -c -
tar xzf release.tar.gz
bash nuvo-sync-ubuntu/publish.sh
'@
$encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($script.Replace('HASH',$sha).Replace("`r",'')))
if ($PrepareOnly) { Write-Host "Prepared $($bundle.Length) bytes"; return }
Write-Host "[2/4] Upload to $($url.Host). Enter SSH password if prompted."
$ssh = New-Object System.Diagnostics.Process
$ssh.StartInfo.FileName = (Get-Command ssh.exe).Source
$ssh.StartInfo.UseShellExecute = $false
$ssh.StartInfo.RedirectStandardInput = $true
# Pass the script separately from stdin so the archive remains binary.
$ssh.StartInfo.Arguments = '-T -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 root@' + $url.Host + ' "bash -c \"$(echo ' + $encoded + ' | base64 -d)\""'
$inputFile = $bundle.OpenRead()
$started = $false
try {
    $started = $ssh.Start()
    $stream = $ssh.StandardInput.BaseStream
    $buf = New-Object byte[] 262144
    $last = -1
    while (($num = $inputFile.Read($buf,0,$buf.Length)) -gt 0) {
        if (!$stream.WriteAsync($buf,0,$num).Wait(120000)) { throw 'No upload progress for two minutes' }
        $percent = [math]::Floor(100*$inputFile.Position/$inputFile.Length)
        if ($percent -ne $last) {
            Write-Progress -Activity 'Sending WaVe' -Status "$percent%" -PercentComplete $percent
            $last = $percent
        }
    }
    $stream.Close()
    Write-Progress -Activity 'Sending WaVe' -Completed
    if (!$ssh.WaitForExit(120000)) { throw 'Server did not confirm installation in two minutes' }
    if ($ssh.ExitCode -ne 0) { throw "SSH failed with code $($ssh.ExitCode)" }
} finally {
    $inputFile.Dispose()
    if ($started -and !$ssh.HasExited) { $ssh.Kill() }
    $ssh.Dispose()
}
Write-Host '[4/4] Checking public version and both file sizes'
$live = Invoke-RestMethod "$base/latest.json?v=$version" -TimeoutSec 20
if ($live.version -ne $version) { throw "Server reports $($live.version), expected $version" }
foreach ($file in $files) {
    $response = Invoke-WebRequest "$base/$($file.Name)" -Method Head -UseBasicParsing -TimeoutSec 20
    if ([long]$response.Headers['Content-Length'] -ne $file.Length) { throw "Wrong size for $($file.Name)" }
}
Write-Host "Published WaVe $version"
