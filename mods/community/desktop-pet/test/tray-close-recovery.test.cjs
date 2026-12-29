'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const playbackControls = require('../lib/playback-controls.cjs');

test('隐藏桌宠时迷你播放器一起隐藏：常显也不能绕过桌宠可见性 / 锁定 / 全屏', () => {
  const base = { enabled: true, mode: 'always', fullscreen: false, petVisible: true, locked: false };
  assert.equal(playbackControls.isControlsAvailable(base), true);
  assert.equal(playbackControls.isControlsAvailable({ ...base, petVisible: false }), false, '隐藏桌宠后常显播放器也必须隐藏');
  assert.equal(playbackControls.isControlsAvailable({ ...base, locked: true }), false, '桌宠锁定穿透时隐藏播放器');
  assert.equal(playbackControls.isControlsAvailable({ ...base, fullscreen: true }), false, 'Folia 全屏仍自动隐藏');
  assert.equal(playbackControls.isControlsAvailable({ ...base, enabled: false }), false, '总开关关闭时隐藏');

  // auto / hover 与常显保持同一可见性门槛：跟随桌宠可见性与锁定穿透。
  assert.equal(playbackControls.isControlsAvailable({ ...base, mode: 'auto', petVisible: false }), false);
  assert.equal(playbackControls.isControlsAvailable({ ...base, mode: 'auto', locked: true }), false);
  assert.equal(playbackControls.isControlsAvailable({ ...base, mode: 'hover', petVisible: false }), false);
  assert.equal(playbackControls.isControlsAvailable({ ...base, mode: 'auto' }), true);
  assert.equal(playbackControls.isControlsAvailable(), false);
});

test('托盘恢复 / 关闭桌宠：主窗口聚焦排除全部自有窗口并按面积选主窗', () => {
  const main = read('main.cjs');
  const focusStart = main.indexOf('function focusMainWindow()');
  const focusEnd = main.indexOf('// ---------- 拖动', focusStart);
  assert.ok(focusStart > 0 && focusEnd > focusStart, '找不到 focusMainWindow 实现');
  const focusBody = main.slice(focusStart, focusEnd);
  assert.ok(focusBody.includes('!isOwnWindow(item)'), '必须在候选窗口里排除迷你播放器等全部自有窗口');
  assert.ok(!focusBody.includes('item !== bubbleWin && !item.isDestroyed()'), '不能再漏掉 playbackControlsWin');
  assert.ok(focusBody.includes('areaOf(b) - areaOf(a)'), '应优先恢复面积最大的 Folia 主窗口而不是小浮窗');
  assert.ok(focusBody.includes('target.restore()') && focusBody.includes('target.show()') && focusBody.includes('target.focus()'));
});

test('意外关闭桌宠窗口不再持久化隐藏，避免下次启动桌宠与迷你播放器一起消失', () => {
  const main = read('main.cjs');
  assert.ok(!main.includes('config.visible = false'), '主进程不应再把可见性直接写成 false');
  const closeStart = main.indexOf("win.on('close'");
  assert.ok(closeStart > 0, '缺少桌宠窗口 close 处理');
  const closeEnd = main.indexOf("win.on('closed'", closeStart);
  const closeBody = main.slice(closeStart, closeEnd);
  assert.ok(closeBody.includes('event.preventDefault()'));
  assert.ok(closeBody.includes('unexpected pet window close ignored'));
  assert.ok(!closeBody.includes('hidePlaybackControls'), '意外关闭不应隐藏常显迷你播放器');
  assert.ok(!closeBody.includes('persistConfig'), '意外关闭不应把隐藏写入配置');
});

test('主进程接入：Folia 显示 / 从最小化恢复时重新同步迷你播放器，并记录可见性日志', () => {
  const main = read('main.cjs');
  for (const token of [
    'isControlsAvailable({',
    "target.on('show', onShow)",
    "target.on('restore', onRestore)",
    'folia window ${state} petVisible=',
    'syncPlaybackControls({ force: true });',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少托盘恢复 / 常显接线：${token}`);
  }
  const patchStart = main.indexOf('if (config.visible !== previous.visible)');
  const patchEnd = main.indexOf('if (config.size !== previous.size)', patchStart);
  const patchBody = main.slice(patchStart, patchEnd);
  assert.ok(patchBody.includes('hidePlaybackControls({ immediate: true })'), '隐藏桌宠时应立即隐藏迷你播放器');
  assert.ok(!patchBody.includes('isAlwaysVisibleMode(config.playbackControlsMode)'), '不能因常显模式跳过隐藏迷你播放器');
});