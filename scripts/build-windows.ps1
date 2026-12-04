<#
.SYNOPSIS
    Build Virtual Office AI Windows Installer (NSIS EXE + MSI) and Windows Portable (ZIP).
.DESCRIPTION
    Menyiapkan ikon, frontend statis (dist/), bundle sidecar Express (server.cjs),
    mengunduh runtime portabel node.exe x64 (dengan verifikasi SHA-256), lalu membangun
    paket Tauri 2 Windows Installer dan Windows Portable ZIP tanpa dependensi Node.js di target.
#>

param(
    [string]$NodeVersion = "22.14.0",
    [switch]$SkipNodeDownload,
    [switch]$SkipInstaller,
    [switch]$SkipPortable
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

function Assert-Command {
    param([string]$Name, [string]$Hint)
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Perintah '$Name' tidak ditemukan. $Hint"
    }
}

Write-Host "=== Virtual Office AI — Windows Desktop Builder ===" -ForegroundColor Cyan
Assert-Command "node" "Pasang Node.js v22+ di mesin build."
Assert-Command "npm" "Pasang npm di mesin build."
Assert-Command "cargo" "Pasang Rust toolchain (rustup-init.exe, target x86_64-pc-windows-msvc)."
Assert-Command "rustc" "Pasang Rust compiler via rustup."

$NodeZipUrl = "https://nodejs.org/dist/v$NodeVersion/node-v$NodeVersion-win-x64.zip"
$ShaSumsUrl = "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt"
$TempDir = Join-Path $RepoRoot ".desktop-build-cache"
$RuntimeDir = Join-Path $RepoRoot "src-tauri\resources\runtime"
$BundledNodeExe = Join-Path $RuntimeDir "node.exe"

New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null

if (-not $SkipNodeDownload) {
    if (-not (Test-Path $BundledNodeExe)) {
        $ZipPath = Join-Path $TempDir "node-v$NodeVersion-win-x64.zip"
        $ShaPath = Join-Path $TempDir "SHASUMS256.txt"
        Write-Host "Mengunduh Node.js v$NodeVersion win-x64 portabel..." -ForegroundColor Yellow
        Invoke-WebRequest -Uri $ShaSumsUrl -OutFile $ShaPath
        Invoke-WebRequest -Uri $NodeZipUrl -OutFile $ZipPath

        $ExpectedLine = Get-Content $ShaPath | Where-Object { $_ -match "node-v$NodeVersion-win-x64\.zip$" } | Select-Object -First 1
        if (-not $ExpectedLine) {
            throw "Hash SHA-256 untuk node-v$NodeVersion-win-x64.zip tidak ditemukan di SHASUMS256.txt."
        }
        $ExpectedHash = ($ExpectedLine -split "\s+")[0].Trim().ToUpperInvariant()
        $ActualHash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToUpperInvariant()
        if ($ActualHash -ne $ExpectedHash) {
            Remove-Item -Force $ZipPath
            throw "Verifikasi SHA-256 node-win-x64.zip gagal! Expected=$ExpectedHash Actual=$ActualHash"
        }

        Write-Host "SHA-256 terverifikasi ($ActualHash). Mengekstrak node.exe..." -ForegroundColor Green
        $ExtractDir = Join-Path $TempDir "node-extract"
        if (Test-Path $ExtractDir) { Remove-Item -Recurse -Force $ExtractDir }
        Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force
        Copy-Item -Path (Join-Path $ExtractDir "node-v$NodeVersion-win-x64\node.exe") -Destination $BundledNodeExe -Force
    } else {
        Write-Host "Menggunakan runtime node.exe yang sudah tersedia di $BundledNodeExe" -ForegroundColor Green
    }
}

if (-not (Test-Path $BundledNodeExe)) {
    throw "Bundled node.exe tidak ditemukan di $BundledNodeExe. Jalankan tanpa -SkipNodeDownload atau letakkan node.exe x64 di sana."
}

Write-Host "Menyiapkan ikon, frontend statis (dist/), dan sidecar bundle (server.cjs)..." -ForegroundColor Cyan
npm run desktop:prepare-sidecar

$OutputRoot = Join-Path $RepoRoot "dist-desktop"
New-Item -ItemType Directory -Force -Path $OutputRoot | Out-Null

if (-not $SkipInstaller) {
    Write-Host "Membangun Windows Installer (NSIS Setup EXE & MSI)..." -ForegroundColor Cyan
    npx --yes @tauri-apps/cli@2 build

    $BundleRoot = Join-Path $RepoRoot "src-tauri\target\release\bundle"
    Get-ChildItem -Path (Join-Path $BundleRoot "nsis") -Filter "*.exe" -ErrorAction SilentlyContinue | ForEach-Object {
        Copy-Item $_.FullName -Destination (Join-Path $OutputRoot "VirtualOfficeAI-Setup.exe") -Force
    }
    Get-ChildItem -Path (Join-Path $BundleRoot "msi") -Filter "*.msi" -ErrorAction SilentlyContinue | ForEach-Object {
        Copy-Item $_.FullName -Destination (Join-Path $OutputRoot "VirtualOfficeAI.msi") -Force
    }
}

if (-not $SkipPortable) {
    Write-Host "Membangun VirtualOfficeAI.exe mode Portable..." -ForegroundColor Cyan
    npx --yes @tauri-apps/cli@2 build --config src-tauri/tauri.portable.conf.json -- --features portable

    $BuiltExe = Join-Path $RepoRoot "src-tauri\target\release\VirtualOfficeAI.exe"
    if (-not (Test-Path $BuiltExe)) {
        throw "Binary Portable $BuiltExe tidak ditemukan setelah cargo build."
    }

    $PortableDir = Join-Path $OutputRoot "VirtualOfficeAI-Portable"
    if (Test-Path $PortableDir) { Remove-Item -Recurse -Force $PortableDir }

    New-Item -ItemType Directory -Force -Path $PortableDir | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "resources") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "backend") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "runtime") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "data") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "data\backups") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "logs") | Out-Null

    Copy-Item $BuiltExe -Destination (Join-Path $PortableDir "VirtualOfficeAI.exe") -Force
    Copy-Item (Join-Path $RepoRoot "src-tauri\resources\backend\server.cjs") -Destination (Join-Path $PortableDir "backend\server.cjs") -Force
    Copy-Item $BundledNodeExe -Destination (Join-Path $PortableDir "runtime\node.exe") -Force
    Copy-Item (Join-Path $RepoRoot "src-tauri\icons\icon.ico") -Destination (Join-Path $PortableDir "resources\app.ico") -Force
    Set-Content -Path (Join-Path $PortableDir "portable.flag") -Value "portable=1" -Encoding ASCII

    $PortableEnv = @(
        "# Virtual Office AI Portable - Environment Lokal",
        "# Simpan API Key Gemini Free Tier di file ini (hanya dibaca backend lokal 127.0.0.1).",
        "# Kosongkan untuk berjalan 100% gratis dengan Offline Mock AI.",
        "GEMINI_API_KEY="
    ) -join "`r`n"
    Set-Content -Path (Join-Path $PortableDir "data\.env") -Value $PortableEnv -Encoding UTF8

    $ReadmeContent = @(
        "================================================================",
        "  VIRTUAL OFFICE AI (Eteng Wowi Edition) - WINDOWS PORTABLE",
        "================================================================",
        "",
        "CARA MENJALANKAN:",
        "1. Ekstrak seluruh isi file ZIP ini ke folder yang memiliki akses tulis",
        "   (misalnya D:\Apps\VirtualOfficeAI-Portable atau USB Flash Drive).",
        "2. Jalankan VirtualOfficeAI.exe (tidak perlu instalasi / admin rights).",
        "3. Seluruh data proyek, backup, dan konfigurasi .env disimpan di",
        "   folder 'data\' di dalam direktori portable ini (terisolasi).",
        "",
        "KEBUTUHAN SISTEM:",
        "- Windows 10 (1809+) atau Windows 11 x64.",
        "- Microsoft Edge WebView2 Runtime (sudah terpasang di Windows 11;",
        "  pada Windows 10 lama dapat diunduh resmi dari Microsoft).",
        "- TIDAK perlu memasang Node.js (sudah dibundel di folder runtime\).",
        "",
        "KEBIJAKAN ZERO-COST AI & KEAMANAN:",
        "- Offline Mock AI berjalan penuh secara lokal tanpa kuota/biaya.",
        "- Untuk Gemini Free Tier opsional, isi GEMINI_API_KEY=... di data\.env.",
        "- Jangan masukkan API key ke dalam file backup atau folder umum.",
        "",
        "MIGRASI DATA DARI VERSI WEB:",
        "- Buka aplikasi -> klik tombol Desktop di bilah bawah ->",
        "  tab 'Migrasi & Backup Data' -> pilih file JSON export dari Web.",
        "================================================================"
    ) -join "`r`n"
    Set-Content -Path (Join-Path $PortableDir "README.txt") -Value $ReadmeContent -Encoding UTF8

    $PortableZip = Join-Path $OutputRoot "VirtualOfficeAI-Portable.zip"
    if (Test-Path $PortableZip) { Remove-Item -Force $PortableZip }
    Compress-Archive -Path $PortableDir -DestinationPath $PortableZip -CompressionLevel Optimal
    Write-Host "Portable ZIP dibuat: $PortableZip" -ForegroundColor Green
}

Write-Host "`nSelesai! Output tersedia di: $OutputRoot" -ForegroundColor Green
Get-ChildItem $OutputRoot
