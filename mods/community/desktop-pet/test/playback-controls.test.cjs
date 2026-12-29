'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const configLib = require('../lib/config.cjs');
const layoutLib = require('../lib/playback-controls.cjs');

const area = { x: 0, y: 0, width: 1920, height: 1040 };

test('播放控制配置默认开启，支持三种显示时机、四种位置与三档外观，非法值安全回退', () => {
  const defaults = configLib.sanitizeConfig({});
  assert.equal(defaults.playbackControls, true);
  assert.equal(defaults.playbackControlsMode, 'auto');
  assert.equal(defaults.playbackControlsPosition, 'auto');
  assert.equal(defaults.playbackControlsStyle, 'glass');
  assert.equal(configLib.normalizePlaybackControlsStyle('light'), 'light');
  assert.equal(configLib.normalizePlaybackControlsStyle('transparent'), 'transparent');
  assert.equal(configLib.normalizePlaybackControlsStyle('bogus'), 'glass');

  const configured = configLib.sanitizeConfig({
    playbackControls: false,
    playbackControlsMode: 'always',
    playbackControlsPosition: 'right',
    playbackControlsStyle: 'transparent',
  });
  assert.equal(configured.playbackControls, false);
  assert.equal(configured.playbackControlsMode, 'always');
  assert.equal(configured.playbackControlsPosition, 'right');
  assert.equal(configured.playbackControlsStyle, 'transparent');

  const invalid = configLib.sanitizeConfig({
    playbackControlsMode: 'bogus',
    playbackControlsPosition: 'somewhere',
    playbackControlsStyle: 'fancy',
  });
  assert.equal(invalid.playbackControlsMode, 'auto');
  assert.equal(invalid.playbackControlsPosition, 'auto');
  assert.equal(invalid.playbackControlsStyle, 'glass');
});

test('控制条自动布局：下方有空间放正下方，贴底部时换到空间更充足的一侧', () => {
  const centered = layoutLib.positionPlaybackControls({
    petBounds: { x: 800, y: 300, width: 140, height: 140 },
    area,
    preference: 'auto',
  });
  assert.equal(centered.side, 'bottom');
  assert.equal(centered.x, 800 + 70 - layoutLib.WIDTH / 2);
  assert.equal(centered.y, 300 + 140 + layoutLib.GAP);

  const bottomRight = layoutLib.positionPlaybackControls({
    petBounds: { x: 1740, y: 870, width: 140, height: 140 },
    area,
    preference: 'auto',
  });
  assert.equal(bottomRight.side, 'left');
  assert.ok(bottomRight.x + bottomRight.width <= 1740 - layoutLib.GAP + 1);
  assert.ok(bottomRight.x >= area.x + 4);
  assert.ok(bottomRight.y + bottomRight.height <= area.y + area.height - 4);

  const bottomLeft = layoutLib.positionPlaybackControls({
    petBounds: { x: 24, y: 870, width: 140, height: 140 },
    area,
    preference: 'auto',
  });
  assert.equal(bottomLeft.side, 'right');
  assert.ok(bottomLeft.x >= 24 + 140 + layoutLib.GAP - 1);
  assert.ok(bottomLeft.x + bottomLeft.width <= area.x + area.width - 4);
});

test('控制条固定位置会被夹取在屏幕工作区内，并避开歌词浮窗', () => {
  const petBounds = { x: 120, y: 200, width: 140, height: 140 };
  const left = layoutLib.positionPlaybackControls({ petBounds, area, preference: 'left' });
  assert.equal(left.x, area.x + 4, '左侧空间不足时应夹回屏幕内');
  assert.ok(left.x >= area.x + 4 && left.y >= area.y + 4);

  const right = layoutLib.positionPlaybackControls({
    petBounds: { x: 1740, y: 200, width: 140, height: 140 },
    area,
    preference: 'right',
  });
  assert.ok(right.x + right.width <= area.x + area.width - 4, '右侧空间不足时应夹回屏幕内');

  const bubbleBounds = { x: 260, y: 240, width: 180, height: 52 };
  const avoided = layoutLib.positionPlaybackControls({
    petBounds,
    area,
    bubbleBounds,
    preference: 'right',
  });
  assert.equal(
    layoutLib.rectsOverlap(avoided, bubbleBounds, 1),
    false,
    '控制条不应与歌词浮窗重叠',
  );
});

test('迷你播放器默认宽度为 360，底部左边界对齐桌宠最左、右边界对齐歌词最右，无歌词时居中', () => {
  assert.equal(layoutLib.WIDTH, 360, '无歌词时迷你播放器默认宽度应放大到 360');
  const petBounds = { x: 800, y: 300, width: 140, height: 140 };
  const bottomY = 300 + 140 + layoutLib.GAP;

  const withoutLyric = layoutLib.positionPlaybackControls({ petBounds, area, preference: 'auto' });
  assert.equal(withoutLyric.side, 'bottom');
  assert.equal(withoutLyric.x, 800 + 70 - layoutLib.WIDTH / 2);
  assert.equal(withoutLyric.width, layoutLib.WIDTH);
  assert.equal(withoutLyric.y, bottomY);

  const rightLyric = { x: 918, y: 303, width: 270, height: 58 };
  const withRightLyric = layoutLib.positionPlaybackControls({
    petBounds,
    area,
    bubbleBounds: rightLyric,
    preference: 'auto',
  });
  assert.equal(withRightLyric.side, 'bottom');
  assert.equal(withRightLyric.x, petBounds.x, '播放器左边界应与桌宠最左边对齐');
  assert.equal(withRightLyric.x + withRightLyric.width, rightLyric.x + rightLyric.width, '播放器右边界应与歌词最右边对齐');
  assert.equal(withRightLyric.width, rightLyric.x + rightLyric.width - petBounds.x);
  assert.equal(withRightLyric.y, bottomY);
  assert.equal(layoutLib.rectsOverlap(withRightLyric, rightLyric, 1), false, '右侧歌词场景不应遮挡歌词');

  const leftLyric = { x: 552, y: 303, width: 270, height: 58 };
  const withLeftLyric = layoutLib.positionPlaybackControls({
    petBounds,
    area,
    bubbleBounds: leftLyric,
    preference: 'auto',
  });
  assert.equal(withLeftLyric.side, 'bottom');
  assert.equal(withLeftLyric.x, leftLyric.x, '歌词在左侧时播放器左边界应与歌词最左边对齐');
  assert.equal(withLeftLyric.x + withLeftLyric.width, petBounds.x + petBounds.width, '歌词在左侧时播放器右边界应与桌宠最右边对齐');
  assert.equal(withLeftLyric.width, 940 - 552);
  assert.equal(layoutLib.rectsOverlap(withLeftLyric, leftLyric, 1), false, '左侧歌词场景不应遮挡歌词');

  const topLyric = { x: 690, y: 241, width: 360, height: 55 };
  const withTopLyric = layoutLib.positionPlaybackControls({
    petBounds,
    area,
    bubbleBounds: topLyric,
    preference: 'auto',
  });
  assert.equal(withTopLyric.x, withoutLyric.x, '顶部歌词本身已相对桌宠居中，播放器基准不应偏移');
  assert.equal(withTopLyric.width, layoutLib.WIDTH);
  assert.equal(withTopLyric.side, 'bottom');

  // 联合区域仍会被屏幕工作区夹取，不会移出屏幕；工作区特别窄时宽度也会收缩到可用范围。
  const edgePet = { x: 1600, y: 300, width: 140, height: 140 };
  const edgeLyric = { x: 1718, y: 303, width: 270, height: 58 };
  const clampedRight = layoutLib.positionPlaybackControls({
    petBounds: edgePet,
    area,
    bubbleBounds: edgeLyric,
    preference: 'auto',
  });
  assert.equal(clampedRight.width, 388);
  assert.equal(clampedRight.x, area.width - layoutLib.EDGE_PAD - clampedRight.width);

  const clampedLeft = layoutLib.positionPlaybackControls({
    petBounds: { x: 20, y: 300, width: 140, height: 140 },
    area,
    bubbleBounds: { x: area.x + layoutLib.EDGE_PAD, y: 303, width: 270, height: 58 },
    preference: 'auto',
  });
  assert.equal(clampedLeft.x, area.x + layoutLib.EDGE_PAD);
  assert.equal(clampedLeft.width, 270);

  const narrow = layoutLib.positionPlaybackControls({
    petBounds: { x: 100, y: 100, width: 100, height: 100 },
    area: { x: 0, y: 0, width: 400, height: 600 },
    bubbleBounds: { x: 150, y: 100, width: 400, height: 50 },
    preference: 'bottom',
  });
  assert.equal(narrow.width, 400 - layoutLib.EDGE_PAD * 2);
  assert.equal(narrow.x, layoutLib.EDGE_PAD);
});

test('固定左右位置与贴底换侧保持 360 宽原规则，贴底时仍会避开歌词', () => {
  const petBounds = { x: 800, y: 300, width: 140, height: 140 };
  const rightLyric = { x: 918, y: 303, width: 270, height: 58 };
  const left = layoutLib.positionPlaybackControls({
    petBounds,
    area,
    bubbleBounds: rightLyric,
    preference: 'left',
  });
  assert.equal(left.side, 'left');
  assert.equal(left.x, 800 - layoutLib.GAP - layoutLib.WIDTH, '固定左侧不应被歌词联合区域带偏');
  assert.equal(left.width, layoutLib.WIDTH);

  const nearBottomPet = { x: 800, y: 870, width: 140, height: 140 };
  const nearBottomLyric = { x: 918, y: 900, width: 270, height: 58 };
  const avoided = layoutLib.positionPlaybackControls({
    petBounds: nearBottomPet,
    area,
    bubbleBounds: nearBottomLyric,
    preference: 'bottom',
  });
  assert.equal(
    layoutLib.rectsOverlap(avoided, nearBottomLyric, 2),
    false,
    '底部空间不足被夹回屏幕后仍不能遮挡歌词',
  );
  assert.equal(avoided.side, 'left', '底部被遮挡时应换到侧边而非强行压住歌词');
  assert.equal(avoided.width, layoutLib.WIDTH);
  assert.ok(avoided.x >= area.x + layoutLib.EDGE_PAD && avoided.x + avoided.width <= area.x + area.width - layoutLib.EDGE_PAD);
  assert.ok(avoided.y >= area.y + layoutLib.EDGE_PAD && avoided.y + avoided.height <= area.y + area.height - layoutLib.EDGE_PAD);

  const autoSide = layoutLib.positionPlaybackControls({
    petBounds: { x: 100, y: 870, width: 140, height: 140 },
    area,
    bubbleBounds: { x: 218, y: 900, width: 270, height: 58 },
    preference: 'auto',
  });
  assert.equal(
    layoutLib.rectsOverlap(autoSide, { x: 218, y: 900, width: 270, height: 58 }, 2),
    false,
    '自动换到侧边时仍要避开歌词',
  );
  assert.equal(autoSide.width, layoutLib.WIDTH);

  const expanded = layoutLib.expandPlaybackControlsLayout(
    { x: 800, y: 444, width: 388, height: layoutLib.HEIGHT },
    { area, panelHeight: 280 },
  );
  assert.equal(expanded.x, 800, '歌单面板展开时保持新的左边界锚点不变');
  assert.equal(expanded.width, 388, '歌单面板沿用与迷你播放器一致的铺满宽度');
});

test('歌词浮窗显示、隐藏、换边或销毁后会触发迷你播放器重新布局', () => {
  const main = read('main.cjs');
  const overlayBlock = main.slice(main.indexOf('function updateBubbleOverlay'), main.indexOf('function scheduleBubbleOverlayUpdate'));
  const overlaySchedules = overlayBlock.match(/schedulePlaybackControlsUpdate\(\)/g) || [];
  assert.ok(overlaySchedules.length >= 2, 'updateBubbleOverlay 的隐藏与显示分支都应触发播放器重排');
  const bubbleWindowBlock = main.slice(main.indexOf('function createBubbleWindow'), main.indexOf('async function createWindow'));
  const bubbleSchedules = bubbleWindowBlock.match(/schedulePlaybackControlsUpdate\(\)/g) || [];
  assert.ok(bubbleSchedules.length >= 2, '歌词窗口销毁或渲染崩溃隐藏后应触发播放器重排');
});

test('主进程、Folia 渲染层、设置中心与悬浮控制条接线完整', () => {
  const manifest = JSON.parse(read('mod.json'));
  assert.ok(manifest.permissions.includes('playback.control'), '必须声明 playback.control 权限');

  const main = read('main.cjs');
  for (const token of [
    'function dispatchPlaybackAction',
    'buildPlaybackMenu',
    "label: '打乱队列'",
    "api.rpc.send('pet-playback'",
    "api.rpc.handle('playback-action-result'",
    'createPlaybackControlsWindow',
    'desktop-controls:command',
    'desktop-controls:visibility',
    'desktop-controls:state',
    'desktop-controls:feedback',
    'desktop-controls:cover',
    'playbackControlsMode',
    'playbackControlsPosition',
    'playbackControlsStyle',
    'normalizePlaybackControlsStyle',
    'coverArtService',
    'ensurePlaybackCoverForSnapshot',
    'pushPlaybackControlsCover',
    "case 'playback-previous'",
    "case 'playback-next'",
    "case 'playback-toggle'",
    "case 'playback-shuffle'",
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少播放控制接线 ${token}`);
  }
  assert.equal(
    configLib.sanitizeConfigPatch({ playbackControlsStyle: 'transparent' }).playbackControlsStyle,
    'transparent',
    '设置补丁应归一化迷你播放器外观样式',
  );
  assert.ok(main.includes('config.playbackControls'), '控制条可见性应受开关与鼠标穿透影响');
  const controlsWindowBlock = main.slice(
    main.indexOf('function createPlaybackControlsWindow'),
    main.indexOf('playbackControlsReady = false', main.indexOf('function createPlaybackControlsWindow')),
  );
  assert.ok(
    /focusable:\s*true/.test(controlsWindowBlock),
    '控制条窗口必须可聚焦，否则 Windows 下真实鼠标点击无法命中按钮',
  );
  assert.match(
    main,
    /function applyPatch[\s\S]*?persistConfig\(\);\s*return \{ \.\.\.config \};/,
    '设置应用后应立即持久化，不依赖其他事件顺带落盘',
  );

  const client = read('client.mjs');
  for (const token of [
    "folium.rpc.on('pet-playback'",
    'playback.previous',
    'playback.next',
    'playback.toggle',
    'playback.shuffleQueue()',
    "id: 'pet-playback-previous'",
    "id: 'pet-playback-toggle'",
    "id: 'pet-playback-next'",
    "id: 'pet-playback-shuffle'",
    '当前队列无法打乱',
    "id: 'pet-playback-loop'",
    "act === 'loop-next'",
    'playback.setLoopMode',
    "folium.events.on('playback.loopModeChanged'",
    "call('playback-loop-sync'",
  ]) {
    assert.ok(client.includes(token), `client.mjs 缺少播放控制接线 ${token}`);
  }
  const managerHtml = read('manager.html');
  for (const token of ['playbackControls', 'playbackControlsMode', 'playbackControlsPosition', 'playbackControlsStyle', '轻透玻璃', '透明']) {
    assert.ok(managerHtml.includes(token), `manager.html 缺少播放控制设置 ${token}`);
  }
  assert.ok(!client.includes('settingsSections.register'), 'Folia 设置页不再重复注册播放控制设置');

  const html = read('controls.html');
  for (const action of ['previous', 'toggle', 'next', 'shuffle']) {
    assert.ok(html.includes(`data-action="${action}"`), `悬浮控制条缺少 ${action} 按钮`);
  }
  const controlsPreload = read('controls-preload.cjs');
  assert.ok(
    controlsPreload.includes('desktop-controls:command') &&
      controlsPreload.includes('{ action: String(action') &&
      controlsPreload.includes('payload === undefined'),
    'preload 应兼容字符串动作与带 payload 的对象动作',
  );
  assert.ok(controlsPreload.includes("desktop-controls:interaction"), 'preload 应暴露拖动交互状态');
  const controlsJs = read('controls.js');
  assert.ok(controlsJs.includes('desktopPlaybackControls'));
  assert.match(
    controlsJs,
    /stage\.contains\(active\)[\s\S]*?active\.blur\(\)[\s\S]*?setAttribute\('aria-hidden', 'true'\)/,
    '隐藏控制条前应释放按钮焦点，避免 aria-hidden 警告',
  );

  const manager = read('manager.html');
  for (const key of [
    'playbackControls',
    'playbackControlsMode',
    'playbackControlsPosition',
    'playbackControlsStyle',
    'moodLink',
    'moodIntensity',
  ]) {
    assert.ok(manager.includes(`data-setting="${key}"`), `设置中心缺少 ${key} 控件`);
  }
  const styleSelect = manager.slice(manager.indexOf('data-setting="playbackControlsStyle"'), manager.indexOf('</select>', manager.indexOf('data-setting="playbackControlsStyle"')));
  for (const value of ['glass', 'light', 'transparent']) {
    assert.ok(styleSelect.includes(`value="${value}"`), `设置中心外观下拉缺少 ${value}`);
  }
});

test('0.9.3 迷你播放器接入歌曲信息、进度跳转、收藏与交互保持', () => {
  const html = read('controls.html');
  for (const token of ['trackTitle', 'trackArtist', 'moodChip', 'progressSlider', 'timeLabel', 'data-action="like"', 'data-action="focus"']) {
    assert.ok(html.includes(token), `controls.html 缺少 ${token}`);
  }
  assert.match(html, /<input[\s\S]*?id="progressSlider"[\s\S]*?type="range"[\s\S]*?min="0"[\s\S]*?max="1000"/);

  const main = read('main.cjs');
  for (const token of [
    'PLAYBACK_CONTROLS_UI_MIN_MS',
    'playbackControlsInteracting',
    'desktop-controls:interaction',
    'function requestPlaybackDetails',
    'function resetPlaybackDetails',
    'function ensurePlaybackDetailsForSnapshot',
    'playbackLikeSeq',
    'pendingLikeRequestId',
    "action === 'seek'",
    "action === 'like'",
    "action === 'query'",
    "action: 'query'",
    'updatePlaybackControlsUI(lastKnownSnapshot, true)',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少阶段 2 接线 ${token}`);
  }
  const preload = read('controls-preload.cjs');
  assert.ok(preload.includes("desktop-controls:interaction"));
  assert.ok(read('controls.js').includes('commitSeek') && read('controls.js').includes('pendingLike'));

  const client = read('client.mjs');
  for (const token of [
    "act === 'query'",
    "act === 'seek'",
    "act === 'like'",
    'playback.toggleLike',
    'playback.seek(',
    'requestId',
    'likeReady',
    'loopMode',
    'pet-toggle-mood',
  ]) {
    assert.ok(client.includes(token), `client.mjs 缺少阶段 2/3 接线 ${token}`);
  }
  const managerMood = read('manager.html');
  assert.ok(managerMood.includes('data-setting="moodLink"') && managerMood.includes('data-setting="moodIntensity"'), '设置中心应保留歌曲氛围设置');
  const config = configLib.sanitizeConfig({});
  assert.equal(config.moodLink, true);
  assert.equal(config.moodIntensity, 65);
  const patched = configLib.sanitizeConfig({ moodLink: false, moodIntensity: 999 });
  assert.equal(patched.moodLink, false);
  assert.equal(patched.moodIntensity, 100);
  assert.equal(configLib.sanitizeConfig({ moodIntensity: -5 }).moodIntensity, 30);
});

test('0.9.4 迷你播放器接入真实歌曲封面、缓存与三档外观', () => {
  const html = read('controls.html');
  assert.ok(html.includes("img-src 'self' data:"), 'controls.html CSP 需允许 data URL 封面图');
  for (const token of ['coverImg', 'coverFallback', 'data-style="glass"', 'class="cover-img"']) {
    const htmlToken = token === 'coverFallback' ? 'class="cover-fallback"' : token;
    assert.ok(html.includes(htmlToken), `controls.html 缺少封面 / 外观节点 ${token}`);
  }

  const css = read('controls.css');
  for (const token of [
    "data-style='light'",
    "data-style='transparent'",
    '.cover-img',
    '.cover-btn.has-cover',
    'backdrop-filter: blur(8px)',
    'rgba(20, 27, 42, 0.38)',
  ]) {
    assert.ok(css.includes(token), `controls.css 缺少 ${token}`);
  }

  const js = read('controls.js');
  for (const token of ['applyStyle', 'CONTROL_STYLES', 'setCover', 'updateCover', 'coverImg', 'onCover', "coverLoadSeq", 'data:image/']) {
    assert.ok(js.includes(token), `controls.js 缺少封面 / 外观逻辑 ${token}`);
  }

  const preload = read('controls-preload.cjs');
  assert.ok(preload.includes("desktop-controls:cover") && preload.includes('onCover'), 'preload 应暴露封面订阅通道');

  const main = read('main.cjs') + '\n' + read('main/cover-sync.cjs');
  for (const token of [
    "coverLib = require('./lib/cover-art.cjs')",
    'new coverLib.CoverArtService',
    "path.join(dataDir, coverLib.CACHE_DIR_NAME)",
    'PLAYBACK_COVER_RETRY_MS',
    'playbackControlsCoverLastSentRev',
    'ensurePlaybackCoverForSnapshot(summary)',
    'pushPlaybackControlsCover(summary)',
    'style: normalizePlaybackControlsStyle(config.playbackControlsStyle)',
    "'playbackControlsStyle'",
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少封面 / 外观接线 ${token}`);
  }

  const managerHtml = read('manager.html');
  for (const value of ['value="glass"', 'value="light"', 'value="transparent"', '轻透玻璃']) {
    assert.ok(managerHtml.includes(value), `manager.html 设置中心缺少 ${value}`);
  }
  assert.ok(!read('client.mjs').includes('settingsSections.register'), 'Folia 设置页不再重复注册外观设置');

  const manifest = JSON.parse(read('mod.json'));
  for (const token of ['封面', '轻透玻璃', '透明', '27 项配置']) {
    assert.ok(manifest.description.includes(token) || manifest.version === token, `mod.json 缺少 ${token}`);
  }
});

test('0.9.6 迷你播放器歌名与歌手首字预留绘制缓冲，保持单行省略', () => {
  const css = read('controls.css');
  for (const selector of ['.track-title', '.track-artist']) {
    const match = css.match(new RegExp(`(^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
    assert.ok(match, `controls.css 缺少 ${selector} 规则`);
    const body = match[2];
    assert.ok(body.includes('overflow: hidden'), `${selector} 应保留 overflow: hidden 以保证单行省略`);
    assert.ok(body.includes('text-overflow: ellipsis'), `${selector} 应保留 text-overflow: ellipsis`);
    assert.ok(body.includes('padding: 3px 4px'), `${selector} 需要 padding 为首字左侧笔画与阴影留出绘制空间`);
    assert.ok(body.includes('margin: -3px -4px'), `${selector} 需要负 margin 抵消 padding，保持文字起点和布局尺寸不变`);
  }
});

test('0.9.7 歌单面板展开方向随上下可用空间自动切换，并保持控制条本体不移动', () => {
  const area0 = { x: 0, y: 0, width: 1920, height: 1040 };

  const baseMid = { x: 400, y: 500, width: 300, height: 90 };
  const up = layoutLib.expandPlaybackControlsLayout(baseMid, { area: area0, panelHeight: 280 });
  assert.equal(up.placement, 'up');
  assert.equal(up.panelHeight, 280);
  assert.equal(up.height, 90 + layoutLib.PANEL_GAP + 280);
  assert.equal(up.y + up.height, baseMid.y + baseMid.height, '向上展开时窗口下边与控制条下边对齐');
  assert.equal(up.width, 300);

  const baseTop = { x: 400, y: 10, width: 300, height: 90 };
  const down = layoutLib.expandPlaybackControlsLayout(baseTop, { area: area0, panelHeight: 280 });
  assert.equal(down.placement, 'down');
  assert.equal(down.panelHeight, 280);
  assert.equal(down.y, baseTop.y, '向下展开时窗口上边与控制条上边对齐');

  // 上下都放不下 280 时按更宽的一侧压缩面板高度，并保证窗口不超出工作区
  const shortArea = { x: 0, y: 0, width: 1280, height: 320 };
  const compactDown = layoutLib.expandPlaybackControlsLayout(
    { x: 100, y: 110, width: 300, height: 90 },
    { area: shortArea, panelHeight: 280 },
  );
  assert.equal(compactDown.placement, 'down');
  assert.ok(compactDown.panelHeight >= 96 && compactDown.panelHeight < 280, '应压缩面板高度以适配工作区');
  assert.ok(compactDown.y >= layoutLib.EDGE_PAD);
  assert.ok(compactDown.y + compactDown.height <= 320 - layoutLib.EDGE_PAD);

  // 极端矮屏也遵守面板最小高度 96
  const tiny = layoutLib.expandPlaybackControlsLayout(
    { x: 100, y: 20, width: 300, height: 90 },
    { area: { x: 0, y: 0, width: 1280, height: 120 }, panelHeight: 280 },
  );
  assert.ok(tiny.panelHeight >= 96);

  // 歌单面板不得提供“新建歌单并收藏”入口
  const html = read('controls.html');
  assert.ok(!/新建歌单|create-playlist|playlist-create/i.test(html), '播放器面板不应包含新建歌单入口');
});

test('0.9.7 迷你播放器接入歌单按钮、三档面板样式与 Folia 实验接口权限', () => {
  const client = read('client.mjs');
  for (const token of [
    "raw.request('netease', 'user_playlist'",
    "raw.request('netease', 'playlist_tracks'",
    "call('playlist-capability'",
    "folium.rpc.on('pet-playlists'",
    "action: 'list'",
    "action: 'add'",
    "reason: 'duplicate'",
  ]) {
    assert.ok(client.includes(token), `client.mjs 缺少歌单接口接线 ${token}`);
  }
  assert.ok(!client.includes("'playlist_create'"), '不应调用新建歌单端点');

  const main = read('main.cjs');
  for (const token of [
    "playlistsLib = require('./lib/playlists.cjs')",
    "api.rpc.handle('playlist-capability'",
    "api.rpc.handle('playlist-action-result'",
    "act === 'playlist'",
    "act === 'playlist-refresh'",
    "act === 'playlist-close'",
    "act === 'playlist-add'",
    "sendToPlaybackControls('desktop-controls:playlist-panel'",
    'expandPlaybackControlsLayout',
    'playlistCache = {',
    'playlistDuplicateMessage',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少歌单接线 ${token}`);
  }

  const html = read('controls.html');
  for (const token of ['data-action="playlist"', 'id="playlistPanel"', 'id="playlistList"', 'id="playlistSearch"', 'data-panel-action="retry"']) {
    assert.ok(html.includes(token), `controls.html 缺少 ${token}`);
  }

  const css = read('controls.css');
  for (const selector of [
    '.controls-stage.has-panel',
    ".controls-stage.has-panel[data-panel-placement='up']",
    '.playlist-panel',
    ".controls-stage[data-style='light'] .playlist-panel",
    ".controls-stage[data-style='transparent'] .playlist-panel",
    '.playlist-item',
    '.playlist-spinner',
  ]) {
    assert.ok(css.includes(selector), `controls.css 缺少 ${selector}`);
  }
});

test('0.9.9 歌单能力在音源模组延迟就绪后自动重探恢复，并区分音源未就绪提示', () => {
  const client = read('client.mjs');
  for (const token of [
    'PLAYLIST_PROBE_DELAYS_MS = [1000, 3000, 8000, 15000, 30000]',
    'function clearPlaylistProbeTimer()',
    'function schedulePlaylistProbe()',
    'function probePlaylistCapability(forceReport = false)',
    'source-unavailable',
    "folium.events.on(eventName",
    "['playback.songChanged', 'account.changed']",
    'clearPlaylistProbeTimer();',
    "call('playlist-capability', result)",
    "reply({ ok: false, action: 'list', requestId, reason: capability.reason || 'unsupported' })",
    "reply({ ok: false, action: 'add', requestId, reason: capability.reason || 'unsupported' })",
  ]) {
    assert.ok(client.includes(token), `client.mjs 缺少 0.9.9 歌单能力重探接线 ${token}`);
  }
  assert.ok(client.includes("reason: 'source-unavailable'"), '音源模组未就绪应与版本不支持区分');
  assert.ok(!client.includes("info && info.supported === true\n        ? { available: true, reason: '' }\n        : { available: false, reason: 'unsupported' }"), 'describe 未支持时不应再报版本不支持');

  const main = read('main.cjs');
  for (const token of [
    'const wasChecked = playlistCapability.checked === true',
    'const nowAvailable = playlistCapability.available',
    'playlistCache = null;',
    "playlistPanel.status = 'idle';",
    'changed=${changed}',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少 0.9.9 能力恢复联动 ${token}`);
  }

  const playlists = require(path.join(root, 'lib/playlists.cjs'));
  assert.match(playlists.mapPlaylistFailure({ reason: 'source-unavailable' }), /网易云音源未就绪/);
  assert.match(playlists.mapPlaylistFailure({ reason: 'unsupported' }), /暂不支持歌单操作/);
});

test('0.9.10 歌单收藏结果在迷你播放器内显示可见 toast，并区分成功 / 重复 / 失败', () => {
  const html = read('controls.html');
  for (const token of [
    'id="controlsToast"',
    'class="controls-toast"',
    'role="status"',
    'aria-live="polite"',
    'id="controlsToastText"',
    'class="toast-icon-check"',
    'class="toast-icon-info"',
    'class="toast-icon-error"',
  ]) {
    assert.ok(html.includes(token), `controls.html 缺少本地 toast 结构 ${token}`);
  }

  const css = read('controls.css');
  for (const token of [
    '.controls-toast {',
    '.controls-toast[hidden]',
    '.controls-toast.is-show',
    ".controls-toast[data-tone='success'] .toast-icon-check",
    ".controls-toast[data-tone='info'] .toast-icon-info",
    ".controls-toast[data-tone='error'] .toast-icon-error",
    'pointer-events: none;',
  ]) {
    assert.ok(css.includes(token), `controls.css 缺少本地 toast 样式 ${token}`);
  }

  const controls = read('controls.js');
  for (const token of [
    "const toastEl = document.getElementById('controlsToast')",
    'function showToast(message, tone =',
    "const safeTone = tone === 'info' || tone === 'error' ? tone : 'success';",
    "toastEl.dataset.tone = safeTone;",
    "toastEl.classList.add('is-show');",
    'sendInteraction(true);',
    "showToast(text, 'error', 3000);",
    "showToast(text, tone, tone === 'info' ? 2800 : 2600);",
    'toast: toastEl',
  ]) {
    assert.ok(controls.includes(token), `controls.js 缺少本地 toast 展示接线 ${token}`);
  }

  const main = read('main.cjs');
  assert.ok(main.includes('function sendPlaylistFeedback(ok, message, tone)'), 'main 应传递 toast 语气');
  assert.ok(main.includes("sendPlaylistFeedback(true, duplicateMessage, 'info')"), '重复收藏应以 info 语气提示');
  assert.ok(main.includes('tone: safeTone'), 'feedback 载荷应携带 tone');
  const client = read('client.mjs');
  assert.ok(!client.includes('toast(playlistLabel'), '不应再依赖宿主 ui.toast，避免无提示或双提示');
});

test('收藏操作立即返回切换前状态的反值，并订阅宿主收藏变化与延迟复核', () => {
  const client = read('client.mjs');
  // Folia 的 getState() 在 toggleLike() 后可能仍是旧值：必须按切换前状态立即给出新收藏值。
  assert.ok(client.includes('detail.liked = !before.liked'), 'client 应乐观返回切换后的收藏状态');
  assert.ok(client.includes('detail.canLike = before.canLike !== false'), 'client 应保留收藏可用性');
  assert.ok(client.includes("folium.events.on('playback.likeChanged'"), 'client 应订阅 Folia 宿主收藏变化事件');
  assert.ok(client.includes("call('playback-like-sync'"), 'client 应把收藏变化同步给主进程');

  const main = read('main.cjs');
  assert.ok(main.includes("api.rpc.handle('playback-like-sync'"), 'main 应处理宿主收藏变化同步');
  assert.ok(main.includes('playbackLikeVerifyTimer'), 'main 应在收藏成功后延迟复核一次');
  assert.ok(main.includes('requestPlaybackDetails(true)'), 'main 应能强制复核播放详情');
  const syncBlock = main.slice(main.indexOf("api.rpc.handle('playback-like-sync'"));
  assert.ok(syncBlock.includes('pendingLikeRequestId'), '宿主事件与本地待确认收藏同时发生时不应互相覆盖');
  assert.ok(syncBlock.includes('playbackDetails.songKey !== songKey'), '旧歌曲的收藏同步不应污染新歌');
});