# Virtual Office AI — Panduan Build & Distribusi Desktop Windows (Tauri 2)

Aplikasi ini mengonversi **Virtual Office AI** (React + Vite + Three.js + Express AI Bridge + Phase 1–3.6 + Simplified Workflow) menjadi aplikasi desktop Windows native berbasis **Tauri 2 + WebView2** tanpa Electron dan tanpa mewajibkan pengguna memasang Node.js.

## 1. Prasyarat Build di Mesin Windows
- **Windows 10/11 x64**
- **Rust Toolchain** (`rustup` dengan target `x86_64-pc-windows-msvc`) + Microsoft C++ Build Tools
- **Node.js v22+** & `npm` (hanya di mesin build; paket akhir sudah membundel `node.exe`)
- **WiX Toolset** (opsional, otomatis diunduh oleh Tauri CLI bila membangun `.msi`)
- **NSIS** (otomatis diunduh oleh Tauri CLI bila membangun `.exe` installer)

## 2. Langkah Build Otomatis (Installer + Portable)
Jalankan dari root proyek melalui **PowerShell**:

```powershell
npm install
powershell -ExecutionPolicy Bypass -File scripts/build-windows.ps1
```

Skrip di atas akan otomatis:
1. Mengunduh runtime portabel `node.exe` x64 (dengan verifikasi hash SHA-256) ke `src-tauri/resources/runtime/node.exe`.
2. Membuat ikon `.png` & `.ico` di `src-tauri/icons/`, membuild frontend statis (`dist/`), dan mempaketkan Express backend ke `src-tauri/resources/backend/server.cjs`.
3. Membangun **Windows Installer**:
   - `dist-desktop/VirtualOfficeAI-Setup.exe` (NSIS Installer: pilihan direktori, shortcut Desktop & Start Menu, pemeriksaan WebView2, uninstaller yang mempertahankan data pengguna kecuali pengguna memilih hapus).
   - `dist-desktop/VirtualOfficeAI.msi` (MSI Installer).
4. Membangun **Windows Portable**:
   - `dist-desktop/VirtualOfficeAI-Portable.zip` berisi folder `VirtualOfficeAI-Portable/` (`VirtualOfficeAI.exe`, `resources/`, `backend/server.cjs`, `runtime/node.exe`, `data/`, `logs/`, `portable.flag`, `README.txt`).

## 3. Isolasi Data & Konfigurasi AI Zero-Cost
- **Installer Mode**: Data & `.env` tersimpan di `%LOCALAPPDATA%\VirtualOfficeAI\data\`.
- **Portable Mode**: Data, cache WebView2, backup, dan `.env` tersimpan terisolasi di `<FolderPortable>\data\` dan tidak menulis registry Windows maupun bercampur dengan versi Installer.
- **API Key Gemini Free Tier (Opsional)**: Edit file `data\.env` dan isi `GEMINI_API_KEY=...`. Jika dikosongkan, sistem berjalan dengan **Offline Mock AI** secara gratis.

## 4. Migrasi Data dari Versi Web
1. Pada aplikasi Web lama, buka tombol **Desktop** -> tab **Migrasi & Backup Data** -> klik **Export Backup JSON**.
2. Buka **Virtual Office AI Desktop**, masuk ke menu **Desktop** -> **Migrasi & Backup Data** -> **Pilih File Backup JSON**.
3. Sistem memverifikasi checksum & menampilkan ringkasan (`Eteng Wowi`, jumlah karyawan, proyek, konten, laporan) sebelum menulis ulang data dan membuat backup pengaman otomatis untuk **Rollback** bila diperlukan.
