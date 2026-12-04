import * as THREE from 'three';
import { BubbleDisplayMode, BubbleIconType, CharacterRuntime } from '../types';

interface BubbleStyleMeta {
  badgeColor: string;
  accentColor: string;
}

const BUBBLE_META: Record<BubbleIconType, BubbleStyleMeta> = {
  working: { badgeColor: '#cfe6fa', accentColor: '#1f4e78' },
  typing: { badgeColor: '#d7ebfc', accentColor: '#1e4b73' },
  reading: { badgeColor: '#fae6c0', accentColor: '#7a4511' },
  thinking: { badgeColor: '#ffefad', accentColor: '#995700' },
  drinking: { badgeColor: '#f5dac4', accentColor: '#5c2d14' },
  resting: { badgeColor: '#dedaf8', accentColor: '#3f347a' },
  talking: { badgeColor: '#ccf0d6', accentColor: '#1f5e36' },
  meeting: { badgeColor: '#d0eedb', accentColor: '#1d5934' },
  walking: { badgeColor: '#d8f0e0', accentColor: '#245e3b' },
  tired: { badgeColor: '#fbd0c7', accentColor: '#9c2c1c' },
  need_coffee: { badgeColor: '#fae0c5', accentColor: '#6e3410' },
  need_doc: { badgeColor: '#d4e7fa', accentColor: '#1e4d78' },
  task_done: { badgeColor: '#c6f0d2', accentColor: '#196635' },
};

const textureCache = new Map<BubbleIconType, THREE.CanvasTexture>();

function seedFromId(id: string): number {
  let sum = 0;
  for (let i = 0; i < id.length; i++) {
    sum = (sum * 31 + id.charCodeAt(i)) % 997;
  }
  return sum * 0.13;
}

/**
 * Resolves which activity/expression bubble (if any) a character should display right now,
 * driven directly by live simulation state, posture, energy, and HUD bubble mode.
 */
export function resolveCharacterBubble(
  runtime: CharacterRuntime,
  elapsed: number,
  mode: BubbleDisplayMode,
): BubbleIconType | null {
  if (mode === 'none') return null;

  // Phase 3.3 live AI execution bubble overlay (preserves all diorama icons & styles)
  if (runtime.aiStatus === 'thinking') return 'thinking';
  if (runtime.aiStatus === 'working') return runtime.posture === 'typing' ? 'typing' : 'working';
  if (runtime.aiStatus === 'waiting_quota') return 'need_coffee';
  if (runtime.aiStatus === 'failed') return 'tired';
  if (runtime.aiStatus === 'awaiting_review' && mode === 'all') return 'need_doc';

  const seed = seedFromId(runtime.profile.id);
  const phase = (elapsed + seed) % 14;
  const showBriefStatus = mode === 'all' && phase > 11.4;

  switch (runtime.state) {
    case 'WORKING': {
      if (showBriefStatus) {
        if (runtime.energy < 35) return 'need_coffee';
        if (runtime.workStatus === 'Wrapping Up' || runtime.activeTaskStatus === 'Completed') {
          return 'task_done';
        }
        if (
          runtime.activeTaskStatus === 'Under Review' ||
          runtime.activeTaskStatus === 'Awaiting Approval' ||
          runtime.activeTaskStatus === 'Assigned'
        ) {
          return 'need_doc';
        }
      }
      if (runtime.activeTaskStatus === 'Under Review' || runtime.activeTaskStatus === 'Awaiting Approval') {
        return phase > 6 ? 'thinking' : 'need_doc';
      }
      return runtime.posture === 'typing' ? 'typing' : 'working';
    }
    case 'READING':
      return runtime.activeTaskStatus === 'Under Review' ? 'need_doc' : 'reading';
    case 'THINKING':
      return 'thinking';
    case 'TALKING':
      return 'talking';
    case 'MEETING':
      return 'meeting';
    case 'DRINKING':
      return 'drinking';
    case 'RESTING':
      return 'resting';
    case 'TIRED':
      return runtime.energy < 24 && showBriefStatus ? 'need_coffee' : 'tired';
    case 'WALKING_TO_BREAK_ROOM': {
      if (mode === 'all' && phase > 8.5) {
        return runtime.energy < 28 ? 'tired' : 'need_coffee';
      }
      return 'walking';
    }
    case 'WALKING':
    case 'RETURNING_TO_WORK': {
      if (mode === 'all' && phase > 8.8) {
        if (runtime.carryItem === 'coffee') return 'need_coffee';
        if (runtime.carryItem === 'document') return 'need_doc';
        if (runtime.workStatus === 'Wrapping Up') return 'task_done';
      }
      return 'walking';
    }
    case 'IDLE':
    default: {
      if (mode === 'activity') return null;
      if (runtime.workStatus === 'Wrapping Up' || runtime.activeTaskStatus === 'Completed') return 'task_done';
      return phase > 7 ? 'thinking' : null;
    }
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawIconGlyph(ctx: CanvasRenderingContext2D, icon: BubbleIconType, cx: number, cy: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8.5;

  switch (icon) {
    case 'working': {
      // Bold laptop silhouette + glowing screen
      drawRoundedRect(ctx, cx - 32, cy - 28, 64, 39, 7);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, cx - 23, cy - 20, 46, 23, 3);
      ctx.fill();
      ctx.fillStyle = color;
      drawRoundedRect(ctx, cx - 40, cy + 16, 80, 11, 5);
      ctx.fill();
      break;
    }
    case 'typing': {
      // Bold keyboard with crisp high-contrast keycaps
      drawRoundedRect(ctx, cx - 38, cy - 22, 76, 44, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          drawRoundedRect(ctx, cx - 29 + col * 15, cy - 14 + row * 12, 11, 8, 2);
          ctx.fill();
        }
      }
      drawRoundedRect(ctx, cx - 18, cy + 11, 36, 7, 3);
      ctx.fill();
      break;
    }
    case 'reading': {
      // Bold open book with white page interiors
      ctx.beginPath();
      ctx.moveTo(cx, cy - 16);
      ctx.quadraticCurveTo(cx - 20, cy - 27, cx - 36, cy - 16);
      ctx.lineTo(cx - 36, cy + 23);
      ctx.quadraticCurveTo(cx - 20, cy + 14, cx, cy + 25);
      ctx.quadraticCurveTo(cx + 20, cy + 14, cx + 36, cy + 23);
      ctx.lineTo(cx + 36, cy - 16);
      ctx.quadraticCurveTo(cx + 20, cy - 27, cx, cy - 16);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 16);
      ctx.lineTo(cx, cy + 25);
      ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 25, cy - 3);
      ctx.lineTo(cx - 10, cy - 5);
      ctx.moveTo(cx + 10, cy - 5);
      ctx.lineTo(cx + 25, cy - 3);
      ctx.stroke();
      break;
    }
    case 'thinking': {
      // Glowing filled lightbulb + bold rays
      ctx.fillStyle = '#ffcf40';
      ctx.beginPath();
      ctx.arc(cx, cy - 6, 21, Math.PI * 0.78, Math.PI * 2.22);
      ctx.lineTo(cx + 12, cy + 18);
      ctx.lineTo(cx - 12, cy + 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy + 28);
      ctx.lineTo(cx + 10, cy + 28);
      ctx.moveTo(cx, cy - 38);
      ctx.lineTo(cx, cy - 32);
      ctx.moveTo(cx - 30, cy - 24);
      ctx.lineTo(cx - 24, cy - 19);
      ctx.moveTo(cx + 30, cy - 24);
      ctx.lineTo(cx + 24, cy - 19);
      ctx.stroke();
      break;
    }
    case 'drinking':
    case 'need_coffee': {
      // Filled mug silhouette + clear steam lines
      drawRoundedRect(ctx, cx - 25, cy - 8, 40, 36, 9);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 17, cy + 10, 11, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 17);
      ctx.quadraticCurveTo(cx - 17, cy - 26, cx - 8, cy - 34);
      ctx.moveTo(cx + 4, cy - 17);
      ctx.quadraticCurveTo(cx - 1, cy - 26, cx + 8, cy - 34);
      ctx.stroke();
      if (icon === 'need_coffee') {
        ctx.fillStyle = '#d9482b';
        ctx.beginPath();
        ctx.arc(cx + 28, cy - 24, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'resting': {
      // Large crescent moon + bright star
      ctx.beginPath();
      ctx.arc(cx - 4, cy + 2, 26, Math.PI * 0.28, Math.PI * 1.66);
      ctx.quadraticCurveTo(cx - 4, cy - 4, cx + 17, cy + 19);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 24, cy - 20, 6.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'talking': {
      // Bold chat bubble dots
      for (const offset of [-23, 0, 23]) {
        ctx.beginPath();
        ctx.arc(cx + offset, cy, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'meeting': {
      // Two bold team silhouettes
      ctx.beginPath();
      ctx.arc(cx - 15, cy - 14, 11.5, 0, Math.PI * 2);
      ctx.arc(cx + 17, cy - 12, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - 15, cy + 25, 21, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 17, cy + 25, 17, Math.PI, 0);
      ctx.fill();
      break;
    }
    case 'walking': {
      // Bold paired footsteps
      ctx.save();
      ctx.translate(cx - 14, cy + 8);
      ctx.rotate(-0.2);
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(cx + 15, cy - 9);
      ctx.rotate(0.15);
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'tired': {
      // Bold low-battery silhouette
      drawRoundedRect(ctx, cx - 35, cy - 20, 62, 40, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      drawRoundedRect(ctx, cx + 28, cy - 10, 9, 20, 3);
      ctx.fill();
      drawRoundedRect(ctx, cx - 26, cy - 11, 15, 22, 3);
      ctx.fill();
      break;
    }
    case 'need_doc': {
      // Crisp white document with dark border + bold lines
      drawRoundedRect(ctx, cx - 23, cy - 29, 46, 58, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 10);
      ctx.lineTo(cx + 12, cy - 10);
      ctx.moveTo(cx - 12, cy + 4);
      ctx.lineTo(cx + 12, cy + 4);
      ctx.moveTo(cx - 12, cy + 18);
      ctx.lineTo(cx + 5, cy + 18);
      ctx.stroke();
      break;
    }
    case 'task_done': {
      // Extra bold crisp checkmark
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(cx - 23, cy + 2);
      ctx.lineTo(cx - 6, cy + 20);
      ctx.lineTo(cx + 25, cy - 18);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * Returns a cached, high-contrast sRGB CanvasTexture for the requested activity bubble icon.
 */
export function getBubbleTexture(icon: BubbleIconType): THREE.CanvasTexture {
  const cached = textureCache.get(icon);
  if (cached) return cached;

  const width = 256;
  const height = 204;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    const meta = BUBBLE_META[icon];

    // Soft ambient shadow under bubble
    ctx.save();
    ctx.shadowColor = 'rgba(42, 32, 22, 0.28)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;

    // Rounded cream bubble body
    drawRoundedRect(ctx, 14, 10, width - 28, height - 46, 42);
    ctx.fillStyle = '#fffdf8';
    ctx.fill();

    // Cute centered tail
    ctx.beginPath();
    ctx.moveTo(width / 2 - 18, height - 38);
    ctx.lineTo(width / 2, height - 10);
    ctx.lineTo(width / 2 + 18, height - 38);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crisp outer border stroke so bubble pops cleanly against sunlit walls & floors
    drawRoundedRect(ctx, 14, 10, width - 28, height - 46, 42);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#73624f';
    ctx.stroke();

    // Large pastel circular inner badge filling bubble comfortably
    const badgeX = width / 2;
    const badgeY = (height - 26) / 2;
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 63, 0, Math.PI * 2);
    ctx.fillStyle = meta.badgeColor;
    ctx.fill();

    // Bold high-contrast icon glyph
    drawIconGlyph(ctx, icon, badgeX, badgeY, meta.accentColor);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  textureCache.set(icon, texture);
  return texture;
}
