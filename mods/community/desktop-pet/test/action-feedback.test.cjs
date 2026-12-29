'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const behavior = require('../pet3d/behavior-core.js');

function peak(name, pick, opt = {}) {
  let best = 0;
  for (let i = 0; i <= 200; i += 1) {
    const t = i / 200;
    const v = pick(behavior.computeActionCurves(name, t, opt));
    if (Math.abs(v) > Math.abs(best)) best = v;
  }
  return best;
}

test('P1：各动作时长更从容，关键动作的峰值幅度明显放大', () => {
  const durations = Object.fromEntries(behavior.ACTIONS.map((name) => [name, behavior.ACTION_DEFS[name].duration]));
  assert.ok(durations.hop >= 1.5, '小跳应约 1.5 秒，不再一闪结束');
  assert.ok(durations.stretch >= 3.6 && durations.yawn >= 3.0 && durations.bellyPat >= 3.1);
  assert.ok(durations.lookAround >= 3.0 && durations.wiggle >= 2.2 && durations.earFlick >= 1.5);

  assert.ok(peak('lookAround', (c) => c.head.ry) >= 0.5, '左右探头转头幅度应约 30°');
  assert.ok(peak('daydream', (c) => c.head.rz) >= 0.17, '发呆歪头幅度应明显增大');
  assert.ok(peak('yawn', (c) => c.head.rx) <= -0.2, '打哈欠后仰应约 12° 以上');
  assert.ok(peak('yawn', (c) => c.face.mouthOpen) >= 0.9, '打哈欠应更大张嘴');
  assert.ok(peak('bellyPat', (c) => c.arms.rxR) <= -0.9, '摸肚子抬臂应约 55°');
  assert.ok(peak('headScratch', (c) => c.arms.rxR) <= -1.4, '挠头抬臂应约 90°');
  assert.ok(peak('hop', (c) => c.root.y) >= 0.19, '小跳高度应明显提高');
  assert.ok(Math.abs(peak('wiggle', (c) => c.root.rz)) >= 0.2, '扭身幅度应明显提高');
  assert.ok(peak('earFlick', (c) => c.ears.r) <= -0.58, '抖耳朵幅度应约 34°');
  assert.ok(peak('stretch', (c) => c.arms.rzR) >= 1.7, '伸懒腰展开应再加一档');

  const reducedHop = peak('hop', (c) => c.root.y, { reduced: true });
  const fullHop = peak('hop', (c) => c.root.y);
  assert.ok(Math.abs(reducedHop) < Math.abs(fullHop) * 0.55, 'reduced-motion 仍应保守缩放幅度');
});

test('P2：每次动作产生一条独立小表情事件，覆盖全部动作且只消费一次', () => {
  for (const name of behavior.ACTIONS) {
    const emote = behavior.ACTION_EMOTES[name];
    assert.ok(typeof emote === 'string' && emote.length > 0, `${name} 应有动作小表情`);
  }
  const expected = {
    stretch: '✨',
    yawn: 'Z',
    headScratch: '?',
    earFlick: '♪',
    bellyPat: '♥',
    hop: '!',
    peek: '👀',
    lookAround: '👀',
  };
  for (const [name, emote] of Object.entries(expected)) assert.equal(behavior.ACTION_EMOTES[name], emote);

  const director = behavior.createBehaviorDirector({ rng: () => 0.5, autonomy: true });
  assert.equal(director.triggerAction('stretch', 10, { forced: true }), true);
  const first = director.update(0.05, 10.05);
  assert.ok(first.actionEvent && first.actionEvent.type === 'emote');
  assert.equal(first.actionEvent.action, 'stretch');
  assert.equal(first.actionEvent.emote, '✨');
  assert.equal(first.event, null, '强制动作不产生文字气泡');
  const second = director.update(0.05, 10.1);
  assert.equal(second.actionEvent, null, '小表情事件只消费一次');
  assert.ok(director.getState().lastActionEvent && director.getState().lastActionEvent.action === 'stretch');
});

test('P2：自主短句冷却缩短到约 25–40 秒，普通段落 6–12 秒，连续两个轻动作后优先明显动作', () => {
  const fast = behavior.createBehaviorDirector({ rng: () => 0, autonomy: true });
  const slow = behavior.createBehaviorDirector({ rng: () => 1, autonomy: true });
  assert.equal(fast.getState().bubbleNextAt, 25);
  assert.equal(slow.getState().bubbleNextAt, 40);

  const director = behavior.createBehaviorDirector({ rng: () => 0.1, autonomy: true });
  const runDone = (from) => {
    let t = from;
    for (let i = 0; i < 400; i += 1) {
      t += 0.05;
      const result = director.update(0.05, t);
      if (!result.action) return t;
    }
    throw new Error('动作未结束');
  };
  director.triggerAction('earFlick', 0, { forced: true });
  let t = runDone(0);
  const firstState = director.getState();
  const firstGap = firstState.nextActionAt - t;
  assert.ok(firstGap >= 6.0 && firstGap <= 12.0, `轻动作后间隔应在 6–12 秒，实际 ${firstGap}`);
  director.triggerAction('lookAround', t + 1, { forced: true });
  t = runDone(t + 1);
  assert.equal(director.getState().subtleStreak, 2);
  const next = director.update(0.05, director.getState().nextActionAt + 0.01);
  assert.ok(next.action && next.action.kind === 'major', '连续两个轻动作后应优先安排明显动作');
  assert.equal(next.action.name, 'stretch');
});

test('鼠标停在附近时下一次动作提前到约 4–7 秒，且不会让听歌时动作被无限推迟', () => {
  const director = behavior.createBehaviorDirector({ rng: () => 0.5, autonomy: true });
  director.triggerAction('hop', 0, { forced: true });
  let t = 0;
  let finishAt = null;
  let nextStart = null;
  for (let i = 0; i < 300; i += 1) {
    t += 0.05;
    const result = director.update(0.05, t, { visual: 'play', gazeX: 1, gazeY: 0 });
    if (finishAt == null && !result.action) finishAt = t;
    if (finishAt != null && result.action) {
      nextStart = t;
      break;
    }
  }
  assert.ok(finishAt != null && nextStart != null, '应能在动作结束后再次触发');
  const wait = nextStart - finishAt;
  assert.ok(wait >= 4.0 && wait <= 7.2, `鼠标停在附近时等待应约 4–7 秒，实际 ${wait.toFixed(2)}`);
});

test('P1/P2 接入：听歌动作收瓜让位、头顶小表情、听歌不覆盖歌词、reduced-motion 降级', () => {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'pet.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'pet.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'pet.js'), 'utf8');
  const animCore = fs.readFileSync(path.join(root, 'pet3d/anim-core.js'), 'utf8');
  const pet3d = fs.readFileSync(path.join(root, 'pet3d/pet3d.js'), 'utf8');
  const lulu = fs.readFileSync(path.join(root, 'pet3d/lulu-model.js'), 'utf8');

  assert.ok(html.includes('id="petEmote"') && html.includes('class="pet-emote"'));
  assert.ok(css.includes('.pet-emote.show') && css.includes('@keyframes pet-emote-pop'));
  assert.ok(css.includes('.pet-emote.show {\n    animation: none !important;'), 'reduced-motion 下小表情不应播放强动画');
  assert.ok(js.includes('onAction: (event) => handleAutonomousAction(event)'));
  assert.ok(js.includes('function showPetEmote') && js.includes("el.classList.add('show')"));
  assert.ok(js.includes("if (state.lastVisual === 'play') return;"), '听歌时自主短句应让路给歌词气泡');
  assert.ok(animCore.includes('actionEvent') && pet3d.includes('opts.onAction(pose.actionEvent)'));
  assert.ok(lulu.includes('actionHoldW') && lulu.includes('playYield') && lulu.includes('playArmW') && lulu.includes('restArmW'));
  assert.ok(lulu.includes('const holdRate = holdTarget > actionHoldW ? 14 : 3.2;'));
  assert.ok(lulu.includes('(1 - actionHoldW)') && lulu.includes('karaokeMicVisible'), '听歌动作让位与卡拉OK麦调试状态应保留');
  assert.ok(!lulu.includes("currentOutfit === 'classic' ? playW : 0"), '经典造型不应再抱西瓜');
  assert.ok(lulu.includes('getDebug'), '模型应暴露收瓜调试状态用于真机验证');
  const behaviorCore = fs.readFileSync(path.join(root, 'pet3d/behavior-core.js'), 'utf8');
  assert.ok(!behaviorCore.includes('currentTime + 0.55'), '旧的 0.55 秒提前调度不应保留');
});