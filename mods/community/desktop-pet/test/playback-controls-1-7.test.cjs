'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('迷你播放器保留 1–7 项核心能力，并移除今日已听、切歌提示与里程碑', () => {
  const html = read('controls.html');
  for (const token of [
    'id="loopBtn"',
    'id="beatBars"',
    'id="timeLabel"',
    'role="button" tabindex="0"',
    'class="cover-slot"',
    'data-action="loop-next"',
  ]) {
    assert.ok(html.includes(token), `controls.html 缺少 ${token}`);
  }
  const coverTag = (html.match(/<button[^>]*data-action="focus"[^>]*>/) || [''])[0];
  const timeTag = (html.match(/<span[^>]*id="timeLabel"[^>]*>/) || [''])[0];
  assert.ok(coverTag && !/\btitle=/.test(coverTag), '封面按钮不应保留原生 title，避免与统一提示重叠');
  assert.ok(timeTag && !/\btitle=/.test(timeTag), '时长标签不应保留原生 title，避免与统一提示重叠');
  assert.ok(coverTag.includes('aria-description='), '封面按钮应通过 aria-description 说明单击 / 双击');
  assert.ok(timeTag.includes('aria-description='), '时长标签应通过 aria-description 说明点击 / 滚轮用法');
  const beatBlock = (html.match(/<span id="beatBars"[\s\S]*?<\/span>/) || [''])[0];
  assert.equal((beatBlock.match(/<i><\/i>/g) || []).length, 96, '底部节拍频谱带应有 96 根细柱');
  assert.ok(html.indexOf('id="beatBars"') > html.indexOf('class="transport-row"'), '节拍小柱应放到整个播放器底部');
  for (const removed of ['milestoneRing', 'todayHint', 'trackNotice']) {
    assert.ok(!html.includes(removed), `controls.html 不应再包含已移除节点 ${removed}`);
  }

  const css = read('controls.css');
  for (const token of [
    '--cover-color',
    '.controls-pill::after',
    '.control-btn-loop',
    '.is-loop-one',
    '.beat-bars',
    '--bar-scale',
    '.track-artist.is-lyric',
    '@keyframes cover-spin',
    "data-playing='true'",
    'prefers-reduced-motion',
  ]) {
    assert.ok(css.includes(token), `controls.css 缺少 ${token}`);
  }
  for (const removed of ['.milestone-ring', '.today-hint', '.track-notice']) {
    assert.ok(!css.includes(removed), `controls.css 不应再包含已移除样式 ${removed}`);
  }
  const beatRule = (css.match(/(^|\n)\.beat-bars\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(beatRule.includes('position: absolute'), '节拍频谱带应绝对定位在播放器底部');
  assert.ok(beatRule.includes('height: clamp(5px, calc(100vh - 88px), 172px)'), '底部频谱带默认 5px，随窗口拉高最多长到 172px');
  assert.ok(beatRule.includes('justify-content: space-between'), '96 根细柱应均匀铺满底部');
  const beatBarRule = (css.match(/(^|\n)\.beat-bars i\s*\{([^}]*)\}/) || [])[2] || '';
  assert.ok(beatBarRule.includes('flex: 1 1 0') && beatBarRule.includes('min-width: 1px'), '每根细柱应随宽度自适应密排');

  const js = read('controls.js');
  for (const token of [
    'TIME_MODES',
    'TIME_MODE_STORAGE_KEY',
    'WHEEL_TIP_KEY',
    'WHEEL_TIP_TEXT',
    'BEAT_WAVE_SPEED',
    'beatPhase',
    'maybeShowWheelTip',
    'COVER_REACTIONS',
    'cycleTimeMode',
    'seekRelative',
    'handleSliderWheel',
    'extractCoverAccent',
    'applyCoverAccent',
    'inlineLyricText',
    'triggerCoverReaction',
    'updateBeat',
    'syncBeatBars',
    'sendAction(\'pet-react\'',
    'onBeat',
    'aria-valuetext',
    'COVER_SINGLE_CLICK_DELAY',
    'updateLoopButton',
    'loopMode',
    "if (action === 'loop-next') {",
    'const waveA =',
    'const waveB =',
    'const waveC =',
  ]) {
    assert.ok(js.includes(token), `controls.js 缺少 ${token}`);
  }
  for (const removed of ['showTodayHint', 'hideTodayHint', 'showTrackNotice', 'syncMilestoneRing', 'celebrateMilestone', 'onMilestone', 'milestoneRing', 'todayHint', 'trackNotice']) {
    assert.ok(!js.includes(removed), `controls.js 仍残留已移除能力 ${removed}`);
  }
  assert.ok(js.includes('toastTextEl.textContent = text;'), 'toast 必须写入提示文案');
  const preload = read('controls-preload.cjs');
  for (const token of ['desktop-controls:beat', 'onBeat']) {
    assert.ok(preload.includes(token), `controls-preload.cjs 缺少 ${token}`);
  }
  assert.ok(!preload.includes('onMilestone') && !preload.includes('desktop-controls:milestone'), 'preload 不应再暴露里程碑订阅');
});

test('迷你播放器新能力接线：播放模式、全屏自动隐藏与设置收口', () => {
  const main = read('main.cjs');
  for (const token of [
    'PLAYBACK_CONTROLS_BEAT_MS = 60',
    'PET_REACTION_KINDS',
    "PLAYBACK_ACTIONS = ['previous', 'next', 'toggle', 'play', 'pause', 'shuffle', 'loop-next', 'seek', 'like', 'volume', 'mute']",
    'const LOOP_MODES = [\'off\', \'all\', \'one\'];',
    'function playbackLoopLabel',
    'function triggerPetReaction',
    'startPlaybackControlsBeatLoop',
    'stopPlaybackControlsBeatLoop',
    'pushPlaybackControlsBeat',
    "api.rpc.handle('playback-loop-sync'",
    "case 'playback-loop'",
    'playbackControlsFullscreenHidden',
    'function attachFoliaWindowFullscreen',
    'function detachFoliaWindowFullscreen',
    'function syncFoliaFullscreen',
    'function initFullscreenWatch',
    'function disposeFullscreenWatch',
    'nativeFullscreenWindows',
    "target.on('enter-full-screen'",
    "target.on('leave-full-screen'",
    "target.webContents.on('enter-html-full-screen'",
    "target.webContents.on('leave-html-full-screen'",
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少 ${token}`);
  }
  for (const removed of ['listeningMilestoneTracker', 'function updateListeningMilestones', 'function todayListeningSummary', 'function currentListeningSessionMs', 'weatherLib', 'weatherLink']) {
    assert.ok(!main.includes(removed), `main.cjs 仍残留已移除能力 ${removed}`);
  }
  const showStart = main.indexOf('function showPlaybackControls()');
  assert.ok(showStart > 0 && main.slice(showStart, showStart + 260).includes('playbackControlsFullscreenHidden'), '全屏时 showPlaybackControls 必须直接返回');
  const visStart = main.indexOf('function updatePlaybackControlsVisibility(');
  assert.ok(visStart > 0 && main.slice(visStart, visStart + 700).includes('playbackControlsFullscreenHidden'), '全屏时可见性更新应保持隐藏');
  const hideStart = main.indexOf('function syncFoliaFullscreen()');
  const hideBody = main.slice(hideStart, hideStart + 900);
  assert.ok(hideBody.includes('nativeFullscreenWindows.has(target)') && hideBody.includes('htmlFullscreenWindows.has(target)'), '全屏状态应依据 enter/leave 事件维护的窗口集合');
  assert.ok(!hideBody.includes('target.isFullScreen()'), '事件派发瞬间 isFullScreen() 可能仍是旧值，syncFoliaFullscreen 不得读取它');
  assert.ok(hideBody.includes('hidePlaybackControls({ immediate: true })'), '进入全屏应立即隐藏迷你播放器');
  assert.ok(hideBody.includes('updatePlaybackControlsVisibility(true)'), '退出全屏应恢复迷你播放器可见性');

  const pet = read('pet.js');
  for (const token of ['COVER_REACTIONS', 'triggerCoverReactionUi', "kind === 'reaction'", 'function showBubble(text, duration = 0, kind = \'lyric\')']) {
    assert.ok(pet.includes(token), `pet.js 缺少 ${token}`);
  }
  for (const removed of ['showMilestoneLine', "kind === 'milestone'", 'weatherLink', 'allowedOutfitPool']) {
    assert.ok(!pet.includes(removed), `pet.js 仍残留已移除能力 ${removed}`);
  }

  const manager = read('manager.html');
  assert.ok(!manager.includes('data-setting="listeningMilestones"'), '设置中心不应再有听歌里程碑开关');
  assert.ok(!manager.includes('data-setting="weatherLink"'), '设置中心不应再有天气联动开关');
  assert.ok(manager.includes('全屏'), '设置中心应说明全屏自动隐藏');
  const client = read('client.mjs');
  for (const token of ["folium.events.on('playback.loopModeChanged'", "act === 'loop-next'", "id: 'pet-playback-loop'", 'playback.setLoopMode']) {
    assert.ok(client.includes(token), `client.mjs 缺少 ${token}`);
  }
  assert.ok(!client.includes('listeningMilestones') && !client.includes('weatherLink'), 'client.mjs 不应再残留已移除配置');
  assert.ok(!client.includes('settingsSections.register'), 'Folia 设置页已移除');

  const manifest = JSON.parse(read('mod.json'));
  assert.ok(manifest.description.length <= 600, `mod.json 简介超过 600 字上限：${manifest.description.length}`);
  for (const token of ['27 项配置', '旋转取色封面', '单行歌词兜底', '节拍频谱', '滚轮 ±5 秒', '双击封面彩蛋', '顺序·列表循环·单曲循环', '全屏时自动隐藏']) {
    assert.ok(manifest.description.includes(token), `mod.json 简介缺少新功能说明：${token}`);
  }
  for (const removed of ['天气', '里程碑', '今日已听', '切歌提示', '番茄钟', '喝水提醒', '久坐提醒']) {
    assert.ok(!manifest.description.includes(removed), `mod.json 不应出现已移除功能：${removed}`);
  }
});