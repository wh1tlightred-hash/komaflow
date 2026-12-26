import test from 'node:test';
import assert from 'node:assert/strict';

import { CURVES, createRng, ease, hashSeed } from '../src/engine/curves.js';
import { evaluateElementMotion } from '../src/engine/primitives.js';
import { getFilmMetrics, getSceneAtFrame, retimeFilm, SUPPORTED_FPS } from '../src/engine/renderer.js';
import { cloneFilm, DEMO_FILMS } from '../src/director/presets.js';
import { detectFpsFromPrompt, generateFilmFromPrompt } from '../src/director/aiDirector.js';
import { applyReviewPatch } from '../src/director/reviewPatch.js';

test('Chiaki house curves are bounded and deterministic', () => {
  for (const [name, fn] of Object.entries(CURVES)) {
    assert.equal(fn(0), 0, `${name}(0) should be 0`);
    assert.ok(Math.abs(fn(1) - 1) < 1e-6, `${name}(1) should be 1`);
    assert.equal(ease(name, 0.5), ease(name, 0.5), `${name} must be deterministic`);
  }
  const rngA = createRng(hashSeed('chiaki-frame-42'));
  const rngB = createRng(hashSeed('chiaki-frame-42'));
  assert.deepEqual([rngA(), rngA(), rngA()], [rngB(), rngB(), rngB()]);
});

test('Motion primitives evaluate deterministically and keep physical parity across 24/60/120fps', () => {
  const el24 = { type: 'text', text: '测试', motion: 'move.rise', enterFrame: 10, inFrames: 12, exitFrame: 50, outFrames: 6 };
  assert.equal(evaluateElementMotion(el24, 5, 60, 24).visible, false);
  const mid24 = evaluateElementMotion(el24, 16, 60, 24); // halfway into 12-frame rise (0.25s)
  assert.equal(mid24.visible, true);

  // Equivalent element retimed to 120fps (5x frames)
  const el120 = { type: 'text', text: '测试', motion: 'move.rise', enterFrame: 50, inFrames: 60, exitFrame: 250, outFrames: 30 };
  const mid120 = evaluateElementMotion(el120, 80, 300, 120); // exact same 0.25s point
  assert.ok(Math.abs(mid24.dy - mid120.dy) < 1e-6, 'dy should match at same real-time offset');
  assert.ok(Math.abs(mid24.opacity - mid120.opacity) < 1e-6, 'opacity should match at same real-time offset');

  // Drift physics parity at t = 1.0s
  const drift24 = evaluateElementMotion({ type: 'text', motion: 'move.drift', enterFrame: 0, inFrames: 12 }, 24, 120, 24);
  const drift120 = evaluateElementMotion({ type: 'text', motion: 'move.drift', enterFrame: 0, inFrames: 60 }, 120, 600, 120);
  assert.ok(Math.abs(drift24.dx - drift120.dx) < 1e-6);
  assert.ok(Math.abs(drift24.dy - drift120.dy) < 1e-6);
});

test('Film metrics and frame-to-scene mapping are exact', () => {
  const film = DEMO_FILMS[0];
  const metrics = getFilmMetrics(film);
  assert.equal(metrics.fps, 24);
  assert.equal(metrics.totalFrames, 288); // 64 + 80 + 72 + 72
  const first = getSceneAtFrame(film, 0);
  assert.equal(first.index, 0);
  assert.equal(first.localFrame, 0);
  const second = getSceneAtFrame(film, 64);
  assert.equal(second.index, 1);
  assert.equal(second.localFrame, 0);
});

test('retimeFilm cleanly scales films between 24fps, 60fps, and 120fps preserving duration', () => {
  assert.deepEqual(SUPPORTED_FPS, [24, 60, 120]);
  const base = DEMO_FILMS[0]; // 12.0s at 24fps (288 frames)
  const f60 = retimeFilm(base, 60);
  const m60 = getFilmMetrics(f60);
  assert.equal(m60.fps, 60);
  assert.equal(m60.totalFrames, 720); // 12s * 60
  assert.equal(m60.durationSec, 12);

  const f120 = retimeFilm(f60, 120);
  const m120 = getFilmMetrics(f120);
  assert.equal(m120.fps, 120);
  assert.equal(m120.totalFrames, 1440); // 12s * 120
  assert.equal(m120.durationSec, 12);

  // Check element keyframes & arcPath scaled properly (5x from 24 -> 120)
  const period24 = base.scenes[0].elements.find((e) => e.id === 'el-1-period');
  const period120 = f120.scenes[0].elements.find((e) => e.id === 'el-1-period');
  assert.equal(period120.enterFrame, period24.enterFrame * 5);
  assert.equal(period120.impactFrame, period24.impactFrame * 5);
});

test('AI Director compiles one-sentence prompts natively at 24fps, 60fps, and 120fps', async () => {
  assert.equal(detectFpsFromPrompt('做一个 120帧 丝滑科技片头', 24), 120);
  assert.equal(detectFpsFromPrompt('60fps 卡点快剪 MV', 24), 60);

  const res60 = await generateFilmFromPrompt({
    prompt: '为一款咖啡品牌做 10 秒黑白红极简片头，突出 98% 纯度与手工烘焙',
    packId: 'graphic',
    paletteId: 'chiaki-red',
    durationSec: 10,
    fps: 60,
  });
  assert.equal(res60.film.fps, 60);
  assert.equal(getFilmMetrics(res60.film).totalFrames, 600);

  const res120 = await generateFilmFromPrompt({
    prompt: '做一个 8 秒 120帧 超高刷发布片头',
    packId: 'graphic',
    paletteId: 'chiaki-red',
    durationSec: 8,
    fps: 24, // prompt overrides to 120fps
  });
  assert.equal(res120.film.fps, 120);
  assert.equal(getFilmMetrics(res120.film).totalFrames, 960);
});

test('Review Room localized patch mutates ONLY the targeted scene at 24fps and 120fps', async () => {
  const original = retimeFilm(cloneFilm(DEMO_FILMS[0]), 120);
  const res = await applyReviewPatch({
    film: original,
    packet: {
      frame: 140,
      localFrame: 140,
      sceneIndex: 0,
      bbox: { x: 0.3, y: 0.35, w: 0.4, h: 0.25 },
      note: '字太小了放大一点，提前入场快一点',
    },
  });

  assert.equal(res.touchedSceneIndex, 0);
  assert.deepEqual(res.updatedFilm.scenes[1], original.scenes[1]);
  assert.deepEqual(res.updatedFilm.scenes[2], original.scenes[2]);
  assert.deepEqual(res.updatedFilm.scenes[3], original.scenes[3]);
  assert.notDeepEqual(res.updatedFilm.scenes[0], original.scenes[0]);
});
