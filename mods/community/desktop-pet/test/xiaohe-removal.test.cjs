'use strict';

// 移除小核同学 / 噜噜 2D 回退后的回归约束：只保留 3D 噜噜 + 自定义 2D 形象。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const behavior = require('../pet3d/behavior-core.js');
const anim = require('../pet3d/anim-core.js');

test('小核模型与内置 2D 素材已从源码中移除', () => {
  for (const removed of ['pet3d/xiaohe-model.js', 'skins/xiaohe', 'skins/lulu']) {
    assert.equal(fs.existsSync(path.join(root, removed)), false, `应已移除 ${removed}`);
  }
  const petHtml = read('pet.html');
  assert.ok(!petHtml.includes('xiaohe-model.js'), 'pet.html 不应再引入小核模型');
  assert.match(petHtml, /id="pet3dError"/, 'pet.html 应提供 3D 加载失败提示节点');
  assert.match(read('pet.css'), /\.pet-3d-error/, 'pet.css 应提供 3D 加载失败提示样式');
});

test('行为导演只保留噜噜动作池：wink / 小核台词 / persona 分支均已移除', () => {
  assert.equal(behavior.XIAOHE_BUBBLES, undefined);
  assert.equal(behavior.ACTION_DEFS.wink, undefined);
  assert.ok(!behavior.ACTIONS.includes('wink'));
  for (const name of behavior.ACTIONS) {
    const def = behavior.ACTION_DEFS[name];
    assert.ok(def, `动作 ${name} 应有定义`);
    assert.equal(def.models, undefined, `${name} 不应再按模型过滤`);
    for (const line of def.bubbles || []) {
      assert.ok(!line.includes('小核'), `${name} 气泡不应再出现小核口吻：${line}`);
    }
  }
  const director = behavior.createBehaviorDirector({ rng: () => 0.5, autonomy: true });
  assert.equal('persona' in director.getState(), false, '行为导演状态不应再有 persona');
  assert.equal(director.triggerAction('wink', 1, { forced: true }), false, 'wink 应无法再触发');
  const curves = behavior.computeActionCurves('stretch', 0.5);
  assert.equal('expr' in curves, false, '动作曲线不应再带小核专用 expr 通道');
});

test('3D 渲染只服务内置噜噜，3D 失败改为提示重试而不是回退 2D', () => {
  assert.equal(anim.shouldUse3D({ skin: 'lulu', hasThree: true, hasWebGL: true }), true);
  assert.equal(anim.shouldUse3D({ skin: 'custom-abc12345', hasThree: true, hasWebGL: true }), false);

  const pet = read('pet.js');
  assert.ok(pet.includes('3d-error') && pet.includes('sync3DErrorUi') && pet.includes('retryPet3DNow'));
  assert.match(read('pet.html'), /3D 加载失败 · 点击重试/, '错误提示应提供点击重试文案');
  for (const removed of ['xiaohe3d', 'lulu3d', 'Pet3DXiaohe', 'pet3dModel', 'skins/lulu/', 'skins/xiaohe/']) {
    assert.ok(!pet.includes(removed), `pet.js 不应再包含 ${removed}`);
  }
  const pet3d = read('pet3d/pet3d.js');
  for (const removed of ['Pet3DXiaohe', 'modelId', 'xiaohe3d', 'lulu3d', 'LIGHT_RIGS']) {
    assert.ok(!pet3d.includes(removed), `pet3d.js 不应再包含 ${removed}`);
  }
  assert.ok(pet3d.includes('const MODEL_GLOBAL = \'Pet3DLulu\''), '3D 渲染器应固定使用噜噜模型');
});

test('设置中心与主进程链路不再暴露删除的 3D 开关或复制内置形象', () => {
  const managerHtml = read('manager.html');
  const managerJs = read('manager.js');
  const preload = read('manager-preload.cjs');
  const mainAll = [read('main.cjs'), read('main/manager-ipc.cjs'), read('main/context-menu.cjs')].join('\n');
  for (const removed of ['data-setting="xiaohe3d"', 'data-setting="lulu3d"', '小核 3D 形象', '噜噜 3D 形象']) {
    assert.ok(!managerHtml.includes(removed), `manager.html 不应再包含 ${removed}`);
  }
  assert.ok(managerHtml.includes('内置 3D') && managerHtml.includes('实时 3D 形象'));
  assert.ok(!managerJs.includes('copyBuiltin') && !managerJs.includes('copy-builtin'));
  assert.ok(!preload.includes('copyBuiltin') && !preload.includes('copy-builtin'));
  for (const removed of ['manager:copy-builtin', 'copyBuiltin', 'xiaohe3d', 'lulu3d', 'Pet3DXiaohe', 'xiaohe-model.js']) {
    assert.ok(!mainAll.includes(removed), `主进程不应再包含 ${removed}`);
  }
  assert.match(read('main/context-menu.cjs'), /label:\s*'和噜噜互动'/, '右键互动菜单只保留噜噜');
});