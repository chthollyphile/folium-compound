'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const EXPECTED_KEYS = [
  'visible',
  'locked',
  'alwaysOnTop',
  'skin',
  'size',
  'lyricBubble',
  'lyricFontSize',
  'lyricDisplay',
  'lyricColor',
  'playbackControls',
  'playbackControlsMode',
  'playbackControlsPosition',
  'playbackControlsStyle',
  'playbackControlsSpectrum',
  'playbackControlsPalette',
  'moodLink',
  'moodIntensity',
  'luluOutfit',
  'luluAutoOutfit',
  'luluOutfitIntervalMin',
  'petNickname',
  'doubleClickAction',
  'autonomousBehavior',
  'autonomousBubble',
  'desktopRoam',
  'beatReactive',
  'beatIntensity',
];

test('桌宠设置中心有「桌宠设置 / 形象管理 / 听歌陪伴」三个标签页并保留形象管理入口', () => {
  const html = read('manager.html');
  assert.ok(html.includes('<title>桌面宠物 · 桌宠设置中心</title>'));
  assert.ok(html.includes('桌宠设置中心'), '窗口标题应改为桌宠设置中心');
  assert.ok(html.includes('role="tablist"'), '应有标签栏');
  assert.ok(
    html.includes('data-tab="settings"') && html.includes('data-tab="skins"') && html.includes('data-tab="listening"'),
    '应有桌宠设置、形象管理与听歌陪伴三个标签',
  );
  assert.ok(html.includes('id="panelSettings"') && html.includes('role="tabpanel"'), '缺少设置标签面板');
  assert.ok(html.includes('id="panelSkins"') && html.includes('role="tabpanel"'), '缺少形象管理标签面板');
  assert.ok(html.includes('id="panelListening"') && html.includes('role="tabpanel"'), '缺少听歌陪伴标签面板');
  assert.ok(
    html.includes('id="tabBtnSettings"') && html.includes('id="tabBtnSkins"') && html.includes('id="tabBtnListening"'),
  );
  for (const token of ['导入单图形象', 'skinList', 'editorBody', '内置 3D', '实时 3D 形象']) {
    assert.ok(html.includes(token), `形象管理标签缺少 ${token}`);
  }
  const js = read('manager.js');
  for (const token of ['setStateImage', 'copyCustom', '改成按状态替换', '选择图片', 'is-builtin-3d', 'onPayload']) {
    assert.ok(js.includes(token), `形象管理逻辑缺少 ${token}`);
  }
  for (const removed of ['copyBuiltin', '复制为自定义']) {
    assert.ok(!js.includes(removed), `形象管理逻辑不应再包含 ${removed}`);
  }
});

test('设置中心覆盖全部 27 项配置，且为唯一设置来源', () => {
  assert.equal(EXPECTED_KEYS.length, 27);
  const html = read('manager.html');
  const keys = [...html.matchAll(/data-setting="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(keys.slice().sort(), EXPECTED_KEYS.slice().sort(), '设置中心控件应与配置项一一对应');
  assert.equal(new Set(keys).size, keys.length, '每个设置项只能有一个 data-setting 控件');
  assert.ok(!keys.includes('weatherLink') && !keys.includes('listeningMilestones'), '已移除的天气联动与听歌里程碑不应出现在设置中心');

  const client = read('client.mjs');
  for (const removed of ['settingsSections.register', 'PATCH_KEYS', 'pet-config', 'apply-settings', 'get-config', 'settingsAccess']) {
    assert.ok(!client.includes(removed), `client.mjs 不应残留 Folia 设置页重复同步逻辑 ${removed}`);
  }
  const configLib = require('../lib/config.cjs');
  const configKeys = Object.keys(configLib.sanitizeConfig({})).filter((key) => !['version', 'position', 'playbackControlsSize'].includes(key));
  assert.deepEqual(configKeys.slice().sort(), EXPECTED_KEYS.slice().sort(), '设置中心字段应与配置默认值一一对应');

  for (const token of ['lyricColor', 'type="color"', 'swatch-list', 'data-color="#fde68a"', 'transparent', 'bubble']) {
    assert.ok(html.includes(token), `设置中心缺少歌词样式 / 颜色能力 ${token}`);
  }
});
test('设置中心保存走受控 IPC，配置变化只推送给设置中心', () => {
  const main = read('main.cjs');
  for (const token of [
    "const MANAGER_TITLE = '桌宠设置中心'",
    'function buildSettingsPatch',
    "'manager:save-settings'",
    'managerPayload(extra = {})',
    'config: { ...config }',
    "label: '桌宠设置中心…'",
    "case 'manage-settings'",
    "openManagerWindow('settings')",
    "openManagerWindow('skins')",
    "managerWin.webContents.send('manager:switch-tab'",
    "loadFile(path.join(__dirname, 'manager.html'), { query: { tab } })",
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少设置中心接线 ${token}`);
  }
  const saveStart = main.indexOf("'manager:save-settings'");
  assert.ok(saveStart > 0);
  const saveBlock = main.slice(saveStart, saveStart + 500);
  assert.ok(saveBlock.includes('buildSettingsPatch') && saveBlock.includes('applyPatch'), '保存设置应复用统一校验与 applyPatch');
  for (const removed of ["api.rpc.handle('apply-settings'", "api.rpc.handle('get-config'", 'pushConfigToClient', "api.rpc.send('pet-config'"]) {
    assert.ok(!main.includes(removed), `main.cjs 不应再保留 Folia 设置页同步链路 ${removed}`);
  }
  assert.ok(main.includes("managerWin.webContents.send('manager:payload', managerPayload())"), '配置变化应推送给设置中心');

  const preload = read('manager-preload.cjs');
  assert.ok(preload.includes("invoke('manager:save-settings'"), 'preload 应暴露 saveSettings');
  assert.ok(preload.includes("ipcRenderer.on('manager:switch-tab'") && preload.includes('onSwitchTab'), 'preload 应支持切换标签页');

  const js = read('manager.js');
  for (const token of [
    'setActiveTab',
    'onSwitchTab',
    'api.saveSettings',
    'pendingKeys',
    'applyPayload(result',
    'forceConfigKeys',
    'renderSkinSelect',
    'applyConfig',
    'readSettingValue',
  ]) {
    assert.ok(js.includes(token), `manager.js 缺少设置中心逻辑 ${token}`);
  }

  const client = read('client.mjs');
  assert.ok(client.includes("id: 'pet-open-settings'") && client.includes('桌宠设置中心'), '命令面板应提供打开桌宠设置中心');
  assert.ok(client.includes("call('pet-command', 'manage-settings')"), '命令应调用 manage-settings');
  assert.ok(client.includes('形象管理'), '命令面板应说明设置中心包含形象管理');
  assert.ok(!client.includes('「自定义形象管理」'), '文案不应再指向旧名称');
  const configLib = require('../lib/config.cjs');
  assert.ok(!('weatherLink' in configLib.sanitizeConfig({})) && !('listeningMilestones' in configLib.sanitizeConfig({})));
});