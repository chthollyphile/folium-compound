import test from 'node:test';
import assert from 'node:assert/strict';
import { beatPulse, findSections, schedule } from '../src/sections.mjs';

const keys = ['穿过夜色', '看见群星', '抵达明天'];
const row = (start, end, line = {}, key = '车站') => ({ start, end, line, key });
const chorus = (start, end) => row(start, end, { isChorus: true });
const block = (start, words = keys, step = 2) => words.map((key, i) => row(start + i * step, start + (i + 1) * step, {}, key));
const ticks = (start, count, step) => Array.from({ length: count }, (_, i) => start + i * step);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

test('无歌词、空分析、单次鼓击或只有拍点都不产生段落', () => {
  const beats = { times: [1, 2], downbeats: [1] };
  assert.deepEqual(schedule(findSections([]), { beats, drums: { times: [1] } }), []);
  assert.deepEqual(schedule(findSections(block(1))), []);
  assert.deepEqual(schedule(findSections([chorus(0, 10)]), { beats: { times: [], downbeats: [] } }), [
    { start: 0, end: 10, source: 'chorus', action: 'warp', charge: 0, cross: 0.6, fall: 0.8 },
  ]);
});

test('明确段名优先于 isChorus，连续副歌只取首句起点和末句显示终点', () => {
  const rows = [
    row(0, 2, { songPart: 'Pre-Chorus', isChorus: true }),
    row(2, 4, { songPart: '预副歌', isChorus: true }),
    row(4, 6, { songPart: ' CHORUS 1 ', isChorus: false }),
    chorus(6, 8), row(8, 11, { songPart: '副歌' }),
    row(11, 13, { songPart: 'Verse', isChorus: true }),
  ];
  assert.deepEqual(schedule(findSections(rows)), [
    { start: 4, end: 11, source: 'chorus', action: 'warp', charge: 0.8, cross: 0.6, fall: 0.8 },
  ]);
});

test('三句、相距 20 秒、两段各 6 秒均含边界；预读首次与后续各次', () => {
  const sections = findSections([...block(0), ...block(20), ...block(40)]);
  assert.deepEqual(schedule(sections, { manual: [] }).map(s => [s.start, s.end, s.source, s.action]), [
    [0, 6, 'repeat', 'glow'], [20, 26, 'repeat', 'glow'], [40, 46, 'repeat', 'glow'],
  ]);
  for (const rows of [
    [...block(0), ...block(19.99)],
    [...block(0, keys, 1.9), ...block(20)],
    [...block(0), ...block(20, keys, 1.9)],
    [...block(0, keys, 8), ...block(20, keys, 8)],
  ]) assert.deepEqual(findSections(rows), []);
});

test('单句反复、两句、纯衬词和明确的非副歌行不凑成三句', () => {
  for (const words of [[keys[0]], keys.slice(0, 2), Array(3).fill(keys[0]), [keys[0], '啦，啦啦', keys[2]], [keys[0], 'oh oh', keys[2]]]) {
    assert.deepEqual(findSections([...block(0, words, 4), ...block(20, words, 4)]), []);
  }
  for (const songPart of ['Verse', '主歌', 'Pre-Chorus', '预副歌']) {
    const rows = [...block(0), ...block(20)];
    rows[1].line = { songPart, isChorus: true };
    assert.deepEqual(findSections(rows), []);
  }
});

test('包含时保留最长序列，明确副歌优先，推断只补空白', () => {
  const words = [...keys, '列车到站'];
  const rows = [...block(0, words), ...block(20, words), ...block(40, words.slice(1))];
  rows[1].line = { songPart: 'Chorus' };
  assert.deepEqual(schedule(findSections(rows)).map(s => [s.start, s.end, s.source]), [
    [2, 4, 'chorus'], [20, 28, 'repeat'], [40, 46, 'repeat'],
  ]);
});

test('鼓击按音频入口分别比较 [t-8,t) 与 [t,t+4)，缺窗口、稀疏或涨幅不足仅柔光', () => {
  const sections = findSections([...block(10.5), ...block(30.5)]);
  const actions = (times, duration = 40) => schedule(sections, { offset: 0.5, drums: { times }, duration }).map(s => s.action);
  const rise = [...ticks(2, 20, 0.4), ...ticks(10, 13, 0.3)]; // 3.25 / 2.5 = 1.3
  assert.deepEqual(actions(rise), ['warp', 'glow']);
  assert.deepEqual(actions(rise.slice(0, -1)), ['glow', 'glow']);
  assert.deepEqual(actions([10, ...ticks(30, 7, 0.5), 34]), ['glow', 'glow']);
  assert.deepEqual(actions(ticks(30, 8, 0.5)), ['glow', 'warp']);
  assert.deepEqual(actions(ticks(30, 8, 0.5), 33.99), ['glow', 'glow']);
  const early = findSections([...block(7.99), ...block(30)]);
  assert.equal(schedule(early, { drums: { times: ticks(7.99, 8, 0.5) } })[0].action, 'glow');
});

test('同一预读结果可反复调整偏移，只有自动冲刺在 180 ms 内吸附最近首拍', () => {
  const sections = findSections([chorus(10, 20)]);
  const beats = { times: [9.32, 9.67, 10.319], downbeats: [9.32, 9.67, 10.319] };
  const at = offset => schedule(sections, { offset, beats })[0];
  assert.equal(at(0.5).start, 9.67);
  assert.equal(at(0.5).end, 19.5);
  assert.equal(at(-0.5).start, 10.5);
  assert.equal(at(-0.5).end, 20.5);
  assert.equal(schedule(sections, { beats: { times: [10.18], downbeats: [10.18] } })[0].start, 10.18);
  assert.equal(schedule(sections, { beats: { times: [10.1], downbeats: [] } })[0].start, 10);
  assert.equal(schedule(findSections([...block(10), ...block(30)]), { beats: { downbeats: [10.1] } })[0].start, 10);
});

test('按局部中位拍长适应 72 → 150 BPM，离群间距不改变穿越', () => {
  const sections = findSections([chorus(10, 16), row(16, 20), chorus(30, 36)]);
  const times = [...ticks(7.5, 12, 60 / 72), 28.8, 29.6, 30, ...ticks(30.4, 17, 60 / 150)];
  const [slow, fast] = schedule(sections, { beats: { times, downbeats: [] } });
  close(slow.charge, 5 / 3);
  close(slow.cross, 5 / 6);
  close(slow.fall, 5 / 3);
  close(fast.charge, 0.8);
  close(fast.cross, 0.4);
  close(fast.fall, 0.8);
  for (const [gap, expected] of [[0.2, 0.32], [1, 0.85]]) {
    const [first, second] = schedule(sections, { beats: { times: ticks(10, 4, gap), downbeats: [] } });
    close(first.cross, expected);
    close(second.cross, 0.6);
  }
});

test('吸附后不足 8 秒仅巡航，恰好 8 秒允许跃迁；蓄力不侵入前段', () => {
  const rows = [chorus(1, 7), row(7, 8), chorus(9, 9.05), row(9.05, 9.1), chorus(9.1, 15)];
  const beats = { times: [1.1], downbeats: [1.1] };
  const result = schedule(findSections(rows), { beats });
  assert.deepEqual(result.map(s => s.action), ['warp', 'cruise', 'warp']);
  assert.equal(result[1].cross, 0);
  close(result[2].charge, 0.05);
});

test('开场即副歌即使向后吸附也不蓄力，小数秒相隔恰好 8 秒不误判', () => {
  const rows = [chorus(0, 3), row(3, 4), chorus(8.1, 10)];
  const [opening] = schedule(findSections(rows), { beats: { times: [0.1], downbeats: [0.1] } });
  assert.equal(opening.start, 0.1);
  assert.equal(opening.charge, 0);
  const sections = findSections([chorus(0.2, 3), row(3, 4), chorus(8.2, 10)]);
  assert.equal(schedule(sections)[1].action, 'warp');
});

test('自动段裁到音频范围，吸附不得侵入前段或越过段尾', () => {
  const sections = findSections([chorus(0, 10), row(10, 10.1), chorus(10.1, 20), row(20, 21), chorus(21, 24)]);
  const beats = { times: [9.45], downbeats: [9.45] };
  const result = schedule(sections, { offset: 0.5, duration: 18, beats });
  assert.deepEqual(result.map(s => [s.start, s.end]), [[0, 9.5], [9.6, 18]]);
  assert.equal(result[0].charge, 0);
  assert.equal(schedule(findSections([chorus(9.4, 9.44)]), { beats })[0].start, 9.4);
});

test('手动整曲接管，排序但不改输入、不吸附、不跟歌词偏移，无歌词也可用', () => {
  const manual = [
    { start: 107, end: 129.5, action: 'glow' },
    { start: 42.5, end: 65, action: 'warp', cross: 1.2 },
    { start: 70, end: 80, action: 'cruise' },
  ];
  const beats = { times: [42.6], downbeats: [42.6] };
  for (const offset of [-0.5, 0.5]) {
    const result = schedule(findSections([chorus(10, 15)]), { manual, beats, offset });
    assert.deepEqual(result.map(s => [s.start, s.end, s.source, s.action, s.cross]), [
      [42.5, 65, 'manual', 'warp', 1.2], [70, 80, 'manual', 'cruise', 0], [107, 129.5, 'manual', 'glow', 0],
    ]);
    assert.deepEqual(result, schedule([], { manual, beats }));
  }
  assert.equal(manual[0].start, 107);
});

test('手动短段等比压缩穿越与回落，相邻跃迁不受自动冷却限制', () => {
  const [a, b] = schedule([], { manual: [
    { start: 0, end: 0.4, action: 'warp', cross: 0.8 },
    { start: 0.5, end: 0.85, action: 'warp' },
  ] });
  assert.equal(a.charge, 0);
  close(a.cross, 0.2);
  close(a.fall, 0.2);
  close(b.charge, 0.1);
  close(b.cross, 0.15);
  close(b.fall, 0.2);
});

test('闪光只在拍后衰减，首拍更强，倒拖不依赖历史，缺数据返回 0', () => {
  const beats = { times: [0, 0.5, 1], downbeats: [0] };
  for (const empty of [null, undefined, {}, { times: [], downbeats: [] }]) assert.equal(beatPulse(empty, 0), 0);
  assert.equal(beatPulse(beats, -0.01), 0);
  assert.equal(beatPulse(beats, 0.49), 0);
  assert.equal(beatPulse(beats, 2), 0);
  const normal = beatPulse(beats, 0.5);
  assert.ok(normal > beatPulse(beats, 0.55) && beatPulse(beats, 0.55) > 0);
  assert.ok(normal < beatPulse(beats, 0));
  assert.equal(beatPulse(beats, 0), 1);
});
