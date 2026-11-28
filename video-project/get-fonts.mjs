// Downloads open-source SIL OFL 1.1 fonts used by index.html & make_cover.mjs into engine/fonts/.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const PROJ = path.dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = path.join(PROJ, 'engine/fonts');
fs.mkdirSync(FONTS_DIR, {recursive: true});

const BASE = 'https://raw.githubusercontent.com/google/fonts/main/ofl/';
const FILES = {
  'NotoSansSC-VF.ttf': 'notosanssc/NotoSansSC%5Bwght%5D.ttf',
  'JetBrainsMono.ttf': 'jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf',
};

for (const [name, rel] of Object.entries(FILES)) {
  const dest = path.join(FONTS_DIR, name);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 10000) {
    console.log('exists:', name);
    continue;
  }
  console.log('downloading:', name, '...');
  try {
    const res = await fetch(BASE + rel, {signal: AbortSignal.timeout(20000)});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    console.log('saved:', dest, `(${(buf.length / 1024 / 1024).toFixed(2)} MB)`);
  } catch (err) {
    console.warn(`skip ${name} (${err.message}); system fallback fonts will be used.`);
  }
}
