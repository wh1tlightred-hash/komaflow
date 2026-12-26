/**
 * Deterministic easing curves (Chiaki house curves) and seeded PRNG.
 * Every frame output depends strictly on the frame index and seed—never wall-clock time or Math.random().
 */

export function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function invLerp(a, b, v) {
  if (b === a) return 0;
  return clamp((v - a) / (b - a), 0, 1);
}

/**
 * Chiaki House Curves (T3.EZ equivalent)
 */
export const CURVES = {
  linear: (t) => clamp(t),
  snap: (t) => {
    const x = clamp(t);
    return x === 1 ? 1 : 1 - Math.pow(2, -12 * x);
  },
  expoOut: (t) => {
    const x = clamp(t);
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
  },
  expoIn: (t) => {
    const x = clamp(t);
    return x === 0 ? 0 : Math.pow(2, 10 * x - 10);
  },
  p4out: (t) => {
    const x = clamp(t);
    return 1 - Math.pow(1 - x, 4);
  },
  quintOut: (t) => {
    const x = clamp(t);
    return 1 - Math.pow(1 - x, 5);
  },
  p3in: (t) => {
    const x = clamp(t);
    return x * x * x;
  },
  sine: (t) => {
    const x = clamp(t);
    return (1 - Math.cos(Math.PI * x)) / 2;
  },
  back: (t) => {
    const x = clamp(t);
    if (x === 0 || x === 1) return x;
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  },
  elastic: (t) => {
    const x = clamp(t);
    if (x === 0 || x === 1) return x;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
  },
};

export function ease(name, t) {
  const fn = CURVES[name] || CURVES.expoOut;
  return fn(clamp(t));
}

/**
 * Deterministic 32-bit hash & PRNG (Mulberry32) so film grain, motes, and stagger
 * render identically every time the same frame is evaluated.
 */
export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
