# 幽灵堵车 · 交互式物理流模拟器 (Phantom Traffic Jam)

> 为什么高速上前面没车祸、没施工，也会莫名其妙大堵车？  
> 只需要 **1 辆主动控速留缓冲距的「海绵车」**，真的能吸干整条拥堵波吗？

👉 **在线交互试玩（免下载直接用）**：https://krlito7.github.io/phantom-jam/

![封面预览](./cover.png)

## 1. 交互模拟器（零依赖直接打开）

根目录 [`index.html`](./index.html) 是纯单文件交互网页（下载后双击即可在浏览器运行，无需任何环境）：
- **车流密度 N（16–32 辆）** 与 **人类反应灵敏度（4.0–6.8）** 实时调节
- **⚡ 轻踩 0.5s 刹车**：观察微小减速如何通过「绷紧弹簧」式的连锁反应放大成逆向传播的红色拥堵波
- **🟡 海绵金车开关**：一键开启 Stern (2018) 控速缓冲策略，看 1 辆车如何把拥堵波彻底吸干至 `0 拥堵`

## 2. 视频渲染工程复现指南（`video-project/`）

`video-project/` 包含本期 9:16 竖屏科普短片（`1080×1920 @ 60fps`）的完整代码渲染工程。

### 环境前置要求
- Node.js 18+
- `ffmpeg` 与 `ffprobe` 已加入系统 `PATH`
- 本机已安装 Microsoft Edge 或 Google Chrome（供 `playwright-core` 无头截图）

### 一键复现步骤

```bash
cd video-project
npm install                 # 安装 playwright-core 与 msedge-tts
npm run fonts               # 下载开源字体 NotoSansSC 与 JetBrainsMono（约 18MB，可选）
npm run sim                 # 校核 Bando / Sugiyama / Stern 三套物理模拟数值
npm run tts                 # 合成中文人声旁白并对齐 timeline.json
npm run events              # 导出物理事件音效节点 audio/events.json
npm run audio               # 合成 108 BPM 配乐 + 音效 + 自动避让人声混音
npm run render              # 4 路并行逐帧渲染 renders/raw.mp4
node bgm.mjs renders/raw.mp4 renders/final.mp4   # 音画合流输出最终成片
node render.mjs --stills 30.5 && npm run cover   # 生成 9:16 / 3:4 / 4:3 三规格封面
```

## 物理模型与文献依据

1. **Bando 最优速度模型（Optimal Velocity Model）**：当车流密度超过临界稳定性阈值（$\alpha < 2V'(s_0)$），微小人类反应扰动会自动放大为自持的停走型拥堵孤立波。
2. **Sugiyama et al. (2008)**, *New Journal of Physics* 10, 033001：22 辆车在 230 米环形道路以 30 km/h 行驶，无任何障碍物仍自发形成以约 20 km/h 逆向传播的拥堵团块。
3. **Stern et al. (2018)**, *Transportation Research Part C* 89, 205–221：21 辆车环形实验中，仅引入 1 辆智能控速车保持平滑缓冲距，即可吸收并消散整条停走拥堵波。
