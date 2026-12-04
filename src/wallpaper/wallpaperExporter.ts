import type { WallpaperConfig, WallpaperHudStyle } from './types.ts';
import { buildWallpaperUrl } from './wallpaperUrl.ts';
import { buildZipBlob, buildZipBytes } from './zipBuilder.ts';
import type { ZipFileEntry } from './zipBuilder.ts';

export function buildLivelyInfoJson(targetUrl: string): string {
  return JSON.stringify(
    {
      AppVersion: '1.0.0',
      Title: 'Virtual Office AI — Eteng Wowi',
      Thumbnail: '',
      Preview: '',
      Desc: 'Interactive 3D Virtual Office AI Studio (Eteng Wowi & Team) with live Shopee Affiliate workflow, Whiteboard reports, AI Studio, and real-time clock & weather.',
      Author: 'Virtual Office AI Studio',
      License: 'MIT',
      Contact: targetUrl,
      Type: 1,
      FileName: 'index.html',
      Arguments: '',
      IsAbsolutePath: false,
    },
    null,
    2,
  );
}

export function buildLivelyPropertiesJson(config: WallpaperConfig): string {
  const hudItems = ['Clock + Widget', 'Hover Reveal', 'Clean 3D Only', 'Full HUD'];
  const hudIndexMap: Record<WallpaperHudStyle, number> = {
    clock: 0,
    hover: 1,
    clean: 2,
    full: 3,
  };
  const speedItems = ['1x Normal', '2x Cepat', '4x Sangat Cepat'];
  const speedIndex = config.simSpeed === 4 ? 2 : config.simSpeed === 2 ? 1 : 0;
  const bubbleItems = ['Semua Bubble', 'Aktivitas Saja', 'Sembunyikan'];
  const bubbleIndex = config.bubbleMode === 'none' ? 2 : config.bubbleMode === 'activity' ? 1 : 0;
  const moodItems = ['Auto (Ikuti Jam PC)', 'Pagi Hangat', 'Sore Keemasan'];
  const moodIndex =
    config.lightingSync === 'auto' ? 0 : config.manualMood === 'golden' ? 2 : 1;

  return JSON.stringify(
    {
      hudStyle: {
        type: 'dropdown',
        value: hudIndexMap[config.hudStyle] ?? 0,
        text: 'Tampilan HUD Desktop',
        items: hudItems,
      },
      autoOrbit: {
        type: 'checkbox',
        value: config.autoOrbit,
        text: 'Auto-Orbit Kamera 360°',
      },
      autoOrbitSpeed: {
        type: 'slider',
        min: 0.1,
        max: 1.5,
        step: 0.05,
        value: config.autoOrbitSpeed,
        text: 'Kecepatan Orbit Kamera',
      },
      lightingMode: {
        type: 'dropdown',
        value: moodIndex,
        text: 'Pencahayaan Kantor',
        items: moodItems,
      },
      simSpeed: {
        type: 'dropdown',
        value: speedIndex,
        text: 'Kecepatan Simulasi Tim',
        items: speedItems,
      },
      bubbleMode: {
        type: 'dropdown',
        value: bubbleIndex,
        text: 'Bubble Dialog Karyawan',
        items: bubbleItems,
      },
    },
    null,
    2,
  );
}

export function buildWallpaperEngineProjectJson(config: WallpaperConfig): string {
  const hudValMap: Record<WallpaperHudStyle, string> = {
    clock: 'clock',
    hover: 'hover',
    clean: 'clean',
    full: 'full',
  };
  return JSON.stringify(
    {
      title: 'Virtual Office AI — Eteng Wowi',
      description:
        'Live interactive 3D Virtual Office AI Studio with Director Eteng Wowi, Shopee Affiliate Research, Content Studio, Whiteboard Reports, and real weather sync.',
      file: 'index.html',
      type: 'web',
      visibility: 'private',
      general: {
        supportsaudioprocessing: false,
        properties: {
          hudstyle: {
            index: 0,
            order: 100,
            text: 'HUD Mode',
            type: 'combo',
            value: hudValMap[config.hudStyle],
            options: [
              { label: 'Clock + Widget', value: 'clock' },
              { label: 'Hover Reveal', value: 'hover' },
              { label: 'Clean 3D Only', value: 'clean' },
              { label: 'Full Office HUD', value: 'full' },
            ],
          },
          autoorbit: {
            index: 1,
            order: 101,
            text: 'Auto-Orbit 360',
            type: 'bool',
            value: config.autoOrbit,
          },
          lightingsync: {
            index: 2,
            order: 102,
            text: 'Lighting Mood',
            type: 'combo',
            value: config.lightingSync === 'auto' ? 'auto' : config.manualMood,
            options: [
              { label: 'Auto (PC Clock)', value: 'auto' },
              { label: 'Morning', value: 'morning' },
              { label: 'Golden', value: 'golden' },
            ],
          },
          simspeed: {
            index: 3,
            order: 103,
            text: 'Simulation Speed',
            type: 'combo',
            value: String(config.simSpeed),
            options: [
              { label: '1x Normal', value: '1' },
              { label: '2x Fast', value: '2' },
              { label: '4x Turbo', value: '4' },
            ],
          },
          bubblemode: {
            index: 4,
            order: 104,
            text: 'Character Bubbles',
            type: 'combo',
            value: config.bubbleMode,
            options: [
              { label: 'All', value: 'all' },
              { label: 'Activity Only', value: 'activity' },
              { label: 'Hidden', value: 'none' },
            ],
          },
        },
      },
    },
    null,
    2,
  );
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildWallpaperHostHtml(baseUrl: string, config: WallpaperConfig): string {
  const fullUrl = buildWallpaperUrl(baseUrl, config);
  const safeAttrUrl = escapeHtmlAttr(fullUrl);
  const safeJsonUrl = JSON.stringify(fullUrl);

  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Virtual Office AI — Live PC Wallpaper</title>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #ebe4d3;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #3b332b;
      }
      iframe#office-frame {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        border: 0;
        display: block;
      }
      #fallback-bar {
        position: fixed;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        background: #ebe4d3;
        text-align: center;
        padding: 24px;
        z-index: 1;
        transition: opacity 0.35s ease;
      }
      #fallback-bar.hidden {
        opacity: 0;
        pointer-events: none;
      }
      .card {
        max-width: 480px;
        background: #fffcf5;
        border: 1px solid #dfd4c0;
        border-radius: 16px;
        padding: 24px;
        box-shadow: 0 8px 24px rgba(59, 51, 43, 0.08);
      }
      .btn {
        display: inline-block;
        margin-top: 12px;
        padding: 10px 18px;
        border-radius: 10px;
        border: 0;
        background: #5c8d6d;
        color: #fff;
        font-weight: 600;
        font-size: 13px;
        cursor: pointer;
        text-decoration: none;
      }
      .muted {
        font-size: 12px;
        color: #6e6357;
        line-height: 1.5;
      }
    </style>
  </head>
  <body>
    <div id="fallback-bar">
      <div class="card">
        <h2 style="margin: 0 0 8px 0; font-size: 18px;">Virtual Office AI — Eteng Wowi</h2>
        <p class="muted" id="status-text">Memuat kantor 3D interaktif beserta seluruh fitur AI & workflow...</p>
        <a class="btn" href="${safeAttrUrl}" target="_self">Buka Langsung Jika Tidak Memuat</a>
        <p class="muted" style="margin-top: 12px;">
          Jika memakai Lively Wallpaper: klik kanan ikon tray Lively &rarr; Interaction &rarr; Mouse untuk mengklik karakter, papan tulis, dan tombol kontrol kantor langsung di desktop.
        </p>
      </div>
    </div>

    <iframe
      id="office-frame"
      src="${safeAttrUrl}"
      allow="clipboard-read; clipboard-write; geolocation; fullscreen"
      allowfullscreen
      title="Virtual Office AI Live Wallpaper"
    ></iframe>

    <script>
      (function () {
        var TARGET_URL = ${safeJsonUrl};
        var frame = document.getElementById('office-frame');
        var fallback = document.getElementById('fallback-bar');
        var statusText = document.getElementById('status-text');

        frame.addEventListener('load', function () {
          fallback.classList.add('hidden');
        });

        setTimeout(function () {
          if (!fallback.classList.contains('hidden') && statusText) {
            statusText.textContent = 'Pastikan PC terhubung ke internet atau buka langsung URL kantor: ' + TARGET_URL;
          }
        }, 8000);

        function sendProperty(key, value) {
          if (frame && frame.contentWindow) {
            frame.contentWindow.postMessage(
              { type: 'VO_WALLPAPER_PROPERTY', key: key, value: value },
              '*'
            );
          }
        }

        // Lively Wallpaper native bridge
        window.livelyPropertyListener = function (name, val) {
          if (name === 'hudStyle') {
            var map = ['clock', 'hover', 'clean', 'full'];
            sendProperty('hudStyle', map[Number(val)] || 'clock');
          } else if (name === 'autoOrbit') {
            sendProperty('autoOrbit', Boolean(val));
          } else if (name === 'autoOrbitSpeed') {
            sendProperty('autoOrbitSpeed', Number(val) || 0.35);
          } else if (name === 'lightingMode') {
            var moodIdx = Number(val);
            sendProperty('lightingMode', moodIdx === 2 ? 'golden' : moodIdx === 1 ? 'morning' : 'auto');
          } else if (name === 'simSpeed') {
            var sIdx = Number(val);
            sendProperty('simSpeed', sIdx === 2 ? 4 : sIdx === 1 ? 2 : 1);
          } else if (name === 'bubbleMode') {
            var bMap = ['all', 'activity', 'none'];
            sendProperty('bubbleMode', bMap[Number(val)] || 'activity');
          }
        };

        // Steam Wallpaper Engine native bridge
        window.wallpaperPropertyListener = {
          applyUserProperties: function (properties) {
            if (!properties) return;
            if (properties.hudstyle) sendProperty('hudStyle', properties.hudstyle.value);
            if (properties.autoorbit) sendProperty('autoOrbit', Boolean(properties.autoorbit.value));
            if (properties.lightingsync) sendProperty('lightingMode', properties.lightingsync.value);
            if (properties.simspeed) sendProperty('simSpeed', Number(properties.simspeed.value) || 1);
            if (properties.bubblemode) sendProperty('bubbleMode', properties.bubblemode.value);
          }
        };
      })();
    </script>
  </body>
</html>
`;
}

export function buildWindowsAppLauncherBat(baseUrl: string, config: WallpaperConfig): string {
  const fullUrl = buildWallpaperUrl(baseUrl, config);
  return [
    '@echo off',
    'title Virtual Office AI — Eteng Wowi Desktop Mode',
    `set "TARGET_URL=${fullUrl}"`,
    '',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (',
    '  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%TARGET_URL%" --start-maximized',
    '  exit /b',
    ')',
    'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (',
    '  start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%TARGET_URL%" --start-maximized',
    '  exit /b',
    ')',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
    '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="%TARGET_URL%" --start-maximized',
    '  exit /b',
    ')',
    'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (',
    '  start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" --app="%TARGET_URL%" --start-maximized',
    '  exit /b',
    ')',
    'start "" "%TARGET_URL%"',
    '',
  ].join('\r\n');
}

export function buildWallpaperReadmeTxt(baseUrl: string, config: WallpaperConfig): string {
  const fullUrl = buildWallpaperUrl(baseUrl, config);
  return [
    '============================================================',
    'VIRTUAL OFFICE AI (ETENG WOWI) — PANDUAN PASANG WALLPAPER PC',
    '============================================================',
    '',
    'URL Wallpaper Interaktif Anda:',
    fullUrl,
    '',
    'Semua fungsi kantor tetap aktif di desktop:',
    '- Direktur Utama Eteng Wowi & seluruh karyawan 3D berjalan otomatis',
    '- Klik Reception Desk -> New Task (Auto / Manual Shopee Affiliate)',
    '- Klik Whiteboard -> Buka Laporan & Approval',
    '- Klik Karakter / Zona -> Inspeksi & fokus kamera 3D',
    '- Arahkan kursor ke pojok layar / tekan tombol M atau W -> Buka seluruh Studio',
    '  (Product Research, Content Studio, AI Studio, Operations, Management, Organization)',
    '',
    '------------------------------------------------------------',
    'CARA 1 (DIREKOMENDASIKAN — WINDOWS GRATIS): LIVELY WALLPAPER',
    '------------------------------------------------------------',
    '1. Unduh & instal "Lively Wallpaper" (Gratis di Microsoft Store / rocksdanister.com/lively).',
    '2. Buka Lively -> klik tanda "+" (Add Wallpaper).',
    '3. Anda bisa pilih salah satu:',
    '   a) Drag & drop file .zip ini langsung ke jendela Lively Wallpaper, ATAU',
    '   b) Tempel URL di atas ke kolom "Enter URL".',
    '4. Agar klik mouse & keyboard bisa dipakai langsung di desktop:',
    '   Klik kanan ikon Lively di System Tray -> Customize Wallpaper / Interaction ->',
    '   pastikan Web Interaction diatur ke "Mouse" atau "Keyboard + Mouse".',
    '',
    '------------------------------------------------------------',
    'CARA 2: STEAM WALLPAPER ENGINE',
    '------------------------------------------------------------',
    '1. Ekstrak seluruh isi file .zip ini ke satu folder khusus.',
    '2. Buka Wallpaper Engine -> Create Wallpaper / Open Wallpaper ->',
    '   pilih file "index.html" (project.json otomatis terbaca).',
    '3. Atur HUD Mode, Auto-Orbit, Pencahayaan, dan Kecepatan langsung di panel kanan.',
    '',
    '------------------------------------------------------------',
    'CARA 3: WINDOWS APP LAUNCHER (.bat TANPA APLIKASI TAMBAHAN)',
    '------------------------------------------------------------',
    'Jalankan file "VirtualOffice-Desktop-Launcher.bat" untuk membuka kantor',
    'dalam jendela aplikasi bersih tanpa address bar browser (Edge/Chrome App Mode).',
    '',
    '------------------------------------------------------------',
    'CARA 4: MACOS (PLASH — GRATIS DI MAC APP STORE)',
    '------------------------------------------------------------',
    '1. Instal aplikasi gratis "Plash" dari Mac App Store.',
    '2. Klik ikon Plash di menu bar -> Add Website -> tempel URL Wallpaper di atas.',
    '3. Aktifkan "Enable Browsing Mode" saat ingin mengklik karakter atau membuka modal.',
    '',
  ].join('\r\n');
}

export function buildWallpaperPackageEntries(
  baseUrl: string,
  config: WallpaperConfig,
): ZipFileEntry[] {
  const fullUrl = buildWallpaperUrl(baseUrl, config);
  return [
    { name: 'index.html', content: buildWallpaperHostHtml(baseUrl, config) },
    { name: 'LivelyInfo.json', content: buildLivelyInfoJson(fullUrl) },
    { name: 'LivelyProperties.json', content: buildLivelyPropertiesJson(config) },
    { name: 'project.json', content: buildWallpaperEngineProjectJson(config) },
    {
      name: 'VirtualOffice-Desktop-Launcher.bat',
      content: buildWindowsAppLauncherBat(baseUrl, config),
    },
    { name: 'README-PASANG-WALLPAPER.txt', content: buildWallpaperReadmeTxt(baseUrl, config) },
  ];
}

export function createWallpaperPackageBytes(baseUrl: string, config: WallpaperConfig): Uint8Array {
  return buildZipBytes(buildWallpaperPackageEntries(baseUrl, config));
}

export function createWallpaperPackageZip(baseUrl: string, config: WallpaperConfig): Blob {
  return buildZipBlob(buildWallpaperPackageEntries(baseUrl, config));
}
