'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const outfits = require('../pet3d/outfits.js');
const configLib = require('../lib/config.cjs');

const ROOT = path.join(__dirname, '..');

test('换装清单：10 套日常造型（含卡拉OK）与默认自动轮换规则', () => {
  assert.deepEqual(
    outfits.OUTFIT_IDS,
    ['classic', 'sunny', 'snow', 'track', 'precious', 'karaoke', 'raincoat', 'worker', 'bath', 'swim'],
  );
  assert.equal(outfits.OUTFITS.length, 10);
  assert.equal(outfits.outfitLabel('sunny'), '晴天出游');
  assert.equal(outfits.outfitLabel('snow'), '冬日滑雪');
  assert.equal(outfits.outfitLabel('track'), '快乐追踪');
  assert.equal(outfits.outfitLabel('precious'), '你最珍贵');
  assert.equal(outfits.outfitLabel('karaoke'), '卡拉OK');
  assert.equal(outfits.normalizeOutfit('watermelon'), 'classic');
  assert.equal(outfits.normalizeOutfit('rainbow'), 'classic');
  assert.equal(outfits.LISTENING_OUTFIT_ID, 'karaoke');
  assert.deepEqual(outfits.MODEL_OUTFIT_IDS, [
    'classic', 'sunny', 'snow', 'track', 'precious', 'karaoke', 'raincoat', 'worker', 'bath', 'swim',
  ]);
  assert.equal(outfits.normalizeOutfit('karaoke'), 'karaoke', '卡拉OK 应作为普通造型可选并参与自然轮换');
  assert.equal(outfits.outfitLabel('classic'), '经典');
  assert.equal(outfits.outfitLabel('swim'), '游泳大将');
  assert.deepEqual(outfits.AUTO_INTERVALS, [5, 10, 15, 30, 60]);
  assert.equal(outfits.DEFAULT_OUTFIT, 'classic');
  assert.equal(outfits.DEFAULT_AUTO, true);
  assert.equal(outfits.DEFAULT_INTERVAL_MIN, 10);

  assert.equal(outfits.normalizeOutfit('raincoat'), 'raincoat');
  assert.equal(outfits.normalizeOutfit('unknown'), 'classic');
  assert.equal(outfits.normalizeOutfit(null), 'classic');
  assert.equal(outfits.normalizeAutoInterval(5), 5);
  assert.equal(outfits.normalizeAutoInterval('15'), 15);
  assert.equal(outfits.normalizeAutoInterval(12), 10);
  assert.equal(outfits.normalizeAutoInterval(7), 5);
  assert.equal(outfits.normalizeAutoInterval(999), 60);
  assert.equal(outfits.normalizeAutoInterval('bad'), 10);
});

test('换装配置：默认值、旧存档补默认值、非法值兜底与持久化', () => {
  assert.equal(configLib.DEFAULT_CONFIG.luluOutfit, 'classic');
  assert.equal(configLib.DEFAULT_CONFIG.luluAutoOutfit, true);
  assert.equal(configLib.DEFAULT_CONFIG.luluOutfitIntervalMin, 10);

  const legacy = configLib.sanitizeConfig({ version: 2, skin: 'lulu', size: 140 });
  assert.equal(legacy.luluOutfit, 'classic');
  assert.equal(legacy.luluAutoOutfit, true);
  assert.equal(legacy.luluOutfitIntervalMin, 10);

  const saved = configLib.sanitizeConfig({
    luluOutfit: 'worker',
    luluAutoOutfit: false,
    luluOutfitIntervalMin: 30,
  });
  assert.equal(saved.luluOutfit, 'worker');
  assert.equal(saved.luluAutoOutfit, false);
  assert.equal(saved.luluOutfitIntervalMin, 30);

  const bad = configLib.sanitizeConfig({
    luluOutfit: 'hacker',
    luluAutoOutfit: 0,
    luluOutfitIntervalMin: 999,
  });
  assert.equal(bad.luluOutfit, 'classic');
  assert.equal(bad.luluAutoOutfit, false);
  assert.equal(bad.luluOutfitIntervalMin, 60);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-outfit-'));
  try {
    const written = configLib.saveConfig(dir, saved, configLib.SKIN_IDS);
    assert.equal(written.luluOutfit, 'worker');
    const loaded = configLib.loadConfig(dir, configLib.SKIN_IDS);
    assert.equal(loaded.luluOutfit, 'worker');
    assert.equal(loaded.luluAutoOutfit, false);
    assert.equal(loaded.luluOutfitIntervalMin, 30);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('自动轮换洗牌：一轮内遍历其余 9 套且不连续重复', () => {
  let seed = 1234567;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (const start of outfits.OUTFIT_IDS) {
    const deck = outfits.createRotationDeck(rng);
    deck.reset(start);
    assert.equal(deck.size(), 9, '初始洗牌袋不应包含当前造型');
    const seq = [];
    let current = start;
    for (let i = 0; i < 9; i += 1) {
      const next = deck.next(current);
      assert.notEqual(next, current, '不能连续两次停在同一套造型');
      assert.ok(outfits.OUTFIT_IDS.includes(next));
      seq.push(next);
      current = next;
    }
    assert.deepEqual(seq.slice().sort(), outfits.OUTFIT_IDS.filter((id) => id !== start).sort());
    // 袋子空了以后会自动重洗，且新抽出的仍不能等于当前。
    const afterRefill = deck.next(current);
    assert.notEqual(afterRefill, current);
    assert.ok(outfits.OUTFIT_IDS.includes(afterRefill));
  }
});

test('自动轮换顺延：睡眠 / 泡澡 / 拖拽 / 动作中 / 隐藏 / 非内置 3D 形象顺延，听歌可切', () => {
  assert.equal(
    outfits.shouldDeferSwitch({
      visual: 'idle',
      skin: 'lulu',
      dragging: false,
      bathing: false,
      actionActive: false,
      hidden: false,
    }),
    false,
  );
  assert.equal(outfits.shouldDeferSwitch({ visual: 'play', skin: 'lulu' }), false, '听歌时可以直接切');
  assert.equal(outfits.shouldDeferSwitch({ visual: 'sleep', skin: 'lulu' }), true);
  assert.equal(outfits.shouldDeferSwitch({ visual: 'idle', bathing: true, skin: 'lulu' }), true);
  assert.equal(outfits.shouldDeferSwitch({ visual: 'idle', dragging: true, skin: 'lulu' }), true);
  assert.equal(outfits.shouldDeferSwitch({ visual: 'idle', actionActive: true, skin: 'lulu' }), true);
  assert.equal(outfits.shouldDeferSwitch({ visual: 'idle', hidden: true, skin: 'lulu' }), true);
  assert.equal(outfits.shouldDeferSwitch({ visual: 'idle', skin: 'custom-abc12345' }), true);
  assert.equal(outfits.shouldDeferSwitch({ visual: 'idle', skin: 'xiaohe' }), true, '已移除的小核形象也不参与换装');
});

test('换装接线：主进程菜单/命令/RPC、设置页、渲染层与模型入口齐全', () => {
  const main = [fs.readFileSync(path.join(ROOT, 'main.cjs'), 'utf8'), fs.readFileSync(path.join(ROOT, 'main/context-menu.cjs'), 'utf8'), fs.readFileSync(path.join(ROOT, 'main/manager-ipc.cjs'), 'utf8')].join('\n');
  const client = fs.readFileSync(path.join(ROOT, 'client.mjs'), 'utf8');
  const petHtml = fs.readFileSync(path.join(ROOT, 'pet.html'), 'utf8');
  const petJs = fs.readFileSync(path.join(ROOT, 'pet.js'), 'utf8');
  const model = fs.readFileSync(path.join(ROOT, 'pet3d', 'lulu-model.js'), 'utf8');
  const pet3d = fs.readFileSync(path.join(ROOT, 'pet3d', 'pet3d.js'), 'utf8');

  assert.ok(!main.includes('label: `噜噜换装'), '低频繁换装入口已收口到桌宠设置中心，右键菜单不再重复');
  assert.match(main, /set-lulu-outfit/);
  assert.match(main, /luluAutoOutfit/);
  assert.match(main, /luluOutfitIntervalMin/);
  assert.match(main, /manager:save-settings[\s\S]{0,800}buildSettingsPatch|buildSettingsPatch[\s\S]{0,800}manager:save-settings/);
  const configLib = require('../lib/config.cjs');
  assert.match(fs.readFileSync(path.join(ROOT, 'lib', 'config.cjs'), 'utf8'), /safePatch\.luluOutfit = outfitsLib\.normalizeOutfit/);
  const outfitPatch = configLib.sanitizeConfigPatch({
    luluOutfit: 'sunny',
    luluAutoOutfit: false,
    luluOutfitIntervalMin: 15,
  });
  assert.equal(outfitPatch.luluOutfit, 'sunny');
  assert.equal(outfitPatch.luluAutoOutfit, false);
  assert.equal(outfitPatch.luluOutfitIntervalMin, 15);

  assert.ok(!client.includes('settingsSections.register'), 'Folia 设置页不再重复注册换装设置');
  const managerHtmlForOutfits = fs.readFileSync(path.join(ROOT, 'manager.html'), 'utf8');
  for (const key of ['luluOutfit', 'luluAutoOutfit', 'luluOutfitIntervalMin']) {
    assert.ok(managerHtmlForOutfits.includes(`data-setting="${key}"`), `设置中心应包含 ${key}`);
  }
  for (const label of ['经典', '晴天出游', '冬日滑雪', '快乐追踪', '你最珍贵', '卡拉OK', '透明雨衣', '搬砖打工', '浴帽泡澡', '游泳大将']) {
    assert.ok(managerHtmlForOutfits.includes(label), `设置中心应包含造型「${label}」`);
  }
  const managerHtml = fs.readFileSync(path.join(ROOT, 'manager.html'), 'utf8');
  for (const id of ['sunny', 'snow', 'track', 'precious', 'karaoke']) {
    assert.ok(managerHtml.includes(`value="${id}"`), `设置中心下拉框应包含造型 ${id}`);
  }
  for (const removed of ['西瓜短裤', '彩虹噜']) {
    assert.ok(!client.includes(removed), `设置页不应再包含已删除造型 ${removed}`);
    assert.ok(!model.includes(removed), `模型不应再包含已删除造型 ${removed}`);
  }
  assert.ok(!/makeOutfitPart\('watermelon'/.test(model), '模型不应再创建西瓜短裤造型部件');
  assert.ok(!/outfitRecords\.watermelon/.test(model), '模型不应再登记西瓜短裤造型');
  assert.ok(!/outfitRecords\.rainbow|rainbowHead|makeOutfitPart\('rainbow'/.test(model), '模型不应再包含彩虹噜造型');
  assert.match(managerHtmlForOutfits, /自动轮换造型/);
  assert.match(managerHtmlForOutfits, /每 5 分钟/);
  assert.match(managerHtmlForOutfits, /每 60 分钟/);
  assert.match(managerHtmlForOutfits, /<option value="5">/, '设置中心轮换间隔选项值应为字符串');
  assert.match(managerHtmlForOutfits, /<option value="60">/);
  assert.ok(!client.includes('luluOutfitIntervalMin'), 'Folia 设置页已移除轮换间隔同步逻辑');

  const outfitsIndex = petHtml.indexOf('pet3d/outfits.js');
  const modelIndex = petHtml.indexOf('pet3d/lulu-model.js');
  assert.ok(outfitsIndex > 0 && modelIndex > outfitsIndex, 'outfits.js 应在 lulu-model.js 之前加载');

  assert.match(petJs, /createRotationDeck/);
  assert.match(petJs, /shouldDeferSwitch/);
  assert.match(petJs, /set-lulu-outfit/);
  assert.match(petJs, /outfit: displayOutfit\(\)/);
  assert.match(petJs, /function displayOutfit\(\)/);
  assert.ok(!petJs.includes("visual === 'play') return 'karaoke'"), '听歌时不应再强制切到卡拉OK造型');
  assert.match(petJs, /function displayOutfit\(\) \{\s*return normalizeOutfit\(state\.luluOutfit\)/, '显示造型应跟随当前选择与自然轮换');
  assert.match(petJs, /if \(autoArrival\) \{[\s\S]*?state\.outfitDeckKey = outfitDeckSignature\(nextOutfit\);/, '自动到达后应同步洗牌袋键，避免下一轮误重洗牌');
  assert.ok(!petJs.includes('allowedOutfitPool'), '天气造型池已移除，应始终在完整 10 套造型中轮换');

  assert.match(model, /function setOutfit/);
  assert.match(model, /outfitRecords/);
  assert.ok(!/watermelon|melonRind|melonFlesh|makeMelonSliceGeometry/.test(model), '经典听歌抱的西瓜道具应彻底移除');
  assert.ok(!/currentOutfit === 'classic' \? playW : 0/.test(model), '经典造型不该再走抱道具手臂分支');
  assert.match(model, /makeOutfitPart\('karaoke'/, '应包含卡拉OK专属部件');
  assert.match(model, /outfitRecords\.karaoke\.refs\.mic/, '卡拉OK麦克风仍应存在于模型部件中，但固定手持黑胶时会被隐藏');
  assert.match(model, /VINYL_HOLD_RX/, '模型应以固定持握黑胶姿态接管右臂');
  assert.match(model, /karaokeMicVisible/, '模型调试状态应记录卡拉OK麦克风');
  assert.match(model, /makeOutfitPart\('sunny'/, '应包含晴天出游云朵帽与眼镜部件');
  assert.match(model, /makeOutfitPart\('snow'/, '应包含冬日滑雪兜帽与滑雪板部件');
  assert.match(model, /makeOutfitPart\('track'/, '应包含快乐追踪粉帽、追踪器与冰淇淋部件');
  assert.match(model, /makeOutfitPart\('precious'/, '应包含你最珍贵蛋糕、气球与奶油部件');
  assert.match(pet3d, /MODEL_OUTFIT_IDS/);
  assert.match(pet3d, /normalizeModelOutfit/);
  assert.match(pet3d, /model\.setOutfit/);
  assert.match(pet3d, /outfit: currentOutfit/);
});