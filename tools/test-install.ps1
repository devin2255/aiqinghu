# Run only on disposable Windows CI hosts, never against a user's installation.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:BUILD_HOST -ne 'github-hosted') { throw 'CI only' }
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$setup = (Resolve-Path 'dist\Aiqinghu-Setup-x64.exe').Path
$version = (Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version
$work = Join-Path $env:RUNNER_TEMP 'Lake Test 爱情湖'
$target = Join-Path $work 'Custom Folder'
$exe = Join-Path $target 'Aiqinghu.exe'
$reg = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AiqinghuDesktop3D_is1'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
if (Test-Path $reg) { throw 'Unexpected pre-existing installation' }
New-Item -ItemType Directory -Force -Path $work | Out-Null
$env:AIQINGHU_DATA_DIR = Join-Path $work 'profile'
New-Item -ItemType Directory $env:AIQINGHU_DATA_DIR | Out-Null
$marker = Join-Path $env:AIQINGHU_DATA_DIR 'keep.txt'
Set-Content $marker 'saved'
$csc = "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /out:dist\test-music.exe native\MusicMonitor.cs test\MusicMeterTest.cs
if ($LASTEXITCODE -ne 0) { throw 'Music test compilation failed' }
& .\dist\test-music.exe
if ($LASTEXITCODE -ne 0) { throw 'Music checks failed' }
& $csc /nologo /r:System.Net.Http.dll /r:System.Web.Extensions.dll /out:dist\test-update.exe native\ReleaseUpdate.cs test\ReleaseUpdateTest.cs
if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed' }
& .\dist\test-update.exe $setup
if ($LASTEXITCODE -ne 0) { throw 'Update checks failed' }

function Invoke-Setup([string] $File, [string] $Options) {
  $p = Start-Process -FilePath $File -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART $Options" -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "Installer failed with code $($p.ExitCode)" }
}
function Assert-Install([string] $Expected) {
  $entry = Get-ItemProperty $reg
  if ($entry.DisplayVersion -ne $Expected -or !(Test-Path $exe) -or !$entry.UninstallString) {
    throw "Missing uninstall record or program v$Expected"
  }
}

# Seed the previous installer metadata, then upgrade without specifying a path.
$iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
& $iscc /Q /DAppVersion=1.2.0 /Fseed installer\aiqinghu.iss
if ($LASTEXITCODE -ne 0) { throw 'Seed installer compilation failed' }
Invoke-Setup (Resolve-Path 'dist\seed.exe').Path ('/DIR="' + $target + '"')
Assert-Install '1.2.0'
if (!(Test-Path $run)) { New-Item -Path $run | Out-Null }
Set-ItemProperty $run AiqinghuDesktop3D '"C:\Old\Aiqinghu.exe" --aiqinghu-login'
Invoke-Setup $setup ''
Assert-Install $version
if ((Get-ItemProperty $run).AiqinghuDesktop3D -ne ('"' + $exe + '" --aiqinghu-login')) { throw 'Startup path stale' }
if ([Reflection.AssemblyName]::GetAssemblyName($exe).Version.ToString(3) -ne $version) { throw 'App / tray version mismatch' }
Write-Host "Custom path, registry, startup migration and upgrade to $version passed"
$process = Start-Process -FilePath $exe -PassThru
$log = Join-Path $env:AIQINGHU_DATA_DIR 'startup.log'
try {
  $ready = $false
  for ($i = 0; $i -lt 60 -and !$process.HasExited; $i++) {
    Start-Sleep -Seconds 1
    if ((Test-Path $log) -and (Select-String -Path $log -Pattern 'engine:(3d|lite)-ready' -Quiet)) { $ready = $true; break }
  }
  if (Test-Path $log) { Get-Content $log -Encoding UTF8 | Select-Object -Last 15 }
  if (!$ready) { throw 'Installed application did not render' }
} finally {
  if (!$process.HasExited) {
    $null = $process.CloseMainWindow()
    if (!$process.WaitForExit(10000)) { $process.Kill(); throw 'Could not exit cleanly' }
  }
}
Invoke-Setup ((Get-ItemProperty $reg).UninstallString.Trim('"')) ''
if ((Test-Path $reg) -or (Test-Path $exe) -or (Get-ItemProperty $run).AiqinghuDesktop3D) { throw 'Uninstall incomplete' }
if ((Get-Content $marker) -ne 'saved') { throw 'Profile not preserved' }
Write-Host 'Uninstall, Run key cleanup and user profile preservation passed.'
