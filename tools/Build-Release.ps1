#Requires -Version 7.2
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path $PSScriptRoot -Parent
$msbuild = Join-Path $PSScriptRoot 'MSBuild.ps1'
$project = Join-Path $root 'ui\PatternStudio.vcxproj'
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
    $digest = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    "$digest  $stem.zip" | Set-Content -LiteralPath "$zip.sha256" -Encoding ascii
    Write-Host "Release ZIP: $zip"
    Write-Host "SHA-256: $digest"
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}
