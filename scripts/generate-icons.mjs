import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ICONS_DIR = path.resolve(process.cwd(), 'src-tauri', 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sampleOfficeBadgePixel(nx, ny) {
  // Rounded squircle tile backdrop
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const ax = Math.abs(cx);
  const ay = Math.abs(cy);
  const r = 0.44;
  const corner = 0.12;
  const dx = Math.max(ax - (r - corner), 0);
  const dy = Math.max(ay - (r - corner), 0);
  const dist = Math.hypot(dx, dy) - corner;

  if (dist > 0) {
    return [0, 0, 0, 0];
  }

  // Outer warm espresso rim
  if (dist > -0.025) {
    return [74, 48, 32, 255];
  }

  // Warm parchment base gradient
  const grad = Math.max(0, Math.min(1, 0.9 - ny * 0.2));
  let pr = Math.round(245 * grad + 220 * (1 - grad));
  let pg = Math.round(234 * grad + 205 * (1 - grad));
  let pb = Math.round(212 * grad + 178 * (1 - grad));

  // Isometric office cube silhouette in center
  // Roof diamond: center (0.5, 0.34), rx=0.26, ry=0.14
  const rx = (nx - 0.5) / 0.25;
  const ry = (ny - 0.35) / 0.13;
  if (Math.abs(rx) + Math.abs(ry) <= 1.0) {
    // Cozy warm sage/olive roof highlight
    return [110, 146, 108, 255];
  }

  // Left wall parallelogram
  if (nx >= 0.25 && nx <= 0.5) {
    const t = (nx - 0.25) / 0.25;
    const topY = 0.35 + t * 0.13;
    const botY = 0.62 + t * 0.13;
    if (ny >= topY && ny <= botY) {
      // Cozy window inset on left wall
      if (nx >= 0.31 && nx <= 0.43 && ny >= topY + 0.06 && ny <= topY + 0.16) {
        return [182, 214, 224, 255];
      }
      return [196, 152, 106, 255];
    }
  }

  // Right wall parallelogram (warmer timber shadow + glowing warm desk window)
  if (nx > 0.5 && nx <= 0.75) {
    const t = (nx - 0.5) / 0.25;
    const topY = 0.48 - t * 0.13;
    const botY = 0.75 - t * 0.13;
    if (ny >= topY && ny <= botY) {
      if (nx >= 0.56 && nx <= 0.68 && ny >= topY + 0.06 && ny <= topY + 0.17) {
        return [244, 200, 118, 255];
      }
      return [148, 102, 66, 255];
    }
  }

  return [pr, pg, pb, 255];
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = 2; // 2x2 supersampling for clean edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const nx = (x + (sx + 0.5) / sub) / size;
          const ny = (y + (sy + 0.5) / sub) / size;
          const [sr, sg, sb, sa] = sampleOfficeBadgePixel(nx, ny);
          r += sr * sa;
          g += sg * sa;
          b += sb * sa;
          a += sa;
        }
      }
      const idx = (y * size + x) * 4;
      const samples = sub * sub;
      const alpha = Math.round(a / samples);
      rgba[idx + 3] = alpha;
      if (a > 0) {
        rgba[idx] = Math.round(r / a);
        rgba[idx + 1] = Math.round(g / a);
        rgba[idx + 2] = Math.round(b / a);
      }
    }
  }
  return rgba;
}

function buildMultiSizeIco(pngEntries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Icon type
  header.writeUInt16LE(pngEntries.length, 4);

  const dirSize = 16 * pngEntries.length;
  let offset = 6 + dirSize;
  const dirEntries = [];
  const dataChunks = [];

  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    dirEntries.push(entry);
    dataChunks.push(png);
  }

  return Buffer.concat([header, ...dirEntries, ...dataChunks]);
}

fs.mkdirSync(ICONS_DIR, { recursive: true });

const sizes = [16, 32, 48, 128, 256, 512];
const pngBySize = new Map();
for (const size of sizes) {
  const rgba = renderIconRgba(size);
  pngBySize.set(size, encodePngRgba(size, size, rgba));
}

fs.writeFileSync(path.join(ICONS_DIR, '32x32.png'), pngBySize.get(32));
fs.writeFileSync(path.join(ICONS_DIR, '128x128.png'), pngBySize.get(128));
fs.writeFileSync(path.join(ICONS_DIR, '128x128@2x.png'), pngBySize.get(256));
fs.writeFileSync(path.join(ICONS_DIR, 'icon.png'), pngBySize.get(512));

const icoBytes = buildMultiSizeIco([
  { size: 16, png: pngBySize.get(16) },
  { size: 32, png: pngBySize.get(32) },
  { size: 48, png: pngBySize.get(48) },
  { size: 256, png: pngBySize.get(256) },
]);
fs.writeFileSync(path.join(ICONS_DIR, 'icon.ico'), icoBytes);

console.log(`Generated Virtual Office AI icons in ${ICONS_DIR} (icon.ico: ${icoBytes.length} bytes)`);
