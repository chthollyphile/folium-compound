'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const playbackControls = require('../lib/playback-controls.cjs');

test('常显开关：开 = always，关 = auto（不残留 hover / 非法值）', () => {
  assert.equal(playbackControls.modeForAlwaysVisible(true), 'always');
  assert.equal(playbackControls.modeForAlwaysVisible(false), 'auto');
  assert.equal(playbackControls.modeForAlwaysVisible(undefined), 'auto');
  assert.equal(playbackControls.modeForAlwaysVisible('true'), 'auto');

  assert.equal(playbackControls.isAlwaysVisibleMode('always'), true);
  assert.equal(playbackControls.isAlwaysVisibleMode('auto'), false);
  assert.equal(playbackControls.isAlwaysVisibleMode('hover'), false);
  assert.equal(playbackControls.isAlwaysVisibleMode('bogus'), false);
});

test('迷你播放器爱心旁新增常显图钉开关，并保持红心 / 歌单按钮顺序', () => {
  const html = read('controls.html');
  assert.ok(html.includes('id="alwaysVisibleBtn"'), 'controls.html 缺少常显按钮');
  assert.ok(html.includes('data-action="always-visible"'), 'controls.html 缺少 always-visible 动作');
  assert.ok(html.includes('class="icon-btn always-visible-btn"'), '常显按钮应沿用图标按钮样式');
  assert.ok(html.includes('aria-pressed="false"'), '常显按钮应声明二态 aria-pressed');
  assert.ok(html.includes('常显'), '常显按钮应提供可理解的名称 / 提示');

  const likeAt = html.indexOf('data-action="like"');
  const alwaysAt = html.indexOf('data-action="always-visible"');
  const playlistAt = html.indexOf('data-action="playlist"');
  assert.ok(likeAt >= 0 && alwaysAt > likeAt && playlistAt > alwaysAt, '常显按钮应紧挨爱心，位于红心与歌单之间');
});

test('常显开关接线：状态同步、点击发送 enabled、主进程写回 playbackControlsMode', () => {
  const js = read('controls.js');
  for (const token of [
    'alwaysVisibleBtn',
    'alwaysVisible: false',
    'updateAlwaysVisibleButton',
    'view.alwaysVisible = p.alwaysVisible === true',
    "classList.toggle('is-active', active)",
    "setAttribute('aria-pressed', active ? 'true' : 'false')",
    "if (action === 'always-visible')",
    "sendAction('always-visible', { enabled: next })",
    'alwaysVisible: view.alwaysVisible',
    'alwaysVisiblePressed: alwaysVisibleBtn',
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少常显接线 ${token}`);
  }

  const css = read('controls.css');
  assert.ok(css.includes('.always-visible-btn.is-active'), 'controls.css 缺少常显按下态');
  assert.ok(css.includes('.always-visible-btn.is-active svg'), 'controls.css 缺少常显图钉填充态');
  assert.ok(css.includes('rgba(253, 230, 138'), '常显态应沿用现有金色强调色');

  const main = read('main.cjs');
  for (const token of [
    'alwaysVisible: playbackControlsLib.isAlwaysVisibleMode(config.playbackControlsMode)',
    'alwaysVisible: payload.alwaysVisible',
    "act === 'always-visible'",
    'playbackControlsLib.modeForAlwaysVisible(payload.enabled === true)',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少常显接线 ${token}`);
  }
});