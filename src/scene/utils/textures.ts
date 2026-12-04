import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm honey-oak plank floor texture inspired by cozy miniature dioramas.
 */
export function getWoodFloorTexture(): THREE.CanvasTexture {
  const key = 'wood_floor_v1';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#e0b882';
  ctx.fillRect(0, 0, 512, 512);

  const plankRows = 8;
  const plankH = 512 / plankRows;
  const tones = ['#e4be89', '#dbb179', '#e8c593', '#d7aa70'];

  for (let row = 0; row < plankRows; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 128;
    for (let col = -1; col < 3; col++) {
      const x = col * 256 + offset;
      const tone = tones[(row * 3 + col + 4) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x + 2, y + 2, 252, plankH - 4);

      // Subtle soft wood grain lines
      ctx.strokeStyle = 'rgba(165, 114, 62, 0.14)';
      ctx.lineWidth = 2;
      for (let g = 0; g < 3; g++) {
        const gy = y + 12 + g * 18;
        ctx.beginPath();
        ctx.moveTo(x + 8, gy);
        ctx.bezierCurveTo(x + 80, gy + (g % 2 === 0 ? 4 : -4), x + 170, gy - 2, x + 244, gy);
        ctx.stroke();
      }
    }
    // Soft rounded plank seam
    ctx.fillStyle = 'rgba(155, 108, 58, 0.24)';
    ctx.fillRect(0, y, 512, 2.5);
  }

  const tex = finalizeColorTexture(canvas, 6, 5);
  textureCache.set(key, tex);
  return tex;
}

/**
 * Subtle vertical slatted timber paneling for cozy back walls.
 */
export function getWallPanelTexture(): THREE.CanvasTexture {
  const key = 'wall_panel_v1';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f5e7d0';
  ctx.fillRect(0, 0, 256, 256);

  const slats = 8;
  const slatW = 256 / slats;
  for (let i = 0; i < slats; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f7ead5' : '#f2e1c7';
    ctx.fillRect(i * slatW + 1, 0, slatW - 2, 256);
    ctx.fillStyle = 'rgba(196, 152, 102, 0.14)';
    ctx.fillRect(i * slatW, 0, 2, 256);
  }

  const tex = finalizeColorTexture(canvas, 6, 1);
  textureCache.set(key, tex);
  return tex;
}

/**
 * Woven pastel rug texture with subtle border frame.
 */
export function getWovenRugTexture(baseHex: string, trimHex: string, pattern: 'solid' | 'dots' | 'stripes' = 'solid'): THREE.CanvasTexture {
  const key = `rug_${baseHex}_${trimHex}_${pattern}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven noise
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.04)';
  for (let x = 0; x < 256; x += 8) {
    ctx.fillRect(x, 0, 2, 256);
  }

  if (pattern === 'dots') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    for (let y = 32; y < 224; y += 36) {
      for (let x = 32; x < 224; x += 36) {
        ctx.beginPath();
        ctx.arc(x + ((y / 36) % 2) * 14, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'stripes') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let y = 26; y < 230; y += 28) {
      ctx.fillRect(20, y, 216, 10);
    }
  }

  // Soft inset border
  ctx.strokeStyle = trimHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 232);

  const tex = finalizeColorTexture(canvas);
  textureCache.set(key, tex);
  return tex;
}

/**
 * Stylized pastel monitor UI screen textures (workspace, executive, creative, research, presentation).
 */
export function getScreenTexture(
  variant: 'workspace' | 'executive' | 'creative' | 'research' | 'presentation' | 'reception',
): THREE.CanvasTexture {
  const key = `screen_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(256, 160);

  // Soft cream/mint screen base
  ctx.fillStyle = variant === 'creative' ? '#fdf6ee' : '#eef5f3';
  ctx.fillRect(0, 0, 256, 160);

  // Top title bar
  ctx.fillStyle = '#dce8e4';
  ctx.fillRect(0, 0, 256, 20);
  const dotColors = ['#e69b6c', '#ebc14b', '#7fb084'];
  dotColors.forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(14 + idx * 12, 10, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  if (variant === 'workspace') {
    // Sidebar + clean rounded cards + mini chart
    ctx.fillStyle = '#d7e6e1';
    ctx.fillRect(10, 28, 48, 120);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(68, 28, 176, 52);
    ctx.fillStyle = '#8eb6cc';
    ctx.fillRect(78, 38, 90, 10);
    ctx.fillStyle = '#cfe0db';
    ctx.fillRect(78, 56, 140, 8);
    // Mini bar chart
    const bars = [34, 48, 28, 54, 42, 60];
    bars.forEach((h, i) => {
      ctx.fillStyle = i % 2 === 0 ? '#7fb084' : '#8eb6cc';
      ctx.fillRect(74 + i * 28, 142 - h, 18, h);
    });
  } else if (variant === 'executive') {
    // Executive overview panels + progress rings
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(12, 28, 110, 118);
    ctx.fillRect(132, 28, 112, 54);
    ctx.fillRect(132, 90, 112, 56);
    ctx.strokeStyle = '#d9825b';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(67, 86, 30, 0, Math.PI * 1.45);
    ctx.stroke();
    ctx.fillStyle = '#7fb084';
    ctx.fillRect(144, 42, 82, 10);
    ctx.fillStyle = '#8eb6cc';
    ctx.fillRect(144, 60, 58, 8);
    ctx.fillStyle = '#ebc14b';
    ctx.fillRect(144, 106, 70, 10);
  } else if (variant === 'creative') {
    // Pastel art canvas + color palette swatches
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 28, 168, 118);
    // Illustration shapes
    ctx.fillStyle = '#f2b88c';
    ctx.beginPath();
    ctx.arc(98, 86, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7fb084';
    ctx.beginPath();
    ctx.arc(124, 102, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8eb6cc';
    ctx.fillRect(42, 54, 52, 34);
    // Swatch strip
    const swatches = ['#e69b6c', '#ebc14b', '#7fb084', '#8eb6cc', '#d49bb8'];
    swatches.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(194, 30 + i * 23, 46, 17);
    });
  } else if (variant === 'research') {
    // Node graph / document layout
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 28, 228, 118);
    ctx.strokeStyle = '#9bb5aa';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 66);
    ctx.lineTo(128, 92);
    ctx.lineTo(192, 62);
    ctx.moveTo(128, 92);
    ctx.lineTo(148, 126);
    ctx.stroke();
    const nodes: [number, number, string][] = [
      [64, 66, '#8eb6cc'],
      [128, 92, '#d9825b'],
      [192, 62, '#7fb084'],
      [148, 126, '#ebc14b'],
    ];
    nodes.forEach(([nx, ny, c]) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(nx, ny, 11, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (variant === 'presentation') {
    // Clean widescreen meeting presentation slide
    ctx.fillStyle = '#faf6ee';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#7fb084';
    ctx.fillRect(18, 22, 92, 12);
    ctx.fillStyle = '#8eb6cc';
    ctx.fillRect(18, 42, 130, 6);
    // Roadmap blocks
    const cols = ['#7fb084', '#8eb6cc', '#e69b6c'];
    cols.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(20 + i * 74, 68, 64, 66);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(28 + i * 74, 80, 48, 8);
      ctx.fillRect(28 + i * 74, 96, 36, 8);
    });
  } else {
    // Reception schedule welcome screen
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(16, 30, 224, 114);
    ctx.fillStyle = '#7fb084';
    ctx.fillRect(30, 46, 120, 14);
    ctx.fillStyle = '#e7c697';
    ctx.fillRect(30, 74, 196, 12);
    ctx.fillStyle = '#dce8e4';
    ctx.fillRect(30, 96, 160, 10);
    ctx.fillRect(30, 114, 180, 10);
  }

  const tex = finalizeColorTexture(canvas);
  textureCache.set(key, tex);
  return tex;
}

/**
 * Framed botanical / landscape wall art canvas texture.
 */
export function getWallArtTexture(variant: 'botanical' | 'hills' | 'abstract'): THREE.CanvasTexture {
  const key = `wallart_${variant}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(192, 144);
  ctx.fillStyle = '#fbf5e9';
  ctx.fillRect(0, 0, 192, 144);

  if (variant === 'botanical') {
    ctx.fillStyle = '#e6f0e5';
    ctx.fillRect(14, 14, 164, 116);
    ctx.strokeStyle = '#5c8d6d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(96, 122);
    ctx.quadraticCurveTo(92, 74, 104, 34);
    ctx.stroke();
    const leaves: [number, number, number][] = [
      [78, 92, -0.5],
      [114, 82, 0.5],
      [82, 62, -0.4],
      [114, 52, 0.45],
    ];
    leaves.forEach(([lx, ly, rot]) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = '#7fb084';
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  } else if (variant === 'hills') {
    ctx.fillStyle = '#e2eff5';
    ctx.fillRect(14, 14, 164, 116);
    ctx.fillStyle = '#f5d261';
    ctx.beginPath();
    ctx.arc(142, 42, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9cc29b';
    ctx.beginPath();
    ctx.arc(62, 132, 68, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#7fb084';
    ctx.beginPath();
    ctx.arc(138, 134, 58, Math.PI, 0);
    ctx.fill();
  } else {
    ctx.fillStyle = '#f7ebe0';
    ctx.fillRect(14, 14, 164, 116);
    ctx.fillStyle = '#e69b6c';
    ctx.beginPath();
    ctx.arc(68, 72, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8eb6cc';
    ctx.fillRect(96, 42, 54, 62);
    ctx.fillStyle = '#ebc14b';
    ctx.beginPath();
    ctx.arc(124, 96, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = finalizeColorTexture(canvas);
  textureCache.set(key, tex);
  return tex;
}

/**
 * Clock face texture for wall clock.
 */
export function getClockFaceTexture(): THREE.CanvasTexture {
  const key = 'clock_face_v1';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#fdfaf2';
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#c9935b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#494542';
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const r = 46;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(angle) * r, 64 + Math.sin(angle) * r, i % 3 === 0 ? 3.5 : 2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = finalizeColorTexture(canvas);
  textureCache.set(key, tex);
  return tex;
}

/**
 * Soft radial contact shadow texture placed beneath objects/furniture for cozy grounding.
 */
export function getContactShadowTexture(): THREE.CanvasTexture {
  const key = 'contact_shadow_v1';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(72, 54, 36, 0.30)');
  grad.addColorStop(0.55, 'rgba(72, 54, 36, 0.12)');
  grad.addColorStop(1, 'rgba(72, 54, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

export function getTextureCacheStats(): { count: number; keys: string[] } {
  return {
    count: textureCache.size,
    keys: Array.from(textureCache.keys()),
  };
}

export function disposeTextureCache(): number {
  let disposed = 0;
  for (const tex of textureCache.values()) {
    tex.dispose();
    disposed += 1;
  }
  textureCache.clear();
  return disposed;
}

