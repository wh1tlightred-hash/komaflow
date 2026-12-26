/**
 * 24fps Deterministic Multi-Track Timeline UI:
 * - Segment render status strip (Green = 渲好, Yellow = 改过重渲中, Red = 未渲)
 * - Scene blocks with transition tags and click selection
 * - Audio waveform canvas + beat markers synced to frame positions
 * - Interactive scrubbing playhead
 */
import { clamp } from '../engine/curves.js';
import { getFilmMetrics } from '../engine/renderer.js';

export class TimelineView {
  constructor(rootEl, { onSeek, onSelectScene }) {
    this.root = rootEl;
    this.onSeek = onSeek;
    this.onSelectScene = onSelectScene;
    this.dragging = false;
    this.totalFrames = 1;

    this.statusBar = rootEl.querySelector('#tl-status-bar');
    this.scenesTrack = rootEl.querySelector('#tl-scenes-track');
    this.waveCanvas = rootEl.querySelector('#tl-waveform-canvas');
    this.playhead = rootEl.querySelector('#tl-playhead');
    this.trackArea = rootEl.querySelector('#tl-track-area');
    this.ruler = rootEl.querySelector('#tl-ruler');

    this._bindScrub();
  }

  _bindScrub() {
    const seekFromEvent = (e) => {
      const rect = this.trackArea.getBoundingClientRect();
      const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width));
      const targetFrame = Math.min(this.totalFrames - 1, Math.floor(ratio * this.totalFrames));
      if (this.onSeek) this.onSeek(targetFrame);
    };

    this.trackArea.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.tl-scene-select-btn')) return;
      this.dragging = true;
      seekFromEvent(e);
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      seekFromEvent(e);
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });
  }

  render(film, { currentFrame, selectedSceneIndex, sceneStates = [], waveform = [], beatFrames = [] }) {
    const metrics = getFilmMetrics(film);
    this.totalFrames = metrics.totalFrames;

    // 1. Timecode ruler ticks
    const tickCount = Math.min(12, Math.max(4, Math.ceil(metrics.durationSec)));
    let rulerHtml = '';
    for (let i = 0; i <= tickCount; i++) {
      const pct = (i / tickCount) * 100;
      const frame = Math.round((i / tickCount) * metrics.totalFrames);
      const sec = (frame / metrics.fps).toFixed(1);
      rulerHtml += `<span class="tl-tick" style="left:${pct}%">${sec}s</span>`;
    }
    this.ruler.innerHTML = rulerHtml;

    // 2. Chiaki Render Status Strip (Green / Yellow / Red)
    this.statusBar.innerHTML = metrics.ranges
      .map((r) => {
        const state = sceneStates[r.index] || 'clean'; // clean | dirty | pending
        const w = (r.duration / metrics.totalFrames) * 100;
        const label = state === 'clean' ? '已渲' : state === 'dirty' ? '重渲中' : '未渲';
        return `<div class="tl-status-seg state-${state}" style="width:${w}%" title="${r.scene.name} · ${label}"></div>`;
      })
      .join('');

    // 3. Scene blocks
    this.scenesTrack.innerHTML = metrics.ranges
      .map((r) => {
        const w = (r.duration / metrics.totalFrames) * 100;
        const active = r.index === selectedSceneIndex ? ' is-selected' : '';
        const trans = r.scene.transition && r.scene.transition !== 'cut' ? `<span class="tl-trans-tag">${r.scene.transition}</span>` : '';
        return `
          <div class="tl-scene-block${active}" style="width:${w}%" data-scene-idx="${r.index}">
            <div class="tl-scene-head">
              <span class="tl-scene-name">${escapeHtml(r.scene.name || `Shot ${r.index + 1}`)}</span>
              ${trans}
            </div>
            <div class="tl-scene-meta">F${r.startFrame}–${r.endFrame - 1} · ${r.duration}f · ${(r.scene.elements || []).length} 层</div>
          </div>
        `;
      })
      .join('');

    this.scenesTrack.querySelectorAll('.tl-scene-block').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.sceneIdx);
        if (this.onSelectScene) this.onSelectScene(idx);
      });
    });

    // 4. Waveform & Beat markers canvas
    this._renderWaveform(waveform, beatFrames, metrics.totalFrames);

    // 5. Playhead position
    this.updatePlayhead(currentFrame, metrics.totalFrames);
  }

  updatePlayhead(currentFrame, totalFrames = this.totalFrames) {
    const pct = clamp(currentFrame / Math.max(1, totalFrames - 1)) * 100;
    this.playhead.style.left = `${pct}%`;
  }

  _renderWaveform(waveform, beatFrames, totalFrames) {
    const canvas = this.waveCanvas;
    const parent = canvas.parentElement || canvas;
    const rect = parent.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(300, Math.floor(rect.width || 800));
    const h = Math.max(36, Math.min(80, Math.floor(rect.height || 48)));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Centerline
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, h / 2, w, 1);

    // Waveform bars
    if (waveform && waveform.length > 0) {
      const barW = Math.max(2, w / waveform.length - 1.5);
      ctx.fillStyle = 'rgba(245, 243, 238, 0.42)';
      waveform.forEach((amp, i) => {
        const x = (i / waveform.length) * w;
        const bh = Math.max(3, amp * (h - 10));
        ctx.fillRect(x, (h - bh) / 2, barW, bh);
      });
    }

    // Beat markers (Chiaki red ticks)
    if (Array.isArray(beatFrames)) {
      ctx.fillStyle = '#E5392E';
      beatFrames.forEach((bf) => {
        const x = (bf / Math.max(1, totalFrames)) * w;
        ctx.fillRect(x, 0, 1.5, 8);
        ctx.fillRect(x, h - 8, 1.5, 8);
      });
    }
    ctx.restore();
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
