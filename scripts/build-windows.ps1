<#
.SYNOPSIS
    Build Virtual Office AI Windows Installer (NSIS EXE, optional MSI) and Windows Portable ZIP.
.DESCRIPTION
    Menyiapkan ikon, frontend statis (dist/), bundle sidecar Express (server.cjs),
    mengunduh runtime portabel node.exe x64 (dengan verifikasi SHA-256), lalu membangun
    paket Tauri 2 Windows Installer dan Windows Portable ZIP tanpa dependensi Node.js di target.
#>

param(
    [string]$NodeVersion = "22.14.0",
    [switch]$SkipNodeDownload,
    [switch]$SkipInstaller,
    [switch]$SkipPortable,
    [switch]$FailOnMsiError
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

function Assert-Command {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Hint
    )
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Perintah '$Name' tidak ditemukan. $Hint"
    }
}

function Invoke-ExternalCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [Parameter(Mandatory = $false)][string[]]$Arguments = @(),
        [Parameter(Mandatory = $true)][string]$FailureLabel
    )
    Write-Host (">> " + $Executable + " " + ($Arguments -join " ")) -ForegroundColor DarkGray
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$FailureLabel gagal dengan exit code $LASTEXITCODE."
    }
}

Write-Host "=== Virtual Office AI - Windows Desktop Builder ===" -ForegroundColor Cyan
Assert-Command -Name "node" -Hint "Pasang Node.js v22+ di mesin build."
Assert-Command -Name "npm" -Hint "Pasang npm di mesin build."
Assert-Command -Name "cargo" -Hint "Pasang Rust toolchain (rustup-init.exe, target x86_64-pc-windows-msvc)."
Assert-Command -Name "rustc" -Hint "Pasang Rust compiler via rustup."

$NpmCmd = (Get-Command "npm" -ErrorAction Stop).Source
$LocalTauriCmd = Join-Path $RepoRoot "node_modules\.bin\tauri.cmd"

function Invoke-TauriCli {
    param(
        [Parameter(Mandatory = $true)][string[]]$TauriArgs,
        [Parameter(Mandatory = $true)][string]$FailureLabel
    )
    if (Test-Path $LocalTauriCmd) {
        Invoke-ExternalCommand -Executable $LocalTauriCmd -Arguments $TauriArgs -FailureLabel $FailureLabel
    } else {
        $execArgs = @("exec", "--yes", "--", "tauri") + $TauriArgs
        Invoke-ExternalCommand -Executable $NpmCmd -Arguments $execArgs -FailureLabel $FailureLabel
    }
}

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
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $ShaSumsUrl -OutFile $ShaPath -UseBasicParsing
        Invoke-WebRequest -Uri $NodeZipUrl -OutFile $ZipPath -UseBasicParsing

        $ExpectedLine = Get-Content -Path $ShaPath | Where-Object { $_ -match "node-v$NodeVersion-win-x64\.zip$" } | Select-Object -First 1
        if (-not $ExpectedLine) {
            throw "Hash SHA-256 untuk node-v$NodeVersion-win-x64.zip tidak ditemukan di SHASUMS256.txt."
        }
        $ExpectedHash = ($ExpectedLine -split "\s+")[0].Trim().ToUpperInvariant()
        $ActualHash = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToUpperInvariant()
        if ($ActualHash -ne $ExpectedHash) {
            Remove-Item -Force -Path $ZipPath -ErrorAction SilentlyContinue
            throw "Verifikasi SHA-256 node-win-x64.zip gagal! Expected=$ExpectedHash Actual=$ActualHash"
        }

        Write-Host "SHA-256 terverifikasi ($ActualHash). Mengekstrak node.exe..." -ForegroundColor Green
        $ExtractDir = Join-Path $TempDir "node-extract"
        if (Test-Path $ExtractDir) {
            Remove-Item -Recurse -Force -Path $ExtractDir
        }
        Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force
        $ExtractedNode = Join-Path $ExtractDir "node-v$NodeVersion-win-x64\node.exe"
        if (-not (Test-Path $ExtractedNode)) {
            throw "node.exe tidak ditemukan setelah ekstraksi di $ExtractedNode"
        }
        Copy-Item -Path $ExtractedNode -Destination $BundledNodeExe -Force
    } else {
        Write-Host "Menggunakan runtime node.exe yang sudah tersedia di $BundledNodeExe" -ForegroundColor Green
    }
}

if (-not (Test-Path $BundledNodeExe)) {
    throw "Bundled node.exe tidak ditemukan di $BundledNodeExe. Jalankan tanpa -SkipNodeDownload atau letakkan node.exe x64 di sana."
}

Write-Host "Menyiapkan ikon, frontend statis (dist/), dan sidecar bundle (server.cjs)..." -ForegroundColor Cyan
Invoke-ExternalCommand -Executable $NpmCmd -Arguments @("run", "desktop:prepare-sidecar") -FailureLabel "Persiapan sidecar desktop"

$OutputRoot = Join-Path $RepoRoot "dist-desktop"
if (Test-Path $OutputRoot) {
    Remove-Item -Recurse -Force -Path $OutputRoot
}
New-Item -ItemType Directory -Force -Path $OutputRoot | Out-Null

$NsisStatus = "SKIPPED"
$MsiStatus = "SKIPPED"
$PortableStatus = "SKIPPED"
$MainExeStatus = "SKIPPED"

if (-not $SkipInstaller) {
    Write-Host "Membangun Windows Installer (NSIS Setup EXE)..." -ForegroundColor Cyan
    Invoke-TauriCli -TauriArgs @("build", "--ci", "--bundles", "nsis") -FailureLabel "Build Tauri NSIS Setup EXE"

    $BundleRoot = Join-Path $RepoRoot "src-tauri\target\release\bundle"
    $NsisFile = Get-ChildItem -Path (Join-Path $BundleRoot "nsis") -Filter "*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $NsisFile) {
        throw "File installer NSIS (.exe) tidak ditemukan di $BundleRoot\nsis"
    }
    $TargetSetupExe = Join-Path $OutputRoot "VirtualOfficeAI-Setup.exe"
    Copy-Item -Path $NsisFile.FullName -Destination $TargetSetupExe -Force
    $NsisStatus = "SUCCESS ($($NsisFile.Name) -> VirtualOfficeAI-Setup.exe)"

    $ReleaseMainExe = Join-Path $RepoRoot "src-tauri\target\release\VirtualOfficeAI.exe"
    if (Test-Path $ReleaseMainExe) {
        Copy-Item -Path $ReleaseMainExe -Destination (Join-Path $OutputRoot "VirtualOfficeAI.exe") -Force
        $MainExeStatus = "SUCCESS (VirtualOfficeAI.exe)"
    }

    Write-Host "Mencoba membangun paket opsional Windows Installer (MSI)..." -ForegroundColor Cyan
    $MsiErrorDetail = ""
    try {
        Invoke-TauriCli -TauriArgs @("build", "--ci", "--bundles", "msi") -FailureLabel "Build Tauri MSI"
        $MsiFile = Get-ChildItem -Path (Join-Path $BundleRoot "msi") -Filter "*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($MsiFile) {
            Copy-Item -Path $MsiFile.FullName -Destination (Join-Path $OutputRoot "VirtualOfficeAI.msi") -Force
            $MsiStatus = "SUCCESS ($($MsiFile.Name) -> VirtualOfficeAI.msi)"
            Write-Host "MSI installer berhasil dibuat: VirtualOfficeAI.msi" -ForegroundColor Green
        } else {
            $MsiErrorDetail = "Perintah selesai tetapi file .msi tidak ditemukan di $BundleRoot\msi."
            $MsiStatus = "FAILED ($MsiErrorDetail)"
            Write-Warning "OPTIONAL MSI FAILED: $MsiErrorDetail"
            if ($FailOnMsiError) {
                throw $MsiErrorDetail
            }
        }
    } catch {
        $MsiErrorDetail = $_.Exception.Message
        $MsiStatus = "FAILED ($MsiErrorDetail)"
        Write-Warning "OPTIONAL MSI FAILED: $MsiErrorDetail"
        if ($FailOnMsiError) {
            throw
        }
    }
}

if (-not $SkipPortable) {
    Write-Host "Membangun VirtualOfficeAI.exe mode Portable..." -ForegroundColor Cyan
    Invoke-TauriCli -TauriArgs @("build", "--ci", "--no-bundle", "--config", "src-tauri/tauri.portable.conf.json", "--features", "portable") -FailureLabel "Build Tauri Portable EXE"

    $BuiltPortableExe = Join-Path $RepoRoot "src-tauri\target\release\VirtualOfficeAI.exe"
    if (-not (Test-Path $BuiltPortableExe)) {
        throw "Binary Portable $BuiltPortableExe tidak ditemukan setelah cargo build."
    }

    $MainExeOut = Join-Path $OutputRoot "VirtualOfficeAI.exe"
    if (-not (Test-Path $MainExeOut)) {
        Copy-Item -Path $BuiltPortableExe -Destination $MainExeOut -Force
        $MainExeStatus = "SUCCESS (VirtualOfficeAI.exe dari build portable)"
    }

    $PortableDir = Join-Path $TempDir "VirtualOfficeAI-Portable"
    if (Test-Path $PortableDir) {
        Remove-Item -Recurse -Force -Path $PortableDir
    }

    New-Item -ItemType Directory -Force -Path $PortableDir | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "resources") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "backend") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "runtime") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "data") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "data\backups") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $PortableDir "logs") | Out-Null

    $SidecarCjs = Join-Path $RepoRoot "src-tauri\resources\backend\server.cjs"
    $AppIconIco = Join-Path $RepoRoot "src-tauri\icons\icon.ico"
    if (-not (Test-Path $SidecarCjs)) {
        throw "Sidecar backend server.cjs tidak ditemukan di $SidecarCjs"
    }
    if (-not (Test-Path $AppIconIco)) {
        throw "Ikon aplikasi icon.ico tidak ditemukan di $AppIconIco"
    }

    Copy-Item -Path $BuiltPortableExe -Destination (Join-Path $PortableDir "VirtualOfficeAI.exe") -Force
    Copy-Item -Path $SidecarCjs -Destination (Join-Path $PortableDir "backend\server.cjs") -Force
    Copy-Item -Path $BundledNodeExe -Destination (Join-Path $PortableDir "runtime\node.exe") -Force
    Copy-Item -Path $AppIconIco -Destination (Join-Path $PortableDir "resources\app.ico") -Force
    Set-Content -Path (Join-Path $PortableDir "portable.flag") -Value "portable=1" -Encoding Ascii

    $PortableEnvTemplate = @(
        "# Virtual Office AI Portable - Template Environment Lokal",
        "# Saat aplikasi dijalankan pertama kali, data\.env dibuat otomatis secara lokal.",
        "# Untuk Gemini Free Tier opsional, isi GEMINI_API_KEY=... di data\.env (hanya dibaca backend 127.0.0.1).",
        "# Kosongkan untuk berjalan 100% gratis dengan Offline Mock AI.",
        "GEMINI_API_KEY="
    ) -join "`r`n"
    Set-Content -Path (Join-Path $PortableDir "data\.env.example") -Value $PortableEnvTemplate -Encoding UTF8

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
        "- Saat dijalankan pertama kali, aplikasi otomatis membuat data\.env lokal.",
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
    if (Test-Path $PortableZip) {
        Remove-Item -Force -Path $PortableZip
    }
    Compress-Archive -Path $PortableDir -DestinationPath $PortableZip -CompressionLevel Optimal
    $PortableStatus = "SUCCESS (VirtualOfficeAI-Portable.zip)"
    Write-Host "Portable ZIP dibuat: $PortableZip" -ForegroundColor Green
}

# Security check: ensure zero .env files exist inside dist-desktop output
$LeakedEnvFiles = Get-ChildItem -Path $OutputRoot -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -like ".env*" -and $_.Name -ne ".env.example" }
if ($LeakedEnvFiles) {
    throw "PELANGGARAN KEAMANAN: File .env terdeteksi di folder artifact dist-desktop!"
}

$ReportLines = @(
    "Virtual Office AI - Windows Release Build Report",
    "GeneratedAtUTC: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))",
    "NodeRuntimeBundled: v$NodeVersion (win-x64, SHA-256 verified)",
    "NSIS Installer: $NsisStatus",
    "MSI Installer (Optional): $MsiStatus",
    "Portable ZIP: $PortableStatus",
    "Main Executable: $MainExeStatus",
    "",
    "Artifacts in dist-desktop:"
)
$ReportItems = Get-ChildItem -Path $OutputRoot -File | Sort-Object Name | ForEach-Object {
    $hash = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash
    $sizeMb = [Math]::Round($_.Length / 1MB, 2)
    " - $($_.Name) | ${sizeMb} MB ($($_.Length) bytes) | SHA256=$hash"
}
$ReportPath = Join-Path $OutputRoot "BUILD-REPORT.txt"
Set-Content -Path $ReportPath -Value ($ReportLines + $ReportItems) -Encoding UTF8

Write-Host "`n=== Ringkasan Output Build ===" -ForegroundColor Green
Get-Content -Path $ReportPath
