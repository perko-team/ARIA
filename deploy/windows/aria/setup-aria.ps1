# ARIA one-time setup for Windows 10/11.
# Run from the repository root:
#   powershell -ExecutionPolicy Bypass -File deploy\windows\aria\setup-aria.ps1
# It installs the Python and web dependencies, builds the ARIA interface,
# builds ARIA.exe in the repository root and puts ARIA on your desktop and in Start.
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $Root

function Need($cmd, $hint) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Host "Missing: $cmd. $hint" -ForegroundColor Yellow
        exit 1
    }
}
Need uv   "Install it: powershell -c `"irm https://astral.sh/uv/install.ps1 | iex`" then open a new PowerShell."
Need npm  "Install Node.js 22+ from https://nodejs.org then open a new PowerShell."

Write-Host "1/4 Python packages (voice, desktop app)..." -ForegroundColor Cyan
uv sync --extra desktop --extra voice --extra ultron-desktop --extra browser

Write-Host "2/4 Building the ARIA interface..." -ForegroundColor Cyan
Push-Location frontend
npm install --engine-strict=false
npx vite build
Pop-Location

Write-Host "3/4 Building ARIA.exe..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "build-aria-exe.ps1")

Write-Host "4/4 Shortcuts..." -ForegroundColor Cyan
$exe = Join-Path $Root "ARIA.exe"
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath("Desktop"), (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"))) {
    $lnk = $shell.CreateShortcut((Join-Path $dir "ARIA.lnk"))
    $lnk.TargetPath = $exe
    $lnk.WorkingDirectory = "$Root"
    $lnk.Description = "ARIA, your personal AI secretary"
    $lnk.Save()
}

$keys = Join-Path $env:USERPROFILE ".openjarvis\cloud-keys.env"
if (-not (Test-Path $keys)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $keys) | Out-Null
    @"
# ARIA keys. Fill in what you have, save, then start ARIA.
NVIDIA_API_KEY=
OPENROUTER_API_KEY=
GMAIL_ADDRESS=
GMAIL_APP_PASSWORD=
"@ | Set-Content -Encoding UTF8 $keys
}
Write-Host ""
Write-Host "Done. Put your keys in $keys, then double-click ARIA on your desktop." -ForegroundColor Green
Write-Host "Tap Right Shift anywhere to talk to ARIA."
