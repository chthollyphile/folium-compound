import test from 'node:test';
import assert from 'node:assert/strict';
import { createBook, validateInterval } from '../src/settings.mjs';
import { createPerformance, effects, energyMeter, finaleAt } from '../src/performance.mjs';
import { schedule } from '../src/sections.mjs';
import { sampleSchedule } from '../demo/sample.mjs';

test('the demo crosses only once, for 720 ms, and settles before the key frame', () => {
  const plan = schedule([], { manual: sampleSchedule });
  assert.equal(plan[0].cross, 0.72);
  assert.ok(effects(plan, 15.7).charge > 0);
  assert.ok(effects(plan, 16.36).burst > 0.99);
  for (const t of [16.73, 18.075, 20, 24]) assert.equal(effects(plan, t).burst, 0);
  assert.equal(effects(plan, 24).active, null);
});

test('finale waits for the last lyric and respects offsets, short tails, seeks and unknown duration', () => {
  const last = { end: 24 };
  assert.equal(finaleAt(last, 23, 23, 25), 0);
  assert.equal(finaleAt(last, 24.9, 24.9, 30), 0);
  assert.equal(finaleAt(last, 27, 27.5, 30), 0.5);
  assert.equal(finaleAt(last, 24.25, 24.25, 24.5), 0.5);
  assert.equal(finaleAt(last, 24, 24, 24), 1);
  assert.equal(finaleAt(last, 30, 30, 0), 0);
  assert.equal(finaleAt(undefined, 30, 30, 30), 1);
  assert.equal(finaleAt(last, 28, 28, 90), 0);
});

test('manual plans validate boundaries, isolate versions and drop anonymous tracks on change', () => {
  const book = createBook();
  const song = { id: '1', source: 'a' };
  const entries = [{ start: 42.5, end: 65, action: 'warp' }];
  for (const [start, end] of [[NaN, 3], [-1, 1], [9, 9], [0, 43], [44, 45], [65, 101]]) {
    assert.ok(validateInterval({ start, end }, entries, 100));
  }
  assert.equal(validateInterval({ start: 65, end: 100 }, entries, 100), '');
  book.save(song, 100, entries);
  book.save({ id: null }, 100, entries);
  book.songChanged();
  assert.equal(book.read({ id: null }, 100).entries, null);
  assert.equal(book.read({ ...song, source: 'b' }, 100).entries, null);
  assert.equal(book.read(song, 110).mismatch, true);
  assert.equal(book.read(song, 100).entries, entries);
});

test('manual warp stays on the audio clock; export never reads playback or analysis', () => {
  const book = createBook(), song = { source: 'a', id: '1' };
  book.save(song, 90, [{ start: 42.5, end: 65, action: 'warp' }]);
  let position = 42.8;
  const ctx = { song, getDuration: () => 90, isPaused: () => true };
  const live = createPerformance({ host: { folium: { major: 2, minor: 4 } }, playback: { getState: () => ({ song, position }) } }, ctx, [], book, true);
  for (const offset of [-0.5, 0.5]) assert.ok(live.paint(position + offset, 'manual', false).burst > 0.99);
  position = 50;
  assert.equal(live.paint(position, 'manual', false).burst, 0);
  assert.equal(live.paint(42.8, 'manual', true).active, null);
  const offline = createPerformance({}, ctx, [], book, false);
  assert.equal(offline.paint(42.8, 'manual', false).active, null);
});

test('stored analysis is optional and only read on Folium 2.5 or newer', () => {
  const ctx = { song: { id: '1' } };
  for (const [major, minor, expected] of [[1, 10, 0], [2, 1, 0], [2, 4, 0], [2, 5, 2], [3, 0, 2]]) {
    let reads = 0;
    const read = async () => { reads++; return null; };
    const host = { folium: { major, minor } };
    const show = createPerformance({ host, analysis: { getBeats: read, getDrums: read } }, ctx, [], createBook(), true);
    show.dispose();
    assert.equal(reads, expected, `Folium ${major}.${minor}`);
  }
  createPerformance({ host: { folium: { major: 2, minor: 5 } } }, ctx, [], createBook(), true).dispose();
});

test('late analysis affects future entrances only and cannot redraw a disposed song', async () => {
  const song = { source: 'local', id: 'live' }, book = createBook();
  const rows = [10, 16, 30].map((start, i) => ({ start, end: start + 5, key: '', line: { isChorus: i !== 1 } }));
  let position = 10.2, redraws = 0;
  const beats = Promise.withResolvers();
  const folium = {
    host: { folium: { major: 2, minor: 5 } }, playback: { getState: () => ({ song, position }) },
    analysis: { getBeats: () => beats.promise, getDrums: async () => null },
  };
  const ctx = { song, getDuration: () => 40, isPaused: () => true };
  const mount = () => createPerformance(folium, ctx, rows, book, true, () => redraws++);
  const old = mount();
  old.dispose();
  const current = mount();
  const paint = () => current.paint(position, 'auto', false);
  assert.equal(paint().active.cross, 0.6);
  beats.resolve({ times: [10, 10.4, 10.8, 30, 30.4, 30.8], downbeats: [] });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(redraws, 1);
  assert.equal(paint().active.cross, 0.6);
  position = 30.2;
  assert.ok(Math.abs(paint().active.cross - 0.4) < 1e-9);
  current.dispose();
});

test('energy meter ignores isolated peaks, accelerates on sustained power and resets on seek', () => {
  const meter = energyMeter();
  for (let i = 0; i < 150; i++) assert.equal(meter(i / 10, i === 115 ? 1 : 0.1), 0);
  for (let i = 150; i < 190; i++) meter(i / 10, 0.7);
  assert.ok(meter(19, 0.7) > 0);
  assert.equal(meter(5, 0.8), 0);
  assert.equal(meter(30, 0.8), 0);
});
