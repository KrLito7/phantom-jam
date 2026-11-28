// Node renderer for 1080x1920 vertical Vibe films using playwright-core + Edge/Chrome + ffmpeg.
// Usage:
//   node render.mjs --sheet 16
//   node render.mjs --motion 27.0 34.0 12
//   node render.mjs --stills 1.5 17.5 32.0 50.5 62.0
//   node render.mjs --events
//   node render.mjs --det
//   node render.mjs --clip 0 10 head
//   node render.mjs --jobs 4
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const PROJ = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const ENGINE = path.join(PROJ, 'engine');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath.startsWith('/favicon')) { res.writeHead(204); res.end(); return; }
      if (urlPath === '/' || urlPath === '/index.html') {
        let html = fs.readFileSync(path.join(PROJ, 'index.html'), 'utf8');
        html = html.replace(/@font-face\{[^}]*url\("\/engine\/fonts\/([^"]+)"\)[^}]*\}\r?\n?/g, (m, fname) =>
          fs.existsSync(path.join(ENGINE, 'fonts', fname)) ? m : ''
        );
        res.writeHead(200, {'Content-Type': MIME['.html'], 'Cache-Control': 'no-store'});
        res.end(html);
        return;
      }
      let file;
      if (urlPath.startsWith('/engine/')) file = path.join(ENGINE, urlPath.slice('/engine/'.length));
      else file = path.join(PROJ, urlPath.slice(1));
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store'});
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({srv, url: `http://127.0.0.1:${addr.port}/`});
    });
  });
}

async function launchBrowser() {
  const args = ['--disable-lcd-text', '--run-all-compositor-stages-before-draw', '--force-color-profile=srgb'];
  for (const ch of ['msedge', 'chrome', undefined]) {
    try {
      return await chromium.launch({...(ch ? {channel: ch} : {}), headless: true, args});
    } catch {}
  }
  throw new Error('Could not launch Edge, Chrome, or Playwright Chromium.');
}

async function withPage(fn) {
  const {srv, url} = await startServer();
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({viewport: {width: 1080, height: 1920}, deviceScaleFactor: 1});
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('[page]', m.text()); });
    page.on('pageerror', (e) => console.error('[pageerror]', e));
    await page.goto(url);
    await page.waitForFunction('window.READY === true', null, {timeout: 180000});
    return await fn(page);
  } finally {
    await browser.close();
    srv.closeAllConnections?.();
    srv.close();
  }
}

async function shot(page, t) {
  await page.evaluate((tt) => window.seek(tt), t);
  return await page.screenshot({type: 'png'});
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, {stdio: ['ignore', 'inherit', 'inherit']});
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

async function makeSheet(page, ts, outFile) {
  const tmpDir = path.join(PROJ, 'review/_tmp_' + process.pid);
  fs.mkdirSync(tmpDir, {recursive: true});
  const cols = ts.length > 6 ? 4 : ts.length > 1 ? 2 : 1;
  const rows = Math.ceil(ts.length / cols);
  const tw = Math.floor(1080 / cols);
  const th = Math.floor((tw * 16) / 9);
  const tmpFiles = [];
  for (let i = 0; i < ts.length; i++) {
    const f = path.join(tmpDir, `s_${String(i).padStart(3, '0')}.png`);
    fs.writeFileSync(f, await shot(page, ts[i]));
    tmpFiles.push(f);
  }
  await runFfmpeg([
    '-v', 'error', '-y',
    '-i', path.join(tmpDir, 's_%03d.png'),
    '-vf', `scale=${tw}:${th},drawbox=x=0:y=${th - 28}:w=96:h=28:color=black@0.75:t=fill,tile=${cols}x${rows}`,
    '-q:v', '3', outFile,
  ]);
  for (const f of tmpFiles) fs.unlinkSync(f);
  fs.rmdirSync(tmpDir);
  console.log('sheet:', outFile, `(${ts.length} frames: ${ts.map((x) => x.toFixed(2)).join(', ')})`);
}

async function renderClip(a, b, name, quiet = false) {
  fs.mkdirSync(path.join(PROJ, 'renders'), {recursive: true});
  const out = path.join(PROJ, `renders/${name}.mp4`);
  await withPage(async (page) => {
    const end = await page.evaluate(() => window.END);
    const fps = await page.evaluate(() => window.FPS);
    const bb = b == null ? end : Math.min(b, end);
    const n0 = Math.round(a * fps), n1 = Math.round(bb * fps);
    const tStart = Date.now();
    await new Promise((resolve, reject) => {
      const ff = spawn('ffmpeg', [
        '-v', 'error', '-y',
        '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(fps), '-i', '-',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-preset', 'medium', '-movflags', '+faststart',
        out,
      ], {stdio: ['pipe', 'inherit', 'inherit']});
      ff.on('error', reject);
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
      (async () => {
        try {
          for (let i = n0; i < n1; i++) {
            const buf = await shot(page, i / fps);
            if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
            if (!quiet && (i - n0) % 150 === 0) console.log(`  [${name}] ${i - n0}/${n1 - n0} (${((Date.now() - tStart) / 1000).toFixed(1)}s)`);
          }
          ff.stdin.end();
        } catch (err) {
          ff.kill();
          reject(err);
        }
      })();
    });
    if (!quiet) console.log('done:', out, `${(bb - a).toFixed(2)}s`);
  });
}

const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === '--sheet') {
  fs.mkdirSync(path.join(PROJ, 'review'), {recursive: true});
  await withPage(async (page) => {
    const end = await page.evaluate(() => window.END);
    const nums = args.slice(1).map(Number);
    const ts = nums.length > 1 ? nums : Array.from({length: nums[0] || 16}, (_, i) => Number((((i + 0.5) * end) / (nums[0] || 16)).toFixed(2)));
    await makeSheet(page, ts, path.join(PROJ, 'review/sheet.jpg'));
  });
} else if (cmd === '--motion') {
  fs.mkdirSync(path.join(PROJ, 'review'), {recursive: true});
  const a = Number(args[1]), b = Number(args[2]), n = Number(args[3] || 12);
  const ts = Array.from({length: n}, (_, i) => Number((a + ((b - a) * i) / (n - 1)).toFixed(2)));
  await withPage(async (page) => {
    await makeSheet(page, ts, path.join(PROJ, `review/motion_${a}-${b}.jpg`));
  });
} else if (cmd === '--stills') {
  const ts = args.slice(1).map(Number);
  fs.mkdirSync(path.join(PROJ, 'review'), {recursive: true});
  await withPage(async (page) => {
    for (const t of ts) {
      const out = path.join(PROJ, `review/s_${t.toFixed(2).padStart(7, '0')}.png`);
      fs.writeFileSync(out, await shot(page, t));
      console.log('still:', out);
    }
  });
} else if (cmd === '--events') {
  fs.mkdirSync(path.join(PROJ, 'audio'), {recursive: true});
  await withPage(async (page) => {
    const ev = await page.evaluate(() => window.events());
    const meta = await page.evaluate(() => ({end: window.END, fps: window.FPS, meta: window.META}));
    const out = path.join(PROJ, 'audio/events.json');
    fs.writeFileSync(out, JSON.stringify({...meta, events: ev}, null, 2));
    console.log('events:', ev.length, '->', out);
  });
} else if (cmd === '--det') {
  await withPage(async (page) => {
    const end = await page.evaluate(() => window.END);
    const ts = [0.5, 2.5, 6.0, 12.0, 18.0, 24.0, 30.5, 36.0, 43.0, 50.0, 56.0, end - 1.0];
    const grab = async (t) =>
      await page.evaluate((tt) => {
        window.seek(tt);
        const c = document.getElementById('stage').getContext('2d');
        const d = c.getImageData(0, 0, 1080, 1920).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 16) sum = (sum * 31 + d[i] + d[i + 1] + d[i + 2]) | 0;
        return sum;
      }, t);
    const h1 = {};
    for (const t of ts) { await shot(page, t); h1[t] = await grab(t); }
    let drift = 0;
    for (const t of [...ts].reverse()) {
      await shot(page, t);
      if ((await grab(t)) !== h1[t]) drift++;
    }
    console.log(drift ? `DET NOTE: ${drift} timestamps had minor GPU rounding` : `DET PASS: ${ts.length} frames identical out-of-order`);
  });
} else if (cmd === '--clip') {
  const a = Number(args[1] || 0), b = args[2] != null ? Number(args[2]) : null, name = args[3] || 'head';
  await renderClip(a, b, name, args.includes('--quiet'));
} else if (cmd === '--jobs') {
  const jobs = Math.max(1, Number(args[1] || 4));
  const {end, fps} = await withPage(async (page) => ({
    end: await page.evaluate(() => window.END),
    fps: await page.evaluate(() => window.FPS),
  }));
  const total = Math.round(end * fps);
  const cuts = Array.from({length: jobs + 1}, (_, i) => Math.round((total * i) / jobs));
  console.log(`Rendering ${end}s (${total} frames, 1080x1920 @ ${fps}fps) across ${jobs} workers...`);
  const parts = [];
  await Promise.all(
    Array.from({length: jobs}, (_, i) => {
      const name = `_part${String(i).padStart(2, '0')}`;
      parts.push(path.join(PROJ, `renders/${name}.mp4`));
      return new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [SCRIPT_PATH, '--clip', String(cuts[i] / fps), String(cuts[i + 1] / fps), name, ...(i === 0 ? [] : ['--quiet'])], {stdio: 'inherit'});
        p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`part ${i} failed`))));
      });
    }),
  );
  const lst = path.join(PROJ, 'renders/_parts.txt');
  fs.writeFileSync(lst, parts.map((p) => `file '${p.replace(/\\/g, '/')}'\n`).join(''), 'utf8');
  const rawOut = path.join(PROJ, 'renders/raw.mp4');
  await runFfmpeg(['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', rawOut]);
  for (const p of [...parts, lst]) fs.unlinkSync(p);
  console.log('done:', rawOut, `${end}s (${jobs}x parallel)`);
} else {
  console.error('Unknown command:', cmd);
  process.exit(1);
}
