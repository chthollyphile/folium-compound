'use strict';

// 优化项 1–6 的静态与行为回归测试（版本保持 0.9.10，仅本机使用）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const mainAll = [
  read('main.cjs'),
  read('main/cover-sync.cjs'),
  read('main/manager-ipc.cjs'),
  read('main/context-menu.cjs'),
].join('\n');

test('优化 1：3D 噜噜小表情移到左上角避让右手黑胶，2D 与其他皮肤不套用', () => {
  const css = read('pet.css');
  const match = css.match(/\.stage\.is-3d\.skin-lulu \.pet-emote \{[^}]*\}/);
  assert.ok(match, '应存在 3D 噜噜小表情避让规则');
  const rule = match[0];
  assert.match(rule, /top:\s*22%/);
  assert.match(rule, /right:\s*auto/);
  assert.match(rule, /left:\s*6%/);
  assert.match(rule, /transform-origin:\s*20% 100%/);
  assert.ok(!/\.stage\.is-3d\.skin-xiaohe \.pet-emote/.test(css), '小核 3D 样式应已彻底移除');
});

test('优化 2：黑胶唱片旋转遵循系统减少动态效果，并与迷你播放器一致停下', () => {
  const model = read('pet3d/lulu-model.js');
  assert.match(model, /const reduced = Boolean\(pose && pose\.reducedMotion\);/);
  assert.match(model, /const vinylPlayW = reduced \? 0 : playW;/);
  assert.match(model, /vinylReducedMotion = reduced;/);
  assert.match(model, /vinylSpin\.step\(rawDt, vinylPlayW\)/);
  assert.match(model, /reducedMotion:\s*vinylReducedMotion/);
  // 0.9.10 新增频谱样式与主题配色两项后，设置中心为 27 项硬约束。
  const settingsTest = read('test/settings-center.test.cjs');
  assert.match(settingsTest, /assert\.equal\(EXPECTED_KEYS\.length,\s*27\)/);
  // 3D 开关已删除，减少动态效果仍由 CSS / 模型层实现
  assert.match(read('pet3d/lulu-model.js'), /reducedMotion/);
  assert.match(read('controls.css') + read('pet.css'), /prefers-reduced-motion/);
});

test('优化 3a：设置中心「恢复默认」二次确认、保留形象与窗口位置并重置播放器尺寸', () => {
  const html = read('manager.html');
  assert.match(html, /id="resetSettingsBtn"/);
  assert.match(html, /恢复默认/);
  const manager = read('manager.js');
  assert.match(manager, /confirmReset/);
  assert.match(manager, /再点一次确认恢复/);
  assert.match(manager, /setTimeout\(resetSettingsConfirm,\s*4000\)/);
  assert.match(manager, /await store\.saveChain/);
  assert.match(manager, /const result = await api\.resetSettings\(\);/);
  assert.match(manager, /store\.pendingKeys\.clear\(\)/);
  assert.match(manager, /applyPayload\(result,\s*\{/);
  assert.match(manager, /forceConfig:\s*true/);
  assert.match(read('manager-preload.cjs'), /resetSettings:\s*\(\) => invoke\('manager:reset-settings'\)/);
  assert.match(mainAll, /'manager:reset-settings':\s*async \(\) => \{/);
  assert.match(mainAll, /buildSettingsPatch\(\{ \.\.\.DEFAULT_CONFIG, skin: config\.skin \}\)/);
  assert.match(mainAll, /playbackControlsSize:\s*null/);
});

test('优化 3b：桌宠右键可重置位置、迷你播放器右键可恢复默认尺寸', () => {
  const { buildPetContextMenuTemplate } = require('../main/context-menu.cjs');
  let resetCalls = 0;
  const noop = () => {};
  const menu = buildPetContextMenuTemplate({
    config: {
      skin: 'custom',
      lyricBubble: false,
      lyricDisplay: 'transparent',
      beatIntensity: 1,
      beatReactive: false,
      desktopRoam: false,
      locked: false,
      alwaysOnTop: true,
      size: 120,
    },
    restMode: false,
    companionInfo: { label: '陪伴第 3 天' },
    nextSkin: 'lulu',
    nextSize: 160,
    modVersion: '0.9.12',
    skinLabel: (id) => id,
    outfitsLib: {},
    weatherMenuLabel: () => '',
    triggerInteraction: noop,
    triggerRandomEmote: noop,
    fileLog: noop,
    setRestMode: noop,
    setAutonomousBehavior: noop,
    setAutonomousBubble: noop,
    setSkin: noop,
    openManagerWindow: noop,
    buildPlaybackMenu: () => ({ type: 'separator' }),
    setLyricBubble: noop,
    setLyricDisplay: noop,
    setLuluOutfit: noop,
    setLuluAutoOutfit: noop,
    setLuluOutfitIntervalMin: noop,
    setWeatherLink: noop,
    refreshWeather: () => Promise.resolve(),
    setBeatReactive: noop,
    setDesktopRoam: noop,
    setLocked: noop,
    setAlwaysOnTop: noop,
    setSize: noop,
    resetPosition: () => {
      resetCalls += 1;
    },
    setVisible: noop,
  });
  const resetItem = menu.find((item) => item.label === '重置位置到右下角');
  assert.ok(resetItem, '右键菜单应有「重置位置到右下角」');
  resetItem.click();
  assert.equal(resetCalls, 1);
  assert.ok(menu.some((item) => item.label === '桌面宠物 v0.9.12'), '版本号应保持 0.9.12');

  const main = read('main.cjs');
  assert.match(main, /const onPlaybackControlsContextMenu = \(event\) => \{/);
  assert.match(main, /label:\s*'恢复默认尺寸'/);
  assert.match(main, /resetPlaybackControlsSize\(\);/);
  assert.match(main, /label:\s*'桌宠设置中心…'/);
  assert.match(main, /ipcMain\.on\('desktop-controls:context-menu', onPlaybackControlsContextMenu\)/);
  assert.match(main, /ipcMain\.removeListener\('desktop-controls:context-menu', onPlaybackControlsContextMenu\)/);
  assert.match(read('controls-preload.cjs'), /contextMenu:\s*\(\) => ipcRenderer\.send\('desktop-controls:context-menu'\)/);
});

test('优化 4：迷你播放器首次拉伸提示、拖动高亮与设置文案同步', () => {
  const controls = read('controls.js');
  assert.match(controls, /const WHEEL_TIP_KEY = 'desktop-pet:controls-tip-v2';/);
  assert.match(controls, /拖动边角调大小 · 双击右下角复原 · 滚轮 ±5 秒/);
  assert.match(controls, /window\.addEventListener\('contextmenu'/);
  assert.match(controls, /api\.contextMenu\(\)/);
  assert.match(controls, /closest\('input, textarea'\)/);

  const css = read('controls.css');
  assert.match(css, /\.controls-stage\.is-resizing \.controls-pill \{[^}]*outline:\s*2px solid rgba\(147,\s*197,\s*253,\s*0\.92\)/);
  assert.match(css, /\.controls-stage\.is-resizing \.resize-grip \{[^}]*opacity:\s*1/);

  const managerHtml = read('manager.html');
  assert.match(managerHtml, /拖动迷你播放器任意边缘或右下角可自由拉伸窗口/);
  assert.match(managerHtml, /双击右下角或右键菜单可恢复默认尺寸/);
  assert.match(managerHtml, /实时 3D 形象/);
  const managerJs = read('manager.js');
  assert.match(managerJs, /不再回退 2D 图片/);
  const client = read('client.mjs');
  assert.ok(!client.includes('settingsSections.register'), 'Folia 设置页不再重复注册设置');
  assert.ok(read('controls.css').includes('reduce'), '设置中心与样式应保留减少动态效果说明');
});

test('优化 5：主进程高频定时器按需启停，不再无条件常驻', () => {
  const main = read('main.cjs');
  for (const fn of ['stopGazeTimer', 'stopRoamCheckTimer', 'stopPlaybackControlsPollTimer', 'syncAuxTimers']) {
    assert.match(main, new RegExp(`function ${fn}\\(`), `应存在 ${fn}`);
  }
  const start = main.indexOf('function syncAuxTimers()');
  assert.ok(start >= 0);
  const nextFn = main.indexOf('\n  function ', start + 10);
  const body = main.slice(start, nextFn > start ? nextFn : start + 4500);
  assert.match(body, /if \(shouldTrackGaze\(\)\) \{/);
  assert.match(body, /if \(!gazeTimer\) \{[\s\S]*gazeTimer = setInterval\(trackGaze, GAZE_MS\)/);
  assert.match(body, /const roamNeeded = Boolean\(/);
  assert.match(body, /config\.desktopRoam/);
  assert.match(body, /!restMode/);
  assert.match(body, /if \(!roamCheckTimer\) roamCheckTimer = setInterval\(maybeAutoRoam, 250\)/);
  assert.match(body, /const controlsNeeded = Boolean\(/);
  assert.match(body, /controlsMode !== 'always'/);
  assert.match(body, /playbackControlsReady/);
  assert.match(body, /if \(!playbackControlsPollTimer\) \{/);
  assert.match(body, /if \(disposed\) \{/);
  const syncCalls = main.split('syncAuxTimers();').length - 1;
  assert.ok(syncCalls >= 5, `应有多处触发 syncAuxTimers，实际 ${syncCalls}`);
});

test('优化 6：main.cjs 已拆出封面同步、设置中心 IPC 与右键菜单模块', () => {
  const main = read('main.cjs');
  assert.match(main, /const \{ createCoverSync \} = require\('\.\/main\/cover-sync\.cjs'\);/);
  assert.match(main, /const \{ createManagerIpcHandlers \} = require\('\.\/main\/manager-ipc\.cjs'\);/);
  assert.match(main, /const \{ buildPetContextMenuTemplate \} = require\('\.\/main\/context-menu\.cjs'\);/);
  assert.match(main, /coverSync = createCoverSync\(\{/);
  assert.match(main, /createManagerIpcHandlers\(\{/);

  const cover = require('../main/cover-sync.cjs');
  assert.equal(typeof cover.createCoverSync, 'function');
  assert.equal(typeof cover.PLAYBACK_COVER_RETRY_MS, 'number');
  const sync = cover.createCoverSync();
  for (const key of ['songKeyOfSnapshot', 'coverSongKeyOfSnapshot', 'resetPlaybackCover', 'ensurePlaybackCoverForSnapshot', 'pushPlaybackControlsCover', 'buildPetCoverPayload', 'pushPlaybackCoverToPet', 'syncPlaybackCover', 'resetPlaybackControlsCoverDedupe', 'resetPetCoverDedupe', 'getState']) {
    assert.equal(typeof sync[key], 'function', `coverSync 应提供 ${key}`);
  }

  const managerIpc = require('../main/manager-ipc.cjs');
  assert.equal(typeof managerIpc.createManagerIpcHandlers, 'function');
  const handlers = managerIpc.createManagerIpcHandlers({});
  for (const channel of ['manager:import-single', 'manager:copy-custom', 'manager:rename', 'manager:replace-single', 'manager:convert-to-states', 'manager:set-state-image', 'manager:clear-state', 'manager:delete-skin', 'manager:activate', 'manager:open-folder', 'manager:listening-report', 'manager:export-listening-report']) {
    assert.equal(typeof handlers[channel], 'function', `manager IPC 应提供 ${channel}`);
  }
  assert.equal(handlers['manager:copy-builtin'], undefined, '复制内置形象 IPC 应已移除');
  assert.equal(handlers['manager:list'], undefined, '基础设置读写应留在 main.cjs');

  const { buildPetContextMenuTemplate } = require('../main/context-menu.cjs');
  assert.equal(typeof buildPetContextMenuTemplate, 'function');
  // 拆分后调用方仍只构造模板，不直接创建 Menu。
  assert.ok(!/Menu\.buildFromTemplate/.test(read('main/context-menu.cjs')));
  assert.match(read('main/context-menu.cjs'), /return items;/);
});