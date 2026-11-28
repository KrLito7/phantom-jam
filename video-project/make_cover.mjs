// Generates 9:16 (1080x1920), 3:4 (1080x1440), and 4:3 (1440x1080) covers
// using the clean ring centerpiece cropped from review/s_0030.50.png.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const PROJ = path.dirname(fileURLToPath(import.meta.url));
const COVER_DIR = path.join(PROJ, 'cover');
fs.mkdirSync(COVER_DIR, {recursive: true});

const stillPath = path.join(PROJ, 'review/s_0030.50.png');
if (!fs.existsSync(stillPath)) {
  throw new Error('Missing review/s_0030.50.png — run `node render.mjs --stills 30.5` first.');
}
const bgB64 = fs.readFileSync(stillPath).toString('base64');

const fontsDir = path.join(PROJ, 'engine/fonts');
const sansPath = path.join(fontsDir, 'NotoSansSC-VF.ttf');
const monoPath = path.join(fontsDir, 'JetBrainsMono.ttf');
const fontCss = [
  fs.existsSync(sansPath) ? `@font-face{font-family:"VK Sans";src:url("file:///${sansPath.replace(/\\/g, '/')}");font-weight:100 900}` : '',
  fs.existsSync(monoPath) ? `@font-face{font-family:"VK Mono";src:url("file:///${monoPath.replace(/\\/g, '/')}");font-weight:100 800}` : '',
].join('\n');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${fontCss}
html,body{margin:0;background:#070A12}
</style></head><body>
<canvas id="c"></canvas>
<script>
let SRC = null;
async function ensureSrc() {
  if (SRC) return SRC;
  await document.fonts.ready;
  SRC = new Image();
  SRC.src = "data:image/png;base64,${bgB64}";
  await new Promise(r => SRC.onload = r);
  return SRC;
}

function paintBg(x, w, h) {
  x.fillStyle = '#070A12';
  x.fillRect(0, 0, w, h);
  const g = x.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.65);
  g.addColorStop(0, 'rgba(13, 28, 54, 0.55)');
  g.addColorStop(1, 'rgba(7, 10, 18, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  // Subtle stars
  for (let i = 0; i < 160; i++) {
    const px = ((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1 * w;
    const py = ((Math.sin(i * 269.5 + 183.3) * 43758.5453) % 1 + 1) % 1 * h;
    x.fillStyle = 'rgba(200,225,255,' + (0.12 + (i % 5) * 0.06) + ')';
    x.fillRect(px, py, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1);
  }
}

// 仅裁剪 s_0030.50.png 中央纯净的环形赛道（不含顶部header和底部字幕），避免文字重影
function drawRingCenterpiece(x, src, cx, cy, targetW) {
  const sx = 95, sy = 235, sw = 810, sh = 775;
  const dw = targetW;
  const dh = targetW * (sh / sw);
  x.save();
  x.drawImage(src, sx, sy, sw, sh, cx - dw / 2, cy - dh / 2, dw, dh);
  // 边缘轻柔暗角融进背景
  const rad = Math.max(dw, dh) * 0.52;
  const vg = x.createRadialGradient(cx, cy, rad * 0.72, cx, cy, rad * 1.04);
  vg.addColorStop(0, 'rgba(7,10,18,0)');
  vg.addColorStop(1, 'rgba(7,10,18,1)');
  x.fillStyle = vg;
  x.fillRect(cx - dw / 2 - 4, cy - dh / 2 - 4, dw + 8, dh + 8);
  x.restore();
}

window.render916 = async function() {
  const src = await ensureSrc();
  const c = document.getElementById('c');
  c.width = 1080; c.height = 1920;
  const x = c.getContext('2d');
  paintBg(x, 1080, 1920);
  drawRingCenterpiece(x, src, 500, 658, 790);

  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '700 30px "VK Mono", "VK Sans"';
  x.fillStyle = '#5CE1FF';
  x.fillText('PHYSICS SIM · 物理流可视化', 500, 140);

  x.font = '800 54px "VK Sans"';
  x.fillStyle = '#F8F9F8';
  x.fillText('前面没车祸、没施工', 500, 215);

  x.font = '900 94px "VK Sans"';
  x.shadowColor = 'rgba(255, 59, 107, 0.45)';
  x.shadowBlur = 24;
  x.fillStyle = '#FF3B6B';
  x.fillText('高速为什么', 500, 1185);

  x.shadowColor = 'rgba(255, 209, 102, 0.45)';
  x.fillStyle = '#FFD166';
  x.fillText('自己堵死了？', 500, 1300);

  x.shadowBlur = 0;
  x.font = '700 36px "VK Sans"';
  x.fillStyle = '#D9E4F5';
  x.fillText('40 车物理模拟 · 只需 1 辆车就能破局', 500, 1415);
};

window.render34 = async function() {
  const src = await ensureSrc();
  const c = document.getElementById('c');
  c.width = 1080; c.height = 1440;
  const x = c.getContext('2d');
  paintBg(x, 1080, 1440);
  drawRingCenterpiece(x, src, 540, 625, 710);

  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '700 28px "VK Mono", "VK Sans"';
  x.fillStyle = '#5CE1FF';
  x.fillText('PHYSICS SIM · 物理流可视化', 540, 125);

  x.font = '800 50px "VK Sans"';
  x.fillStyle = '#F8F9F8';
  x.fillText('前面没车祸、没施工', 540, 200);

  x.font = '900 90px "VK Sans"';
  x.shadowColor = 'rgba(255, 59, 107, 0.45)';
  x.shadowBlur = 22;
  x.fillStyle = '#FF3B6B';
  x.fillText('高速为什么', 540, 1060);

  x.shadowColor = 'rgba(255, 209, 102, 0.45)';
  x.fillStyle = '#FFD166';
  x.fillText('自己堵死了？', 540, 1172);

  x.shadowBlur = 0;
  x.font = '700 34px "VK Sans"';
  x.fillStyle = '#D9E4F5';
  x.fillText('40 车物理模拟 · 只需 1 辆车就能破局', 540, 1285);
};

window.render43 = async function() {
  const src = await ensureSrc();
  const c = document.getElementById('c');
  c.width = 1440; c.height = 1080;
  const x = c.getContext('2d');
  paintBg(x, 1440, 1080);
  drawRingCenterpiece(x, src, 1040, 540, 740);

  x.textAlign = 'left';
  x.textBaseline = 'middle';
  const lx = 84;

  x.font = '700 26px "VK Mono", "VK Sans"';
  x.fillStyle = '#5CE1FF';
  x.fillText('PHYSICS SIM · 物理流可视化', lx, 185);

  x.font = '800 44px "VK Sans"';
  x.fillStyle = '#F8F9F8';
  x.fillText('前面没车祸、没施工', lx, 265);

  x.font = '900 92px "VK Sans"';
  x.shadowColor = 'rgba(255, 59, 107, 0.45)';
  x.shadowBlur = 24;
  x.fillStyle = '#FF3B6B';
  x.fillText('高速为什么', lx, 425);

  x.shadowColor = 'rgba(255, 209, 102, 0.45)';
  x.fillStyle = '#FFD166';
  x.fillText('自己堵死了？', lx, 545);

  x.shadowBlur = 0;
  x.strokeStyle = 'rgba(255, 209, 102, 0.45)';
  x.lineWidth = 2;
  x.beginPath(); x.moveTo(lx, 640); x.lineTo(lx + 420, 640); x.stroke();

  x.font = '700 32px "VK Sans"';
  x.fillStyle = '#D9E4F5';
  x.fillText('40 车物理模拟 · 只需 1 辆车破局', lx, 715);

  x.font = '500 22px "VK Mono", "VK Sans"';
  x.fillStyle = '#8E9AAF';
  x.fillText('Sugiyama (2008) · Stern (2018)', lx, 845);
};
</script></body></html>`;

const tmpHtml = path.join(COVER_DIR, '_cover.html');
fs.writeFileSync(tmpHtml, html, 'utf8');

async function launchBrowser() {
  for (const ch of ['msedge', 'chrome', undefined]) {
    try { return await chromium.launch({...(ch ? {channel: ch} : {}), headless: true}); } catch {}
  }
  throw new Error('Could not launch Edge, Chrome, or Playwright Chromium.');
}
const browser = await launchBrowser();
const page = await browser.newPage({viewport: {width: 1440, height: 1920}, deviceScaleFactor: 1});
await page.goto('file:///' + tmpHtml.replace(/\\/g, '/'));

const specs = [
  {fn: 'render916', w: 1080, h: 1920, file: '封面-9x16.png'},
  {fn: 'render34', w: 1080, h: 1440, file: '封面-3x4.png'},
  {fn: 'render43', w: 1440, h: 1080, file: '封面-4x3.png'},
];
for (const s of specs) {
  await page.setViewportSize({width: s.w, height: s.h});
  await page.evaluate((f) => window[f](), s.fn);
  const out = path.join(COVER_DIR, s.file);
  await page.screenshot({path: out, type: 'png'});
  console.log('cover saved:', out);
}

await browser.close();
fs.unlinkSync(tmpHtml);
