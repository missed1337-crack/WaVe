$ErrorActionPreference = 'Stop'
$project=Split-Path (Split-Path $PSScriptRoot)
Set-Location -LiteralPath $PSScriptRoot
$line=Get-Content "$project/.env.local" | Where-Object {$_ -match '^VITE_NUVO_SYNC_SERVER='} | Select-Object -First 1
$server=([uri](($line -split '=',2)[1].Trim('"'))).Host
if (!$server) {throw 'No server address in .env.local'}
$host.UI.RawUI.WindowTitle='WaVe - SSH - publish website'
Write-Host "Upload WaVe website to $server" -ForegroundColor Green
Write-Host "Enter your SSH password below, then press Enter. Typing is invisible." -ForegroundColor Yellow
$log="$PSScriptRoot/publish.log"
'Connecting' | Set-Content $log
try {
    & "$PSScriptRoot/pack.ps1"
    $archive=Get-Item -LiteralPath "$(Split-Path $project)/Upload/WaVe-site.tar.gz"
    $sha=[Security.Cryptography.SHA256]::Create()
    $hash=[BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($archive.FullName))).Replace('-','').ToLowerInvariant()
    $sha.Dispose()
    $remote='set -eu; work=$(mktemp -d); trap ''rm -rf -- $work'' EXIT; cd $work; cat > site.tar.gz; echo ''HASH  site.tar.gz'' | sha256sum -c -; tar xzf site.tar.gz; bash install.sh'
    $remote=$remote.Replace('HASH',$hash)
    $proc=New-Object System.Diagnostics.Process
    $proc.StartInfo.FileName=(Get-Command ssh.exe).Source
    $proc.StartInfo.Arguments='-T -o StrictHostKeyChecking=yes -o ConnectTimeout=12 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 root@'+$server+' "'+$remote+'"'
    $proc.StartInfo.UseShellExecute=$false
    $proc.StartInfo.RedirectStandardInput=$true
    $proc.StartInfo.RedirectStandardOutput=$true
    $proc.StartInfo.StandardOutputEncoding=[Text.Encoding]::UTF8
    $file=$archive.OpenRead()
    try {
        $null=$proc.Start()
        $out=$proc.StandardOutput.ReadToEndAsync()
        $file.CopyTo($proc.StandardInput.BaseStream)
        $proc.StandardInput.Close()
        if(!$proc.WaitForExit(900000)){throw 'Upload timeout'}
        $out.Result | Set-Content -Encoding UTF8 $log
        Write-Host $out.Result
        if($proc.ExitCode -ne 0){throw 'Upload failed'}
    } finally {$file.Dispose();$proc.Dispose()}
    $ready="https://$server/"
    if($out.Result -match 'WAVE_ADDRESS (https://\S+)'){$ready=$Matches[1]}
    Write-Host "Ready: $ready" -ForegroundColor Green
    Start-Sleep -Seconds 3
} catch {
    "ERROR: $($_.Exception.Message)" | Add-Content $log
    Write-Host $_.Exception.Message -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}
