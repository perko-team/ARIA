# Compiles ARIA.exe (a small launcher) and AriaIsland.exe (the status island) into the repository root with the C# compiler
# that comes with Windows (.NET Framework 4.x). No Visual Studio needed.
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
$csc = Get-ChildItem "$env:WINDIR\Microsoft.NET\Framework64\v4*\csc.exe", "$env:WINDIR\Microsoft.NET\Framework\v4*\csc.exe" -ErrorAction SilentlyContinue |
    Select-Object -Last 1
if (-not $csc) { throw "The .NET Framework 4 C# compiler (csc.exe) was not found." }
$icon = Join-Path $Root "frontend\src-tauri\icons\icon.ico"
$out = Join-Path $Root "ARIA.exe"
& $csc.FullName /nologo /target:winexe /optimize+ "/out:$out" "/win32icon:$icon" `
    /reference:System.Windows.Forms.dll (Join-Path $PSScriptRoot "AriaLauncher.cs")
if ($LASTEXITCODE -ne 0) { throw "Building ARIA.exe failed." }
Write-Host "Built $out"

# ARIA's status island: the pill at the top of the screen (no window, no taskbar button).
$island = Join-Path $Root "AriaIsland.exe"
& $csc.FullName /nologo /target:winexe /optimize+ "/out:$island" "/win32icon:$icon" `
    /reference:System.Windows.Forms.dll /reference:System.Drawing.dll (Join-Path $PSScriptRoot "AriaIsland.cs")
if ($LASTEXITCODE -ne 0) { throw "Building AriaIsland.exe failed." }
Write-Host "Built $island"
