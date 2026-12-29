'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  GROWTH_FILE,
  GROWTH_VERSION,
  dateKey,
  defaultGrowth,
  sanitizeGrowth,
  touchDay,
  companionSummary,
  loadGrowth,
} = require('../lib/growth.cjs');

function localTime(year, month, day, hour = 10) {
  return new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
}

const DAY1 = localTime(2026, 12, 24);
const DAY2 = localTime(2026, 12, 25);
const DAY3 = localTime(2026, 12, 26);

test('dateKey 与默认陪伴档案', () => {
  assert.equal(dateKey(DAY1), '2026-12-24');
  const growth = defaultGrowth(DAY1);
  assert.deepEqual(growth, {
    version: GROWTH_VERSION,
    lastSeenDate: '2026-12-24',
    companionDays: 1,
  });
  assert.equal(GROWTH_VERSION, 2);
  assert.equal('exp' in growth, false);
  assert.equal('interactions' in growth, false);
  assert.equal('createdAt' in growth, false);
  assert.deepEqual(companionSummary(growth, DAY1), {
    companionDays: 1,
    label: '陪伴第 1 天',
  });
});

test('sanitizeGrowth 丢弃旧等级 / 经验 / 点击字段并保留合法陪伴天数', () => {
  const legacy = {
    version: 1,
    createdAt: DAY1,
    lastSeenDate: '2026-12-24',
    companionDays: 7,
    exp: 420,
    level: 5,
    interactions: { clicks: 210, water: 3, sedentary: 1 },
  };
  const cleaned = sanitizeGrowth(legacy, DAY2);
  assert.deepEqual(cleaned, {
    version: 2,
    lastSeenDate: '2026-12-24',
    companionDays: 7,
  });
  assert.equal('exp' in cleaned, false);
  assert.equal('interactions' in cleaned, false);

  assert.deepEqual(sanitizeGrowth(null, DAY2), defaultGrowth(DAY2));
  assert.deepEqual(sanitizeGrowth({ companionDays: -3, lastSeenDate: 'bad' }, DAY2), {
    version: 2,
    lastSeenDate: '2026-12-25',
    companionDays: 1,
  });
  assert.equal(sanitizeGrowth({ companionDays: '4.9' }, DAY2).companionDays, 4);
});

test('同一自然日只累计一次，跨天（含跨多天）只加一天', () => {
  const day1 = defaultGrowth(DAY1);
  assert.equal(touchDay(day1, localTime(2026, 12, 24, 23)), day1, '同一天应返回原对象，避免主进程重复落盘');

  const day2 = touchDay(day1, localTime(2026, 12, 25, 0));
  assert.deepEqual(day2, {
    version: 2,
    lastSeenDate: '2026-12-25',
    companionDays: 2,
  });
  assert.equal(touchDay(day2, localTime(2026, 12, 25, 22)), day2);

  const day3 = touchDay(day2, DAY3);
  assert.equal(day3.companionDays, 3);
  assert.equal(day3.lastSeenDate, '2026-12-26');
  assert.equal(day3.exp, undefined);

  const afterGap = touchDay(day3, localTime(2026, 12, 30, 9));
  assert.equal(afterGap.companionDays, 4);
  assert.equal(afterGap.lastSeenDate, '2026-12-30');
});

test('companionSummary 输出陪伴天数与文案', () => {
  const summary = companionSummary({ companionDays: 12, exp: 99, interactions: { clicks: 30 } }, DAY2);
  assert.deepEqual(summary, { companionDays: 12, label: '陪伴第 12 天' });
  assert.deepEqual(Object.keys(summary).sort(), ['companionDays', 'label']);
});

test('陪伴档案可原子保存并读回，旧 v1 存档自动迁移且不残留旧字段', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-growth-'));
  try {
    assert.equal(fs.existsSync(path.join(dir, GROWTH_FILE)), false);
    const initial = loadGrowth(dir, DAY1);
    assert.deepEqual(initial, defaultGrowth(DAY1));

    // 模拟旧版 growth.json：含经验、等级、点击次数与提醒计数。
    fs.writeFileSync(
      path.join(dir, GROWTH_FILE),
      JSON.stringify({
        version: 1,
        createdAt: DAY1,
        lastSeenDate: '2026-12-23',
        companionDays: 6,
        exp: 240,
        interactions: { clicks: 120, water: 4, sedentary: 2 },
      }),
      'utf8',
    );
    const legacy = loadGrowth(dir, DAY2);
    assert.deepEqual(legacy, {
      version: 2,
      lastSeenDate: '2026-12-23',
      companionDays: 6,
    });

    const next = touchDay(legacy, DAY2);
    assert.equal(next.companionDays, 7);
    const saved = require('../lib/growth.cjs').saveGrowth(dir, next, DAY2);
    assert.deepEqual(saved, next);
    assert.equal(fs.existsSync(path.join(dir, `${GROWTH_FILE}.tmp`)), false);

    const raw = JSON.parse(fs.readFileSync(path.join(dir, GROWTH_FILE), 'utf8'));
    assert.deepEqual(raw, {
      version: 2,
      lastSeenDate: '2026-12-25',
      companionDays: 7,
    });
    assert.equal('exp' in raw, false);
    assert.equal('interactions' in raw, false);
    assert.equal('createdAt' in raw, false);

    const reloaded = loadGrowth(dir, DAY2);
    assert.deepEqual(reloaded, next);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('损坏的陪伴档案会备份为 .bad 并回退默认值', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-growth-bad-'));
  try {
    const file = path.join(dir, GROWTH_FILE);
    fs.writeFileSync(file, '{broken json', 'utf8');
    const loaded = loadGrowth(dir, DAY2);
    assert.deepEqual(loaded, defaultGrowth(DAY2));
    assert.equal(fs.existsSync(`${file}.bad`), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('模块不再导出等级 / 经验 / 点击成长接口', () => {
  const growthLib = require('../lib/growth.cjs');
  for (const removed of ['LEVEL_STEP', 'CLICK_EXP', 'levelInfo', 'recordEvent', 'growthSummary']) {
    assert.equal(removed in growthLib, false, `growth.cjs 不应再导出 ${removed}`);
  }
  for (const kept of ['loadGrowth', 'saveGrowth', 'touchDay', 'companionSummary', 'defaultGrowth', 'sanitizeGrowth', 'dateKey']) {
    assert.equal(typeof growthLib[kept], 'function', `growth.cjs 缺少 ${kept}`);
  }
});