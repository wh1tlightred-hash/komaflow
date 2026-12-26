/**
 * Chiaki Motion Primitives (move.* and type.*).
 * Evaluates exact transform, alpha, clip, and per-character state for any element at localFrame.
 */
import { clamp, ease, invLerp, lerp } from './curves.js';

export const MOTION_LIBRARY = [
  { id: 'move.rise', label: '轻抬入场 (move.rise)', category: 'move', desc: '12 格轻抬入场，6 格渐实，收尾轻沉退场' },
  { id: 'move.arrive', label: '快进缓停 (move.arrive)', category: 'move', desc: '前段急行、末段精准落位停稳' },
  { id: 'move.pop', label: '弹性落点 (move.pop)', category: 'move', desc: '带轻微回弹的节奏入场' },
  { id: 'move.drift', label: '呼吸漂移 (move.drift)', category: 'move', desc: '正弦缓慢悬浮，适合背景与静读镜头' },
  { id: 'move.leave', label: '加速切离 (move.leave)', category: 'move', desc: '入场平稳，末尾加速冲向切口' },
  { id: 'type.slam', label: '重拍砸字 (type.slam)', category: 'type', desc: '从大到小急收砸在重拍格上，保留字腔反差' },
  { id: 'type.reveal', label: '遮罩扫露 (type.reveal)', category: 'type', desc: '沿基线裁切扫露，文字锐利无糊边' },
  { id: 'type.chars', label: '逐字抬升 (type.chars)', category: 'type', desc: '按字序自适应缩短间隔依次入场' },
  { id: 'type.roll', label: '仪表滚数 (type.roll)', category: 'type', desc: '等宽数字减速滚动揭示真实终值' },
  { id: 'type.stencil', label: '墨版镂空 (type.stencil)', category: 'type', desc: '底板推进配合镂空反差文字入场' },
];

/**
 * Compute deterministic transform state for an element at `localFrame` inside its scene.
 *
 * @param {object} el - Scene element definition
 * @param {number} localFrame - Frame offset from start of scene
 * @param {number} sceneDuration - Total frames of scene
 * @returns {object} Evaluated transform & typography metadata
 */
export function evaluateElementMotion(el, localFrame, sceneDuration, fps = 24) {
  const rateScale = Math.max(1, fps) / 24;
  const enter = el.enterFrame ?? 0;
  const exit = el.exitFrame ?? sceneDuration;
  const inFrames = Math.max(1, el.inFrames ?? Math.round(12 * rateScale));
  const outFrames = Math.max(1, el.outFrames ?? Math.round(6 * rateScale));
  const curveName = el.curve || 'expoOut';
  const motion = el.motion || 'move.rise';

  if (localFrame < enter || localFrame > exit) {
    return { visible: false, opacity: 0, dx: 0, dy: 0, scale: 1, rotation: 0, clipProgress: 0 };
  }

  const fIn = invLerp(enter, enter + inFrames, localFrame);
  const fOut = exit < sceneDuration || motion === 'move.leave'
    ? invLerp(exit - outFrames, exit, localFrame)
    : 0;
  const aliveFrames = localFrame - enter;
  const aliveSec = aliveFrames / Math.max(1, fps);

  let dx = 0;
  let dy = 0;
  let scale = 1;
  let rotation = el.rotation || 0;
  let opacity = 1;
  let clipProgress = 1;
  let slamFlash = 0;

  switch (motion) {
    case 'move.rise': {
      const p = ease(curveName || 'expoOut', fIn);
      const fadeFrames = Math.max(1, Math.min(Math.round(6 * rateScale), inFrames));
      const fadeIn = clamp(invLerp(enter, enter + fadeFrames, localFrame));
      const pOut = ease('p3in', fOut);
      dy = lerp(34, 0, p) + lerp(0, 18, pOut);
      opacity = fadeIn * (1 - pOut);
      break;
    }
    case 'move.arrive': {
      const fromX = el.fromX ?? -180;
      const fromY = el.fromY ?? 0;
      const p = ease(curveName || 'snap', fIn);
      const pOut = ease('p3in', fOut);
      dx = lerp(fromX, 0, p) + lerp(0, -fromX * 0.25, pOut);
      dy = lerp(fromY, 0, p);
      opacity = clamp(fIn * 2.5) * (1 - pOut);
      break;
    }
    case 'move.pop': {
      const p = ease('back', fIn);
      const pOut = ease('p3in', fOut);
      scale = lerp(0.35, 1, p) * lerp(1, 0.88, pOut);
      opacity = clamp(fIn * 3) * (1 - pOut);
      break;
    }
    case 'move.drift': {
      const fadeIn = ease('sine', fIn);
      const pOut = ease('sine', fOut);
      dx = Math.sin(aliveSec * 1.44) * 10;
      dy = Math.cos(aliveSec * 1.08) * 7;
      opacity = fadeIn * (1 - pOut);
      break;
    }
    case 'move.leave': {
      const p = ease('expoOut', fIn);
      const pOut = ease('expoIn', fOut);
      dx = lerp(-40, 0, p) + lerp(0, 220, pOut);
      opacity = clamp(fIn * 2) * (1 - pOut * 0.85);
      break;
    }
    case 'type.slam': {
      const slamFrames = Math.max(Math.round(4 * rateScale), Math.min(Math.round(8 * rateScale), inFrames));
      const fadeFrames = Math.max(2, Math.round(2 * rateScale));
      const flashPad = Math.max(2, Math.round(2 * rateScale));
      const p = ease('snap', invLerp(enter, enter + slamFrames, localFrame));
      const pOut = ease('p3in', fOut);
      scale = lerp(2.15, 1.0, p) * lerp(1, 0.94, pOut);
      opacity = clamp(invLerp(enter, enter + fadeFrames, localFrame)) * (1 - pOut);
      slamFlash = localFrame >= enter + slamFrames - flashPad && localFrame <= enter + slamFrames + flashPad ? 1 : 0;
      break;
    }
    case 'type.reveal': {
      const p = ease(curveName || 'quintOut', fIn);
      const pOut = ease('p3in', fOut);
      clipProgress = p * (1 - pOut);
      dy = lerp(14, 0, p);
      opacity = clamp(fIn * 4) * (1 - pOut);
      break;
    }
    case 'type.chars': {
      const pOut = ease('p3in', fOut);
      opacity = 1 - pOut;
      break;
    }
    case 'type.roll': {
      const pOut = ease('p3in', fOut);
      opacity = clamp(fIn * 3) * (1 - pOut);
      break;
    }
    case 'type.stencil': {
      const p = ease('expoOut', fIn);
      const pOut = ease('p3in', fOut);
      clipProgress = p;
      dx = lerp(-24, 0, p) + lerp(0, 24, pOut);
      opacity = clamp(fIn * 2.5) * (1 - pOut);
      break;
    }
    default: {
      const p = ease(curveName, fIn);
      opacity = p * (1 - fOut);
    }
  }

  // Optional subtle settle drift after arrival (Chiaki move.settle)
  if (el.settlePxPerSec && aliveFrames > inFrames) {
    const secs = (aliveFrames - inFrames) / Math.max(1, fps);
    dx += secs * el.settlePxPerSec;
  }

  return {
    visible: opacity > 0.002,
    opacity: clamp(opacity),
    dx,
    dy,
    scale,
    rotation,
    clipProgress: clamp(clipProgress),
    slamFlash,
    fIn,
    fOut,
    aliveFrames,
  };
}
