'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const configLib = require('../lib/config.cjs');
const behavior = require('../pet3d/behavior-core.js');

test('M7 配置：称呼归一化与双击动作白名单', () => {
  assert.equal(configLib.normalizePetNickname('  阿明  '), '阿明');
  assert.equal(configLib.normalizePetNickname('a    b'), 'a b');
  assert.equal(configLib.normalizePetNickname('1234567890123456'), '123456789012');
  assert.equal(configLib.normalizePetNickname(null), '');
  assert.equal(configLib.normalizePetNickname('   '), '');

  assert.equal(configLib.normalizeDoubleClickAction('emote'), 'emote');
  assert.equal(configLib.normalizeDoubleClickAction('openFolia'), 'openFolia');
  assert.equal(configLib.normalizeDoubleClickAction('whatever'), 'openFolia');
  assert.equal(configLib.normalizeDoubleClickAction(undefined), 'openFolia');

  const cfg = configLib.sanitizeConfig({ petNickname: '  小 明 ', dragPhysics: true, doubleClickAction: 'emote' });
  assert.equal(cfg.petNickname, '小 明');
  assert.equal('dragPhysics' in cfg, false, '旧拖拽物理开关应自动丢弃');
  assert.equal(cfg.doubleClickAction, 'emote');

  const defaults = configLib.sanitizeConfig({});
  assert.equal(defaults.petNickname, '');
  assert.equal('dragPhysics' in defaults, false);
  assert.equal(defaults.doubleClickAction, 'openFolia');
});

test('M7 台词模板：{name} 自动替换，空缺时回退为“你”', () => {
  const named = behavior.formatBubbleText('今天也辛苦啦，{name}', '阿明');
  assert.ok(named.includes('阿明'));
  assert.ok(!named.includes('{name}'));
  const fallback = behavior.formatBubbleText('今天也辛苦啦，{name}', '');
  assert.ok(fallback.includes('你'));
  assert.ok(!fallback.includes('{name}'));
  const unknown = behavior.formatBubbleText('伸个懒腰～', '阿明');
  assert.equal(unknown, '伸个懒腰～');
});

test('M7 行为导演：支持注入与更新称呼，台词池已扩充', () => {
  assert.equal(typeof behavior.normalizeNickname, 'function');
  const director = behavior.createBehaviorDirector({ nickname: '阿明' });
  const state = director.getState();
  assert.equal(state.nickname, '阿明');
  const defs = behavior.ACTION_DEFS;
  assert.ok(defs.stretch.duration >= 3.6);
  assert.ok(defs.yawn.duration >= 3.0);
  assert.ok(defs.lookAround.duration >= 3.0);
  director.setNickname('小豆');
  assert.equal(director.getState().nickname, '小豆');
  assert.ok(Array.isArray(behavior.ACTIONS) && behavior.ACTIONS.length >= 14, '自主动作池应保持丰富');
  const stretchLines = defs.stretch.bubbles || [];
  assert.ok(stretchLines.length >= 4, '主要动作台词应扩充到 4 句以上');
});

test('M7 接线：自由摆放 / 休息模式 / 随机彩蛋 / 双眨眼均已接入，拖拽物理已移除', () => {
  const main = [read('main.cjs'), read('main/cover-sync.cjs'), read('main/manager-ipc.cjs'), read('main/context-menu.cjs')].join('\n');
  for (const token of [
    'setRestMode',
    'triggerRandomEmote',
    'desktop-pet:rest-end',
    '陪我歇会儿',
    '随机表情动作',
    'doubleClickAction',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少 ${token}`);
  }
  for (const forbidden of ['dragPhysics', '拖拽物理', 'startFall', 'stopFall', 'desktop-pet:land', 'floorY']) {
    assert.ok(!main.includes(forbidden), `main.cjs 不应再包含拖拽物理 / 下落逻辑：${forbidden}`);
  }
  const preload = read('preload.cjs');
  for (const token of ['onEmote', 'onRestEnd']) {
    assert.ok(preload.includes(token), `preload.cjs 缺少 ${token}`);
  }
  for (const forbidden of ['onDrop', 'onLand']) {
    assert.ok(!preload.includes(forbidden), `preload.cjs 不应再暴露下落 / 落地回调：${forbidden}`);
  }
  const pet = read('pet.js');
  for (const token of ['resting', 'lastEmoteAction', 'drag-end', 'is-dragging']) {
    assert.ok(pet.includes(token), `pet.js 缺少 ${token}`);
  }
  for (const forbidden of ['dragPhysics', 'setPetHeld', 'spawnLandDust', 'handleDrop', 'handleLand', 'is-falling', 'is-landing', 'is-held']) {
    assert.ok(!pet.includes(forbidden), `pet.js 不应再包含拎起 / 下落逻辑：${forbidden}`);
  }
  const behaviorSource = read('pet3d/behavior-core.js');
  assert.ok(behaviorSource.includes('{name}'), '台词模板应包含 {name}');
  const anim = read('pet3d/anim-core.js');
  assert.ok(anim.includes('setNickname'), 'anim-core 应透传称呼');
  assert.ok(/doubleBlink|blinkStreak|nextBlink/.test(anim), '应包含双眨眼逻辑');
  const html = read('manager.html');
  for (const key of ['petNickname', 'doubleClickAction']) {
    assert.ok(html.includes(`data-setting="${key}"`), `设置中心缺少 ${key}`);
  }
  assert.ok(!html.includes('data-setting="dragPhysics"'), '设置中心不应再出现拖拽物理开关');
});

test('拖动松手后自由停留在屏幕任意位置（不再拎起下落或边缘吸附）', () => {
  const main = [read('main.cjs'), read('main/cover-sync.cjs'), read('main/manager-ipc.cjs'), read('main/context-menu.cjs')].join('\n');
  const dragEndAt = main.indexOf('function dragEnd');
  assert.ok(dragEndAt > 0);
  const dragEndBlock = main.slice(dragEndAt, main.indexOf('// ---------- 形象资源', dragEndAt));
  assert.ok(/clampToDisplay\(win\.getBounds\(\)\)/.test(dragEndBlock), '松手位置只做屏幕范围夹取');
  assert.ok(dragEndBlock.includes('win.setBounds(clamped)'), '松手后应直接停在夹取后的位置');
  assert.ok(dragEndBlock.includes('config.position = { x: clamped.x, y: clamped.y }'), '应保存当前任意位置');
  for (const forbidden of ['startFall', 'floorY', 'minX', 'maxX', 'sendToPet', 'land']) {
    assert.ok(!dragEndBlock.includes(forbidden), `dragEnd 不应再下落 / 吸附 / 触发落地：${forbidden}`);
  }

  const css = read('pet.css');
  for (const forbidden of ['is-held', 'is-falling', 'is-landing', 'land-dust', 'pet-held-sway', 'pet-land-squash']) {
    assert.ok(!css.includes(forbidden), `pet.css 不应再包含拎起 / 下落样式：${forbidden}`);
  }

  const pet3d = read('pet3d/pet3d.js');
  assert.ok(!/setHeld|triggerLand|pose\.held/.test(pet3d), 'pet3d 不应再保留拎起 / 落地接口与姿态');
  for (const modelPath of ['pet3d/lulu-model.js']) {
    const model = read(modelPath);
    assert.ok(!/pose\.held|heldW|landSquash|\bheld\b/.test(model), `${modelPath} 不应再保留拎起 / 落地姿态项`);
  }
});

test('按住拖动时窗口尺寸保持不变（修复 useContentSize 叠加变大）', () => {
  const main = [read('main.cjs'), read('main/cover-sync.cjs'), read('main/manager-ipc.cjs'), read('main/context-menu.cjs')].join('\n');
  assert.ok(!/useContentSize:\s*true/.test(main), '透明桌宠/歌词窗口不能使用 useContentSize，否则 setBounds 会按内容区反复撑大外框');

  const clampStart = main.indexOf('function clampToDisplay');
  assert.ok(clampStart > 0);
  const clampBlock = main.slice(clampStart, clampStart + 420);
  assert.ok(/const width = clampSize\(config\.size\)/.test(clampBlock), '窗口尺寸应由配置决定，不能沿用可能已膨胀的 bounds');

  const dragStartAt = main.indexOf('function dragStart');
  const dragMoveAt = main.indexOf('function dragMove');
  const dragEndAt = main.indexOf('function dragEnd');
  assert.ok(dragStartAt > 0 && dragMoveAt > dragStartAt && dragEndAt > dragMoveAt);
  const dragMoveBlock = main.slice(dragMoveAt, dragEndAt);
  assert.ok(!/win\.getBounds\(\)/.test(dragMoveBlock), 'dragMove 不应读取当前窗口尺寸作为 setBounds 入参');
  assert.ok(/dragState\.size/.test(dragMoveBlock), 'dragMove 应使用 dragStart 记录的固定尺寸');
});