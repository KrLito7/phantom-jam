/* film.js — 《幽灵堵车》65.45s 竖版 (1080×1920 @ 60fps) 主片工程
 * 对齐 timeline.json（11 镜含人声旁白 + 浙大猫学长 Builder 口吻 + 抖音安全区规范）
 */
(function () {
  'use strict';
  const { W, H, clamp, lerp, seg, ss, E, fade, hash, rng, rgba, mix } = VK;
  const K = VKit;
  const TL = window.TIMELINE;
  const SIMS = window.SIM_DATA;
  const sampleSim = window.sampleSim;

  const DUR = TL.dur;
  const SHOTS = TL.shots;

  /* 统一 4 色语义 */
  const COL = {
    bg: '#070A12',
    ice: '#5CE1FF',
    iceHi: '#A8F0FF',
    rose: '#FF3B6B',
    amber: '#FF9F43',
    gold: '#FFD166',
    ink: '#F8F9F8',
    muted: '#8E9AAF',
    card: 'rgba(13, 21, 38, 0.88)',
    edge: 'rgba(92, 225, 255, 0.28)',
  };

  /* 竖屏安全区常量（避开底部 22% y>=1498 与右侧 15% x>=918） */
  const LAY = {
    cx: 500,        // 略微左移 40px，确保环形赛道及右侧标识离 x=920 抖音交互栏有充裕留白
    cy: 630,
    ringR: 315,
    headerY: 145,
    subHeaderY: 188,
    divY: 220,
    telemetryY: 1055,
    bigY: 1205,
    sub1Y: 1332,
    sub2Y: 1408,
    safeRight: 905,
  };

  /* ---------- 通用辅助绘制 ---------- */
  function roundPill(fr, cx, cy, w, h, o = {}) {
    fr.rect(cx - w / 2, cy - h / 2, w, h, {
      r: h / 2,
      fill: o.fill || COL.card,
      color: o.color || COL.edge,
      w: o.w == null ? 1.5 : o.w,
      a: o.a == null ? 1 : o.a,
      glow: o.glow || 0,
    });
  }

  function drawBadge(fr, text, cx, cy, o = {}) {
    const size = o.size || 28;
    const padX = o.padX || 26;
    const w = fr.measure(text, { font: o.font || 'sansm', size }) + padX * 2;
    const h = o.h || size * 1.9;
    roundPill(fr, cx, cy, w, h, o);
    fr.text(text, cx, cy + 1, {
      font: o.font || 'sansm',
      size,
      color: o.textCol || COL.ink,
      a: o.a == null ? 1 : o.a,
    });
    return w;
  }

  /* 从速度映射到语义颜色：冰蓝 -> 琥珀 -> 玫红 */
  function speedColor(v, vEq) {
    const ratio = clamp(v / Math.max(1e-3, vEq));
    if (ratio >= 0.72) return COL.ice;
    if (ratio >= 0.42) return mix(COL.amber, COL.ice, (ratio - 0.42) / 0.30);
    return mix(COL.rose, COL.amber, ratio / 0.42);
  }

  /* 绘制标准环形赛道 + 车辆胶囊光点 + 尾迹 */
  function drawRingTrack(fr, cx, cy, R, a, o = {}) {
    if (a <= 0.004) return;
    // 赛道暗底环
    fr.circle(cx, cy, R, { color: 'rgba(92, 225, 255, 0.08)', w: 46, a });
    fr.circle(cx, cy, R - 23, { color: 'rgba(130, 175, 220, 0.25)', w: 1.5, a });
    fr.circle(cx, cy, R + 23, { color: 'rgba(130, 175, 220, 0.25)', w: 1.5, a });
    // 虚线中心标线
    fr.circle(cx, cy, R, {
      color: o.dashCol || 'rgba(142, 154, 175, 0.22)',
      w: 1.5,
      dash: [10, 14],
      a,
    });
  }

  function drawRingVehicles(fr, sim, frameData, cx, cy, R, a, o = {}) {
    if (a <= 0.004) return;
    const { N, L, vEq } = sim;
    const goldIdx = o.goldIdx == null ? -1 : o.goldIdx;
    const goldStrength = o.goldStrength == null ? 0 : o.goldStrength;
    const dimOthers = o.dimOthers || 0;
    const carLen = o.carLen || 22;
    const carWid = o.carWid || 10;

    for (let i = 0; i < N; i++) {
      const ang = -(frameData.pos[i] / L) * Math.PI * 2; // 逆时针前进（视觉标准逆时针）
      const px = cx + Math.cos(ang) * R;
      const py = cy + Math.sin(ang) * R;
      const tangent = ang - Math.PI / 2; // 逆时针切向
      const sp = frameData.spd[i];
      const isGold = i === goldIdx && goldStrength > 0.02;

      let col = speedColor(sp, vEq);
      if (isGold) col = mix(col, COL.gold, goldStrength);

      const alpha = a * (isGold ? 1 : 1 - dimOthers * 0.52);
      const tailLen = lerp(6, 56, clamp(sp / (vEq * 1.1)));

      // 速度尾迹（逆切向拖尾）
      if (tailLen > 8) {
        fr.g({ at: [px, py], rot: tangent, a: alpha * 0.55, add: true }, () => {
          const gr = fr.grad(-tailLen, 0, 0, 0, [[0, col, 0], [1, col, 0.7]]);
          fr.line(-tailLen, 0, 0, 0, { color: col, w: 3.5, a: 0.45 });
          fr.x.strokeStyle = gr;
          fr.x.lineWidth = carWid * 0.6;
          fr.x.beginPath();
          fr.x.moveTo(-tailLen, 0);
          fr.x.lineTo(0, 0);
          fr.x.stroke();
        });
      }

      // 急刹或堵停时发散红光晕
      if (!isGold && sp < vEq * 0.48) {
        const jamIntensity = 1 - sp / (vEq * 0.48);
        fr.glow(px, py, 24 + jamIntensity * 18, COL.rose, alpha * (0.28 + 0.32 * jamIntensity));
      }

      // 金色海绵车专属光环与前方安全缓冲弧
      if (isGold) {
        if (o.bufferArc > 0.02) {
          const gapMeters = Math.min(frameData.gap[i], 36);
          const gapRad = (gapMeters / L) * Math.PI * 2;
          const arcSpan = Math.min(gapRad * 0.82, 0.45);
          fr.arc(cx, cy, R, ang - arcSpan, ang, {
            color: COL.gold,
            w: 36,
            a: alpha * 0.16 * o.bufferArc,
            add: true,
            cap: 'butt',
          });
          fr.arc(cx, cy, R + 21, ang - arcSpan, ang, {
            color: COL.gold,
            w: 2.5,
            a: alpha * 0.65 * o.bufferArc,
            dash: [8, 6],
            cap: 'butt',
          });
        }
        fr.glow(px, py, 56 * goldStrength, COL.gold, alpha * 0.45 * goldStrength);
        fr.circle(px, py, 24 * goldStrength, {
          color: COL.gold,
          w: 2,
          a: alpha * 0.75 * goldStrength,
        });
      }

      // 胶囊车身（沿切线朝向）
      fr.g({ at: [px, py], rot: tangent, a: alpha }, () => {
        const len = isGold ? carLen * 1.25 : carLen;
        const wid = isGold ? carWid * 1.25 : carWid;
        fr.rect(-len / 2, -wid / 2, len, wid, {
          r: wid / 2,
          fill: col,
          glow: isGold ? 16 : sp < vEq * 0.5 ? 10 : 5,
          glowColor: col,
        });
        // 刹车尾灯红点
        if (!isGold && frameData.acc[i] < -1.5) {
          fr.glow(-len / 2, 0, 16, COL.rose, 0.85);
        }
      });
    }
  }

  /* 绘制方向箭头（cx, cy 处朝向 angle） */
  function drawArrowHead(fr, cx, cy, angle, size, col, a) {
    fr.g({ at: [cx, cy], rot: angle, a }, () => {
      fr.poly(
        [
          [size, 0],
          [-size * 0.75, -size * 0.62],
          [-size * 0.42, 0],
          [-size * 0.75, size * 0.62],
        ],
        { close: true, fill: col, glow: 10, glowColor: col }
      );
    });
  }

  /* 环心实时仪表盘：车速 + 拥堵数 */
  function drawCenterGauge(fr, cx, cy, displayKmh, baseKmh, jamCars, totalCars, a, o = {}) {
    if (a <= 0.004) return;
    const ratio = clamp(displayKmh / Math.max(1, baseKmh));
    const col = o.forceCol || (ratio > 0.78 ? COL.ice : ratio > 0.45 ? COL.amber : COL.rose);

    // 进度圆弧（r=154，留足内部空间防止字边撞弧）
    const r = 154;
    const a0 = Math.PI * 0.80;
    const a1 = Math.PI * 2.20;
    fr.arc(cx, cy, r, a0, a1, { color: 'rgba(142,154,175,0.18)', w: 8, a });
    fr.arc(cx, cy, r, a0, lerp(a0, a1, ratio), {
      color: col,
      w: 8,
      a,
      glow: 10,
      glowColor: col,
    });

    fr.text(o.topLabel || '全路平均车速', cx, cy - 56, {
      font: 'sansm',
      size: 23,
      color: COL.muted,
      a,
    });
    fr.text(`${Math.round(displayKmh)}`, cx - 22, cy + 4, {
      font: 'mono',
      size: 76,
      color: col,
      a,
      glow: 14,
      glowColor: col,
      glowA: 0.35,
    });
    fr.text('km/h', cx + 56, cy + 16, {
      font: 'mono',
      size: 22,
      color: COL.muted,
      a,
      align: 'l',
    });

    if (!o.hideJamCount) {
      const jamCol = jamCars > 0 ? COL.rose : COL.ice;
      fr.text(
        jamCars > 0 ? `拥堵停走 ${jamCars} / ${totalCars}` : `畅通巡航 · 0 拥堵`,
        cx,
        cy + 68,
        { font: 'sansm', size: 22, color: jamCol, a }
      );
    }
  }

  /* ---------- 顶部常驻工程栏 ---------- */
  function drawHeader(fr, t) {
    let curIdx = 0;
    for (let i = 0; i < SHOTS.length; i++) {
      if (t >= SHOTS[i].start) curIdx = i;
    }
    const labels = [
      '01 · 突发瘫痪', '02 · 无因之堵', '03 · 2008 实测', '04 · 弹簧比喻',
      '05 · 级级放大', '06 · 逆向红波', '07 · 破局设问', '08 · 2018 实测',
      '09 · 海绵消波', '10 · 现实解法', '11 · 交互工具',
    ];
    fr.text('PHYSICS SIM', 64, LAY.headerY, { font: 'mono', size: 24, track: 3, color: COL.ice, align: 'l', a: 0.92 });
    fr.text('· 幽灵堵车', 248, LAY.headerY, { font: 'sansm', size: 26, color: COL.ink, align: 'l', a: 0.9 });
    fr.text(labels[curIdx], 64, LAY.subHeaderY, { font: 'sansr', size: 24, color: COL.muted, align: 'l', a: 0.88 });
    fr.text(`${String(curIdx + 1).padStart(2, '0')} / 11`, LAY.safeRight, LAY.headerY, {
      font: 'mono',
      size: 24,
      color: COL.muted,
      align: 'r',
      a: 0.85,
    });
    fr.line(64, LAY.divY, LAY.safeRight, LAY.divY, { color: COL.ice, w: 1.2, a: 0.2 });
    // 顶部细进度条
    fr.line(64, LAY.divY, lerp(64, LAY.safeRight, clamp(t / DUR)), LAY.divY, {
      color: COL.gold,
      w: 2.2,
      a: 0.75,
    });
  }

  /* ---------- 抖音竖屏重点大字 + 纯中文双行大字幕 ---------- */
  function drawCaptions(fr, t) {
    for (const s of SHOTS) {
      if (t < s.start || t > s.end) continue;
      const a = fade(t, s.start, s.end, 0.22, 0.20);
      if (a <= 0.004) continue;

      // 1. 屏幕重点大字（≤10字，强视觉锚点；注意 vk.js 的 stroke 会盖在 fill 上，故用纯填充+强发光与阴影）
      const bigCol = s.bigTone === 'rose' ? COL.rose : s.bigTone === 'gold' ? COL.gold : COL.ink;
      const pop = E.outBack(seg(t, s.start, s.start + 0.32), 1.15);
      fr.g({ at: [LAY.cx, LAY.bigY], s: lerp(0.92, 1.0, pop), a }, () => {
        fr.text(s.big, 0, 0, {
          font: 'sansh',
          size: 62,
          track: 2,
          color: bigCol,
          glow: 16,
          glowColor: bigCol,
          glowA: 0.34,
          shadow: 0.9,
          shadowBlur: 16,
          shadowY: 4,
        });
      });

      // 2. 纯中文大字幕（避开底部 22% 与右侧 15%）
      const paintLine = (raw, y) => {
        if (!raw) return;
        const cc = K.parseMark(raw);
        const body = cc.map((c) => c.ch).join('');
        const maxW = 830;
        let sz = 48;
        const w0 = fr.measure(body, { font: 'sans', size: sz }) + sz * 0.04 * Math.max(0, body.length - 1);
        if (w0 > maxW) sz = Math.max(36, Math.floor((sz * maxW) / w0));
        fr.chars(
          body,
          LAY.cx,
          y,
          {
            font: 'sans',
            size: sz,
            track: sz * 0.04,
            color: '#FFFFFF',
            a,
            shadow: 0.9,
            shadowBlur: 12,
            shadowY: 3,
          },
          (i) => (cc[i].tone ? { color: cc[i].tone === 'red' ? COL.rose : COL.gold, glow: 8 } : null)
        );
      };

      const hasTwo = Boolean(s.sub2);
      paintLine(s.sub1, hasTwo ? LAY.sub1Y : (LAY.sub1Y + LAY.sub2Y) / 2);
      if (hasTwo) paintLine(s.sub2, LAY.sub2Y);
    }
  }

  /* ================================================================
   * 各镜正文渲染（完全由 t 决定）
   * ================================================================ */

  /* 镜 1 [0.00 - 3.84]：第 0 帧直接满环飙车 + 0.30s 半秒轻刹引爆红波 */
  function drawShot1(fr, t) {
    const s = SHOTS[0];
    if (t > s.end + 0.35) return;
    const a = t <= s.end ? 1 : 1 - ss(t, s.end, s.end + 0.35);
    const simT = t * 1.05;
    const f = sampleSim(SIMS.simA, simT);

    drawRingTrack(fr, LAY.cx, LAY.cy, LAY.ringR, a);
    drawRingVehicles(fr, SIMS.simA, f, LAY.cx, LAY.cy, LAY.ringR, a);

    // 领头车 #0 轻刹脉冲提示（径向外推，避免压住赛道环）
    if (t >= 0.25 && t <= 2.4) {
      const ang0 = -(f.pos[0] / SIMS.simA.L) * Math.PI * 2;
      const bx = LAY.cx + Math.cos(ang0) * LAY.ringR;
      const by = LAY.cy + Math.sin(ang0) * LAY.ringR;
      const lx = LAY.cx + Math.cos(ang0) * (LAY.ringR + 72);
      const ly = LAY.cy + Math.sin(ang0) * (LAY.ringR + 72);
      const pulse = fade(t, 0.25, 2.4, 0.12, 0.4);
      K.ripple(fr, t, 0.32, bx, by, { r0: 14, r1: 110, dur: 0.9, color: COL.rose });
      fr.line(bx + Math.cos(ang0) * 18, by + Math.sin(ang0) * 18, lx - Math.cos(ang0) * 26, ly - Math.sin(ang0) * 26, {
        color: COL.rose,
        w: 1.5,
        a: pulse * 0.7,
      });
      drawBadge(fr, '0.5s 轻刹', lx, ly, {
        size: 24,
        h: 44,
        padX: 18,
        fill: 'rgba(255, 59, 107, 0.22)',
        color: COL.rose,
        textCol: COL.rose,
        a: pulse,
      });
    }

    const dispKmh = (f.avgV / SIMS.simA.vEq) * 100;
    drawCenterGauge(fr, LAY.cx, LAY.cy, dispKmh, 100, f.jamCount, 40, a);

    // 右下角清晰标注「物理模型示意」
    fr.text('物理模型示意 · 40 辆车', LAY.safeRight, LAY.telemetryY, {
      font: 'mono',
      size: 22,
      color: COL.muted,
      align: 'r',
      a: a * 0.85,
    });

    if (t >= 0.32 && t < 0.36) fr.sfx(0.32, 'brake_ping', { gain: 0.9 });
    if (t >= 1.60 && t < 1.64) fr.sfx(1.60, 'wave_rumble', { gain: 0.85 });
  }

  /* 镜 2 [3.84 - 8.84]：无车祸 / 无施工 / 无加塞，但平均速度断崖跌落 */
  function drawShot2(fr, t) {
    const s = SHOTS[1];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const simT = 4.03 + (t - s.start) * 1.2;
    const f = sampleSim(SIMS.simA, simT);

    drawRingTrack(fr, LAY.cx, LAY.cy, LAY.ringR, a);
    drawRingVehicles(fr, SIMS.simA, f, LAY.cx, LAY.cy, LAY.ringR, a);

    // 环内依次弹出 3 个否定牌，然后叠加低速警告
    const lt = t - s.start;
    const pills = [
      { t0: 0.2, label: '前方车祸  ✕', y: LAY.cy - 95 },
      { t0: 1.0, label: '道路施工  ✕', y: LAY.cy - 20 },
      { t0: 1.8, label: '恶意加塞  ✕', y: LAY.cy + 55 },
    ];
    for (const p of pills) {
      const ka = ss(lt, p.t0, p.t0 + 0.35) * a;
      if (ka <= 0.01) continue;
      drawBadge(fr, p.label, LAY.cx, p.y, {
        size: 30,
        h: 56,
        padX: 30,
        fill: 'rgba(18, 26, 46, 0.92)',
        color: 'rgba(255, 59, 107, 0.55)',
        textCol: COL.ink,
        a: ka,
      });
    }

    const dispKmh = Math.max(18, (f.avgV / SIMS.simA.vEq) * 100);
    fr.text(`全路均速：${Math.round(dispKmh)} km/h`, LAY.cx, LAY.cy + 145, {
      font: 'mono',
      size: 28,
      color: COL.rose,
      a: ss(lt, 2.2, 2.8) * a,
    });
    drawBadge(fr, `无异常事件 · 却有 ${f.jamCount} / 40 辆车堵死`, LAY.cx, LAY.telemetryY, {
      size: 24,
      h: 46,
      padX: 26,
      fill: 'rgba(255, 59, 107, 0.14)',
      color: 'rgba(255, 59, 107, 0.48)',
      textCol: COL.rose,
      a,
    });

    if (lt >= 0.25 && lt < 0.29) fr.sfx(t, 'tick', { pitch: 0, gain: 0.65 });
    if (lt >= 1.05 && lt < 1.09) fr.sfx(t, 'tick', { pitch: 2, gain: 0.65 });
    if (lt >= 1.85 && lt < 1.89) fr.sfx(t, 'tick', { pitch: 4, gain: 0.65 });
  }

  /* 镜 3 [8.84 - 15.04]：2008 日本杉山环形路实测复现（22 车 · 230m · 30 km/h） */
  function drawShot3(fr, t) {
    const s = SHOTS[2];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;
    const simT = lt * 1.65;
    const f = sampleSim(SIMS.simSugiyama, simT);

    // 顶部学术实证卡片
    drawBadge(fr, '2008 · Sugiyama 环形路实测 | 22 车 · 230m · 30 km/h', LAY.cx, 265, {
      size: 23,
      h: 46,
      padX: 24,
      fill: 'rgba(13, 21, 38, 0.92)',
      color: 'rgba(92, 225, 255, 0.35)',
      textCol: COL.iceHi,
      a,
    });

    drawRingTrack(fr, LAY.cx, LAY.cy + 30, 295, a);
    drawRingVehicles(fr, SIMS.simSugiyama, f, LAY.cx, LAY.cy + 30, 295, a, { carLen: 26, carWid: 12 });

    // 标注微小人因抖动节点
    if (lt >= 0.9 && lt <= 3.0) {
      const ang5 = -(f.pos[5] / SIMS.simSugiyama.L) * Math.PI * 2;
      const fx = LAY.cx + Math.cos(ang5) * 295;
      const fy = LAY.cy + 30 + Math.sin(ang5) * 295;
      drawBadge(fr, '微小踩刹波动', fx, fy - 42, {
        size: 22,
        h: 38,
        padX: 16,
        fill: 'rgba(255, 159, 67, 0.2)',
        color: COL.amber,
        textCol: COL.amber,
        a: fade(lt, 0.9, 3.0, 0.25, 0.4) * a,
      });
    }

    const dispKmh = (f.avgV / SIMS.simSugiyama.vEq) * 30;
    drawCenterGauge(fr, LAY.cx, LAY.cy + 30, dispKmh, 30, f.jamCount, 22, a, {
      topLabel: '目标巡航 30 km/h',
    });

    fr.text('New J. Phys. 2008 · 实测比例复现', LAY.safeRight, LAY.telemetryY, {
      font: 'mono',
      size: 21,
      color: COL.muted,
      align: 'r',
      a: a * 0.85,
    });

    if (lt >= 3.2 && lt < 3.24) fr.sfx(t, 'thud', { gain: 0.75 });
  }

  /* 镜 4 [15.04 - 20.84]：核心生活比喻 —— 车流就是一根绷紧的弹簧 */
  function drawShot4(fr, t) {
    const s = SHOTS[3];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;

    // 5 辆车排成水平弯道，左车依次追右车（向右开），车与车之间画螺旋弹簧
    const cy = 620;
    const xBase = [160, 325, 490, 655, 820]; // 右边 #4 是头车
    // 压缩波动画：1.0s 时头车 #4 向左回缩一下（轻刹），压缩波依次传过 3,2,1,0 号弹簧
    const wave = (idx, delay) => {
      const u = seg(lt, 0.9 + delay, 2.3 + delay);
      const bounce = Math.sin(u * Math.PI) * (1 + 0.32 * idx);
      return bounce * 38;
    };
    // 头车向左缩，后车因为来不及反应惯性往前顶 -> 车距压扁！
    const xs = [
      xBase[0] + wave(0, 1.05),
      xBase[1] + wave(1, 0.75),
      xBase[2] + wave(2, 0.45),
      xBase[3] + wave(3, 0.15),
      xBase[4] - Math.sin(seg(lt, 0.6, 2.1) * Math.PI) * 34,
    ];

    // 路面轨道线
    fr.line(70, cy - 66, 910, cy - 66, { color: 'rgba(142,154,175,0.28)', w: 2, a });
    fr.line(70, cy + 66, 910, cy + 66, { color: 'rgba(142,154,175,0.28)', w: 2, a });
    fr.line(70, cy, 910, cy, { color: 'rgba(92,225,255,0.14)', w: 1.5, dash: [12, 16], a });

    // 画 4 根弹簧连接 5 辆车
    for (let i = 0; i < 4; i++) {
      const x1 = xs[i] + 32;
      const x2 = xs[i + 1] - 32;
      const span = Math.max(24, x2 - x1);
      const rest = 165 - 64; // 101
      const comp = clamp((rest - span) / 48); // 0..1 压缩度
      const col = mix(COL.ice, COL.rose, comp);
      const coils = 8;
      const pts = [[x1, cy]];
      for (let k = 1; k < coils * 2; k++) {
        const u = k / (coils * 2);
        const side = k % 2 === 1 ? -1 : 1;
        pts.push([lerp(x1, x2, u), cy + side * (16 + comp * 14)]);
      }
      pts.push([x2, cy]);
      if (comp > 0.25) fr.glow((x1 + x2) / 2, cy, 48 * comp, COL.rose, 0.35 * comp * a);
      fr.poly(pts, { color: col, w: 3.2 + comp * 2.5, a, glow: comp > 0.3 ? 12 : 4 });
    }

    // 画 5 辆胶囊车
    for (let i = 0; i < 5; i++) {
      const isHead = i === 4;
      const braking = isHead ? seg(lt, 0.6, 2.1) : seg(lt, 0.9 + (3 - i) * 0.28, 2.5 + (3 - i) * 0.28);
      const hot = Math.sin(braking * Math.PI);
      const col = mix(COL.ice, COL.rose, hot);
      fr.rect(xs[i] - 32, cy - 18, 64, 36, { r: 16, fill: col, a, glow: 12, glowColor: col });
      if (hot > 0.2) fr.glow(xs[i] - 28, cy, 24, COL.rose, hot * 0.7 * a);
    }

    drawBadge(fr, '车流 ＝ 一根被压紧的弹簧', LAY.cx, cy - 170, {
      size: 30,
      h: 58,
      padX: 32,
      color: 'rgba(255, 209, 102, 0.45)',
      textCol: COL.gold,
      a: ss(lt, 0.4, 0.9) * a,
    });
    fr.text('前车压 1 分 → 震荡倒传整条车流', LAY.cx, cy + 165, {
      font: 'sansm',
      size: 28,
      color: COL.ink,
      a: ss(lt, 1.8, 2.5) * a,
    });

    if (lt >= 1.1 && lt < 1.14) fr.sfx(t, 'spring_boing', { gain: 0.9 });
  }

  /* 镜 5 [20.84 - 27.34]：2.2x 放大 4 辆车，展示「反应延迟 + 制动力级级放大」 */
  function drawShot5(fr, t) {
    const s = SHOTS[4];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;

    const cy = 755;
    // 从右往左传递：x[3] 是前车（最右），x[0] 是第四车（最左）
    const xs = [165, 390, 615, 835];
    const labels = ['第 4 车', '第 3 车', '第 2 车', '前车'];
    const drops = [100, 45, 22, 10]; // 制动力逐级放大 %
    const triggerAt = [2.6, 1.9, 1.2, 0.5]; // 前车先触发，逐级往左放大

    fr.line(64, cy + 56, 910, cy + 56, { color: 'rgba(142,154,175,0.28)', w: 2, a });

    for (let i = 3; i >= 0; i--) {
      const k = E.out3(seg(lt, triggerAt[i], triggerAt[i] + 0.65));
      const col = i === 0 ? mix(COL.ice, COL.rose, k) : mix(COL.ice, i === 3 ? COL.amber : COL.rose, k * (0.5 + 0.18 * (3 - i)));
      const x = xs[i];

      // 反应延迟进度条
      const reactK = seg(lt, triggerAt[i] - 0.4, triggerAt[i]);
      if (i < 3) {
        fr.text('反应延迟', x, cy + 95, { font: 'sansr', size: 22, color: COL.muted, a });
        fr.rect(x - 54, cy + 120, 108, 12, { r: 6, fill: 'rgba(255,255,255,0.08)', a });
        fr.rect(x - 54, cy + 120, 108 * reactK, 12, { r: 6, fill: COL.amber, a });
      }

      // 放大后的车辆胶囊
      fr.rect(x - 54, cy - 26, 108, 52, { r: 22, fill: col, a, glow: 14, glowColor: col });
      fr.text(labels[i], x, cy + 1, { font: 'sansm', size: 22, color: '#070A12', a });

      // 上方制动力柱状图（越往左越刺眼越高）
      const maxBarH = 260;
      const barH = (drops[i] / 100) * maxBarH * k;
      const bx = x - 34;
      const by = cy - 72 - barH;
      fr.rect(bx, cy - 72 - maxBarH, 68, maxBarH, { r: 10, fill: 'rgba(255,255,255,0.04)', a: a * 0.8 });
      if (barH > 2) {
        fr.rect(bx, by, 68, barH, { r: 10, fill: col, a, glow: i === 0 ? 18 : 8, glowColor: col });
      }
      if (k > 0.15) {
        const txt = i === 0 ? '0 km/h 刹停!' : `-${Math.round(drops[i] * k)}%`;
        fr.text(txt, x, by - 32, {
          font: i === 0 ? 'sansh' : 'mono',
          size: i === 0 ? 28 : 30,
          color: i === 0 ? COL.rose : col,
          a: k * a,
        });
      }

      // 传递箭头（从右向左）
      if (i > 0 && k > 0.3) {
        fr.text('←', (xs[i] + xs[i - 1]) / 2, cy - 110, {
          font: 'mono',
          size: 38,
          color: COL.rose,
          a: k * a,
        });
      }
    }

    if (lt >= 0.50 && lt < 0.54) fr.sfx(t, 'brake_ping', { pitch: 0, gain: 0.65 });
    if (lt >= 1.20 && lt < 1.24) fr.sfx(t, 'brake_ping', { pitch: 2, gain: 0.72 });
    if (lt >= 1.90 && lt < 1.94) fr.sfx(t, 'brake_ping', { pitch: 4, gain: 0.80 });
    if (lt >= 2.60 && lt < 2.64) fr.sfx(t, 'thud', { gain: 0.95 });
  }

  /* 镜 6 [27.34 - 33.84]：拉回全环全景，死死锁定「车向前开、红波倒退 20 km/h」 */
  function drawShot6(fr, t) {
    const s = SHOTS[5];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;
    const simT = 13.0 + lt * 1.45;
    const f = sampleSim(SIMS.simA, simT);

    drawRingTrack(fr, LAY.cx, LAY.cy, LAY.ringR, a);
    drawRingVehicles(fr, SIMS.simA, f, LAY.cx, LAY.cy, LAY.ringR, a);

    // 外圈冰蓝逆时针箭头：车流向前
    const rotFwd = -(lt * 0.45);
    for (let k = 0; k < 4; k++) {
      const a0 = rotFwd + k * (Math.PI / 2);
      const aTip = a0 - 0.36;
      fr.arc(LAY.cx, LAY.cy, LAY.ringR + 54, aTip, a0, {
        color: COL.ice,
        w: 4,
        dash: [10, 8],
        a: a * 0.78,
      });
      const tipX = LAY.cx + Math.cos(aTip) * (LAY.ringR + 54);
      const tipY = LAY.cy + Math.sin(aTip) * (LAY.ringR + 54);
      drawArrowHead(fr, tipX, tipY, aTip - Math.PI / 2, 11, COL.ice, a * 0.95);
    }
    drawBadge(fr, '车流向前  ↺', LAY.cx, 255, {
      size: 26,
      h: 48,
      padX: 24,
      color: 'rgba(92,225,255,0.45)',
      textCol: COL.ice,
      a,
    });

    // 锁定红色拥堵簇的顺时针倒退弧与实心箭头
    if (f.jamAngle != null) {
      const jamCenter = -f.jamAngle;
      const arcHalf = 0.50;
      fr.arc(LAY.cx, LAY.cy, LAY.ringR, jamCenter - arcHalf, jamCenter + arcHalf, {
        color: COL.rose,
        w: 50,
        a: a * 0.22,
        add: true,
        cap: 'butt',
      });
      fr.arc(LAY.cx, LAY.cy, LAY.ringR - 46, jamCenter - arcHalf, jamCenter + arcHalf, {
        color: COL.rose,
        w: 5,
        a: a * 0.92,
        glow: 14,
      });
      const tipAng = jamCenter + arcHalf;
      const ax = LAY.cx + Math.cos(tipAng) * (LAY.ringR - 46);
      const ay = LAY.cy + Math.sin(tipAng) * (LAY.ringR - 46);
      drawArrowHead(fr, ax, ay, tipAng + Math.PI / 2, 13, COL.rose, a);
    }

    drawCenterGauge(fr, LAY.cx, LAY.cy, 20, 40, f.jamCount, 40, a, {
      topLabel: '拥堵波逆向波速',
      forceCol: COL.rose,
      hideJamCount: true,
    });
    fr.text('顺时针往后倒跑 ↻', LAY.cx, LAY.cy + 70, {
      font: 'sansm',
      size: 22,
      color: COL.rose,
      a,
    });

    if (lt >= 1.2 && lt < 1.24) fr.sfx(t, 'wave_rumble', { gain: 0.85 });
  }

  /* 镜 7 [33.84 - 39.34]：破局设问 —— 划掉「全员自动驾驶」，点亮 1 颗金色海绵车 */
  function drawShot7(fr, t) {
    const s = SHOTS[6];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;
    const simT = 14.5 + lt * 1.0; // Stern 预热红波期 (10+ 辆车堵死)
    const f = sampleSim(SIMS.simStern, simT);

    const goldOn = ss(lt, 2.6, 3.3);
    drawRingTrack(fr, LAY.cx, LAY.cy, LAY.ringR, a);
    drawRingVehicles(fr, SIMS.simStern, f, LAY.cx, LAY.cy, LAY.ringR, a, {
      goldIdx: 0,
      goldStrength: goldOn,
      dimOthers: goldOn,
      carLen: 26,
      carWid: 12,
    });

    // 「全员自动驾驶？」出现后在 2.4s 被金线斜划掉
    const qIn = fade(lt, 0.3, 3.4, 0.3, 0.4);
    if (qIn > 0.01) {
      drawBadge(fr, '全员自动驾驶？', LAY.cx, LAY.cy - 20, {
        size: 32,
        h: 64,
        padX: 32,
        color: 'rgba(142,154,175,0.45)',
        textCol: COL.ink,
        a: qIn * a,
      });
      const slash = ss(lt, 2.2, 2.55);
      if (slash > 0.01) {
        fr.line(LAY.cx - 140, LAY.cy + 8, lerp(LAY.cx - 140, LAY.cx + 140, slash), lerp(LAY.cy + 8, LAY.cy - 48, slash), {
          color: COL.gold,
          w: 6,
          glow: 14,
          a: qIn * a,
        });
      }
    }

    // 亮起「只要 1 辆车」并给金车爆出扩散圈
    if (goldOn > 0.02) {
      const gx = LAY.cx + Math.cos(-(f.pos[0] / SIMS.simStern.L) * Math.PI * 2) * LAY.ringR;
      const gy = LAY.cy + Math.sin(-(f.pos[0] / SIMS.simStern.L) * Math.PI * 2) * LAY.ringR;
      K.ripple(fr, lt, 2.65, gx, gy, { r0: 20, r1: 220, dur: 1.4, color: COL.gold });
      drawBadge(fr, '21 辆车里 · 只要 1 辆金车', LAY.cx, LAY.cy + 70, {
        size: 28,
        h: 54,
        padX: 28,
        fill: 'rgba(255, 209, 102, 0.16)',
        color: COL.gold,
        textCol: COL.gold,
        a: goldOn * a,
      });
    }

    if (lt >= 2.65 && lt < 2.69) fr.sfx(t, 'bloom', { root: 4, gain: 0.9 });
  }

  /* 镜 8 [39.34 - 46.14]：2018 Stern 实测 + 镜头平滑跟拍金车与前方安全缓冲带 */
  function drawShot8(fr, t) {
    const s = SHOTS[7];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;
    const simT = 20.0 + lt * 0.88; // 20.0 -> 26.0s，金车开启缓冲突入迎面红波
    const f = sampleSim(SIMS.simStern, simT);

    // 相机平滑放大追踪金车 (1.0 -> 1.52x)，保留完整弧段与前方来车视野
    const zoomK = E.io3(seg(lt, 0.4, 2.0)) * (1 - 0.35 * ss(lt, s.dur - 1.2, s.dur));
    const camS = lerp(1.0, 1.52, zoomK);
    const ang0 = -(f.pos[0] / SIMS.simStern.L) * Math.PI * 2;
    const focusX = LAY.cx + Math.cos(ang0 - 0.22) * LAY.ringR;
    const focusY = LAY.cy + Math.sin(ang0 - 0.22) * LAY.ringR;
    const camX = lerp(LAY.cx, focusX, zoomK * 0.56);
    const camY = lerp(LAY.cy, focusY, zoomK * 0.56);

    fr.g({ clip: [20, 230, 920, 840], a }, () => {
      fr.g({ at: [LAY.cx, LAY.cy], s: camS }, () => {
        fr.g({ at: [-camX, -camY] }, () => {
          drawRingTrack(fr, LAY.cx, LAY.cy, LAY.ringR, 1);
          drawRingVehicles(fr, SIMS.simStern, f, LAY.cx, LAY.cy, LAY.ringR, 1, {
            goldIdx: 0,
            goldStrength: 1,
            bufferArc: 1,
            carLen: 26,
            carWid: 12,
          });
        });
      });
    });

    // 顶部实证背书卡
    drawBadge(fr, '2018 · Stern 实测 | 20 人工车 + 1 控速缓冲车', LAY.cx, 265, {
      size: 23,
      h: 46,
      padX: 24,
      fill: 'rgba(13, 21, 38, 0.94)',
      color: 'rgba(255, 209, 102, 0.45)',
      textCol: COL.gold,
      a,
    });

    // 底部缓冲说明条
    const goldKmh = Math.round((f.spd[0] / SIMS.simStern.vEq) * 60);
    drawBadge(fr, `金车稳速巡航：${goldKmh} km/h · 绝不急刹`, LAY.cx, LAY.telemetryY, {
      size: 24,
      h: 46,
      padX: 26,
      color: 'rgba(255, 209, 102, 0.5)',
      textCol: COL.gold,
      a,
    });
  }

  /* 镜 9 [46.14 - 52.34]：高潮 —— 2.2x 延时全环视角，红波彻底吸干、均速飙回满格 */
  function drawShot9(fr, t) {
    const s = SHOTS[8];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;
    const simT = 26.0 + lt * 1.65; // 26.0 -> 36.2s: jamCars 从 10+ 清零到 0！
    const f = sampleSim(SIMS.simStern, simT);

    drawRingTrack(fr, LAY.cx, LAY.cy, LAY.ringR, a);
    drawRingVehicles(fr, SIMS.simStern, f, LAY.cx, LAY.cy, LAY.ringR, a, {
      goldIdx: 0,
      goldStrength: 1,
      bufferArc: 1,
      carLen: 26,
      carWid: 12,
    });

    drawBadge(fr, '2.2x 延时视角 · 海绵吸收中', LAY.cx, 265, {
      size: 24,
      h: 46,
      padX: 24,
      color: 'rgba(255, 209, 102, 0.45)',
      textCol: COL.gold,
      a,
    });

    // 红波归零瞬间的金色闪光扩散
    if (lt >= 2.8) {
      K.ripple(fr, lt, 2.85, LAY.cx, LAY.cy, { r0: 60, r1: 420, dur: 1.5, color: COL.gold });
    }

    const dispKmh = (f.avgV / SIMS.simStern.vEq) * 85;
    drawCenterGauge(fr, LAY.cx, LAY.cy, dispKmh, 85, f.jamCount, 21, a, {
      topLabel: '全路平均车速',
      forceCol: f.jamCount === 0 ? COL.ice : undefined,
    });

    if (lt >= 0.90 && lt < 0.94) fr.sfx(t, 'sponge_chime', { pitch: 0, gain: 0.75 });
    if (lt >= 2.85 && lt < 2.89) fr.sfx(t, 'sponge_chime', { pitch: 4, gain: 0.95 });
  }

  /* 镜 10 [52.34 - 58.84]：现实落点 —— 三车道夜空高速透视，留出缓冲距吞掉拥堵波 */
  function drawShot10(fr, t) {
    const s = SHOTS[9];
    const a = fade(t, s.start - 0.15, s.end + 0.25, 0.35, 0.35);
    if (a <= 0.004) return;
    const lt = t - s.start;
    const absorb = ss(lt, 1.4, 4.4); // 从紧贴拥堵变成拉出舒适车距、后方变蓝

    // 透视三车道（y: 300 -> 980，向上收窄）
    const topY = 290, botY = 980;
    const topW = 240, botW = 740;
    const laneX = (lane, u) => {
      // lane: -1, 0, 1; u: 0(近底部) -> 1(远顶部)
      const hw = lerp(botW / 2, topW / 2, u);
      return LAY.cx + (lane * 2 / 3) * hw;
    };

    for (const k of [-1, -1 / 3, 1 / 3, 1]) {
      fr.line(
        LAY.cx + k * (botW / 2),
        botY,
        LAY.cx + k * (topW / 2),
        topY,
        {
          color: Math.abs(k) === 1 ? 'rgba(92,225,255,0.4)' : 'rgba(142,154,175,0.28)',
          w: Math.abs(k) === 1 ? 2.5 : 1.5,
          dash: Math.abs(k) === 1 ? [] : [14, 18],
          a,
        }
      );
    }

    // 两侧车道拥堵红车（随时间微动）
    for (const lane of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const u = ((i * 0.155 + lt * 0.045) % 0.92) + 0.04;
        const sc = lerp(1.0, 0.42, u);
        const y = lerp(botY - 30, topY + 30, u);
        const x = laneX(lane, u);
        const col = u > 0.35 && u < 0.72 ? COL.rose : COL.amber;
        fr.rect(x - 24 * sc, y - 34 * sc, 48 * sc, 68 * sc, { r: 12 * sc, fill: col, a: a * 0.85, glow: 8, glowColor: col });
      }
    }

    // 中间车道：一辆金色车稳稳拉出缓冲距，身后紧贴红车逐步退开并翻成冰蓝！
    const uGold = 0.56 + Math.sin(lt * 0.8) * 0.02;
    const gx = laneX(0, uGold);
    const gy = lerp(botY - 30, topY + 30, uGold);
    const gSc = lerp(1.0, 0.42, uGold);

    // 金车前方半透明缓冲框
    const bufH = lerp(40, 155, absorb) * gSc;
    fr.rect(gx - 38 * gSc, gy - bufH - 20 * gSc, 76 * gSc, bufH, {
      r: 12,
      fill: rgba(COL.gold, 0.16 * absorb),
      color: COL.gold,
      w: 2,
      dash: [6, 6],
      a: a * (0.3 + 0.7 * absorb),
    });
    if (absorb > 0.25) {
      drawBadge(fr, '安全缓冲距', gx, gy - bufH - 48 * gSc, {
        size: 21,
        h: 36,
        padX: 14,
        fill: 'rgba(10, 16, 30, 0.9)',
        color: 'rgba(255, 209, 102, 0.55)',
        textCol: COL.gold,
        a: absorb * a,
      });
    }

    fr.glow(gx, gy, 55, COL.gold, 0.45 * a);
    fr.rect(gx - 28 * gSc, gy - 40 * gSc, 56 * gSc, 80 * gSc, { r: 14 * gSc, fill: COL.gold, a, glow: 16, glowColor: COL.gold });

    // 身后 3 辆车由红变蓝、拉开舒适距离
    for (let k = 1; k <= 3; k++) {
      const uk = uGold - k * lerp(0.11, 0.165, absorb);
      if (uk < 0.04) continue;
      const sc = lerp(1.0, 0.42, uk);
      const y = lerp(botY - 30, topY + 30, uk);
      const x = laneX(0, uk);
      const col = mix(COL.rose, COL.ice, absorb);
      fr.rect(x - 24 * sc, y - 34 * sc, 48 * sc, 68 * sc, { r: 12 * sc, fill: col, a, glow: 10, glowColor: col });
    }

    drawBadge(fr, '实用技巧：跟车别贴死，留出缓冲距', LAY.cx, LAY.telemetryY, {
      size: 25,
      h: 48,
      padX: 28,
      color: 'rgba(92, 225, 255, 0.45)',
      textCol: COL.iceHi,
      a,
    });
  }

  /* 镜 11 [58.84 - 65.45]：交互模拟网页预览 + 评论区扣「堵车」引导 */
  function drawShot11(fr, t) {
    const s = SHOTS[10];
    const a = fade(t, s.start - 0.15, s.end, 0.35, 0.2);
    if (a <= 0.004) return;
    const lt = t - s.start;

    // 玻璃拟态交互网页卡片
    const cw = 760, ch = 700, cx = LAY.cx, cy = 620;
    fr.rect(cx - cw / 2, cy - ch / 2, cw, ch, {
      r: 28,
      fill: 'rgba(10, 17, 32, 0.94)',
      color: 'rgba(92, 225, 255, 0.35)',
      w: 2,
      a,
      glow: 18,
      glowColor: 'rgba(92,225,255,0.2)',
    });

    // 窗口顶栏三圆点 + 标题
    for (let i = 0; i < 3; i++) {
      fr.circle(cx - cw / 2 + 38 + i * 24, cy - ch / 2 + 34, 6, {
        fill: [COL.rose, COL.gold, COL.ice][i],
        a: a * 0.85,
      });
    }
    fr.text('幽灵堵车 · 交互模拟', cx, cy - ch / 2 + 34, {
      font: 'sansm',
      size: 22,
      color: COL.muted,
      a,
    });
    fr.line(cx - cw / 2 + 24, cy - ch / 2 + 64, cx + cw / 2 - 24, cy - ch / 2 + 64, {
      color: 'rgba(142,154,175,0.2)',
      w: 1,
      a,
    });

    // 卡片上半：实时迷你环形模拟预览
    const simT = 26.5 + lt * 1.4;
    const f = sampleSim(SIMS.simStern, simT);
    const mCy = cy - 110;
    drawRingTrack(fr, cx, mCy, 155, a);
    drawRingVehicles(fr, SIMS.simStern, f, cx, mCy, 155, a, {
      goldIdx: 0,
      goldStrength: 1,
      bufferArc: 1,
      carLen: 16,
      carWid: 8,
    });

    // 卡片下半：3 个动画滑块（车数 / 反应延迟 / 海绵金车开关）
    const swOn = ss(lt, 0.8, 1.3);
    const rows = [
      { label: '车流密度 N', val: '40 辆', ratio: 0.72, col: COL.ice },
      { label: '反应延迟 τ', val: '0.60 s', ratio: lerp(0.75, 0.35, ss(lt, 1.5, 2.8)), col: COL.amber },
    ];
    rows.forEach((r, idx) => {
      const ry = cy + 125 + idx * 78;
      fr.text(r.label, cx - 310, ry, { font: 'sansm', size: 24, color: COL.ink, align: 'l', a });
      fr.text(r.val, cx + 310, ry, { font: 'mono', size: 24, color: r.col, align: 'r', a });
      fr.rect(cx - 310, ry + 26, 620, 12, { r: 6, fill: 'rgba(255,255,255,0.08)', a });
      fr.rect(cx - 310, ry + 26, 620 * r.ratio, 12, { r: 6, fill: r.col, a });
      fr.circle(cx - 310 + 620 * r.ratio, ry + 32, 11, { fill: '#FFFFFF', a });
    });

    // 海绵金车开关
    const swY = cy + 286;
    fr.text('海绵缓冲金车', cx - 310, swY, { font: 'sansm', size: 26, color: COL.gold, align: 'l', a });
    fr.rect(cx + 210, swY - 22, 100, 44, {
      r: 22,
      fill: mix('rgba(142,154,175,0.25)', 'rgba(255, 209, 102, 0.35)', swOn),
      color: COL.gold,
      w: 2,
      a,
    });
    fr.circle(lerp(cx + 232, cx + 288, swOn), swY, 16, { fill: COL.gold, a, glow: 10 });

    drawBadge(fr, '评论区扣「堵车」自取交互网页', LAY.cx, LAY.telemetryY, {
      size: 28,
      h: 54,
      padX: 30,
      fill: 'rgba(255, 209, 102, 0.16)',
      color: COL.gold,
      textCol: COL.gold,
      a: ss(lt, 0.4, 0.9) * a,
    });

    if (lt >= 0.85 && lt < 0.89) fr.sfx(t, 'tick', { pitch: 4, gain: 0.7 });
  }

  /* ---------- 注册全片 ---------- */
  VK.film({
    dur: DUR,
    fps: TL.fps,
    theme: 'night',
    meta: { title: '幽灵堵车', family: 'C', root: 0, drone: 0.45 },
    draw(fr, t) {
      const endFade = 1 - ss(t, DUR - 0.5, DUR);
      const cutTimes = SHOTS.slice(1).map((s) => s.start);
      const dip = K.dips(t, cutTimes, 0.18);

      fr.look.bgo = {
        core: 0.85 * dip * endFade,
        stars: 0.65 * dip * endFade,
        tint: '#0A1628',
      };
      fr.look.bloom = 0.78;
      fr.look.grain = 0.04;

      drawShot1(fr, t);
      drawShot2(fr, t);
      drawShot3(fr, t);
      drawShot4(fr, t);
      drawShot5(fr, t);
      drawShot6(fr, t);
      drawShot7(fr, t);
      drawShot8(fr, t);
      drawShot9(fr, t);
      drawShot10(fr, t);
      drawShot11(fr, t);

      drawHeader(fr, t);
      drawCaptions(fr, t);
    },
  });
})();
