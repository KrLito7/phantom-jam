// 108 BPM minimal tech-science BGM + physical SFX + auto-ducked voiceover mixer
// Reads timeline.json, audio/events.json, and audio/voiceover.wav -> writes audio/full_mix.wav
// Optional CLI args: node bgm.mjs <rawVideoIn> <finalVideoOut>
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const PROJ = path.dirname(fileURLToPath(import.meta.url));
const SR = 48000;
const BPM = 108;
const BEAT = 60 / BPM;

const TL = JSON.parse(fs.readFileSync(path.join(PROJ, 'timeline.json'), 'utf8'));
const EV_DATA = JSON.parse(fs.readFileSync(path.join(PROJ, 'audio/events.json'), 'utf8'));
const DUR = TL.dur;
const N = Math.ceil((DUR + 0.15) * SR);

function noteFreq(name) {
  const map = {C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11};
  const m = /^([A-G][#b]?)(-?\d)$/.exec(name);
  return 440 * 2 ** ((map[m[1]] - 9) / 12 + (Number(m[2]) - 4));
}

const CHORDS = {
  Am9: ['A2', 'E3', 'G3', 'B3', 'C4'],
  Fmaj7: ['F2', 'C3', 'E3', 'A3', 'C4'],
  C: ['C3', 'G3', 'B3', 'E4'],
  G6: ['G2', 'D3', 'B3', 'E4'],
  Dm9: ['D3', 'A3', 'C4', 'E4', 'F4'],
  Em7: ['E2', 'B2', 'D3', 'G3', 'B3'],
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261128);
const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());

function lowpass1(x, fc) {
  const rc = 1 / (2 * Math.PI * Math.min(fc, SR / 2 - 200)), dt = 1 / SR, a = dt / (rc + dt);
  const y = new Float32Array(x.length);
  let p = 0;
  for (let i = 0; i < x.length; i++) { p += a * (x[i] - p); y[i] = p; }
  return y;
}
function highpass1(x, fc) {
  const rc = 1 / (2 * Math.PI * Math.max(fc, 20)), dt = 1 / SR, a = rc / (rc + dt);
  const y = new Float32Array(x.length);
  let py = 0, px = 0;
  for (let i = 0; i < x.length; i++) { py = a * (py + x[i] - px); px = x[i]; y[i] = py; }
  return y;
}
function placeStereo(L, R, l, r, t0, gain = 1) {
  const i0 = Math.floor(t0 * SR);
  if (i0 < 0 || i0 >= L.length) return;
  const n = Math.min(l.length, L.length - i0);
  for (let i = 0; i < n; i++) { L[i0 + i] += l[i] * gain; R[i0 + i] += r[i] * gain; }
}
function panPair(mono, p = 0) {
  const gl = Math.cos(((p + 1) * Math.PI) / 4), gr = Math.sin(((p + 1) * Math.PI) / 4);
  const l = new Float32Array(mono.length), r = new Float32Array(mono.length);
  for (let i = 0; i < mono.length; i++) { l[i] = mono[i] * gl; r[i] = mono[i] * gr; }
  return [l, r];
}

/* ---------- BGM 乐器 ---------- */
function instKick(dur = 0.42) {
  const n = Math.floor(dur * SR), x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * (48 + 145 * Math.exp(-t * 30))) / SR;
    x[i] = Math.tanh(Math.sin(ph) * Math.exp(-t * 9.5) * 1.25);
  }
  return x;
}
function instHat(open = false) {
  const d = open ? 0.22 : 0.055, n = Math.floor(d * SR), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = gauss() * Math.exp(-(i / SR) * (open ? 15 : 64));
  return highpass1(x, 6800);
}
function instRim() {
  const n = Math.floor(0.11 * SR), x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    x[i] = (Math.sin(2 * Math.PI * 410 * t) * 0.55 + gauss() * 0.3) * Math.exp(-t * 38);
  }
  return lowpass1(highpass1(x, 650), 3400);
}
function instBass(f, dur = 0.48) {
  const n = Math.floor(dur * SR), x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.01) * Math.exp(-t * 4.2);
    x[i] = (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)) * env;
  }
  return lowpass1(x, 280);
}
function instPluck(f, dur = 0.9) {
  const n = Math.floor(dur * SR), x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 3.4);
    x[i] = (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 5)) * env;
  }
  return lowpass1(x, 2600);
}
function instPad(notes, dur, cutoff) {
  const n = Math.floor(dur * SR), x = new Float32Array(n);
  const freqs = notes.map(noteFreq);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (const f of freqs) s += Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 1.003 * t);
    const att = Math.min(1, t / 0.5), rel = Math.min(1, (dur - t) / 0.6);
    x[i] = (s / (freqs.length * 1.3)) * att * rel;
  }
  return lowpass1(x, cutoff);
}

/* ---------- 物理事件 SFX ---------- */
function tone(f, dur, tau, partials = [[1, 1]], attack = 0.003) {
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  for (const [mult, amp] of partials) {
    const td = tau / (1 + 0.35 * (mult - 1));
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      out[i] += amp * Math.sin(2 * Math.PI * f * mult * t) * Math.exp(-t / td);
    }
  }
  const attN = Math.max(1, Math.floor(attack * SR));
  for (let i = 0; i < Math.min(attN, n); i++) out[i] *= i / attN;
  return out;
}

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19];
const EV = {
  tick(p) {
    const f = 440 * 2 ** ((PENTA[Math.abs(Math.floor(p.pitch || 0)) % PENTA.length] + 9) / 12);
    return panPair(tone(f, 0.32, 0.08, [[1, 1], [2.01, 0.22]]), (rand() - 0.5) * 0.5);
  },
  brake_ping(p) {
    const f = 660 * 2 ** (((p.pitch || 0) * 2) / 12);
    const x = tone(f, 0.36, 0.09, [[1, 1], [2.4, 0.3]], 0.002);
    return panPair(x, 0);
  },
  wave_rumble() {
    const dur = 1.6, n = Math.floor(dur * SR), x = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, u = t / dur;
      ph += (2 * Math.PI * (44 + 48 * Math.sin(Math.PI * u))) / SR;
      x[i] = (Math.sin(ph) * 0.7 + gauss() * 0.15) * Math.sin(Math.PI * u) * 0.55;
    }
    return panPair(lowpass1(x, 220), 0);
  },
  spring_boing() {
    const dur = 1.2, n = Math.floor(dur * SR), x = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const f = 185 + 75 * Math.sin(t * 26) * Math.exp(-t * 2.5);
      ph += (2 * Math.PI * f) / SR;
      x[i] = (Math.sin(ph) + 0.35 * Math.sin(2.03 * ph)) * Math.exp(-t * 2.8) * 0.42;
    }
    return panPair(x, 0);
  },
  sponge_chime(p) {
    const dur = 1.8, n = Math.floor(dur * SR), x = new Float32Array(n);
    const base = 523.25 * 2 ** (((p.pitch || 0) * 2) / 12);
    for (let k = 0; k < 4; k++) {
      const f = base * [1, 1.25, 1.5, 2][k];
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        x[i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-Math.max(0, t - k * 0.05) * 2.2) * (t >= k * 0.05 ? 0.22 : 0);
      }
    }
    return panPair(x, 0);
  },
  thud() {
    const n = Math.floor(0.5 * SR), x = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      ph += (2 * Math.PI * (92 * Math.exp(-t * 10) + 42)) / SR;
      x[i] = Math.sin(ph) * Math.exp(-t / 0.12) * 0.55;
    }
    return panPair(x, 0);
  },
  bloom() {
    const dur = 2.6, n = Math.floor(dur * SR), L = new Float32Array(n), R = new Float32Array(n);
    ['A3', 'E4', 'G4', 'B4', 'C5'].forEach((nm, idx) => {
      const x = tone(noteFreq(nm), dur, 1.4, [[1, 1], [2, 0.25]], 0.02);
      const [l, r] = panPair(x, ((idx % 3) - 1) * 0.4);
      for (let i = 0; i < n; i++) { L[i] += l[i] * 0.18; R[i] += r[i] * 0.18; }
    });
    return [L, R];
  },
};

const bgmL = new Float32Array(N), bgmR = new Float32Array(N);
const drmL = new Float32Array(N), drmR = new Float32Array(N);
const sfxL = new Float32Array(N), sfxR = new Float32Array(N);

/* 1. 铺底和弦按分镜分段推进 */
const S = TL.shots;
const PAD_SEGS = [
  [S[0].start, S[2].end, 'Am9', 1100, 0.18],
  [S[3].start, S[5].end, 'Dm9', 1550, 0.20],
  [S[6].start, S[6].end, 'Em7', 900, 0.14],     // 镜7 抽薄设问
  [S[7].start, S[9].end, 'Fmaj7', 1900, 0.22],   // 镜8-10 温暖科技解法
  [S[10].start, S[10].end, 'C', 1600, 0.18],     // 镜11 收尾
];
for (const [a, b, ch, fc, g] of PAD_SEGS) {
  const p = instPad(CHORDS[ch], b - a + 0.5, fc);
  placeStereo(bgmL, bgmR, p, p, a, g);
}

/* 2. 108 BPM 科技律动 */
const GROOVES = [
  [S[0].start, S[2].end, 0.65, 0.55, ['Am9', 'Fmaj7', 'C', 'G6']],
  [S[3].start, S[5].end, 0.80, 0.72, ['Dm9', 'Am9', 'Fmaj7', 'Em7']],
  [S[7].start, S[9].end, 0.90, 0.78, ['Fmaj7', 'C', 'G6', 'Am9']],
  [S[10].start, S[10].end - 0.8, 0.65, 0.48, ['C', 'G6', 'Am9', 'Fmaj7']],
];
const kS = instKick(), hC = instHat(false), hO = instHat(true), rS = instRim();
const kicks = [];

for (const [g0, g1, dens, drmLvl, prog] of GROOVES) {
  const nBeats = Math.floor((g1 - g0) / BEAT);
  for (let bi = 0; bi < nBeats; bi++) {
    const tb = g0 + bi * BEAT;
    const bar = Math.floor(bi / 4);
    const pos = bi % 4;
    const ch = CHORDS[prog[bar % prog.length]];
    const rootF = noteFreq(ch[0]);

    if (pos === 0 || (pos === 2 && dens > 0.6)) {
      placeStereo(drmL, drmR, kS, kS, tb, 0.45 * drmLvl);
      kicks.push(tb);
    }
    if (pos === 2 && drmLvl > 0.5) {
      const [rl, rr] = panPair(rS, -0.15);
      placeStereo(drmL, drmR, rl, rr, tb, 0.25 * drmLvl);
    }
    const [hl, hr] = panPair(hC, 0.2);
    placeStereo(drmL, drmR, hl, hr, tb, 0.14 * drmLvl);
    if (dens > 0.65) {
      const [ol, or] = panPair(hO, -0.2);
      placeStereo(drmL, drmR, ol, or, tb + BEAT / 2, 0.08 * drmLvl);
    }

    if (pos === 0 || pos === 2) {
      const bn = instBass(rootF < 85 ? rootF : rootF / 2, BEAT * 1.2);
      placeStereo(bgmL, bgmR, bn, bn, tb, 0.28 * dens);
    }

    const n1 = noteFreq(ch[1 + (pos % (ch.length - 1))]);
    const p1 = instPluck(n1 * 2, 0.85);
    const [pl, pr] = panPair(p1, (pos - 1.5) * 0.22);
    placeStereo(bgmL, bgmR, pl, pr, tb, 0.12 * dens);
  }
}

/* 3. 叠入物理视觉 SFX */
for (const [when, name, p] of EV_DATA.events) {
  if (!EV[name]) continue;
  const [l, r] = EV[name](p || {});
  placeStereo(sfxL, sfxR, l, r, when, 0.85 * (p?.gain ?? 1));
}

/* 4. 读取 voiceover.wav，并计算平滑侧链避让包络 */
const vBuf = fs.readFileSync(path.join(PROJ, 'audio/voiceover.wav'));
let dataOff = 0, dataBytes = 0;
for (let p = 12; p < vBuf.length - 8;) {
  const id = vBuf.toString('ascii', p, p + 4);
  const sz = vBuf.readUInt32LE(p + 4);
  if (id === 'data') { dataOff = p + 8; dataBytes = sz; break; }
  p += 8 + sz + (sz % 2);
}
const vL = new Float32Array(N), vR = new Float32Array(N);
const nVoice = Math.min(N, Math.floor(dataBytes / 4));
for (let i = 0; i < nVoice; i++) {
  vL[i] = vBuf.readInt16LE(dataOff + i * 4) / 32768;
  vR[i] = vBuf.readInt16LE(dataOff + i * 4 + 2) / 32768;
}

// 语音活跃包络 -> 平滑避让 BGM（有人声时 BGM 压到 ~-16dB，间隙恢复到 ~-7dB）
const voiceEnv = new Float32Array(N);
let env = 0;
const att = Math.exp(-1 / (0.018 * SR));
const rel = Math.exp(-1 / (0.24 * SR));
for (let i = 0; i < N; i++) {
  const lvl = Math.max(Math.abs(vL[i]), Math.abs(vR[i]));
  env = lvl > env ? att * env + (1 - att) * lvl : rel * env + (1 - rel) * lvl;
  voiceEnv[i] = env;
}

const sc = new Float32Array(N).fill(1);
for (const tk of kicks) {
  const i0 = Math.floor(tk * SR), len = Math.floor(0.24 * SR);
  for (let i = 0; i < len && i0 + i < N; i++) {
    const d = 1 - 0.35 * Math.exp(-(i / SR) / 0.08);
    if (d < sc[i0 + i]) sc[i0 + i] = d;
  }
}

const outL = new Float32Array(N), outR = new Float32Array(N);
let peak = 1e-6;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const masterFade = Math.min(1, t / 0.15) * Math.min(1, (DUR - t) / 1.1);
  const speaking = Math.min(1, voiceEnv[i] * 8.5);
  const bedGain = (0.42 - 0.25 * speaking) * masterFade;
  const sfxGain = (0.72 - 0.30 * speaking) * masterFade;

  const mixL = vL[i] * 0.92 + (bgmL[i] * sc[i] + drmL[i]) * bedGain + sfxL[i] * sfxGain;
  const mixR = vR[i] * 0.92 + (bgmR[i] * sc[i] + drmR[i]) * bedGain + sfxR[i] * sfxGain;
  outL[i] = Math.tanh(mixL * 1.05);
  outR[i] = Math.tanh(mixR * 1.05);
  peak = Math.max(peak, Math.abs(outL[i]), Math.abs(outR[i]));
}

const norm = 0.87 / peak; // ≈ -1.2 dBFS
for (let i = 0; i < N; i++) { outL[i] *= norm; outR[i] *= norm; }

const wavOut = path.join(PROJ, 'audio/full_mix.wav');
const outBuf = Buffer.alloc(44 + N * 4);
outBuf.write('RIFF', 0); outBuf.writeUInt32LE(36 + N * 4, 4); outBuf.write('WAVEfmt ', 8);
outBuf.writeUInt32LE(16, 16); outBuf.writeUInt16LE(1, 20); outBuf.writeUInt16LE(2, 22);
outBuf.writeUInt32LE(SR, 24); outBuf.writeUInt32LE(SR * 4, 28); outBuf.writeUInt16LE(4, 32); outBuf.writeUInt16LE(16, 34);
outBuf.write('data', 36); outBuf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  outBuf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(outL[i] * 32767))), 44 + i * 4);
  outBuf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(outR[i] * 32767))), 46 + i * 4);
}
fs.writeFileSync(wavOut, outBuf);
console.log(`audio/full_mix.wav ready (${DUR.toFixed(2)}s, peak -1.2 dBFS)`);

const vidIn = process.argv[2];
const vidOut = process.argv[3];
if (vidIn && vidOut && fs.existsSync(vidIn)) {
  const r = spawnSync('ffmpeg', [
    '-v', 'error', '-y', '-i', vidIn, '-i', wavOut,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '224k', '-shortest', '-movflags', '+faststart', vidOut,
  ], {stdio: 'inherit'});
  if (r.status !== 0) process.exit(r.status);
  console.log('muxed final:', vidOut);
}
