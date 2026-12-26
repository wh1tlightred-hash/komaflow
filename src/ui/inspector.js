/**
 * Scene & Element Inspector Panel:
 * Lets the user inspect and precisely tweak the selected scene's duration, transition,
 * background color, and every element's text, motion primitive, timing, and size —
 * marking ONLY the edited scene dirty -> re-rendered -> clean.
 */
import { MOTION_LIBRARY } from '../engine/primitives.js';
import { TRANSITION_TYPES } from '../engine/overlays.js';

export function renderInspector(container, film, sceneIndex, { onSceneMutated, onAddElement, onDeleteElement, onAddScene, onDeleteScene }) {
  const scene = film.scenes?.[sceneIndex];
  if (!scene) {
    container.innerHTML = `<div class="panel-block"><p class="panel-desc">请先在时间轴选择一个镜头。</p></div>`;
    return;
  }

  const fps = film.fps || 24;
  const minSceneFrames = Math.max(12, Math.round(fps * 0.5));
  const maxSceneFrames = fps * 12;
  const maxInFrames = fps * 4;

  const transitionOptions = TRANSITION_TYPES.map(
    (t) => `<option value="${t.id}"${(scene.transition || 'cut') === t.id ? ' selected' : ''}>${t.label}</option>`
  ).join('');

  const elementsHtml = (scene.elements || [])
    .map((el, elIdx) => {
      const motionOpts = MOTION_LIBRARY.map(
        (m) => `<option value="${m.id}"${el.motion === m.id ? ' selected' : ''}>${m.label}</option>`
      ).join('');
      const typeLabel = {
        text: '文字',
        period: '红点/句号',
        dot: '圆点',
        bar: '色条',
        rect: '矩形',
        ring: '圆环',
        arc: '弧线',
        badge: '标签牌',
      }[el.type] || el.type;

      return `
        <div class="el-card" data-el-idx="${elIdx}">
          <div class="el-card-head">
            <span class="el-type-tag">${typeLabel}</span>
            <span class="el-id-mono">${escapeHtml(el.id || `el-${elIdx + 1}`)}</span>
            <button class="text-btn danger-text" data-del-el="${elIdx}" type="button">删除</button>
          </div>

          ${
            el.type === 'text' || el.type === 'badge'
              ? `<label class="field">
                   <span>文案</span>
                   <input class="studio-input" data-field="text" type="text" value="${escapeAttr(el.text || '')}" />
                 </label>`
              : ''
          }

          <div class="compact-grid">
            <label class="field">
              <span>动效原语</span>
              <select class="studio-select" data-field="motion">${motionOpts}</select>
            </label>
            <label class="field">
              <span>颜色</span>
              <input class="studio-input" data-field="color" type="text" value="${escapeAttr(el.color || 'fg')}" placeholder="fg / accent / #HEX" />
            </label>
          </div>

          <div class="triple-grid">
            <label class="field">
              <span>入场格</span>
              <input class="studio-input" data-field="enterFrame" type="number" min="0" max="${scene.durationFrames}" value="${el.enterFrame ?? 0}" />
            </label>
            <label class="field">
              <span>时长格</span>
              <input class="studio-input" data-field="inFrames" type="number" min="1" max="${maxInFrames}" value="${el.inFrames ?? Math.round((fps / 24) * 12)}" />
            </label>
            ${
              el.type === 'text' || el.type === 'badge'
                ? `<label class="field">
                     <span>字号 px</span>
                     <input class="studio-input" data-field="fontSize" type="number" min="12" max="200" value="${el.fontSize ?? 64}" />
                   </label>`
                : el.radius !== undefined
                  ? `<label class="field">
                       <span>半径 px</span>
                       <input class="studio-input" data-field="radius" type="number" min="4" max="320" value="${el.radius ?? 20}" />
                     </label>`
                  : `<label class="field">
                       <span>宽度 px</span>
                       <input class="studio-input" data-field="w" type="number" min="20" max="1200" value="${el.w ?? 240}" />
                     </label>`
            }
          </div>

          ${
            el.x !== undefined && el.y !== undefined
              ? `<div class="compact-grid">
                   <label class="field">
                     <span>X (0-1280)</span>
                     <input class="studio-input" data-field="x" type="number" min="0" max="1280" value="${Math.round(el.x)}" />
                   </label>
                   <label class="field">
                     <span>Y (0-720)</span>
                     <input class="studio-input" data-field="y" type="number" min="0" max="720" value="${Math.round(el.y)}" />
                   </label>
                 </div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="panel-block">
      <div class="block-label-row">
        <span class="block-label">当前镜头属性</span>
        <div class="inline-actions">
          <button id="insp-add-scene" class="text-btn" type="button">+ 新增镜头</button>
          ${film.scenes.length > 1 ? `<button id="insp-del-scene" class="text-btn danger-text" type="button">删除镜头</button>` : ''}
        </div>
      </div>

      <label class="field">
        <span>镜头名称</span>
        <input id="insp-scene-name" class="studio-input" type="text" value="${escapeAttr(scene.name || '')}" />
      </label>

      <div class="compact-grid">
        <label class="field">
          <span>镜头时长 (格 / ${fps}fps)</span>
          <input id="insp-scene-dur" class="studio-input" type="number" min="${minSceneFrames}" max="${maxSceneFrames}" value="${scene.durationFrames || fps * 2}" />
        </label>
        <label class="field">
          <span>背景色</span>
          <input id="insp-scene-bg" class="studio-input" type="text" value="${escapeAttr(scene.bg || film.palette?.bg || '#101012')}" />
        </label>
      </div>

      <label class="field">
        <span>入场转场</span>
        <select id="insp-scene-trans" class="studio-select">${transitionOptions}</select>
      </label>
    </div>

    <div class="panel-block">
      <div class="block-label-row">
        <span class="block-label">图层元素 (${(scene.elements || []).length})</span>
        <div class="inline-actions">
          <button id="insp-add-text" class="text-btn" type="button">+ 文字</button>
          <button id="insp-add-dot" class="text-btn" type="button">+ 红点</button>
          <button id="insp-add-bar" class="text-btn" type="button">+ 线条</button>
        </div>
      </div>
      <div class="el-list">${elementsHtml || '<p class="panel-desc">暂无元素，点击右上角添加。</p>'}</div>
    </div>
  `;

  // Bind scene-level inputs
  container.querySelector('#insp-scene-name')?.addEventListener('input', (e) => {
    scene.name = e.target.value;
    onSceneMutated(sceneIndex, false);
  });
  container.querySelector('#insp-scene-dur')?.addEventListener('change', (e) => {
    scene.durationFrames = Math.max(minSceneFrames, Math.min(maxSceneFrames, Number(e.target.value) || fps * 2));
    onSceneMutated(sceneIndex, true);
  });
  container.querySelector('#insp-scene-bg')?.addEventListener('change', (e) => {
    scene.bg = e.target.value.trim() || '#101012';
    onSceneMutated(sceneIndex, true);
  });
  container.querySelector('#insp-scene-trans')?.addEventListener('change', (e) => {
    scene.transition = e.target.value;
    onSceneMutated(sceneIndex, true);
  });

  container.querySelector('#insp-add-scene')?.addEventListener('click', () => onAddScene());
  container.querySelector('#insp-del-scene')?.addEventListener('click', () => onDeleteScene(sceneIndex));
  container.querySelector('#insp-add-text')?.addEventListener('click', () => onAddElement(sceneIndex, 'text'));
  container.querySelector('#insp-add-dot')?.addEventListener('click', () => onAddElement(sceneIndex, 'period'));
  container.querySelector('#insp-add-bar')?.addEventListener('click', () => onAddElement(sceneIndex, 'bar'));

  // Bind element-level inputs
  container.querySelectorAll('.el-card').forEach((card) => {
    const idx = Number(card.dataset.elIdx);
    const el = scene.elements[idx];
    if (!el) return;

    card.querySelectorAll('[data-field]').forEach((input) => {
      const field = input.dataset.field;
      const evt = input.tagName === 'SELECT' || input.type === 'number' ? 'change' : 'input';
      input.addEventListener(evt, (e) => {
        const val = input.type === 'number' ? Number(e.target.value) : e.target.value;
        el[field] = val;
        onSceneMutated(sceneIndex, false);
      });
    });

    card.querySelector('[data-del-el]')?.addEventListener('click', () => {
      onDeleteElement(sceneIndex, idx);
    });
  });
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function escapeAttr(str) {
  return escapeHtml(str);
}
