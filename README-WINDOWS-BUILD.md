# Virtual Office AI - Panduan Build & Distribusi Desktop Windows (Tauri 2)

Aplikasi ini mengonversi **Virtual Office AI** (React + Vite + Three.js + Express AI Bridge + Phase 1-3.6 + Simplified Workflow + Report Center + CEO Eteng Wowi) menjadi aplikasi desktop Windows native berbasis **Tauri 2 + WebView2** tanpa Electron dan tanpa mewajibkan pengguna memasang Node.js.

---

## 1. Build Otomatis via GitHub Actions (Disarankan - Tanpa Compile di PC)
1. Buka repository GitHub proyek ini -> tab **Actions**.
2. Pilih workflow **Build Windows Desktop Release** (`.github/workflows/build-windows.yml`).
3. Klik **Run workflow** (atau otomatis berjalan saat push ke branch `main`).
4. Setelah selesai, buka halaman run tersebut dan unduh artifact bernama **`VirtualOfficeAI-Windows-Release`**.
5. Di dalam ZIP artifact tersedia:
   - `VirtualOfficeAI-Setup.exe` (NSIS Windows Installer)
   - `VirtualOfficeAI.msi` (MSI Windows Installer, bila didukung WiX pada runner; status dilaporkan jelas di `BUILD-REPORT.txt`)
   - `VirtualOfficeAI-Portable.zip` (Paket Portable siap ekstrak tanpa instalasi)
   - `VirtualOfficeAI.exe` (Executable utama desktop)
   - `BUILD-REPORT.txt` (Ringkasan hasil build & hash SHA-256)

---

## 2. Build Manual di Mesin Windows (Opsional)
Prasyarat:
- **Windows 10/11 x64**
- **Rust Toolchain** (`rustup` dengan target `x86_64-pc-windows-msvc`) + Microsoft C++ Build Tools
- **Node.js v22+** & `npm` (hanya di mesin build; paket akhir sudah membundel `node.exe`)
- **NSIS** (dan WiX Toolset opsional untuk `.msi`)

Jalankan dari root proyek melalui **PowerShell**:

```powershell
npm ci
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
```

Skrip di atas akan otomatis:
1. Mengunduh runtime portabel `node.exe` x64 (dengan verifikasi hash SHA-256) ke `src-tauri/resources/runtime/node.exe`.
2. Membuat ikon `.png` & `.ico` di `src-tauri/icons/`, membuild frontend statis (`dist/`), dan mempaketkan Express backend ke `src-tauri/resources/backend/server.cjs`.
3. Membangun **Windows Installer**:
   - `dist-desktop/VirtualOfficeAI-Setup.exe` (NSIS Installer: pilihan direktori, shortcut Desktop & Start Menu, pemeriksaan WebView2, uninstaller yang mempertahankan data pengguna kecuali pengguna memilih hapus).
   - `dist-desktop/VirtualOfficeAI.msi` (MSI Installer opsional).
4. Membangun **Windows Portable**:
   - `dist-desktop/VirtualOfficeAI-Portable.zip` berisi folder `VirtualOfficeAI-Portable/` (`VirtualOfficeAI.exe`, `resources/`, `backend/server.cjs`, `runtime/node.exe`, `data/`, `logs/`, `portable.flag`, `README.txt`).

---

## 3. Isolasi Data, Keamanan & AI Zero-Cost
- Tidak ada file `.env` atau `GEMINI_API_KEY` yang dimasukkan ke repository maupun artifact rilis.
- Saat aplikasi dijalankan pertama kali di PC pengguna, aplikasi otomatis membuat file template `.env` lokal:
  - **Installer Mode**: `%LOCALAPPDATA%\VirtualOfficeAI\data\.env`
  - **Portable Mode**: `<FolderPortable>\data\.env`
- Cache WebView2 dan database terisolasi per mode (Portable tidak bercampur dengan versi Installer dan tidak menulis registry Windows).
- Backend Node.js sidecar hanya mengikat loopback `127.0.0.1` dengan token sesi lokal `X-VO-Desktop-Token`.
- **API Key Gemini Free Tier (Opsional)**: Edit file `data\.env` lokal Anda dan isi `GEMINI_API_KEY=...`. Jika dikosongkan, sistem berjalan penuh secara gratis dengan **Offline Mock AI**.

---

## 4. Migrasi Data dari Versi Web
1. Pada aplikasi Web, buka tombol **Desktop** -> tab **Migrasi & Backup Data** -> klik **Export Backup JSON**.
2. Buka **Virtual Office AI Desktop**, masuk ke menu **Desktop** -> **Migrasi & Backup Data** -> **Pilih File Backup JSON**.
3. Sistem memverifikasi checksum & menampilkan ringkasan (`Eteng Wowi`, jumlah karyawan, proyek, konten, laporan) sebelum menulis ulang data dan membuat backup pengaman otomatis untuk **Rollback** bila diperlukan.
