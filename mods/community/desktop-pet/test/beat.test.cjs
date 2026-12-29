'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  INTENSITY_MIN,
  INTENSITY_MAX,
  INTENSITY_DEFAULT,
  clampIntensity,
  intensityGain,
  normalizeFrame,
  emptySnapshot,
  BeatEngine,
} = require('../lib/beat.cjs');

const TICK = 40;

// 生成一段测试音频帧：每 beatPeriod 毫秒出现一次 bass 脉冲（持续 onMs），其余为低底噪。
function runPattern(engine, { duration, beatPeriod = 500, onMs = 100, bassOn = 0.75, bassOff = 0.05, rmsOn = 0.35, rmsOff = 0.03 }) {
  const beats = [];
  let last = null;
  for (let t = 0; t < duration; t += TICK) {
    const on = t % beatPeriod < onMs;
    const frame = {
      bass: on ? bassOn : bassOff,
      mid: on ? 0.2 : 0.05,
      high: 0.08,
      rms: on ? rmsOn : rmsOff,
      at: t,
    };
    last = engine.push(frame, t);
    if (last.beat) beats.push(t);
  }
  return { beats, last };
}

test('normalizeFrame 把缺失或非法能量安全归零并限制在 0~1', () => {
  assert.deepEqual(normalizeFrame(null), { bass: 0, mid: 0, high: 0, rms: 0, at: null });
  const frame = normalizeFrame({ bass: 2, mid: -1, high: '0.4', rms: 'oops', at: 1234 });
  assert.equal(frame.bass, 1);
  assert.equal(frame.mid, 0);
  assert.equal(frame.high, 0.4);
  assert.equal(frame.rms, 0);
  assert.equal(frame.at, 1234);
});

test('节拍强度限制在 20~100，60 为 1 倍增益', () => {
  assert.equal(INTENSITY_MIN, 20);
  assert.equal(INTENSITY_MAX, 100);
  assert.equal(INTENSITY_DEFAULT, 60);
  assert.equal(clampIntensity(1), 20);
  assert.equal(clampIntensity(999), 100);
  assert.equal(clampIntensity('abc'), 60);
  assert.equal(clampIntensity(72.6), 73);
  assert.equal(intensityGain(60), 1);
  assert.ok(Math.abs(intensityGain(20) - 20 / 60) < 1e-9);
  assert.ok(intensityGain(100) > 1.6);
});

test('空引擎输出静止快照，静音输入不会产生假节拍', () => {
  const engine = new BeatEngine();
  assert.equal(emptySnapshot().bpm, 0);
  assert.deepEqual(engine.snapshot(0), emptySnapshot());
  for (let t = 0; t < 3000; t += TICK) {
    engine.push({ bass: 0.005, mid: 0.01, high: 0.01, rms: 0.004, at: t }, t);
  }
  const snap = engine.snapshot(3000);
  assert.equal(snap.beats, 0);
  assert.equal(snap.active, false);
  assert.equal(snap.pulse, 0);
  assert.ok(snap.level < 0.02);
});

test('稳定的持续低音不会每帧误触发节拍', () => {
  const engine = new BeatEngine();
  let beats = 0;
  for (let t = 0; t < 5000; t += TICK) {
    const result = engine.push({ bass: 0.62, mid: 0.2, high: 0.1, rms: 0.3, at: t }, t);
    if (result.beat) beats += 1;
  }
  // 开始时从静音切入的一次起音可以算一拍，之后持续稳定能量不应反复触发。
  assert.ok(beats <= 2, `持续低音误触发了 ${beats} 次节拍`);
});

test('120 BPM 合成脉冲能检测出稳定节拍，间隔受不应期限制', () => {
  const engine = new BeatEngine();
  const { beats } = runPattern(engine, { duration: 6000, beatPeriod: 500, onMs: 100 });
  assert.ok(beats.length >= 10 && beats.length <= 12, `6 秒 120BPM 应约 11 拍，实际 ${beats.length}`);
  for (let i = 1; i < beats.length; i += 1) {
    const gap = beats[i] - beats[i - 1];
    assert.ok(gap >= 360, `相邻节拍间隔 ${gap}ms 小于 360ms 不应期`);
    assert.ok(Math.abs(gap - 500) <= 80, `相邻节拍间隔 ${gap}ms 偏离 500ms 过多`);
  }
  const snap = engine.snapshot(6000);
  assert.equal(snap.beats, beats.length);
  assert.equal(snap.active, true);
  assert.ok(snap.bpm >= 100 && snap.bpm <= 140, `120 BPM 脉冲应估算为约 120，实际 ${snap.bpm}`);
  // 超过 4 秒没有新拍点后 BPM 过期清零，避免暂停后仍显示旧速度。
  assert.equal(engine.snapshot(6000 + 4500).bpm, 0);
});

test('不应期内即使再次出现强脉冲也不会重复触发', () => {
  const engine = new BeatEngine();
  runPattern(engine, { duration: 1000, beatPeriod: 500, onMs: 80 });
  const before = engine.snapshot(1000).beats;
  // 1000ms 处刚接近下一拍前；强制在 1050 / 1150 / 1250 / 1350ms 连续强脉冲，只允许少数（间隔 >=360ms）。
  let extra = 0;
  for (const t of [1050, 1150, 1250, 1350]) {
    const result = engine.push({ bass: 0.8, mid: 0.2, high: 0.1, rms: 0.35, at: t }, t);
    if (result.beat) extra += 1;
  }
  assert.ok(extra <= 2, `不应期内重复触发过多：${extra}`);
  assert.ok(engine.snapshot(1350).beats >= before);
});

test('约 300ms 的密集八分鼓点会被 360ms 不应期过滤成更舒缓的节拍', () => {
  const engine = new BeatEngine();
  const beats = [];
  for (let t = 0; t < 4200; t += 40) {
    const on = t % 300 < 80;
    const result = engine.push(
      { bass: on ? 0.78 : 0.38, mid: 0.3, high: 0.1, rms: on ? 0.3 : 0.08, at: t },
      t,
    );
    if (result.beat) beats.push(t);
  }
  assert.ok(beats.length >= 5 && beats.length <= 8, `4.2 秒应过滤到约 6~7 拍，实际 ${beats.length}`);
  for (let i = 1; i < beats.length; i += 1) {
    const gap = beats[i] - beats[i - 1];
    assert.ok(gap >= 360, `过滤后的间隔 ${gap}ms 仍小于 360ms`);
  }
});

test('节拍脉冲按指数衰减，停止采样后 active 与 level 会自然回落', () => {
  const engine = new BeatEngine();
  const { last } = runPattern(engine, { duration: 1800, beatPeriod: 500, onMs: 100 });
  let peakPulse = 0;
  // 找到一拍后的峰值 pulse
  for (const t of [500, 1000, 1500]) {
    const snapshot = engine.snapshot(t + 10);
    peakPulse = Math.max(peakPulse, snapshot.pulse);
  }
  assert.ok(peakPulse > 0.7 || last.pulse > 0.1, '节拍后应出现明显 pulse');
  const afterHalf = engine.snapshot(engine.lastBeatAt + 190);
  assert.ok(afterHalf.pulse > 0.2 && afterHalf.pulse < 0.55, `190ms 后 pulse 应衰减到约 0.37，实际 ${afterHalf.pulse}`);
  const afterLong = engine.snapshot(Math.max(engine.lastFrameAt, engine.lastBeatAt) + 1500);
  assert.ok(afterLong.pulse < 0.01, `长时间无拍后 pulse 应接近 0，实际 ${afterLong.pulse}`);
  assert.equal(afterLong.active, false, '停止采样超过 1.4 秒后应回到非活跃');
  assert.ok(afterLong.level < 0.2);
});

test('level 起音快于释放，且无新帧时 snapshot 会继续平滑下降', () => {
  const engine = new BeatEngine();
  engine.push({ bass: 0.1, rms: 0, at: 0 }, 0);
  engine.push({ bass: 0.1, rms: 0, at: 40 }, 40);
  const attack = engine.push({ bass: 0.1, rms: 0.5, at: 80 }, 80);
  assert.ok(attack.level > 0.2, `起音第一帧应快速上升，实际 ${attack.level}`);
  const levelNow = engine.snapshot(80).level;
  const later = engine.snapshot(700);
  assert.ok(later.level < levelNow, '没有新帧时 level 应自然回落');
});

test('连续节拍左右交替并累计 beats；reset 后清空状态', () => {
  const engine = new BeatEngine();
  const { beats } = runPattern(engine, { duration: 2200, beatPeriod: 500, onMs: 100 });
  assert.ok(beats.length >= 3);
  const sides = new Set();
  // 通过逐步回放检查 side 翻转
  const replay = new BeatEngine();
  for (let t = 0; t < 2200; t += TICK) {
    const on = t % 500 < 100;
    const result = replay.push(
      { bass: on ? 0.75 : 0.05, mid: 0.1, high: 0.05, rms: on ? 0.35 : 0.03, at: t },
      t,
    );
    if (result.beat) sides.add(result.side);
  }
  assert.deepEqual([...sides].sort(), [-1, 1], '连续节拍应左右交替');
  engine.reset();
  assert.equal(engine.snapshot(0).beats, 0);
  assert.equal(engine.snapshot(0).pulse, 0);
  assert.equal(engine.snapshot(0).active, false);
  assert.equal(engine.snapshot(0).bpm, 0, 'reset 后 BPM 应清零');
});

test('低底噪下的强拍仍可触发，参数边界被安全处理', () => {
  const engine = new BeatEngine({ historySize: 1, refractoryMs: 10, minBass: 2 });
  // 参数被安全归一到合理范围
  assert.ok(engine.historySize >= 8);
  assert.ok(engine.refractoryMs >= 190);
  assert.equal(engine.minBass, 1);
  const fallback = new BeatEngine({ pulseMs: 'bad', levelDecayMs: -5 });
  assert.ok(fallback.pulseMs >= 60);
  const result = fallback.push({ bass: 0.9, mid: 0.3, high: 0.1, rms: 0.4 }, 1000);
  assert.equal(result.beat, false, '历史样本不足时首个强帧不应直接算节拍');
  assert.ok(result.level > 0.15);
});