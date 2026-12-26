/**
 * Chiaki 审片室 (Review Room) Localized Patch Engine.
 * "暂停，圈一块，写一句，发给 Agent。改哪里就只动那一段，别处一格不动。"
 *
 * Takes a review packet `{ frame, sceneIndex, bbox, note }` and applies deterministic
 * localized edits ONLY to the scene/element intersecting the circled region.
 */
import { getElementNormalizedBox, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../engine/renderer.js';
import { cloneFilm } from './presets.js';
import { extractJsonBlock } from './aiDirector.js';

/**
 * Find elements in `scene` intersecting normalized `bbox: { x, y, w, h }`.
 */
export function findElementsInRegion(scene, bbox) {
  if (!scene || !Array.isArray(scene.elements) || !bbox) return [];
  const cx = bbox.x + bbox.w / 2;
  const cy = bbox.y + bbox.h / 2;

  const scored = scene.elements.map((el, idx) => {
    const eb = getElementNormalizedBox(el);
    const ix = Math.max(0, Math.min(bbox.x + bbox.w, eb.x + eb.w) - Math.max(bbox.x, eb.x));
    const iy = Math.max(0, Math.min(bbox.y + bbox.h, eb.y + eb.h) - Math.max(bbox.y, eb.y));
    const overlap = ix * iy;
    const dist = Math.hypot(eb.x + eb.w / 2 - cx, eb.y + eb.h / 2 - cy);
    return { el, idx, overlap, dist };
  });

  const overlapping = scored.filter((s) => s.overlap > 0.0005).sort((a, b) => b.overlap - a.overlap);
  if (overlapping.length > 0) return overlapping.map((s) => s.el);

  // If circle missed slightly, pick closest element within reasonable radius
  scored.sort((a, b) => a.dist - b.dist);
  return scored.length > 0 && scored[0].dist < 0.35 ? [scored[0].el] : [];
}

/**
 * Apply a localized Review Room revision note to ONLY the targeted scene.
 */
export async function applyReviewPatch({ film, packet, aiConfig = {} }) {
  const nextFilm = cloneFilm(film);
  const sceneIndex = packet.sceneIndex;
  const scene = nextFilm.scenes?.[sceneIndex];
  if (!scene) {
    return { updatedFilm: nextFilm, touchedSceneIndex: -1, summary: '未找到对应镜头。' };
  }

  // Try live LLM localized scene patch if API configured
  if (aiConfig?.apiKey && aiConfig?.endpoint) {
    try {
      const patchedScene = await callLivePatchApi({ scene, packet, palette: nextFilm.palette, aiConfig });
      if (patchedScene && Array.isArray(patchedScene.elements)) {
        nextFilm.scenes[sceneIndex] = { ...scene, ...patchedScene, id: scene.id };
        return {
          updatedFilm: nextFilm,
          touchedSceneIndex: sceneIndex,
          summary: `AI 已仅修改镜头「${scene.name}」（帧 F${packet.frame}），其余镜头保持一格未动。`,
        };
      }
    } catch {
      // fallback to deterministic local patcher
    }
  }

  // Local deterministic natural-language patch engine
  const targets = findElementsInRegion(scene, packet.bbox);
  const target = targets[0] || scene.elements.find((e) => e.type === 'text') || scene.elements[0];
  const note = String(packet.note || '').trim();
  const changes = [];

  // 1. Check explicit text replacement: 改成「...」 or 改为"..."
  const textMatch = note.match(/(?:改成|改为|换成|文字改为|写成)\s*[「"“'《]?([^」"”'》\n]+)[」"”'》]?/);
  if (textMatch && target && target.type === 'text' && !/红|白|黑|蓝|黄|绿|金|橙|大|小|快|慢/.test(textMatch[1])) {
    target.text = textMatch[1].trim();
    changes.push(`文字更新为「${target.text}」`);
  }

  // 2. Size adjustments
  if (/(放大|大一点|太小|再大|字大|bigger|larger)/i.test(note) && target) {
    if (target.fontSize) target.fontSize = Math.min(180, Math.round(target.fontSize * 1.25));
    if (target.radius) target.radius = Math.min(220, Math.round(target.radius * 1.3));
    if (target.w) target.w = Math.round(target.w * 1.25);
    changes.push('已放大圈选元素尺寸 (+25%)');
  } else if (/(缩小|小一点|太大|再小|字小|smaller)/i.test(note) && target) {
    if (target.fontSize) target.fontSize = Math.max(12, Math.round(target.fontSize * 0.8));
    if (target.radius) target.radius = Math.max(6, Math.round(target.radius * 0.78));
    if (target.w) target.w = Math.max(40, Math.round(target.w * 0.8));
    changes.push('已缩小圈选元素尺寸 (-20%)');
  }

  // 3. Color adjustments
  const colorMap = [
    [/(红|朱红|主色|red)/i, '#E5392E', 'Chiaki 红'],
    [/(白|纯白|white)/i, '#F5F3EE', '纸白'],
    [/(黑|暗黑|black)/i, '#101012', '墨黑'],
    [/(金|琥珀|黄|amber|gold|yellow)/i, '#E89B2D', '琥珀金'],
    [/(蓝|钴蓝|青|blue|cyan)/i, '#2D7FF9', '钴蓝'],
    [/(绿|苔绿|green)/i, '#3EB476', '苔绿'],
  ];
  for (const [regex, hex, label] of colorMap) {
    if (regex.test(note)) {
      if (/(背景|底色|bg)/i.test(note)) {
        scene.bg = hex;
        changes.push(`镜头底色已改为 ${label}`);
      } else if (target) {
        target.color = hex;
        changes.push(`圈选元素颜色已改为 ${label}`);
      }
      break;
    }
  }

  // 4. Position / alignment nudges
  if (/(往上|上移|高一点|偏低|move up)/i.test(note) && target && typeof target.y === 'number') {
    target.y = Math.max(60, target.y - 54);
    changes.push('元素上移 54px');
  }
  if (/(往下|下移|低一点|偏高|move down)/i.test(note) && target && typeof target.y === 'number') {
    target.y = Math.min(VIRTUAL_HEIGHT - 60, target.y + 54);
    changes.push('元素下移 54px');
  }
  if (/(往左|左移|靠左|move left)/i.test(note) && target && typeof target.x === 'number') {
    target.x = Math.max(80, target.x - 90);
    changes.push('元素左移 90px');
  }
  if (/(往右|右移|靠右|move right)/i.test(note) && target && typeof target.x === 'number') {
    target.x = Math.min(VIRTUAL_WIDTH - 80, target.x + 90);
    changes.push('元素右移 90px');
  }
  if (/(居中|中心|center)/i.test(note) && target) {
    target.x = VIRTUAL_WIDTH / 2;
    target.align = 'center';
    changes.push('元素已水平居中');
  }

  // 5. Timing & motion style adjustments (scaled cleanly to film fps)
  const rateScale = Math.max(1, nextFilm.fps || 24) / 24;
  if (/(提前|快一点|太慢|加速|faster|earlier)/i.test(note) && target) {
    const nudge = Math.max(1, Math.round(4 * rateScale));
    const minIn = Math.max(2, Math.round(4 * rateScale));
    target.enterFrame = Math.max(0, (target.enterFrame ?? nudge) - nudge);
    target.inFrames = Math.max(minIn, Math.round((target.inFrames ?? Math.round(12 * rateScale)) * 0.7));
    changes.push('入场已提前并提速');
  } else if (/(延后|慢一点|太快|减速|slower|later)/i.test(note) && target) {
    const nudge = Math.max(1, Math.round(5 * rateScale));
    const maxIn = Math.round(36 * rateScale);
    target.enterFrame = (target.enterFrame ?? Math.round(4 * rateScale)) + nudge;
    target.inFrames = Math.min(maxIn, Math.round((target.inFrames ?? Math.round(12 * rateScale)) * 1.35));
    changes.push('入场已延后并放缓');
  }

  if (/(砸字|重拍|slam)/i.test(note) && target) {
    target.motion = 'type.slam';
    changes.push('动效切换为 type.slam（重拍砸字）');
  } else if (/(逐字|打字|chars)/i.test(note) && target) {
    target.motion = 'type.chars';
    changes.push('动效切换为 type.chars（逐字抬升）');
  } else if (/(回弹|弹性|pop)/i.test(note) && target) {
    target.motion = 'move.pop';
    changes.push('动效切换为 move.pop（弹性落点）');
  } else if (/(镂空|底板|stencil)/i.test(note) && target) {
    target.motion = 'type.stencil';
    changes.push('动效切换为 type.stencil（墨版镂空）');
  }

  // 6. Overlay FX additions
  if (/(光效|光丝|漏光|light)/i.test(note)) {
    scene.overlays = Array.from(new Set([...(scene.overlays || []), 'lightStreak']));
    changes.push('已为该镜头叠加「斜向光丝」素材');
  }
  if (/(网点|印网|halftone)/i.test(note)) {
    scene.overlays = Array.from(new Set([...(scene.overlays || []), 'halftone']));
    changes.push('已为该镜头叠加「印网网点」纹理');
  }
  if (/(取景框|时码|viewfinder)/i.test(note)) {
    scene.overlays = Array.from(new Set([...(scene.overlays || []), 'viewfinder']));
    changes.push('已为该镜头叠加「电影取景框」');
  }

  // 7. Delete element
  if (/(删掉|删除|去掉|不要这个|remove|delete)/i.test(note) && target) {
    scene.elements = scene.elements.filter((e) => e.id !== target.id);
    changes.push(`已删除圈选元素 (${target.id})`);
  }

  // 8. Add callout/accent dot at circled position if asked to add something
  if (changes.length === 0) {
    const cx = Math.round((packet.bbox.x + packet.bbox.w / 2) * VIRTUAL_WIDTH);
    const cy = Math.round((packet.bbox.y + packet.bbox.h / 2) * VIRTUAL_HEIGHT);
    if (/(加|新增|放一个|添加|add)/i.test(note)) {
      scene.elements.push({
        id: `el-note-${Date.now()}`,
        type: 'period',
        x: cx,
        y: cy,
        radius: 16,
        color: 'accent',
        motion: 'move.pop',
        enterFrame: Math.max(0, packet.localFrame - Math.round(4 * rateScale)),
        inFrames: Math.max(4, Math.round(8 * rateScale)),
        impactFrame: packet.localFrame,
      });
      changes.push(`已在圈选位置 (${cx}, ${cy}) 新增红点强调元素`);
    } else if (target) {
      // Smart polish: sharpen contrast & emphasize with accent pop
      target.motion = target.type === 'text' ? 'type.slam' : 'move.pop';
      if (target.fontSize) target.fontSize = Math.round(target.fontSize * 1.12);
      changes.push(`已针对批注「${note}」强化圈选元素「${target.id}」的视觉节奏与张力`);
    }
  }

  return {
    updatedFilm: nextFilm,
    touchedSceneIndex: sceneIndex,
    summary: `镜头「${scene.name}」局部更新：${changes.join('；')}（其余镜头一格未动）。`,
  };
}

async function callLivePatchApi({ scene, packet, palette, aiConfig }) {
  const sys = `你是 Chiaki 审片室局部修改 Agent。用户暂停在第 ${packet.frame} 帧（本镜头第 ${packet.localFrame} 帧），圈选了归一化区域 bbox=${JSON.stringify(packet.bbox)}（画布 1280x720），并写下批注：「${packet.note}」。
请只修改下面这一个镜头的 JSON，返回修改后的完整单镜头 JSON 对象，不要包含其他说明文字。色板：${JSON.stringify(palette)}。`;

  const res = await fetch(aiConfig.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aiConfig.apiKey}`,
    },
    body: JSON.stringify({
      model: aiConfig.model || 'gpt-4o-mini',
      temperature: 0.3,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: JSON.stringify(scene) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return extractJsonBlock(data?.choices?.[0]?.message?.content || '');
}
