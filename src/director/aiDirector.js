/**
 * Chiaki AI Director:
 * Turns a single natural-language sentence ("一句话，变成片") into a complete, deterministic 24fps Film blueprint.
 * - If user configures an LLM API endpoint/key (OpenAI / DeepSeek / OpenRouter / Gemini / Anthropic-compatible),
 *   it calls the live model with Chiaki's structured Film JSON schema.
 * - Otherwise (default zero-config mode), it runs our deterministic smart Director Engine locally
 *   so users get high-craft, tailored motion films immediately with zero API setup.
 */
import { EDITORIAL_PALETTES, FILM_PACKS } from './presets.js';
import { normalizeFps, retimeFilm } from '../engine/renderer.js';

const SYSTEM_DIRECTOR_PROMPT = `你是 Chiaki Motion Studio 的总导演（灵感源自 qianqiucn/Chiakis-video-skill）。
你的任务是把用户的一句话创意，编排成 16:9 确定性网页动效短片 JSON（支持 24 / 60 / 120 fps）。
严禁输出任何 Markdown 代码块之外的废话，只返回严格合法的 JSON 对象，结构如下：
{
  "title": "短片标题(4-14字)",
  "pack": "graphic|concept|explainer|mv|replica",
  "fps": 24,
  "audioTrack": "editorial|kinetic|cinema|silent",
  "palette": { "id": "custom", "name": "配色名", "bg": "#101012", "fg": "#F5F3EE", "accent": "#E5392E", "muted": "#8E8B84" },
  "globalOverlays": ["filmGrain"],
  "scenes": [
    {
      "id": "sc-1",
      "name": "01 · 镜头名",
      "durationFrames": 60,
      "bg": "#101012",
      "transition": "cut|diamondWipe|pushLeft|shutter|flashAccent",
      "transitionFrames": 8,
      "overlays": ["viewfinder"|"halftone"|"lightStreak"|"orbitRings"|"dustMotes"|"scanlines"|"diagonalBands"],
      "camera": { "zoomFrom": 1.0, "zoomTo": 1.03 },
      "elements": [
        {
          "id": "el-1",
          "type": "text|period|bar|ring|arc|badge",
          "text": "文字内容",
          "x": 640, "y": 360,
          "fontSize": 72, "weight": 800, "font": "sans|serif|mono",
          "color": "fg|accent|muted|#HEX",
          "motion": "move.rise|move.arrive|move.pop|move.drift|type.slam|type.reveal|type.chars|type.roll|type.stencil",
          "enterFrame": 4, "inFrames": 12
        }
      ]
    }
  ]
}
构图画布固定 1280x720，所有帧数（durationFrames、enterFrame、inFrames、transitionFrames）请严格按用户要求的 fps 换算。请设计 3 到 5 个节奏紧凑、字号克制有层次的镜头，保持高反差排版美感。`;

export function detectFpsFromPrompt(prompt, fallbackFps = 24) {
  const s = String(prompt || '');
  if (/(?:120\s*(?:fps|帧|hz))/i.test(s)) return 120;
  if (/(?:60\s*(?:fps|帧|hz))/i.test(s)) return 60;
  if (/(?:24\s*(?:fps|帧))/i.test(s)) return 24;
  return normalizeFps(fallbackFps);
}

/**
 * Generate a deterministic Film JSON from a one-sentence brief.
 */
export async function generateFilmFromPrompt({
  prompt,
  packId = 'graphic',
  paletteId = 'chiaki-red',
  durationSec = 12,
  fps = 24,
  preferences = {},
  aiConfig = {},
}) {
  const cleanPrompt = String(prompt || '').trim() || '一句话，变成片：黑白红极简片头';
  const targetFps = detectFpsFromPrompt(cleanPrompt, fps);
  const palette = EDITORIAL_PALETTES.find((p) => p.id === paletteId) || EDITORIAL_PALETTES[0];
  const pack = FILM_PACKS.find((p) => p.id === packId) || FILM_PACKS[0];

  // Try live LLM API if configured
  if (aiConfig?.apiKey && aiConfig?.endpoint) {
    try {
      const llmFilm = await callLiveDirectorApi({
        prompt: cleanPrompt,
        pack,
        palette,
        durationSec,
        fps: targetFps,
        preferences,
        aiConfig,
      });
      if (llmFilm && Array.isArray(llmFilm.scenes) && llmFilm.scenes.length > 0) {
        return {
          film: normalizeFilm(llmFilm, cleanPrompt, pack.id, palette, targetFps),
          source: 'llm',
          directorNote: `已通过 ${aiConfig.model || 'LLM API'} 导演完成 ${llmFilm.scenes.length} 个确定性镜头（${targetFps}fps）。`,
        };
      }
    } catch (err) {
      // Gracefully fallback to local director while surfacing the warning
      const local = buildDeterministicFilm({ prompt: cleanPrompt, pack, palette, durationSec, fps: targetFps, preferences });
      return {
        film: local,
        source: 'local-fallback',
        directorNote: `远端模型请求失败（${err.message}），已自动切换本地 Chiaki 导演引擎生成 ${local.scenes.length} 个镜头（${targetFps}fps）。`,
      };
    }
  }

  const localFilm = buildDeterministicFilm({
    prompt: cleanPrompt,
    pack,
    palette,
    durationSec,
    fps: targetFps,
    preferences,
  });

  return {
    film: localFilm,
    source: 'local',
    directorNote: `已按「${pack.name}」片种与「${palette.name}」色板编排 ${localFilm.scenes.length} 个镜头（共 ${totalFramesOf(localFilm)} 格 / ${targetFps}fps）。`,
  };
}

async function callLiveDirectorApi({ prompt, pack, palette, durationSec, fps = 24, preferences, aiConfig }) {
  const prefNote = preferences?.rules || preferences?.taste
    ? `\n用户个人档偏好：要求=${preferences.rules || '无'}；品味=${preferences.taste || '无'}`
    : '';
  const userMessage = `一句话需求：${prompt}\n片种：${pack.name} (${pack.id})\n目标帧率：${fps} fps\n期望总时长：约 ${durationSec} 秒 (${Math.round(durationSec * fps)} 格)\n建议色板：bg=${palette.bg}, fg=${palette.fg}, accent=${palette.accent}${prefNote}`;

  const res = await fetch(aiConfig.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aiConfig.apiKey}`,
    },
    body: JSON.stringify({
      model: aiConfig.model || 'gpt-4o-mini',
      temperature: 0.7,
      messages: [
        { role: 'system', content: SYSTEM_DIRECTOR_PROMPT },
        { role: 'user', content: userMessage },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonBlock(raw);
  return parsed;
}

export function extractJsonBlock(text) {
  const str = String(text || '').trim();
  const fenced = str.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : str;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Deterministic Local Director Engine:
 * Parses natural-language clauses, numbers, tone keywords, and film pack rules
 * to synthesize a tailored, high-craft multi-scene film.
 */
export function buildDeterministicFilm({ prompt, pack, palette, durationSec = 12, fps = 24, preferences = {} }) {
  const targetFps = normalizeFps(fps);
  const baseFps = 24;
  const totalBaseFrames = Math.max(96, Math.min(720, Math.round(durationSec * baseFps)));

  // Detect palette overrides directly from prompt text
  let activePalette = { ...palette };
  if (/黑白红|一种红|极简红/.test(prompt)) activePalette = { ...EDITORIAL_PALETTES[0] };
  else if (/纸墨|白底|海报白|瑞士/.test(prompt)) activePalette = { ...EDITORIAL_PALETTES[1] };
  else if (/琥珀|胶片|暖棕|历史/.test(prompt)) activePalette = { ...EDITORIAL_PALETTES[2] };
  else if (/蓝|科技|赛博|夜航/.test(prompt)) activePalette = { ...EDITORIAL_PALETTES[3] };
  else if (/绿|自然|松烟|环保/.test(prompt)) activePalette = { ...EDITORIAL_PALETTES[4] };

  // Extract meaningful clauses from user sentence
  const cleaned = prompt
    .replace(/^(请|帮我|给我)?(做|制作|生成|设计)(一支|一个|一段)?/g, '')
    .replace(/\d+\s*(秒|s|S|分钟|fps|FPS|帧|hz|Hz)/g, '')
    .trim();

  const clauses = cleaned
    .split(/[，,。！？!?\n；;：:]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const mainTitle = (clauses[0] || cleaned || '一句话，变成片').slice(0, 18);
  const secondBeat = (clauses[1] || getPackFallback(pack.id, 1)).slice(0, 22);
  const thirdBeat = (clauses[2] || getPackFallback(pack.id, 2)).slice(0, 22);
  const closingLine = (clauses[3] || `${mainTitle}。`).slice(0, 20);

  // Extract any number mentioned in prompt for type.roll showcase
  const numMatch = prompt.match(/(\d+(?:\.\d+)?)\s*(%|fps|FPS|帧|倍|年|天|小时|万|亿|K|k)?/);
  const metricNum = numMatch ? parseFloat(numMatch[1]) : (pack.id === 'mv' ? 128 : targetFps);
  const rawSuffix = numMatch?.[2];
  const metricSuffix = rawSuffix
    ? (rawSuffix === '帧' ? ' FPS' : ` ${rawSuffix.toUpperCase()}`)
    : (pack.id === 'mv' ? ' BPM' : ' FPS');

  const sceneCount = 4;
  const baseDur = Math.floor(totalBaseFrames / sceneCount);
  const rem = totalBaseFrames - baseDur * sceneCount;

  const isFast = pack.id === 'mv';
  const useSerif = pack.id === 'concept' || pack.id === 'explainer' || /衬线|文艺|历史|诗/.test(prompt + (preferences.taste || ''));
  const headlineFont = useSerif ? 'serif' : 'sans';

  const scenes = [
    {
      id: 'sc-1',
      name: '01 · 开场定调',
      durationFrames: baseDur,
      bg: activePalette.bg,
      transition: 'cut',
      overlays: isFast ? ['diagonalBands', 'viewfinder'] : ['viewfinder'],
      camera: { zoomFrom: 1.0, zoomTo: 1.03 },
      elements: [
        {
          id: 'sc1-badge',
          type: 'badge',
          text: `${pack.en.toUpperCase()} · ${targetFps}FPS`,
          x: 640,
          y: 210,
          fontSize: 13,
          bgColor: 'accent',
          textColor: '#FFFFFF',
          motion: 'move.pop',
          enterFrame: 2,
          inFrames: 10,
        },
        {
          id: 'sc1-title',
          type: 'text',
          text: mainTitle,
          x: 640,
          y: 356,
          fontSize: mainTitle.length > 10 ? 64 : 84,
          weight: 900,
          font: headlineFont,
          color: 'fg',
          motion: isFast ? 'type.slam' : 'type.chars',
          enterFrame: 6,
          inFrames: isFast ? 7 : 16,
          staggerFrames: 1.6,
        },
        {
          id: 'sc1-bar',
          type: 'bar',
          x: 640,
          y: 446,
          w: 440,
          h: 3,
          color: 'accent',
          growX: true,
          motion: 'move.rise',
          enterFrame: 18,
          inFrames: 12,
        },
        {
          id: 'sc1-sub',
          type: 'text',
          text: secondBeat,
          x: 640,
          y: 492,
          fontSize: 22,
          weight: 500,
          color: 'muted',
          motion: 'move.rise',
          enterFrame: 24,
          inFrames: 12,
        },
      ],
    },
    {
      id: 'sc-2',
      name: '02 · 轨迹展开',
      durationFrames: baseDur,
      bg: activePalette.bg,
      transition: 'pushLeft',
      transitionFrames: 8,
      overlays: ['halftone', 'dustMotes'],
      camera: { zoomFrom: 1.02, zoomTo: 1.0 },
      elements: [
        {
          id: 'sc2-arc',
          type: 'arc',
          x1: 150,
          y1: 490,
          cx: 640,
          cy: 165,
          x2: 1130,
          y2: 490,
          strokeWidth: 4,
          color: 'accent',
          curve: 'expoOut',
          enterFrame: 6,
          inFrames: 28,
          stations: pack.id === 'explainer' ? ['起因', '机制', '转折', '结论'] : ['构思', '节奏', '版式', '成片'],
        },
        {
          id: 'sc2-dot',
          type: 'period',
          radius: 14,
          color: 'accent',
          enterFrame: 6,
          inFrames: 6,
          curve: 'expoOut',
          arcPath: { x1: 150, y1: 490, cx: 640, cy: 165, x2: 1130, y2: 490, startFrame: 6, endFrame: 36 },
        },
        {
          id: 'sc2-headline',
          type: 'text',
          text: secondBeat,
          x: 640,
          y: 558,
          fontSize: 44,
          weight: 800,
          font: headlineFont,
          color: 'fg',
          motion: 'type.reveal',
          enterFrame: 20,
          inFrames: 14,
        },
      ],
    },
    {
      id: 'sc-3',
      name: '03 · 反转强调',
      durationFrames: baseDur,
      bg: activePalette.fg,
      transition: 'diamondWipe',
      transitionFrames: 9,
      overlays: ['orbitRings'],
      camera: { zoomFrom: 1.0, zoomTo: 1.04 },
      elements: [
        {
          id: 'sc3-num',
          type: 'text',
          text: String(metricNum),
          rollFrom: 0,
          rollTo: metricNum,
          suffix: metricSuffix,
          x: 640,
          y: 318,
          fontSize: 126,
          weight: 900,
          font: 'mono',
          color: activePalette.bg,
          motion: 'type.roll',
          enterFrame: 6,
          inFrames: 20,
        },
        {
          id: 'sc3-stencil',
          type: 'text',
          text: thirdBeat,
          x: 640,
          y: 462,
          fontSize: 28,
          weight: 700,
          color: '#FFFFFF',
          motion: 'type.stencil',
          plateColor: activePalette.accent,
          enterFrame: 20,
          inFrames: 12,
        },
      ],
    },
    {
      id: 'sc-4',
      name: '04 · 落幅定版',
      durationFrames: baseDur + rem,
      bg: activePalette.bg,
      transition: 'flashAccent',
      transitionFrames: 7,
      overlays: ['lightStreak', 'viewfinder'],
      camera: { zoomFrom: 1.04, zoomTo: 1.0 },
      elements: [
        {
          id: 'sc4-ring',
          type: 'ring',
          x: 640,
          y: 268,
          radius: 66,
          strokeWidth: 3,
          color: 'accent',
          sweep: true,
          motion: 'move.pop',
          enterFrame: 4,
          inFrames: 14,
        },
        {
          id: 'sc4-dot',
          type: 'period',
          x: 640,
          y: 268,
          radius: 22,
          color: 'accent',
          motion: 'type.slam',
          enterFrame: 8,
          inFrames: 7,
          impactFrame: 14,
        },
        {
          id: 'sc4-close',
          type: 'text',
          text: closingLine,
          x: 640,
          y: 426,
          fontSize: closingLine.length > 12 ? 44 : 58,
          weight: 800,
          font: headlineFont,
          color: 'fg',
          motion: 'type.chars',
          enterFrame: 14,
          inFrames: 16,
          staggerFrames: 1.4,
        },
        {
          id: 'sc4-meta',
          type: 'text',
          text: 'DIRECTED BY CHIAKI MOTION STUDIO',
          x: 640,
          y: 508,
          fontSize: 15,
          weight: 600,
          font: 'mono',
          color: 'muted',
          motion: 'move.rise',
          enterFrame: 26,
          inFrames: 10,
        },
      ],
    },
  ];

  const baseFilm = {
    id: `film-${Date.now()}`,
    title: mainTitle.slice(0, 14),
    prompt,
    pack: pack.id,
    fps: baseFps,
    audioTrack: pack.defaultTrack || 'editorial',
    palette: activePalette,
    globalOverlays: ['filmGrain'],
    scenes,
  };

  return targetFps === baseFps ? baseFilm : retimeFilm(baseFilm, targetFps);
}

function getPackFallback(packId, slot) {
  const map = {
    graphic: ['', '锋利版式与精准节奏的动态图形', '字字清晰 · 每帧均可局部精修'],
    concept: ['', '用一个视觉意象推演到底', '克制留白 · 情绪精准落地'],
    explainer: ['', '把复杂逻辑拆成看得见的运动', '外行一眼读懂 · 节奏张弛有度'],
    mv: ['', '重拍落格 · 歌词与鼓点严丝合缝', '高能切景 · 零拖泥带水'],
    replica: ['', '逐格拆解速度曲线与构图层级', '结构复用 · 随时替换内容'],
  };
  return (map[packId] || map.graphic)[slot] || '帧级确定性动效';
}

function normalizeFilm(film, prompt, packId, palette, targetFps = 24) {
  const fps = normalizeFps(film.fps || targetFps);
  const minFrames = Math.max(12, Math.round(fps * 0.5));
  const maxFrames = fps * 12;
  const defaultFrames = Math.round(fps * 2.5);
  return {
    id: film.id || `film-${Date.now()}`,
    title: film.title || 'AI 导演作品',
    prompt,
    pack: film.pack || packId,
    fps,
    audioTrack: film.audioTrack || 'editorial',
    palette: film.palette || palette,
    globalOverlays: Array.isArray(film.globalOverlays) ? film.globalOverlays : ['filmGrain'],
    scenes: film.scenes.map((sc, i) => ({
      id: sc.id || `sc-${i + 1}`,
      name: sc.name || `0${i + 1} · 镜头`,
      durationFrames: Math.max(minFrames, Math.min(maxFrames, Number(sc.durationFrames) || defaultFrames)),
      bg: sc.bg || (film.palette?.bg ?? palette.bg),
      transition: sc.transition || (i === 0 ? 'cut' : 'pushLeft'),
      transitionFrames: sc.transitionFrames || Math.round((fps / 24) * 8),
      overlays: Array.isArray(sc.overlays) ? sc.overlays : [],
      camera: sc.camera || {},
      elements: Array.isArray(sc.elements) ? sc.elements : [],
    })),
  };
}

function totalFramesOf(film) {
  return (film.scenes || []).reduce((sum, s) => sum + (s.durationFrames || (film.fps || 24) * 2), 0);
}
