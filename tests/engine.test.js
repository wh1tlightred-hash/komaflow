import test from 'node:test';
import assert from 'node:assert/strict';

import { CURVES, createRng, ease, hashSeed } from '../src/engine/curves.js';
import { evaluateElementMotion } from '../src/engine/primitives.js';
import { getFilmMetrics, getSceneAtFrame } from '../src/engine/renderer.js';
import { cloneFilm, DEMO_FILMS } from '../src/director/presets.js';
import { generateFilmFromPrompt } from '../src/director/aiDirector.js';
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

test('Motion primitives evaluate deterministically across frame lifecycle', () => {
  const el = { type: 'text', text: '测试', motion: 'move.rise', enterFrame: 10, inFrames: 12, exitFrame: 50, outFrames: 6 };
  assert.equal(evaluateElementMotion(el, 5, 60).visible, false);
  const midA = evaluateElementMotion(el, 22, 60);
  const midB = evaluateElementMotion(el, 22, 60);
  assert.deepEqual(midA, midB);
  assert.equal(midA.visible, true);
  assert.equal(midA.dy, 0);
  assert.equal(evaluateElementMotion(el, 55, 60).visible, false);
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

test('AI Director compiles a one-sentence prompt into a valid 24fps multi-scene film', async () => {
  const res = await generateFilmFromPrompt({
    prompt: '为一款咖啡品牌做 10 秒黑白红极简片头，突出 98% 纯度与手工烘焙',
    packId: 'graphic',
    paletteId: 'chiaki-red',
    durationSec: 10,
  });
  assert.equal(res.source, 'local');
  assert.equal(res.film.fps, 24);
  assert.equal(res.film.scenes.length, 4);
  const metrics = getFilmMetrics(res.film);
  assert.equal(metrics.totalFrames, 240);
});

test('Review Room localized patch mutates ONLY the targeted scene', async () => {
  const original = cloneFilm(DEMO_FILMS[0]);
  const res = await applyReviewPatch({
    film: original,
    packet: {
      frame: 28,
      localFrame: 28,
      sceneIndex: 0,
      bbox: { x: 0.3, y: 0.35, w: 0.4, h: 0.25 },
      note: '字太小了放大一点，改成红色',
    },
  });

  assert.equal(res.touchedSceneIndex, 0);
  // Untouched scenes must remain strictly byte-identical
  assert.deepEqual(res.updatedFilm.scenes[1], original.scenes[1]);
  assert.deepEqual(res.updatedFilm.scenes[2], original.scenes[2]);
  assert.deepEqual(res.updatedFilm.scenes[3], original.scenes[3]);
  // Targeted scene must reflect change
  assert.notDeepEqual(res.updatedFilm.scenes[0], original.scenes[0]);
});
