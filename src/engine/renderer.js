/**
 * Deterministic 16:9 24fps Frame Renderer (Virtual 1280x720 coordinate space).
 * Pure function of (film, frameIndex, mode): rendering frame N twice produces bit-identical output.
 */
import { clamp, ease, hashSeed, invLerp, lerp } from './curves.js';
import { evaluateElementMotion } from './primitives.js';
import { drawOverlay, drawTransition, hexToRgba } from './overlays.js';

export const VIRTUAL_WIDTH = 1280;
export const VIRTUAL_HEIGHT = 720;
export const DEFAULT_FPS = 24;
export const SUPPORTED_FPS = [24, 60, 120];

export function normalizeFps(value) {
  const n = Number(value);
  if (SUPPORTED_FPS.includes(n)) return n;
  return DEFAULT_FPS;
}

/**
 * Retime an entire film cleanly from its current fps to targetFps (24 / 60 / 120),
 * preserving exact real-time duration, pacing, transitions, and keyframe timing.
 */
export function retimeFilm(film, targetFps) {
  const nextFps = normalizeFps(targetFps);
  const prevFps = normalizeFps(film?.fps || DEFAULT_FPS);
  const copy = JSON.parse(JSON.stringify(film));
  if (prevFps === nextFps) {
    copy.fps = nextFps;
    return copy;
  }

  const ratio = nextFps / prevFps;
  copy.fps = nextFps;
  copy.scenes = (copy.scenes || []).map((sc) => {
    const nextScene = {
      ...sc,
      durationFrames: Math.max(Math.round(nextFps * 0.5), Math.round((sc.durationFrames || prevFps * 2) * ratio)),
    };
    if (typeof sc.transitionFrames === 'number') {
      nextScene.transitionFrames = Math.max(2, Math.round(sc.transitionFrames * ratio));
    }
    nextScene.elements = (sc.elements || []).map((el) => {
      const nextEl = { ...el };
      if (typeof el.enterFrame === 'number') nextEl.enterFrame = Math.round(el.enterFrame * ratio);
      if (typeof el.exitFrame === 'number') nextEl.exitFrame = Math.round(el.exitFrame * ratio);
      if (typeof el.inFrames === 'number') nextEl.inFrames = Math.max(1, Math.round(el.inFrames * ratio));
      if (typeof el.outFrames === 'number') nextEl.outFrames = Math.max(1, Math.round(el.outFrames * ratio));
      if (typeof el.impactFrame === 'number') nextEl.impactFrame = Math.round(el.impactFrame * ratio);
      if (typeof el.staggerFrames === 'number') nextEl.staggerFrames = Number((el.staggerFrames * ratio).toFixed(2));
      if (el.arcPath) {
        nextEl.arcPath = {
          ...el.arcPath,
          ...(typeof el.arcPath.startFrame === 'number' ? { startFrame: Math.round(el.arcPath.startFrame * ratio) } : {}),
          ...(typeof el.arcPath.endFrame === 'number' ? { endFrame: Math.round(el.arcPath.endFrame * ratio) } : {}),
        };
      }
      return nextEl;
    });
    return nextScene;
  });

  if (Array.isArray(copy.beatFrames)) {
    copy.beatFrames = copy.beatFrames.map((bf) => Math.round(bf * ratio));
  }
  return copy;
}

/**
 * Compute total frame count and scene timeline ranges.
 */
export function getFilmMetrics(film) {
  const fps = normalizeFps(film?.fps || DEFAULT_FPS);
  const minSceneFrames = Math.max(12, Math.round(fps * 0.5));
  let cursor = 0;
  const ranges = (film.scenes || []).map((scene, index) => {
    const duration = Math.max(minSceneFrames, Math.round(scene.durationFrames || fps * 2));
    const startFrame = cursor;
    const endFrame = cursor + duration;
    cursor = endFrame;
    return { index, scene, startFrame, endFrame, duration };
  });
  return {
    fps,
    totalFrames: Math.max(1, cursor),
    durationSec: cursor / fps,
    ranges,
  };
}

/**
 * Resolve which scene owns `frameIndex`.
 */
export function getSceneAtFrame(film, frameIndex) {
  const metrics = getFilmMetrics(film);
  const clamped = clamp(Math.floor(frameIndex), 0, metrics.totalFrames - 1);
  for (const r of metrics.ranges) {
    if (clamped >= r.startFrame && clamped < r.endFrame) {
      return {
        ...r,
        frame: clamped,
        localFrame: clamped - r.startFrame,
        metrics,
      };
    }
  }
  const last = metrics.ranges[metrics.ranges.length - 1];
  return last
    ? { ...last, frame: clamped, localFrame: last.duration - 1, metrics }
    : { index: 0, scene: null, startFrame: 0, endFrame: 1, duration: 1, frame: 0, localFrame: 0, metrics };
}

/**
 * Compute approximate normalized bounding box [x, y, w, h] in 0..1 space for an element
 * so the 审片室 (Review Room) can pinpoint which element the user circled.
 */
export function getElementNormalizedBox(el) {
  const x = (el.x ?? 640) / VIRTUAL_WIDTH;
  const y = (el.y ?? 360) / VIRTUAL_HEIGHT;
  if (el.type === 'text') {
    const fontSize = el.fontSize || 64;
    const text = String(el.text || '');
    const lines = text.split('\n');
    const maxChars = Math.max(...lines.map((l) => l.length), 2);
    const estW = Math.min(0.9, (maxChars * fontSize * 0.72) / VIRTUAL_WIDTH);
    const estH = Math.min(0.8, (lines.length * fontSize * 1.25) / VIRTUAL_HEIGHT);
    const align = el.align || 'center';
    const left = align === 'left' ? x : align === 'right' ? x - estW : x - estW / 2;
    return { x: clamp(left), y: clamp(y - estH / 2), w: estW, h: estH };
  }
  if (el.type === 'rect' || el.type === 'bar') {
    const w = (el.w || 200) / VIRTUAL_WIDTH;
    const h = (el.h || 8) / VIRTUAL_HEIGHT;
    return { x: clamp(x - w / 2), y: clamp(y - h / 2), w, h };
  }
  if (el.type === 'dot' || el.type === 'period' || el.type === 'ring' || el.type === 'circle') {
    const r = (el.radius || 28) * 1.4;
    return {
      x: clamp((el.x - r) / VIRTUAL_WIDTH),
      y: clamp((el.y - r) / VIRTUAL_HEIGHT),
      w: (r * 2) / VIRTUAL_WIDTH,
      h: (r * 2) / VIRTUAL_HEIGHT,
    };
  }
  if (el.type === 'arc') {
    const xs = [el.x1 ?? 200, el.cx ?? 640, el.x2 ?? 1080];
    const ys = [el.y1 ?? 400, el.cy ?? 180, el.y2 ?? 400];
    const minX = Math.min(...xs) / VIRTUAL_WIDTH;
    const maxX = Math.max(...xs) / VIRTUAL_WIDTH;
    const minY = Math.min(...ys) / VIRTUAL_HEIGHT;
    const maxY = Math.max(...ys) / VIRTUAL_HEIGHT;
    return { x: clamp(minX), y: clamp(minY), w: Math.max(0.08, maxX - minX), h: Math.max(0.08, maxY - minY) };
  }
  return { x: clamp(x - 0.1), y: clamp(y - 0.06), w: 0.2, h: 0.12 };
}

/**
 * Pure deterministic frame renderer.
 */
export function renderFrame(ctx, film, frameIndex, opts = {}) {
  const mode = opts.mode || 'final'; // 'animatic' (粗样) | 'final' (成片)
  const canvasW = ctx.canvas.width;
  const canvasH = ctx.canvas.height;
  const scaleX = canvasW / VIRTUAL_WIDTH;
  const scaleY = canvasH / VIRTUAL_HEIGHT;

  const info = getSceneAtFrame(film, frameIndex);
  const { scene, localFrame, duration, frame, metrics } = info;
  const fps = metrics.fps;
  const rateScale = fps / 24;
  const palette = film.palette || { bg: '#111112', fg: '#F4F2ED', accent: '#E5392E', muted: '#8A8882' };

  ctx.save();
  ctx.scale(scaleX, scaleY);

  // 1. Background fill
  const sceneBg = mode === 'animatic' ? '#191A1C' : (scene?.bg || palette.bg);
  ctx.fillStyle = sceneBg;
  ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

  if (!scene) {
    ctx.fillStyle = palette.fg;
    ctx.font = '600 28px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('空舞台 — 在左侧输入一句话开始导演', VIRTUAL_WIDTH / 2, VIRTUAL_HEIGHT / 2);
    ctx.restore();
    return info;
  }

  // Optional subtle camera push/zoom (Chiaki cam.insert-push)
  ctx.save();
  const cam = scene.camera || {};
  const sceneP = duration > 1 ? localFrame / (duration - 1) : 0;
  if (cam.zoomFrom || cam.zoomTo || cam.panX || cam.panY) {
    const z = lerp(cam.zoomFrom ?? 1, cam.zoomTo ?? 1, ease('sine', sceneP));
    const px = lerp(0, cam.panX ?? 0, ease('sine', sceneP));
    const py = lerp(0, cam.panY ?? 0, ease('sine', sceneP));
    ctx.translate(VIRTUAL_WIDTH / 2 + px, VIRTUAL_HEIGHT / 2 + py);
    ctx.scale(z, z);
    ctx.translate(-VIRTUAL_WIDTH / 2, -VIRTUAL_HEIGHT / 2);
  }

  // In animatic (粗样) mode, draw subtle composition safe guides
  if (mode === 'animatic') {
    drawAnimaticGuides(ctx, scene, localFrame, duration, frame, fps);
  }

  // 2. Render background overlays (texture/orbit layers)
  if (mode === 'final') {
    const bgOverlays = (scene.overlays || []).filter((id) => id === 'halftone' || id === 'orbitRings' || id === 'scanlines');
    for (const ov of bgOverlays) {
      drawOverlay(ctx, ov, {
        width: VIRTUAL_WIDTH,
        height: VIRTUAL_HEIGHT,
        frame,
        localFrame,
        sceneDuration: duration,
        fps,
        palette,
        seed: hashSeed(scene.id || scene.name || 'scene'),
      });
    }
  }

  // 3. Render scene elements deterministically in layer order
  const elements = scene.elements || [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const m = evaluateElementMotion(el, localFrame, duration, fps);
    if (!m.visible) continue;
    drawElement(ctx, el, m, { localFrame, sceneDuration: duration, frame, fps, palette, mode });
  }

  ctx.restore(); // end camera transform

  // 4. Foreground overlays & post-FX (only in final mode)
  if (mode === 'final') {
    const fgOverlays = (scene.overlays || []).filter((id) => id !== 'halftone' && id !== 'orbitRings' && id !== 'scanlines');
    for (const ov of fgOverlays) {
      drawOverlay(ctx, ov, {
        width: VIRTUAL_WIDTH,
        height: VIRTUAL_HEIGHT,
        frame,
        localFrame,
        sceneDuration: duration,
        fps,
        palette,
        seed: hashSeed((scene.id || 'sc') + ov),
      });
    }
    // Global film overlays (e.g., filmGrain or viewfinder)
    for (const ov of film.globalOverlays || []) {
      drawOverlay(ctx, ov, {
        width: VIRTUAL_WIDTH,
        height: VIRTUAL_HEIGHT,
        frame,
        localFrame,
        sceneDuration: duration,
        fps,
        palette,
        seed: hashSeed('global-' + ov),
      });
    }
  }

  // 5. Scene transition entry effect
  if (scene.transition && scene.transition !== 'cut') {
    drawTransition(ctx, scene.transition, localFrame, {
      width: VIRTUAL_WIDTH,
      height: VIRTUAL_HEIGHT,
      palette,
      duration: scene.transitionFrames || Math.round(10 * rateScale),
    });
  }

  // 6. Optional beat hit micro-indicator in animatic mode
  if (mode === 'animatic' && Array.isArray(film.beatFrames)) {
    const beatTol = Math.max(1, Math.round(rateScale));
    const nearBeat = film.beatFrames.some((bf) => Math.abs(bf - frame) <= beatTol);
    if (nearBeat) {
      ctx.strokeStyle = '#E5392E';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, VIRTUAL_WIDTH - 6, VIRTUAL_HEIGHT - 6);
    }
  }

  ctx.restore();
  return info;
}

function drawAnimaticGuides(ctx, scene, localFrame, duration, frame, fps) {
  ctx.save();
  // Safe area frame
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(64, 48, VIRTUAL_WIDTH - 128, VIRTUAL_HEIGHT - 96);
  // Rule of thirds
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.moveTo(VIRTUAL_WIDTH / 3, 0);
  ctx.lineTo(VIRTUAL_WIDTH / 3, VIRTUAL_HEIGHT);
  ctx.moveTo((VIRTUAL_WIDTH * 2) / 3, 0);
  ctx.lineTo((VIRTUAL_WIDTH * 2) / 3, VIRTUAL_HEIGHT);
  ctx.moveTo(0, VIRTUAL_HEIGHT / 3);
  ctx.lineTo(VIRTUAL_WIDTH, VIRTUAL_HEIGHT / 3);
  ctx.moveTo(0, (VIRTUAL_HEIGHT * 2) / 3);
  ctx.lineTo(VIRTUAL_WIDTH, (VIRTUAL_HEIGHT * 2) / 3);
  ctx.stroke();
  ctx.setLineDash([]);

  // Animatic slate watermark
  ctx.fillStyle = 'rgba(229,57,46,0.9)';
  ctx.fillRect(64, 20, 94, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ANIMATIC 粗样', 71, 31);

  ctx.fillStyle = 'rgba(244,242,237,0.65)';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `SHOT: ${scene.name || scene.id} · LOCAL ${String(localFrame).padStart(3, '0')}/${duration} · GLOBAL F${String(frame).padStart(3, '0')} (${(frame / fps).toFixed(2)}s)`,
    170,
    31
  );
  ctx.restore();
}

function resolveColor(token, palette) {
  if (!token) return palette.fg;
  if (token === 'accent') return palette.accent;
  if (token === 'fg') return palette.fg;
  if (token === 'bg') return palette.bg;
  if (token === 'muted') return palette.muted;
  return token;
}

function drawElement(ctx, el, m, { localFrame, fps = 24, palette, mode }) {
  const rateScale = Math.max(1, fps) / 24;
  const color = mode === 'animatic'
    ? (el.color === 'accent' || el.color === palette.accent ? '#E5392E' : '#D8D6D0')
    : resolveColor(el.color, palette);

  ctx.save();
  ctx.globalAlpha = m.opacity * (el.opacity ?? 1);

  if (el.type === 'arc') {
    drawArcElement(ctx, el, m, color, localFrame, fps, mode);
    ctx.restore();
    return;
  }

  let x = (el.x ?? VIRTUAL_WIDTH / 2) + m.dx;
  let y = (el.y ?? VIRTUAL_HEIGHT / 2) + m.dy;

  // Optional quadratic arc flight path for period/dot/icon
  if (el.arcPath) {
    const { x1, y1, cx, cy, x2, y2, startFrame = el.enterFrame ?? 0, endFrame = (el.enterFrame ?? 0) + fps } = el.arcPath;
    const t = ease(el.curve || 'expoOut', invLerp(startFrame, endFrame, localFrame));
    const u = 1 - t;
    x = u * u * x1 + 2 * u * t * cx + t * t * x2;
    y = u * u * y1 + 2 * u * t * cy + t * t * y2;
  }

  ctx.translate(x, y);
  if (m.rotation) ctx.rotate((m.rotation * Math.PI) / 180);
  if (m.scale !== 1) ctx.scale(m.scale, m.scale);

  switch (el.type) {
    case 'text':
      drawTextElement(ctx, el, m, color, palette, localFrame, fps, mode);
      break;

    case 'dot':
    case 'period': {
      const r = el.radius || 22;
      const squashFrames = Math.max(4, Math.round(8 * rateScale));
      const haloFrames = Math.max(8, Math.round(14 * rateScale));
      // Optional squash on impact
      const impactFrame = el.impactFrame;
      let sx = 1;
      let sy = 1;
      if (typeof impactFrame === 'number') {
        const dt = localFrame - impactFrame;
        if (dt >= 0 && dt < squashFrames) {
          const squash = Math.sin((dt / squashFrames) * Math.PI) * 0.28;
          sx = 1 + squash;
          sy = 1 - squash;
        }
      }
      ctx.scale(sx, sy);
      if (mode === 'animatic') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.moveTo(0, -r);
        ctx.lineTo(0, r);
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        // Subtle echo halo on impact
        if (typeof impactFrame === 'number' && localFrame >= impactFrame && localFrame < impactFrame + haloFrames) {
          const ep = (localFrame - impactFrame) / haloFrames;
          ctx.strokeStyle = hexToRgba(color, (1 - ep) * 0.7);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, r * lerp(1.0, 2.8, ease('expoOut', ep)), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      break;
    }

    case 'rect':
    case 'bar': {
      const w = el.w || 240;
      const h = el.h || 6;
      const grow = el.growX ? ease(el.curve || 'expoOut', m.fIn) : 1;
      const drawW = w * grow;
      const drawX = el.align === 'left' ? 0 : -drawW / 2;
      if (mode === 'animatic') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(drawX, -h / 2, drawW, h);
      } else {
        ctx.fillStyle = color;
        if (el.radius) {
          roundRect(ctx, drawX, -h / 2, drawW, h, el.radius);
          ctx.fill();
        } else {
          ctx.fillRect(drawX, -h / 2, drawW, h);
        }
      }
      break;
    }

    case 'ring':
    case 'circle': {
      const r = el.radius || 90;
      const strokeW = el.strokeWidth || 2;
      const arcEnd = el.sweep ? Math.PI * 2 * ease('expoOut', m.fIn) : Math.PI * 2;
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + arcEnd);
      ctx.stroke();
      break;
    }

    case 'badge': {
      const label = el.text || '01';
      const fontSize = el.fontSize || 16;
      ctx.font = `600 ${fontSize}px "JetBrains Mono", "Noto Sans SC", monospace`;
      const tw = ctx.measureText(label).width;
      const padX = 14;
      const padY = 8;
      const bw = tw + padX * 2;
      const bh = fontSize + padY * 2;
      ctx.fillStyle = mode === 'animatic' ? 'transparent' : resolveColor(el.bgColor || 'accent', palette);
      ctx.strokeStyle = resolveColor(el.bgColor || 'accent', palette);
      ctx.lineWidth = 1.5;
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 3);
      if (mode !== 'animatic') ctx.fill();
      ctx.stroke();

      ctx.fillStyle = mode === 'animatic' ? '#F4F2ED' : resolveColor(el.textColor || '#FFFFFF', palette);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 1);
      break;
    }
  }

  ctx.restore();
}

function drawArcElement(ctx, el, m, color, localFrame, fps, mode) {
  const rateScale = Math.max(1, fps) / 24;
  const x1 = el.x1 ?? 220;
  const y1 = el.y1 ?? 460;
  const cx = el.cx ?? 640;
  const cy = el.cy ?? 160;
  const x2 = el.x2 ?? 1060;
  const y2 = el.y2 ?? 460;
  const enter = el.enterFrame ?? 0;
  const drawFrames = Math.max(4, el.inFrames ?? Math.round(20 * rateScale));
  const progress = ease(el.curve || 'expoOut', invLerp(enter, enter + drawFrames, localFrame));

  ctx.strokeStyle = color;
  ctx.lineWidth = el.strokeWidth || 3;
  ctx.lineCap = 'round';
  if (mode === 'animatic' || el.dashed) {
    ctx.setLineDash([8, 8]);
  }

  const steps = Math.max(2, Math.floor(48 * progress));
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = (i / 48);
    const u = 1 - t;
    const px = u * u * x1 + 2 * u * t * cx + t * t * x2;
    const py = u * u * y1 + 2 * u * t * cy + t * t * y2;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Optional station nodes along the arc (e.g. Chiaki's 6 stations)
  if (Array.isArray(el.stations) && el.stations.length > 0) {
    el.stations.forEach((label, idx) => {
      const st = (idx + 1) / (el.stations.length + 1);
      if (progress < st) return;
      const u = 1 - st;
      const sx = u * u * x1 + 2 * u * st * cx + st * st * x2;
      const sy = u * u * y1 + 2 * u * st * cy + st * st * y2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F4F2ED';
      ctx.font = '600 15px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, sx, sy - 16);
    });
  }
}

function drawTextElement(ctx, el, m, color, palette, localFrame, fps, mode) {
  const rateScale = Math.max(1, fps) / 24;
  const fontSize = el.fontSize || 64;
  const weight = el.weight || 700;
  const family =
    el.font === 'serif'
      ? '"Noto Serif SC", Georgia, serif'
      : el.font === 'mono'
        ? '"JetBrains Mono", monospace'
        : '"Noto Sans SC", "Space Grotesk", sans-serif';

  ctx.font = `${weight} ${fontSize}px ${family}`;
  ctx.textAlign = el.align || 'center';
  ctx.textBaseline = 'middle';

  let text = String(el.text || '');

  // type.roll: instrument monospace counter roll
  if (el.motion === 'type.roll') {
    const targetVal = Number(el.rollTo ?? parseFloat(text) ?? 100);
    const startVal = Number(el.rollFrom ?? 0);
    const enter = el.enterFrame ?? 0;
    const rollFrames = Math.max(8, el.inFrames ?? Math.round(20 * rateScale));
    const p = ease('quintOut', invLerp(enter, enter + rollFrames, localFrame));
    const current = lerp(startVal, targetVal, p);
    const decimals = el.decimals ?? 0;
    const prefix = el.prefix || '';
    const suffix = el.suffix || '';
    text = `${prefix}${current.toFixed(decimals)}${suffix}`;
  }

  const lines = text.split('\n');
  const lineHeight = fontSize * (el.lineHeight || 1.22);
  const totalH = lines.length * lineHeight;

  // type.stencil: background ink plate behind text
  if (el.motion === 'type.stencil' && mode !== 'animatic') {
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
    const padX = 24;
    const padY = 12;
    const boxW = (maxW + padX * 2) * m.clipProgress;
    const boxX = el.align === 'left' ? -padX : el.align === 'right' ? -maxW - padX : -maxW / 2 - padX;
    ctx.fillStyle = resolveColor(el.plateColor || 'accent', palette);
    ctx.fillRect(boxX, -totalH / 2 - padY / 2, boxW, totalH + padY);
  }

  // type.reveal clip box
  if (el.motion === 'type.reveal') {
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 60) + 40;
    const boxX = el.align === 'left' ? -10 : el.align === 'right' ? -maxW + 10 : -maxW / 2;
    ctx.beginPath();
    ctx.rect(boxX, -totalH / 2 - 20, maxW * m.clipProgress, totalH + 40);
    ctx.clip();
  }

  // type.chars: per-character kinetic rise with shrinking interval
  if (el.motion === 'type.chars') {
    const enter = el.enterFrame ?? 0;
    const charRiseFrames = Math.max(4, Math.round(9 * rateScale));
    const charFadeFrames = Math.max(2, Math.round(4 * rateScale));
    const stagger = el.staggerFrames ?? Number((1.6 * rateScale).toFixed(2));
    lines.forEach((line, lineIdx) => {
      const yOff = (lineIdx - (lines.length - 1) / 2) * lineHeight;
      const chars = Array.from(line);
      const widths = chars.map((ch) => ctx.measureText(ch).width + (el.letterSpacing || 0));
      const fullW = widths.reduce((a, b) => a + b, 0);
      let cursorX = el.align === 'left' ? 0 : el.align === 'right' ? -fullW : -fullW / 2;

      chars.forEach((ch, ci) => {
        const charStart = enter + ci * stagger;
        const cp = ease('expoOut', invLerp(charStart, charStart + charRiseFrames, localFrame));
        const charAlpha = clamp(invLerp(charStart, charStart + charFadeFrames, localFrame));
        ctx.save();
        ctx.globalAlpha *= charAlpha;
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(ch, cursorX, yOff + lerp(28, 0, cp));
        ctx.restore();
        cursorX += widths[ci];
      });
    });
    return;
  }

  // Standard & slam rendering
  ctx.fillStyle = color;
  lines.forEach((line, idx) => {
    const yOff = (idx - (lines.length - 1) / 2) * lineHeight;
    if (el.strokeOnly || mode === 'animatic') {
      if (mode === 'animatic' && el.weight >= 700) {
        // Show clean wireframe box around headline in animatic mode
        const w = ctx.measureText(line).width;
        const bx = el.align === 'left' ? 0 : el.align === 'right' ? -w : -w / 2;
        ctx.save();
        ctx.strokeStyle = 'rgba(229,57,46,0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 6, yOff - fontSize * 0.55, w + 12, fontSize * 1.1);
        ctx.restore();
      }
    }
    if (el.strokeOnly) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeText(line, 0, yOff);
    } else {
      ctx.fillText(line, 0, yOff);
    }
  });

  // Subtle accent underline flash on type.slam impact
  if (m.slamFlash && mode === 'final') {
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bx = el.align === 'left' ? 0 : el.align === 'right' ? -w : -w / 2;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(bx, totalH / 2 + 8, w, 4);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
