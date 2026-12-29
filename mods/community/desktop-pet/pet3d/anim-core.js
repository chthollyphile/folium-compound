// 桌面宠物 · 3D 形象纯逻辑（浏览器经典脚本 + Node 单元测试共用）
// 负责：渲染方式判定、视线角度限制、四态权重过渡、眨眼 / 随机小动作、点击开心时间线。
(function attachAnimCore(root, factory) {
  let behaviorCore = null;
  if (typeof module === 'object' && module.exports && typeof require === 'function') {
    behaviorCore = require('./behavior-core.js');
  } else if (root && root.Pet3DBehavior) {
    behaviorCore = root.Pet3DBehavior;
  }
  const api = factory(behaviorCore);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Pet3DAnim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function buildAnimCore(behaviorCore) {
  'use strict';

  const STATES = Object.freeze(['idle', 'play', 'sleep']);
  const MAX_GAZE_DEG = 12;
  const HAPPY_DURATION = 0.92;
  const TRANSITION_SECONDS = 0.3;
  const BLINK_DURATION = 0.16;
  const MICRO_DURATION = 0.78;
  const MICRO_KINDS = Object.freeze(['ear', 'look', 'wiggle']);
  const ROAM_STEP_PX = 22.5;
  const ROAM_STEP_MIN_SEC = 0.9;
  const ROAM_STEP_MAX_SEC = 0.28;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function clamp01(value) {
    return clamp(Number.isFinite(value) ? value : 0, 0, 1);
  }

  function smoothstep(edge0, edge1, value) {
    const t = clamp01((value - edge0) / (edge1 - edge0 || 1));
    return t * t * (3 - 2 * t);
  }

  function normalizeVisual(value) {
    return STATES.includes(value) ? value : 'idle';
  }

  // 只有内置 3D 噜噜 + 模型与 WebGL 可用 + 未失败时才走 3D 渲染；自定义形象固定走 2D。
  function shouldUse3D(input) {
    const options = input && typeof input === 'object' ? input : {};
    if (options.skin !== 'lulu') return false;
    if (options.failed === true) return false;
    if (options.hasThree === false) return false;
    if (options.hasWebGL === false) return false;
    return true;
  }

  // 主进程传入的鼠标向量（[-1, 1]，x 向右为正，y 向下为正）转成受限的视线角度。
  function clampGaze(x, y, maxDeg = MAX_GAZE_DEG) {
    const limit = Number.isFinite(maxDeg) && maxDeg > 0 ? Math.min(maxDeg, 45) : MAX_GAZE_DEG;
    const nx = clamp(Number.isFinite(Number(x)) ? Number(x) : 0, -1, 1);
    const ny = clamp(Number.isFinite(Number(y)) ? Number(y) : 0, -1, 1);
    return {
      x: nx,
      y: ny,
      yawDeg: nx * limit,
      pitchDeg: ny * limit,
    };
  }

  function computeHappyCurves(t) {
    const time = clamp01(t);
    // 主跳 + 落地后的一个小回弹
    const jumpU = clamp01((time - 0.06) / 0.62);
    const mainJump = Math.pow(Math.sin(Math.PI * jumpU), 0.85);
    const hopU = clamp01((time - 0.74) / 0.22);
    const hop = time >= 0.74 && time <= 0.96 ? 0.22 * Math.sin(Math.PI * hopU) : 0;
    const jump = clamp01(mainJump + hop);

    const anticipation = -0.5 * Math.sin(Math.PI * clamp01(time / 0.1));
    const rise = 0.7 * Math.sin(Math.PI * clamp01((time - 0.08) / 0.32));
    const landing = -0.75 * Math.sin(Math.PI * clamp01((time - 0.66) / 0.18));
    const squash = clamp(anticipation + rise + landing, -1, 1);

    const upIn = smoothstep(0.04, 0.22, time);
    const upOut = 1 - smoothstep(0.66, 0.92, time);
    const armsUp = clamp01(Math.min(upIn, upOut));

    const squint = clamp01(
      Math.min(smoothstep(0.06, 0.2, time), 1 - smoothstep(0.7, 0.9, time)),
    );

    return { jump, squash, armsUp, squint };
  }

  function createAnimCore(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    let currentTime = Number.isFinite(Number(opts.now)) ? Number(opts.now) : 0;

    let visual = normalizeVisual(opts.visual);
    let reducedMotion = opts.reducedMotion === true;
    const weights = { idle: 1, play: 0, sleep: 0 };
    if (visual !== 'idle') {
      weights.idle = 0;
      weights[visual] = 1;
    }

    let happyStart = -Infinity;
    let happyActive = false;
    let happyT = 0;

    const gazeTarget = { x: 0, y: 0 };
    const gazeSmooth = { x: 0, y: 0 };

    let blinkStart = -Infinity;
    let blinkNext = 1.8 + clamp01(rng()) * 1.8;
    let doubleBlinkAt = -Infinity;
    let microStart = -Infinity;
    let microNext = 2.4 + clamp01(rng()) * 2.0;
    let microKind = 'ear';
    let microSerial = 0;
    let microSuppressedLastFrame = false;
    let lastEvent = null;
    let lastActionEvent = null;

    // 自主行为导演：动作时序与冷却、口吻均由噜噜统一处理；未显式开启 autonomy 时保持旧测试路径。
    const behavior = behaviorCore && typeof behaviorCore.createBehaviorDirector === 'function'
      ? behaviorCore.createBehaviorDirector({
          rng,
          nickname: opts.nickname,
          autonomy: opts.autonomy === true,
          reducedMotion,
          visual,
          now: currentTime,
        })
      : null;

    // M4 节拍律动：主进程 150ms 广播一次衰减后的 pulse/level，3D 渲染在 60fps 内继续平滑衰减。
    let beatActive = false;
    let beatPulse = 0;
    let beatPulseIncoming = 0;
    let beatLevel = 0;
    let beatLevelTarget = 0;
    let beatSide = 1;
    let beatBeats = 0;

    // 0.9.8 阶段一：桌面散步步态。移动期间输出步态相位 / 混合权重，并暂停自主动作与微动作。
    let roamActive = false;
    let roamDirection = 1;
    let roamMode = 'walk';
    let roamDurationMs = 2000;
    let roamStartedAt = 0;
    let roamSpeed = 45;
    let roamElapsedMs = 0;
    let roamBlend = 0;
    let roamPhase = 0;
    let roamWasActive = false;

    function roamStepHz() {
      const derived = roamSpeed / ROAM_STEP_PX;
      return clamp(derived, 1 / ROAM_STEP_MIN_SEC, 1 / ROAM_STEP_MAX_SEC);
    }

    // 0.9.3 歌曲氛围：主进程根据当前歌曲推断氛围，3D 层用柔和轮廓光与律动增益呼应。
    const MOOD_IDS = ['energetic', 'sweet', 'calm', 'nostalgic', 'focus'];
    const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
    let mood = {
      active: false,
      enabled: false,
      id: 'none',
      label: '',
      color: '#ffffff',
      accent: '#ffffff',
      glow: '#ffffff',
      intensity: 0,
      beatGain: 1,
    };

    function normalizeMood(input) {
      const source = input && typeof input === 'object' ? input : {};
      const active = source.active === true;
      const id = active && MOOD_IDS.includes(source.id) ? source.id : 'none';
      const pick = (value, fallback) =>
        typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
      return {
        active,
        enabled: active && source.enabled !== false,
        id,
        label: active && typeof source.label === 'string' ? source.label.slice(0, 12) : '',
        color: active ? pick(source.color, '#ffffff') : '#ffffff',
        accent: active ? pick(source.accent, '#ffffff') : '#ffffff',
        glow: active ? pick(source.glow || source.color, '#ffffff') : '#ffffff',
        intensity: active ? clamp01(Number(source.intensity)) : 0,
        beatGain: active ? clamp(Number(source.beatGain) || 1, 0.5, 1.45) : 1,
      };
    }

    function setMood(input) {
      mood = normalizeMood(input);
      return { ...mood };
    }

    function pickMicroKind() {
      const index = Math.floor(clamp01(rng()) * MICRO_KINDS.length) % MICRO_KINDS.length;
      return MICRO_KINDS[index];
    }

    function setVisual(next) {
      visual = normalizeVisual(next);
      if (behavior) behavior.syncVisual(visual, currentTime);
      return visual;
    }

    function setReducedMotion(flag) {
      reducedMotion = flag === true;
      if (behavior) behavior.setReducedMotion(reducedMotion);
      return reducedMotion;
    }

    function setAutonomy(flag) {
      return behavior ? behavior.setAutonomy(flag === true) : false;
    }

    function setNickname(value) {
      return behavior ? behavior.setNickname(value) : '';
    }

    function triggerAction(name) {
      if (!behavior) return false;
      if (roamActive) return false;
      return behavior.triggerAction(name, currentTime, { forced: true });
    }

    function setRoam(input) {
      const source = input && typeof input === 'object' ? input : {};
      const nextActive = source.active === true;
      const nextDirection = source.direction === -1 ? -1 : 1;
      const nextDuration = Number.isFinite(Number(source.durationMs))
        ? clamp(Number(source.durationMs), 0, 30000)
        : 2000;
      const nextStartedAt = Number.isFinite(Number(source.startedAt)) ? Number(source.startedAt) : 0;
      const nextSpeed = Number.isFinite(Number(source.speed)) && Number(source.speed) > 0
        ? clamp(Number(source.speed), 1, 600)
        : 45;
      const nextElapsed = Number.isFinite(Number(source.elapsedMs))
        ? clamp(Number(source.elapsedMs), 0, nextDuration || 30000)
        : 0;
      const starting = nextActive && !roamWasActive;
      roamActive = nextActive;
      if (nextActive) {
        // 停止时保留离开前的朝向与模式，让 0.2 秒淡出期间从原方向平滑回正，避免朝反方向甩一下。
        roamDirection = nextDirection;
        roamMode = source.mode === 'jog' || source.mode === 'run' ? 'jog' : 'walk';
      }
      roamDurationMs = nextDuration;
      roamStartedAt = nextStartedAt;
      roamSpeed = nextSpeed;
      roamElapsedMs = nextElapsed;
      if (starting) {
        // 从广播中的已行进时间对齐步态相位，避免中途接管时脚步错拍。
        roamPhase = (nextElapsed / 1000) * roamStepHz() * Math.PI;
        microStart = -Infinity;
        microSuppressedLastFrame = true;
        if (behavior) behavior.interrupt(currentTime);
      } else if (!nextActive && roamWasActive) {
        microStart = -Infinity;
        microSuppressedLastFrame = true;
      }
      roamWasActive = nextActive;
      return {
        active: roamActive,
        direction: roamDirection,
        mode: roamMode,
        durationMs: roamDurationMs,
        startedAt: roamStartedAt,
        speed: roamSpeed,
        elapsedMs: roamElapsedMs,
        phase: roamPhase,
      };
    }

    function setGaze(x, y) {
      gazeTarget.x = clamp(Number.isFinite(Number(x)) ? Number(x) : 0, -1, 1);
      gazeTarget.y = clamp(Number.isFinite(Number(y)) ? Number(y) : 0, -1, 1);
      return { ...gazeTarget };
    }

    function triggerHappy(atTime) {
      const t = Number.isFinite(Number(atTime)) ? Number(atTime) : currentTime;
      happyStart = t;
      happyActive = true;
      happyT = 0;
      if (behavior) behavior.interrupt(t);
      return true;
    }

    function setBeat(input) {
      const source = input && typeof input === 'object' ? input : {};
      const pulse = clamp01(source.pulse);
      const level = clamp01(source.level);
      beatActive = source.active === true;
      beatPulseIncoming = Math.max(beatPulseIncoming, pulse);
      beatPulse = Math.max(beatPulse, pulse);
      beatLevelTarget = beatActive ? level : 0;
      if (source.side === -1 || source.side === 1) beatSide = source.side;
      if (Number.isFinite(Number(source.beats))) beatBeats = Math.max(0, Math.round(Number(source.beats)));
      if (!beatActive && pulse <= 0 && level <= 0) {
        beatPulseIncoming = 0;
      }
      return { active: beatActive, pulse: beatPulse, level: beatLevel, side: beatSide };
    }

    function advanceWeights(dt) {
      const step = clamp01(dt / TRANSITION_SECONDS);
      let total = 0;
      for (const state of STATES) {
        const target = state === visual ? 1 : 0;
        const delta = target - weights[state];
        if (Math.abs(delta) <= step) weights[state] = target;
        else weights[state] += Math.sign(delta) * step;
        weights[state] = clamp01(weights[state]);
        total += weights[state];
      }
      if (total <= 0) {
        weights.idle = 1;
        weights.play = 0;
        weights.sleep = 0;
        return;
      }
      for (const state of STATES) weights[state] /= total;
    }

    function update(dtInput, timeInput) {
      const dt = clamp(Number.isFinite(Number(dtInput)) ? Number(dtInput) : 0, 0, 0.1);
      currentTime = Number.isFinite(Number(timeInput))
        ? Number(timeInput)
        : currentTime + dt;

      advanceWeights(dt);

      // 桌面散步步态：移动时平滑进入，结束后约 0.18s 回正；reduced-motion 由模型层关闭步态、保留窗口平移。
      const roamAlpha = 1 - Math.exp(-dt * (roamActive ? 14 : 18));
      roamBlend += ((roamActive ? 1 : 0) - roamBlend) * roamAlpha;
      if (!roamActive && roamBlend < 0.001) roamBlend = 0;
      else if (roamActive && roamBlend > 0.999) roamBlend = 1;
      const roaming = roamActive || roamBlend > 0.02;
      if (roaming) {
        roamPhase += dt * roamStepHz() * Math.PI;
        if (roamPhase >= Math.PI * 2) roamPhase %= Math.PI * 2;
      }
      // 移动中临时唤醒：把睡眠权重按步态混合比例转给待机，脚步结束后再平滑恢复睡姿。
      const poseWeights = { idle: weights.idle, play: weights.play, sleep: weights.sleep };
      if (roamBlend > 0.001 && poseWeights.sleep > 0.001) {
        const wake = poseWeights.sleep * roamBlend;
        poseWeights.sleep -= wake;
        poseWeights.idle += wake;
        if (poseWeights.sleep < 0.001) poseWeights.sleep = 0;
      }

      // 点击开心时间线（叠加在当前状态之上，不打断状态权重）
      if (happyActive) {
        const elapsed = currentTime - happyStart;
        if (elapsed >= HAPPY_DURATION || elapsed < 0) {
          happyActive = false;
          happyT = 0;
        } else {
          happyT = clamp01(elapsed / HAPPY_DURATION);
        }
      }
      const happy = happyActive
        ? { active: true, t: happyT, ...computeHappyCurves(happyT) }
        : { active: false, t: 0, jump: 0, squash: 0, armsUp: 0, squint: 0 };

      // 视线平滑
      const gazeAlpha = 1 - Math.exp(-dt * 10);
      gazeSmooth.x += (gazeTarget.x - gazeSmooth.x) * gazeAlpha;
      gazeSmooth.y += (gazeTarget.y - gazeSmooth.y) * gazeAlpha;
      const gazeStrength = clamp01(1 - poseWeights.sleep) * (happy.active ? 0.25 : 1);
      const gaze = {
        x: gazeSmooth.x,
        y: gazeSmooth.y,
        strength: gazeStrength,
        yawDeg: gazeSmooth.x * MAX_GAZE_DEG * gazeStrength,
        pitchDeg: gazeSmooth.y * MAX_GAZE_DEG * gazeStrength,
      };

      // 自动眨眼（偶尔连眨两下）+ 随机微动作；睡眠时由模型层强制闭眼，reduced-motion 只降低幅度。
      if (currentTime >= blinkNext) {
        blinkStart = currentTime;
        blinkNext = currentTime + 1.9 + clamp01(rng()) * 2.0;
        doubleBlinkAt = rng() < 0.28 ? currentTime + BLINK_DURATION + 0.11 : -Infinity;
      } else if (doubleBlinkAt > 0 && currentTime >= doubleBlinkAt) {
        doubleBlinkAt = -Infinity;
        blinkStart = currentTime;
      }
      const blinkElapsed = currentTime - blinkStart;
      let eyeOpen = 1;
      if (blinkElapsed >= 0 && blinkElapsed < BLINK_DURATION) {
        eyeOpen = 1 - 0.94 * Math.sin(Math.PI * (blinkElapsed / BLINK_DURATION));
      }

      // 自主行为导演：待机和听歌时都会触发（听歌时动作叠加在播放摇摆上）；暂停睡觉 / 点击开心会抑制并清理当前动作。
      const behaviorResult = behavior
        ? behavior.update(dt, currentTime, {
            visual,
            gazeX: gazeSmooth.x,
            gazeY: gazeSmooth.y,
          })
        : { action: null, event: null, actionEvent: null, suppressedMicro: false };
      // 移动期间不叠加自主动作 / 手动互动动作，只保留气泡事件；结束后由导演层重新排期。
      const action = roaming ? null : behaviorResult.action;
      const event = behaviorResult.event;
      if (event) lastEvent = event;
      const actionEvent = roaming ? null : behaviorResult.actionEvent || null;
      if (actionEvent) lastActionEvent = actionEvent;
      const actionSuppressesMicro =
        Boolean(action) || Boolean(behaviorResult.suppressedMicro && behavior) || roaming;

      // 随机待机小动作：抖耳 / 左右张望 / 小幅晃身；完整自主动作播放时不叠加无意义的小抖动。
      // 完整动作结束后重新给一段 3.2~6 秒冷却，避免大动作刚结束的同帧立刻接一个小动作。
      let micro = null;
      if (actionSuppressesMicro) {
        microStart = -Infinity;
        microSuppressedLastFrame = true;
      } else {
        if (microSuppressedLastFrame) {
          microSuppressedLastFrame = false;
          microStart = -Infinity;
          microNext = Math.max(microNext, currentTime + 2.6 + clamp01(rng()) * 2.0);
        }
        if (currentTime >= microNext) {
          microStart = currentTime;
          microKind = pickMicroKind();
          microSerial += 1;
          microNext = currentTime + 2.4 + clamp01(rng()) * 2.0;
        }
        const microElapsed = currentTime - microStart;
        if (microElapsed >= 0 && microElapsed < MICRO_DURATION) {
          const t = microElapsed / MICRO_DURATION;
          micro = {
            kind: microKind,
            serial: microSerial,
            t,
            amp: Math.sin(Math.PI * t),
          };
        }
      }

      // 节拍脉冲：190ms 衰减；新广播的 pulse 作为下限托底，避免掉帧时丢失拍点。
      beatPulse = Math.max(beatPulse * Math.exp(-dt / 0.19), beatPulseIncoming);
      if (beatPulse < 0.003) beatPulse = 0;
      beatPulseIncoming = 0;
      const levelAlpha = 1 - Math.exp(-dt * (beatLevelTarget > beatLevel ? 12 : 5));
      beatLevel += (beatLevelTarget - beatLevel) * levelAlpha;
      if (beatLevel < 0.003) beatLevel = 0;
      const beat = {
        active: beatActive,
        pulse: clamp01(beatPulse),
        level: clamp01(beatLevel),
        side: beatSide,
        beats: beatBeats,
      };

      const roam = {
        active: roamActive,
        direction: roamDirection,
        mode: roamMode,
        durationMs: roamDurationMs,
        startedAt: roamStartedAt,
        speed: roamSpeed,
        elapsedMs: roamElapsedMs,
        blend: roamBlend,
        phase: roamPhase,
        stepHz: roamStepHz(),
      };

      return {
        time: currentTime,
        visual,
        weights: poseWeights,
        reducedMotion,
        happy,
        gaze,
        blink: { open: clamp(eyeOpen, 0.08, 1) },
        micro,
        beat,
        mood: { ...mood },
        roam,
        action,
        event,
        actionEvent,
      };
    }

    function getState() {
      return {
        time: currentTime,
        visual,
        reducedMotion,
        weights: { ...weights },
        happyActive,
        happyT,
        gazeTarget: { ...gazeTarget },
        gazeSmooth: { ...gazeSmooth },
        microKind,
        lastEvent,
        lastActionEvent,
        behavior: behavior ? behavior.getState() : null,
        beat: {
          active: beatActive,
          pulse: beatPulse,
          level: beatLevel,
          side: beatSide,
          beats: beatBeats,
        },
        mood: { ...mood },
        roam: {
          active: roamActive,
          direction: roamDirection,
          mode: roamMode,
          durationMs: roamDurationMs,
          speed: roamSpeed,
          blend: Number(roamBlend.toFixed(3)),
          phase: Number(roamPhase.toFixed(3)),
          stepHz: Number(roamStepHz().toFixed(3)),
        },
      };
    }

    return {
      setVisual,
      setReducedMotion,
      setAutonomy,
      setNickname,
      setGaze,
      setBeat,
      setMood,
      setRoam,
      triggerHappy,
      triggerAction,
      update,
      getState,
    };
  }

  return {
    STATES,
    MAX_GAZE_DEG,
    HAPPY_DURATION,
    TRANSITION_SECONDS,
    ROAM_STEP_PX,
    ROAM_STEP_MIN_SEC,
    ROAM_STEP_MAX_SEC,
    BLINK_DURATION,
    MICRO_DURATION,
    MICRO_KINDS,
    normalizeVisual,
    shouldUse3D,
    clampGaze,
    computeHappyCurves,
    createAnimCore,
  };
});