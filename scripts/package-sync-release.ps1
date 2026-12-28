$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot
$root = Split-Path $project
$version = (Get-Content -LiteralPath "$project/package.json" -Raw | ConvertFrom-Json).version
$stage = Join-Path $project "release/server-bundle-$version"
New-Item -ItemType Directory -Force -Path $stage | Out-Null
tar -xzf "$root/Upload/server-base.tar.gz" -C $stage
if ($LASTEXITCODE) { throw 'Server archive extraction failed' }
$dir = Join-Path $stage 'nuvo-sync-ubuntu'
Copy-Item -LiteralPath "$project/server/linux/install.sh","$project/server/linux/publish.sh" -Destination $dir
Set-Content -LiteralPath "$dir/VERSION" -Value $version -Encoding ascii -NoNewline
$lines = foreach ($suffix in 'Android-universal.apk','DotMatrix-Setup.exe') {
    $file = "WaVe-$version-$suffix"
    Copy-Item -LiteralPath "$root/Builds/$file" -Destination $dir
    (Get-FileHash -LiteralPath "$dir/$file").Hash.ToLowerInvariant() + '  ' + $file
}
[IO.File]::WriteAllText("$dir/SHA256SUMS", ($lines -join [char]10) + [char]10)
tar -czf "$root/Upload/WaVe-apps.tar.gz" -C $stage nuvo-sync-ubuntu
if ($LASTEXITCODE) { throw 'Server bundle creation failed' }
