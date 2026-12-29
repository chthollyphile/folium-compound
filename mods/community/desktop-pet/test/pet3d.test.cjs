'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const anim = require('../pet3d/anim-core.js');
const root = path.resolve(__dirname, '..');

test('3D 仅用于内置噜噜；WebGL / Three / 失败标记会阻止 3D，自定义形象始终 2D', () => {
  assert.equal(anim.shouldUse3D({ skin: 'lulu' }), true);
  assert.equal(anim.shouldUse3D({ skin: 'lulu', hasThree: true, hasWebGL: true }), true);
  assert.equal(anim.shouldUse3D({ skin: 'lulu', lulu3d: false, xiaohe3d: false }), true, '已移除的旧开关不再影响 3D 噜噜');
  assert.equal(anim.shouldUse3D({ skin: 'xiaohe' }), false, '小核形象已移除，不应启用 3D');
  assert.equal(anim.shouldUse3D({ skin: 'custom-abc12345' }), false);
  assert.equal(anim.shouldUse3D({ skin: 'lulu', hasThree: false }), false);
  assert.equal(anim.shouldUse3D({ skin: 'lulu', hasWebGL: false }), false);
  assert.equal(anim.shouldUse3D({ skin: 'lulu', failed: true }), false);
});

test('视线角度被限制在正负 12 度', () => {
  const center = anim.clampGaze(0, 0);
  assert.equal(center.yawDeg, 0);
  assert.equal(center.pitchDeg, 0);
  const right = anim.clampGaze(5, -5);
  assert.equal(right.x, 1);
  assert.equal(right.y, -1);
  assert.equal(right.yawDeg, anim.MAX_GAZE_DEG);
  assert.equal(right.pitchDeg, -anim.MAX_GAZE_DEG);
  assert.equal(anim.MAX_GAZE_DEG, 12);
  assert.equal(anim.clampGaze('oops', undefined).yawDeg, 0);
});

test('状态权重在 0.3 秒内平滑过渡，非法状态回退待机', () => {
  const core = anim.createAnimCore({ rng: () => 0.5 });
  assert.equal(anim.normalizeVisual('dance'), 'idle');
  core.setVisual('play');
  const mid = core.update(0.15, 1.0);
  assert.ok(mid.weights.play > 0.2 && mid.weights.play < 0.8, '播放权重应处于过渡中');
  assert.ok(mid.weights.idle > 0.2 && mid.weights.idle < 0.8, '待机权重应处于过渡中');
  core.update(0.15, 1.15);
  const done = core.update(0.1, 1.25);
  assert.ok(Math.abs(done.weights.play - 1) < 1e-9);
  assert.ok(Math.abs(done.weights.idle) < 1e-9);
  core.setVisual('sleep');
  for (let i = 0; i < 10; i += 1) core.update(0.05, 1.3 + i * 0.05);
  assert.ok(core.update(0.016, 2.0).weights.sleep > 0.99);
});

test('点击开心持续约 0.92 秒，包含跳跃、举手与眯眼', () => {
  const core = anim.createAnimCore({ rng: () => 0.5 });
  core.update(0.016, 0.016);
  core.triggerHappy();
  let peak = null;
  for (let t = 0.02; t < 0.92; t += 0.02) {
    const pose = core.update(0.02, t);
    if (pose.happy.active && (!peak || pose.happy.jump > peak.jump)) {
      peak = pose.happy;
    }
  }
  assert.ok(peak, '应出现开心动作');
  assert.ok(peak.jump > 0.9, `跳跃峰值应接近 1，实际 ${peak.jump}`);
  assert.ok(peak.armsUp > 0.8, `举手峰值应接近 1，实际 ${peak.armsUp}`);
  assert.ok(peak.squint > 0.8, `眯眼峰值应接近 1，实际 ${peak.squint}`);
  const after = core.update(0.02, 1.3);
  assert.equal(after.happy.active, false);
  assert.equal(after.happy.jump, 0);
});

test('睡觉时视线强度归零；reduced-motion 保持温和动态而不完全冻结', () => {
  const core = anim.createAnimCore({ rng: () => 0.5 });
  core.setVisual('sleep');
  core.setGaze(1, 1);
  for (let i = 0; i < 20; i += 1) core.update(0.05, i * 0.05);
  const sleepPose = core.update(0.05, 1.0);
  assert.ok(sleepPose.gaze.strength < 0.01, '睡觉时不应跟随鼠标');
  assert.ok(sleepPose.gaze.yawDeg < 0.2);

  const reduced = anim.createAnimCore({ rng: () => 0.5, reducedMotion: true });
  reduced.setVisual('play');
  let pose = null;
  let sawBlink = false;
  let sawMicro = false;
  for (let i = 0; i < 200; i += 1) {
    pose = reduced.update(0.05, i * 0.05);
    if (pose.blink.open < 0.6) sawBlink = true;
    if (pose.micro) sawMicro = true;
  }
  assert.equal(pose.reducedMotion, true);
  assert.ok(pose.weights.play > 0.99, '状态权重仍应正常切换');
  assert.ok(sawBlink, 'reduced-motion 下仍应保留自然眨眼');
  assert.ok(sawMicro, 'reduced-motion 下仍应产生温和小动作信号，由模型层降低幅度');
  const model = fs.readFileSync(path.join(root, 'pet3d/lulu-model.js'), 'utf8');
  assert.ok(model.includes('reduced ? 0.45 : 1'), '模型层应在 reduced-motion 下使用温和动态幅度');
});

test('M4 节拍脉冲驱动 3D 动画核心并在 190ms 左右衰减，side 保留左右交替', () => {
  const core = anim.createAnimCore({ rng: () => 0.5 });
  core.setVisual('play');
  for (let i = 0; i < 10; i += 1) core.update(0.05, i * 0.05);
  core.setBeat({ active: true, pulse: 1, level: 0.6, side: -1, beats: 3 });
  const first = core.update(0.016, 0.52);
  assert.ok(first.beat.pulse > 0.9, `新拍脉冲应接近 1，实际 ${first.beat.pulse}`);
  assert.equal(first.beat.side, -1);
  assert.equal(first.beat.beats, 3);
  let later = first;
  for (let elapsed = 0.02; elapsed <= 0.19 + 1e-6; elapsed += 0.02) {
    later = core.update(0.02, 0.52 + elapsed);
  }
  assert.ok(later.beat.pulse > 0.3 && later.beat.pulse < 0.45, `190ms 后应衰减到约 0.37，实际 ${later.beat.pulse}`);
  let tail = later;
  for (let elapsed = 0.21; elapsed <= 0.72; elapsed += 0.02) {
    tail = core.update(0.02, 0.52 + elapsed);
  }
  assert.ok(tail.beat.pulse < 0.05);
  assert.equal(core.getState().beat.side, -1);

  const model = fs.readFileSync(path.join(root, 'pet3d/lulu-model.js'), 'utf8');
  const pet3d = fs.readFileSync(path.join(root, 'pet3d/pet3d.js'), 'utf8');
  const pet = fs.readFileSync(path.join(root, 'pet.js'), 'utf8');
  for (const token of ['beatPulse', 'beatLevel', 'beatSide']) {
    assert.ok(model.includes(token), `lulu-model.js 缺少节拍姿态项 ${token}`);
  }
  assert.ok(pet3d.includes('setBeat') && pet3d.includes('beat: pose'), 'pet3d.js 应提供 setBeat 并暴露调试字段');
  assert.ok(pet.includes('pushBeatTo3D') && pet.includes('petRig') && pet.includes('beatTick'), 'pet.js 应把节拍接到 3D 与 2D 渲染');
});

test('3D 模块与页面接入完整、保持离线与透明 WebGL 约定', () => {
  const html = fs.readFileSync(path.join(root, 'pet.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'pet.css'), 'utf8');
  const pet = fs.readFileSync(path.join(root, 'pet.js'), 'utf8');
  const pet3d = fs.readFileSync(path.join(root, 'pet3d/pet3d.js'), 'utf8');
  const model = fs.readFileSync(path.join(root, 'pet3d/lulu-model.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.cjs'), 'utf8');
  const vendor = fs.readFileSync(path.join(root, 'vendor/three.pet.min.js'), 'utf8');

  for (const script of ['vendor/three.pet.min.js', 'pet3d/anim-core.js', 'pet3d/model-common.js', 'pet3d/lulu-model.js', 'pet3d/pet3d.js']) {
    assert.ok(html.includes(`<script src="${script}"></script>`), `pet.html 应按序引入 ${script}`);
  }
  assert.ok(html.indexOf('vendor/three.pet.min.js') < html.indexOf('pet3d/anim-core.js'));
  assert.ok(html.indexOf('pet3d/model-common.js') < html.indexOf('pet3d/lulu-model.js'));
  assert.ok(html.indexOf('pet3d/lulu-model.js') < html.indexOf('pet3d/pet3d.js'));
  assert.ok(html.indexOf('pet3d/anim-core.js') < html.indexOf('pet3d/lulu-model.js'));
  assert.ok(html.indexOf('pet3d/pet3d.js') < html.indexOf('pet.js'));
  assert.ok(!html.includes('xiaohe-model.js'), 'pet.html 不应再引用已删除的小核模型');

  const modelCommon = require('../pet3d/model-common.js');
  assert.equal(modelCommon.clamp01(-1), 0);
  assert.equal(modelCommon.clamp01(2), 1);
  assert.equal(modelCommon.smoothstep(0, 1, 0.5), 0.5);
  assert.deepEqual(modelCommon.springStep(0, 0, 1, 10, 2, 0.1), [0.1, 1]);
  assert.ok(model.includes('createModelKit'), '噜噜 3D 模型应复用公共工具模块');
  assert.ok(!model.includes('function paintGeometry'), '模型文件不应再重复实现 paintGeometry');

  assert.ok(vendor.startsWith('var THREE='), 'Three.js 应打包为本地全局脚本');
  assert.ok(vendor.length > 300000, 'Three.js 本地包不应是占位文件');
  assert.ok(!/https?:\/\//.test(html.replace(/https:\/\/developer\.folia\.music/g, '')), 'pet.html 不应引用联网资源');

  assert.ok(pet3d.includes("alpha: true"), 'WebGL 应启用透明画布');
  assert.ok(pet3d.includes('antialias: true'), 'WebGL 应开启抗锯齿');
  assert.ok(pet3d.includes('setClearColor(0x000000, 0)'), '清屏色应完全透明');
  assert.ok(pet3d.includes('webglcontextlost'), '应监听 WebGL 上下文丢失');
  assert.ok(pet3d.includes('Math.min(2'), '像素比应限制在 2 以内');
  assert.ok(pet3d.includes("Pet3DLulu") && pet3d.includes("LIGHT_RIG"), '渲染器应支持噜噜模型与独立布光');
  assert.ok(model.includes('shadow') && model.includes('closedEyes') && model.includes('karaoke'), '噜噜模型应包含接地阴影、闭眼与卡拉OK听歌造型');
  assert.ok(!model.includes('melonRind') && !model.includes('watermelonPos'), '噜噜模型不应再抱西瓜');
  assert.ok(css.includes('.stage.is-3d .pet-3d') && css.includes('.stage.is-3d .pet-art'), '应只在 3D 模式显示画布并隐藏 2D 图片');
  assert.ok(css.includes('is-3d-error') && css.includes('.pet-3d-error'), '应提供 3D 加载失败提示与重试样式');

  for (const token of ['setRenderModeFallback', 'disposePet3D', 'ensurePet3D', 'applyRendererMode', 'onGaze', 'webglError', 'is-3d', '__pet3dDebug', 'sync3DErrorUi', 'retryPet3DNow', 'pet3dError', 'uses2DArt']) {
    assert.ok(pet.includes(token), `pet.js 缺少 3D 接入点 ${token}`);
  }
  for (const removed of ['xiaohe3d', 'lulu3d', 'pet3dModel', 'Pet3DXiaohe']) {
    assert.ok(!pet.includes(removed), `pet.js 不应再包含已移除的小核 / 2D 回退逻辑：${removed}`);
  }
  assert.ok(preload.includes("ipcRenderer.on('desktop-pet:gaze'"), 'preload 应提供视线推送订阅');
});