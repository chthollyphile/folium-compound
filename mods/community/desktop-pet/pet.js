(() => {
  'use strict';

  // 桌面宠物 · 渲染层（M6 v0.7）
  // 状态由主进程通过 preload 最小桥推送；本页负责内置 3D 噜噜 / 自定义 2D 形象渲染、状态动画、气泡（歌词与 M6 自主冒泡）、M4 节拍律动、M6 互动（摸摸头/喂橘子/泡澡）与桌面散步表现、点击反馈与拖动输入。

  const api = window.desktopPet;
  const stage = document.getElementById('stage');
  const pet = document.getElementById('pet');
  const petRig = document.getElementById('petRig');
  const petArt = document.getElementById('petArt');
  let canvas3d = document.getElementById('pet3d');
  const pet3dError = document.getElementById('pet3dError');
  const roamDust = document.getElementById('roamDust');
  let roamDustTimer = null;
  const bubble = document.getElementById('bubble');
  const bubbleText = document.getElementById('bubbleText');
  const VISUAL_STATES = ['idle', 'play', 'sleep'];
  const CUSTOM_SKIN_RE = /^custom-[a-z0-9-]{3,40}$/;
  const PET3D_RETRY_WINDOW_MS = 60000;
  const PET3D_RETRY_LIMIT = 3;

  const state = {
    lastSkin: '',
    lastVisual: 'idle',
    happy: false,
    happyTimer: null,
    bubbleTimer: null,
    currentBubble: '',
    bubbleKind: '',
    bubbleVisible: false,
    lastSongKey: '',
    lyricFontSize: 14,
    payload: null,
    rpcReady: false,
    clientReady: false,
    skinsRevision: 0,
    skinLabel: '',
    customAssetsReady: false,
    assetError: '',
    autonomy: true,
    autonomousBubble: true,
    desktopRoam: true,
    petNickname: '',
    doubleClickAction: 'openFolia',
    resting: false,
    lastEmoteAction: '',
    luluOutfit: 'classic',
    luluAutoOutfit: true,
    luluOutfitIntervalMin: 10,
    outfitTimer: null,
    outfitNextAt: 0,
    outfitDeck: null,
    outfitDeckKey: '',
    outfitSwitching: false,
    outfitPendingAuto: '',
    outfitPendingAt: 0,
    outfitSwitchTimer: null,
    actionBusyUntil: 0,
    roam: {
      active: false,
      direction: 1,
      mode: 'walk',
      durationMs: 0,
      startedAt: 0,
      distance: 0,
      speed: 45,
      elapsedMs: 0,
      stepMs: 500,
    },
    roamDustSig: '',
    bathing: false,
    bathTimer: null,
    lastInteraction: null,
    sizePx: 140,
    use3d: false,
    renderMode: '3d',
    webglError: '',
    pet3d: null,
    pet3dInitFailed: false,
    pet3dRetryTimer: null,
    pet3dFailureTimes: [],
    reducedMotion: false,
    lastGaze: { x: 0, y: 0 },
    beat: { active: false, pulse: 0, level: 0, beats: 0, side: 1, beatAt: 0 },
    mood: null,
    moodKey: 'none',
    playbackCover: { rev: -1, songKey: '', cover: '' },
    playbackCoverKey: '',
    beatRaf: 0,
    beatTransform: '',
    beatAppliedAt: 0,
    emoteTimer: null,
    lastEmote: '',
  };

  const MOOD_IDS = ['energetic', 'sweet', 'calm', 'nostalgic', 'focus'];
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  state.reducedMotion = Boolean(motionQuery && motionQuery.matches);

  // 自定义形象图片地址来自主进程（用户数据目录）；内置噜噜只使用实时 3D 渲染。
  const customAssets = new Map();
  const customRequests = new Map();
  const customErrors = new Map();

  // ---------- 图片与状态 ----------

  function normalizeSkin(skin) {
    if (isBuiltinSkin(skin)) return 'lulu';
    if (typeof skin === 'string' && CUSTOM_SKIN_RE.test(skin)) return skin;
    return 'lulu';
  }

  function isBuiltinSkin(skin) {
    return skin === 'lulu';
  }

  function uses2DArt(skin = state.lastSkin) {
    return !isBuiltinSkin(normalizeSkin(skin));
  }

  function normalizeVisual(visual) {
    return VISUAL_STATES.includes(visual) ? visual : 'idle';
  }

  function ensureCustomAssets(skin, revision) {
    if (isBuiltinSkin(skin) || !CUSTOM_SKIN_RE.test(skin)) return;
    if (!api || typeof api.getSkinAssets !== 'function') return;
    const cached = customAssets.get(skin);
    if (cached && cached.revision === revision) return;
    if (customRequests.get(skin) === revision) return;
    if (customErrors.get(skin) === revision) return;
    customRequests.set(skin, revision);
    api
      .getSkinAssets(skin)
      .then((result) => {
        if (customRequests.get(skin) !== revision) return;
        customRequests.delete(skin);
        if (!result || result.ok !== true || !result.assets || !result.assets.idle) {
          customErrors.set(skin, revision);
          if (normalizeSkin(state.lastSkin) === skin) applyArt();
          return;
        }
        customAssets.set(skin, { revision, assets: result.assets });
        customErrors.delete(skin);
        for (const src of new Set(Object.values(result.assets))) {
          const img = new Image();
          img.src = src;
        }
        if (normalizeSkin(state.lastSkin) === skin) {
          applyStageClasses();
          applyArt();
        }
      })
      .catch(() => {
        if (customRequests.get(skin) === revision) {
          customRequests.delete(skin);
          customErrors.set(skin, revision);
        }
        if (normalizeSkin(state.lastSkin) === skin) applyArt();
      });
  }

  function applyStageClasses() {
    const skin = normalizeSkin(state.lastSkin);
    const visual = state.resting ? 'sleep' : normalizeVisual(state.lastVisual);
    const skinKind = isBuiltinSkin(skin) ? skin : 'custom';
    stage.classList.remove(
      'skin-lulu',
      'skin-custom',
      'state-idle',
      'state-play',
      'state-sleep',
      'is-happy',
      'is-roaming',
      'roam-left',
      'roam-right',
      'is-jogging',
      'is-bathing',
      'is-resting',
    );
    stage.classList.add(`skin-${skinKind}`, `state-${visual}`);
    if (state.resting) stage.classList.add('is-resting');
    if (state.happy) stage.classList.add('is-happy');
    if (state.bathing) stage.classList.add('is-bathing');
    if (state.roam && state.roam.active) {
      stage.classList.add('is-roaming', state.roam.direction < 0 ? 'roam-left' : 'roam-right');
      if (state.roam.mode === 'jog') stage.classList.add('is-jogging');
    }
    stage.dataset.skin = skin;
    stage.dataset.skinKind = skinKind;
    stage.dataset.state = visual;
    stage.dataset.roam = state.roam && state.roam.active ? '1' : '0';
    stage.dataset.roamMode = state.roam && state.roam.active ? state.roam.mode : '';
    stage.dataset.bathing = state.bathing ? '1' : '0';
  }

  function resolveAssetSrc(skin, assetState) {
    if (isBuiltinSkin(skin)) return '';
    const cached = customAssets.get(skin);
    if (cached && cached.assets) {
      return cached.assets[assetState] || cached.assets.idle || '';
    }
    return '';
  }

  function applyArt() {
    const skin = normalizeSkin(state.lastSkin);
    if (isBuiltinSkin(skin)) {
      if (petArt.hasAttribute('src')) petArt.removeAttribute('src');
      petArt.dataset.skin = 'lulu';
      petArt.dataset.state = '';
      state.customAssetsReady = false;
      state.assetError = '';
      return;
    }
    const visual = state.resting ? 'sleep' : normalizeVisual(state.lastVisual);
    const assetState = state.happy ? 'happy' : visual;
    // 移动中即使在暂停（睡眠）状态，也临时换回清醒的待机图并隐藏 Zzz；停下后再恢复睡姿。
    const displayAssetState = state.roam.active && assetState === 'sleep' ? 'idle' : assetState;
    let src = resolveAssetSrc(skin, displayAssetState);
    if (state.assetError && src === state.assetError) {
      const cached = customAssets.get(skin);
      const idle = cached && cached.assets ? cached.assets.idle || '' : '';
      src = idle && idle !== state.assetError ? idle : '';
    } else if (src !== state.assetError) {
      state.assetError = '';
    }
    if (src) {
      if (petArt.getAttribute('src') !== src) petArt.setAttribute('src', src);
    } else if (petArt.hasAttribute('src')) {
      petArt.removeAttribute('src');
    }
    petArt.dataset.skin = skin;
    petArt.dataset.state = displayAssetState;
    state.customAssetsReady = customAssets.has(skin);
  }

  petArt.addEventListener('error', () => {
    const current = petArt.getAttribute('src') || '';
    if (!current || !CUSTOM_SKIN_RE.test(state.lastSkin)) return;
    state.assetError = current;
    const cached = customAssets.get(state.lastSkin);
    const idle = cached && cached.assets ? cached.assets.idle || '' : '';
    if (idle && idle !== current) {
      petArt.setAttribute('src', idle);
    } else {
      petArt.removeAttribute('src');
    }
  });

  // ---------- 内置 3D 噜噜渲染（无 2D 回退，失败时只提示并允许重试） ----------

  function sync3DErrorUi() {
    const visible = !state.payload || state.payload.visible !== false;
    const show = Boolean(
      state.pet3dInitFailed &&
        visible &&
        isBuiltinSkin(normalizeSkin(state.lastSkin)),
    );
    stage.classList.toggle('is-3d-error', show);
    if (pet3dError) {
      pet3dError.hidden = !show;
      pet3dError.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
  }

  function retryPet3DNow() {
    if (!isBuiltinSkin(normalizeSkin(state.lastSkin))) return;
    resetPet3DRecovery();
    state.renderMode = '3d';
    applyRendererMode();
  }

  function disposePet3D() {
    const broken = state.pet3d;
    state.pet3d = null;
    if (broken && typeof broken.dispose === 'function') {
      try {
        broken.dispose();
      } catch {
        // 忽略清理异常
      }
    }
  }

  // 3D 上下文丢失或初始化失败后换一块全新 canvas：同一个 canvas 上的 lost 上下文会被 getContext 复用，
  // 原 canvas 上重试往往拿不回可用上下文；旧节点移除后由浏览器回收其 WebGL 资源。
  function renewPet3DCanvas() {
    const previous = canvas3d;
    const next = document.createElement('canvas');
    next.id = 'pet3d';
    next.className = 'pet-3d';
    next.setAttribute('aria-hidden', 'true');
    if (previous && previous.parentNode) {
      previous.parentNode.replaceChild(next, previous);
    } else {
      pet.appendChild(next);
    }
    canvas3d = next;
    return next;
  }

  function clearPet3DRetry() {
    if (state.pet3dRetryTimer) {
      clearTimeout(state.pet3dRetryTimer);
      state.pet3dRetryTimer = null;
    }
  }

  function resetPet3DRecovery() {
    clearPet3DRetry();
    state.pet3dFailureTimes = [];
    state.pet3dInitFailed = false;
    state.webglError = '';
  }

  function setRenderModeFallback(error, options = {}) {
    state.webglError = String((error && error.message) || error || '3D 渲染不可用');
    state.pet3dInitFailed = true;
    disposePet3D();
    renewPet3DCanvas();
    state.use3d = false;
    state.renderMode = '3d-error';
    stage.classList.remove('is-3d');
    stage.dataset.renderMode = '3d-error';
    applyStageClasses();
    applyArt();
    sync3DErrorUi();
    syncRoamDust(true);
    clearPet3DRetry();
    if (options.retryable === false) return;
    const now = Date.now();
    state.pet3dFailureTimes = state.pet3dFailureTimes.filter((ts) => now - ts < PET3D_RETRY_WINDOW_MS);
    state.pet3dFailureTimes.push(now);
    if (state.pet3dFailureTimes.length >= PET3D_RETRY_LIMIT) return;
    const attempt = state.pet3dFailureTimes.length;
    state.pet3dRetryTimer = setTimeout(() => {
      state.pet3dRetryTimer = null;
      if (!state.payload) return;
      state.pet3dInitFailed = false;
      state.webglError = '';
      applyRendererMode();
    }, 900 * attempt);
  }

  // 造型只跟随用户选择与自动轮换；听歌时不强制切卡拉OK，卡拉OK 本身也会自然轮换到。
  function displayOutfit() {
    return normalizeOutfit(state.luluOutfit);
  }

  function ensurePet3D() {
    if (state.pet3d) return state.pet3d;
    if (state.pet3dInitFailed) return null;
    if (!window.Pet3D || typeof window.Pet3D.create !== 'function') {
      setRenderModeFallback(new Error('3D 渲染模块未加载'), { retryable: false });
      return null;
    }
    try {
      const instance = window.Pet3D.create(canvas3d, {
        model: 'lulu',
        outfit: displayOutfit(),
        nickname: state.petNickname,
        autonomy: state.autonomy,
        onBubble: (text, event) => handleAutonomousBubble(text, event),
        onAction: (event) => handleAutonomousAction(event),
        onContextLost: (error) => setRenderModeFallback(error || new Error('WebGL context lost')),
      });
      if (state.pet3dInitFailed) {
        if (instance && typeof instance.dispose === 'function') {
          try {
            instance.dispose();
          } catch {
            // 忽略
          }
        }
        return null;
      }
      state.pet3d = instance;
      if (typeof instance.setCover === 'function') {
        instance.setCover({ ...state.playbackCover });
      }
      return state.pet3d;
    } catch (error) {
      setRenderModeFallback(error, { retryable: true });
      return null;
    }
  }

  function normalizePlaybackCover(payload) {
    const raw = payload && typeof payload === 'object' ? payload : {};
    const rawRev = Number(raw.rev);
    const rev = Number.isFinite(rawRev) ? Math.max(0, Math.round(rawRev)) : 0;
    const songKey = String(raw.songKey || '');
    const cover = typeof raw.cover === 'string' && /^data:image\//i.test(raw.cover) ? raw.cover : '';
    return { rev, songKey, cover };
  }

  function pushPlaybackCoverTo3D() {
    if (!state.use3d || !state.pet3d) return;
    if (typeof state.pet3d.setCover !== 'function') return;
    state.pet3d.setCover({ ...state.playbackCover });
  }

  // 封面事件与启动拉取可能同时到达：按 rev + 歌名 + 长度去重，避免重复解码同一张封面。
  function applyPlaybackCover(payload) {
    const next = normalizePlaybackCover(payload);
    const key = `${next.rev}|${next.songKey}|${next.cover.length}`;
    if (key === state.playbackCoverKey) return false;
    state.playbackCover = next;
    state.playbackCoverKey = key;
    pushPlaybackCoverTo3D();
    return true;
  }

  function has3DModel(skin) {
    if (!window.THREE || !window.Pet3D) return false;
    return skin === 'lulu' && Boolean(window.Pet3DLulu);
  }

  function want3D() {
    const skin = normalizeSkin(state.lastSkin);
    const hasThree = has3DModel(skin);
    if (window.Pet3DAnim && typeof window.Pet3DAnim.shouldUse3D === 'function') {
      return window.Pet3DAnim.shouldUse3D({
        skin,
        hasThree,
        hasWebGL: hasThree,
        failed: state.pet3dInitFailed,
      });
    }
    return Boolean(skin === 'lulu' && hasThree && !state.pet3dInitFailed);
  }

  function roamFor3D() {
    const roam = state.roam;
    return {
      active: Boolean(roam && roam.active),
      direction: roam && roam.direction === -1 ? -1 : 1,
      mode: roam && roam.mode === 'jog' ? 'jog' : 'walk',
      durationMs: roam ? roam.durationMs : 0,
      startedAt: roam ? roam.startedAt : 0,
      speed: roam ? roam.speed : 45,
      elapsedMs: roam ? roam.elapsedMs : 0,
    };
  }

  // 2D 尘土：走路每步散开两粒，小跑每步三粒且更远；方向与窗口移动方向相反；3D / reduced-motion 不生成。
  function spawnRoamDust() {
    if (!roamDust || !state.roam.active || !uses2DArt() || state.reducedMotion) return;
    const away = state.roam.direction < 0 ? 1 : -1;
    const jogging = state.roam.mode === 'jog';
    const puffs = jogging ? 3 : 2;
    for (let i = 0; i < puffs; i += 1) {
      const puff = document.createElement('span');
      puff.className = 'roam-dust-puff';
      const reach = ((jogging ? 15 : 11) + Math.random() * (jogging ? 15 : 10)) * away;
      const rise = -((jogging ? 5 : 3) + Math.random() * (jogging ? 7 : 5));
      puff.style.left = `${(46.5 + Math.random() * 7).toFixed(1)}%`;
      puff.style.setProperty('--dust-dx', `${reach.toFixed(1)}px`);
      puff.style.setProperty('--dust-dy', `${rise.toFixed(1)}px`);
      puff.style.animationDelay = `${i * (jogging ? 55 : 70)}ms`;
      roamDust.appendChild(puff);
      setTimeout(() => puff.remove(), 820);
    }
  }

  function syncRoamDust(force = false) {
    const is2D = uses2DArt();
    const should = state.roam.active && is2D && !state.reducedMotion;
    const sig = `${should ? 1 : 0}|${state.roam.direction}|${state.roam.mode}|${state.roam.stepMs}|${is2D ? '2d' : '3d'}|${state.reducedMotion ? 'r' : 'n'}`;
    if (!force && sig === state.roamDustSig) return;
    state.roamDustSig = sig;
    if (roamDustTimer) {
      clearInterval(roamDustTimer);
      roamDustTimer = null;
    }
    if (roamDust) roamDust.replaceChildren();
    if (!should) return;
    spawnRoamDust();
    roamDustTimer = setInterval(spawnRoamDust, state.roam.stepMs);
  }

  function applyRendererMode() {
    const visible = !state.payload || state.payload.visible !== false;
    let active3d = want3D() && visible;

    if (active3d) {
      const inst = ensurePet3D();
      if (!inst) active3d = false;
    }

    if (active3d && state.pet3d) {
      state.use3d = true;
      state.renderMode = '3d';
      state.webglError = '';
      stage.classList.remove('is-3d-error');
      stage.classList.add('is-3d');
      stage.dataset.renderMode = '3d';
      sync3DErrorUi();
      state.pet3d.setState({
        visual: state.resting ? 'sleep' : normalizeVisual(state.lastVisual),
        size: state.sizePx,
        reducedMotion: state.reducedMotion,
        autonomy: state.autonomy,
        nickname: state.petNickname,
        outfit: displayOutfit(),
        roam: roamFor3D(),
      });
      state.pet3d.setGaze(state.lastGaze.x, state.lastGaze.y);
      pushBeatTo3D();
      pushMoodTo3D();
      pushPlaybackCoverTo3D();
      state.pet3d.setActive(true);
      return;
    }

    if (state.pet3d) {
      state.pet3d.setActive(false);
    }
    state.use3d = false;
    const builtin = isBuiltinSkin(normalizeSkin(state.lastSkin));
    if (builtin && !state.pet3dInitFailed) {
      // 窗口暂时隐藏时仍保持 3D 舞台，避免重新显示时闪出空白 2D 层。
      state.renderMode = '3d';
      stage.classList.add('is-3d');
      stage.dataset.renderMode = '3d';
    } else {
      state.renderMode = builtin ? '3d-error' : '2d';
      stage.classList.remove('is-3d');
      stage.dataset.renderMode = state.renderMode;
    }
    sync3DErrorUi();
  }

  function syncReducedMotion() {
    state.reducedMotion = Boolean(motionQuery && motionQuery.matches);
    if (state.use3d && state.pet3d) {
      state.pet3d.setState({
        visual: state.resting ? 'sleep' : normalizeVisual(state.lastVisual),
        size: state.sizePx,
        reducedMotion: state.reducedMotion,
        autonomy: state.autonomy,
        nickname: state.petNickname,
        outfit: displayOutfit(),
        roam: roamFor3D(),
      });
    }
    syncBeatLoop();
    syncRoamDust(true);
  }

  // ---------- M4 节拍律动：2D 层独立变换 + 3D 参数 ----------

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function beatSettings() {
    const config = (state.payload && state.payload.config) || {};
    const enabled = config.beatReactive !== false;
    const intensity = clampNumber(config.beatIntensity, 20, 100, 60);
    return { enabled, intensity, gain: (intensity / 60) * moodBeatGain() };
  }

  function moodBeatGain() {
    const mood = state.mood;
    if (!mood || !mood.active) return 1;
    return clampNumber(mood.beatGain, 0.5, 1.45, 1);
  }

  // ---------- 0.9.3 歌曲氛围：校验主进程下发的氛围状态，映射为柔光晕 / 粒子 / 3D 灯光 ----------

  function hexToRgbTriplet(hex) {
    const match = HEX_COLOR_RE.test(String(hex || '')) ? String(hex).slice(1) : 'ffffff';
    const value = parseInt(match, 16);
    return `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`;
  }

  function normalizeMood(input) {
    const raw = input && typeof input === 'object' ? input : null;
    const active = Boolean(raw && raw.active === true && raw.enabled !== false && MOOD_IDS.includes(raw.id));
    const pick = (value, fallback) =>
      HEX_COLOR_RE.test(String(value || '')) ? String(value).toLowerCase() : fallback;
    if (!active) {
      return {
        active: false,
        enabled: Boolean(raw && raw.enabled !== false),
        id: 'none',
        label: '',
        color: '#ffffff',
        accent: '#ffffff',
        glow: '#ffffff',
        intensity: 0,
        beatGain: 1,
        bpm: 0,
      };
    }
    return {
      active: true,
      enabled: true,
      id: raw.id,
      label: String(raw.label || '').slice(0, 16),
      color: pick(raw.color, '#ffffff'),
      accent: pick(raw.accent, '#ffffff'),
      glow: pick(raw.glow || raw.color, '#ffffff'),
      intensity: clampNumber(raw.intensity, 0, 1, 0.5),
      beatGain: clampNumber(raw.beatGain, 0.5, 1.45, 1),
      bpm: Math.max(0, Math.round(clampNumber(raw.bpm, 0, 240, 0))),
    };
  }

  function applyMoodVisual() {
    const mood = state.mood;
    const active = Boolean(mood && mood.active);
    const key = active
      ? `${mood.id}|${mood.color}|${mood.accent}|${mood.glow}|${mood.intensity.toFixed(3)}`
      : 'none';
    if (key === state.moodKey) return;
    state.moodKey = key;
    if (!active) {
      stage.dataset.mood = 'none';
      stage.classList.remove('mood-active');
      stage.style.setProperty('--mood-strength', '0');
      return;
    }
    stage.dataset.mood = mood.id;
    stage.classList.add('mood-active');
    stage.style.setProperty('--mood-color', mood.color);
    stage.style.setProperty('--mood-accent', mood.accent);
    stage.style.setProperty('--mood-glow', mood.glow);
    stage.style.setProperty('--mood-color-rgb', hexToRgbTriplet(mood.color));
    stage.style.setProperty('--mood-accent-rgb', hexToRgbTriplet(mood.accent));
    stage.style.setProperty('--mood-glow-rgb', hexToRgbTriplet(mood.glow));
    stage.style.setProperty('--mood-strength', mood.intensity.toFixed(3));
  }

  function pushMoodTo3D() {
    if (!state.use3d || !state.pet3d || typeof state.pet3d.setMood !== 'function') return;
    state.pet3d.setMood(state.mood);
  }

  function beatFor3D() {
    const { enabled, gain } = beatSettings();
    const allow = enabled && state.lastVisual === 'play';
    if (!allow) {
      return { active: false, pulse: 0, level: 0, side: 1 };
    }
    return {
      active: Boolean(state.beat.active),
      pulse: Math.min(1, Math.max(0, state.beat.pulse * gain)),
      level: Math.min(1, Math.max(0, state.beat.level * gain)),
      side: state.beat.side < 0 ? -1 : 1,
    };
  }

  function pushBeatTo3D() {
    if (!state.use3d || !state.pet3d || typeof state.pet3d.setBeat !== 'function') return;
    state.pet3d.setBeat(beatFor3D());
  }

  function computeBeatTransform(now) {
    const { enabled, gain } = beatSettings();
    if (!enabled || !uses2DArt() || state.lastVisual !== 'play') return '';
    const motion = state.reducedMotion ? 0.45 : 1;
    const pulse = Math.min(1, Math.max(0, state.beat.pulse * gain));
    const level = Math.min(1, Math.max(0, state.beat.level * gain));
    if (pulse < 0.004 && level < 0.008) return '';
    // 脉冲突起时向上小跳 + 轻微压缩拉伸，左右按拍交替倾斜；持续能量给一点点呼吸式晃动。
    const hop = pulse * 5.4 * motion;
    const squash = pulse * 3.4 * motion;
    const beatTilt = state.beat.side * pulse * 2.6 * motion;
    const levelTilt = Math.sin(now * 0.0042) * level * 1.35 * motion;
    const tilt = Math.max(-5, Math.min(5, beatTilt + levelTilt));
    const scaleX = 1 + (squash / 100) * 0.55;
    const scaleY = 1 - (squash / 100) * 0.8;
    return `translateY(${(-hop).toFixed(2)}%) rotate(${tilt.toFixed(2)}deg) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
  }

  function applyBeatTransform(transform) {
    const next = transform || '';
    if (next === state.beatTransform) return;
    state.beatTransform = next;
    state.beatAppliedAt = performance.now();
    if (petRig) petRig.style.transform = next;
  }

  function stopBeatLoop(reset = true) {
    if (state.beatRaf) {
      cancelAnimationFrame(state.beatRaf);
      state.beatRaf = 0;
    }
    if (reset) applyBeatTransform('');
  }

  function beatTick(now) {
    state.beatRaf = 0;
    const { enabled } = beatSettings();
    if (!enabled || !uses2DArt() || state.lastVisual !== 'play') {
      applyBeatTransform('');
      return;
    }
    applyBeatTransform(computeBeatTransform(now));
    if (state.beat.active || state.beat.pulse > 0.004 || state.beat.level > 0.008) {
      state.beatRaf = requestAnimationFrame(beatTick);
    }
  }

  function syncBeatLoop() {
    const { enabled } = beatSettings();
    const want = Boolean(
      enabled &&
        uses2DArt() &&
        state.lastVisual === 'play' &&
        (state.beat.active || state.beat.pulse > 0.004 || state.beat.level > 0.008),
    );
    if (!want) {
      stopBeatLoop(true);
      return;
    }
    if (!state.beatRaf) state.beatRaf = requestAnimationFrame(beatTick);
  }

  // ---------- 气泡 ----------
  // 歌词与歌名由主进程的透明侧边浮窗显示，不再遮挡桌宠脸部；自主短句仍显示在桌宠页面内。

  function usesSideBubble(kind) {
    return kind === 'lyric' || kind === 'song';
  }

  function syncSideBubble(text, kind, visible) {
    if (!api || typeof api.command !== 'function') return;
    api.command('bubble-sync', {
      visible: Boolean(visible),
      text: String(text || ''),
      kind: String(kind || 'lyric'),
    });
  }

  function hideBubble() {
    const wasVisible = state.bubbleVisible;
    bubble.classList.remove('show');
    bubbleText.textContent = '';
    bubble.removeAttribute('data-kind');
    state.currentBubble = '';
    state.bubbleKind = '';
    state.bubbleVisible = false;
    if (wasVisible) syncSideBubble('', '', false);
  }

  function showBubble(text, duration = 0, kind = 'lyric') {
    const value = String(text || '').trim();
    if (!value) {
      hideBubble();
      return;
    }
    const overlay = usesSideBubble(kind);
    if (state.currentBubble === value && state.bubbleVisible) {
      const kindChanged = state.bubbleKind !== kind;
      state.bubbleKind = kind;
      bubble.dataset.kind = kind;
      if (overlay) {
        bubble.classList.remove('show');
        if (kindChanged) syncSideBubble(value, kind, true);
      } else if (kindChanged) {
        bubble.classList.add('show');
        syncSideBubble('', '', false);
      }
      return;
    }
    state.currentBubble = value;
    state.bubbleKind = kind;
    state.bubbleVisible = true;
    bubble.dataset.kind = kind;
    bubbleText.textContent = value;
    if (overlay) {
      bubble.classList.remove('show');
      syncSideBubble(value, kind, true);
    } else {
      bubble.classList.add('show');
      syncSideBubble('', '', false);
    }
    if (state.bubbleTimer) {
      clearTimeout(state.bubbleTimer);
      state.bubbleTimer = null;
    }
    if (duration > 0) {
      state.bubbleTimer = setTimeout(() => {
        state.bubbleTimer = null;
        if (state.payload) updateBubble(state.payload);
      }, duration);
    }
  }

  function updateBubble(payload) {
    const snapshot = payload && payload.snapshot ? payload.snapshot : null;
    const config = (payload && payload.config) || {};
    const bubbleEnabled = config.lyricBubble !== false;
    const song = snapshot && snapshot.song ? String(snapshot.song).trim() : '';
    const artist = snapshot && snapshot.artist ? String(snapshot.artist).trim() : '';
    const lyric = snapshot && snapshot.lyric ? String(snapshot.lyric).trim() : '';
    const playing = Boolean(snapshot && snapshot.state === 'playing');

    const songKey = song ? `${song}\u0000${artist}` : '';
    if (songKey && songKey !== state.lastSongKey) {
      state.lastSongKey = songKey;
      const title = artist ? `♪ ${song} · ${artist}` : `♪ ${song}`;
      showBubble(title, 3600, 'song');
      return;
    }
    if (!song) {
      state.lastSongKey = '';
      if (!state.bubbleTimer) hideBubble();
      return;
    }
    if (!playing) {
      if (!state.bubbleTimer) hideBubble();
      return;
    }
    if (lyric && bubbleEnabled) {
      if (!state.bubbleTimer) showBubble(lyric, 0, 'lyric');
    } else if (!state.bubbleTimer) {
      hideBubble();
    }
  }

  // 3D 噜噜自主行为在待机时偶尔冒出的短句。有睡眠、休息或短时气泡时让路。
  // 听歌时保留常驻歌词气泡，不再用自主短句覆盖，动作反馈改走头顶小表情。
  function handleAutonomousBubble(text, event) {
    const payload = state.payload || {};
    const config = payload.config || {};
    if (config.autonomousBubble === false || !isBuiltinSkin(state.lastSkin)) return;
    if (state.lastVisual === 'sleep' || state.resting) return;
    if (state.lastVisual === 'play') return;
    if (state.bubbleTimer) return;
    const value = String(text || '').trim();
    if (!value) return;
    showBubble(value, 4400, 'pet');
  }

  // P2：动作反馈小表情（✨ / Z / ? / ♪ / ♥ / ! / 👀 等）。独立于歌词气泡，显示约 2 秒。
  function showPetEmote(text, actionName) {
    const el = document.getElementById('petEmote');
    if (!el) return;
    el.textContent = text;
    el.dataset.action = actionName || '';
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    state.lastEmote = actionName || text;
    if (state.emoteTimer) clearTimeout(state.emoteTimer);
    state.emoteTimer = setTimeout(() => {
      el.classList.remove('show');
      state.emoteTimer = null;
    }, 1950);
  }

  function handleAutonomousAction(event) {
    if (!event || !isBuiltinSkin(state.lastSkin)) return;
    if (state.lastVisual === 'sleep' || state.resting) return;
    const name = String(event.action || event.name || '');
    const duration = clampNumber(event.duration, 1.2, 6, 2.8);
    state.actionBusyUntil = Math.max(state.actionBusyUntil, Date.now() + duration * 1000 + 120);
    const emote = String(event.emote || '').trim();
    if (!emote) return;
    showPetEmote(emote, name);
  }

  // ---------- 换装：10 套日常造型手动切换 + 洗牌自动轮换 ----------
  const OUTFIT_IDS = ['classic', 'sunny', 'snow', 'track', 'precious', 'karaoke', 'raincoat', 'worker', 'bath', 'swim'];
  const OUTFIT_INTERVALS = [5, 10, 15, 30, 60];

  function normalizeOutfit(value) {
    if (window.LuluOutfits && typeof window.LuluOutfits.normalizeOutfit === 'function') {
      return window.LuluOutfits.normalizeOutfit(value);
    }
    return OUTFIT_IDS.includes(value) ? value : 'classic';
  }

  function normalizeOutfitInterval(value) {
    if (window.LuluOutfits && typeof window.LuluOutfits.normalizeAutoInterval === 'function') {
      return window.LuluOutfits.normalizeAutoInterval(value);
    }
    const number = Number(value);
    return OUTFIT_INTERVALS.includes(number) ? number : 10;
  }

  function outfitIntervalMs() {
    return normalizeOutfitInterval(state.luluOutfitIntervalMin) * 60 * 1000;
  }

  // 自动轮换在完整 10 套日常造型中洗牌轮换（不受天气影响）。
  function outfitDeckSignature(current) {
    return normalizeOutfit(current);
  }

  function resetOutfitDeck(current) {
    if (window.LuluOutfits && typeof window.LuluOutfits.createRotationDeck === 'function') {
      state.outfitDeck = window.LuluOutfits.createRotationDeck();
      state.outfitDeck.reset(normalizeOutfit(current));
    } else {
      state.outfitDeck = null;
    }
    state.outfitDeckKey = outfitDeckSignature(current);
  }

  function scheduleNextOutfitSwitch(now = Date.now(), fullInterval = true) {
    state.outfitNextAt = now + (fullInterval ? outfitIntervalMs() : 2000);
  }

  function outfitSwitchDeferred(now) {
    if (state.outfitSwitching) return true;
    if (drag.active) return true;
    if (state.bathing) return true;
    if (now < state.actionBusyUntil) return true;
    const visible = !state.payload || state.payload.visible !== false;
    if (window.LuluOutfits && typeof window.LuluOutfits.shouldDeferSwitch === 'function') {
      return window.LuluOutfits.shouldDeferSwitch({
        dragging: drag.active,
        bathing: state.bathing,
        actionActive: now < state.actionBusyUntil,
        visual: state.lastVisual,
        hidden: !visible,
        skin: state.lastSkin,
      });
    }
    return state.lastVisual === 'sleep' || !visible || state.lastSkin !== 'lulu';
  }

  function outfitTick() {
    if (state.outfitTimer === null) return;
    if (!state.luluAutoOutfit) return;
    const now = Date.now();
    if (!state.outfitNextAt) {
      scheduleNextOutfitSwitch(now, true);
      return;
    }
    if (now < state.outfitNextAt) return;
    if (outfitSwitchDeferred(now)) {
      // 动作 / 泡澡 / 拖拽 / 睡眠顺延：2 秒后再看，不重新计满整个间隔。
      scheduleNextOutfitSwitch(now, false);
      return;
    }
    const signature = outfitDeckSignature(state.luluOutfit);
    if (state.outfitDeck && state.outfitDeckKey !== signature) resetOutfitDeck(state.luluOutfit);
    let next = '';
    if (state.outfitDeck && typeof state.outfitDeck.next === 'function') {
      next = state.outfitDeck.next(state.luluOutfit);
    } else {
      const candidates = OUTFIT_IDS.filter((id) => id !== state.luluOutfit);
      next = candidates[Math.floor(Math.random() * candidates.length)] || '';
    }
    if (!next || next === state.luluOutfit) {
      scheduleNextOutfitSwitch(now, true);
      return;
    }
    state.outfitSwitching = true;
    state.outfitPendingAuto = next;
    state.outfitPendingAt = now;
    scheduleNextOutfitSwitch(now, true);
    sendCommand('set-lulu-outfit', { outfit: next, reason: 'auto' });
    if (state.outfitSwitchTimer) clearTimeout(state.outfitSwitchTimer);
    state.outfitSwitchTimer = setTimeout(() => {
      state.outfitSwitchTimer = null;
      state.outfitSwitching = false;
    }, 1500);
  }

  function ensureOutfitTimer() {
    if (state.outfitTimer !== null) return;
    state.outfitTimer = setInterval(outfitTick, 1000);
    scheduleNextOutfitSwitch(Date.now(), true);
  }

  function syncOutfitConfig(config) {
    const source = config && typeof config === 'object' ? config : {};
    const nextOutfit = normalizeOutfit(source.luluOutfit);
    const nextAuto = source.luluAutoOutfit !== false && source.luluAutoOutfit !== 0;
    const nextInterval = normalizeOutfitInterval(source.luluOutfitIntervalMin);
    const now = Date.now();
    const previousOutfit = state.luluOutfit;
    const previousAuto = state.luluAutoOutfit;
    const previousInterval = state.luluOutfitIntervalMin;
    const changedOutfit = nextOutfit !== previousOutfit;
    const changedAuto = nextAuto !== previousAuto;
    const changedInterval = nextInterval !== previousInterval;
    state.luluOutfit = nextOutfit;
    state.luluAutoOutfit = nextAuto;
    state.luluOutfitIntervalMin = nextInterval;
    const autoArrival =
      changedOutfit &&
      state.outfitPendingAuto === nextOutfit &&
      state.outfitPendingAt &&
      now - state.outfitPendingAt < 12000;
    if (autoArrival) {
      // 自动轮换回来的配置：保留洗牌袋与已排好的下一次时间，同时把袋键同步到新造型，
      // 否则下一次 outfitTick 会因 outfitDeckKey 落后而误重洗牌（一轮内重复、提前回到经典）。
      state.outfitDeckKey = outfitDeckSignature(nextOutfit);
      state.outfitPendingAuto = '';
      state.outfitPendingAt = 0;
      state.outfitSwitching = false;
      if (state.outfitSwitchTimer) {
        clearTimeout(state.outfitSwitchTimer);
        state.outfitSwitchTimer = null;
      }
      return;
    }
    if (changedOutfit) {
      state.outfitPendingAuto = '';
      state.outfitPendingAt = 0;
      state.outfitSwitching = false;
      if (state.outfitSwitchTimer) {
        clearTimeout(state.outfitSwitchTimer);
        state.outfitSwitchTimer = null;
      }
      resetOutfitDeck(nextOutfit);
      scheduleNextOutfitSwitch(now, true);
    } else if (changedAuto || changedInterval) {
      resetOutfitDeck(nextOutfit);
      scheduleNextOutfitSwitch(now, true);
    } else if (!state.outfitDeck) {
      resetOutfitDeck(nextOutfit);
    }
    if (changedAuto || changedInterval) {
      state.outfitNextAt = now + outfitIntervalMs();
    }
  }

  // 内置形象互动（摸摸头 / 喂个橘子 / 泡个澡），使用贴合噜噜设定的文案。
  function handleInteraction(payload) {
    const kind = payload && typeof payload.kind === 'string' ? payload.kind : '';
    if (!kind || !isBuiltinSkin(state.lastSkin)) return;
    if (state.resting) {
      state.resting = false;
      sendCommand('set-rest', false);
      applyStageClasses();
      applyArt();
    }
    state.lastInteraction = kind;
    if (kind === 'pat') {
      triggerHappy();
      spawnHearts(4);
      showBubble('嘿嘿，好舒服～', 3200, 'pet');
      return;
    }
    if (kind === 'orange') {
      let acted = false;
      if (state.lastVisual === 'idle' && state.use3d && state.pet3d && typeof state.pet3d.triggerAction === 'function') {
        acted = Boolean(state.pet3d.triggerAction('eat'));
      }
      if (!acted) triggerHappy();
      spawnHearts(2);
      showBubble('啊呜～橘子好甜！', 3400, 'pet');
      return;
    }
    if (kind === 'bath') {
      state.bathing = true;
      applyStageClasses();
      if (state.lastVisual === 'idle' && state.use3d && state.pet3d && typeof state.pet3d.triggerAction === 'function') {
        state.pet3d.triggerAction('bath');
      }
      showBubble('洗香香～', 3600, 'pet');
      if (state.bathTimer) clearTimeout(state.bathTimer);
      state.bathTimer = setTimeout(() => {
        state.bathTimer = null;
        state.bathing = false;
        applyStageClasses();
        if (state.payload) updateBubble(state.payload);
      }, 3400);
    }
  }

  // ---------- 渲染 ----------

  function render(payload) {
    if (!payload || typeof payload !== 'object') return;
    state.payload = payload;
    state.rpcReady = Boolean(payload.rpcReady);
    state.clientReady = Boolean(payload.clientReady);
    state.skinsRevision = Number(payload.skinsRevision) || 0;
    state.skinLabel = String(payload.skinLabel || '');
    state.autonomy = !payload.config || payload.config.autonomousBehavior !== false;
    state.autonomousBubble = !payload.config || payload.config.autonomousBubble !== false;
    state.desktopRoam = !payload.config || payload.config.desktopRoam !== false;
    state.petNickname = String((payload.config && payload.config.petNickname) || '').trim().slice(0, 12);
    state.doubleClickAction = payload.config && payload.config.doubleClickAction === 'emote' ? 'emote' : 'openFolia';
    const wasResting = state.resting;
    state.resting = Boolean(payload.rest);
    state.lyricFontSize = Math.round(
      clampNumber(payload.config && payload.config.lyricFontSize, 8, 24, 14),
    );
    bubble.style.setProperty('--lyric-font-size', `${state.lyricFontSize}px`);
    syncOutfitConfig(payload.config || {});
    ensureOutfitTimer();
    const roamPayload = payload.roam && typeof payload.roam === 'object' ? payload.roam : null;
    const roamActive = Boolean(roamPayload && roamPayload.active);
    const roamDirection = roamPayload && roamPayload.direction === -1 ? -1 : 1;
    const roamDurationMs = Math.round(clampNumber(roamPayload && roamPayload.durationMs, 0, 30000, 2000));
    const roamStartedAt = Math.max(0, Number(roamPayload && roamPayload.startedAt) || 0);
    const roamDistance = Math.max(0, Number(roamPayload && roamPayload.distance) || 0);
    let roamSpeed = Number(roamPayload && roamPayload.speed);
    if (!Number.isFinite(roamSpeed) || roamSpeed <= 0) {
      roamSpeed = roamDistance > 0 && roamDurationMs > 0 ? roamDistance / (roamDurationMs / 1000) : 45;
    }
    const roamMode = roamPayload && (roamPayload.mode === 'jog' || roamPayload.mode === 'run') ? 'jog' : 'walk';
    const roamStepMs = Math.round(clampNumber(22500 / roamSpeed, 280, 900, 500));
    const roamElapsedMs =
      roamActive && roamStartedAt > 0
        ? Math.max(0, Math.min(roamDurationMs || 30000, Date.now() - roamStartedAt))
        : 0;
    state.roam = {
      active: roamActive,
      direction: roamDirection,
      mode: roamMode,
      durationMs: roamDurationMs,
      startedAt: roamStartedAt,
      distance: roamDistance,
      speed: roamSpeed,
      elapsedMs: roamElapsedMs,
      stepMs: roamStepMs,
    };
    stage.style.setProperty('--roam-step', `${(roamStepMs / 1000).toFixed(3)}s`);
    const payloadSize = Number(payload.size) || Number(payload.config && payload.config.size) || 140;
    state.sizePx = Math.max(60, Math.min(480, Math.round(payloadSize)));
    const previousSkin = normalizeSkin(state.lastSkin);
    const nextSkin = normalizeSkin(payload.skin);
    if (
      state.pet3dInitFailed &&
      nextSkin !== previousSkin &&
      (previousSkin === 'lulu' || nextSkin === 'lulu')
    ) {
      // 从自定义 2D 切回内置 3D 噜噜时，旧失败标记不应封死重试机会。
      resetPet3DRecovery();
    }
    state.lastSkin = nextSkin;
    state.lastVisual = normalizeVisual(payload.visualState);
    const beatPayload = payload.beat && typeof payload.beat === 'object' ? payload.beat : null;
    state.beat = {
      active: Boolean(beatPayload && beatPayload.active),
      pulse: clampNumber(beatPayload && beatPayload.pulse, 0, 1, 0),
      level: clampNumber(beatPayload && beatPayload.level, 0, 1, 0),
      beats: Number(beatPayload && beatPayload.beats) || 0,
      side: beatPayload && beatPayload.side === -1 ? -1 : 1,
      beatAt: Number(beatPayload && beatPayload.beatAt) || 0,
    };
    state.mood = normalizeMood(payload.mood);
    applyMoodVisual();
    if (!isBuiltinSkin(state.lastSkin)) {
      ensureCustomAssets(state.lastSkin, state.skinsRevision);
    }
    applyStageClasses();
    applyArt();
    applyRendererMode();
    syncRoamDust();
    pushBeatTo3D();
    syncBeatLoop();
    // 退出休息态时先清掉休息提示（及其计时器），再按最新播放状态恢复歌词，
    // 避免尺寸变化顺带退出休息时把正在显示的歌词清空。
    if (wasResting && !state.resting) {
      if (state.bubbleTimer) {
        clearTimeout(state.bubbleTimer);
        state.bubbleTimer = null;
      }
      hideBubble();
    }
    updateBubble(payload);
    if (state.resting && !wasResting) {
      showPetEmote('Z', 'rest');
      showBubble('呼噜噜……歇一会儿。', 3200, 'pet');
    }
  }

  // ---------- 点击开心 + 小爱心 ----------

  function spawnHearts(count = 3) {
    for (let i = 0; i < count; i += 1) {
      const heart = document.createElement('span');
      heart.className = 'heart';
      heart.textContent = '♥';
      heart.setAttribute('aria-hidden', 'true');
      heart.style.left = `${43 + Math.random() * 14}%`;
      heart.style.bottom = `${34 + Math.random() * 18}%`;
      heart.style.setProperty('--size', `${10 + Math.round(Math.random() * 6)}px`);
      heart.style.setProperty('--dx', `${(Math.random() * 34 - 17).toFixed(1)}px`);
      heart.style.setProperty('--rot', `${(Math.random() * 24 - 12).toFixed(1)}deg`);
      heart.style.setProperty('--delay', `${Math.round(i * 70 + Math.random() * 60)}ms`);
      stage.appendChild(heart);
      setTimeout(() => heart.remove(), 1200);
    }
  }

  function triggerHappy() {
    if (!state.happy) spawnHearts(3);
    state.happy = true;
    applyStageClasses();
    applyArt();
    if (state.use3d && state.pet3d) {
      state.pet3d.triggerHappy();
    }
    if (state.happyTimer) clearTimeout(state.happyTimer);
    state.happyTimer = setTimeout(() => {
      state.happy = false;
      state.happyTimer = null;
      applyStageClasses();
      applyArt();
    }, 920);
  }

  // ---------- 交互：拖动 / 单击 / 双击 / 右键 ----------

  const drag = { active: false, moved: false, pointerId: null, startX: 0, startY: 0, lastX: 0, lastY: 0, tilt: 0 };
  let lastClickAt = 0;

  function sendCommand(name, arg) {
    if (!api || typeof api.command !== 'function') return;
    try {
      api.command(name, arg);
    } catch {
      // 桥不可用时静默，不影响画面
    }
  }

  const RANDOM_EMOTE_ACTIONS = {
    lulu: ['stretch', 'yawn', 'bellyPat', 'headScratch', 'earFlick', 'lookAround', 'wiggle', 'hop', 'sniff', 'peek', 'shy', 'daydream'],
  };
  const EMOTE_SYMBOLS = {
    stretch: '✨', yawn: 'Z', bellyPat: '♥', headScratch: '?', earFlick: '♪', lookAround: '👀', wiggle: '♫',
    hop: '!', sniff: '🍊', peek: '👀', shy: '☺', daydream: '☁', eat: '🍊', bath: '🫧',
  };

  function triggerRandomEmoteUi() {
    if (!isBuiltinSkin(state.lastSkin)) {
      triggerHappy();
      return;
    }
    if (state.resting) {
      sendCommand('set-rest', false);
      state.resting = false;
      applyStageClasses();
      applyArt();
    }
    const pool = RANDOM_EMOTE_ACTIONS[state.lastSkin] || RANDOM_EMOTE_ACTIONS.lulu;
    const candidates = pool.filter((name) => name !== state.lastEmoteAction);
    const name = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
    state.lastEmoteAction = name;
    let acted = false;
    if (state.use3d && state.pet3d && typeof state.pet3d.triggerAction === 'function') {
      acted = Boolean(state.pet3d.triggerAction(name));
    }
    if (!acted) triggerHappy();
    showPetEmote(EMOTE_SYMBOLS[name] || '✨', name);
    if (Math.random() < 0.6) spawnHearts(2);
    state.actionBusyUntil = Date.now() + 2600;
  }

  const COVER_REACTIONS = {
    dance: { actions: ['wiggle', 'hop'], symbol: '♫' },
    heart: { actions: ['bellyPat', 'hop'], symbol: '♥' },
    music: { actions: ['earFlick', 'wiggle'], symbol: '♪' },
  };

  // 迷你播放器双击封面彩蛋：摇摆 / 比心 / 冒音符，只做轻量动作与头顶小表情，不打断听歌。
  function triggerCoverReactionUi(reaction) {
    const key = reaction === 'heart' || reaction === 'music' ? reaction : 'dance';
    const spec = COVER_REACTIONS[key];
    if (state.resting) {
      sendCommand('set-rest', false);
      state.resting = false;
      applyStageClasses();
      applyArt();
    }
    let acted = false;
    if (
      isBuiltinSkin(state.lastSkin) &&
      state.use3d &&
      state.pet3d &&
      typeof state.pet3d.triggerAction === 'function'
    ) {
      for (const name of spec.actions) {
        if (state.pet3d.triggerAction(name)) {
          acted = true;
          break;
        }
      }
    }
    if (!acted) triggerHappy();
    showPetEmote(spec.symbol, `cover-${key}`);
    if (key === 'heart') spawnHearts(4);
    else if (key === 'music') spawnHearts(1);
    state.actionBusyUntil = Date.now() + 2600;
  }

  function handleEmote(payload) {
    const kind = payload && typeof payload.kind === 'string' ? payload.kind : '';
    if (kind === 'random') triggerRandomEmoteUi();
    else if (kind === 'rest') showPetEmote('Z', 'rest');
    else if (kind === 'reaction') triggerCoverReactionUi(payload.reaction);
  }

  if (pet3dError) {
    pet3dError.addEventListener('pointerdown', (event) => event.stopPropagation());
    pet3dError.addEventListener('dblclick', (event) => event.stopPropagation());
    pet3dError.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      retryPet3DNow();
    });
  }

  pet.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag.active = true;
    drag.moved = false;
    drag.pointerId = event.pointerId;
    drag.startX = event.screenX;
    drag.startY = event.screenY;
    drag.lastX = event.screenX;
    drag.lastY = event.screenY;
    try {
      pet.setPointerCapture(event.pointerId);
    } catch {
      // 某些环境不支持 pointer capture，不影响后续 move 事件
    }
    event.preventDefault();
  });

  pet.addEventListener('pointermove', (event) => {
    if (!drag.active || event.pointerId !== drag.pointerId) return;
    const dx = event.screenX - drag.startX;
    const dy = event.screenY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      drag.lastX = event.screenX;
      drag.lastY = event.screenY;
      stage.classList.add('is-dragging');
      sendCommand('drag-start', { x: drag.startX, y: drag.startY });
    }
    drag.lastX = event.screenX;
    drag.lastY = event.screenY;
    sendCommand('drag-move', { x: event.screenX, y: event.screenY });
  });

  function endPointer(event, cancelled = false) {
    if (!drag.active || (event && event.pointerId !== drag.pointerId)) return;
    const pointerId = event && event.pointerId != null ? event.pointerId : drag.pointerId;
    const moved = drag.moved;
    drag.active = false;
    drag.moved = false;
    drag.pointerId = null;
    stage.classList.remove('is-dragging');
    if (pointerId != null) {
      try {
        pet.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    }
    if (moved) {
      sendCommand('drag-end');
      return;
    }
    if (!cancelled && event && event.button === 0) {
      const now = performance.now();
      if (now - lastClickAt > 280) {
        lastClickAt = now;
        triggerHappy();
      }
    }
  }

  pet.addEventListener('pointerup', (event) => endPointer(event, false));
  pet.addEventListener('pointercancel', (event) => endPointer(event, true));
  pet.addEventListener('lostpointercapture', (event) => endPointer(event, true));
  window.addEventListener('blur', () => endPointer(null, true));
  window.addEventListener('pagehide', () => endPointer(null, true));

  pet.addEventListener('dblclick', (event) => {
    if (event.button !== 0) return;
    if (state.doubleClickAction === 'emote') {
      triggerRandomEmoteUi();
    } else {
      sendCommand('open-folia');
    }
  });

  window.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    // Electron 的 popup 坐标按窗口内坐标解释，这里用 clientX / clientY（无边框窗口下即窗口内位置）。
    sendCommand('context-menu', {
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
    });
  });

  window.addEventListener('dragstart', (event) => event.preventDefault());

  // 暴露给真机调试与自动化验证
  window.__petDebug = () => ({
    hasApi: Boolean(api),
    rpcReady: state.rpcReady,
    clientReady: state.clientReady,
    lastSkin: state.lastSkin,
    lastVisual: state.lastVisual,
    stageClass: stage.className,
    renderMode: state.renderMode,
    use3d: state.use3d,
    autonomy: state.autonomy,
    autonomousBubble: state.autonomousBubble,
    desktopRoam: state.desktopRoam,
    roam: { ...state.roam },
    roamDustActive: Boolean(roamDustTimer),
    roamDustCount: roamDust ? roamDust.children.length : 0,
    resting: state.resting,
    petNickname: state.petNickname,
    doubleClickAction: state.doubleClickAction,
    bathing: state.bathing,
    luluOutfit: state.luluOutfit,
    luluAutoOutfit: state.luluAutoOutfit,
    luluOutfitIntervalMin: state.luluOutfitIntervalMin,
    outfitDeckKey: state.outfitDeckKey,
    outfitNextAt: state.outfitNextAt,
    outfitDeckSize: state.outfitDeck && typeof state.outfitDeck.size === 'function' ? state.outfitDeck.size() : null,
    outfitSwitching: state.outfitSwitching,
    lastInteraction: state.lastInteraction,
    lastEmote: state.lastEmote,
    lyricFontSize: state.lyricFontSize,
    emoteText: document.getElementById('petEmote') ? document.getElementById('petEmote').textContent : '',
    emoteVisible: Boolean(document.getElementById('petEmote') && document.getElementById('petEmote').classList.contains('show')),
    webglError: state.webglError,
    pet3dFailureCount: state.pet3dFailureTimes.length,
    pet3dRetryPending: Boolean(state.pet3dRetryTimer),
    gaze: { ...state.lastGaze },
    pet3d: state.pet3d && typeof state.pet3d.getDebug === 'function' ? state.pet3d.getDebug() : null,
    artSrc: petArt.getAttribute('src'),
    artState: petArt.dataset.state || '',
    customAssetsReady: state.customAssetsReady,
    assetError: state.assetError,
    happyActive: state.happy,
    bubbleText: state.currentBubble || bubbleText.textContent,
    bubbleKind: state.bubbleKind || bubble.getAttribute('data-kind') || '',
    bubbleVisible: state.bubbleVisible,
    snapshot: state.payload ? state.payload.snapshot : null,
    beat: state.payload ? state.payload.beat : null,
    beatTransform: state.beatTransform,
    beatAppliedAt: state.beatAppliedAt,
    mood: state.mood ? { ...state.mood } : null,
    playbackCover: {
      rev: state.playbackCover.rev,
      songKey: state.playbackCover.songKey,
      coverBytes: state.playbackCover.cover.length,
      key: state.playbackCoverKey,
    },
    moodKey: state.moodKey,
    stageMood: stage.dataset.mood || 'none',
    moodActive: stage.classList.contains('mood-active'),
    moodStrength: stage.style.getPropertyValue('--mood-strength') || '',
    config: state.payload ? state.payload.config : null,
    bounds: state.payload ? state.payload.bounds : null,
    size: state.payload ? state.payload.size : null,
    skin: state.payload ? state.payload.skin : null,
    skinLabel: state.skinLabel,
    skinsRevision: state.skinsRevision,
  });
  window.__pet3dDebug = () => {
    if (!state.pet3d || typeof state.pet3d.getDebug !== 'function') return null;
    return {
      ...state.pet3d.getDebug(),
      renderMode: state.renderMode,
      webglError: state.webglError,
      lastSkin: state.lastSkin,
      lastVisual: state.lastVisual,
    };
  };

  window.__petCoverDebug = () => ({
    rev: state.playbackCover.rev,
    songKey: state.playbackCover.songKey,
    coverBytes: state.playbackCover.cover.length,
    key: state.playbackCoverKey,
    use3d: state.use3d,
  });
  window.__petOutfitDebug = () => ({
    outfit: state.luluOutfit,
    auto: state.luluAutoOutfit,
    intervalMin: state.luluOutfitIntervalMin,
    deckKey: state.outfitDeckKey,
    nextAt: state.outfitNextAt,
    deckSize: state.outfitDeck && typeof state.outfitDeck.size === 'function' ? state.outfitDeck.size() : null,
    switching: state.outfitSwitching,
    pendingAuto: state.outfitPendingAuto || '',
    deferred: outfitSwitchDeferred(Date.now()),
  });
  window.__petDebugForceOutfitDue = () => {
    state.outfitNextAt = Date.now() - 1;
    return state.outfitNextAt;
  };

  // ---------- 启动 ----------

  if (api && typeof api.onState === 'function') {
    api.onState((payload) => render(payload));
  }
  if (api && typeof api.onCover === 'function') {
    api.onCover((payload) => applyPlaybackCover(payload));
  }
  if (api && typeof api.getCover === 'function') {
    Promise.resolve(api.getCover())
      .then((payload) => applyPlaybackCover(payload))
      .catch(() => {});
  }
  if (api && typeof api.onGaze === 'function') {
    api.onGaze((payload) => {
      const x = Number(payload && payload.x);
      const y = Number(payload && payload.y);
      state.lastGaze = {
        x: Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0,
        y: Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0,
      };
      if (state.use3d && state.pet3d) {
        state.pet3d.setGaze(state.lastGaze.x, state.lastGaze.y);
      }
    });
  }
  if (api && typeof api.onInteraction === 'function') {
    api.onInteraction((payload) => handleInteraction(payload));
  }
  if (api && typeof api.onEmote === 'function') {
    api.onEmote((payload) => handleEmote(payload));
  }
  if (api && typeof api.onRestEnd === 'function') {
    api.onRestEnd(() => {
      if (!state.resting) return;
      state.resting = false;
      // 退出休息态时立即清掉休息提示，并按当前播放快照恢复歌词，避免等待 3.2s 定时器或下一句歌词。
      if (state.bubbleTimer) {
        clearTimeout(state.bubbleTimer);
        state.bubbleTimer = null;
      }
      hideBubble();
      if (state.payload) updateBubble(state.payload);
      applyStageClasses();
      applyArt();
      applyRendererMode();
    });
  }
  if (api && typeof api.getState === 'function') {
    api
      .getState()
      .then((payload) => render(payload))
      .catch(() => {});
  }
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', syncReducedMotion);
    else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(syncReducedMotion);
  }
})();