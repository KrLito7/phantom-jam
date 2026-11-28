/* sim.js — 确定性环形交通流物理引擎（Bando OVM + 安全防撞 + 2018 Stern 控速缓冲车）
 * 挂载在 window.SIM_DATA 上，供 film.js 任意 seek(t) 零状态重放。
 * 同时支持在 Node 下直接运行做数值核验：`node sim.js`
 */
(function (G) {
  'use strict';

  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function simulateRing(cfg) {
    const {
      N,
      L,
      dur,
      fps = 60,
      substeps = 6,
      vmax = 24.0,
      hc = 9.2,
      w = 2.0,
      alpha = 1.9,
      sMin = 4.4,
      seed = 2026,
      perturbation = null,
      sponge = null,
      simSpeedScale = 1.0, // 函数或数值：支持分段加速（如镜 9 的 2.5x 延时消波）
    } = cfg;

    const totalFrames = Math.ceil(dur * fps) + 2;
    const s0 = L / N;
    const tanhHcW = Math.tanh((hc - sMin) / w);

    const V = (s) => {
      if (s <= sMin) return 0;
      const raw = Math.tanh((s - hc) / w) + tanhHcW;
      const norm = 1 + tanhHcW;
      return Math.max(0, vmax * (raw / norm));
    };

    const vEq = V(s0);
    const x = new Float64Array(N);
    const v = new Float64Array(N);
    const aArr = new Float64Array(N);
    const rand = createRng(seed);

    for (let i = 0; i < N; i++) {
      x[i] = i * s0 + (cfg.initJitter ? (rand() - 0.5) * cfg.initJitter : 0);
      v[i] = vEq;
    }

    const frames = new Array(totalFrames);

    function recordFrame(fIdx) {
      const pos = new Float32Array(N);
      const spd = new Float32Array(N);
      const acc = new Float32Array(N);
      const gap = new Float32Array(N);
      let sumV = 0;
      let minV = 1e9;
      let jamCount = 0;
      let jamSin = 0;
      let jamCos = 0;
      let jamWeight = 0;

      for (let i = 0; i < N; i++) {
        const px = ((x[i] % L) + L) % L;
        const nx = ((x[(i + 1) % N] % L) + L) % L;
        let g = nx - px;
        if (g <= 0) g += L;
        pos[i] = px;
        spd[i] = v[i];
        acc[i] = aArr[i];
        gap[i] = g;
        sumV += v[i];
        if (v[i] < minV) minV = v[i];
        if (v[i] < vEq * 0.52) jamCount++;

        const deficit = Math.max(0, 1 - v[i] / (vEq * 0.72));
        const wgt = deficit * deficit;
        if (wgt > 0.02) {
          const ang = (px / L) * Math.PI * 2;
          jamSin += Math.sin(ang) * wgt;
          jamCos += Math.cos(ang) * wgt;
          jamWeight += wgt;
        }
      }

      const jamAngle = jamWeight > 0.25 ? Math.atan2(jamSin, jamCos) : null;
      frames[fIdx] = {
        pos,
        spd,
        acc,
        gap,
        avgV: sumV / N,
        minV,
        vEq,
        jamCount,
        jamWeight,
        jamAngle,
      };
    }

    for (let f = 0; f < totalFrames; f++) {
      recordFrame(f);
      const scale = typeof simSpeedScale === 'function' ? simSpeedScale(f / fps) : simSpeedScale;
      const dt = scale / (fps * substeps);
      for (let sub = 0; sub < substeps; sub++) {
        const t = f / fps + (sub / substeps) / fps;
        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          let s = x[j] - x[i];
          if (s <= 0) s += L;
          const dv = v[j] - v[i];

          let a = alpha * (V(s) - v[i]);
          if (dv < 0 && s < hc + 3.0) {
            a += 0.35 * dv;
          }

          if (s < sMin + 1.6) {
            const pen = (sMin + 1.6 - s) / 1.6;
            a -= 18.0 * pen * pen;
            if (dv < 0) a += 3.0 * dv * pen;
          }

          if (perturbation) {
            a += perturbation(t, i, x[i], v[i], s, dv, rand);
          }

          // Stern (2018) Follower-Stopper 海绵控速车
          if (sponge && i === sponge.idx && t >= sponge.onTime) {
            const blend = Math.min(1, (t - sponge.onTime) / (sponge.rampDur || 0.5));
            const sSafe = Math.max(0.1, s - (sMin + 1.5));
            const vLead = v[j];
            const ph = Math.min(1, Math.max(0, (t - sponge.onTime - (sponge.holdWait || 5.0)) / (sponge.rampUp || 4.0)));
            const vc = sponge.vHold + (sponge.vEnd - sponge.vHold) * (ph * ph * (3 - 2 * ph));
            let vCmd = vc;
            if (sSafe <= 5.0) {
              vCmd = Math.min(vc, Math.max(1.5, vLead * 0.95));
            } else if (sSafe < 20.0) {
              const u = (sSafe - 5.0) / 15.0;
              const vl = Math.min(vc, vLead + 1.5);
              vCmd = vl + (vc - vl) * (u * u * (3 - 2 * u));
            }
            const aSponge = 2.5 * (vCmd - v[i]);
            a = a * (1 - blend) + aSponge * blend;
          }

          a = Math.max(-16.0, Math.min(6.5, a));
          aArr[i] = a;
        }

        for (let i = 0; i < N; i++) {
          v[i] = Math.max(0, v[i] + aArr[i] * dt);
          x[i] += v[i] * dt;
        }

        for (let i = 0; i < N; i++) {
          const j = (i + 1) % N;
          let s = x[j] - x[i];
          if (s <= 0) s += L;
          if (s < sMin * 0.86) {
            v[i] = Math.min(v[i], v[j] * 0.85);
          }
        }
      }
    }

    return { N, L, s0, vEq, fps, dur, frames };
  }

  function buildAllSims() {
    // 1. 主模拟 A：40 车环形高速，L=540m (s0=13.5m)
    // t=0.30s 领头车 #0 轻刹 0.55s，t=2.5s 已爆出红车、t=3.5s 连环刹停，持续到 40s 稳定保持逆行拥堵波
    const simA = simulateRing({
      N: 40,
      L: 540,
      dur: 42.0,
      fps: 60,
      substeps: 6,
      simSpeedScale: 1.9,
      vmax: 25.0,
      hc: 12.6,
      w: 2.4,
      alpha: 1.75,
      sMin: 4.4,
      seed: 1001,
      perturbation(t, i) {
        if (i === 0 && t >= 0.25 && t <= 0.85) return -18.0;
        return 0;
      },
    });

    // 2. 2008 Sugiyama 实验：22 辆车，230m 周长，30 km/h
    const simSugiyama = simulateRing({
      N: 22,
      L: 230,
      dur: 12.0,
      fps: 60,
      substeps: 6,
      simSpeedScale: 2.1,
      vmax: 11.2,
      hc: 8.6,
      w: 1.65,
      alpha: 1.45,
      sMin: 4.3,
      initJitter: 0.25,
      seed: 2008,
      perturbation(t, i, xi, vi, s, dv, rand) {
        if (i === 5 && t >= 1.1 && t <= 1.7) return -9.0;
        if (t > 0.4 && t < 2.2) return (rand() - 0.5) * 0.5;
        return 0;
      },
    });

    // 3. 2018 Stern 实验：21 辆车（20 人工 + 1 金车），L=280m
    // simT=14..20s 为充分拥堵期（对应镜 7）；simT=20s 金车开启缓冲（对应镜 8 起点）；
    // simT=25..31.5s 进入 2.2x 加速吸收（对应镜 9），并在 simT=30.5s 彻底实现 0 拥堵全冰蓝！
    const simStern = simulateRing({
      N: 21,
      L: 280,
      dur: 38.0,
      fps: 60,
      substeps: 6,
      simSpeedScale: (t) => (t < 24.5 ? 2.6 : 4.2),
      vmax: 22.0,
      hc: 12.2,
      w: 2.7,
      alpha: 4.8,
      sMin: 4.4,
      seed: 2018,
      perturbation(t, i) {
        if (i === 10 && t >= 0.2 && t <= 1.2) return -22.0;
        return 0;
      },
      sponge: {
        idx: 0,
        onTime: 20.0,
        rampDur: 0.5,
        holdWait: 5.5,
        rampUp: 4.0,
        vHold: 9.2,
        vEnd: 13.5,
      },
    });

    return { simA, simSugiyama, simStern };
  }

  function sampleSim(sim, t) {
    const idx = Math.max(0, Math.min(sim.frames.length - 1, Math.round(t * sim.fps)));
    return sim.frames[idx];
  }

  if (typeof window !== 'undefined') {
    G.SIM_DATA = buildAllSims();
    G.sampleSim = sampleSim;
  } else if (typeof process !== 'undefined' && process.argv && process.argv[1] && process.argv[1].endsWith('sim.js')) {
    const data = buildAllSims();
    const report = (label, sim, ts) => {
      console.log(`=== ${label} (N=${sim.N}, L=${sim.L}, vEq=${sim.vEq.toFixed(2)} m/s) ===`);
      for (const t of ts) {
        const f = sampleSim(sim, t);
        let minGap = 999;
        for (let i = 0; i < sim.N; i++) if (f.gap[i] < minGap) minGap = f.gap[i];
        console.log(
          `  t=${t.toFixed(2).padStart(5)}s | avgV=${f.avgV.toFixed(2)} | minV=${f.minV.toFixed(2)} | jamCars=${String(f.jamCount).padStart(2)} | minGap=${minGap.toFixed(2)}m | jamAng=${f.jamAngle == null ? 'none' : (f.jamAngle * 180 / Math.PI).toFixed(0) + 'deg'}`
        );
      }
    };
    report('SimA (40 cars)', data.simA, [0, 0.8, 2.0, 3.5, 6.0, 12.0, 24.0, 35.0]);
    report('Sugiyama (22 cars)', data.simSugiyama, [0, 1.0, 2.0, 3.5, 5.5, 8.0, 10.0]);
    report('Stern (21 cars + sponge@20s)', data.simStern, [14, 17, 20, 23, 25, 27, 29, 31, 33, 36]);
  }
})(typeof window !== 'undefined' ? window : globalThis);
