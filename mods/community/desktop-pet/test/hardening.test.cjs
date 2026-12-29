'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

function compact(text) {
  return text.replace(/\s+/g, ' ');
}

test('3D 初始化失败会移除监听并释放渲染器；绘制异常会停循环回退', () => {
  const pet3d = compact(read('pet3d/pet3d.js'));
  assert.ok(pet3d.includes('function removeListeners()'), '应抽出统一移除监听器的函数');
  assert.ok(pet3d.includes('function failRender(error)'), '绘制异常应进入统一的失败处理');
  assert.ok(pet3d.includes('failRender(error);'), '渲染循环抛错时应调用 failRender');
  assert.ok(pet3d.includes('renderer.forceContextLoss()'), '初始化失败时应释放 WebGL 上下文');
  assert.ok(
    pet3d.includes('function removeListeners()') &&
      pet3d.includes('removeListeners();') &&
      pet3d.includes('const bootstrap = anim.update(0.016, 0);'),
    '首帧引导失败时应清理监听器',
  );

  const pet = compact(read('pet.js'));
  assert.ok(pet.includes('let canvas3d = document.getElementById(\'pet3d\');'), '3D 画布应可替换');
  assert.ok(pet.includes('function renewPet3DCanvas()'), '失败后应更换全新 canvas 再重试');
  assert.ok(pet.includes('previous.parentNode.replaceChild(next, previous)'), '应替换旧画布节点');
  const fallbackStart = pet.indexOf('function setRenderModeFallback');
  const renewAt = pet.indexOf('renewPet3DCanvas();', fallbackStart);
  assert.ok(fallbackStart >= 0 && renewAt > fallbackStart, '回退 2D 时应换新画布，避免复用已丢失的上下文');
});

test('天气联动与听歌里程碑已移除，相关旧配置被安全丢弃', () => {
  const main = compact(read('main.cjs'));
  const pet = compact(read('pet.js'));
  const config = require('../lib/config.cjs');
  for (const token of ['weatherLink', 'weatherSnapshotFresh', 'applyWeatherOutfit', 'listeningMilestones', 'updateListeningMilestones']) {
    assert.ok(!main.includes(token), `main.cjs 仍残留已移除能力 ${token}`);
  }
  for (const token of ['weatherLink', 'weatherOutfitPool', 'showMilestoneLine', 'kind === \'milestone\'']) {
    assert.ok(!pet.includes(token), `pet.js 仍残留已移除能力 ${token}`);
  }
  assert.equal('weatherLink' in config.sanitizeConfig({ weatherLink: true, listeningMilestones: false }), false);
  assert.equal('listeningMilestones' in config.sanitizeConfig({ listeningMilestones: true }), false);
  assert.equal(require('node:fs').existsSync(require('node:path').join(__dirname, '..', 'lib', 'weather.cjs')), false);
  assert.equal(require('node:fs').existsSync(require('node:path').join(__dirname, '..', 'lib', 'listening-milestones.cjs')), false);
});
test('日志轮转与节拍上报超时保护已接入', () => {
  const main = compact(read('main.cjs'));
  assert.ok(main.includes('const LOG_MAX_BYTES = 1024 * 1024;'), '日志应有 1MB 上限');
  assert.ok(main.includes('fs.renameSync(file, backup)'), '超限日志应轮转为 .1');

  const client = compact(read('client.mjs'));
  assert.ok(client.includes('const BEAT_FRAME_TIMEOUT_MS = 1500;'), '节拍上报应有 1.5 秒超时');
  assert.ok(client.includes('const withTimeout = (promise, ms, label'), '应提供超时包装函数');
  assert.ok(
    client.includes("withTimeout(call('beat-frame', best), BEAT_FRAME_TIMEOUT_MS, 'beat-frame')"),
    'beat-frame RPC 应经过超时保护',
  );
});