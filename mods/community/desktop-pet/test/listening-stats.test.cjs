'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const listening = require('../lib/listening-stats.cjs');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

function snapshot(song, options = {}) {
  return {
    available: options.available !== false,
    state: options.state || 'playing',
    song,
    artist: options.artist || '歌手甲',
    position: Number(options.position || 0),
    duration: options.duration === undefined ? 200 : Number(options.duration),
  };
}

function localTime(year, month, day, hour = 12, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

test('默认听歌统计与空周报可安全生成', () => {
  const now = localTime(2026, 12, 25, 15);
  const stats = listening.defaultListeningStats(now);
  assert.equal(stats.lifetimeMs, 0);
  assert.equal(stats.lifetimeDays, 0);
  const report = listening.buildListeningReport(stats, { now });
  assert.equal(report.weekStart, '2026-12-21');
  assert.equal(report.weekEnd, '2026-12-27');
  assert.equal(report.today.ms, 0);
  assert.equal(report.week.totalMs, 0);
  assert.equal(report.week.activeDays, 0);
  assert.equal(report.week.averageActiveDayMs, 0);
  assert.equal(report.week.peakHour, null);
  assert.equal(report.week.longestSessionMs, 0);
  assert.equal(report.week.days.length, 7);
  assert.equal(report.week.days[0].weekday, '周一');
  assert.equal(report.week.days[4].isToday, true);
  assert.equal(report.week.days[5].isFuture, true);
  assert.equal(report.canPrev, false);
  assert.equal(report.canNext, false);
  assert.equal(report.allTime.listeningDays, 0);
});

test('ListeningTracker 只在 playing 且可用时累计，实时增量有上限保护', () => {
  const base = localTime(2026, 12, 25, 10, 0);
  const tracker = new listening.ListeningTracker({ now: base });
  assert.equal(tracker.observe(snapshot('歌曲A', { position: 0 }), base).changed, true);
  assert.equal(tracker.stats.days['2026-12-25'].ms, 0);
  assert.equal(tracker.stats.lifetimePlays, 1);

  let now = base;
  for (let i = 0; i < 10; i += 1) {
    now += 150;
    tracker.observe(snapshot('歌曲A', { position: (i + 1) * 0.15, artist: '歌手甲' }), now);
  }
  let day = tracker.stats.days['2026-12-25'];
  assert.equal(day.ms, 1500);
  assert.equal(day.hours[10], 1500);
  assert.equal(day.plays, 1);
  assert.equal(tracker.stats.lifetimeMs, 1500);
  assert.equal(tracker.stats.lifetimePlays, 1);
  assert.equal(tracker.stats.lifetimeDays, 1);

  // 间隔 10 秒后恢复记录：单次增量最多 1.5 秒，避免睡眠后补记大量时长。
  now += 10000;
  tracker.observe(snapshot('歌曲A', { position: 3 }), now);
  day = tracker.stats.days['2026-12-25'];
  assert.equal(day.ms, 3000);
  assert.equal(day.songs[0].ms, 3000);

  // 暂停、停止或不可用时不累计时长；暂停会记录一次 pauses。
  now += 150;
  tracker.observe(snapshot('歌曲A', { state: 'paused', position: 3.15 }), now);
  assert.equal(day.ms, 3000);
  assert.equal(day.pauses, 1);
  assert.equal(tracker.stats.lifetimePauses, 1);
  now += 150;
  tracker.observe(snapshot('歌曲A', { state: 'stopped', position: 3.15 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲A', { available: false }), now);
  assert.equal(day.ms, 3000);
  assert.equal(tracker.stats.lifetimePlays, 1);
});

test('连续播放只计一次播放；暂停恢复不重复计数；切歌与提前切歌计数正确', () => {
  const base = localTime(2026, 12, 25, 20, 0);
  const tracker = new listening.ListeningTracker({ now: base });
  let now = base;
  tracker.observe(snapshot('歌曲A', { position: 1 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲A', { position: 1.15 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲A', { state: 'paused', position: 1.3 }), now);
  now += 150;
  // 暂停状态换到另一首不计数，也不会覆盖正在听的歌曲
  tracker.observe(snapshot('歌曲B', { state: 'paused', position: 0, artist: '歌手乙' }), now);
  now += 150;
  tracker.observe(snapshot('歌曲A', { position: 1.3 }), now); // 继续同一首
  now += 150;
  tracker.observe(snapshot('歌曲A', { position: 1.45 }), now);
  let day = tracker.stats.days['2026-12-25'];
  assert.equal(day.plays, 1);
  assert.equal(tracker.stats.lifetimePlays, 1);
  assert.equal(day.pauses, 1);

  // 未到 85% 就切到下一首：新歌计一次播放，旧歌计一次切歌。
  now += 150;
  tracker.observe(snapshot('歌曲B', { position: 0, artist: '歌手乙' }), now);
  day = tracker.stats.days['2026-12-25'];
  assert.equal(day.plays, 2);
  assert.equal(tracker.stats.lifetimePlays, 2);
  assert.equal(day.skips, 1);
  assert.equal(tracker.stats.lifetimeSkips, 1);

  // 播到 85% 后进入下一首：不计切歌。
  now += 150;
  tracker.observe(snapshot('歌曲B', { position: 195, duration: 200, artist: '歌手乙' }), now);
  now += 150;
  tracker.observe(snapshot('歌曲C', { position: 0 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲C', { position: 195, duration: 200 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲D', { position: 0 }), now);
  day = tracker.stats.days['2026-12-25'];
  assert.equal(day.plays, 4);
  assert.equal(day.skips, 1);

  // D 播到结尾后切到 A（A 再计一次播放），再把 A 从中段拖回开头：视为重播，再计一次播放。
  now += 150;
  tracker.observe(snapshot('歌曲D', { position: 195, duration: 200 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲A', { position: 10 }), now);
  now += 150;
  tracker.observe(snapshot('歌曲A', { position: 0.1 }), now);
  day = tracker.stats.days['2026-12-25'];
  assert.equal(day.plays, 6);
  assert.equal(day.skips, 1);
});

test('Folia 秒级播放位置可正确识别提前切歌、自然播完与重播', () => {
  const base = localTime(2026, 12, 25, 22, 0);
  const tracker = new listening.ListeningTracker({ now: base });
  let now = base;
  tracker.observe(snapshot('歌曲A', { position: 0, duration: 240 }), now);
  // 12 秒时手动下一曲：属于提前切歌。
  now += 1000;
  tracker.observe(snapshot('歌曲A', { position: 12, duration: 240 }), now);
  now += 1000;
  tracker.observe(snapshot('歌曲B', { position: 0, duration: 240, artist: '歌手乙' }), now);
  assert.equal(tracker.stats.days['2026-12-25'].skips, 1);
  // 播到 3 分 50 秒（时长 4 分钟，约 96%）后自然切歌：不计切歌。
  now += 1000;
  tracker.observe(snapshot('歌曲B', { position: 230, duration: 240, artist: '歌手乙' }), now);
  now += 1000;
  tracker.observe(snapshot('歌曲C', { position: 0, duration: 240 }), now);
  assert.equal(tracker.stats.days['2026-12-25'].skips, 1);
  // 同一首歌从 15 秒回到 0.2 秒：重播，播放次数 +1。
  now += 1000;
  tracker.observe(snapshot('歌曲C', { position: 15, duration: 240 }), now);
  now += 1000;
  tracker.observe(snapshot('歌曲C', { position: 0.2, duration: 240 }), now);
  assert.equal(tracker.stats.days['2026-12-25'].plays, 4);
  assert.equal(tracker.stats.days['2026-12-25'].skips, 1);
});

test('连续听歌时段在超过 30 秒间隔后重新计算，并记录每日最长时段', () => {
  const base = localTime(2026, 12, 25, 21, 0);
  const tracker = new listening.ListeningTracker({ now: base });
  let now = base;
  tracker.observe(snapshot('歌曲A', { position: 0 }), now);
  for (let i = 0; i < 6; i += 1) {
    now += 150;
    tracker.observe(snapshot('歌曲A', { position: (i + 1) * 0.15 }), now);
  }
  assert.equal(tracker.stats.days['2026-12-25'].longestSessionMs, 900);

  // 45 秒没有播放：本次会话断开，单次增量仍被限制在 1.5 秒。
  now += 45000;
  tracker.observe(snapshot('歌曲A', { position: 5 }), now);
  assert.equal(tracker.stats.days['2026-12-25'].longestSessionMs, 1500);
  now += 150;
  tracker.observe(snapshot('歌曲A', { position: 5.15 }), now);
  assert.equal(tracker.stats.days['2026-12-25'].longestSessionMs, 1650);
});

test('buildListeningReport 汇总今日 / 本周 / 往周 / 累计与 Top 歌曲歌手', () => {
  const now = localTime(2026, 12, 25, 15);
  const makeDay = (date, ms, hours, songs, artists, extra = {}) => ({
    date,
    ms,
    plays: extra.plays || 1,
    pauses: extra.pauses || 0,
    skips: extra.skips || 0,
    longestSessionMs: extra.longestSessionMs || ms,
    hours,
    songs,
    artists,
  });
  const hours = (hour, ms) => {
    const result = new Array(24).fill(0);
    result[hour] = ms;
    return result;
  };
  const stats = {
    version: 1,
    createdAt: localTime(2026, 12, 1),
    updatedAt: now,
    lifetimeMs: 7200000,
    lifetimePlays: 20,
    lifetimePauses: 2,
    lifetimeSkips: 3,
    lifetimeDays: 5,
    days: {
      '2026-12-07': makeDay('2026-12-07', 300000, hours(9, 300000), [
        { title: '旧歌', artist: '老歌手', ms: 300000, plays: 1 },
      ], [{ name: '老歌手', ms: 300000, plays: 1 }]),
      '2026-12-14': makeDay('2026-12-14', 600000, hours(18, 600000), [
        { title: '上周歌', artist: '周歌手', ms: 600000, plays: 2 },
      ], [{ name: '周歌手', ms: 600000, plays: 2 }], { plays: 2 }),
      '2026-12-21': makeDay('2026-12-21', 3600000, hours(20, 3600000), [
        { title: '歌曲A', artist: '歌手甲', ms: 2400000, plays: 3 },
        { title: '歌曲B', artist: '歌手乙', ms: 1200000, plays: 2 },
      ], [
        { name: '歌手甲', ms: 2400000, plays: 3 },
        { name: '歌手乙', ms: 1200000, plays: 2 },
      ], { plays: 5, pauses: 1, skips: 1, longestSessionMs: 1800000 }),
      '2026-12-23': makeDay('2026-12-23', 1800000, hours(20, 1200000), [
        { title: '歌曲A', artist: '歌手甲', ms: 1200000, plays: 2 },
        { title: '歌曲C', artist: '歌手丙', ms: 600000, plays: 1 },
      ], [
        { name: '歌手甲', ms: 1200000, plays: 2 },
        { name: '歌手丙', ms: 600000, plays: 1 },
      ], { plays: 3, pauses: 1, skips: 2, longestSessionMs: 900000 }),
      '2026-12-25': makeDay('2026-12-25', 900000, hours(21, 900000), [
        { title: '歌曲B', artist: '歌手乙', ms: 900000, plays: 2 },
      ], [
        { name: '歌手乙', ms: 900000, plays: 2 },
      ], { plays: 2, longestSessionMs: 450000 }),
    },
  };

  const report = listening.buildListeningReport(stats, { now });
  assert.equal(report.weekOffset, 0);
  assert.equal(report.relativeLabel, '本周');
  assert.equal(report.weekStart, '2026-12-21');
  assert.equal(report.canPrev, true);
  assert.equal(report.canNext, false);

  assert.equal(report.today.ms, 900000);
  assert.equal(report.today.plays, 2);
  assert.equal(report.today.uniqueSongs, 1);
  assert.equal(report.today.topSong.title, '歌曲B');

  assert.equal(report.week.totalMs, 6300000);
  assert.equal(report.week.plays, 10);
  assert.equal(report.week.pauses, 2);
  assert.equal(report.week.skips, 3);
  assert.equal(report.week.activeDays, 3);
  assert.equal(report.week.averageActiveDayMs, 2100000);
  assert.equal(report.week.longestSessionMs, 1800000);
  assert.equal(report.week.peakHour, 20);
  assert.equal(report.week.peakHourMs, 4800000);
  assert.equal(report.week.uniqueSongs, 3);
  assert.equal(report.week.uniqueArtists, 3);

  assert.deepEqual(report.week.topSongs.map((item) => item.title), ['歌曲A', '歌曲B', '歌曲C']);
  assert.equal(report.week.topSongs[0].ms, 3600000);
  assert.equal(report.week.topSongs[0].plays, 5);
  assert.deepEqual(report.week.topArtists.map((item) => item.name), ['歌手甲', '歌手乙', '歌手丙']);
  assert.equal(report.week.topArtists[0].ms, 3600000);

  const prev = listening.buildListeningReport(stats, { now, weekOffset: -1 });
  assert.equal(prev.weekOffset, -1);
  assert.equal(prev.relativeLabel, '上周');
  assert.equal(prev.weekStart, '2026-12-14');
  assert.equal(prev.week.totalMs, 600000);
  assert.equal(prev.canNext, true);
  assert.equal(prev.canPrev, true);
  assert.equal(prev.week.days[0].date, '2026-12-14');

  const prev2 = listening.buildListeningReport(stats, { now, weekOffset: -2 });
  assert.equal(prev2.week.totalMs, 300000);
  assert.equal(prev2.canPrev, false);

  const future = listening.buildListeningReport(stats, { now, weekOffset: 5 });
  assert.equal(future.weekOffset, 0);
  const tooFar = listening.buildListeningReport(stats, { now, weekOffset: -99 });
  assert.equal(tooFar.weekOffset, -12);

  assert.equal(report.allTime.ms, 7200000);
  assert.equal(report.allTime.plays, 20);
  assert.equal(report.allTime.pauses, 2);
  assert.equal(report.allTime.skips, 3);
  assert.equal(report.allTime.listeningDays, 5);
  assert.equal(report.allTime.firstDate, '2026-12-07');
});

test('听歌统计存储：原子保存、损坏回退、90 天保留与非法数据清理', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-listening-'));
  try {
    const now = localTime(2026, 12, 25, 15);
    const stats = listening.defaultListeningStats(now);
    const tracker = new listening.ListeningTracker({ stats, now: now - 1000 });
    tracker.observe(snapshot('保存测试', { position: 0.1 }), now - 1000);
    tracker.observe(snapshot('保存测试', { position: 0.25 }), now);
    const saved = listening.saveListeningStats(dir, tracker.stats, now);
    assert.ok(fs.existsSync(path.join(dir, 'listening.json')));
    assert.ok(!fs.existsSync(path.join(dir, 'listening.json.tmp')));
    assert.equal(saved.days['2026-12-25'].ms, 1000);

    const loaded = listening.loadListeningStats(dir, now);
    assert.equal(loaded.days['2026-12-25'].ms, 1000);
    assert.equal(loaded.lifetimeMs, 1000);
    assert.equal(loaded.lifetimePlays, 1);

    fs.writeFileSync(path.join(dir, 'listening.json'), '{broken json', 'utf8');
    const fallback = listening.loadListeningStats(dir, now);
    assert.equal(fallback.lifetimeMs, 0);
    assert.ok(fs.existsSync(path.join(dir, 'listening.json.bad')), '损坏存档应备份为 .bad');

    const oldDate = listening.dateKey(localTime(2026, 9, 1, 12));
    const recentDate = listening.dateKey(localTime(2026, 10, 1, 12));
    const cleaned = listening.sanitizeListeningStats({
      days: {
        [oldDate]: { ms: 999999, hours: new Array(24).fill(1000) },
        [recentDate]: { ms: 1234, hours: new Array(24).fill(0) },
        'not-a-date': { ms: 1 },
      },
      lifetimeMs: 2222,
      lifetimeDays: 0,
    }, localTime(2026, 12, 25, 15));
    assert.equal(cleaned.days[oldDate], undefined);
    assert.equal(cleaned.days['not-a-date'], undefined);
    assert.equal(cleaned.days[recentDate].ms, 1234);
    assert.equal(cleaned.lifetimeMs, 2222);
    assert.equal(cleaned.lifetimeDays, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('主进程、设置中心、预加载、客户端与清单完整接通听歌陪伴功能', () => {
  const main = [read('main.cjs'), read('main/cover-sync.cjs'), read('main/manager-ipc.cjs'), read('main/context-menu.cjs')].join('\n');
  for (const token of [
    "listeningLib = require('./lib/listening-stats.cjs')",
    "const MOD_VERSION = '0.9.12'",
    'function observeListening',
    'function flushListening',
    'function managerListeningReport',
    'listening: managerListeningReport()',
    "manager:listening-report",
    "'manager:export-listening-report'",
    'data:image/png;base64,',
    '89504e470d0a1a0a',
    'observeListening(now)',
    'flushListening();',
    "openManagerWindow('listening')",
    "case 'manage-listening'",
    '听歌陪伴周报…',
    "if (tab === 'skins' || tab === 'listening') return tab;",
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少听歌陪伴接线 ${token}`);
  }
  assert.ok(!main.includes('updateListeningMilestones'), '已移除的听歌里程碑不应再接入轮询');
  const pollStart = main.indexOf('pollTimer = setInterval');
  assert.ok(pollStart > 0 && main.slice(pollStart, pollStart + 700).includes('observeListening'), '轮询播放快照时应记录听歌统计');

  const html = read('manager.html');
  for (const token of [
    'data-tab="listening"',
    'id="panelListening"',
    'id="tabBtnListening"',
    'id="listenTopSongs"',
    'id="listenTopArtists"',
    'id="listenBars"',
    'id="listeningExportBtn"',
    'id="listenPrevWeekBtn"',
  ]) {
    assert.ok(html.includes(token), `manager.html 缺少听歌陪伴界面 ${token}`);
  }
  assert.equal((html.match(/data-tab="/g) || []).length, 3, '设置中心应为三个标签页');

  const js = read('manager.js');
  for (const token of [
    'function renderListening',
    'function loadListeningReport',
    'function shiftListeningWeek',
    'function drawListeningReportCard',
    'function handleExportListeningReport',
    'api.exportListeningReport',
    'api.listeningReport',
    'panelListening',
    'drawListeningReportCard',
  ]) {
    assert.ok(js.includes(token), `manager.js 缺少听歌陪伴逻辑 ${token}`);
  }

  const preload = read('manager-preload.cjs');
  assert.ok(preload.includes("invoke('manager:listening-report'"));
  assert.ok(preload.includes("invoke('manager:export-listening-report'"));

  const client = read('client.mjs');
  assert.ok(client.includes("id: 'pet-listening-report'"));
  assert.ok(client.includes("call('pet-command', 'manage-listening')"));

  const manifest = JSON.parse(read('mod.json'));
  assert.equal(manifest.version, '0.9.12');
  assert.ok(manifest.description.includes('听歌陪伴'));
  assert.ok(manifest.description.includes('周报'));
  assert.ok(manifest.description.includes('只保存在本机') || manifest.description.includes('仅保存在本机') || manifest.description.includes('本地'));
  assert.ok(fs.existsSync(path.join(root, 'lib', 'listening-stats.cjs')));
});