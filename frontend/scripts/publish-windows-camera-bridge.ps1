param([string]$Source)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$sdkRevision = '41d8fbae3917f487df5d1a5e7a75ea7ca06045ea'
if (!$Source) {
    $Source = Join-Path $root '.build/FC.SDK'
    if (!(Test-Path (Join-Path $Source 'src/FC.SDK/FC.SDK.csproj'))) {
        New-Item -Force -ItemType Directory -Path (Split-Path $Source -Parent) | Out-Null
        git -c filter.lfs.process= -c filter.lfs.smudge= -c filter.lfs.required=false clone --branch v4.0 --depth 1 https://github.com/SharpAstro/FC.SDK.git $Source
        if ($LASTEXITCODE -ne 0) { throw 'Gagal mengambil source FC.SDK v4.0' }
    }
}
$Source = (Resolve-Path $Source).Path
$revision = git -C $Source rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $revision -ne $sdkRevision) { throw 'Source FC.SDK harus cocok dengan revisi v4.0 yang dipakai CI' }

$output = $env:EVENT_BOOTH_FCSDK_PUBLISH_DIR
if (!$output) { $output = Join-Path $root '.build/event-booth-fcsdk' }
if (!$env:NUGET_PACKAGES) { $env:NUGET_PACKAGES = Join-Path $root '.build/fcsdk-packages' }
$project = Join-Path $root 'backend/camera/native/fcsdk/EventBooth.FcBridge.csproj'
dotnet publish $project -c Release -r win-x64 --self-contained true "-p:FcSdkSource=$Source" -o $output
if ($LASTEXITCODE -ne 0) { throw 'Gagal membangun bridge FC.SDK Windows x64' }

Get-ChildItem $output -Filter '*.pdb' | Remove-Item
$licenses = New-Item -Force -ItemType Directory -Path (Join-Path $output 'licenses')
Copy-Item (Join-Path $Source 'src/FC.SDK/license.txt') (Join-Path $licenses 'FC.SDK-MIT.txt')
$runtime = Get-ChildItem (Join-Path $env:NUGET_PACKAGES 'microsoft.netcore.app.runtime.win-x64') -Directory |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
Copy-Item (Join-Path $runtime.FullName 'LICENSE.TXT') (Join-Path $licenses 'dotnet-LICENSE.txt')
Copy-Item (Join-Path $runtime.FullName 'THIRD-PARTY-NOTICES.TXT') (Join-Path $licenses 'dotnet-NOTICES.txt')
Copy-Item (Join-Path $env:NUGET_PACKAGES 'libusbdotnet/2.2.75/Readme.md') (Join-Path $licenses 'LibUsbDotNet-README.md')
