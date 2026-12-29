'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ROAM, modeForMove, specForMode, planRoam } = require('../lib/roam.cjs');

const workArea = { x: 0, y: 0, width: 1920, height: 1040 };

test('固定动停节拍参数：先停 8 秒，动 2 秒约 90px，再停 20 秒，打断恢复停 5 秒', () => {
  assert.equal(ROAM.INITIAL_DELAY_MS, 8000);
  assert.equal(ROAM.MOVE_DURATION_MS, 2000);
  assert.equal(ROAM.REST_DURATION_MS, 20000);
  assert.equal(ROAM.RESUME_DELAY_MS, 5000);
  assert.equal(ROAM.SPEED_PX_PER_SEC, 45);
});

test('屏幕中央按方向移动固定 90px，方向左右交替', () => {
  const right = planRoam({ boundsX: 600, size: 100, workArea, direction: 1 });
  assert.ok(right);
  assert.equal(right.direction, 1);
  assert.equal(right.nextDirection, -1);
  assert.equal(right.startX, 600);
  assert.equal(right.targetX, 690);
  assert.equal(right.distance, 90);
  assert.equal(right.durationMs, 2000);

  const left = planRoam({ boundsX: 600, size: 100, workArea, direction: -1 });
  assert.ok(left);
  assert.equal(left.direction, -1);
  assert.equal(left.nextDirection, 1);
  assert.equal(left.targetX, 510);
});

test('靠近右边缘时按剩余空间缩短距离，不越过工作区边界，下一次自动反向', () => {
  const maxX = workArea.width - 100 - ROAM.EDGE_PAD;
  const plan = planRoam({ boundsX: maxX - 20, size: 100, workArea, direction: 1 });
  assert.ok(plan);
  assert.equal(plan.direction, 1);
  assert.equal(plan.nextDirection, -1);
  assert.equal(plan.distance, 20);
  assert.equal(plan.targetX, maxX);
  assert.ok(plan.targetX + 100 <= workArea.width);
});

test('贴在左边缘仍想向左时反向向右，不原地卡住', () => {
  const minX = ROAM.EDGE_PAD;
  const plan = planRoam({ boundsX: minX, size: 100, workArea, direction: -1 });
  assert.ok(plan);
  assert.equal(plan.direction, 1);
  assert.equal(plan.nextDirection, -1);
  assert.equal(plan.targetX, minX + 90);
});

test('工作区过窄或位置无效时不启动散步', () => {
  assert.equal(planRoam({ boundsX: 0, size: 100, workArea: { x: 0, y: 0, width: 120, height: 800 }, direction: 1 }), null);
  assert.equal(planRoam({ boundsX: NaN, size: 100, workArea, direction: 1 }), null);
  assert.equal(planRoam({ boundsX: 0, size: 100, workArea: null, direction: 1 }), null);
});

test('主进程接入固定节拍：播放 / 暂停 / 未播放都允许触发，不再随机小跑', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const main = fs.readFileSync(path.resolve(__dirname, '..', 'main.cjs'), 'utf8');
  assert.ok(main.includes("require('./lib/roam.cjs')"), '主进程应使用独立的散步模块');
  assert.ok(main.includes('roamLib.planRoam('), '主进程应通过 planRoam 计算移动');
  assert.ok(!main.includes("visualState(snapshot) !== 'idle'"), '散步不应再限制为仅未播放时触发');
  assert.ok(!main.includes("mode: 'run'"), '不再有随机小跑模式');
  assert.ok(!/Math\.random\(\)\s*\*\s*26000/.test(main), '首轮不应再随机等待 26～52 秒');
  assert.ok(main.includes('ROAM.REST_DURATION_MS'), '移动结束后应使用固定静止时长');
  assert.ok(main.includes('ROAM.RESUME_DELAY_MS'), '被打断恢复后应先静止 5 秒');
});

test('阶段一步态核心：移动中提示暂停睡眠并输出步态相位，结束后恢复睡眠权重', () => {
  const animCore = require('../pet3d/anim-core.js');
  const core = animCore.createAnimCore({ rng: () => 0.5, autonomy: true, visual: 'sleep', now: 0 });
  let pose = core.update(1 / 60, 1 / 60);
  assert.ok(pose.weights.sleep > 0.9, '初始应是睡眠权重');

  core.setRoam({ active: true, direction: -1, mode: 'walk', durationMs: 2000, startedAt: 0, speed: 45, elapsedMs: 0 });
  let t = 1 / 60;
  for (let i = 0; i < 12; i += 1) {
    t += 1 / 60;
    pose = core.update(1 / 60, t);
  }
  assert.ok(pose.roam.blend > 0.6, '移动开始后步态权重应平滑升高');
  assert.ok(pose.roam.phase > 0, '步态相位应随移动推进');
  assert.equal(pose.roam.direction, -1);
  assert.ok(Math.abs(pose.roam.stepHz - 2) < 0.01, '45px/s 按 22.5px 一步约 0.5 秒一步');
  assert.ok(pose.weights.sleep < 0.4, '移动中应压低睡眠权重');
  assert.ok(pose.weights.idle > 0.6, '压低的睡眠权重应转给待机以显示清醒步态');
  assert.equal(core.triggerAction('hop'), false, '移动中不应再触发互动 / 自主动作');

  core.setRoam({ active: false, direction: -1, mode: 'walk', durationMs: 2000, startedAt: 0, speed: 45, elapsedMs: 0 });
  for (let i = 0; i < 60; i += 1) {
    t += 1 / 60;
    pose = core.update(1 / 60, t);
  }
  assert.ok(pose.roam.blend < 0.02, '停止后步态权重应回到 0');
  assert.equal(pose.roam.direction, -1, '淡出回正期间应保持离开前的方向，避免朝反方向甩一下');
  assert.ok(pose.weights.sleep > 0.9, '停止后应恢复暂停睡眠权重');
});

test('阶段一步态核心：移动开始时中断正在播放的自主动作并抑制微动作', () => {
  const animCore = require('../pet3d/anim-core.js');
  const core = animCore.createAnimCore({ rng: () => 0.5, autonomy: true, visual: 'idle', now: 0 });
  assert.equal(core.triggerAction('hop'), true);
  let t = 1 / 60;
  let pose = core.update(1 / 60, t);
  assert.ok(pose.action && pose.action.active, '应能触发待机动作');
  core.setRoam({ active: true, direction: 1, mode: 'walk', durationMs: 2000, startedAt: 0, speed: 45, elapsedMs: 0 });
  for (let i = 0; i < 6; i += 1) {
    t += 1 / 60;
    pose = core.update(1 / 60, t);
  }
  assert.equal(pose.action, null, '移动中不应保留自主动作');
  assert.equal(pose.micro, null, '移动中不应叠加随机微动作');
});

test('阶段一接线：2D 弹跳 / 尘土与 3D 步态参数贯通，版本为当前发布版本', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (name) => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
  const main = read('main.cjs');
  const petJs = read('pet.js');
  const petCss = read('pet.css');
  const petHtml = read('pet.html');
  const lulu = read('pet3d/lulu-model.js');
  const pet3d = read('pet3d/pet3d.js');
  const mod = JSON.parse(read('mod.json'));

  assert.equal(mod.version, '0.9.12', '版本号为当前发布版本');
  assert.ok(main.includes('durationMs: roamState.duration') && main.includes('startedAt: roamState.startAt'), '主进程应广播步态时长与起始时间');
  assert.ok(main.includes('speed=${speed.toFixed(1)}'), '散步日志应记录实际速度');
  assert.ok(petJs.includes('function roamFor3D') && petJs.includes('elapsedMs'), '渲染层应把步态信息转发给 3D');
  assert.ok(petJs.includes('--roam-step') && petJs.includes('roamDust') && petJs.includes('displayAssetState'), '2D 应同步步点、尘土与暂停图覆盖');
  assert.ok(petHtml.includes('id="roamDust"'), '页面应包含尘土容器');
  assert.ok(petCss.includes('@keyframes pet-walk-bounce-right') && petCss.includes('@keyframes roam-dust-puff'), '2D 应有弹跳与尘土动画');
  assert.ok(!petCss.includes('pet-roam-sway-right'), '3D 移动时不应再叠加 CSS 摇摆');
  assert.ok(pet3d.includes('anim.setRoam(nextState.roam)') && pet3d.includes('roam: pose && pose.roam'), 'pet3d 应转发并暴露步态调试');
  for (const [name, src] of [['lulu', lulu]]) {
    assert.ok(src.includes('roamW') && src.includes('gaitStride') && src.includes('gaitSin'), `${name} 模型应叠加交替迈步与摆臂`);
    assert.ok(src.includes('roamDir * 0.95'), `${name} 模型应向移动方向转成 3/4 侧面`);
  }
});

test('阶段二固定序列：走 3 次后第 4 次小跑（1.5 秒约 120px，80px/s），不随机', () => {
  assert.equal(ROAM.JOG_EVERY, 4);
  assert.equal(ROAM.JOG_DURATION_MS, 1500);
  assert.equal(ROAM.JOG_SPEED_PX_PER_SEC, 80);
  assert.equal(modeForMove(0), 'walk');
  assert.equal(modeForMove(1), 'walk');
  assert.equal(modeForMove(2), 'walk');
  assert.equal(modeForMove(3), 'jog');
  assert.equal(modeForMove(4), 'walk');
  assert.deepEqual(specForMode('walk'), { mode: 'walk', durationMs: 2000, speedPxPerSec: 45 });
  assert.deepEqual(specForMode('jog'), { mode: 'jog', durationMs: 1500, speedPxPerSec: 80 });

  const right = planRoam({ boundsX: 600, size: 100, workArea, direction: 1, mode: 'jog' });
  assert.ok(right);
  assert.equal(right.mode, 'jog');
  assert.equal(right.direction, 1);
  assert.equal(right.targetX, 720);
  assert.equal(right.distance, 120);
  assert.equal(right.durationMs, 1500);

  const left = planRoam({ boundsX: 600, size: 100, workArea, direction: -1, mode: 'jog' });
  assert.ok(left);
  assert.equal(left.mode, 'jog');
  assert.equal(left.targetX, 480);

  const maxX = workArea.width - 100 - ROAM.EDGE_PAD;
  const edge = planRoam({ boundsX: maxX - 30, size: 100, workArea, direction: 1, mode: 'jog' });
  assert.ok(edge);
  assert.equal(edge.mode, 'jog');
  assert.equal(edge.distance, 30);
  assert.equal(edge.durationMs, 1500);
  assert.equal(edge.targetX, maxX);
});

test('阶段二接线：主进程按完成次数推进固定序列，打断不计数', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const main = fs.readFileSync(path.resolve(__dirname, '..', 'main.cjs'), 'utf8');
  assert.ok(main.includes('let roamCompletedWalks = 0;'), '主进程应记录已完成走路次数');
  assert.ok(main.includes('const mode = roamLib.modeForMove(roamCompletedWalks);'), '每次移动模式由固定序列决定');
  assert.ok(main.includes('mode: plan.mode || \'walk\','), '移动状态应记录走路 / 小跑模式');
  assert.ok(main.includes('mode=${plan.mode || \'walk\'}'), '开始日志应记录模式');
  assert.ok(main.includes("if (finished.mode === 'jog') roamCompletedWalks = 0;"), '小跑完成后重置计数');
  assert.ok(main.includes('roamCompletedWalks = (roamCompletedWalks + 1) % roamLib.ROAM.JOG_EVERY;'), '走路完成后推进计数');
  assert.ok(main.includes('mode=${finished.mode} next=${nextMode}'), '结束日志应记录本次与下一次模式');
  assert.ok(!/Math\.random/.test(main.slice(main.indexOf('function startRoam'), main.indexOf('function maybeAutoRoam'))), '散步模式选择不应使用随机数');
});

test('阶段二步态核心：小跑步频高于走路，淡出期间保持小跑模式', () => {
  const animCore = require('../pet3d/anim-core.js');
  const core = animCore.createAnimCore({ rng: () => 0.5, autonomy: true, visual: 'idle', now: 0 });
  core.setRoam({ active: true, direction: 1, mode: 'jog', durationMs: 1500, startedAt: 0, speed: 80, elapsedMs: 0 });
  let t = 0;
  let pose = null;
  for (let i = 0; i < 12; i += 1) {
    t += 1 / 60;
    pose = core.update(1 / 60, t);
  }
  assert.equal(pose.roam.mode, 'jog');
  assert.ok(pose.roam.stepHz > 3.3 && pose.roam.stepHz <= 3.58, '80px/s 小跑步频约 3.56 步/秒');
  assert.ok(pose.roam.phase > 0);

  core.setRoam({ active: false, direction: -1, mode: 'jog', durationMs: 1500, startedAt: 0, speed: 80, elapsedMs: 0 });
  for (let i = 0; i < 8; i += 1) {
    t += 1 / 60;
    pose = core.update(1 / 60, t);
  }
  assert.equal(pose.roam.mode, 'jog', '淡出回正期间应保持小跑模式与步幅，避免突然缩回走路');
  assert.equal(pose.roam.direction, 1, '淡出期间方向保持离开前的小跑方向');
});

test('阶段二表现接线：2D 小跑弹跳 / 三粒尘土与 3D 步幅放大，版本为当前发布版本', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (name) => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
  const petJs = read('pet.js');
  const petCss = read('pet.css');
  const lulu = read('pet3d/lulu-model.js');
  const animCore = read('pet3d/anim-core.js');
  const mod = JSON.parse(read('mod.json'));

  assert.equal(mod.version, '0.9.12', '版本号为当前发布版本');
  assert.ok(petJs.includes("'is-jogging'") && petJs.includes("state.roam.mode === 'jog'"), '2D / 3D 应识别小跑模式');
  assert.ok(petJs.includes('const puffs = jogging ? 3 : 2;'), '2D 小跑每步应多散一粒尘土');
  assert.ok(petJs.includes('clampNumber(22500 / roamSpeed, 280, 900, 500)'), '2D 小跑步点应允许快至 0.28 秒');
  assert.ok(petCss.includes('@keyframes pet-jog-bounce-right') && petCss.includes('@keyframes pet-jog-bounce-left'), '2D 应有小跑专属弹跳关键帧');
  assert.ok(petCss.includes('.stage.is-roaming.is-jogging .pet-art'), '2D 小跑应切换到小跑动画');
  assert.ok(animCore.includes("source.mode === 'jog' || source.mode === 'run' ? 'jog' : 'walk'"), '步态核心应把 jog 作为小跑模式并兼容旧 run');
  assert.ok(animCore.includes('const ROAM_STEP_MAX_SEC = 0.28;'), '小跑允许更快步频');
  for (const [name, src] of [['lulu', lulu]]) {
    assert.ok(src.includes("roamMode === 'jog'") && src.includes('gaitBoost'), `${name} 模型应放大 3D 小跑步幅`);
    assert.ok(src.includes('const roamLean ='), `${name} 模型应加大 3D 小跑前倾角`);
    assert.ok(src.includes('roamMode,'), `${name} 模型调试信息应包含当前步态模式`);
  }
});