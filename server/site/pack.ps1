$ErrorActionPreference = 'Stop'
# The site is the player itself: dist-web and the wave-web server, both built beforehand.
$project=Split-Path (Split-Path $PSScriptRoot)
$upload=Join-Path (Split-Path $project) 'Upload'
New-Item -ItemType Directory -Force $upload | Out-Null
$page="$project/dist-web"
$work=Join-Path $PSScriptRoot 'package'
$line=Get-Content "$project/.env.local" | Where-Object {$_ -match '^VITE_NUVO_SYNC_SERVER='} | Select-Object -First 1
$origin=($line -split '=',2)[1].Trim('"').TrimEnd('/')
foreach ($file in 'index.html','worker.html','manifest.webmanifest'){
    if(!(Test-Path -LiteralPath "$page/$file")){throw "The page is not built: $file"}
}
$known=Get-ChildItem -LiteralPath "$page/assets" -Filter *.js | Where-Object {[IO.File]::ReadAllText($_.FullName).Contains($origin)}
if(!$known){throw 'The page was built for another server'}
if(Test-Path -LiteralPath $work){Remove-Item -LiteralPath $work -Recurse -Force}
New-Item -ItemType Directory -Force "$work/web" | Out-Null
Copy-Item -Path "$page/*" -Destination "$work/web" -Recurse
$utf=[Text.UTF8Encoding]::new($false)
[IO.File]::WriteAllText("$work/install.sh",[IO.File]::ReadAllText("$PSScriptRoot/install.sh").Replace("`r",''),$utf)
[IO.File]::WriteAllText("$work/origin.txt","$origin`n",$utf)
$name=''
if(Test-Path -LiteralPath "$PSScriptRoot/domain.txt"){$name=[IO.File]::ReadAllText("$PSScriptRoot/domain.txt").Trim().ToLowerInvariant() -replace '^https?://','' -replace '/.*$',''}
[IO.File]::WriteAllText("$work/domain.txt","$name`n",$utf)
foreach ($arch in 'x86_64','aarch64'){Copy-Item -LiteralPath "$PSScriptRoot/bin/wave-web-$arch" -Destination $work}
tar.exe -czf "$upload/WaVe-site.tar.gz" -C $work install.sh origin.txt domain.txt wave-web-x86_64 wave-web-aarch64 web
if($LASTEXITCODE){throw 'Could not create site archive'}
