'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const moodLib = require('../lib/mood.cjs');
const configLib = require('../lib/config.cjs');

const HEX_RE = /^#[0-9a-f]{6}$/i;
const profileSnapshot = (song, artist = '') => ({ state: 'playing', song, artist, lyricContext: '' });

test('五类歌曲氛围配置齐全、颜色为合法十六进制，标签与节奏增益稳定', () => {
  assert.deepEqual([...moodLib.MOOD_IDS], ['energetic', 'sweet', 'calm', 'nostalgic', 'focus']);
  assert.equal(moodLib.DEFAULT_MOOD, 'calm');
  assert.equal(moodLib.INTENSITY_MIN, 30);
  assert.equal(moodLib.INTENSITY_MAX, 100);
  assert.equal(moodLib.INTENSITY_DEFAULT, 65);
  for (const id of moodLib.MOOD_IDS) {
    const profile = moodLib.PROFILES[id];
    assert.ok(profile, `缺少 ${id} 氛围配置`);
    assert.equal(profile.id, id);
    assert.ok(profile.label.length >= 2);
    assert.ok(profile.shortLabel.length >= 1);
    assert.match(profile.color, HEX_RE);
    assert.match(profile.accent, HEX_RE);
    assert.match(profile.glow, HEX_RE);
    assert.ok(profile.beatGain >= 0.5 && profile.beatGain <= 1.45);
    assert.ok(profile.particle);
  }
  assert.equal(moodLib.clampIntensity(1), 30);
  assert.equal(moodLib.clampIntensity(999), 100);
  assert.equal(moodLib.clampIntensity('abc'), 65);
  assert.equal(moodLib.clampIntensity(72.4), 72);
  assert.equal(moodLib.normalizeMoodId('focus'), 'focus');
  assert.equal(moodLib.normalizeMoodId('bogus'), 'calm');
});

test('根据歌名、歌手与歌词上下文推断五类氛围', () => {
  assert.equal(moodLib.inferMood({ snapshot: profileSnapshot('摇滚派对'), hour: 14 }).id, 'energetic');
  assert.equal(moodLib.inferMood({ snapshot: profileSnapshot('甜蜜蜜'), hour: 14 }).id, 'sweet');
  assert.equal(moodLib.inferMood({ snapshot: profileSnapshot('晚安钢琴曲'), hour: 14 }).id, 'calm');
  assert.equal(
    moodLib.inferMood({
      snapshot: { state: 'playing', song: '风吹过的街道', artist: '某歌手', lyricContext: '那些青春和回忆 都留在了从前' },
      hour: 14,
    }).id,
    'nostalgic',
  );
  assert.equal(moodLib.inferMood({ snapshot: profileSnapshot('专注学习 lofi'), hour: 14 }).id, 'focus');
  const metadata = moodLib.inferMood({ snapshot: profileSnapshot('摇滚派对'), hour: 14 });
  assert.equal(metadata.source, 'metadata');
  assert.ok(metadata.confidence >= 0.45 && metadata.confidence <= 0.98);
});

test('英文关键词按完整单词匹配，避免 super 命中 run 之类的子串误判', () => {
  const neutral = moodLib.inferMood({ snapshot: profileSnapshot('Super'), hour: 12 });
  assert.notEqual(neutral.id, 'energetic');
  const matched = moodLib.inferMood({ snapshot: profileSnapshot('Run Now'), hour: 12 });
  assert.equal(matched.id, 'energetic');
  const artistHit = moodLib.inferMood({ snapshot: profileSnapshot('晴天', 'Dance Machine'), hour: 12 });
  assert.equal(artistHit.id, 'energetic');
});

test('音频 BPM / 能量 / 低音与夜间时段会按权重影响推断结果', () => {
  const high = moodLib.inferMood({
    snapshot: profileSnapshot('无关键词的歌'),
    hour: 12,
    audio: { active: true, bpm: 128, level: 0.3, bass: 0.22 },
  });
  assert.equal(high.id, 'energetic');
  assert.equal(high.source, 'audio');
  assert.ok(high.scores.energetic > high.scores.focus);

  const slow = moodLib.inferMood({
    snapshot: profileSnapshot('无关键词的歌'),
    hour: 12,
    audio: { active: true, bpm: 60, level: 0.05, bass: 0.01 },
  });
  assert.equal(slow.id, 'calm');
  assert.equal(slow.source, 'audio');

  const night = moodLib.inferMood({ snapshot: profileSnapshot('无关键词的歌'), hour: 22 });
  assert.equal(night.id, 'nostalgic');
  assert.equal(night.source, 'fallback');
  assert.equal(
    moodLib.inferMood({
      snapshot: profileSnapshot('无关键词的歌'),
      hour: 14,
      audio: { active: false, bpm: 150, level: 0.4, bass: 0.3 },
    }).source,
    'fallback',
    '音频未激活时不应采用 BPM / 能量修正',
  );
});

test('MoodEngine：停止、无歌或关闭时保持非激活并输出 none 轮廓', () => {
  const engine = new moodLib.MoodEngine({ holdMs: 4500 });
  const stopped = engine.evaluate({ state: 'stopped', song: '摇滚派对', artist: '' }, { active: false }, { now: 1000, enabled: true, intensity: 70 });
  assert.equal(stopped.active, false);
  assert.equal(stopped.id, 'none');
  assert.equal(stopped.intensity, 0);
  assert.equal(stopped.beatGain, 1);

  const noSong = engine.evaluate({ state: 'playing', song: '', artist: '' }, { active: true, bpm: 120 }, { now: 2000, enabled: true, intensity: 70 });
  assert.equal(noSong.active, false);

  const paused = engine.evaluate({ state: 'paused', song: '摇滚派对', artist: '' }, { active: false }, { now: 3000, enabled: true, intensity: 70 });
  assert.equal(paused.active, false);
  assert.equal(paused.id, 'none');

  const disabled = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 128, level: 0.3, bass: 0.2 },
    { now: 4000, enabled: false, intensity: 70 },
  );
  assert.equal(disabled.active, false);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.id, 'none');
  assert.equal(disabled.intensity, 0);

  engine.reset();
  assert.equal(engine.getState().active, false);
  assert.equal(engine.getState().id, 'none');
});

test('MoodEngine：切歌立即采用新氛围，同曲内候选氛围需稳定超过 holdMs 才切换', () => {
  const engine = new moodLib.MoodEngine({ holdMs: 4500 });
  const first = engine.evaluate(
    profileSnapshot('无关键词的歌'),
    { active: false },
    { now: 10000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(first.active, true);
  assert.equal(first.id, 'sweet', '下午时段无关键词默认偏甜暖');

  const switched = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 11000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(switched.active, true);
  assert.equal(switched.id, 'energetic', '切歌应无视滞回立即采用新氛围');
  assert.equal(switched.source, 'metadata');
  assert.equal(switched.bpm, 130);

  // 同一首歌突然出现强鼓点：先进入候选，未满 4.5 秒前保持原氛围。
  const neutral = engine.evaluate(
    profileSnapshot('无关键词的歌'),
    { active: false },
    { now: 20000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(neutral.id, 'sweet');
  const candidate = engine.evaluate(
    profileSnapshot('无关键词的歌'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 21000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(candidate.id, 'sweet', '刚出现候选氛围时不应立刻切换');
  const stillHold = engine.evaluate(
    profileSnapshot('无关键词的歌'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 25000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(stillHold.id, 'sweet', '稳定不足 4.5 秒仍保持原氛围');
  const committed = engine.evaluate(
    profileSnapshot('无关键词的歌'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 25600, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(committed.id, 'energetic', '候选氛围稳定超过 4.5 秒后应切换');
  assert.equal(committed.source, 'audio');
});

test('MoodEngine：强度限制在 30~100 并按置信度缩放，颜色与标签随氛围输出', () => {
  const engine = new moodLib.MoodEngine({ holdMs: 4500 });
  const low = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 1000, enabled: true, intensity: 30 },
  );
  const high = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 2000, enabled: true, intensity: 100 },
  );
  assert.equal(low.label, '元气动感');
  assert.equal(low.color, moodLib.PROFILES.energetic.color);
  assert.ok(low.intensity > 0 && low.intensity <= 0.35);
  assert.ok(high.intensity > low.intensity);
  assert.ok(high.intensity <= 1);
  assert.ok(high.confidence >= 0.45 && high.confidence <= 0.98);
  assert.match(high.color, HEX_RE);
  assert.match(high.accent, HEX_RE);
  assert.match(high.glow, HEX_RE);
  const clamped = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 3000, enabled: true, intensity: 999 },
  );
  assert.equal(clamped.intensity, high.intensity);
});

test('MoodEngine：暂停后可恢复同一首歌的已提交氛围', () => {
  const engine = new moodLib.MoodEngine({ holdMs: 4500 });
  const playing = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 1000, enabled: true, intensity: 65 },
  );
  assert.equal(playing.id, 'energetic');
  const paused = engine.evaluate(
    { state: 'paused', song: '摇滚派对', artist: '歌手', lyricContext: '' },
    { active: false },
    { now: 2000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(paused.active, false);
  const resumed = engine.evaluate(
    profileSnapshot('摇滚派对'),
    { active: true, bpm: 130, level: 0.32, bass: 0.24 },
    { now: 3000, hour: 14, enabled: true, intensity: 65 },
  );
  assert.equal(resumed.active, true);
  assert.equal(resumed.id, 'energetic');
});

test('主进程、渲染层、3D 与设置页完整接入阶段 2 / 3 行为', () => {
  const main = read('main.cjs');
  for (const token of [
    "const moodLib = require('./lib/mood.cjs')",
    'const moodEngine = new moodLib.MoodEngine()',
    'const mood = moodEngine.evaluate(',
    'const beatSnapshot = beatEngine.snapshot(now)',
    'const result = beatEngine.push(frame, Date.now())',
    "if (config.moodLink !== previous.moodLink || config.moodIntensity !== previous.moodIntensity)",
    'sanitizeConfigPatch',
    "case 'toggle-mood'",
    'mood: {',
    'enabled: state.mood.enabled',
    'mood: payload.mood',
    'position,',
  ]) {
    assert.ok(main.includes(token), `main.cjs 缺少氛围接线 ${token}`);
  }
  const moodPatch = configLib.sanitizeConfigPatch({ moodLink: false, moodIntensity: 999 });
  assert.equal(moodPatch.moodLink, false);
  assert.equal(moodPatch.moodIntensity, 100);
  assert.equal(configLib.sanitizeConfigPatch({ moodIntensity: 10 }).moodIntensity, 30);
  const beatHandlerStart = main.indexOf("api.rpc.handle('beat-frame'");
  assert.ok(beatHandlerStart > 0);
  const beatHandler = main.slice(beatHandlerStart, beatHandlerStart + 850);
  assert.ok(
    beatHandler.indexOf('beatEngine.push(frame, Date.now())') <
      beatHandler.indexOf('if (!config.beatReactive)'),
    '关闭节拍律动时仍应继续分析播放音频供氛围与 BPM 使用',
  );

  const html = read('pet.html');
  assert.ok(html.includes('class="mood-aura"') && html.includes('class="mood-particles"'));
  const particleBlock = /<div class="mood-particles"[\s\S]*?<\/div>/.exec(html);
  assert.ok(particleBlock, '缺少氛围粒子容器');
  assert.equal((particleBlock[0].match(/<span><\/span>/g) || []).length, 6, '氛围粒子应有 6 个');
  assert.ok(html.includes('data-mood="none"'));

  const css = read('pet.css');
  for (const id of moodLib.MOOD_IDS) {
    assert.ok(css.includes(`.stage[data-mood='${id}']`), `pet.css 缺少 ${id} 氛围粒子样式`);
  }
  assert.ok(css.includes('.mood-aura') && css.includes('--mood-glow-rgb') && css.includes('@keyframes mood-float'));
  assert.ok(css.includes('prefers-reduced-motion') && css.includes('.mood-particles span'));

  const petJs = read('pet.js');
  for (const token of [
    'function normalizeMood',
    'function applyMoodVisual',
    'function pushMoodTo3D',
    'function moodBeatGain',
    'state.mood = normalizeMood(payload.mood)',
    'applyMoodVisual()',
    'pushMoodTo3D()',
    'stage.dataset.mood',
    'stageMood: stage.dataset.mood',
    'moodStrength: stage.style.getPropertyValue',
  ]) {
    assert.ok(petJs.includes(token), `pet.js 缺少氛围渲染 ${token}`);
  }

  const animCore = require('../pet3d/anim-core.js');
  const anim = animCore.createAnimCore({ now: 0 });
  const normalized = anim.setMood({
    active: true,
    id: 'sweet',
    label: '甜暖心动',
    color: '#FF9EC4',
    accent: '#ffd0e0',
    glow: '#ff8bb8',
    intensity: 0.8,
    beatGain: 1.02,
  });
  assert.equal(normalized.active, true);
  assert.equal(normalized.id, 'sweet');
  assert.equal(normalized.color, '#ff9ec4');
  const pose = anim.update(0.016, 1);
  assert.equal(pose.mood.id, 'sweet');
  assert.equal(pose.mood.intensity, 0.8);
  assert.equal(anim.getState().mood.id, 'sweet');
  const bad = anim.setMood({ active: true, id: 'bogus', color: 'javascript:alert(1)', intensity: 5, beatGain: 9 });
  assert.equal(bad.id, 'none');
  assert.equal(bad.color, '#ffffff');
  assert.equal(bad.intensity, 1);
  assert.equal(bad.beatGain, 1.45);
  const off = anim.setMood(null);
  assert.equal(off.active, false);
  assert.equal(off.id, 'none');

  const pet3d = read('pet3d/pet3d.js');
  for (const token of [
    'applyMoodLighting',
    'baseRimColor',
    'baseFillColor',
    'moodBeatGain',
    'function setMood',
    'setMood,',
    'mood: pose && pose.mood',
  ]) {
    assert.ok(pet3d.includes(token), `pet3d.js 缺少氛围灯光 ${token}`);
  }

  const manager = read('manager.html');
  for (const key of ['moodLink', 'moodIntensity']) {
    assert.ok(manager.includes(`data-setting="${key}"`), `manager.html 缺少 ${key} 设置行`);
  }
  assert.ok(manager.includes('只读取 Folia 播放信息与播放音频，不联网、不使用麦克风') || manager.includes('不访问麦克风'));
  const client = read('client.mjs');
  assert.ok(client.includes("id: 'pet-toggle-mood'"), '命令面板应保留氛围联动开关');
  assert.ok(!client.includes('settingsSections.register'), 'Folia 设置页不再重复注册设置');
  const manifest = JSON.parse(read('mod.json'));
  assert.ok(manifest.description.includes('歌曲氛围'));
  assert.ok(manifest.description.includes('27 项配置') || manifest.description.includes('27 项设置'));
  assert.ok(!manifest.description.includes('不联网不联网'));
});