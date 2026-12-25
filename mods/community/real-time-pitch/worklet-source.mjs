// real-time-pitch/worklet-source.mjs
//
// AudioWorklet 源码（纯 JS 字符串）。模组文件服务器只放行 .js / .mjs，
// 所以 Worklet 不能单独作为文件加载，而是由 client.mjs 取这里的字符串、
// 包成 Blob URL 交给 audioWorklet.addModule()。
//
// 算法：WSOLA（波形相似重叠相加）时域变调，变速不变调的反面——变调不变速。
//   变调比 r = 2^(semitones / 12)
//   第 1 级：按 r 做时间伸缩（分析帧步长 Ha = HS / r，相似性搜索对齐相位，汉宁窗 50% 重叠相加）
//   第 2 级：按步长 r 重采样（Hermite 插值）把时长还原，音高变为 r 倍，总时长不变。
//
// 立体声左右声道共用同一个对齐偏移（相关用 L+R 计算），声像不漂移。

export const PITCH_PROCESSOR_NAME = 'folia-rt-pitch';

export const WORKLET_SOURCE = String.raw`
'use strict';

// 软限幅：只在接近满刻度时轻微压低，避免重叠相加的峰值削波。
function foliaSoftClip(x) {
  if (x > 0.94) return 0.94 + 0.06 * Math.tanh((x - 0.94) / 0.06);
  if (x < -0.94) return -0.94 - 0.06 * Math.tanh((-x - 0.94) / 0.06);
  return x;
}

class FoliaPitchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    const sr = sampleRate;
    // 帧长取 2 的幂，约 40 ms：44.1k/48k → 2048，96k → 4096。
    let frame = 1024;
    while (frame < sr * 0.035 && frame < 8192) frame *= 2;
    this.N = frame;
    this.HS = frame >> 1;              // 合成帧步长（50% 重叠）
    this.W = this.HS;                  // 相关比较长度
    this.DELTA = this.HS >> 1;         // 相似性搜索半径（采样点）
    this.RING = 1 << 15;               // 输入环 32768（0.68 s @48k）
    this.RING_MASK = this.RING - 1;
    this.SRING = 1 << 16;              // 伸缩后样本环 65536
    this.SRING_MASK = this.SRING - 1;

    this.window = new Float32Array(frame);
    for (let n = 0; n < frame; n++) {
      this.window[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / frame);
    }
    this.inL = new Float32Array(this.RING);
    this.inR = new Float32Array(this.RING);
    this.stL = new Float32Array(this.SRING);
    this.stR = new Float32Array(this.SRING);
    this.tpl = new Float32Array(this.W >> 1);

    this.targetRatio = 1;
    this.ratio = 1;
    this.bypass = false;
    this.resetState();

    this.port.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.type === 'semitone' || d.type === 'ratio') {
        const raw = Number(d.value);
        const v = d.type === 'semitone' ? Math.pow(2, raw / 12) : raw;
        if (isFinite(v) && v > 0.25 && v < 4) this.targetRatio = v;
      } else if (d.type === 'bypass') {
        const next = !!d.value;
        if (next !== this.bypass) {
          this.bypass = next;
          if (next) this.resetState();
        }
      } else if (d.type === 'flush') {
        this.resetState();
      }
    };
  }

  resetState() {
    this.writeAbs = 0;   // 写入输入环的总样本数（绝对位置）
    this.frames = 0;     // 已产出的 WSOLA 帧数
    this.lastQ = 0;      // 上一帧在输入里的起点（绝对位置）
    this.stWrite = 0;    // 伸缩后样本已产出到的绝对位置
    this.stRead = 0;     // 重采样读指针（浮点绝对位置）
    this.grid = 0;       // WSOLA 名义网格位置（浮点，绝对位置）
    if (this.ratio !== undefined) this.ratio = this.targetRatio;
    if (this.inL) { this.inL.fill(0); this.inR.fill(0); }
  }

  // 候选位置 q 与模板（上一帧的自然延续）的归一化相关得分
  scoreAt(q, len, stride) {
    const inL = this.inL, inR = this.inR, MASK = this.RING_MASK, tpl = this.tpl;
    let dot = 0, energy = 1e-9;
    for (let k = 0; k < len; k++) {
      const idx = (q + k * stride) & MASK;
      const v = inL[idx] + inR[idx];
      dot += tpl[k] * v;
      energy += v * v;
    }
    return dot / Math.sqrt(energy);
  }

  // 在 [base, base+DELTA) 里找与模板最相似的帧起点偏移（模板 = 上一帧尾部之后的自然延续）
  // base 是名义网格位置（绝对位置的第 k*Ha 个样本），偏移只在网格前方搜索：
  // 这样平均推进严格等于 Ha，不会因为"永远选最佳延续点"而退化成 1:1。
  searchOffset(base) {
    const inL = this.inL, inR = this.inR, MASK = this.RING_MASK;
    const W = this.W, DELTA = this.DELTA, stride = 2;
    const len = W >> 1;
    const tAbs = this.lastQ + this.HS; // 上一帧尾部之后，输入自然延续的位置
    const tpl = this.tpl;
    for (let k = 0; k < len; k++) {
      const idx = (tAbs + k * stride) & MASK;
      tpl[k] = inL[idx] + inR[idx];
    }
    let bestOff = 0, bestScore = -Infinity;
    for (let off = 0; off < DELTA; off += 4) {
      const s = this.scoreAt(base + off, len, stride);
      if (s > bestScore) { bestScore = s; bestOff = off; }
    }
    const rLo = Math.max(0, bestOff - 3), rHi = Math.min(DELTA - 1, bestOff + 4);
    for (let off = rLo; off <= rHi; off++) {
      const s = this.scoreAt(base + off, len, stride);
      if (s > bestScore) { bestScore = s; bestOff = off; }
    }
    return base + bestOff;
  }

  // 把输入 q 起的 N 个样本乘汉宁窗叠加到伸缩环的第 frames*HS 个位置
  overlapAdd(q) {
    const N = this.N, HS = this.HS, MASK = this.RING_MASK, SM = this.SRING_MASK;
    const base = this.frames * HS;
    const inL = this.inL, inR = this.inR, w = this.window, stL = this.stL, stR = this.stR;
    for (let n = 0; n < N; n++) {
      const s = (q + n) & MASK;
      const o = (base + n) & SM;
      const win = w[n];
      const vl = win * inL[s];
      const vr = win * inR[s];
      if (n < HS) {
        // 与上一帧的尾部重叠：累加
        stL[o] += vl;
        stR[o] += vr;
      } else {
        // 新的一段：直接写入（覆盖旧数据，不需要预先清零）
        stL[o] = vl;
        stR[o] = vr;
      }
    }
    this.stWrite = base + N;
  }

  // 能出几帧就出几帧
  emitFrames() {
    const N = this.N, HS = this.HS, DELTA = this.DELTA;
    for (;;) {
      let q;
      if (this.frames === 0) {
        if (this.writeAbs < N) return;
        q = 0;
        this.grid = 0;
      } else {
        const ha = HS / this.ratio;
        const grid = this.grid + ha;          // 名义网格位置（浮点，绝对位置）
        const base = Math.floor(grid);
        const maxQ = this.writeAbs - N;
        if (base + DELTA > maxQ) return;      // 窗口内所有候选都还读不全，等下一批输入
        q = this.searchOffset(base);
        this.grid = grid;
      }
      this.overlapAdd(q);
      this.lastQ = q;
      this.frames += 1;
    }
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const outR = out.length > 1 ? out[1] : null;
    const frames = outL.length;
    const inL = input && input[0] ? input[0] : null;
    const inR = input && input[1] ? input[1] : inL;

    if (this.bypass) {
      for (let i = 0; i < frames; i++) {
        const l = inL ? inL[i] : 0;
        const r = inR ? inR[i] : l;
        outL[i] = l;
        if (outR) outR[i] = r;
      }
      return true;
    }

    // 变调比平滑跟随目标（约 45 ms 时间常数），切半音不咔哒
    const k = 1 - Math.exp(-frames / (0.045 * sampleRate));
    this.ratio += (this.targetRatio - this.ratio) * k;
    if (Math.abs(this.targetRatio - this.ratio) < 1e-7) this.ratio = this.targetRatio;

    // 1) 写入输入环
    const MASK = this.RING_MASK, bufL = this.inL, bufR = this.inR;
    const wAbs = this.writeAbs;
    for (let i = 0; i < frames; i++) {
      const idx = (wAbs + i) & MASK;
      bufL[idx] = inL ? inL[i] : 0;
      bufR[idx] = inR ? inR[i] : 0;
    }
    this.writeAbs += frames;

    // 2) WSOLA 出帧
    this.emitFrames();

    // 3) 重采样输出（Hermite 插值，步长 = 当前变调比）
    // 只能读到「已完整重叠相加」的位置：最新一帧的后半段还要等下一帧来叠加，
    // 所以可用终点是 frames*HS，而不是刚写进的帧尾。
    const stL = this.stL, stR = this.stR, SM = this.SRING_MASK;
    const end = this.frames * this.HS;
    let pos = this.stRead;
    const step = this.ratio;
    for (let i = 0; i < frames; i++) {
      const i0 = Math.floor(pos);
      if (i0 + 1 >= end) {
        // 伸缩样本还没攒够（只可能出现在刚重置后的第一个 40 ms 内）
        outL[i] = 0;
        if (outR) outR[i] = 0;
        continue;
      }
      const frac = pos - i0;
      const a = i0 & SM, b = (i0 + 1) & SM;
      let l, r;
      if (i0 + 2 < end && i0 >= 1) {
        // Catmull-Rom / Hermite：需要前后各多一个样本
        const am1 = (i0 - 1) & SM, c = (i0 + 2) & SM;
        const l0 = stL[am1], l1 = stL[a], l2 = stL[b], l3 = stL[c];
        const r0 = stR[am1], r1 = stR[a], r2 = stR[b], r3 = stR[c];
        const f2 = frac * frac, f3 = f2 * frac;
        l = l1 + 0.5 * frac * (l2 - l0 + frac * (2 * l0 - 5 * l1 + 4 * l2 - l3 + frac * (3 * (l1 - l2) + l3 - l0)));
        r = r1 + 0.5 * frac * (r2 - r0 + frac * (2 * r0 - 5 * r1 + 4 * r2 - r3 + frac * (3 * (r1 - r2) + r3 - r0)));
        void f2; void f3;
      } else {
        l = stL[a] + (stL[b] - stL[a]) * frac;
        r = stR[a] + (stR[b] - stR[a]) * frac;
      }
      l = foliaSoftClip(l);
      r = foliaSoftClip(r);
      if (outR) {
        outL[i] = l;
        outR[i] = r;
      } else {
        outL[i] = (l + r) * 0.5;
      }
      pos += step;
    }
    this.stRead = pos;

    return true;
  }
}

registerProcessor('${PITCH_PROCESSOR_NAME}', FoliaPitchProcessor);
`;