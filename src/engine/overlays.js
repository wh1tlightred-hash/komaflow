/**
 * Procedural transparent overlay & post-FX library inspired by Chiaki's 140-item CC BY 4.0 pack.
 * Every overlay renders deterministically from (frame, sceneProgress, seed).
 */
import { clamp, createRng, ease, lerp } from './curves.js';

export const OVERLAY_CATALOG = [
  {
    id: 'halftone',
    name: '印网网点',
    en: 'Halftone Dots',
    category: '纹理',
    desc: '经典印刷网点角落渐变，增强平面图形质感',
  },
  {
    id: 'lightStreak',
    name: '斜向光丝',
    en: 'Light Streak',
    category: '光效',
    desc: '电影感斜向光束扫过画面，随时间确定性漂移',
  },
  {
    id: 'viewfinder',
    name: '电影取景框',
    en: 'Viewfinder Frame',
    category: '版面件',
    desc: '四角套准十字线、安全框与逐格时码角标',
  },
  {
    id: 'orbitRings',
    name: '旋转几何环',
    en: 'Orbit Rings',
    category: '前景物件',
    desc: '极细精密几何圆环与刻度弧线匀速旋转',
  },
  {
    id: 'dustMotes',
    name: '悬浮尘埃',
    en: 'Dust Motes',
    category: '光效',
    desc: '确定性光点微粒随帧漂移，还原胶片空间感',
  },
  {
    id: 'filmGrain',
    name: '胶片颗粒',
    en: 'Film Grain',
    category: '纹理',
    desc: '逐格确定性随机种子细颗粒（适配 24/60/120fps）',
  },
  {
    id: 'scanlines',
    name: '精细扫描线',
    en: 'Scanlines',
    category: '纹理',
    desc: '极淡水平微线条，适合科技/数据片头',
  },
  {
    id: 'diagonalBands',
    name: '动感斜纹条',
    en: 'Kinetic Stripes',
    category: '转场',
    desc: '边缘推进的斜向版式装饰条，强化速度感',
  },
];

export const TRANSITION_TYPES = [
  { id: 'cut', label: '硬切 (Hard Cut)' },
  { id: 'diamondWipe', label: '菱形开口 (Diamond Wipe)' },
  { id: 'pushLeft', label: '横推切景 (Push Left)' },
  { id: 'shutter', label: '百叶快门 (Shutter Bars)' },
  { id: 'flashAccent', label: '主色闪切 (Accent Flash)' },
];

/**
 * Draw a named procedural overlay in virtual 1280x720 space.
 */
export function drawOverlay(ctx, overlayId, { width, height, frame, localFrame, sceneDuration, fps = 24, palette, seed = 101 }) {
  const accent = palette?.accent || '#E5392E';
  const fg = palette?.fg || '#F4F2ED';
  const progress = sceneDuration > 0 ? clamp(localFrame / sceneDuration) : 0;
  const safeFps = Math.max(1, fps);
  const timeSec = frame / safeFps;

  ctx.save();
  switch (overlayId) {
    case 'halftone': {
      ctx.fillStyle = fg;
      const spacing = 18;
      for (let gx = 0; gx < 18; gx++) {
        for (let gy = 0; gy < 12; gy++) {
          const dist = Math.hypot(gx, gy) / 16;
          const r = clamp((1 - dist) * 4.2, 0, 4.2);
          if (r < 0.4) continue;
          ctx.globalAlpha = 0.16 * (1 - dist);
          // Top-right corner
          ctx.beginPath();
          ctx.arc(width - 28 - gx * spacing, 28 + gy * spacing, r, 0, Math.PI * 2);
          ctx.fill();
          // Bottom-left corner
          ctx.beginPath();
          ctx.arc(28 + gx * spacing, height - 28 - gy * spacing, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'lightStreak': {
      const sweep = lerp(-width * 0.35, width * 1.35, ease('sine', progress));
      ctx.translate(sweep, height * 0.5);
      ctx.rotate(-Math.PI / 5);
      const grad = ctx.createLinearGradient(-160, 0, 160, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.45, hexToRgba(accent, 0.08));
      grad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      grad.addColorStop(0.55, hexToRgba(accent, 0.12));
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-160, -height, 320, height * 2);
      break;
    }

    case 'viewfinder': {
      const m = 44;
      const len = 24;
      ctx.strokeStyle = hexToRgba(fg, 0.34);
      ctx.lineWidth = 1.5;

      // Four corner brackets
      const corners = [
        [m, m, 1, 1],
        [width - m, m, -1, 1],
        [m, height - m, 1, -1],
        [width - m, height - m, -1, -1],
      ];
      for (const [cx, cy, sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * len, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + sy * len);
        ctx.stroke();
      }

      // Center hairline cross
      ctx.strokeStyle = hexToRgba(fg, 0.14);
      ctx.beginPath();
      ctx.moveTo(width / 2 - 12, height / 2);
      ctx.lineTo(width / 2 + 12, height / 2);
      ctx.moveTo(width / 2, height / 2 - 12);
      ctx.lineTo(width / 2, height / 2 + 12);
      ctx.stroke();

      // Top-left REC dot + timecode
      const blink = Math.floor(timeSec * 2) % 2 === 0;
      ctx.fillStyle = accent;
      ctx.globalAlpha = blink ? 0.92 : 0.3;
      ctx.beginPath();
      ctx.arc(m + 18, m + 18, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.55;
      ctx.fillStyle = fg;
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const sec = Math.floor(frame / safeFps);
      const fr = frame % safeFps;
      const frDigits = safeFps >= 100 ? 3 : 2;
      const totalDigits = safeFps >= 100 ? 4 : 3;
      const tc = `${safeFps}FPS · 00:${String(sec).padStart(2, '0')}:${String(fr).padStart(frDigits, '0')} · F${String(frame).padStart(totalDigits, '0')}`;
      ctx.fillText(tc, m + 30, m + 18);
      break;
    }

    case 'orbitRings': {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const rot = timeSec * 0.288;
      ctx.translate(cx, cy);

      ctx.strokeStyle = hexToRgba(fg, 0.11);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, 290, rot, rot + Math.PI * 1.45);
      ctx.stroke();

      ctx.strokeStyle = hexToRgba(accent, 0.35);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 316, -rot * 1.3, -rot * 1.3 + Math.PI * 0.42);
      ctx.stroke();

      // Small orbital tick dot
      const dotAngle = rot + Math.PI * 1.45;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(Math.cos(dotAngle) * 290, Math.sin(dotAngle) * 290, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'dustMotes': {
      const rng = createRng(seed + 77);
      const count = 16;
      for (let i = 0; i < count; i++) {
        const baseX = rng() * width;
        const baseY = rng() * height;
        const speedX = (rng() - 0.5) * 33.6;
        const speedY = -12 - rng() * 28.8;
        const radius = 1.2 + rng() * 2.6;
        const x = ((baseX + timeSec * speedX) % width + width) % width;
        const y = ((baseY + timeSec * speedY) % height + height) % height;
        const alpha = 0.14 + 0.2 * Math.sin(timeSec * 1.92 + i * 1.7);
        ctx.fillStyle = i % 5 === 0 ? accent : fg;
        ctx.globalAlpha = clamp(alpha, 0.05, 0.45);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'filmGrain': {
      // Deterministic per-frame fine speckles (fast on Canvas 2D)
      const rng = createRng((frame + 1) * 9973 + seed);
      const specks = 220;
      for (let i = 0; i < specks; i++) {
        const x = rng() * width;
        const y = rng() * height;
        const sz = rng() > 0.85 ? 2 : 1.2;
        ctx.fillStyle = rng() > 0.5 ? '#FFFFFF' : '#000000';
        ctx.globalAlpha = 0.04 + rng() * 0.05;
        ctx.fillRect(x, y, sz, sz);
      }
      break;
    }

    case 'scanlines': {
      ctx.fillStyle = hexToRgba(fg, 0.035);
      for (let y = 0; y < height; y += 5) {
        ctx.fillRect(0, y, width, 1);
      }
      break;
    }

    case 'diagonalBands': {
      const offset = (timeSec * 72) % 64;
      ctx.strokeStyle = hexToRgba(accent, 0.18);
      ctx.lineWidth = 6;
      for (let x = -120; x < 240; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x + offset, height - 90);
        ctx.lineTo(x + 70 + offset, height + 10);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

/**
 * Draw deterministic transition mask/effect during the first `transFrames` of a scene.
 */
export function drawTransition(ctx, type, localFrame, { width, height, palette, duration = 10 }) {
  if (!type || type === 'cut' || localFrame >= duration) return;
  const p = clamp(localFrame / duration);
  const e = ease('expoOut', p);
  const accent = palette?.accent || '#E5392E';
  const bg = palette?.bg || '#111112';

  ctx.save();
  switch (type) {
    case 'diamondWipe': {
      const remain = 1 - e;
      if (remain <= 0.01) break;
      const r = remain * Math.hypot(width, height) * 0.6;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(width / 2, height / 2 - r);
      ctx.lineTo(width / 2 + r * 1.4, height / 2);
      ctx.lineTo(width / 2, height / 2 + r);
      ctx.lineTo(width / 2 - r * 1.4, height / 2);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'pushLeft': {
      const x = lerp(0, -width, e);
      ctx.fillStyle = bg;
      ctx.fillRect(x, 0, width, height);
      ctx.fillStyle = accent;
      ctx.fillRect(x + width - 10, 0, 10, height);
      break;
    }
    case 'shutter': {
      const bars = 6;
      const barH = height / bars;
      ctx.fillStyle = bg;
      for (let i = 0; i < bars; i++) {
        const h = barH * (1 - e);
        ctx.fillRect(0, i * barH, width, h);
      }
      break;
    }
    case 'flashAccent': {
      ctx.fillStyle = accent;
      ctx.globalAlpha = (1 - e) * 0.85;
      ctx.fillRect(0, 0, width, height);
      break;
    }
  }
  ctx.restore();
}

export function hexToRgba(hex, alpha = 1) {
  if (!hex || typeof hex !== 'string') return `rgba(255,255,255,${alpha})`;
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return hex;
}
