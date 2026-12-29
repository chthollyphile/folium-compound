'use strict';

// 桌面宠物 M4：节拍检测纯逻辑（不依赖 Electron / 浏览器，便于单元测试）。
// 输入：client.mjs 从 Folia 播放音频图里的 AnalyserNode 采到的低频 / 中频 / 高频 / RMS 能量（0~1）。
// 输出：平滑后的律动等级 level、每拍衰减的脉冲 pulse 与左右交替的 side，供 2D / 3D 形象做节拍律动。
// 只分析 Folia 自身播放的音频，不访问麦克风。

const INTENSITY_MIN = 20;
const INTENSITY_MAX = 100;
const INTENSITY_DEFAULT = 60;

const HISTORY_SIZE = 43; // 约 2.1 秒 @ 20Hz
const MIN_HISTORY = 7;
const REFRACTORY_MS = 360; // 相邻两拍至少间隔 360ms（约 166 BPM 上限，过滤鼓点八分/十六分音符的过密抖动）
const PULSE_DECAY_MS = 190;
const LEVEL_DECAY_MS = 520;
const ACTIVE_HOLD_MS = 1400;
const MIN_BASS = 0.055;
const MIN_RISE = 0.045;
const MIN_ONSET = 0.05; // 要求单帧明显跳升（约 3.5dB / 50ms），避免鼓点余震与缓慢抬升反复触发
const BEAT_TIMES_MAX = 13; // 最多保留 13 个拍点 → 12 个间隔，足以取稳定的中位 BPM
const BPM_MIN = 55;
const BPM_MAX = 180;
const BPM_STALE_MS = 4000;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return clamp(number, 0, 1);
}

function clampIntensity(value, fallback = INTENSITY_DEFAULT) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return clamp(Math.round(number), INTENSITY_MIN, INTENSITY_MAX);
}

// 强度 60 为 1 倍基准；20 → 约 0.33 倍，100 → 约 1.67 倍。
function intensityGain(value) {
  return clampIntensity(value) / INTENSITY_DEFAULT;
}

function normalizeFrame(frame) {
  const source = frame && typeof frame === 'object' ? frame : {};
  const at = Number(source.at);
  return {
    bass: clamp01(source.bass),
    mid: clamp01(source.mid),
    high: clamp01(source.high),
    rms: clamp01(source.rms),
    at: Number.isFinite(at) ? at : null,
  };
}

function emptySnapshot() {
  return {
    level: 0,
    pulse: 0,
    bass: 0,
    active: false,
    beats: 0,
    side: 1,
    beatAt: 0,
    lastBeatAgeMs: null,
    bpm: 0,
  };
}

function estimateBpm(beatTimes, lastBeatAt, now) {
  if (!Array.isArray(beatTimes) || beatTimes.length < 4) return 0;
  if (!Number.isFinite(lastBeatAt) || now - lastBeatAt > BPM_STALE_MS) return 0;
  const bpms = [];
  for (let i = 1; i < beatTimes.length; i += 1) {
    const gap = beatTimes[i] - beatTimes[i - 1];
    // 360ms 不应期以上的正常拍点间隔；过滤明显漏拍或抖动过大的样本。
    if (gap < 320 || gap > 1100) continue;
    const value = 60000 / gap;
    if (value >= BPM_MIN && value <= BPM_MAX) bpms.push(value);
  }
  if (bpms.length < 3) return 0;
  bpms.sort((a, b) => a - b);
  const mid = Math.floor(bpms.length / 2);
  const median = bpms.length % 2 === 0 ? (bpms[mid - 1] + bpms[mid]) / 2 : bpms[mid];
  return Math.round(median);
}

class BeatEngine {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.historySize = Math.max(8, Math.min(120, Math.round(Number(opts.historySize) || HISTORY_SIZE)));
    this.refractoryMs = Math.max(
      REFRACTORY_MS,
      Math.round(Number(opts.refractoryMs) || REFRACTORY_MS),
    );
    this.pulseMs = Math.max(60, Number(opts.pulseMs) || PULSE_DECAY_MS);
    this.levelDecayMs = Math.max(120, Number(opts.levelDecayMs) || LEVEL_DECAY_MS);
    this.activeHoldMs = Math.max(300, Number(opts.activeHoldMs) || ACTIVE_HOLD_MS);
    this.minBass = clamp01(opts.minBass === undefined ? MIN_BASS : opts.minBass);
    this.reset();
  }

  reset() {
    this.history = [];
    this.historySum = 0;
    this.prevBass = 0;
    this.level = 0;
    this.pulse = 0;
    this.bass = 0;
    this.beats = 0;
    this.side = 1;
    this.beatTimes = [];
    this.lastBeatAt = -Infinity;
    this.lastEnergyAt = -Infinity;
    this.lastFrameAt = 0;
    this.lastDecayAt = 0;
    this.lastBeatAge = null;
    return this;
  }

  _decayTo(now) {
    if (!this.lastDecayAt) {
      this.lastDecayAt = now;
      return;
    }
    const dt = Math.max(0, Math.min(3000, now - this.lastDecayAt));
    if (dt <= 0) return;
    this.lastDecayAt = now;
    this.pulse *= Math.exp(-dt / this.pulseMs);
    if (this.pulse < 0.003) this.pulse = 0;
    // 采样停止（暂停 / 切歌空档 / 取消接入）时，让平滑等级自然回落。
    if (!this.lastFrameAt || now - this.lastFrameAt > 180) {
      this.level *= Math.exp(-dt / this.levelDecayMs);
      if (this.level < 0.003) this.level = 0;
      this.bass *= Math.exp(-dt / this.levelDecayMs);
      if (this.bass < 0.003) this.bass = 0;
    }
  }

  push(frame, nowInput) {
    const normalized = normalizeFrame(frame);
    const now = Number.isFinite(Number(nowInput))
      ? Number(nowInput)
      : normalized.at !== null
        ? normalized.at
        : this.lastFrameAt
          ? this.lastFrameAt + 40
          : 0;
    this._decayTo(now);
    const dt = this.lastFrameAt
      ? Math.max(1, Math.min(500, now - this.lastFrameAt))
      : 40;
    this.lastFrameAt = now;

    // 能量平滑：起音快、释放慢，避免闪烁。
    const attack = 1 - Math.exp(-dt / 65);
    const release = 1 - Math.exp(-dt / 420);
    const alpha = normalized.rms > this.level ? attack : release;
    this.level = clamp01(this.level + (normalized.rms - this.level) * alpha);
    this.bass = normalized.bass;

    if (normalized.rms > 0.012 || normalized.bass > 0.025) {
      this.lastEnergyAt = now;
    }

    let beat = false;
    let strength = 0;
    const historyMean = this.history.length ? this.historySum / this.history.length : 0;
    if (
      normalized.bass >= this.minBass &&
      this.history.length >= MIN_HISTORY &&
      now - this.lastBeatAt >= this.refractoryMs
    ) {
      const threshold = historyMean + Math.max(MIN_RISE, historyMean * 0.06);
      const rise = normalized.bass - historyMean;
      const onset = normalized.bass - this.prevBass;
      if (normalized.bass >= threshold && rise >= MIN_RISE && onset >= MIN_ONSET) {
        beat = true;
        strength = clamp01(rise / 0.35);
      }
    }

    this.history.push(normalized.bass);
    this.historySum += normalized.bass;
    if (this.history.length > this.historySize) {
      this.historySum -= this.history.shift();
    }
    if (this.historySum < 0) this.historySum = 0;

    if (beat) {
      this.beats += 1;
      this.lastBeatAt = now;
      this.beatTimes.push(now);
      if (this.beatTimes.length > BEAT_TIMES_MAX) this.beatTimes.shift();
      this.pulse = 1;
      this.side = this.side >= 0 ? -1 : 1;
    }
    this.prevBass = normalized.bass;

    return { beat, strength, ...this.snapshot(now) };
  }

  snapshot(nowInput) {
    const now = Number.isFinite(Number(nowInput))
      ? Number(nowInput)
      : this.lastFrameAt || this.lastDecayAt || 0;
    if (now) this._decayTo(now);
    const sinceEnergy = this.lastEnergyAt === -Infinity ? Infinity : now - this.lastEnergyAt;
    const active =
      sinceEnergy <= this.activeHoldMs && (this.level > 0.008 || this.bass > 0.02);
    const lastBeatAgeMs =
      this.lastBeatAt === -Infinity ? null : Math.max(0, now - this.lastBeatAt);
    const bpm = estimateBpm(this.beatTimes, this.lastBeatAt, now);
    return {
      level: Number(clamp01(this.level).toFixed(4)),
      pulse: Number(clamp01(this.pulse).toFixed(4)),
      bass: Number(clamp01(this.bass).toFixed(4)),
      active: Boolean(active),
      beats: this.beats,
      side: this.side,
      beatAt: this.lastBeatAt === -Infinity ? 0 : Math.round(this.lastBeatAt),
      lastBeatAgeMs: lastBeatAgeMs === null ? null : Math.round(lastBeatAgeMs),
      bpm,
    };
  }
}

module.exports = {
  INTENSITY_MIN,
  INTENSITY_MAX,
  INTENSITY_DEFAULT,
  clampIntensity,
  intensityGain,
  normalizeFrame,
  emptySnapshot,
  BeatEngine,
};