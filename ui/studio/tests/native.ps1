param(
    [ValidateSet("Debug","Release")]$Configuration="Debug",
    [string]$Executable
)
$ErrorActionPreference="Stop"
$build=(Resolve-Path (Join-Path $PSScriptRoot '..\..\..\build')).Path
$dir=New-Item -Type Directory -Path (Join-Path $build ('StudioTest-'+[guid]::NewGuid().ToString('N')))
$env:STUDIO_TEST_DIR=$dir.FullName
$profilePath=Join-Path $dir.FullName 'profile'
$app=$null
try {
    if (!$Executable) {$Executable=Join-Path $build "ui\$Configuration\PatternStudio.exe"}
    $app=Start-Process (Resolve-Path -LiteralPath $Executable).Path -WorkingDirectory $dir.FullName -PassThru -Environment @{
        WEBVIEW2_USER_DATA_FOLDER=$profilePath
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=0 --remote-debugging-address=127.0.0.1'
    }
    $env:STUDIO_TEST_PID=$app.Id
    Push-Location (Join-Path $PSScriptRoot '..')
    try {
        & node --test .\tests\native.js
        if($LASTEXITCODE -ne 0){throw 'Studio bridge test failed.'}
    } finally {Pop-Location}
    $app.Refresh()
    if($app.HasExited){throw "PatternStudio exited with code $($app.ExitCode)"}
} finally {
    if($app -and !$app.HasExited) {
        Stop-Process -Id $app.Id -Force
        $null=$app.WaitForExit(5000)
    }
    $env:STUDIO_TEST_DIR=$env:STUDIO_TEST_PID=$null
    if($dir.Parent.FullName -eq $build -and $dir.Name -match '^StudioTest-[0-9a-f]{32}$') {
        for($i=0;$i -lt 20;$i++) {
            $owners=Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" |
                Where-Object { $_.CommandLine -match [regex]::Escape($profilePath) }
            if(!$owners) {
                Remove-Item -LiteralPath $dir.FullName -Recurse -Force -ErrorAction SilentlyContinue
                if(!(Test-Path -LiteralPath $dir.FullName)){break}
            }
            Start-Sleep -Milliseconds 500
        }
        if(Test-Path -LiteralPath $dir.FullName){throw "Could not clean test data: $($dir.FullName)"}
    }
}
