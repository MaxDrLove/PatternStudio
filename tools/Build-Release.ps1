#Requires -Version 7.2
[CmdletBinding()]
param([switch]$Installer)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path $PSScriptRoot -Parent
$msbuild = Join-Path $PSScriptRoot 'MSBuild.ps1'
$project = Join-Path $root 'ui\PatternStudio.vcxproj'
if ($Installer) {
    $compiler = (Get-Command ISCC.exe -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1 -ExpandProperty Source)
    if (-not $compiler) {
        $compiler = @($env:LOCALAPPDATA, ${env:ProgramFiles(x86)}, $env:ProgramFiles) |
            Where-Object { $_ } |
            ForEach-Object {
                if ($_ -eq $env:LOCALAPPDATA) { $_ = Join-Path $_ 'Programs' }
                Join-Path $_ 'Inno Setup 6\ISCC.exe'
            } |
            Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
            Select-Object -First 1
    }
    if (-not $compiler) {
        throw 'Inno Setup 6 is required for -Installer. Install it or add ISCC.exe to PATH.'
    }
}

function Write-ReleaseChecksum([string]$Path) {
    $digest = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
    "$digest  $(Split-Path $Path -Leaf)" | Set-Content -LiteralPath "$Path.sha256" -Encoding ascii
    Write-Host "SHA-256: $digest"
}

$options = @($project, '/p:Configuration=Release', '/p:Platform=x64')
& $msbuild @options /restore /m:3 /v:minimal
if ($LASTEXITCODE) { throw "MSBuild failed ($LASTEXITCODE)." }

$items = & $msbuild @options '-getItem:StudioAsset'
if ($LASTEXITCODE) { throw "MSBuild asset lookup failed ($LASTEXITCODE)." }
$studioAssets = ($items | ConvertFrom-Json).Items.StudioAsset
$build = Join-Path $root 'build\ui\Release'
$exe = Get-Item -LiteralPath (Join-Path $build 'PatternStudio.exe')
$version = [version]$exe.VersionInfo.ProductVersion
if ($version.Build -lt 0 -or $version.Revision -ne 0) {
    throw 'Expected an executable version in major.minor.patch.0 format.'
}
$stem = "PatternStudio-$($version.ToString(3))-windows-x64"

$files = [ordered]@{}
foreach ($name in 'PatternStudio.exe', 'PatternStudio.pri', 'Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.Core.winmd', 'Microsoft.WindowsAppRuntime.Bootstrap.dll') {
    $files.Add($name, (Join-Path $build $name))
}
foreach ($asset in $studioAssets) {
    $path = Join-Path $build $asset.Link
    if ((Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath $asset.FullPath).Hash) {
        throw "Release build asset is stale: $($asset.Link)"
    }
    $files.Add($asset.Link, $path)
}
foreach ($name in 'Getting-Started.txt', 'Release-Notices.txt') {
    $files.Add($name, (Join-Path $PSScriptRoot $name))
}

$out = Join-Path $root 'build\release'
$null = New-Item -ItemType Directory -Force -Path $out
$zip = Join-Path $out "$stem.zip"
$temporary = Join-Path $out ([guid]::NewGuid().ToString('N') + '.tmp')
try {
    $archive = [IO.Compression.ZipFile]::Open($temporary, 'Create')
    try {
        foreach ($file in $files.GetEnumerator()) {
            $entry = "$stem/" + $file.Key.Replace('\', '/')
            $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.Value, $entry, 'Optimal')
        }
    } finally { $archive.Dispose() }
    Move-Item -LiteralPath $temporary -Destination $zip -Force
    Write-Host "Release ZIP: $zip"
    Write-ReleaseChecksum $zip
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}

if ($Installer) {
    $setupName = "$stem-setup"
    $staging = (New-Item -ItemType Directory -Path (Join-Path $out "installer-$([guid]::NewGuid().ToString('N'))")).FullName
    try {
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, $staging)
        $payload = Join-Path $staging $stem
        $recipe = Join-Path $PSScriptRoot 'PatternStudio.iss'
        & $compiler "/DAppVersion=$($version.ToString(3))" "/DPayloadDir=$payload" "/DOutputDir=$staging" "/DOutputName=$setupName" $recipe
        if ($LASTEXITCODE) { throw "Inno Setup failed ($LASTEXITCODE)." }
        $setup = Join-Path $out "$setupName.exe"
        Move-Item -LiteralPath (Join-Path $staging "$setupName.exe") -Destination $setup -Force
        Write-Host "Windows installer: $setup"
        Write-ReleaseChecksum $setup
    } finally {
        Remove-Item -LiteralPath $staging -Recurse -Force
    }
}
