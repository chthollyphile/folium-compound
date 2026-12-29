'use strict';

// 0.9.10 P1（音量 / 下一首与队列 / 歌词卡片）+ P2 第三项（频谱样式 / 主题配色）回归测试。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const playbackControls = require('../lib/playback-controls.cjs');
const configLib = require('../lib/config.cjs');

test('频谱样式与主题配色：枚举、归一化、配置默认值与旧配置兼容', () => {
  assert.deepEqual([...playbackControls.SPECTRUMS], ['bars', 'mirror', 'wave']);
  assert.deepEqual([...playbackControls.PALETTES], ['auto', 'amber', 'mint', 'sky', 'rose', 'violet']);
  assert.equal(playbackControls.normalizeSpectrum('mirror'), 'mirror');
  assert.equal(playbackControls.normalizeSpectrum('wave'), 'wave');
  assert.equal(playbackControls.normalizeSpectrum('radial'), 'bars');
  assert.equal(playbackControls.normalizePalette('rose'), 'rose');
  assert.equal(playbackControls.normalizePalette('violet'), 'violet');
  assert.equal(playbackControls.normalizePalette('indigo'), 'auto');

  assert.equal(configLib.DEFAULT_CONFIG.playbackControlsSpectrum, 'bars');
  assert.equal(configLib.DEFAULT_CONFIG.playbackControlsPalette, 'auto');
  const cleaned = configLib.sanitizeConfig({
    playbackControlsSpectrum: 'wave',
    playbackControlsPalette: 'mint',
  });
  assert.equal(cleaned.playbackControlsSpectrum, 'wave');
  assert.equal(cleaned.playbackControlsPalette, 'mint');
  const legacy = configLib.sanitizeConfig({});
  assert.equal(legacy.playbackControlsSpectrum, 'bars', '旧配置缺少频谱字段时回落密排柱');
  assert.equal(legacy.playbackControlsPalette, 'auto', '旧配置缺少配色字段时回落跟随封面与氛围');
  const patch = configLib.sanitizeConfigPatch({
    playbackControlsSpectrum: 'bogus',
    playbackControlsPalette: 'bogus',
    unknownField: true,
  });
  assert.equal(patch.playbackControlsSpectrum, 'bars');
  assert.equal(patch.playbackControlsPalette, 'auto');
  assert.equal('unknownField' in patch, false);
});

test('设置中心：在控制条外观后新增频谱样式与主题配色两项（共 27 项）', () => {
  const html = read('manager.html');
  const appearanceAt = html.indexOf('data-setting="playbackControlsStyle"');
  const spectrumAt = html.indexOf('data-setting="playbackControlsSpectrum"');
  const paletteAt = html.indexOf('data-setting="playbackControlsPalette"');
  assert.ok(appearanceAt > 0 && spectrumAt > appearanceAt, '频谱样式应位于控制条外观之后');
  assert.ok(paletteAt > spectrumAt, '主题配色应位于频谱样式之后');
  const settings = [...html.matchAll(/data-setting="([^"]+)"/g)].map((m) => m[1]).filter((v) => v !== 'playbackControlsSize');
  assert.equal(new Set(settings).size, 27, `设置中心应有 27 个配置字段，实际 ${new Set(settings).size}`);
  for (const value of ['bars', 'mirror', 'wave']) {
    assert.ok(html.includes(`<option value="${value}">`), `频谱样式缺少选项 ${value}`);
  }
  for (const value of ['auto', 'amber', 'mint', 'sky', 'rose', 'violet']) {
    assert.ok(html.includes(`<option value="${value}">`), `主题配色缺少选项 ${value}`);
  }
  const js = read('manager.js');
  assert.ok(js.includes('data-setting'), '设置中心应通过通用 data-setting 机制收集 / 回填新选项');
  const manifest = JSON.parse(read('mod.json'));
  assert.ok(manifest.description.includes('27 项配置'));
  assert.ok(manifest.description.includes('频谱密排柱/镜像/波形'));
  assert.ok(manifest.description.includes('主题配色自动/暖金/薄荷/冰蓝/樱粉/暮紫'));
  assert.ok(manifest.description.length <= 600, '简介不超过 600 字');
});

test('音频驱动频谱三样式：密排柱 / 镜像 / 波形与主题色覆盖', () => {
  const html = read('controls.html');
  assert.ok(html.includes('class="controls-stage"'), '缺少迷你播放器舞台容器');
  assert.ok(html.includes('id="moodChip"'));
  const css = read('controls.css');
  for (const token of [
    "data-spectrum='mirror'",
    "data-spectrum='wave'",
    '--bar-y',
    'transform-origin: center center',
    '--mood-color',
    '--cover-color',
  ]) {
    assert.ok(css.includes(token), `controls.css 缺少光谱 / 主题样式 ${token}`);
  }
  const js = read('controls.js');
  for (const token of [
    'const SPECTRUM_STYLES =',
    'const PALETTES =',
    'amber:',
    'mint:',
    'sky:',
    'rose:',
    'violet:',
    'function applyPaletteStyle',
    'function applySpectrum',
    "spectrum === 'wave'",
    "spectrum === 'mirror'",
    'paintIdleBeatBars',
    'syncBeatBarDensity',
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少频谱 / 主题实现 ${token}`);
  }
});

test('迷你播放器音量控制：静音、滑条、滚轮与 Folia 双向同步', () => {
  const html = read('controls.html');
  assert.ok(html.includes('id="volumeControl"'), '缺少音量控件容器');
  assert.ok(html.includes('id="volumeSlider"'), '缺少音量滑条');
  assert.ok(html.includes('id="volumeBtn"'), '缺少静音按钮');
  assert.ok(html.includes('data-action="mute"'), '静音按钮应复用 control-btn 动作委托');
  assert.ok(html.indexOf('id="volumeControl"') > html.indexOf('class="transport-row"'));

  const css = read('controls.css');
  for (const token of ['.volume-control', '.volume-slider-wrap', '.volume-control:hover .volume-slider-wrap', '.volume-control:focus-within .volume-slider-wrap', ".volume-btn[data-muted='true']"]) {
    assert.ok(css.includes(token), `controls.css 缺少音量样式 ${token}`);
  }

  const js = read('controls.js');
  for (const token of [
    'function updateVolumeUI',
    'function setVolumeFromUser',
    'function commitVolumeFromSlider',
    'function toggleMute',
    'function handleVolumeWheel',
    "sendAction('volume', { value: next })",
    "sendAction('mute', { muted: next })",
    "next > 0.001",
    'const WHEEL_TIP_TEXT =',
    '0.05 * steps',
    "if (action === 'mute')",
    "if (action === 'volume')",
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少音量实现 ${token}`);
  }

  const preload = read('controls-preload.cjs');
  assert.ok(preload.includes('command: (action, payload) =>'), 'controls-preload 应暴露 command 发送命令');
  assert.ok(preload.includes('desktop-controls:command'));

  const main = read('main.cjs');
  for (const token of [
    "'seek', 'like', 'volume', 'mute']",
    "if (act === 'volume')",
    "message.value = Math.min(1, Math.max(0, value));",
    "if (act === 'mute')",
    "api.rpc.handle('playback-volume-sync'",
    "else if (action === 'volume' || action === 'mute')",
    "sendToPlaybackControls('desktop-controls:feedback',",
    '已恢复声音',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少音量接线 ${token}`);
  }
  assert.ok(!main.includes("'volume-persist'"), '音量不得擅自写入模组配置');

  const client = read('client.mjs');
  for (const token of [
    'function readVolumeState',
    'playback.getVolume()',
    'playback.setVolume(value)',
    'playback.setMuted(target)',
    'playback.setMuted(false)',
    "if (act === 'volume')",
    "if (act === 'mute')",
    "folium.events.on('playback.volumeChanged'",
    "call('playback-volume-sync', state)",
  ]) {
    assert.ok(client.includes(token), `client.mjs 缺少音量接线 ${token}`);
  }
});

test('下一首预告与播放队列浮层：读取、点歌、空队列 / FM / 舞台兼容', () => {
  const html = read('controls.html');
  for (const token of ['id="upNextBtn"', 'id="upNextText"', 'data-action="queue"', 'id="queuePanel"', 'id="queueList"', 'id="queueEmpty"', 'id="queueError"', 'data-panel-action="queue-refresh"', 'data-panel-action="queue-close"']) {
    assert.ok(html.includes(token), `controls.html 缺少队列节点 ${token}`);
  }
  assert.ok(html.indexOf('id="upNextBtn"') < html.indexOf('id="shareBtn"'), '下一首预告位于顶部信息区，分享按钮在右侧操作区');

  const css = read('controls.css');
  for (const token of ['.up-next', '.queue-item', '.queue-item.is-current', '.queue-item.is-pending', '.queue-item-badge', '.queue-item-artist']) {
    assert.ok(css.includes(token), `controls.css 缺少队列样式 ${token}`);
  }

  const js = read('controls.js');
  for (const token of [
    'function normalizeQueueFromPayload',
    'function normalizeUpNext',
    'function updateUpNext',
    'function buildQueueItem',
    'function renderQueuePanel',
    'function updateQueuePanel',
    'function syncStagePanelState',
    "const stageKind = q.kind === 'stage';",
    "sendAction('queue-play', { index })",
    "reason: 'escape'",
    "api.onQueuePanel",
    "window.addEventListener('keydown'",
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少队列实现 ${token}`);
  }

  const main = read('main.cjs');
  for (const token of [
    'function normalizeQueueSummary',
    'function normalizeQueueItems',
    'function createQueuePanelState',
    'function openQueuePanel',
    'function closeQueuePanel',
    'function playQueueItemFromPanel',
    'function handleQueueActionResult',
    "kind !== 'stage' && src.next",
    "action === 'list'",
    "action === 'play'",
    'pet-queue',
    'queue-action-result',
    "api.rpc.handle('playback-queue-sync'",
    "api.rpc.handle('queue-action-result'",
    "act === 'queue-refresh'",
    "act === 'queue-close'",
    "act === 'queue-play'",
    '正在播放：',
    '播放队列读取失败，请重试',
    '当前 Folia 版本不支持读取播放队列',
    '切换歌曲超时，请重试',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少队列接线 ${token}`);
  }
  const preload = read('controls-preload.cjs');
  for (const token of ['desktop-controls:queue-panel', 'onQueuePanel']) {
    assert.ok(preload.includes(token), `controls-preload.cjs 缺少队列订阅 ${token}`);
  }

  const client = read('client.mjs');
  for (const token of [
    'function normalizeQueueSong',
    'function readQueueSnapshot',
    'function summarizeQueue',
    'playback.getQueue({ limit',
    'playback.playQueueItem(index)',
    "reason: 'stage'",
    "reason: 'queue-changed'",
    "folium.events.on('playback.queueChanged'",
    "folium.rpc.on('pet-queue'",
    "call('queue-action-result'",
    "kind === 'stage' || raw.kind === 'fm' ? raw.kind : 'queue'",
  ]) {
    assert.ok(client.includes(token), `client.mjs 缺少队列接线 ${token}`);
  }
  const mainSource = read('main.cjs');
  assert.ok(mainSource.includes('播放队列已更新，请重新选择歌曲'), 'main.cjs 缺少队列更新后的友好提示');
});

test('单曲歌词分享卡片：canvas 导出 PNG、主进程校验并保存到图片目录', () => {
  const html = read('controls.html');
  assert.ok(html.includes('id="shareBtn"'), '缺少分享卡片按钮');
  assert.ok(html.includes('data-action="share"'));
  const css = read('controls.css');
  assert.ok(css.includes('.share-btn.is-exporting'), '缺少导出中禁用态样式');
  const js = read('controls.js');
  for (const token of [
    'const CARD_WIDTH = 1080',
    'const CARD_HEIGHT = 1440',
    'function roundedRectPath',
    'function wrapCanvasLines',
    'function truncateCanvasLine',
    'function drawSongCardDataUrl',
    'function exportSongCard',
    'data:image/png;base64,',
    '噜噜陪伴你的第',
    'LISTENING CARD',
    'view.coverAccent && view.coverAccent.hex',
    'api.exportSongCard',
    "if (action === 'share')",
    "api.onExportCardRequest",
    'view.exportingCard',
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少歌词卡片实现 ${token}`);
  }
  const preload = read('controls-preload.cjs');
  for (const token of ['desktop-controls:export-card-request', 'onExportCardRequest', 'desktop-controls:export-song-card', 'exportSongCard']) {
    assert.ok(preload.includes(token), `controls-preload.cjs 缺少歌词卡片接线 ${token}`);
  }
  const main = read('main.cjs');
  for (const token of [
    'const onExportSongCard = async (event, payload) =>',
    "const prefix = 'data:image/png;base64,';",
    'buffer[0] !== 0x89',
    'buffer[1] !== 0x50',
    'LISTENING_EXPORT_MAX_BASE64',
    'dialog.showSaveDialog',
    '桌宠歌词卡片-',
    '保存歌词卡片',
    "ipcMain.handle('desktop-controls:export-song-card'",
    "ipcMain.removeHandler('desktop-controls:export-song-card')",
    "sendToPlaybackControls('desktop-controls:export-card-request'",
    '生成歌词卡片…',
    '播放队列…',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少歌词卡片接线 ${token}`);
  }
  const manifest = JSON.parse(read('mod.json'));
  for (const token of ['歌词分享卡片', '下一首预告', '音量滑条/静音/滚轮调节', '频谱密排柱/镜像/波形', '主题配色']) {
    assert.ok(manifest.description.includes(token), `mod.json 简介缺少 ${token}`);
  }
  // 不新增权限与联网域名
  const permissions = manifest.permissions || [];
  assert.deepEqual([...permissions].sort(), ['filesystem.data', 'playback.control', 'playback.read', 'platform.netease.read', 'platform.netease.write'].sort());
  assert.deepEqual(manifest.experimental || [], ['platform.raw']);
  assert.deepEqual(manifest.embedOrigins || [], []);
});