'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const pc = require('../lib/playback-controls.cjs');
const configLib = require('../lib/config.cjs');

const AREA = { x: 0, y: 0, width: 1920, height: 1040 };

test('迷你播放器尺寸边界：默认 360×90，可拉到 320×90–720×260', () => {
  assert.equal(pc.WIDTH, 360);
  assert.equal(pc.HEIGHT, 90);
  assert.equal(pc.MIN_WIDTH, 320);
  assert.equal(pc.MIN_HEIGHT, 90);
  assert.equal(pc.MAX_WIDTH, 720);
  assert.equal(pc.MAX_HEIGHT, 260);
  for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    assert.equal(pc.normalizeResizeEdge(edge), edge);
  }
  assert.equal(pc.normalizeResizeEdge('ne'), 'ne');
  assert.equal(pc.normalizeResizeEdge('NE'), 'ne');
  assert.equal(pc.normalizeResizeEdge('bad'), '');
  assert.equal(pc.normalizeCustomSize(null), null);
  assert.equal(pc.normalizeCustomSize({ width: 'x', height: 100 }), null);
  assert.deepEqual(pc.normalizeCustomSize({ width: 100, height: 10 }), { width: 320, height: 90 });
  assert.deepEqual(pc.normalizeCustomSize({ width: 9999, height: 9999 }), { width: 720, height: 260 });
  assert.deepEqual(pc.normalizeCustomSize({ width: 500.4, height: 180.6 }), { width: 500, height: 181 });
  // 工作区较小时不能超过屏幕可用范围
  assert.deepEqual(pc.normalizeCustomSize({ width: 720, height: 260 }, { width: 500, height: 300 }), {
    width: 492,
    height: 260,
  });
});

test('拖边 / 拖角缩放：固定对侧边，夹取最小最大尺寸与屏幕工作区', () => {
  const start = { x: 400, y: 400, width: 360, height: 90 };

  const east = pc.resizePlaybackBounds(start, 'e', 140, 0, AREA);
  assert.deepEqual(east, { x: 400, y: 400, width: 500, height: 90 }, '拉右边左边固定');
  const west = pc.resizePlaybackBounds(start, 'w', -140, 0, AREA);
  assert.deepEqual(west, { x: 260, y: 400, width: 500, height: 90 }, '拉左边右边固定');
  const south = pc.resizePlaybackBounds(start, 's', 0, 120, AREA);
  assert.deepEqual(south, { x: 400, y: 400, width: 360, height: 210 }, '拉下边上边固定');
  const north = pc.resizePlaybackBounds(start, 'n', 0, -120, AREA);
  assert.deepEqual(north, { x: 400, y: 280, width: 360, height: 210 }, '拉上边下边固定');
  const southeast = pc.resizePlaybackBounds(start, 'se', 2000, 2000, AREA);
  assert.deepEqual(southeast, { x: 400, y: 400, width: 720, height: 260 }, '右下角受最大尺寸限制，左上角固定');
  const northwest = pc.resizePlaybackBounds(start, 'nw', 2000, 2000, AREA);
  assert.deepEqual(northwest, { x: 440, y: 400, width: 320, height: 90 }, '左上角拉到最小，右下角固定');
  const tooSmall = pc.resizePlaybackBounds(start, 'se', -500, -500, AREA);
  assert.deepEqual(tooSmall, { x: 400, y: 400, width: 320, height: 90 }, '不能小于最小尺寸');
  const edgeBlocked = pc.resizePlaybackBounds({ x: 1500, y: 940, width: 360, height: 90 }, 'se', 1000, 1000, AREA);
  assert.deepEqual(edgeBlocked, { x: 1500, y: 940, width: 416, height: 96 }, '受工作区右 / 下边界限制，不能拖出屏幕');
  assert.deepEqual(pc.resizePlaybackBounds(start, 'bad', 50, 50, AREA), pc.resizePlaybackBounds(start, 'se', 50, 50, AREA));
});

test('节拍带随高度变长，细柱数量随宽度保持密排', () => {
  assert.equal(pc.beatBandHeightForWindowHeight(90), 5);
  assert.equal(pc.beatBandHeightForWindowHeight(100), 12);
  assert.equal(pc.beatBandHeightForWindowHeight(180), 92);
  assert.equal(pc.beatBandHeightForWindowHeight(260), 172);
  assert.equal(pc.beatBandHeightForWindowHeight(999), 172);
  assert.equal(pc.beatBandHeightForWindowHeight(10), 5);

  assert.equal(pc.beatBarCountForWidth(322), 96, '默认 360 宽窗口底部频带 322px，应保持 96 根');
  assert.equal(pc.beatBarCountForWidth(282), 84, '最窄 320 窗口仍保持密排');
  assert.equal(pc.beatBarCountForWidth(682), 192, '最宽 720 窗口最多约 192 根');
  assert.equal(pc.beatBarCountForWidth(2000), 192);
  assert.equal(pc.beatBarCountForWidth(0), 96);
});

test('自定义尺寸锁定宽高；自动模式仍按桌宠与歌词联合宽度对齐', () => {
  const pet = { x: 800, y: 500, width: 120, height: 160 };
  const bubble = { x: 600, y: 360, width: 400, height: 100 };
  const auto = pc.positionPlaybackControls({
    petBounds: pet,
    bubbleBounds: bubble,
    area: AREA,
    preference: 'bottom',
    width: 360,
    height: 90,
  });
  assert.ok(auto.width > 360, '自动模式仍使用桌宠+歌词联合宽度');
  assert.equal(auto.x, 600, '自动模式与歌词左缘对齐');

  const locked = pc.positionPlaybackControls({
    petBounds: pet,
    bubbleBounds: bubble,
    area: AREA,
    preference: 'bottom',
    width: 500,
    height: 180,
    lockWidth: true,
  });
  assert.equal(locked.width, 500, '自定义宽度不被歌词联合宽度改写');
  assert.equal(locked.height, 180, '自定义高度保持');
  assert.equal(locked.x, 500, '歌词在左时自定义宽度仍右缘对齐联合区最右，不按桌宠居中');
  const lockedRight = pc.positionPlaybackControls({
    petBounds: { x: 600, y: 500, width: 100, height: 120 },
    bubbleBounds: { x: 680, y: 440, width: 300, height: 60 },
    area: AREA,
    preference: 'bottom',
    width: 380,
    height: 180,
    lockWidth: true,
  });
  assert.equal(lockedRight.x, 600, '歌词在右时自定义宽度仍左缘对齐桌宠最左，不按桌宠居中');
  assert.equal(lockedRight.width, 380, '右歌词场景保留用户自定义宽度');
  const lockedWithoutBubble = pc.positionPlaybackControls({
    petBounds: pet,
    area: AREA,
    preference: 'bottom',
    width: 500,
    height: 180,
    lockWidth: true,
  });
  assert.deepEqual(
    { x: lockedWithoutBubble.x, width: lockedWithoutBubble.width, height: lockedWithoutBubble.height },
    { x: 610, width: 500, height: 180 },
  );
});

test('配置默认保留自动尺寸，损坏值被清洗，合法自定义尺寸可持久化读取', () => {
  assert.equal(configLib.DEFAULT_CONFIG.playbackControlsSize, null);
  assert.equal(configLib.sanitizeConfig(undefined).playbackControlsSize, null);
  assert.equal(configLib.sanitizeConfig({ playbackControlsSize: 'bad' }).playbackControlsSize, null);
  assert.equal(configLib.sanitizeConfig({ playbackControlsSize: { width: NaN } }).playbackControlsSize, null);
  assert.deepEqual(configLib.sanitizeConfig({ playbackControlsSize: { width: 480, height: 200 } }).playbackControlsSize, {
    width: 480,
    height: 200,
  });
  assert.deepEqual(configLib.sanitizeConfig({ playbackControlsSize: { width: 10, height: 999 } }).playbackControlsSize, {
    width: 320,
    height: 260,
  });
});

test('可拉伸迷你播放器接线：热区、样式、渲染层、预加载与主进程齐全', () => {
  const html = read('controls.html');
  for (const edge of ['n', 's', 'e', 'w', 'ne', 'nw', 'sw', 'se']) {
    assert.ok(html.includes(`data-resize-edge="${edge}"`), `controls.html 缺少 ${edge} 缩放热区`);
  }
  assert.ok(html.includes('id="resizeHandles"'));
  assert.ok(html.includes('id="resizeGrip"'));
  assert.ok(html.includes('aria-label="拖动调整迷你播放器大小，双击或按回车恢复默认尺寸"'));
  assert.ok(html.includes('id="resizeHandles"') && html.includes('id="playlistPanel"'));
  assert.ok(html.indexOf('id="resizeHandles"') < html.indexOf('id="playlistPanel"'), '缩放热区应位于歌单面板之前');

  const css = read('controls.css');
  for (const token of [
    '.resize-handles',
    '.resize-n',
    '.resize-s',
    '.resize-e',
    '.resize-w',
    '.resize-ne',
    '.resize-nw',
    '.resize-sw',
    '.resize-grip',
    'cursor: ns-resize',
    'cursor: ew-resize',
    'cursor: nesw-resize',
    'cursor: nwse-resize',
    '.controls-stage.has-panel .resize-handles',
    '.controls-stage.has-panel .beat-bars',
    '.controls-stage.is-resizing',
  ]) {
    assert.ok(css.includes(token), `controls.css 缺少 ${token}`);
  }
  const pillRule = (css.match(/(^|\n)\.controls-pill\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(pillRule.includes('justify-content: flex-start'), '拉高时控制区应固定在顶部');
  assert.ok(pillRule.includes('padding: 7px 7px 5px'), '顶部控制区保持固定内边距');
  const beatRule = (css.match(/(^|\n)\.beat-bars\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(beatRule.includes('height: clamp(5px, calc(100vh - 88px), 172px)'), '节拍带高度随窗口拉高增长');
  const toastRule = (css.match(/(^|\n)\.controls-toast\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(toastRule.includes('top: min(50%, 45px)'), '拉高后 toast 仍留在顶部控制区');
  assert.ok(!css.includes('.today-hint') && !css.includes('.track-notice'), '已移除今日已听与切歌提示样式');

  // 封面放大与顶部加高：封面 44px、上半区 44px、歌单面板展开时胶囊 84px。
  const nowRowRule = (css.match(/(^|\n)\.now-row\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(nowRowRule.includes('height: 44px'), '歌名歌手所在上半区应加高到 44px');
  const coverSlotRule = (css.match(/(^|\n)\.cover-slot\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(coverSlotRule.includes('width: 44px') && coverSlotRule.includes('height: 44px'), '封面槽应放大到 44px');
  const coverBtnRule = (css.match(/(^|\n)\.cover-btn\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(coverBtnRule.includes('width: 44px') && coverBtnRule.includes('height: 44px'), '封面按钮应放大到 44px');
  const coverSvgRule = (css.match(/(^|\n)\.cover-btn svg\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(coverSvgRule.includes('width: 22px') && coverSvgRule.includes('height: 22px'), '封面占位音符图标应随封面放大到 22px');
  const panelPillRule = (css.match(/\.controls-stage\.has-panel \.controls-pill\s*\{([^}]*)\}/) || [])[1] || '';
  assert.ok(panelPillRule.includes('height: 84px') && panelPillRule.includes('flex: 0 0 84px'), '歌单面板展开时控制胶囊应保持 84px 高');

  const js = read('controls.js');
  for (const token of [
    'beatBarTargetCount',
    'rebuildBeatBars',
    'syncBeatBarDensity',
    'scheduleBeatBarDensity',
    'ResizeObserver',
    'beginResize',
    'onResizePointerMove',
    'finishResize',
    'resetPlaybackSizeFromUI',
    "sendResize('start'",
    "sendResize('move'",
    "sendResize('reset'",
    "sendResize(cancelled ? 'cancel' : 'end'",
    'setPointerCapture',
    'releasePointerCapture',
    'dblclick',
    "event.key !== 'Enter' && event.key !== ' '",
    'is-resizing',
    'RESIZE_CURSORS',
    'beatBandHeight',
    'resizeActive',
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少 ${token}`);
  }
  assert.ok(!/const beatBarEls =/.test(js), 'beatBarEls 必须可随宽度重建，不能保持 const');

  const preload = read('controls-preload.cjs');
  assert.ok(preload.includes("'desktop-controls:resize'"));
  assert.ok(preload.includes('resize: (payload) =>'));
  assert.ok(preload.includes("phase: String(data.phase || '')"));
  assert.ok(preload.includes("edge: data.edge === undefined ? '' : String(data.edge)"));

  const main = read('main.cjs');
  for (const token of [
    'playbackControlsSize',
    'playbackControlsResize',
    'normalizeCustomSize',
    'normalizeResizeEdge',
    'resizePlaybackBounds',
    "ipcMain.on('desktop-controls:resize', onPlaybackControlsResize)",
    "ipcMain.removeListener('desktop-controls:resize', onPlaybackControlsResize)",
    'function resetPlaybackControlsSize()',
    'function onPlaybackControlsResize(event, payload)',
    'if (!isPlaybackControlsSender(event)) return;',
    'if (playbackControlsResize) return;',
    "if (playlistPanel.open) closePlaylistPanel('resize');",
    'lockWidth: Boolean(customSize)',
    'height: playbackControlsLib.HEIGHT',
    'controls resize start',
    'controls resize end',
    'controls size reset auto',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少 ${token}`);
  }
});