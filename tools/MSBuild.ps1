$ErrorActionPreference = 'Stop'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (!(Test-Path -LiteralPath $vswhere)) { throw 'Visual Studio Installer not found.' }
$find = @('-latest', '-products', '*', '-version', '[18.0,19.0)', '-requires',
    'Microsoft.Component.MSBuild', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
    '-find', 'MSBuild\Current\Bin\MSBuild.exe')
$msbuild = & $vswhere @find
if (!$LASTEXITCODE -and !$msbuild) { $msbuild = & $vswhere @find -prerelease }
if ($LASTEXITCODE -or !$msbuild) { throw 'Install Visual Studio 2026 with MSBuild and the x64 C++ tools.' }
& $msbuild @args
exit $LASTEXITCODE
