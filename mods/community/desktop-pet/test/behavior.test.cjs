'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const behavior = require('../pet3d/behavior-core.js');
const anim = require('../pet3d/anim-core.js');

const idle = () => 0.5;

function advance(core, from, to, step = 0.05) {
  let pose = null;
  for (let t = from; t <= to + 1e-9; t += step) {
    pose = core.update(step, t);
  }
  return pose;
}

test('行为导演在未开启 autonomous 时完全不自动触发动作（旧路径不受影响）', () => {
  const director = behavior.createBehaviorDirector({ rng: idle, autonomy: false });
  let sawAction = false;
  for (let i = 0; i < 1200; i += 1) {
    const result = director.update(0.05, i * 0.05, { visual: 'idle', gazeX: 0, gazeY: 0 });
    if (result.action) sawAction = true;
  }
  assert.equal(sawAction, false);
  const state = director.getState();
  assert.equal(state.autonomy, false);
  assert.equal(state.actionsStarted, 0);
});

test('开启 autonomous 后空闲会自己开始完整动作，动作有持续时间并返回曲线', () => {
  const director = behavior.createBehaviorDirector({ rng: idle, autonomy: true });
  let firstAction = null;
  let lastAction = null;
  for (let i = 0; i < 400; i += 1) {
    const result = director.update(0.05, 3 + i * 0.05, { visual: 'idle' });
    if (result.action) {
      if (!firstAction) firstAction = { ...result.action, at: 3 + i * 0.05 };
      lastAction = result.action;
    }
  }
  assert.ok(firstAction, '空闲几秒后应开始一次自主行为');
  assert.ok(firstAction.duration >= 1, '动作应有完整持续时间');
  assert.ok(lastAction && lastAction.serial >= firstAction.serial);
  assert.ok(firstAction.curves && firstAction.curves.face, '动作应带可叠加的姿态曲线');
  const state = director.getState();
  assert.ok(state.actionsStarted >= 1);
  assert.ok(state.recent.length >= 1);
});

test('听歌时也会自己开始完整动作，视觉保持 play 且不打断当前动作', () => {
  const director = behavior.createBehaviorDirector({ rng: idle, autonomy: true });
  director.syncVisual('play', 0);
  let firstAction = null;
  for (let i = 0; i < 320; i += 1) {
    const result = director.update(0.05, i * 0.05, { visual: 'play' });
    if (result.action) {
      firstAction = { ...result.action, at: i * 0.05 };
      break;
    }
  }
  assert.ok(firstAction, '听歌几秒后也应开始自主行为');
  assert.equal(director.getState().visual, 'play');
  assert.ok(firstAction.duration >= 1, '听歌时的自主动作也应有完整持续时间');
  const playTrigger = behavior.createBehaviorDirector({ rng: idle, autonomy: true });
  playTrigger.syncVisual('play', 0);
  assert.equal(playTrigger.triggerAction('stretch', 0.5, { forced: false }), true, '听歌时允许非强制触发');
});

test('待机切听歌保留当前动作，切到暂停休息才清理，醒来后会重新安排', () => {
  const director = behavior.createBehaviorDirector({ rng: idle, autonomy: true });
  let action = null;
  let actionTime = null;
  for (let i = 0; i < 300; i += 1) {
    const result = director.update(0.05, 2 + i * 0.05, { visual: 'idle' });
    if (result.action) {
      action = result.action;
      actionTime = 2 + i * 0.05;
      break;
    }
  }
  assert.ok(action, '待机时应先开始自主行为');
  const whilePlaying = director.update(0.05, actionTime + 0.05, { visual: 'play' });
  assert.equal(whilePlaying.action && whilePlaying.action.name, action.name, '切到听歌时当前动作应继续');
  assert.equal(director.getState().visual, 'play');

  const sleepAt = actionTime + 0.1;
  director.syncVisual('sleep', sleepAt);
  const sleeping = director.update(0.05, sleepAt + 0.05, { visual: 'sleep' });
  assert.equal(sleeping.action, null, '暂停休息时才清理当前动作');
  let actionWhileSleep = false;
  for (let i = 0; i < 300; i += 1) {
    const result = director.update(0.05, sleepAt + 0.1 + i * 0.05, { visual: 'sleep' });
    if (result.action) actionWhileSleep = true;
  }
  assert.equal(actionWhileSleep, false, '暂停睡觉时不应触发自主行为');

  const wakeAt = sleepAt + 16;
  director.syncVisual('play', wakeAt);
  let restarted = false;
  for (let i = 0; i < 300; i += 1) {
    const result = director.update(0.05, wakeAt + i * 0.05, { visual: 'play' });
    if (result.action) {
      restarted = true;
      break;
    }
  }
  assert.equal(restarted, true, '从休息醒来回到听歌后应重新安排自主行为');
});

test('手动互动动作 eat / bath 可强制触发；reduced-motion 自动行为避开幅度大的动作', () => {
  const director = behavior.createBehaviorDirector({ rng: idle, autonomy: true, reducedMotion: true });
  assert.equal(director.triggerAction('eat', 1, { forced: true }), true);
  let sawEat = false;
  for (let i = 0; i < 80; i += 1) {
    const result = director.update(0.05, 1 + i * 0.05);
    if (result.action && result.action.name === 'eat') sawEat = true;
  }
  assert.equal(sawEat, true);
  assert.equal(director.triggerAction('bath', 10, { forced: true }), true);
  const bathPose = director.update(0.05, 10.2);
  assert.equal(bathPose.action && bathPose.action.name, 'bath');
  assert.equal(bathPose.action.reduced, true);

  const reducedDirector = behavior.createBehaviorDirector({ rng: idle, autonomy: true, reducedMotion: true });
  let allReducedOk = true;
  for (let i = 0; i < 2000; i += 1) {
    const result = reducedDirector.update(0.05, i * 0.05, { visual: 'idle' });
    if (result.action && !behavior.ACTION_DEFS[result.action.name].reducedOk) allReducedOk = false;
  }
  assert.equal(allReducedOk, true, 'reduced-motion 下自动动作应只挑选温和动作');
});

test('动作曲线在 reduced 下幅度更小；伸懒腰会举手，泡澡会闭眼', () => {
  const stretch = behavior.computeActionCurves('stretch', 0.45);
  const stretchReduced = behavior.computeActionCurves('stretch', 0.45, { reduced: true });
  assert.ok(stretch.arms.rzR > 1.2 && stretch.arms.rzL < -1.2, '伸懒腰应明显举起双臂');
  assert.ok(Math.abs(stretchReduced.arms.rzR) < Math.abs(stretch.arms.rzR), 'reduced 应降低动作幅度');
  const bath = behavior.computeActionCurves('bath', 0.4);
  assert.ok(bath.face.eyeOpen < 0.4, '泡澡应眯起眼睛');
});

test('自主行为气泡事件受冷却和概率约束，只在动作定义允许时产生', () => {
  const director = behavior.createBehaviorDirector({ rng: idle, autonomy: true });
  // rng=0.5：首次冒泡时间 25+0.5*15=32.5 秒；stretch 带 bubble:true 且 rng 0.5 < 0.8
  assert.equal(director.triggerAction('stretch', 81, { forced: false }), true);
  const first = director.update(0.05, 81.05);
  assert.ok(first.event && first.event.type === 'bubble', '到时间后应产生一次气泡事件');
  assert.ok(first.event.text && first.event.text.length > 0);
  const second = director.update(0.05, 81.1);
  assert.equal(second.event, null, '气泡事件只消费一次');
  // 冷却期内不会再冒泡
  assert.equal(director.triggerAction('daydream', 90, { forced: true }), true);
  const later = director.update(0.05, 90.05);
  assert.equal(later.event, null);
});

test('anim-core：噜噜待机与听歌都会自主活动，听歌保留摇摆权重，开心可打断，手动动作可强制播放', () => {
  const core = anim.createAnimCore({ rng: idle, autonomy: true });
  core.setVisual('idle');
  let sawAction = false;
  let pose = null;
  for (let i = 0; i < 200; i += 1) {
    pose = core.update(0.05, 1 + i * 0.05);
    if (pose.action) {
      sawAction = true;
      break;
    }
  }
  assert.equal(sawAction, true, '噜噜空闲时应开始自主行为');
  assert.ok(pose.action.curves, '动作应附带姿态曲线');
  core.triggerHappy(pose.time);
  const afterHappy = core.update(0.02, pose.time + 0.03);
  assert.equal(afterHappy.action, null, '点击开心应打断当前自主动作');

  core.setVisual('play');
  let playAction = null;
  let playPose = null;
  for (let i = 0; i < 300; i += 1) {
    const next = core.update(0.05, pose.time + 0.1 + i * 0.05);
    if (next.action) {
      playAction = next.action;
      playPose = next;
      break;
    }
  }
  assert.ok(playAction, '听歌时也应有自主行为');
  assert.ok(playPose.weights.play > 0.9, '听歌时播放摇摆权重应保持');
  core.setVisual('sleep');
  const sleeping = advance(core, pose.time + 16, pose.time + 18);
  assert.equal(sleeping.action, null, '暂停休息时清理动作');
  core.setVisual('idle');
  assert.equal(core.triggerAction('eat'), true, '手动喂橘子应可强制播放');
  const eating = core.update(0.05, pose.time + 18.1);
  assert.equal(eating.action && eating.action.name, 'eat');

  const plain = anim.createAnimCore({ rng: idle });
  plain.setVisual('idle');
  let plainAction = false;
  for (let i = 0; i < 400; i += 1) {
    const next = plain.update(0.05, i * 0.05);
    if (next.action) plainAction = true;
  }
  assert.equal(plainAction, false, '未开启 autonomy 时不应有自主行为');
});

test('行为与渲染源码接入：行为模块顺序、气泡回调、互动与散步入口、样式', () => {
  const fs = require('node:fs');
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'pet.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'pet.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'pet.css'), 'utf8');
  const pet3d = fs.readFileSync(path.join(root, 'pet3d/pet3d.js'), 'utf8');
  const animCore = fs.readFileSync(path.join(root, 'pet3d/anim-core.js'), 'utf8');
  const behaviorCore = fs.readFileSync(path.join(root, 'pet3d/behavior-core.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.cjs'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'main.cjs'), 'utf8');
  assert.ok(main.includes('function canRoam') && main.includes('function maybeAutoRoam'), '应保留散步入口与周期调度');
  assert.ok(!main.includes("visualState(snapshot) !== 'idle'"), '散步不应再限制为仅未播放时触发（v0.9.8 起播放 / 暂停均可）');
  assert.ok(!main.includes("snapshot.state !== 'idle'"), '不能直接比较原始 snapshot.state（stopped 会导致永不散步）');
  assert.ok(main.includes('roamLib.planRoam(') && main.includes('ROAM.REST_DURATION_MS'), '散步应使用独立模块的固定动停节拍');
  assert.ok(html.includes('<script src="pet3d/behavior-core.js"></script>'));
  assert.ok(html.indexOf('pet3d/behavior-core.js') < html.indexOf('pet3d/anim-core.js'), '行为导演需先于 anim-core 引入');
  assert.ok(html.includes('id="bathBubbles"') && html.includes('class="bath-bubbles"'));
  assert.ok(animCore.includes('Pet3DBehavior') && animCore.includes("require('./behavior-core.js')"));
  assert.ok(pet3d.includes('onBubble') && pet3d.includes('triggerAction') && pet3d.includes('lastEvent'));
  assert.ok(js.includes('handleAutonomousBubble') && js.includes("showBubble(value, 4400, 'pet')"));
  assert.ok(js.includes("state.lastVisual === 'sleep'") && js.includes('state.resting') && !js.includes('care.reminder') && !js.includes("snapshot.state === 'playing' || state.lastVisual !== 'idle'"), '听歌时也允许自主行为冒泡，仅睡眠、休息或短时气泡让路');
  assert.ok(behaviorCore.includes("visual !== 'sleep'"), '行为导演应在待机和听歌时都放行自主行为');
  assert.ok(animCore.includes('听歌时动作叠加在播放摇摆上'), 'anim-core 应说明听歌时保留摇摆并叠加动作');
  assert.ok(js.includes("kind === 'pat'") && js.includes("kind === 'orange'") && js.includes("kind === 'bath'"));
  assert.ok(js.includes("state.pet3d.triggerAction('eat')") && js.includes("state.pet3d.triggerAction('bath')"));
  assert.ok(js.includes('is-roaming') && js.includes('is-bathing'));
  assert.ok(css.includes('.bubble[data-kind=\'pet\']') && css.includes('.bath-bubbles') && css.includes('.stage.is-roaming'));
  assert.ok(preload.includes("ipcRenderer.on('desktop-pet:interaction'"));
});