'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const layoutLib = require('../lib/playback-controls.cjs');

function overlapArea(a, b) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

test('改变桌宠尺寸后歌词与迷你播放器都会立即重排并保持置顶', () => {
  const main = read('main.cjs');
  assert.match(main, /win\.on\('resize',\s*\(\)\s*=>\s*\{[\s\S]*?scheduleBubbleOverlayUpdate\(\)[\s\S]*?schedulePlaybackControlsUpdate\(\)/);
  const patchBlock = main.slice(main.indexOf('function applyPatch'), main.indexOf('function setVisible'));
  assert.match(
    patchBlock,
    /if \(config\.size !== previous\.size\) \{[\s\S]*?updateBubbleOverlay\(true\);[\s\S]*?updatePlaybackControlsLayout\(true\);/,
    '尺寸变更后必须同步刷新歌词与迷你播放器布局',
  );
  const overlayBlock = main.slice(main.indexOf('function updateBubbleOverlay'), main.indexOf('function scheduleBubbleOverlayUpdate'));
  assert.ok(overlayBlock.includes('bubbleWin.moveTop()'), '歌词窗移动或改尺寸后应重新抬到顶层');
  const controlsBlock = main.slice(main.indexOf('function updatePlaybackControlsLayout'), main.indexOf('function schedulePlaybackControlsUpdate'));
  assert.ok(controlsBlock.includes('bubbleWin.moveTop()'), '迷你播放器重排后应把歌词窗抬回最上层');
});

test('退出休息态时先清理休息气泡，再恢复当前歌词，避免尺寸变化把歌词清空', () => {
  const pet = read('pet.js');
  const renderBlock = pet.slice(pet.indexOf('function render(payload)'), pet.indexOf('// ---------- 点击开心'));
  const exitIndex = renderBlock.indexOf('if (wasResting && !state.resting)');
  const updateIndex = renderBlock.indexOf('updateBubble(payload);');
  const enterIndex = renderBlock.indexOf('if (state.resting && !wasResting)');
  assert.ok(exitIndex >= 0 && updateIndex >= 0 && enterIndex >= 0, '桌宠渲染函数应包含休息态切换与歌词更新');
  assert.ok(exitIndex < updateIndex, '退出休息态必须先清掉休息提示');
  assert.ok(updateIndex < enterIndex, '恢复歌词后再处理进入休息态');
  assert.ok(renderBlock.includes('hideBubble();'), '退出休息态需要清理旧气泡');

  const restEndBlock = pet.slice(pet.indexOf('api.onRestEnd'), pet.indexOf('if (api && typeof api.getState'));
  assert.ok(restEndBlock.includes('clearTimeout(state.bubbleTimer)'), 'rest-end 事件应清理休息提示计时器');
  assert.ok(restEndBlock.includes('hideBubble();'), 'rest-end 事件应立即清理休息气泡');
  assert.ok(restEndBlock.includes('updateBubble(state.payload)'), 'rest-end 事件应按当前播放快照立即恢复歌词');
});

test('迷你播放器三个避让位置都放不下时，选择与歌词重叠面积最小的位置', () => {
  const area = { x: 0, y: 0, width: 500, height: 180 };
  const pet = { x: 100, y: 80, width: 100, height: 100 };
  const bubble = { x: 220, y: 110, width: 180, height: 50 };
  const original = { x: 100, y: 86, width: 380, height: 90 };
  const placed = layoutLib.positionPlaybackControls({
    petBounds: pet,
    area,
    bubbleBounds: bubble,
    preference: 'bottom',
  });
  assert.ok(
    overlapArea(placed, bubble) < overlapArea(original, bubble),
    '应优先选择重叠更小的候选，而不是保留原位',
  );
  assert.ok(placed.x >= area.x + layoutLib.EDGE_PAD);
  assert.ok(placed.x + placed.width <= area.x + area.width - layoutLib.EDGE_PAD);
  assert.ok(placed.y >= area.y + layoutLib.EDGE_PAD);
  assert.ok(placed.y + placed.height <= area.y + area.height - layoutLib.EDGE_PAD);
});