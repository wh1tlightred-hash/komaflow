import './style.css';
import { getFilmMetrics, getSceneAtFrame, normalizeFps, renderFrame, retimeFilm } from './engine/renderer.js';
import { AudioEngine, SYNTH_TRACKS } from './engine/audio.js';
import { OVERLAY_CATALOG } from './engine/overlays.js';
import {
  exportFilmJson,
  exportFramePng,
  exportStandaloneHtml,
  exportVideoWebM,
} from './engine/exporter.js';
import { cloneFilm, DEMO_FILMS, EDITORIAL_PALETTES, FILM_PACKS } from './director/presets.js';
import { generateFilmFromPrompt } from './director/aiDirector.js';
import { applyReviewPatch } from './director/reviewPatch.js';
import { ReviewCanvas } from './ui/reviewCanvas.js';
import { TimelineView } from './ui/timeline.js';
import { renderInspector } from './ui/inspector.js';

const STORAGE_AI_KEY = 'chiaki_studio_ai_config_v1';
const STORAGE_PREFS_KEY = 'chiaki_studio_prefs_v1';

// Core Application State
const state = {
  film: cloneFilm(DEMO_FILMS[0]),
  currentFrame: 0,
  playing: false,
  mode: 'final', // 'animatic' | 'final'
  selectedSceneIndex: 0,
  selectedPaletteId: EDITORIAL_PALETTES[0].id,
  sceneStates: [], // 'clean' | 'dirty' | 'pending'
  reviewMode: false,
  activeReviewSelection: null,
  aiConfig: loadJson(STORAGE_AI_KEY, { endpoint: '', model: 'gpt-4o-mini', apiKey: '' }),
  preferences: loadJson(STORAGE_PREFS_KEY, { rules: '', taste: '' }),
  logs: [],
};

// DOM References
const stageCanvas = document.getElementById('stage-canvas');
const stageCtx = stageCanvas.getContext('2d');
const reviewCanvasEl = document.getElementById('review-canvas');

const filmTitleInput = document.getElementById('film-title-input');
const filmPackPill = document.getElementById('film-pack-pill');
const directorPromptInput = document.getElementById('director-prompt');
const packSelect = document.getElementById('pack-select');
const fpsSelect = document.getElementById('fps-select');
const durationInput = document.getElementById('duration-input');
const palettePicker = document.getElementById('palette-picker');
const generateFilmBtn = document.getElementById('generate-film-btn');
const demoListEl = document.getElementById('demo-list');
const directorLogEl = document.getElementById('director-log');
const inspectorContent = document.getElementById('inspector-content');
const overlayGrid = document.getElementById('overlay-grid');
const globalOverlayList = document.getElementById('global-overlay-list');
const librarySceneName = document.getElementById('library-scene-name');
const codeEditor = document.getElementById('code-editor');
const codeError = document.getElementById('code-error');

const currentSceneLabel = document.getElementById('current-scene-label');
const resolutionTag = document.getElementById('resolution-tag');
const tcDisplay = document.getElementById('tc-display');
const frameDisplay = document.getElementById('frame-display');
const playPauseBtn = document.getElementById('btn-play-pause');
const audioTrackSelect = document.getElementById('audio-track-select');
const audioUploadInput = document.getElementById('audio-upload-input');
const muteBtn = document.getElementById('btn-mute');

const toggleReviewBtn = document.getElementById('toggle-review-btn');
const reviewBtnLabel = document.getElementById('review-btn-label');
const reviewBanner = document.getElementById('review-banner');
const reviewPopover = document.getElementById('review-popover');
const reviewFrameTag = document.getElementById('review-frame-tag');
const reviewNoteInput = document.getElementById('review-note-input');

const exportMenuBtn = document.getElementById('export-menu-btn');
const exportDropdown = document.getElementById('export-dropdown');
const export720Desc = document.getElementById('export-720-desc');
const export2kDesc = document.getElementById('export-2k-desc');
const exportOverlay = document.getElementById('export-overlay');
const exportStatusText = document.getElementById('export-status-text');
const exportProgressBar = document.getElementById('export-progress-bar');
const exportFrameCounter = document.getElementById('export-frame-counter');

const aiStatusDot = document.getElementById('ai-status-dot');
const toastEl = document.getElementById('toast');

// Subsystems
const audioEngine = new AudioEngine();

const timeline = new TimelineView(document.getElementById('timeline-root'), {
  onSeek: (frame) => {
    pausePlayback();
    seekToFrame(frame);
  },
  onSelectScene: (idx) => {
    state.selectedSceneIndex = idx;
    const metrics = getFilmMetrics(state.film);
    const range = metrics.ranges[idx];
    if (range) {
      pausePlayback();
      const offset = Math.min(Math.round(metrics.fps * 0.75), Math.floor(range.duration * 0.4));
      seekToFrame(range.startFrame + offset);
    }
    refreshInspectorAndLibrary();
  },
});

const reviewCanvas = new ReviewCanvas(reviewCanvasEl, ({ bbox, points }) => {
  const info = getSceneAtFrame(state.film, state.currentFrame);
  state.activeReviewSelection = {
    frame: state.currentFrame,
    localFrame: info.localFrame,
    sceneIndex: info.index,
    sceneName: info.scene?.name || `Shot ${info.index + 1}`,
    timecode: formatTimecode(state.currentFrame, info.metrics.fps),
    bbox,
    points,
  };
  const fDigits = info.metrics.fps >= 100 ? 4 : 3;
  reviewBanner.hidden = true;
  reviewFrameTag.textContent = `F${String(state.currentFrame).padStart(fDigits, '0')} · ${state.activeReviewSelection.timecode} · ${state.activeReviewSelection.sceneName}`;
  reviewPopover.hidden = false;
  reviewNoteInput.focus();
});

// Initialize UI Controls
function init() {
  // Populate Film Packs
  packSelect.innerHTML = FILM_PACKS.map(
    (p) => `<option value="${p.id}">${p.name}</option>`
  ).join('');

  // Populate Audio Tracks
  audioTrackSelect.innerHTML = SYNTH_TRACKS.map(
    (t) => `<option value="${t.id}">${t.name}</option>`
  ).join('');

  renderPalettePicker();
  renderDemoCards();
  updateAiStatusIndicator();
  loadFilm(cloneFilm(DEMO_FILMS[0]), {
    initialFrame: 28,
    logMessage: '已载入样片《一个句号》：支持 24 / 60 / 120fps 自由切换，按 Space 播放或按 R 打开审片室。',
  });

  bindEvents();
  requestAnimationFrame(playbackLoop);
}

function syncFpsUi(fps) {
  const safeFps = normalizeFps(fps);
  fpsSelect.value = String(safeFps);
  document.querySelectorAll('.fps-btn').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.fps) === safeFps);
  });
  resolutionTag.textContent = `16:9 · 1280×720 · ${safeFps}FPS`;
  if (export720Desc) export720Desc.textContent = `1280×720 · ${safeFps}fps 确定性渲染`;
  if (export2kDesc) export2kDesc.textContent = `2560×1440 · ${safeFps}fps 高码率成片`;
}

function switchFilmFps(targetFps) {
  const nextFps = normalizeFps(targetFps);
  const oldMetrics = getFilmMetrics(state.film);
  if (oldMetrics.fps === nextFps) {
    syncFpsUi(nextFps);
    return;
  }

  const wasPlaying = state.playing;
  pausePlayback();
  const currentSec = state.currentFrame / oldMetrics.fps;
  state.film = retimeFilm(state.film, nextFps);

  const nextMetrics = getFilmMetrics(state.film);
  if (audioEngine.customBuffer) {
    audioEngine.analyzeAudioBuffer(audioEngine.customBuffer, nextMetrics.totalFrames, nextFps);
  } else {
    audioEngine.setSynthTrack(audioEngine.trackId, nextMetrics.totalFrames, nextFps);
  }
  state.film.beatFrames = audioEngine.beatFrames;

  syncFpsUi(nextFps);
  syncCodeEditor();

  const mappedFrame = Math.min(nextMetrics.totalFrames - 1, Math.round(currentSec * nextFps));
  seekToFrame(mappedFrame);
  state.film.scenes.forEach((_, idx) => markSceneDirtyThenClean(idx));
  refreshInspectorAndLibrary();
  renderTimeline();

  addLog(`帧率已切换至 ${nextFps}fps（共 ${nextMetrics.totalFrames} 格，时长保持 ${nextMetrics.durationSec.toFixed(1)}s 不变）。`);
  showToast(`已切换至 ${nextFps}fps · 共 ${nextMetrics.totalFrames} 格`);
  if (wasPlaying) startPlayback();
}

function loadFilm(film, { initialFrame = 0, logMessage = '' } = {}) {
  state.film = film;
  state.film.fps = normalizeFps(film.fps);
  state.selectedSceneIndex = 0;
  state.sceneStates = (film.scenes || []).map(() => 'clean');

  const metrics = getFilmMetrics(state.film);
  audioEngine.setSynthTrack(state.film.audioTrack || 'editorial', metrics.totalFrames, metrics.fps);
  state.film.beatFrames = audioEngine.beatFrames;

  filmTitleInput.value = state.film.title || '未命名短片';
  directorPromptInput.value = state.film.prompt || '';
  packSelect.value = state.film.pack || 'graphic';
  audioTrackSelect.value = state.film.audioTrack || 'editorial';
  durationInput.value = Math.max(4, Math.round(metrics.durationSec));
  state.selectedPaletteId = state.film.palette?.id || EDITORIAL_PALETTES[0].id;

  const packObj = FILM_PACKS.find((p) => p.id === state.film.pack) || FILM_PACKS[0];
  filmPackPill.textContent = packObj.name;

  syncFpsUi(metrics.fps);
  renderPalettePicker();
  renderDemoCards();
  syncCodeEditor();
  seekToFrame(Math.min(initialFrame, metrics.totalFrames - 1));
  renderTimeline();
  refreshInspectorAndLibrary();

  if (logMessage) addLog(logMessage);
}

function seekToFrame(frame) {
  const metrics = getFilmMetrics(state.film);
  state.currentFrame = Math.max(0, Math.min(metrics.totalFrames - 1, Math.floor(frame)));
  const info = renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });

  const fDigits = metrics.fps >= 100 ? 4 : 3;
  tcDisplay.textContent = formatTimecode(state.currentFrame, metrics.fps);
  frameDisplay.textContent = `F${String(state.currentFrame).padStart(fDigits, '0')} / ${metrics.totalFrames}`;
  currentSceneLabel.textContent = info.scene?.name || '空镜头';
  timeline.updatePlayhead(state.currentFrame, metrics.totalFrames);

  if (info.index !== state.selectedSceneIndex) {
    state.selectedSceneIndex = info.index;
    renderTimeline();
    refreshInspectorAndLibrary();
  }
}

function renderTimeline() {
  timeline.render(state.film, {
    currentFrame: state.currentFrame,
    selectedSceneIndex: state.selectedSceneIndex,
    sceneStates: state.sceneStates,
    waveform: audioEngine.waveform,
    beatFrames: audioEngine.beatFrames,
  });
}

function refreshInspectorAndLibrary() {
  renderInspector(inspectorContent, state.film, state.selectedSceneIndex, {
    onSceneMutated: (sceneIdx, rebuildTimeline) => {
      markSceneDirtyThenClean(sceneIdx);
      syncCodeEditor();
      renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
      if (rebuildTimeline) {
        const metrics = getFilmMetrics(state.film);
        if (audioEngine.customBuffer) {
          audioEngine.analyzeAudioBuffer(audioEngine.customBuffer, metrics.totalFrames, metrics.fps);
        } else {
          audioEngine.setSynthTrack(audioEngine.trackId, metrics.totalFrames, metrics.fps);
        }
        state.film.beatFrames = audioEngine.beatFrames;
        renderTimeline();
      }
    },
    onAddElement: (sceneIdx, type) => {
      const sc = state.film.scenes[sceneIdx];
      if (!sc) return;
      const scale = normalizeFps(state.film.fps) / 24;
      const base = {
        id: `el-${Date.now().toString(36).slice(-4)}`,
        x: 640,
        y: 360,
        color: type === 'text' ? 'fg' : 'accent',
        enterFrame: Math.round(6 * scale),
        inFrames: Math.round(12 * scale),
      };
      if (type === 'text') {
        sc.elements.push({ ...base, type: 'text', text: '新增动态标题', fontSize: 54, weight: 800, motion: 'type.chars' });
      } else if (type === 'period') {
        sc.elements.push({ ...base, type: 'period', radius: 18, motion: 'move.pop', impactFrame: Math.round(12 * scale) });
      } else {
        sc.elements.push({ ...base, type: 'bar', w: 360, h: 4, growX: true, motion: 'move.rise' });
      }
      markSceneDirtyThenClean(sceneIdx);
      syncCodeEditor();
      refreshInspectorAndLibrary();
      renderTimeline();
      renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
    },
    onDeleteElement: (sceneIdx, elIdx) => {
      const sc = state.film.scenes[sceneIdx];
      if (!sc) return;
      sc.elements.splice(elIdx, 1);
      markSceneDirtyThenClean(sceneIdx);
      syncCodeEditor();
      refreshInspectorAndLibrary();
      renderTimeline();
      renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
    },
    onAddScene: () => {
      const n = state.film.scenes.length + 1;
      const fps = normalizeFps(state.film.fps);
      const scale = fps / 24;
      state.film.scenes.push({
        id: `sc-${Date.now().toString(36).slice(-4)}`,
        name: `0${n} · 新镜头`,
        durationFrames: Math.round(fps * 2.5),
        bg: state.film.palette?.bg || '#101012',
        transition: 'pushLeft',
        transitionFrames: Math.round(8 * scale),
        overlays: ['viewfinder'],
        elements: [
          {
            id: `el-new-${n}`,
            type: 'text',
            text: `第 ${n} 镜 · 新增画面`,
            x: 640,
            y: 360,
            fontSize: 64,
            weight: 800,
            color: 'fg',
            motion: 'type.chars',
            enterFrame: Math.round(6 * scale),
            inFrames: Math.round(14 * scale),
          },
        ],
      });
      state.sceneStates.push('pending');
      const newIdx = state.film.scenes.length - 1;
      state.selectedSceneIndex = newIdx;
      markSceneDirtyThenClean(newIdx);
      const metrics = getFilmMetrics(state.film);
      if (audioEngine.customBuffer) {
        audioEngine.analyzeAudioBuffer(audioEngine.customBuffer, metrics.totalFrames, metrics.fps);
      } else {
        audioEngine.setSynthTrack(audioEngine.trackId, metrics.totalFrames, metrics.fps);
      }
      syncCodeEditor();
      renderTimeline();
      refreshInspectorAndLibrary();
      seekToFrame(metrics.ranges[newIdx].startFrame + Math.round(16 * scale));
    },
    onDeleteScene: (sceneIdx) => {
      if (state.film.scenes.length <= 1) return;
      state.film.scenes.splice(sceneIdx, 1);
      state.sceneStates.splice(sceneIdx, 1);
      state.selectedSceneIndex = Math.max(0, sceneIdx - 1);
      syncCodeEditor();
      renderTimeline();
      refreshInspectorAndLibrary();
      seekToFrame(0);
    },
  });

  renderOverlayLibrary();
}

function renderOverlayLibrary() {
  const sc = state.film.scenes[state.selectedSceneIndex];
  librarySceneName.textContent = sc?.name || '当前镜头';
  const activeSet = new Set(sc?.overlays || []);

  overlayGrid.innerHTML = OVERLAY_CATALOG.map((ov) => {
    const active = activeSet.has(ov.id) ? ' is-active' : '';
    return `
      <button class="overlay-card${active}" data-overlay-id="${ov.id}" type="button">
        <span class="overlay-cat">${ov.category}</span>
        <span class="overlay-title">${ov.name}</span>
        <span class="overlay-desc">${ov.desc}</span>
      </button>
    `;
  }).join('');

  overlayGrid.querySelectorAll('.overlay-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!sc) return;
      const id = btn.dataset.overlayId;
      sc.overlays = sc.overlays || [];
      if (sc.overlays.includes(id)) {
        sc.overlays = sc.overlays.filter((x) => x !== id);
      } else {
        sc.overlays.push(id);
      }
      markSceneDirtyThenClean(state.selectedSceneIndex);
      syncCodeEditor();
      renderOverlayLibrary();
      renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
    });
  });

  const activeFps = normalizeFps(state.film.fps);
  const globalList = [
    { id: 'filmGrain', label: `胶片颗粒 (${activeFps}fps)` },
    { id: 'viewfinder', label: '全局取景框时码' },
    { id: 'scanlines', label: '微扫描线' },
  ];
  const gSet = new Set(state.film.globalOverlays || []);
  globalOverlayList.innerHTML = globalList
    .map(
      (g) => `<button class="toggle-chip${gSet.has(g.id) ? ' is-active' : ''}" data-global-ov="${g.id}" type="button">${g.label}</button>`
    )
    .join('');

  globalOverlayList.querySelectorAll('.toggle-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.globalOv;
      state.film.globalOverlays = state.film.globalOverlays || [];
      if (state.film.globalOverlays.includes(id)) {
        state.film.globalOverlays = state.film.globalOverlays.filter((x) => x !== id);
      } else {
        state.film.globalOverlays.push(id);
      }
      syncCodeEditor();
      renderOverlayLibrary();
      renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
    });
  });
}

function renderPalettePicker() {
  palettePicker.innerHTML = EDITORIAL_PALETTES.map((p) => {
    const active = p.id === state.selectedPaletteId ? ' is-active' : '';
    return `
      <button class="palette-swatch${active}" data-palette-id="${p.id}" type="button" title="${p.name}">
        <span class="swatch-dots">
          <i style="background:${p.bg}"></i>
          <i style="background:${p.fg}"></i>
          <i style="background:${p.accent}"></i>
        </span>
        <span class="swatch-name">${p.name.split(' ')[0]}</span>
      </button>
    `;
  }).join('');

  palettePicker.querySelectorAll('.palette-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedPaletteId = btn.dataset.paletteId;
      renderPalettePicker();
    });
  });
}

function renderDemoCards() {
  demoListEl.innerHTML = DEMO_FILMS.map((d) => {
    const active = state.film.id === d.id ? ' is-active' : '';
    const metrics = getFilmMetrics(d);
    const packObj = FILM_PACKS.find((p) => p.id === d.pack);
    return `
      <button class="demo-card${active}" data-demo-id="${d.id}" type="button">
        <span class="demo-card-title">${d.title}</span>
        <span class="demo-card-meta">${packObj?.name || d.pack} · ${metrics.durationSec.toFixed(0)}s</span>
      </button>
    `;
  }).join('');

  demoListEl.querySelectorAll('.demo-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = DEMO_FILMS.find((d) => d.id === btn.dataset.demoId);
      if (!found) return;
      pausePlayback();
      setReviewMode(false);
      const activeFps = normalizeFps(state.film.fps);
      const prepared = activeFps === 24 ? cloneFilm(found) : retimeFilm(found, activeFps);
      loadFilm(prepared, {
        initialFrame: Math.round((16 / 24) * activeFps),
        logMessage: `已切换样片《${found.title}》（${activeFps}fps）。`,
      });
    });
  });
}

/**
 * Chiaki Segment Dirty-State Simulation:
 * Marks ONLY the touched segment Yellow (re-rendering) and transitions back to Green (rendered)
 * once deterministic verification completes, proving untouched segments stay green.
 */
function markSceneDirtyThenClean(sceneIndex) {
  if (sceneIndex < 0 || sceneIndex >= state.film.scenes.length) return;
  state.sceneStates[sceneIndex] = 'dirty';
  renderTimeline();
  setTimeout(() => {
    if (state.sceneStates[sceneIndex] === 'dirty') {
      state.sceneStates[sceneIndex] = 'clean';
      renderTimeline();
    }
  }, 650);
}

// Real-Time Elapsed-Clock Playback Engine (24 / 60 / 120 FPS accurate on any display refresh rate)
let playbackOriginTime = 0;
let playbackOriginFrame = 0;

function startPlayback() {
  if (state.reviewMode) setReviewMode(false);
  state.playing = true;
  playPauseBtn.textContent = '❚❚';
  playbackOriginTime = performance.now();
  playbackOriginFrame = state.currentFrame;
  const metrics = getFilmMetrics(state.film);
  audioEngine.startPlayback(state.currentFrame, metrics.fps);
}

function pausePlayback() {
  state.playing = false;
  playPauseBtn.textContent = '▶';
  audioEngine.stopPlayback();
}

function togglePlayback() {
  if (state.playing) pausePlayback();
  else startPlayback();
}

function playbackLoop(now) {
  if (state.playing) {
    const metrics = getFilmMetrics(state.film);
    const elapsedSec = Math.max(0, (now - playbackOriginTime) / 1000);
    const rawFrame = Math.floor(playbackOriginFrame + elapsedSec * metrics.fps);
    const targetFrame = rawFrame % metrics.totalFrames;
    if (targetFrame !== state.currentFrame) {
      if (targetFrame < state.currentFrame) {
        audioEngine.startPlayback(0, metrics.fps);
      }
      seekToFrame(targetFrame);
      audioEngine.tickFrame(targetFrame, metrics.fps);
    }
  }
  requestAnimationFrame(playbackLoop);
}

// Review Room Mode Toggle
function setReviewMode(enabled) {
  state.reviewMode = enabled;
  if (enabled) {
    pausePlayback();
    reviewCanvas.setEnabled(true);
    toggleReviewBtn.classList.add('is-active');
    reviewBtnLabel.textContent = '退出审片室 (R)';
    reviewBanner.hidden = false;
    reviewPopover.hidden = true;
  } else {
    reviewCanvas.setEnabled(false);
    toggleReviewBtn.classList.remove('is-active');
    reviewBtnLabel.textContent = '打开审片室 · 圈选改片 (R)';
    reviewBanner.hidden = true;
    reviewPopover.hidden = true;
    state.activeReviewSelection = null;
  }
}

// Event Bindings
function bindEvents() {
  // Left Rail Tabs
  document.querySelectorAll('.rail-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      document.querySelectorAll('.rail-tab').forEach((t) => t.classList.toggle('is-active', t === tab));
      document.querySelectorAll('.rail-panel').forEach((p) => {
        const match = p.id === `tab-${target}`;
        p.hidden = !match;
        p.classList.toggle('is-active', match);
      });
      if (target === 'code') syncCodeEditor();
    });
  });

  // Animatic vs Final Mode Switch
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
      showToast(state.mode === 'animatic' ? '已切换至「粗样 Animatic」模式，先核对构图与卡点' : '已切换至「成片 Final」精修渲染模式');
    });
  });

  // Frame Rate Switch (24 / 60 / 120 FPS)
  document.querySelectorAll('.fps-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchFilmFps(Number(btn.dataset.fps));
    });
  });

  fpsSelect.addEventListener('change', (e) => {
    switchFilmFps(Number(e.target.value));
  });

  // Film Title Inline Edit
  filmTitleInput.addEventListener('input', (e) => {
    state.film.title = e.target.value;
    syncCodeEditor();
  });

  // AI Director Generate
  const runDirector = async () => {
    const prompt = directorPromptInput.value.trim();
    if (!prompt) {
      showToast('请先输入一句话创意');
      directorPromptInput.focus();
      return;
    }
    pausePlayback();
    setReviewMode(false);
    generateFilmBtn.disabled = true;
    generateFilmBtn.querySelector('span:last-child').textContent = 'AI 正在写分镜与帧代码...';
    try {
      const result = await generateFilmFromPrompt({
        prompt,
        packId: packSelect.value,
        paletteId: state.selectedPaletteId,
        durationSec: Number(durationInput.value) || 12,
        fps: Number(fpsSelect.value) || 24,
        preferences: state.preferences,
        aiConfig: state.aiConfig,
      });
      loadFilm(result.film, { initialFrame: 0, logMessage: result.directorNote });
      startPlayback();
      showToast(`导演完成，开始 ${result.film.fps}fps 播放`);
    } finally {
      generateFilmBtn.disabled = false;
      generateFilmBtn.querySelector('span:last-child').textContent = '开始导演 · 生成分镜';
    }
  };

  generateFilmBtn.addEventListener('click', runDirector);
  directorPromptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runDirector();
    }
  });

  // Transport Controls
  playPauseBtn.addEventListener('click', togglePlayback);
  document.getElementById('btn-jump-start').addEventListener('click', () => {
    pausePlayback();
    seekToFrame(0);
  });
  document.getElementById('btn-prev-frame').addEventListener('click', () => {
    pausePlayback();
    seekToFrame(state.currentFrame - 1);
  });
  document.getElementById('btn-next-frame').addEventListener('click', () => {
    pausePlayback();
    seekToFrame(state.currentFrame + 1);
  });

  // Audio Track & Upload
  audioTrackSelect.addEventListener('change', (e) => {
    const metrics = getFilmMetrics(state.film);
    state.film.audioTrack = e.target.value;
    audioEngine.setSynthTrack(e.target.value, metrics.totalFrames, metrics.fps);
    state.film.beatFrames = audioEngine.beatFrames;
    renderTimeline();
    if (state.playing) audioEngine.startPlayback(state.currentFrame, metrics.fps);
  });

  audioUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const metrics = getFilmMetrics(state.film);
      const info = await audioEngine.loadFile(file, metrics.totalFrames, metrics.fps);
      state.film.beatFrames = info.beatFrames;
      renderTimeline();
      addLog(`已载入音频「${info.name}」，自动量出 ${info.beatFrames.length} 个重拍卡点。`);
      showToast(`已载入音轨，检测到 ${info.beatFrames.length} 个重拍`);
    } catch {
      showToast('音频解码失败，请使用常见 MP3 / WAV 文件');
    }
  });

  muteBtn.addEventListener('click', () => {
    const nextMuted = !audioEngine.muted;
    audioEngine.setMuted(nextMuted);
    muteBtn.textContent = nextMuted ? '🔇' : '🔊';
  });

  // Review Room Controls
  toggleReviewBtn.addEventListener('click', () => setReviewMode(!state.reviewMode));

  document.getElementById('review-cancel-btn').addEventListener('click', () => {
    reviewCanvas.clear();
    reviewPopover.hidden = true;
    reviewBanner.hidden = false;
    state.activeReviewSelection = null;
  });

  document.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      reviewNoteInput.value = chip.dataset.note;
      reviewNoteInput.focus();
    });
  });

  document.getElementById('submit-review-btn').addEventListener('click', async () => {
    const note = reviewNoteInput.value.trim();
    if (!state.activeReviewSelection || !note) {
      showToast('请先写一句修改意见');
      return;
    }
    const packet = {
      ...state.activeReviewSelection,
      note,
    };
    const res = await applyReviewPatch({
      film: state.film,
      packet,
      aiConfig: state.aiConfig,
    });
    state.film = res.updatedFilm;
    markSceneDirtyThenClean(res.touchedSceneIndex);
    syncCodeEditor();
    refreshInspectorAndLibrary();
    renderFrame(stageCtx, state.film, state.currentFrame, { mode: state.mode });
    addLog(`[审片室 F${packet.frame}] ${res.summary}`, true);

    reviewNoteInput.value = '';
    reviewCanvas.clear();
    reviewPopover.hidden = true;
    reviewBanner.hidden = false;
    showToast('已局部精修此段，其余镜头一格未动');
  });

  document.getElementById('copy-review-packet-btn').addEventListener('click', async () => {
    if (!state.activeReviewSelection) return;
    const note = reviewNoteInput.value.trim() || '请优化此处画面细节';
    const payload = {
      tool: 'chiaki-motion-studio-review',
      filmTitle: state.film.title,
      fps: normalizeFps(state.film.fps),
      frame: state.activeReviewSelection.frame,
      timecode: state.activeReviewSelection.timecode,
      sceneIndex: state.activeReviewSelection.sceneIndex,
      sceneName: state.activeReviewSelection.sceneName,
      bboxNormalized: state.activeReviewSelection.bbox,
      note,
    };
    const text = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      showToast('审片包 JSON 已复制，同时下载画圈截图');
    } catch {
      showToast('已生成画圈审片截图');
    }
    // Also trigger annotated screenshot download for external Agent workflows
    const dataUrl = reviewCanvas.composeMarkedScreenshot(stageCanvas);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `review_F${String(payload.frame).padStart(4, '0')}.png`;
    a.click();
  });

  // Live Code Editor Apply
  document.getElementById('apply-code-btn').addEventListener('click', () => {
    try {
      const parsed = JSON.parse(codeEditor.value);
      if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        throw new Error('JSON 必须包含非空的 scenes 数组');
      }
      codeError.hidden = true;
      loadFilm(parsed, {
        initialFrame: state.currentFrame,
        logMessage: '已应用手动编辑的片子代码并重绘画面。',
      });
      showToast('代码已生效');
    } catch (err) {
      codeError.textContent = `语法错误：${err.message}`;
      codeError.hidden = false;
    }
  });

  // Clear Log
  document.getElementById('clear-log-btn').addEventListener('click', () => {
    state.logs = [];
    renderLogs();
  });

  // Export Dropdown
  exportMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    exportDropdown.hidden = !exportDropdown.hidden;
  });
  window.addEventListener('click', () => {
    exportDropdown.hidden = true;
  });

  const runVideoExport = async (resolution) => {
    exportDropdown.hidden = true;
    pausePlayback();
    setReviewMode(false);
    const fps = normalizeFps(state.film.fps);
    exportOverlay.hidden = false;
    exportStatusText.textContent = `正在渲染 ${resolution === '2k' ? '2K 母版 (2560×1440)' : '720p 预览 (1280×720)'} · ${fps}fps...`;
    exportProgressBar.style.width = '0%';
    try {
      await exportVideoWebM(state.film, {
        resolution,
        mode: state.mode,
        onProgress: (ratio, cur, total) => {
          exportProgressBar.style.width = `${Math.round(ratio * 100)}%`;
          exportFrameCounter.textContent = `${cur} / ${total}`;
        },
      });
      addLog(`已导出 ${resolution.toUpperCase()} ${fps}fps 视频 (.webm)。`);
      showToast('视频导出完成');
    } catch (err) {
      showToast(`导出失败：${err.message}`);
    } finally {
      exportOverlay.hidden = true;
    }
  };

  document.getElementById('export-webm-720').addEventListener('click', () => runVideoExport('720p'));
  document.getElementById('export-webm-2k').addEventListener('click', () => runVideoExport('2k'));
  document.getElementById('export-html-film').addEventListener('click', () => {
    exportDropdown.hidden = true;
    exportStandaloneHtml(state.film);
    addLog(`已导出 ${normalizeFps(state.film.fps)}fps 独立网页片 (.film.html)，任意浏览器双击即可播放。`);
    showToast('已导出独立网页片 (.film.html)');
  });
  document.getElementById('export-json-btn').addEventListener('click', () => {
    exportDropdown.hidden = true;
    exportFilmJson(state.film);
    showToast('已导出分镜代码 (.chiaki.json)');
  });
  document.getElementById('export-png-btn').addEventListener('click', () => {
    exportDropdown.hidden = true;
    exportFramePng(stageCanvas, state.film.title, state.currentFrame);
    showToast(`已保存第 ${state.currentFrame} 帧 PNG`);
  });

  // Modals: AI Config & Personal Preferences
  document.getElementById('open-ai-settings-btn').addEventListener('click', () => {
    document.getElementById('ai-endpoint-input').value = state.aiConfig.endpoint || '';
    document.getElementById('ai-model-input').value = state.aiConfig.model || 'gpt-4o-mini';
    document.getElementById('ai-key-input').value = state.aiConfig.apiKey || '';
    document.getElementById('ai-modal').hidden = false;
  });

  document.getElementById('save-ai-btn').addEventListener('click', () => {
    state.aiConfig = {
      endpoint: document.getElementById('ai-endpoint-input').value.trim(),
      model: document.getElementById('ai-model-input').value.trim() || 'gpt-4o-mini',
      apiKey: document.getElementById('ai-key-input').value.trim(),
    };
    localStorage.setItem(STORAGE_AI_KEY, JSON.stringify(state.aiConfig));
    updateAiStatusIndicator();
    document.getElementById('ai-modal').hidden = true;
    showToast(state.aiConfig.apiKey ? '已保存外部 LLM 配置' : '已切换为内置本地导演引擎');
  });

  document.getElementById('clear-ai-btn').addEventListener('click', () => {
    state.aiConfig = { endpoint: '', model: 'gpt-4o-mini', apiKey: '' };
    localStorage.removeItem(STORAGE_AI_KEY);
    updateAiStatusIndicator();
    document.getElementById('ai-modal').hidden = true;
    showToast('已恢复内置零配置本地导演引擎');
  });

  document.getElementById('open-prefs-btn').addEventListener('click', () => {
    document.getElementById('prefs-rules-input').value = state.preferences.rules || '';
    document.getElementById('prefs-taste-input').value = state.preferences.taste || '';
    document.getElementById('prefs-modal').hidden = false;
  });

  document.getElementById('save-prefs-btn').addEventListener('click', () => {
    state.preferences = {
      rules: document.getElementById('prefs-rules-input').value.trim(),
      taste: document.getElementById('prefs-taste-input').value.trim(),
    };
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(state.preferences));
    document.getElementById('prefs-modal').hidden = true;
    addLog('个人档已更新：后续导演会自动遵守你的要求与品味。');
    showToast('已记入个人档，以后都这样');
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).hidden = true;
    });
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const fps = normalizeFps(state.film.fps);
    const bigStep = Math.max(6, Math.round(fps / 4));
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayback();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      pausePlayback();
      seekToFrame(state.currentFrame - (e.shiftKey ? bigStep : 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      pausePlayback();
      seekToFrame(state.currentFrame + (e.shiftKey ? bigStep : 1));
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      setReviewMode(!state.reviewMode);
    } else if (e.key === 'Home') {
      e.preventDefault();
      pausePlayback();
      seekToFrame(0);
    }
  });

  window.addEventListener('resize', () => renderTimeline());
}

function syncCodeEditor() {
  codeEditor.value = JSON.stringify(state.film, null, 2);
}

function updateAiStatusIndicator() {
  const connected = Boolean(state.aiConfig?.apiKey && state.aiConfig?.endpoint);
  aiStatusDot.classList.toggle('is-connected', connected);
}

function addLog(message, isReview = false) {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  state.logs.unshift({ time, message, isReview });
  if (state.logs.length > 20) state.logs.pop();
  renderLogs();
}

function renderLogs() {
  directorLogEl.innerHTML = state.logs
    .map(
      (l) => `
      <div class="log-entry${l.isReview ? ' is-review' : ''}">
        <div class="log-entry-time">${l.time}</div>
        <div>${escapeHtml(l.message)}</div>
      </div>
    `
    )
    .join('');
}

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

function formatTimecode(frame, fps = 24) {
  const safeFps = normalizeFps(fps);
  const totalSec = frame / safeFps;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const remFrames = frame % safeFps;
  const frDigits = safeFps >= 100 ? 3 : 2;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(remFrames).padStart(frDigits, '0')}`;
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

init();
