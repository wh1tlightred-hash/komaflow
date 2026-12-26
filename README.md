# Chiaki Motion Studio · 一句话，变成片

基于 [qianqiucn/Chiakis-video-skill](https://github.com/qianqiucn/Chiakis-video-skill) 核心理念打造的 **AI 确定性动效设计 Web 应用**。

> **不靠抽卡模型猜画面。** 第几格出现什么字、红点落到哪、哪一声鼓落在哪一格，全部由 **24 / 60 / 120fps** 确定性时间函数写成代码；字字清晰、拍点卡格，哪里不对就圈哪里改，别处一格不动。

---

## 核心特性

- **24 / 60 / 120fps 多帧率确定性引擎**
  - 顶栏一键在 **24fps（电影胶片感）/ 60fps（高帧丝滑）/ 120fps（超高刷动效）** 间无损切换，自动重定时所有镜头、关键帧、转场与波形卡点，真实时长与物理动势速度严格保持一致。
  - 播放器采用真实时钟同步算法，在 60Hz 与 120Hz+ 显示器上均可严格按真实时间与音轨同步播放，并支持单帧步进检查每一格画面。
- **一句话导演台（AI Director）**
  - 输入一句创意（支持在语句中直接指定如「60帧」「120fps」）即可按 **5 大片种**（`平面动画` / `概念短片` / `讲事短片` / `MV 卡点` / `参考复刻`）与 **5 套编辑部色板** 自动编排 16:9 多镜头分镜。
  - **开箱即用**：内置零配置确定性导演引擎，同时支持在「AI 配置」中填入任意 OpenAI 兼容接口（OpenAI / DeepSeek / Gemini / OpenRouter 等）驱动真实大模型。
- **审片室 · 圈选局部精修（Review Room）**
  - 按快捷键 `R` 暂停在任意一帧，直接用鼠标在画面上**画红圈**选定区域并写一句修改意见（如「放大一点」「改成红色」「重拍砸字」「加光效」）。
  - 仅局部修改命中的那一个镜头，时间轴状态条以 **绿（已渲）/ 黄（重渲中）/ 红（未渲）** 实时反馈，其余镜头一格不动。
  - 支持一键**复制审片包 JSON + 下载带红圈标记的截图 PNG**，可直接贴给外部 AI Coding Agent（Claude Code / Codex / Antigravity）协同修片。
- **粗样（Animatic）与成片（Final）双模式切换**
  - 还原 Chiaki Video R2「先看粗样对节奏、再看成片精修」的制片流：粗样模式展示安全框、三分线、线框占位与重拍闪框。
- **Chiaki 动效原语与程序化素材库**
  - 内置 `curve.house`（`snap` / `expoOut` / `p4out` / `quintOut` / `back` / `elastic` 等）与 `move.rise` / `move.arrive` / `move.pop` / `type.slam` / `type.reveal` / `type.chars` / `type.roll` / `type.stencil` 动效原语。
  - 内置 8 种零下载程序化透明叠加层：印网网点、斜向光丝、电影取景框、旋转几何环、悬浮尘埃、逐格胶片颗粒、精细扫描线、动感斜纹条。
- **波形重拍卡点（Audio Waveform & Beat Sync）**
  - 内置 Web Audio 节奏音轨（Editorial / Kinetic / Cinema），同时支持上传本地 MP3 / WAV 自动绘制波形并标出重拍红刻线。
- **多格式确定性出片**
  - `720p 预览视频 (.webm)` & `2K 母版视频 (2560×1440 .webm)`（原生支持 24 / 60 / 120fps）
  - `独立网页片 (.film.html)` — 单文件零依赖，浏览器双击即可按设定帧率播放
  - `分镜代码 (.chiaki.json)` & `当前帧原生静帧 (.png)`
- **个人档记忆（你的习惯留在你这边）**
  - 支持在本地保存「我的要求」与「我的品味」，后续每次导演自动遵循。

---

## 快速开始

环境要求：Node.js 20+

```bash
npm install
npm run dev
```

运行自动化单元测试：

```bash
npm test
```

构建生产版本：

```bash
npm run build
```

---

## 快捷键

| 快捷键 | 功能 |
|---|---|
| `Space` | 播放 / 暂停 |
| `←` / `→` | 逐格步进（按住 `Shift` 步进 6 格） |
| `R` | 打开 / 退出审片室（自动暂停并开启画圈批注） |
| `Home` | 回到第 0 帧 |

---

## 致谢与许可

- 本项目的设计理念、工作流（一句话变片、粗样/成片、审片室画圈改片、时间轴红黄绿状态条与动效原语命名）致敬开源项目 [qianqiucn/Chiakis-video-skill](https://github.com/qianqiucn/Chiakis-video-skill)（MIT License）。
- 本项目源码采用 [MIT License](./LICENSE) 开源。
