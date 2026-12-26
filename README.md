<p align="center">
  <img src="docs/banner.svg" alt="KomaFlow 格流 — 一句话，变成片" width="100%" />
</p>

<h1 align="center">KomaFlow · 格流</h1>

<p align="center">
  <strong>一句话，变成片。</strong><br />
  说完那句话，句号就是播放键 —— 每一格（コマ）写成代码，24 / 60 / 120fps 丝滑出片。
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-E5392E.svg?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/FPS-24%20%7C%2060%20%7C%20120-1A1A1F.svg?style=flat-square" alt="24 / 60 / 120 FPS" />
  <img src="https://img.shields.io/badge/Output-720p%20%7C%202K%20%7C%20HTML-1A1A1F.svg?style=flat-square" alt="Output Formats" />
  <img src="https://img.shields.io/badge/AI-Zero--Config%20%2B%20OpenAI%20API-2EB872.svg?style=flat-square" alt="AI Engine" />
</p>

<p align="center">
  <a href="#开始">开始</a> ·
  <a href="#一句话怎么变成片">六站流程</a> ·
  <a href="#审片室">审片室</a> ·
  <a href="#24--60--120fps-无损切帧">24/60/120fps</a> ·
  <a href="#素材库与动效原语">素材与原语</a> ·
  <a href="#做哪几种片">五大片种</a> ·
  <a href="#做得到做不到">边界说明</a> ·
  <a href="#许可">MIT 许可</a>
</p>

---

**KomaFlow（格流）** 是一个浏览器里直接跑起来的 **AI 确定性动效设计工作台**（理念致敬 [qianqiucn/Chiakis-video-skill](https://github.com/qianqiucn/Chiakis-video-skill)）。

**它不靠抽卡模型去猜画面。** 第几格出现什么字、红色句号砸在哪、哪一声鼓落在哪一格，全都写在确定性时间函数与分镜代码里。所以字是清楚的，拍点能卡到格；哪里不对就暂停画个圈只改那里，**别处一格不动**。

> `Koma` 来自日语动画术语 **コマ（格、帧）**，`Flow` 是速度曲线与动势的流动。打开浏览器，默认内置的 12 秒样片《一个句号》立刻可播、可拆、可圈改、可直出 120fps 成片。

<p align="center">
  <img src="docs/preview-studio.png" alt="KomaFlow 格流 120fps 工作台实景" width="100%" />
</p>

<details>
<summary><strong>English</strong></summary>

<br />

**One sentence in, a deterministic motion film out.** KomaFlow is a browser-based AI motion design studio inspired by [qianqiucn/Chiakis-video-skill](https://github.com/qianqiucn/Chiakis-video-skill).

Nothing is guessed by an image diffusion model. Which word lands on which frame, where the accent dot strikes, and which beat triggers a cut are all compiled into deterministic frame code. Type stays razor-sharp, cuts land on the beat, and circling a region in the **Review Room (审片室)** patches only that shot while leaving every other frame untouched.

- **24 / 60 / 120 FPS live retiming**: switch frame rates on the fly with exact duration & physical velocity parity, synced to real-time audio on both 60Hz and 120Hz+ displays.
- **Zero-config local AI Director + custom OpenAI-compatible API**: start directing immediately offline, or plug in OpenAI / DeepSeek / Gemini / OpenRouter locally in your browser.
- **Animatic (粗样) vs. Final (成片)**: lock pacing and rhythm first, then polish overlays and typography.
- **Multi-format export**: `720p` / `2K (2560×1440)` WebM video, standalone zero-dependency `.film.html`, `.koma.json` blueprint, and native `.png` stills.

```bash
git clone https://github.com/wh1tlightred-hash/komaflow.git
cd komaflow
npm install
npm run dev
```

Licensed under the [MIT License](./LICENSE).

</details>

---

## 开始

只需要 **Node.js 20+** 和任意现代浏览器（Chrome / Edge / Safari / Firefox），零 Python 环境、零 FFmpeg 安装。

```bash
git clone https://github.com/wh1tlightred-hash/komaflow.git
cd komaflow
npm install
npm run dev
```

打开终端打印的本地地址即可进入工作台：

1. **先放一遍样片。** 按 `Space` 播放内置样片《一个句号》，点顶栏的 `24fps / 60fps / 120fps` 感受实时无损升帧。
2. **说你那句话。** 在左侧导演台直接输入创意，按 `Enter` 开拍：
   - `用黑白红极简风做一支 12 秒 60帧片头，红色句号砸下后引出四个卖点。`
   - `做一支 8 秒 120fps 卡点快剪歌词 PV，钴蓝暗夜风，重拍砸字切景。`
   - `把贝塞尔缓动曲线讲成一分钟科普短片，暗房琥珀色调，外行一眼看懂。`
3. **圈一块改，或者直接出片。** 按 `R` 打开审片室画圈精修；满意后点右上角「出片导出」，直接拿 `720p / 2K` 视频或单文件网页片 `.film.html`。

> 不填任何 API Key 也能直接使用内置的确定性导演引擎。如需接入真实大模型，点顶栏 **AI 配置** 填入任意 OpenAI Chat Completions 兼容接口（密钥仅存当前浏览器 `localStorage`，不经过任何中转服务器）。

---

## 一句话怎么变成片

<p align="center">
  <img src="docs/workflow.svg" alt="KomaFlow 六站工作流" width="100%" />
</p>

你只需要出现三次：**定一句话与方向、看粗样对节奏、在审片室圈着改细节。**

- **粗样（Animatic）模式**：顶栏一键切换，显示安全框、三分构图线、线框文字占位与重拍红框闪烁，先配真音轨核对节奏与卡点。
- **成片（Final）模式**：完整渲染排版、动效原语、转场遮罩与透明程序化叠加层；每一格画面严格只由帧号与代码决定，随时可在「代码」面板手改 JSON 立即生效。

---

## 审片室

**暂停，圈一块，写一句，只改这一段。**

<p align="center">
  <img src="docs/preview-review.png" alt="KomaFlow 审片室圈选局部精修实景" width="100%" />
</p>

按快捷键 `R`（或点右上角「打开审片室」）自动暂停当前帧：

1. 直接用鼠标在 16:9 画面上**画红圈**标出不满意的区域（如标题太小、颜色不够跳、入场太慢）。
2. 在弹出的批注框里写一句自然语言意见（或点快捷标签：`放大` / `改红` / `重拍砸字` / `提前加速` / `加光效`）。
3. 点击 **局部修改此段**：引擎精准定位圈选坐标命中的元素与镜头，**只重绘这一段，其余镜头一格不动**。
4. 时间轴顶部的状态条同步反馈：**绿色** = 已渲好，**黄色** = 改过重渲中，**红色** = 新镜头待渲。
5. 如果你在用外部 AI Coding Agent（Claude Code / Codex / Antigravity），点 **复制审片包** 会一键复制包含帧号、时码、归一化坐标与批注的 JSON，并自动下载一张**画了红圈的 PNG 截图**。

---

## 24 / 60 / 120fps 无损切帧

传统动效脚本换帧率往往会整片加速或错拍。KomaFlow 内置完整的帧率重定时引擎（[`retimeFilm`](src/engine/renderer.js)）：

| 帧率 | 质感定位 | 12 秒总格数 | 适用场景 |
| --- | --- | --- | --- |
| **24 fps** | 电影胶片感 | `288` 格 | 平面动画片头、叙事短片、复古胶片节奏 |
| **60 fps** | 高帧丝滑感 | `720` 格 | 产品发布 Keynote、数据仪表滚动、流畅 UI 演示 |
| **120 fps** | 超高刷旗舰感 | `1440` 格 | 高刷屏展示、极速卡点快剪、微距弹性缓动 |

- **实时无损切换**：在顶栏或导演台切换 `24 / 60 / 120fps`，所有镜头时长、关键帧、砸点回弹、弧线轨迹与音频重拍刻线自动按比例重算，**总秒数与物理运动速度严格不变**。
- **语句自动识别**：在一句话里写上「60帧」「120fps」，导演台会自动切到对应帧率编排。
- **跨刷新率同步播放**：播放内核采用真实时钟推进，在 60Hz 和 120Hz+ 显示器上都严格与音轨同速，暂停后可用方向键逐格检查 1/120 秒的每一格细节。

---

## 素材库与动效原语

### 内置动效原语（借鉴 Chiaki `motion-library`）

| 原语 ID | 效果说明 | 常用曲线 |
| --- | --- | --- |
| `move.rise` | 轻抬入场、渐实落稳、收尾轻沉退场 | `expoOut` / `p3in` |
| `move.arrive` | 前段急行大位移、余程精准停准 | `snap` / `expoOut` |
| `move.pop` | 带轻微弹性回跳的节奏入场 | `back` / `elastic` |
| `move.drift` | 正弦呼吸悬浮，帧率无关恒定角速度 | `sine` |
| `move.leave` | 平稳可读，末尾加速冲进切口 | `expoIn` |
| `type.slam` | 从大到小急收砸在重拍格上，附带底线闪强调 | `snap` |
| `type.reveal` | 沿基线锐利裁切扫露，边缘零模糊 | `quintOut` |
| `type.chars` | 按字序自适应间隔逐字抬升 | `expoOut` |
| `type.roll` | 等宽字体仪表数字减速滚动至真实终值 | `quintOut` |
| `type.stencil` | 主题色墨版底板推入 + 反差文字镂空显现 | `expoOut` |

### 8 种零下载程序化透明素材 & 5 种转场

无需下载几个 GB 的视频素材包，全部实时按确定性种子绘制（可按单个镜头自由开关）：

- **纹理**：`印网网点 (halftone)` · `逐格胶片颗粒 (filmGrain)` · `精细扫描线 (scanlines)`
- **光效**：`斜向光丝 (lightStreak)` · `悬浮尘埃 (dustMotes)`
- **版面与前景**：`电影取景框时码 (viewfinder)` · `旋转几何环 (orbitRings)` · `动感斜纹条 (diagonalBands)`
- **切景转场**：`硬切 (cut)` · `菱形开口 (diamondWipe)` · `横推切景 (pushLeft)` · `百叶快门 (shutter)` · `主色闪切 (flashAccent)`

---

## 做哪几种片

| 片种 Pack | 适合做什么 | 默认节奏与风格倾向 |
| --- | --- | --- |
| **平面动画** | 片头、海报入场、版式与文字动态图形 | 极简节拍 120 BPM · 锋利排版与弧线节奏 |
| **概念短片** | 没有情节，一个视觉念头从头推到底 | 电影氛围 96 BPM · 衬线字与克制留白 |
| **讲事短片** | 讲一件事、一段历史或一个知识，外行也看懂 | 极简节拍 120 BPM · 起因/机制/转折/结论结构 |
| **MV 卡点** | 歌词 PV、重拍卡点快剪 | 重拍快剪 128 BPM · 砸字闪切配斜纹条 |
| **参考复刻** | 拆解好片的曲线、字号与镜头时长再复用 | 逐格步进 + 代码面板直接微调复用 |

---

## 你的习惯留在你这边

点顶栏 **个人档**，写下「我的要求」（如：*黑白红高反差、每镜不超过 3 秒*）与「我的品味」（如：*偏好衬线体、瑞士平面构图*）。这些偏好仅保存在本地浏览器，之后每次一句话导演都会自动遵守。

---

## 快捷键与出片格式

| 快捷键 | 功能 | 出片格式 | 说明 |
| --- | --- | --- | --- |
| `Space` | 播放 / 暂停 | **720p 视频 (.webm)** | `1280×720` · 当前设定 `24/60/120fps` |
| `←` / `→` | 逐格步进（按住 `Shift` 跳 0.25 秒） | **2K 母版 (.webm)** | `2560×1440` · 高码率确定性渲染 |
| `R` | 打开 / 退出审片室（自动暂停） | **独立网页片 (.film.html)** | 单文件零依赖，发给别人双击浏览器即播 |
| `Home` | 回到第 0 帧 | **分镜蓝图 (.koma.json)** | 纯 JSON 片子代码，可进 Git 版本控制 |
| `Enter` | 在导演台立即生成分镜 | **当前帧静帧 (.png)** | 16:9 原生分辨率无损单帧截图 |

---

## 做得到，做不到

- **做得到**：2D 平面动态图形、高反差排版动画、数据仪表滚数、24 / 60 / 120fps 实时重定时、上传本地 MP3/WAV 自动画波形并识别重拍红刻线、审片室画圈局部改片、720p/2K 视频与独立网页片导出。
- **做不到（当前版本）**：暂不做 9:16 竖屏画幅；不内置文生图/实拍角色生成；WebM 浏览器端导出目前仅含纯画面轨道（如需混音导出可配合独立音轨或 FFmpeg 合成）。

---

## 开发与测试

```bash
npm run dev     # 启动本地开发工作台
npm test        # 运行 Node 单元测试（缓动确定性 / 24-60-120fps 重定时 / AI 导演 / 审片隔离）
npm run build   # 构建生产静态包 (dist/)
```

---

## 致谢与许可

- 本项目深受开源项目 **[qianqiucn/Chiakis-video-skill](https://github.com/qianqiucn/Chiakis-video-skill)**（MIT License）的启发，向其「一句话变成片」「帧级确定性代码渲染」「粗样/成片工作流」「审片室画圈局部改片」与动效设计理念致敬。
- **许可协议**：本项目全部代码、文档与视觉资源均采用 **[MIT License](./LICENSE)** 开源，可自由使用、修改与商用，保留版权声明即可。
