import test from 'node:test';
import assert from 'node:assert/strict';
import { indexLyrics, progress, frameAt, timings } from '../src/timeline.mjs';
import { sample } from '../demo/sample.mjs';
import { frostAt } from '../src/scene/belobog.mjs';

const rows = indexLyrics(sample, l => l.endTime);
test('18.075 s: 3 holes, ring 4 linked to 1, half way through 靠窗; seek back to 8 s', () => {
  const mid = frameAt(rows, 18.075);
  assert.equal(mid.count, 3);
  assert.equal(mid.current.index, 3);
  assert.equal(mid.current.old, 0);
  const { unit, fraction } = progress(mid.current, 18.075);
  assert.equal(unit, 3);
  assert.ok(Math.abs(fraction - 0.5) < 1e-9);
  const back = frameAt(rows, 8);
  assert.equal(back.count, 1);
  assert.equal(back.current.index, 1);
  assert.deepEqual(progress(back.current, 8), { unit: -1, fraction: 0.5 });
  assert.deepEqual(frameAt(rows, 18.075), mid);
});

test('half-open gaps, replacement, render tail, static host index and empty input', () => {
  for (const [time, count] of [[0, 0], [14, 3], [15, 3], [24, 5]]) {
    const frame = frameAt(rows, time);
    assert.equal(frame.current, null);
    assert.equal(frame.count, count);
  }
  const extended = indexLyrics([{ ...sample[0], fullText: ' ' }, ...sample], l => l.endTime + 1);
  assert.equal(frameAt(extended, 6).count, 1);
  assert.equal(progress(frameAt(extended, 14.5).current, 14.5).fraction, 1);
  assert.equal(frameAt(extended, 0, 4).current.index, 3);
  assert.equal(frameAt([], 1).count, 0);
});

test('line-only highlights finish at replacement; host exit padding cannot swallow the final echo', () => {
  const shifted = indexLyrics([
    { fullText: 'A', startTime: 0, endTime: 4 },
    { fullText: 'B', startTime: 2, endTime: 4 },
  ], () => 5);
  assert.equal(progress(shifted[0], 1).fraction, 0.5);
  assert.equal(progress(shifted[0], 2).fraction, 1);
  assert.equal(frameAt(shifted, 4).count, 2);
});

test('Belobog frost grows in gaps only and thaws continuously on the next lyric', () => {
  const ice = t => frostAt(rows, frameAt(rows, t), t);
  for (const t of [0, 1, 2, 6, 10, 14, 17, 24, 30]) assert.equal(ice(t), 0);
  assert.ok(ice(14.2) > 0 && ice(14.2) < ice(14.8));
  assert.equal(ice(15.5), 1);
  assert.equal(ice(16), 1);
  assert.ok(ice(16.2) > ice(16.6) && ice(16.6) > 0);
  assert.equal(ice(15.5), 1);
  assert.equal(frostAt([], frameAt([], 15), 15), 0);
  const short = indexLyrics(sample, l => l.endTime + 1.6);
  const at = t => frostAt(short, frameAt(short, t), t);
  assert.ok(at(16) > 0 && at(16) < 0.3);
  assert.ok(Math.abs(at(15.999999) - at(16)) < 0.00001);
});

test('normalization, minimum distance, nearest eligible hole and short calls', () => {
  const seq = ['“Ｆoo   bar!”', 'hey', 'foo bar', 'Foo bar', 'hey', 'foo bar'];
  const indexed = indexLyrics(seq.map((fullText, startTime) => ({ fullText, startTime, endTime: startTime + 1 })), l => l.endTime);
  assert.deepEqual(indexed.map(row => row.old), [undefined, undefined, undefined, 0, undefined, 2]);
});

test('syllables, omitted spaces, invalid timings and unmappable text', () => {
  const a = { text: 'Love', startTime: 1, endTime: 2 }, b = { text: 'you', startTime: 2, endTime: 3 };
  const line = { fullText: 'Love  you', startTime: 1, endTime: 3 };
  assert.equal(timings({ ...line, words: [{ ...line, text: line.fullText, syllables: [a, b] }] })[1].from, 6);
  assert.equal(timings({ ...line, words: [{ ...a, syllables: [b] }, b] }).length, 2);
  for (const patch of [{ text: 'other' }, { startTime: 3 }, { endTime: 1 }, { endTime: 4 }]) {
    assert.deepEqual(timings({ ...line, words: [a, { ...b, ...patch }] }), []);
  }
});
