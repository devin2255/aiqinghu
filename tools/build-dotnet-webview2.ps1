param(
  [string]$PortableName = "爱情湖-便携版.exe"
)
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root "web"
$distDir = Join-Path $root "dist"
$pkgDir = Join-Path $root "native\packages\webview2"
$csPath = Join-Path $root "native\AiqinghuHost.cs"
$deskInputCs = Join-Path $root "desk-input.cs"
$iconPath = Join-Path $root "assets\aiqinghu-icon.ico"

$coreDll = Join-Path $pkgDir "lib\net462\Microsoft.Web.WebView2.Core.dll"
$wfDll = Join-Path $pkgDir "lib\net462\Microsoft.Web.WebView2.WinForms.dll"
$loaderDll = Join-Path $pkgDir "runtimes\win-x64\native\WebView2Loader.dll"

# Restore only the three runtime files used by this host. Pin their hashes
# so a clean checkout and an offline build with a populated cache agree.
$expected = @{
  $coreDll   = "88a3b62f45225a811cdb85df6dfd95c2bff9a0e43e3b04f813b125eaca56cc9f"
  $wfDll     = "29fc954c3fde1749817d158f3dd5ebe9efd3b3ce9708d86092fb1e9f023a1cb0"
  $loaderDll = "462b36fd1be6ca9f7563466a89e57c41ef4a4def3e0a84fa885d203aea4a3aaf"
}
function Test-SdkFile([string]$File) {
  return (Test-Path -LiteralPath $File -PathType Leaf) -and ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -eq $expected[$File])
}
if (@($expected.Keys | Where-Object { -not (Test-SdkFile $_) }).Count -gt 0) {
  $version = "1.0.2903.40"
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile "$tmp/sdk.zip"
    Expand-Archive -LiteralPath "$tmp/sdk.zip" -DestinationPath "$tmp/sdk"
    foreach ($file in $expected.Keys) {
      $source = Join-Path "$tmp/sdk" $file.Substring($pkgDir.Length + 1)
      if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $expected[$file]) {
        throw "SDK checksum mismatch: $file"
      }
      New-Item -ItemType Directory -Path (Split-Path -Parent $file) -Force | Out-Null
      Copy-Item -LiteralPath $source -Destination $file -Force
    }
  } finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force
  }
}

foreach ($req in @($coreDll, $wfDll, $loaderDll, $csPath, $deskInputCs)) {
  if (-not (Test-Path $req)) { throw "缺少构建依赖: $req" }
}

$csc = "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { throw "未找到 64位 .NET Framework 编译器: $csc" }

New-Item -ItemType Directory -Force -Path $distDir | Out-Null
$tmpBuild = Join-Path $distDir ".wv2-build"
if (Test-Path $tmpBuild) { Remove-Item -Recurse -Force $tmpBuild }
New-Item -ItemType Directory -Force -Path $tmpBuild | Out-Null

# 1. Pack web/ + assets/aiqinghu-icon.png into memory-served web.zip (excluding obsolete 2D photo overlays!)
$stageWeb = Join-Path $tmpBuild "web_stage"
New-Item -ItemType Directory -Force -Path $stageWeb | Out-Null
Copy-Item -Recurse -Force (Join-Path $webDir "*") $stageWeb
$stageAssets = Join-Path $stageWeb "assets"
New-Item -ItemType Directory -Force -Path $stageAssets | Out-Null
Copy-Item -Force (Join-Path $root "assets\aiqinghu-icon.png") (Join-Path $stageAssets "aiqinghu-icon.png")

Copy-Item (Join-Path $root "LICENSE") $stageWeb
Copy-Item (Join-Path $pkgDir "LICENSE.txt") (Join-Path $stageWeb "WebView2-LICENSE.txt")
Copy-Item (Join-Path $pkgDir "NOTICE.txt") (Join-Path $stageWeb "WebView2-NOTICE.txt")
Add-Type -AssemblyName System.IO.Compression.FileSystem
$webZip = Join-Path $tmpBuild "web.zip"
[System.IO.Compression.ZipFile]::CreateFromDirectory($stageWeb, $webZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

# 2. Compile standalone 64-bit single-file portable .exe (embeds WebView2 DLLs + Loader + desk-input.cs + web.zip!)
$outPortable = Join-Path $distDir $PortableName
$commonRefs = @(
  "/nologo",
  "/target:winexe",
  "/platform:x64",
  "/optimize+",
  "/utf8output",
  "/codepage:65001",
  "/r:System.dll",
  "/r:System.Core.dll",
  "/r:System.Drawing.dll",
  "/r:System.Windows.Forms.dll",
  "/r:System.IO.Compression.dll",
  "/r:System.IO.Compression.FileSystem.dll",
  "/r:System.Web.Extensions.dll",
  "/r:$coreDll",
  "/r:$wfDll"
)
if (Test-Path $iconPath) { $commonRefs += "/win32icon:$iconPath" }

$portableArgs = $commonRefs + @(
  "/resource:$coreDll,Microsoft.Web.WebView2.Core.dll",
  "/resource:$wfDll,Microsoft.Web.WebView2.WinForms.dll",
  "/resource:$loaderDll,WebView2Loader.dll",
  "/resource:$deskInputCs,desk-input.cs",
  "/resource:$webZip,web.zip",
  "/out:$outPortable",
  $csPath
)

Write-Host "[WebView2] Compiling ultra-light single-file portable 3D exe -> $outPortable ..."
& $csc @portableArgs
if ($LASTEXITCODE -ne 0) { throw "编译便携版失败 (exit=$LASTEXITCODE)" }

# 3. Build Green Folder + Green Zip (direct disk web/ folder for live hot-editing + WebView2Loader.dll)
$greenDir = Join-Path $distDir "爱情湖-绿色版"
$greenZip = Join-Path $distDir "爱情湖-绿色版.zip"
if (Test-Path $greenDir) { Remove-Item -Recurse -Force $greenDir }
if (Test-Path $greenZip) { Remove-Item -Force $greenZip }
New-Item -ItemType Directory -Force -Path $greenDir | Out-Null

$greenExe = Join-Path $greenDir "爱情湖.exe"
$greenArgs = $commonRefs + @(
  "/resource:$coreDll,Microsoft.Web.WebView2.Core.dll",
  "/resource:$wfDll,Microsoft.Web.WebView2.WinForms.dll",
  "/resource:$deskInputCs,desk-input.cs",
  "/out:$greenExe",
  $csPath
)
& $csc @greenArgs
if ($LASTEXITCODE -ne 0) { throw "编译绿色版失败 (exit=$LASTEXITCODE)" }

Copy-Item -Force $loaderDll (Join-Path $greenDir "WebView2Loader.dll")
Copy-Item -Force $deskInputCs (Join-Path $greenDir "desk-input.cs")
Copy-Item -Recurse -Force $stageWeb (Join-Path $greenDir "web")

[System.IO.Compression.ZipFile]::CreateFromDirectory($greenDir, $greenZip, [System.IO.Compression.CompressionLevel]::Optimal, $true)
Remove-Item -Recurse -Force $tmpBuild

# Clean up old 188MB Electron win-unpacked if present so dist/ reflects the pure lightweight .NET+WebView2 deliverables
if (Test-Path (Join-Path $distDir "win-unpacked")) { Remove-Item -Recurse -Force (Join-Path $distDir "win-unpacked") }
if (Test-Path (Join-Path $distDir "builder-debug.yml")) { Remove-Item -Force (Join-Path $distDir "builder-debug.yml") }

$pItem = Get-Item $outPortable
$zItem = Get-Item $greenZip
Write-Host ("SUCCESS Portable: {0} ({1} MB)" -f $pItem.FullName, [Math]::Round($pItem.Length / 1MB, 2))
Write-Host ("SUCCESS GreenZip: {0} ({1} MB)" -f $zItem.FullName, [Math]::Round($zItem.Length / 1MB, 2))
