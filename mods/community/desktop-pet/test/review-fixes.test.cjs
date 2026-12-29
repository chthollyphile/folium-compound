'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const anim = require('../pet3d/anim-core.js');
const pet3d = require('../pet3d/pet3d.js');

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

function compact(text) {
  return text.replace(/\s+/g, ' ');
}

test('reduced-motion 下 3D 睡眠姿态仍保留静态低头角度', () => {
  const lulu = compact(read('pet3d/lulu-model.js'));
  assert.match(lulu, /\(reduced \? 0 : 1\) \+ sleepW \* 0\.25;/, '噜噜睡眠低头不应被 reduced-motion 清零');
});

test('完整自主动作结束后不会同帧接小动作，冷却后仍会恢复小动作', () => {
  const core = anim.createAnimCore({ rng: () => 0.5, autonomy: true });
  let previousAction = false;
  let lastActionEnd = Number.NEGATIVE_INFINITY;
  let sawActionEnd = false;
  let sawAnyMicro = false;
  let sawMicroAfterGap = false;
  const violations = [];
  for (let index = 0; index < 1800; index += 1) {
    const time = index * 0.05;
    const pose = core.update(0.05, time);
    const hasAction = Boolean(pose.action);
    if (previousAction && !hasAction) {
      lastActionEnd = time;
      sawActionEnd = true;
    }
    if (pose.micro) {
      sawAnyMicro = true;
      if (sawActionEnd) {
        const gap = time - lastActionEnd;
        if (gap > 0 && gap < 3.19) {
          violations.push({ time: Number(time.toFixed(2)), kind: pose.micro.kind, gap: Number(gap.toFixed(2)) });
        } else if (gap >= 3.2) {
          sawMicroAfterGap = true;
        }
      }
    }
    previousAction = hasAction;
  }
  assert.equal(sawActionEnd, true, '测试期间应至少结束一次完整自主动作');
  assert.deepEqual(violations, [], `动作结束后 3.2 秒内不应触发小动作：${JSON.stringify(violations)}`);
  assert.equal(sawAnyMicro, true, '随机小动作不应被完全关闭');
  assert.equal(sawMicroAfterGap, true, '动作冷却结束后应恢复小动作');
});

test('自适应清晰度允许像素比随卡顿降到 1 以下', () => {
  assert.equal(pet3d.computePixelRatio(1, 1), 1);
  assert.equal(pet3d.computePixelRatio(1, 0.75), 0.75);
  assert.equal(pet3d.computePixelRatio(1.25, 0.75), 0.9375);
  assert.equal(pet3d.computePixelRatio(1.25, 0.5), 0.625);
  assert.equal(pet3d.computePixelRatio(2, 0.5), 1);
  assert.equal(pet3d.computePixelRatio(3, 0.5), 1, '基准 DPR 仍限制在 2 以内');
  assert.equal(pet3d.computePixelRatio('bad', 0.1), 0.5, '非法值和过低档位应回退并限制在 0.5');
  const source = read('pet3d/pet3d.js');
  assert.ok(source.includes('computePixelRatio(root.devicePixelRatio, qualityScale)'), '渲染器应使用新的像素比计算');
});

test('自动散步期间改尺寸或重置位置会先取消散步，不会被旧尺寸拉回', () => {
  const main = compact(read('main.cjs'));
  assert.ok(
    main.includes("config.size !== previous.size") &&
      main.includes("cancelRoam(config.size !== previous.size ? 'resize' : 'config')"),
    '改尺寸时应取消正在进行的散步',
  );
  assert.ok(
    main.includes('if (roamState) cancelRoam(\'reset-position\');'),
    '重置位置前应取消正在进行的散步',
  );
  assert.ok(main.includes('clampSize(config.size) !== roamState.size'), '散步定时器应检测尺寸变化并中止');
  const timerStart = main.indexOf('roamMoveTimer = setInterval');
  const timerEnd = main.indexOf('}, 16);', timerStart);
  assert.ok(timerStart >= 0 && timerEnd > timerStart, '应能找到散步移动定时器');
  const timerBody = main.slice(timerStart, timerEnd);
  assert.ok(timerBody.includes('width: roamState.size, height: roamState.size'), '散步每帧应使用 roamState 记录的尺寸');
  assert.ok(!timerBody.includes('width: size, height: size'), '散步定时器不应继续引用外层旧尺寸');
});

test('桌宠渲染进程崩溃与 WebGL 上下文丢失都有有限恢复路径', () => {
  const main = compact(read('main.cjs'));
  assert.ok(main.includes('const PET_RELOAD_MAX = 2'), '渲染进程自动重载应有次数上限');
  assert.ok(main.includes('function schedulePetReload'), '主进程应提供限频重载逻辑');
  assert.ok(main.includes('win.webContents.reload()'), '渲染进程异常后应自动重载页面');
  assert.ok(main.includes('render-process-gone') && main.includes('schedulePetReload(details)'), 'render-process-gone 应触发恢复');
  assert.ok(main.includes('dragState = null;'), '页面重载/恢复时应清理主进程拖动残留');

  const pet = compact(read('pet.js'));
  assert.ok(pet.includes('const PET3D_RETRY_LIMIT = 3'), 'WebGL 恢复应限制重试次数');
  assert.ok(pet.includes('state.pet3dRetryTimer = setTimeout'), 'WebGL 失败后应安排有限次重试');
  assert.ok(pet.includes('state.pet3dInitFailed = false;') && pet.includes('applyRendererMode();'), '重试时应清除失败标记并重新尝试 3D');
  assert.ok(pet.includes('function resetPet3DRecovery'), '重新打开 3D 开关时应允许立即重试');
  assert.ok(pet.includes("{ retryable: false });"), '缺少 3D 模块属于不可重试失败');
  assert.ok(pet.includes('setRenderModeFallback(error, { retryable: true })'), 'WebGL 创建失败属于可重试失败');
  assert.ok(pet.includes("onContextLost: (error) => setRenderModeFallback(error || new Error('WebGL context lost'))"));
});

test('拖动丢失 pointer capture 或窗口失焦时会清理拖动状态', () => {
  const pet = compact(read('pet.js'));
  assert.ok(pet.includes("pet.addEventListener('lostpointercapture'"), '应处理 lostpointercapture');
  assert.ok(pet.includes("window.addEventListener('blur', () => endPointer(null, true))"), '窗口失焦时应结束拖动');
  assert.ok(pet.includes("window.addEventListener('pagehide', () => endPointer(null, true))"), '页面隐藏/卸载时应结束拖动');
  assert.ok(pet.includes('const pointerId = event && event.pointerId != null ? event.pointerId : drag.pointerId;'));
  assert.ok(pet.includes('stage.classList.remove(\'is-dragging\');'), '清理时仍应移除拖动样式');
  const main = compact(read('main.cjs'));
  assert.ok(main.includes('schedulePetReload') && main.includes('dragState = null;'), '渲染进程重载时应清理主进程拖动状态');
});