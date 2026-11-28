// Synthesizes crisp Chinese voiceover lines via msedge-tts, trims dead silence,
// measures exact durations with ffprobe, and builds timeline.json + audio/voiceover.wav.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {MsEdgeTTS, OUTPUT_FORMAT} from 'msedge-tts';

const PROJ = path.dirname(fileURLToPath(import.meta.url));
const VOICE_DIR = path.join(PROJ, 'audio/voice');
fs.mkdirSync(VOICE_DIR, {recursive: true});

const LINES = [
  {
    id: 's01',
    minDur: 3.8,
    lead: 0.35,
    tail: 0.35,
    tts: '我跑了个模拟：半秒轻刹，高速瞬间瘫了！',
    sub1: '我跑了个模拟：',
    sub2: '半秒轻刹，高速{!瞬间瘫了}！',
    big: '半秒轻刹 整路瘫痪',
    bigTone: 'rose',
  },
  {
    id: 's02',
    minDur: 5.0,
    lead: 0.25,
    tail: 0.45,
    tts: '跑高速堵半小时，开到头前面啥事没有，你肯定遇过。',
    sub1: '跑高速堵半小时，开到头啥事没有，',
    sub2: '你肯定遇过。',
    big: '前面根本啥事没有',
    bigTone: 'ink',
  },
  {
    id: 's03',
    minDur: 6.2,
    lead: 0.30,
    tail: 0.50,
    tts: '2008年日本实测：22辆车绕圈匀速跑，没人捣乱，照样自己堵死。',
    sub1: '2008 年日本实测：22 辆车绕圈匀速跑，',
    sub2: '没人捣乱，照样{!自己堵死}。',
    big: '22 辆车 自己堵死',
    bigTone: 'rose',
  },
  {
    id: 's04',
    minDur: 5.8,
    lead: 0.25,
    tail: 0.55,
    tts: '物理上叫幽灵堵车。把车流想成一根绷紧的弹簧，一下就懂。',
    sub1: '物理上叫{!幽灵堵车}。',
    sub2: '把车流想成一根{绷紧的弹簧}，秒懂。',
    big: '车流 ＝ 绷紧的弹簧',
    bigTone: 'gold',
  },
  {
    id: 's05',
    minDur: 6.5,
    lead: 0.25,
    tail: 0.55,
    tts: '人反应慢半拍，前车减一分，你怕追尾就刹两分，级级放大。',
    sub1: '人反应慢半拍，前车减一分，',
    sub2: '你怕追尾就刹两分，{!级级放大}。',
    big: '越往后 刹得越狠',
    bigTone: 'rose',
  },
  {
    id: 's06',
    minDur: 6.5,
    lead: 0.25,
    tail: 0.55,
    tts: '看这团红波：车往前开，堵车却以每小时20公里往后倒着跑。',
    sub1: '看这团红波：车在往前开，',
    sub2: '堵车却以 {20 km/h} {!往后倒着跑}。',
    big: '堵车在往后倒着跑',
    bigTone: 'rose',
  },
  {
    id: 's07',
    minDur: 5.5,
    lead: 0.25,
    tail: 0.50,
    tts: '这死循环怎么破？非得全员自动驾驶吗？其实只要一辆车。',
    sub1: '死循环怎么破？非得全员自动驾驶？',
    sub2: '其实，只要 {1 辆车}。',
    big: '破局 只要 1 辆车',
    bigTone: 'gold',
  },
  {
    id: 's08',
    minDur: 6.8,
    lead: 0.25,
    tail: 0.55,
    tts: '2018年21辆车实测：放进1辆控速车，主动留缓冲距，绝不急刹。',
    sub1: '2018 年 21 辆车实测：放进 {1 辆控速车}，',
    sub2: '主动留缓冲距，绝不急刹。',
    big: '主动留缓冲 不急刹',
    bigTone: 'gold',
  },
  {
    id: 's09',
    minDur: 6.2,
    lead: 0.25,
    tail: 0.65,
    tts: '看这颗金点，像海绵一样，两圈就把整条红波彻底吸干！',
    sub1: '看这颗金点，像{海绵}一样，',
    sub2: '两圈就把整条红波{彻底吸干}！',
    big: '海绵车 吸干红波',
    bigTone: 'gold',
  },
  {
    id: 's10',
    minDur: 6.5,
    lead: 0.25,
    tail: 0.55,
    tts: '下次遇堵车，别死贴前车，留出缓冲距，你就能吞掉拥堵波。',
    sub1: '下次遇堵车，别死贴前车，',
    sub2: '留出{缓冲距}，你就能吞掉拥堵波。',
    big: '留缓冲距 ＝ 消拥堵波',
    bigTone: 'gold',
  },
  {
    id: 's11',
    minDur: 6.6,
    lead: 0.25,
    tail: 0.85,
    tts: '这个模拟网页打包好了，评论区扣堵车自己调参数。高速你最烦哪种车？',
    sub1: '模拟网页打包好了，扣「{堵车}」自己调参数。',
    sub2: '高速上，你最烦哪种车？',
    big: '扣「堵车」自取模拟网页',
    bigTone: 'gold',
  },
];

function probeDur(file) {
  const r = spawnSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ], {encoding: 'utf8'});
  if (r.status !== 0) throw new Error(r.stderr);
  return parseFloat(r.stdout.trim());
}

const tts = new MsEdgeTTS();
await tts.setMetadata('zh-CN-YunxiNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

let cursor = 0;
const shots = [];

for (const item of LINES) {
  const tmpDir = path.join(VOICE_DIR, `_tmp_${item.id}`);
  fs.mkdirSync(tmpDir, {recursive: true});
  await tts.toFile(tmpDir, item.tts, {rate: '+16%', pitch: '+0Hz'});
  const rawMp3 = path.join(tmpDir, 'audio.mp3');
  const wavPath = path.join(VOICE_DIR, `${item.id}.wav`);

  // Trim dead silence at both ends and resample to 48kHz mono WAV
  const ff = spawnSync('ffmpeg', [
    '-v', 'error', '-y', '-i', rawMp3,
    '-af', 'silenceremove=start_periods=1:start_silence=0.04:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_silence=0.04:start_threshold=-42dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=9',
    '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath,
  ], {encoding: 'utf8'});
  if (ff.status !== 0) throw new Error(`ffmpeg failed on ${item.id}: ${ff.stderr}`);
  fs.rmSync(tmpDir, {recursive: true, force: true});

  const voiceDur = probeDur(wavPath);
  const shotDur = Math.max(item.minDur, +(item.lead + voiceDur + item.tail).toFixed(2));
  const start = +cursor.toFixed(2);
  const end = +(cursor + shotDur).toFixed(2);
  const voiceStart = +(start + item.lead).toFixed(2);
  const voiceEnd = +(voiceStart + voiceDur).toFixed(2);
  cursor = end;

  shots.push({
    id: item.id,
    start,
    end,
    dur: shotDur,
    voiceStart,
    voiceEnd,
    voiceDur: +voiceDur.toFixed(3),
    wav: `audio/voice/${item.id}.wav`,
    tts: item.tts,
    sub1: item.sub1,
    sub2: item.sub2,
    big: item.big,
    bigTone: item.bigTone,
  });
  console.log(`${item.id}: [${start.toFixed(2)} - ${end.toFixed(2)}] (dur ${shotDur.toFixed(2)}s, voice ${voiceDur.toFixed(2)}s)`);
}

tts.close();

const totalDur = +cursor.toFixed(2);
const timeline = {fps: 60, width: 1080, height: 1920, dur: totalDur, shots};
const tlJson = JSON.stringify(timeline, null, 2);
fs.writeFileSync(path.join(PROJ, 'timeline.json'), tlJson, 'utf8');
fs.writeFileSync(path.join(PROJ, 'timeline.js'), `window.TIMELINE = ${tlJson};\n`, 'utf8');

// Build master 48kHz stereo voiceover.wav aligned to timeline
const SR = 48000;
const totalSamples = Math.ceil((totalDur + 0.1) * SR);
const outL = new Float32Array(totalSamples);
const outR = new Float32Array(totalSamples);

for (const s of shots) {
  const buf = fs.readFileSync(path.join(PROJ, s.wav));
  let p = 12;
  let dataStart = 0;
  let dataSize = 0;
  while (p < buf.length - 8) {
    const id = buf.toString('ascii', p, p + 4);
    const sz = buf.readUInt32LE(p + 4);
    if (id === 'data') { dataStart = p + 8; dataSize = sz; break; }
    p += 8 + sz + (sz % 2);
  }
  const nSamp = Math.floor(dataSize / 2);
  const i0 = Math.floor(s.voiceStart * SR);
  for (let i = 0; i < nSamp && i0 + i < totalSamples; i++) {
    const v = buf.readInt16LE(dataStart + i * 2) / 32768;
    outL[i0 + i] += v;
    outR[i0 + i] += v;
  }
}

const masterWav = path.join(PROJ, 'audio/voiceover.wav');
const wavBuf = Buffer.alloc(44 + totalSamples * 4);
wavBuf.write('RIFF', 0); wavBuf.writeUInt32LE(36 + totalSamples * 4, 4); wavBuf.write('WAVEfmt ', 8);
wavBuf.writeUInt32LE(16, 16); wavBuf.writeUInt16LE(1, 20); wavBuf.writeUInt16LE(2, 22);
wavBuf.writeUInt32LE(SR, 24); wavBuf.writeUInt32LE(SR * 4, 28); wavBuf.writeUInt16LE(4, 32); wavBuf.writeUInt16LE(16, 34);
wavBuf.write('data', 36); wavBuf.writeUInt32LE(totalSamples * 4, 40);
for (let i = 0; i < totalSamples; i++) {
  wavBuf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(outL[i] * 32767))), 44 + i * 4);
  wavBuf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(outR[i] * 32767))), 46 + i * 4);
}
fs.writeFileSync(masterWav, wavBuf);
console.log(`TOTAL DUR: ${totalDur.toFixed(2)}s -> timeline.json & audio/voiceover.wav`);
process.exit(0);
