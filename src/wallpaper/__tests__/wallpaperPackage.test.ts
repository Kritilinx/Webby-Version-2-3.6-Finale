import assert from 'node:assert/strict';
import http from 'node:http';
import { createAiBridgeApp } from '../../../server.ts';
import {
  DEFAULT_WALLPAPER_CONFIG,
  resolveAutoLightingMood,
  SHARED_APP_WALLPAPER_URL,
  WallpaperConfig,
} from '../types';
import { buildWallpaperUrl, parseWallpaperConfigFromSearch } from '../wallpaperUrl';
import { buildZipBytes, crc32 } from '../zipBuilder';
import {
  buildLivelyInfoJson,
  buildLivelyPropertiesJson,
  buildWallpaperEngineProjectJson,
  buildWallpaperPackageEntries,
  buildWindowsAppLauncherBat,
  createWallpaperPackageBytes,
} from '../wallpaperExporter';

// 1. URL query parsing & serialization
const customConfig: WallpaperConfig = {
  enabled: true,
  hudStyle: 'clean',
  autoOrbit: true,
  autoOrbitSpeed: 0.45,
  lightingSync: 'manual',
  manualMood: 'golden',
  simSpeed: 2,
  bubbleMode: 'none',
};

const builtUrl = buildWallpaperUrl(SHARED_APP_WALLPAPER_URL, customConfig);
const parsedUrl = new URL(builtUrl);
assert.equal(parsedUrl.searchParams.get('wallpaper'), '1');
assert.equal(parsedUrl.searchParams.get('hud'), 'clean');
assert.equal(parsedUrl.searchParams.get('orbit'), '1');
assert.equal(parsedUrl.searchParams.get('mood'), 'golden');
assert.equal(parsedUrl.searchParams.get('speed'), '2');
assert.equal(parsedUrl.searchParams.get('bubbles'), 'none');

const parsedBack = parseWallpaperConfigFromSearch(parsedUrl.search, DEFAULT_WALLPAPER_CONFIG);
assert.equal(parsedBack.hasUrlOverrides, true);
assert.deepEqual(parsedBack.config, customConfig);

// Auto lighting sync based on hour
assert.equal(resolveAutoLightingMood(new Date(2026, 5, 1, 9, 0)), 'morning');
assert.equal(resolveAutoLightingMood(new Date(2026, 5, 1, 19, 30)), 'golden');
assert.equal(resolveAutoLightingMood(new Date(2026, 5, 1, 2, 15)), 'golden');

// 2. Pure ZIP builder binary validation
const zipBytes = createWallpaperPackageBytes(SHARED_APP_WALLPAPER_URL, customConfig);
const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

// Local file header signature at byte 0
assert.equal(view.getUint32(0, true), 0x04034b50, 'First local file header signature must be PK\\x03\\x04');

// End of central directory at tail (22 bytes, no comment)
const eocdOffset = zipBytes.length - 22;
assert.equal(view.getUint32(eocdOffset, true), 0x06054b50, 'EOCD signature must be PK\\x05\\x06');

const expectedEntries = buildWallpaperPackageEntries(SHARED_APP_WALLPAPER_URL, customConfig);
assert.equal(view.getUint16(eocdOffset + 8, true), expectedEntries.length);
assert.equal(view.getUint16(eocdOffset + 10, true), expectedEntries.length);

// Walk local file headers and verify CRC32 + payload bytes
const decoder = new TextDecoder();
let cursor = 0;
const recoveredNames: string[] = [];
for (let i = 0; i < expectedEntries.length; i++) {
  assert.equal(view.getUint32(cursor, true), 0x04034b50);
  const crcStored = view.getUint32(cursor + 14, true);
  const sizeStored = view.getUint32(cursor + 18, true);
  const nameLen = view.getUint16(cursor + 26, true);
  const extraLen = view.getUint16(cursor + 28, true);
  const nameStart = cursor + 30;
  const name = decoder.decode(zipBytes.slice(nameStart, nameStart + nameLen));
  const dataStart = nameStart + nameLen + extraLen;
  const dataSlice = zipBytes.slice(dataStart, dataStart + sizeStored);
  assert.equal(crc32(dataSlice), crcStored, `CRC32 mismatch for ${name}`);
  recoveredNames.push(name);
  cursor = dataStart + sizeStored;
}

assert.deepEqual(recoveredNames, expectedEntries.map((e) => e.name));
assert.equal(view.getUint32(cursor, true), 0x02014b50, 'Central directory signature must follow local entries');

// Also sanity-check standalone buildZipBytes UTF-8 roundtrip
const miniZip = buildZipBytes([{ name: 'hello.txt', content: 'Eteng Wowi Office' }]);
assert.equal(new DataView(miniZip.buffer).getUint32(0, true), 0x04034b50);

// 3. Manifest & launcher validity
const livelyInfo = JSON.parse(buildLivelyInfoJson(builtUrl)) as {
  Title: string;
  FileName: string;
  Type: number;
};
assert.ok(livelyInfo.Title.includes('Eteng Wowi'));
assert.equal(livelyInfo.FileName, 'index.html');
assert.equal(livelyInfo.Type, 1);

const livelyProps = JSON.parse(buildLivelyPropertiesJson(customConfig)) as Record<string, { value: unknown }>;
assert.equal(livelyProps.autoOrbit.value, true);
assert.equal(livelyProps.hudStyle.value, 2); // 'clean'

const weProject = JSON.parse(buildWallpaperEngineProjectJson(customConfig)) as {
  file: string;
  type: string;
  general: { properties: Record<string, { value: unknown }> };
};
assert.equal(weProject.file, 'index.html');
assert.equal(weProject.type, 'web');
assert.equal(weProject.general.properties.hudstyle.value, 'clean');

const batScript = buildWindowsAppLauncherBat(SHARED_APP_WALLPAPER_URL, customConfig);
assert.ok(batScript.includes('msedge.exe'));
assert.ok(batScript.includes('--app='));
assert.ok(batScript.includes('wallpaper=1'));

// 4. Server endpoints: /api/wallpaper/check-target & /api/wallpaper/standalone.zip
const { app } = createAiBridgeApp();
const server = http.createServer(app);
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
const addr = server.address();
assert.ok(addr && typeof addr === 'object');
const baseUrl = `http://127.0.0.1:${addr.port}`;

try {
  const badCheck = await fetch(`${baseUrl}/api/wallpaper/check-target?url=http://169.254.169.254/latest`);
  assert.equal(badCheck.status, 400);

  const zipRes = await fetch(
    `${baseUrl}/api/wallpaper/standalone.zip?hud=clean&orbit=1&speed=2&mood=golden`,
  );
  assert.equal(zipRes.status, 200);
  assert.ok(zipRes.headers.get('content-type')?.includes('application/zip'));

  const zipBuf = new Uint8Array(await zipRes.arrayBuffer());
  const zipView = new DataView(zipBuf.buffer, zipBuf.byteOffset, zipBuf.byteLength);
  assert.equal(zipView.getUint32(0, true), 0x04034b50, 'Standalone ZIP must start with PK\\x03\\x04');
  assert.equal(
    zipView.getUint32(zipBuf.length - 22, true),
    0x06054b50,
    'Standalone ZIP must end with EOCD PK\\x05\\x06',
  );

  // Inspect entry names inside standalone ZIP
  let ptr = 0;
  const entryNames: string[] = [];
  const textDec = new TextDecoder();
  while (ptr < zipBuf.length - 22 && zipView.getUint32(ptr, true) === 0x04034b50) {
    const size = zipView.getUint32(ptr + 18, true);
    const nLen = zipView.getUint16(ptr + 26, true);
    const eLen = zipView.getUint16(ptr + 28, true);
    const name = textDec.decode(zipBuf.slice(ptr + 30, ptr + 30 + nLen));
    entryNames.push(name);
    if (name === 'index.html') {
      const html = textDec.decode(zipBuf.slice(ptr + 30 + nLen + eLen, ptr + 30 + nLen + eLen + size));
      assert.ok(html.includes('__VO_STANDALONE_WALLPAPER__'));
      assert.ok(!html.includes('src="/assets/'), 'Standalone HTML must use relative ./assets/ paths');
    }
    ptr += 30 + nLen + eLen + size;
  }

  assert.ok(entryNames.includes('index.html'));
  assert.ok(entryNames.includes('LivelyInfo.json'));
  assert.ok(entryNames.includes('LivelyProperties.json'));
  assert.ok(entryNames.includes('project.json'));
  assert.ok(entryNames.some((n) => n.startsWith('assets/') && n.endsWith('.js')));

  console.log('✓ Wallpaper package, URL parser, ZIP CRC32, and standalone Lively bundle tests passed');
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
