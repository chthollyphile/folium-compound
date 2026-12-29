'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  CONFIG_VERSION,
  SIZE_MIN,
  SIZE_MAX,
  SIZE_DEFAULT,
  BEAT_INTENSITY_MIN,
  BEAT_INTENSITY_MAX,
  BEAT_INTENSITY_DEFAULT,
  LYRIC_FONT_SIZE_MIN,
  LYRIC_FONT_SIZE_MAX,
  LYRIC_FONT_SIZE_DEFAULT,
  DEFAULT_CONFIG,
  clampSize,
  clampSetting,
  sanitizeConfig,
  sanitizeConfigPatch,
  loadConfig,
  saveConfig,
} = require('../lib/config.cjs');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-test-'));
}

test('默认配置符合 M1 约定（140px）', () => {
  const config = sanitizeConfig(undefined);
  assert.equal(config.version, CONFIG_VERSION);
  assert.equal(config.version, 2);
  assert.equal(config.visible, true);
  assert.equal(config.locked, false);
  assert.equal(config.alwaysOnTop, true);
  assert.equal(config.size, SIZE_DEFAULT);
  assert.equal(config.size, 140);
  assert.equal(config.skin, 'lulu');
  assert.equal(config.position, null);
  assert.equal(config.lyricBubble, true);
  assert.equal(config.lyricFontSize, LYRIC_FONT_SIZE_DEFAULT);
  assert.equal(config.lyricFontSize, 14);
  assert.equal(config.lyricDisplay, 'transparent');
  assert.equal(config.lyricColor, '#ffffff');
  assert.equal('lulu3d' in config, false);
  assert.equal('xiaohe3d' in config, false);
  assert.equal(config.autonomousBehavior, true);
  assert.equal(config.autonomousBubble, true);
  assert.equal(config.desktopRoam, true);
  assert.equal('waterReminder' in config, false);
  assert.equal('waterIntervalMin' in config, false);
  assert.equal('sedentaryReminder' in config, false);
  assert.equal('sedentaryIntervalMin' in config, false);
  assert.equal('pomodoroFocusMin' in config, false);
  assert.equal('pomodoroBreakMin' in config, false);
  assert.equal(config.beatReactive, true);
  assert.equal(config.beatIntensity, 60);
  assert.deepEqual(config, { ...DEFAULT_CONFIG });
});

test('歌词字号默认 14 像素，可调大调小并限制在 8～24 像素', () => {
  assert.equal(LYRIC_FONT_SIZE_MIN, 8);
  assert.equal(LYRIC_FONT_SIZE_MAX, 24);
  assert.equal(LYRIC_FONT_SIZE_DEFAULT, 14);
  const legacy = sanitizeConfig({ version: 2, lyricBubble: true });
  assert.equal(legacy.lyricFontSize, 14);
  assert.equal(sanitizeConfig({ lyricFontSize: 20 }).lyricFontSize, 20);
  assert.equal(sanitizeConfig({ lyricFontSize: 1 }).lyricFontSize, 8);
  assert.equal(sanitizeConfig({ lyricFontSize: 999 }).lyricFontSize, 24);
  assert.equal(sanitizeConfig({ lyricFontSize: 15.6 }).lyricFontSize, 16);
  assert.equal(sanitizeConfig({ lyricFontSize: 'abc' }).lyricFontSize, 14);

  const dir = tempDir();
  try {
    const saved = saveConfig(dir, { size: 180, lyricFontSize: 18 });
    assert.equal(saved.lyricFontSize, 18);
    const loaded = loadConfig(dir);
    assert.equal(loaded.lyricFontSize, 18);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('歌词样式与颜色支持透明 / 气泡切换和自定义十六进制颜色', () => {
  assert.equal(sanitizeConfig({ lyricDisplay: 'bubble' }).lyricDisplay, 'bubble');
  assert.equal(sanitizeConfig({ lyricDisplay: 'unknown' }).lyricDisplay, 'transparent');
  assert.equal(sanitizeConfig({ lyricColor: '#ABC' }).lyricColor, '#aabbcc');
  assert.equal(sanitizeConfig({ lyricColor: 'FDE68A' }).lyricColor, '#fde68a');
  assert.equal(sanitizeConfig({ lyricColor: '#123456' }).lyricColor, '#123456');
  assert.equal(sanitizeConfig({ lyricColor: 'red' }).lyricColor, '#ffffff');
  assert.equal(sanitizeConfig({ lyricColor: 'url(x)' }).lyricColor, '#ffffff');
  assert.equal(sanitizeConfig({ lyricColor: '' }).lyricColor, '#ffffff');

  const dir = tempDir();
  try {
    const saved = saveConfig(dir, { lyricDisplay: 'bubble', lyricColor: '#FFD0E0' });
    assert.equal(saved.lyricDisplay, 'bubble');
    assert.equal(saved.lyricColor, '#ffd0e0');
    const loaded = loadConfig(dir);
    assert.equal(loaded.lyricDisplay, 'bubble');
    assert.equal(loaded.lyricColor, '#ffd0e0');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('M6 旧配置缺少自主行为 / 偶尔冒泡 / 桌面散步时默认开启，显式关闭时保留并可保存读回', () => {
  const migrated = sanitizeConfig({ version: 2, skin: 'lulu', lulu3d: true });
  assert.equal(migrated.autonomousBehavior, true);
  assert.equal(migrated.autonomousBubble, true);
  assert.equal(migrated.desktopRoam, true);

  const custom = sanitizeConfig({ version: 2, autonomousBehavior: false, autonomousBubble: 0, desktopRoam: false });
  assert.equal(custom.autonomousBehavior, false);
  assert.equal(custom.autonomousBubble, false);
  assert.equal(custom.desktopRoam, false);

  const dir = tempDir();
  const saved = saveConfig(dir, { ...custom, skin: 'lulu' });
  assert.equal(saved.autonomousBehavior, false);
  assert.equal(saved.autonomousBubble, false);
  assert.equal(saved.desktopRoam, false);
  const loaded = loadConfig(dir);
  assert.equal(loaded.autonomousBehavior, false);
  assert.equal(loaded.autonomousBubble, false);
  assert.equal(loaded.desktopRoam, false);
  assert.equal(loaded.version, 2);
});

test('v0.9.5 起旧配置中的喝水 / 久坐提醒字段自动丢弃，旧番茄钟字段同样丢弃', () => {
  const migrated = sanitizeConfig({ version: 2, skin: 'lulu' });
  assert.equal('waterReminder' in migrated, false);
  assert.equal('waterIntervalMin' in migrated, false);
  assert.equal('sedentaryReminder' in migrated, false);
  assert.equal('sedentaryIntervalMin' in migrated, false);
  assert.equal('pomodoroFocusMin' in migrated, false);
  assert.equal('pomodoroBreakMin' in migrated, false);

  const legacy = sanitizeConfig({
    version: 2,
    skin: 'lulu',
    lulu3d: false,
    waterReminder: false,
    waterIntervalMin: 30,
    sedentaryReminder: 0,
    sedentaryIntervalMin: 90,
  });
  assert.equal(legacy.skin, 'lulu');
  assert.equal('lulu3d' in legacy, false);
  assert.equal('waterReminder' in legacy, false);
  assert.equal('waterIntervalMin' in legacy, false);
  assert.equal('sedentaryReminder' in legacy, false);
  assert.equal('sedentaryIntervalMin' in legacy, false);

  const dir = tempDir();
  try {
    fs.writeFileSync(
      path.join(dir, 'config.json'),
      JSON.stringify({ version: 2, skin: 'lulu', waterReminder: false, waterIntervalMin: 30, sedentaryReminder: true }),
      'utf8',
    );
    const loaded = loadConfig(dir);
    assert.equal(loaded.skin, 'lulu');
    assert.equal('waterReminder' in loaded, false);
    assert.equal('waterIntervalMin' in loaded, false);
    assert.equal('sedentaryReminder' in loaded, false);
    const saved = saveConfig(dir, loaded);
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    assert.equal('waterReminder' in raw, false);
    assert.equal('sedentaryReminder' in raw, false);
    assert.equal('waterReminder' in saved, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('clampSetting 会把数值限制在范围内并四舍五入', () => {
  assert.equal(clampSetting(1, 15, 180, 45), 15);
  assert.equal(clampSetting(999, 15, 180, 45), 180);
  assert.equal(clampSetting('abc', 15, 180, 45), 45);
  assert.equal(clampSetting(29.6, 15, 180, 45), 30);
});

test('M4 节拍律动旧配置自动补默认值，强度限制在 20~100 并可保存读回', () => {
  const migrated = sanitizeConfig({ version: 2, skin: 'lulu' });
  assert.equal(migrated.beatReactive, true);
  assert.equal(migrated.beatIntensity, 60);
  assert.equal(sanitizeConfig({ beatReactive: 0 }).beatReactive, false);
  assert.equal(sanitizeConfig({ beatReactive: false }).beatReactive, false);

  assert.equal(BEAT_INTENSITY_MIN, 20);
  assert.equal(BEAT_INTENSITY_MAX, 100);
  assert.equal(BEAT_INTENSITY_DEFAULT, 60);
  assert.equal(sanitizeConfig({ beatIntensity: 1 }).beatIntensity, 20);
  assert.equal(sanitizeConfig({ beatIntensity: 999 }).beatIntensity, 100);
  assert.equal(sanitizeConfig({ beatIntensity: 72.6 }).beatIntensity, 73);
  assert.equal(sanitizeConfig({ beatIntensity: 'abc' }).beatIntensity, 60);

  const dir = tempDir();
  try {
    const saved = saveConfig(dir, { beatReactive: false, beatIntensity: 85 });
    assert.equal(saved.beatReactive, false);
    assert.equal(saved.beatIntensity, 85);
    const loaded = loadConfig(dir);
    assert.equal(loaded.beatReactive, false);
    assert.equal(loaded.beatIntensity, 85);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('旧配置的 lulu3d / xiaohe3d 开关自动丢弃，skin=xiaohe 自动迁移为 lulu 并可保存读回', () => {
  const migrated = sanitizeConfig({ version: 2, skin: 'xiaohe', lulu3d: false, xiaohe3d: false });
  assert.equal(migrated.skin, 'lulu');
  assert.equal('lulu3d' in migrated, false);
  assert.equal('xiaohe3d' in migrated, false);
  assert.equal(migrated.version, 2);
  assert.equal('lulu3d' in sanitizeConfig({ lulu3d: 0 }), false);
  assert.equal('xiaohe3d' in sanitizeConfig({ xiaohe3d: 0 }), false);

  const dir = tempDir();
  try {
    fs.writeFileSync(
      path.join(dir, 'config.json'),
      JSON.stringify({ version: 2, skin: 'xiaohe', xiaohe3d: false, lulu3d: false }),
      'utf8',
    );
    const loaded = loadConfig(dir);
    assert.equal(loaded.skin, 'lulu');
    assert.equal('xiaohe3d' in loaded, false);
    assert.equal('lulu3d' in loaded, false);
    const saved = saveConfig(dir, loaded);
    assert.equal(saved.skin, 'lulu');
    assert.equal('xiaohe3d' in saved, false);
    assert.equal('lulu3d' in saved, false);
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    assert.equal('xiaohe3d' in raw, false);
    assert.equal('lulu3d' in raw, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('尺寸被限制在 100~360 像素', () => {
  assert.equal(SIZE_MIN, 100);
  assert.equal(SIZE_MAX, 360);
  assert.equal(clampSize(50), 100);
  assert.equal(clampSize(999), 360);
  assert.equal(clampSize('260'), 260);
  assert.equal(clampSize(221.4), 221);
  assert.equal(clampSize('abc'), 140);
});

test('M0 旧默认配置自动迁移为 140px 并重新居中定位', () => {
  const migrated = sanitizeConfig({
    version: 1,
    visible: true,
    locked: false,
    alwaysOnTop: true,
    size: 220,
    skin: 'lulu',
    position: { x: 1292, y: 620 },
    lyricBubble: true,
  });
  assert.equal(migrated.version, 2);
  assert.equal(migrated.size, 140);
  assert.equal(migrated.position, null);
  assert.equal(migrated.skin, 'lulu');
});

test('M0 自定义尺寸与位置保持原样', () => {
  const kept = sanitizeConfig({
    version: 1,
    size: 260,
    position: { x: 40.4, y: 88.6 },
    skin: 'lulu',
  });
  assert.equal(kept.version, 2);
  assert.equal(kept.size, 260);
  assert.deepEqual(kept.position, { x: 40, y: 89 });
  assert.equal(kept.skin, 'lulu');
});

test('非法值会被安全归一化', () => {
  const config = sanitizeConfig({
    visible: 0,
    locked: 'yes',
    alwaysOnTop: false,
    skin: 'unknown',
    size: 10000,
    position: { x: '12.6', y: -3.2 },
    lyricBubble: false,
  });
  assert.equal(config.version, 2);
  assert.equal(config.visible, false);
  assert.equal(config.locked, false);
  assert.equal(config.alwaysOnTop, false);
  assert.equal(config.skin, 'lulu');
  assert.equal(config.size, 360);
  assert.deepEqual(config.position, { x: 13, y: -3 });
  assert.equal(config.lyricBubble, false);
});

test('配置可以保存并读回（含歌词气泡开关）', () => {
  const dir = tempDir();
  try {
    const saved = saveConfig(dir, {
      visible: false,
      locked: true,
      skin: 'lulu',
      size: 200,
      position: { x: 100, y: 200 },
      lyricBubble: false,
    });
    assert.equal(saved.skin, 'lulu');
    assert.equal(saved.lyricBubble, false);
    const loaded = loadConfig(dir);
    assert.equal(loaded.version, 2);
    assert.equal(loaded.visible, false);
    assert.equal(loaded.locked, true);
    assert.equal(loaded.skin, 'lulu');
    assert.equal(loaded.size, 200);
    assert.deepEqual(loaded.position, { x: 100, y: 200 });
    assert.equal(loaded.lyricBubble, false);
    assert.equal(fs.existsSync(path.join(dir, 'config.json')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v0.9.5 保存配置时不再写入提醒字段', () => {
  const dir = tempDir();
  try {
    const saved = saveConfig(dir, {
      visible: true,
      waterReminder: false,
      waterIntervalMin: 30,
      sedentaryReminder: true,
      sedentaryIntervalMin: 80,
    });
    assert.equal('waterReminder' in saved, false);
    assert.equal('waterIntervalMin' in saved, false);
    assert.equal('sedentaryReminder' in saved, false);
    assert.equal('sedentaryIntervalMin' in saved, false);
    assert.equal('pomodoroFocusMin' in saved, false);
    assert.equal('pomodoroBreakMin' in saved, false);
    const loaded = loadConfig(dir);
    assert.equal('waterReminder' in loaded, false);
    assert.equal('waterIntervalMin' in loaded, false);
    assert.equal('sedentaryReminder' in loaded, false);
    assert.equal('sedentaryIntervalMin' in loaded, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('配置损坏时回退默认值并保留 .bad 备份', () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'config.json'), '{bad json', 'utf8');
    const loaded = loadConfig(dir);
    assert.deepEqual(loaded, { ...DEFAULT_CONFIG });
    assert.equal(fs.existsSync(path.join(dir, 'config.json.bad')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('自定义形象 ID 仅在调用方声明有效时保留，否则回退到内置噜噜', () => {
  const customId = 'custom-abc12345';
  const raw = { skin: customId, size: 180, lyricBubble: false };
  assert.equal(sanitizeConfig(raw).skin, 'lulu');
  const accepted = sanitizeConfig(raw, ['lulu', customId]);
  assert.equal(accepted.skin, customId);
  assert.equal(accepted.size, 180);
  assert.equal(accepted.lyricBubble, false);

  const dir = tempDir();
  try {
    const saved = saveConfig(dir, { ...raw, skin: customId }, ['lulu', customId]);
    assert.equal(saved.skin, customId);
    assert.equal(loadConfig(dir, ['lulu', customId]).skin, customId);
    // 自定义形象被删除后，下次读取自动回到默认皮肤，不会卡在失效 ID 上
    assert.equal(loadConfig(dir).skin, 'lulu');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('设置补丁只放行可编辑字段并复用配置归一化规则', () => {
  const patch = sanitizeConfigPatch({
    visible: false,
    locked: 'yes',
    size: 999,
    lyricDisplay: 'bubble',
    lyricColor: '#ABC',
    luluOutfit: 'sunny',
    playbackControlsStyle: 'transparent',
    version: 99,
    position: { x: 1, y: 2 },
    playbackControlsSize: { width: 500, height: 180 },
    unknownField: 'x',
  });
  assert.deepEqual(patch, {
    visible: false,
    size: 360,
    lyricDisplay: 'bubble',
    lyricColor: '#aabbcc',
    luluOutfit: 'sunny',
    playbackControlsStyle: 'transparent',
  });
  assert.equal('version' in patch, false);
  assert.equal('position' in patch, false);
  assert.equal('playbackControlsSize' in patch, false);
  assert.equal('unknownField' in patch, false);
  assert.equal(sanitizeConfigPatch({ skin: 'not-a-skin' }).skin, undefined);
  assert.equal(sanitizeConfigPatch({ skin: 'lulu' }).skin, 'lulu');
  assert.equal(sanitizeConfigPatch({ skin: 'custom-abc12345' }).skin, undefined);
  assert.equal(sanitizeConfigPatch({ skin: 'custom-abc12345' }, ['lulu', 'custom-abc12345']).skin, 'custom-abc12345');
  assert.deepEqual(sanitizeConfigPatch(null), {});
});