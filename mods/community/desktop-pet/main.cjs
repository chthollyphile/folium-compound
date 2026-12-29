'use strict';

// 桌面宠物 · Folia 模组主进程入口（v0.9.12）
// 负责：透明置顶窗口、鼠标穿透、拖动与位置保存、右键菜单、桌宠设置中心窗口（设置 + 形象管理）、自定义形象导入、内置 3D 噜噜与视线跟随、播放快照轮询、陪伴天数、节拍律动状态、M6 噜噜互动与桌面定节拍散步、0.9.3 迷你播放控制条与歌曲氛围联动、0.9.4 迷你播放器歌曲封面与三档外观样式、0.9.7 迷你播放器收藏到歌单、0.9.8 桌面散步固定动停节拍与播放/暂停触发、0.9.9 歌单能力自动重探与音源未就绪提示、0.9.10 歌单收藏结果本地 toast 提示、0.9.11 封面地址白名单与流式大小限制、0.9.12 晚启用节拍采样兜底、RPC 与设置持久化。
// 历史里程碑：M3 陪伴档案（喝水 / 久坐提醒与成长等级已移除）、M4 节拍律动、M5 原创 Q 版 3D 小核（已移除）、M6 噜噜 3D 造型与互动。

const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, ipcMain, screen, dialog, shell } = require('electron');
const {
  SKIN_IDS,
  DEFAULT_CONFIG,
  SIZE_PRESETS,
  LYRIC_FONT_SIZE_MIN,
  LYRIC_FONT_SIZE_MAX,
  LYRIC_FONT_SIZE_DEFAULT,
  normalizeLyricDisplay,
  normalizeLyricColor,
  normalizePlaybackControlsMode,
  normalizePlaybackControlsStyle,
  normalizePlaybackControlsSpectrum,
  normalizePlaybackControlsPalette,
  clampSize,
  clampSetting,
  sanitizeConfigPatch,
  sanitizeConfig,
  loadConfig,
  saveConfig,
} = require('./lib/config.cjs');
const skinsLib = require('./lib/skins.cjs');
const { summarizeSnapshot, visualState } = require('./lib/state.cjs');
const growthLib = require('./lib/growth.cjs');
const beatLib = require('./lib/beat.cjs');
const outfitsLib = require('./pet3d/outfits.js');
const playbackControlsLib = require('./lib/playback-controls.cjs');
const coverLib = require('./lib/cover-art.cjs');
const listeningLib = require('./lib/listening-stats.cjs');
const moodLib = require('./lib/mood.cjs');
const playlistsLib = require('./lib/playlists.cjs');
const roamLib = require('./lib/roam.cjs');
const { createCoverSync } = require('./main/cover-sync.cjs');
const { createManagerIpcHandlers } = require('./main/manager-ipc.cjs');
const { buildPetContextMenuTemplate } = require('./main/context-menu.cjs');

const MOD_VERSION = '0.9.12';
const STAGE = 'm7';
const POLL_MS = 150;
const GROWTH_ROLLOVER_MS = 60000;
const GAZE_MS = 100;
const WINDOW_TITLE = '桌面宠物';
const MANAGER_TITLE = '桌宠设置中心';
const LOG_FILE = 'desktop-pet.log';
const LOG_MAX_BYTES = 1024 * 1024;
const PET_RELOAD_WINDOW_MS = 60000;
const PET_RELOAD_MAX = 2;
const AUX_RELOAD_WINDOW_MS = 60000;
const AUX_RELOAD_MAX = 2;
const BUBBLE_OVERLAY_GAP = 2; // 文字区与桌宠窗口边缘的视觉间距（尾巴通道会向角色侧叠入）
const BUBBLE_OVERLAY_TAIL = 24; // 面向桌宠的引导点通道宽度（圆点内缩 2px，避免最外侧被窗口裁切）
const BUBBLE_OVERLAY_ANCHOR_Y = 0.42; // 对齐角色耳朵 / 脸中部的纵向锚点
const BUBBLE_OVERLAY_LINE_HEIGHT = 1.32;
const BUBBLE_OVERLAY_MAX_LINES = 2;
const BUBBLE_OVERLAY_BEAT_MS = 40;
const BUBBLE_OVERLAY_BUBBLE_PAD_X = 20; // 气泡样式左右留白（含圆角与阴影）
const BUBBLE_OVERLAY_BUBBLE_PAD_Y = 8;
const PLAYBACK_CONTROLS_GAP = playbackControlsLib.GAP;
const PLAYBACK_CONTROLS_HOVER_OUTSIDE_MS = 1500; // 鼠标离开桌宠 / 控制条后停留多久再淡出
const PLAYBACK_CONTROLS_PEEK_MS = 3200; // 播放开始或切歌时自动短暂露出控制条
const PLAYBACK_CONTROLS_POLL_MS = 80;
const PLAYBACK_CONTROLS_HIDE_FADE_MS = 160;
const LISTENING_PERSIST_MS = 12000;
const LISTENING_EXPORT_MAX_BASE64 = 12 * 1024 * 1024;
const PLAYBACK_ACTIONS = ['previous', 'next', 'toggle', 'play', 'pause', 'shuffle', 'loop-next', 'seek', 'like', 'volume', 'mute'];
const QUEUE_LIST_TIMEOUT_MS = 5000;
const QUEUE_PLAY_TIMEOUT_MS = 5000;
const QUEUE_MAX_ITEMS = 80;
const LOOP_MODES = ['off', 'all', 'one'];
const PLAYBACK_CONTROLS_UI_MIN_MS = 150;
const PLAYBACK_DETAIL_COOLDOWN_MS = 1200;
const PLAYBACK_CONTROLS_BEAT_MS = 60;
const PET_REACTION_KINDS = ['dance', 'heart', 'music'];

module.exports = function activate(api) {
  let disposed = false;
  let isQuitting = false;
  let win = null;
  let managerWin = null;
  let bubbleWin = null;
  let bubbleOverlayReady = false;
  let bubbleOverlaySentKey = '';
  let bubbleOverlayState = { visible: false, text: '', kind: 'lyric' };
  let bubbleOverlayTimer = null;
  let bubbleOverlayBeatTimer = null;
  let bubbleOverlayBeatSent = '';
  let playbackControlsWin = null;
  let playbackControlsReady = false;
  let playbackControlsVisible = false;
  let playbackControlsPollTimer = null;
  let playbackControlsBeatTimer = null;
  let playbackControlsBeatSentKey = '';
  let playbackControlsLayoutTimer = null;
  let playbackControlsHideTimer = null;
  let playbackControlsPeekUntil = 0;
  let playbackControlsHideAt = 0;
  let playbackControlsLastPlaying = false;
  let playbackControlsLastSongKey = '';
  let playbackControlsLastUiKey = '';
  let playbackControlsLastLayoutKey = '';
  let playbackControlsLastUiSentAt = 0;
  let playbackControlsLastUiPosition = 0;
  let playbackControlsInteracting = false;
  let playbackControlsResize = null;
  let playbackControlsFullscreenHidden = false;
  const attachedFoliaWindows = new Map();
  // 以窗口事件为准维护全屏状态：Electron 派发 enter/leave-full-screen 的瞬间
  // isFullScreen() 可能仍是切换前的值，不能直接在事件回调里读它判断。
  const nativeFullscreenWindows = new Set();
  const htmlFullscreenWindows = new Set();
  let playbackDetails = {
    songKey: '',
    queried: false,
    likeReady: false,
    liked: false,
    canLike: false,
    loopMode: 'off',
    volume: null,
    muted: false,
    queue: { kind: '', length: 0, currentIndex: -1, next: null },
    updatedAt: 0,
  };
  let playbackDetailSeq = 0;
  let playbackDetailRequestedAt = 0;
  let playbackLikeSeq = 0;
  let pendingLikeRequestId = '';
  let playbackLikeVerifyTimer = null;
  let playlistCapability = { checked: false, available: true, reason: '' };
  let playlistCache = null;
  let playlistPanel = createPlaylistPanelState();
  let playlistRequestSeq = 0;
  let playlistListPendingId = 0;
  let playlistListTimer = null;
  let playlistAddSeq = 0;
  let playlistAddPendingId = 0;
  let playlistAddTimer = null;
  let queuePanel = createQueuePanelState();
  let queueRequestSeq = 0;
  let queueListPendingId = 0;
  let queueListTimer = null;
  let queuePlayPendingId = 0;
  let queuePlayTimer = null;
  let queuePlaySeq = 0;
  let coverArtService = null;
  let coverSync = null;
  let lastKnownSnapshot = summarizeSnapshot(null);
  let activeMenu = null;
  let dataDir = '';
  let config = { ...DEFAULT_CONFIG };
  let growth = growthLib.defaultGrowth();
  let listeningTracker = null;
  let listeningDirty = false;
  let listeningLastPersistAt = 0;
  let listeningLastStateKey = '';
  const beatEngine = new beatLib.BeatEngine();
  const moodEngine = new moodLib.MoodEngine();
  let growthTimer = null;
  let customSkinCache = [];
  let skinsRevision = 1;
  let pollTimer = null;
  let gazeTimer = null;
  let lastGazeKey = '';
  let gazeWarned = false;
  let savePositionTimer = null;
  let lastSentKey = '';
  let clientReady = false;
  let rpcReady = false;
  let dragState = null;
  let lastSnapshotWarning = '';
  let roamState = null;
  let roamMoveTimer = null;
  let roamCheckTimer = null;
  let roamNextAt = Date.now() + roamLib.ROAM.INITIAL_DELAY_MS;
  let roamDirection = 1;
  let roamCompletedWalks = 0;
  let roamBlocked = false;
  let menuOpen = false;
  let restMode = false;
  let restMoveTimer = null;
  let petReloadTimer = null;
  let petCrashReloadTimes = [];
  const auxWindowReloadState = {
    manager: { label: 'manager', timer: null, times: [] },
    controls: { label: 'playback controls', timer: null, times: [] },
    bubble: { label: 'lyric overlay', timer: null, times: [] },
  };

  function fileLog(message) {
    if (!dataDir) return;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      const file = path.join(dataDir, LOG_FILE);
      // 单文件超过 1MB 时轮转为 .1（只保留一份旧日志），避免长期运行无限增长。
      try {
        const stat = fs.statSync(file);
        if (stat.size >= LOG_MAX_BYTES) {
          const backup = `${file}.1`;
          try {
            if (fs.existsSync(backup)) fs.rmSync(backup, { force: true });
            fs.renameSync(file, backup);
          } catch {
            // 轮转失败时继续追加到当前文件
          }
        }
      } catch {
        // 日志文件尚不存在
      }
      fs.appendFileSync(
        file,
        `[${new Date().toISOString()}] ${message}\n`,
        'utf8',
      );
    } catch {
      // 诊断日志失败不能影响桌宠本身
    }
  }

  function safeListCustomSkins() {
    if (!dataDir) return [];
    try {
      return skinsLib.listCustomSkins(dataDir);
    } catch (error) {
      api.log.warn('读取自定义形象目录失败', error);
      return [];
    }
  }

  function reloadSkins(bump = true) {
    customSkinCache = safeListCustomSkins();
    if (bump) skinsRevision += 1;
    return customSkinCache;
  }

  function getValidSkinIds() {
    return [...SKIN_IDS, ...customSkinCache.map((skin) => skin.id)];
  }

  function isValidSkin(skin) {
    return typeof skin === 'string' && getValidSkinIds().includes(skin);
  }

  function skinLabel(skin) {
    if (skinsLib.isBuiltinSkin(skin)) return skinsLib.builtinName(skin);
    const found = customSkinCache.find((item) => item.id === skin);
    return found ? found.name : '自定义形象';
  }

  function nextSkinId(current = config.skin) {
    const ids = getValidSkinIds();
    if (!ids.length) return DEFAULT_CONFIG.skin;
    const index = ids.indexOf(current);
    return ids[(index + 1 + ids.length) % ids.length] || ids[0];
  }

  function nextSizePreset(current) {
    const presets = [...SIZE_PRESETS];
    const exact = presets.indexOf(current);
    if (exact >= 0) return presets[(exact + 1) % presets.length];
    return presets.find((size) => size > current) || presets[0];
  }

  try {
    dataDir = api.storage.paths.data;
    reloadSkins(false);
    config = loadConfig(dataDir, getValidSkinIds());
    const loadedAt = Date.now();
    growth = growthLib.loadGrowth(dataDir, loadedAt);
    growth = growthLib.touchDay(growth, loadedAt);
    // 首次启动或跨日时都要落盘，保证陪伴天数在次日启动能接着累计。
    try {
      growth = growthLib.saveGrowth(dataDir, growth, loadedAt);
    } catch (error) {
      api.log.warn('保存成长初始存档失败', error);
    }
    listeningTracker = new listeningLib.ListeningTracker({
      stats: listeningLib.loadListeningStats(dataDir, loadedAt),
      now: loadedAt,
    });
    listeningDirty = false;
    listeningLastPersistAt = loadedAt;
    listeningLastStateKey = 'stopped|';
  } catch (error) {
    api.log.error('读取配置目录失败', error);
    dataDir = '';
    customSkinCache = [];
    config = { ...DEFAULT_CONFIG };
    growth = growthLib.defaultGrowth();
    listeningTracker = new listeningLib.ListeningTracker({ now: Date.now() });
    listeningDirty = false;
    listeningLastPersistAt = 0;
    listeningLastStateKey = 'stopped|';
  }
  try {
    coverArtService = new coverLib.CoverArtService({
      cacheDir: dataDir ? path.join(dataDir, coverLib.CACHE_DIR_NAME) : '',
      log: (message) => fileLog(`cover ${message}`),
    });
  } catch (error) {
    coverArtService = null;
    api.log.warn('初始化歌曲封面缓存失败', error);
  }
  // 歌曲封面同步已拆到 main/cover-sync.cjs：主进程只注入窗口 / IPC 能力。
  coverSync = createCoverSync({
    isDisposed: () => disposed,
    getService: () => coverArtService,
    getLastSnapshot: () => lastKnownSnapshot,
    fileLog: (message) => fileLog(message),
    canPushControls: () =>
      Boolean(playbackControlsWin && !playbackControlsWin.isDestroyed() && !playbackControlsWin.webContents.isLoading()),
    sendControlsCover: (payload) => sendToPlaybackControls('desktop-controls:cover', payload),
    canPushPet: () => Boolean(win && !win.isDestroyed() && !win.webContents.isLoading()),
    sendPetCover: (payload) => sendToPet('desktop-pet:cover', payload),
    onCoverReady: (summary) => updatePlaybackControlsUI(summary, true),
  });
  fileLog(
    `activate version=${MOD_VERSION} stage=${STAGE} dataDir=${dataDir} customSkins=${customSkinCache.length} lyricFont=${config.lyricFontSize} lyricDisplay=${config.lyricDisplay} lyricColor=${config.lyricColor} autonomy=${config.autonomousBehavior}/${config.autonomousBubble} roam=${config.desktopRoam} beat=${config.beatReactive}/${config.beatIntensity} outfit=${config.luluOutfit} autoOutfit=${config.luluAutoOutfit}/${config.luluOutfitIntervalMin} nickname=${config.petNickname || '-'} dblClick=${config.doubleClickAction} controls=${config.playbackControls}/${config.playbackControlsMode}/${config.playbackControlsPosition}/${config.playbackControlsStyle}/${config.playbackControlsSpectrum}/${config.playbackControlsPalette} mood=${config.moodLink}/${config.moodIntensity}`,
  );

  // Folia 退出时会关闭所有窗口：必须在 before-quit 标记，避免把"隐藏桌宠"误写进配置。
  const onBeforeQuit = () => {
    isQuitting = true;
    flushListening();
    fileLog('app before-quit');
  };
  try {
    app.on('before-quit', onBeforeQuit);
  } catch {
    // 忽略
  }

  // ---------- 窗口几何与多屏保护 ----------

  function displayWorkAreaFor(bounds) {
    const displays = screen.getAllDisplays();
    if (!displays.length) return { x: 0, y: 0, width: 1280, height: 720 };
    if (!bounds) return screen.getPrimaryDisplay().workArea;

    let best = null;
    let bestArea = 0;
    for (const display of displays) {
      const area = display.workArea;
      const overlapWidth = Math.max(
        0,
        Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x),
      );
      const overlapHeight = Math.max(
        0,
        Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y),
      );
      const overlap = overlapWidth * overlapHeight;
      if (overlap > bestArea) {
        bestArea = overlap;
        best = area;
      }
    }
    return best || screen.getPrimaryDisplay().workArea;
  }

  function clampToDisplay(bounds) {
    // 桌宠窗口尺寸只由配置决定，禁止从当前窗口 bounds 反推，避免拖动/移动时把临时尺寸写回而越拖越大。
    const width = clampSize(config.size);
    const height = width;
    const area = displayWorkAreaFor({ x: bounds.x, y: bounds.y, width, height });
    const x = Math.min(Math.max(Math.round(bounds.x), area.x), area.x + Math.max(0, area.width - width));
    const y = Math.min(Math.max(Math.round(bounds.y), area.y), area.y + Math.max(0, area.height - height));
    return { x, y, width, height };
  }

  function defaultBounds() {
    const area = screen.getPrimaryDisplay().workArea;
    const size = clampSize(config.size);
    return clampToDisplay({
      x: area.x + area.width - size - 24,
      y: area.y + area.height - size - 24,
      width: size,
      height: size,
    });
  }

  function initialBounds() {
    const size = clampSize(config.size);
    if (config.position) {
      return clampToDisplay({ x: config.position.x, y: config.position.y, width: size, height: size });
    }
    return defaultBounds();
  }

  // ---------- 状态与广播 ----------

  function readSnapshot() {
    try {
      const raw = api.runtime.getPlaybackSnapshot();
      const summary = summarizeSnapshot(raw);
      lastSnapshotWarning = '';
      return summary;
    } catch (error) {
      const message = String((error && error.message) || error);
      if (message !== lastSnapshotWarning) {
        lastSnapshotWarning = message;
        api.log.warn('读取播放快照失败', error);
        fileLog(`snapshot error ${message}`);
      }
      return summarizeSnapshot(null);
    }
  }

  function buildState(summary) {
    const snapshot = summary || readSnapshot();
    lastKnownSnapshot = snapshot;
    const now = Date.now();
    const bounds = win && !win.isDestroyed() ? win.getBounds() : null;
    let displayId = null;
    if (bounds) {
      try {
        displayId = screen.getDisplayMatching(bounds).id;
      } catch {
        displayId = null;
      }
    }
    const beatSnapshot = beatEngine.snapshot(now);
    // 歌曲氛围联动：即使关闭节拍律动，也复用同一份播放音频采样来判断氛围（只分析 Folia 播放音频）。
    const mood = moodEngine.evaluate(
      snapshot,
      {
        active: Boolean(beatSnapshot.active),
        level: Number(beatSnapshot.level) || 0,
        bass: Number(beatSnapshot.bass) || 0,
        bpm: Number(beatSnapshot.bpm) || 0,
      },
      {
        now,
        enabled: config.moodLink && !restMode,
        intensity: config.moodIntensity,
      },
    );
    return {
      mod: 'desktop-pet',
      version: MOD_VERSION,
      stage: STAGE,
      config: { ...config },
      bounds,
      visible: Boolean(win && !win.isDestroyed() && win.isVisible()),
      locked: config.locked,
      alwaysOnTop: config.alwaysOnTop,
      size: config.size,
      skin: config.skin,
      skinLabel: skinLabel(config.skin),
      skinsRevision,
      customSkinCount: customSkinCache.length,
      snapshot,
      visualState: visualState(snapshot),
      beat: config.beatReactive ? beatSnapshot : beatLib.emptySnapshot(),
      mood,
      roam: roamSnapshot(),
      rest: restMode,
      clientReady,
      rpcReady,
      displayId,
    };
  }

  function sendToPet(channel, payload) {
    if (!win || win.isDestroyed()) return;
    if (win.webContents.isLoading()) return;
    try {
      win.webContents.send(channel, payload);
    } catch (error) {
      api.log.warn('发送桌宠消息失败', error);
    }
  }

  function broadcastState(force = false) {
    if (!win || win.isDestroyed() || win.webContents.isLoading()) return;
    const state = buildState();
    const key = JSON.stringify({
      config: state.config,
      bounds: state.bounds,
      visible: state.visible,
      locked: state.locked,
      alwaysOnTop: state.alwaysOnTop,
      size: state.size,
      skin: state.skin,
      skinLabel: state.skinLabel,
      skinsRevision: state.skinsRevision,
      snapshot: state.snapshot,
      visualState: state.visualState,
      beat: {
        active: state.beat.active,
        level: state.beat.level,
        pulse: state.beat.pulse,
        beats: state.beat.beats,
        side: state.beat.side,
        beatAt: state.beat.beatAt,
      },
      mood: {
        active: state.mood.active,
        enabled: state.mood.enabled,
        id: state.mood.id,
        intensity: state.mood.intensity,
        confidence: state.mood.confidence,
        bpm: state.mood.bpm,
        source: state.mood.source,
      },
      roam: { active: state.roam.active, direction: state.roam.direction, mode: state.roam.mode },
      rest: state.rest,
      clientReady: state.clientReady,
      rpcReady: state.rpcReady,
    });
    if (!force && key === lastSentKey) return;
    lastSentKey = key;
    // 封面独立于迷你播放器窗口生命周期：mini 窗口未加载时也要保证 3D 噜噜拿到当前封面。
    syncPlaybackCover(state.snapshot);
    sendToPet('desktop-pet:state', state);
    updatePlaybackControlsUI(state.snapshot);
  }

  function persistConfig() {
    if (!dataDir) return;
    try {
      config = saveConfig(dataDir, config, getValidSkinIds());
    } catch (error) {
      api.log.warn('保存桌宠配置失败', error);
      fileLog(`save config failed ${String((error && error.message) || error)}`);
    }
  }

  function persistGrowth() {
    if (!dataDir) return;
    try {
      growth = growthLib.saveGrowth(dataDir, growth);
    } catch (error) {
      api.log.warn('保存陪伴档案失败', error);
      fileLog(`save companion failed ${String((error && error.message) || error)}`);
    }
  }

  function flushListening(now = Date.now()) {
    if (!dataDir || !listeningTracker || !listeningDirty) return;
    try {
      listeningLib.saveListeningStats(dataDir, listeningTracker.stats, now);
      listeningDirty = false;
      listeningLastPersistAt = now;
    } catch (error) {
      api.log.warn('保存听歌统计失败', error);
      fileLog(`save listening failed ${String((error && error.message) || error)}`);
    }
  }

  function observeListening(now = Date.now()) {
    if (!listeningTracker) return;
    const beforeState = listeningTracker.lastState;
    const beforeSong = listeningTracker.lastSongKey;
    const beforeCounts = `${listeningTracker.stats.lifetimePlays}|${listeningTracker.stats.lifetimePauses}|${listeningTracker.stats.lifetimeSkips}`;
    const result = listeningTracker.observe(lastKnownSnapshot, now);
    if (!result.changed) return;
    listeningDirty = true;
    const stateKey = `${listeningTracker.lastState}|${listeningTracker.lastSongKey}`;
    const stateChanged =
      beforeState !== listeningTracker.lastState ||
      beforeSong !== listeningTracker.lastSongKey ||
      stateKey !== listeningLastStateKey;
    const afterCounts = `${listeningTracker.stats.lifetimePlays}|${listeningTracker.stats.lifetimePauses}|${listeningTracker.stats.lifetimeSkips}`;
    const countsChanged = beforeCounts !== afterCounts;
    listeningLastStateKey = stateKey;
    if (stateChanged || countsChanged || now - listeningLastPersistAt >= LISTENING_PERSIST_MS) {
      flushListening(now);
    }
  }

  function managerListeningReport(options = {}) {
    const report = listeningLib.buildListeningReport(
      listeningTracker ? listeningTracker.stats : null,
      { now: Date.now(), weekOffset: options.weekOffset },
    );
    return {
      ...report,
      companionDays: growth && Number.isFinite(Number(growth.companionDays))
        ? Number(growth.companionDays)
        : 0,
    };
  }

  // ---------- M6：噜噜 3D 小互动 + 桌面定节拍散步（v0.9.8） ----------

  function roamSnapshot() {
    if (!roamState) {
      return { active: false, direction: 0, mode: 'walk', durationMs: 0, startedAt: 0, distance: 0, speed: 0 };
    }
    return {
      active: true,
      direction: roamState.direction,
      mode: roamState.mode || 'walk',
      durationMs: roamState.duration,
      startedAt: roamState.startAt,
      distance: Math.abs(roamState.targetX - roamState.startX),
      speed: roamState.speed,
    };
  }

  function cancelRoam(reason = 'stop') {
    if (!roamState) return;
    const finished = roamState;
    roamState = null;
    if (roamMoveTimer) {
      clearInterval(roamMoveTimer);
      roamMoveTimer = null;
    }
    if (win && !win.isDestroyed()) {
      const bounds = win.getBounds();
      config.position = { x: bounds.x, y: bounds.y };
      persistConfig();
    }
    roamBlocked = true;
    fileLog(`roam end reason=${reason} x=${config.position ? config.position.x : '?'}`);
    broadcast(true);
  }

  function canRoam() {
    if (disposed || !config.desktopRoam || config.locked || !config.visible) return false;
    if (!win || win.isDestroyed() || !win.isVisible()) return false;
    if (roamState || dragState || restMode || menuOpen || (managerWin && !managerWin.isDestroyed())) return false;
    // 听歌、暂停、未播放都按同一固定节拍散步，不再等待空闲。
    return true;
  }

  function startRoam(options = {}) {
    const now = Date.now();
    if (!options.force && !canRoam()) return false;
    if (!win || win.isDestroyed()) return false;
    const bounds = win.getBounds();
    const size = clampSize(config.size);
    const area = displayWorkAreaFor(bounds);
    const mode = roamLib.modeForMove(roamCompletedWalks);
    const plan = roamLib.planRoam({
      boundsX: bounds.x,
      size,
      workArea: area,
      direction: roamDirection,
      mode,
    });
    if (!plan) return false;

    roamDirection = plan.nextDirection;
    const distance = Math.abs(plan.targetX - plan.startX);
    const speed = plan.durationMs > 0 ? distance / (plan.durationMs / 1000) : 0;
    roamState = {
      direction: plan.direction,
      mode: plan.mode || 'walk',
      startX: plan.startX,
      targetX: plan.targetX,
      startY: bounds.y,
      startAt: now,
      duration: plan.durationMs,
      distance,
      speed,
      size,
    };
    fileLog(
      `roam start ${plan.startX} -> ${plan.targetX} duration=${plan.durationMs} mode=${plan.mode || 'walk'} direction=${plan.direction} speed=${speed.toFixed(1)}`,
    );
    broadcast(true);
    if (roamMoveTimer) clearInterval(roamMoveTimer);
    roamMoveTimer = setInterval(() => {
      if (disposed || !roamState) return;
      if (
        !win ||
        win.isDestroyed() ||
        !config.desktopRoam ||
        config.locked ||
        !config.visible ||
        dragState ||
        restMode ||
        menuOpen ||
        (managerWin && !managerWin.isDestroyed())
      ) {
        cancelRoam('interrupted');
        return;
      }
      if (clampSize(config.size) !== roamState.size) {
        cancelRoam('resize');
        return;
      }
      const elapsed = Date.now() - roamState.startAt;
      const p = Math.max(0, Math.min(1, elapsed / roamState.duration));
      // 匀速平移：走路 45px/s × 2s ≈ 90px；小跑 80px/s × 1.5s ≈ 120px。
      const x = Math.round(roamState.startX + (roamState.targetX - roamState.startX) * p);
      win.setBounds({ x, y: roamState.startY, width: roamState.size, height: roamState.size });
      scheduleBubbleOverlayUpdate();
      if (p >= 1) {
        const finished = roamState;
        roamState = null;
        if (roamMoveTimer) {
          clearInterval(roamMoveTimer);
          roamMoveTimer = null;
        }
        config.position = { x: finished.targetX, y: finished.startY };
        persistConfig();
        // 只有完整走完（含小跑）才推进固定序列；被拖动 / 菜单打断时保留当前模式，下次重试。
        if (finished.mode === 'jog') roamCompletedWalks = 0;
        else roamCompletedWalks = (roamCompletedWalks + 1) % roamLib.ROAM.JOG_EVERY;
        const nextMode = roamLib.modeForMove(roamCompletedWalks);
        roamNextAt = Date.now() + roamLib.ROAM.REST_DURATION_MS;
        fileLog(`roam end x=${finished.targetX} mode=${finished.mode} next=${nextMode}`);
        broadcast(true);
      }
    }, 16);
    return true;
  }

  function maybeAutoRoam() {
    if (disposed || !config.desktopRoam) return;
    if (roamState) return;
    const now = Date.now();
    if (!canRoam()) {
      roamBlocked = true;
      return;
    }
    if (roamBlocked) {
      roamBlocked = false;
      roamNextAt = Math.max(roamNextAt, now + roamLib.ROAM.RESUME_DELAY_MS);
      return;
    }
    if (now < roamNextAt) return;
    if (startRoam({ force: false })) return;
    // 工作区暂时放不下时稍后再试，不积压立即出发。
    roamNextAt = now + roamLib.ROAM.RESUME_DELAY_MS;
  }

  function triggerInteraction(kind, source = 'menu') {
    const valid = ['pat', 'orange', 'bath'];
    if (!valid.includes(kind)) return { ok: false, error: `unknown interaction: ${kind}` };
    sendToPet('desktop-pet:interaction', { kind, at: Date.now() });
    fileLog(`interaction ${kind} source=${source}`);
    broadcast(true);
    return { ok: true, kind };
  }

  // P3：右键 / 双击彩蛋统一由渲染层挑一个不重复的动作 + 小表情。
  function triggerRandomEmote(source = 'menu') {
    if (!win || win.isDestroyed() || !config.visible) return { ok: false };
    sendToPet('desktop-pet:emote', { kind: 'random', source, at: Date.now() });
    fileLog(`random emote source=${source}`);
    return { ok: true };
  }

  // 迷你播放器双击封面彩蛋：只触发指定的小动作 + 表情符号，不抢焦点、不打开 Folia。
  function triggerPetReaction(kind = 'dance', source = 'controls') {
    const reaction = PET_REACTION_KINDS.includes(kind) ? kind : 'dance';
    if (!win || win.isDestroyed() || !config.visible) return { ok: false, reaction };
    if (restMode) setRestMode(false);
    sendToPet('desktop-pet:emote', { kind: 'reaction', reaction, at: Date.now() });
    fileLog(`pet reaction ${reaction} source=${source}`);
    return { ok: true, reaction };
  }

  // P4：陪我歇会儿（无计时器）——走到当前屏幕右下角并进入睡眠，再点一次恢复。
  function stopRestMove() {
    if (restMoveTimer) {
      clearInterval(restMoveTimer);
      restMoveTimer = null;
    }
  }

  function movePetToRestCorner() {
    if (!win || win.isDestroyed()) return;
    stopRestMove();
    const bounds = win.getBounds();
    const area = displayWorkAreaFor(bounds);
    const targetX = Math.round(area.x + area.width - bounds.width - 8);
    const targetY = Math.round(area.y + area.height - bounds.height - 8);
    const startX = bounds.x;
    const startY = bounds.y;
    if (Math.abs(targetX - startX) < 2 && Math.abs(targetY - startY) < 2) {
      config.position = { x: targetX, y: targetY };
      persistConfig();
      scheduleBubbleOverlayUpdate();
      return;
    }
    const startAt = Date.now();
    const duration = 520;
    restMoveTimer = setInterval(() => {
      if (disposed || !win || win.isDestroyed() || !restMode) {
        stopRestMove();
        return;
      }
      const p = Math.max(0, Math.min(1, (Date.now() - startAt) / duration));
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const x = Math.round(startX + (targetX - startX) * eased);
      const y = Math.round(startY + (targetY - startY) * eased);
      win.setBounds({ x, y, width: bounds.width, height: bounds.height });
      scheduleBubbleOverlayUpdate();
      if (p >= 1) {
        stopRestMove();
        config.position = { x: targetX, y: targetY };
        persistConfig();
        broadcast(true);
      }
    }, 16);
  }

  function setRestMode(flag) {
    const next = flag === true;
    if (next === restMode) return restMode;
    roamBlocked = true;
    if (next) {
      if (roamState) cancelRoam('rest');
      if (dragState) dragState = null;
      restMode = true;
      sendToPet('desktop-pet:emote', { kind: 'rest', at: Date.now() });
      movePetToRestCorner();
      fileLog('rest mode on');
      broadcast(true);
    } else {
      restMode = false;
      stopRestMove();
      sendToPet('desktop-pet:rest-end', { at: Date.now() });
      fileLog('rest mode off');
      broadcast(true);
    }
    return restMode;
  }

  // ---------- 配置变更与窗口行为 ----------

  // 设置补丁的字段白名单与类型校验统一由 lib/config.cjs 负责，applyPatch 继续用 sanitizeConfig 兜底。
  function buildSettingsPatch(patch) {
    return sanitizeConfigPatch(patch, getValidSkinIds());
  }

  function applyPatch(patch, options = {}) {
    if (!patch || typeof patch !== 'object') return { ...config };
    const previous = { ...config };
    const next = {
      ...previous,
      ...patch,
    };
    if (!isValidSkin(next.skin)) next.skin = previous.skin;
    // 用 lib 的校验兜底，避免外部传入异常字段
    config = sanitizeConfig(next, getValidSkinIds());

    if (config.skin !== previous.skin) {
      fileLog(`skin changed ${previous.skin} -> ${config.skin}`);
    }
    for (const key of [
      'lyricFontSize',
      'lyricDisplay',
      'lyricColor',
      'autonomousBehavior',
      'autonomousBubble',
      'desktopRoam',
      'beatReactive',
      'beatIntensity',
      'luluOutfit',
      'luluAutoOutfit',
      'luluOutfitIntervalMin',
      'petNickname',
      'doubleClickAction',
      'playbackControls',
      'playbackControlsMode',
      'playbackControlsPosition',
      'playbackControlsStyle',
      'playbackControlsSpectrum',
      'playbackControlsPalette',
      'moodLink',
      'moodIntensity',
    ]) {
      if (config[key] !== previous[key]) {
        fileLog(`${key} changed ${previous[key]} -> ${config[key]}`);
      }
    }
    if (config.beatReactive !== previous.beatReactive || config.beatIntensity !== previous.beatIntensity) {
      if (!config.beatReactive) beatEngine.reset();
    }
    if (config.moodLink !== previous.moodLink || config.moodIntensity !== previous.moodIntensity) {
      fileLog(`mood atmosphere link=${config.moodLink} intensity=${config.moodIntensity}`);
    }
    if (config.playbackControls && !previous.playbackControls) {
      playbackControlsPeekUntil = Date.now() + PLAYBACK_CONTROLS_PEEK_MS;
    }
    if (roamState && (config.locked || !config.visible || !config.desktopRoam || config.size !== previous.size)) {
      cancelRoam(config.size !== previous.size ? 'resize' : 'config');
    }
    if (config.desktopRoam !== previous.desktopRoam) {
      roamBlocked = false;
      if (config.desktopRoam) roamNextAt = Date.now() + roamLib.ROAM.RESUME_DELAY_MS;
    } else if (
      config.desktopRoam &&
      (config.locked !== previous.locked || config.visible !== previous.visible || config.size !== previous.size)
    ) {
      roamBlocked = true;
    }
    if (restMode && (config.locked || !config.visible || config.size !== previous.size)) {
      restMode = false;
      stopRestMove();
      sendToPet('desktop-pet:rest-end', { at: Date.now() });
    }

    if (win && !win.isDestroyed()) {
      const bounds = win.getBounds();
      const needResize = config.size !== previous.size;
      const needMove = Boolean(
        options.position &&
          (!previous.position ||
            previous.position.x !== options.position.x ||
            previous.position.y !== options.position.y),
      );
      if (needResize || needMove) {
        const width = config.size;
        const height = config.size;
        const target = options.position
          ? { x: options.position.x, y: options.position.y, width, height }
          : {
              x: Math.round(bounds.x + bounds.width / 2 - width / 2),
              y: Math.round(bounds.y + bounds.height - height),
              width,
              height,
            };
        const clamped = clampToDisplay(target);
        win.setBounds(clamped);
        config.position = { x: clamped.x, y: clamped.y };
      }

      if (config.locked !== previous.locked) {
        win.setIgnoreMouseEvents(config.locked, { forward: true });
      }
      if (config.alwaysOnTop !== previous.alwaysOnTop) {
        win.setAlwaysOnTop(config.alwaysOnTop, 'normal');
        if (bubbleWin && !bubbleWin.isDestroyed()) {
          bubbleWin.setAlwaysOnTop(config.alwaysOnTop, 'normal');
        }
        if (playbackControlsWin && !playbackControlsWin.isDestroyed()) {
          playbackControlsWin.setAlwaysOnTop(config.alwaysOnTop, 'normal');
        }
      }
      if (config.visible !== previous.visible) {
        if (config.visible) {
          const clamped = clampToDisplay(win.getBounds());
          win.setBounds(clamped);
          config.position = { x: clamped.x, y: clamped.y };
          win.showInactive();
        } else {
          win.hide();
          // 隐藏桌宠时迷你播放器与节拍柱一起隐藏，即使常显模式也不单独悬浮。
          hidePlaybackControls({ immediate: true });
        }
      }
    }

    if (config.size !== previous.size) {
      // 尺寸变化后立刻重排歌词浮窗与迷你播放器，避免 16ms 防抖窗口内出现歌词空白或错位。
      updateBubbleOverlay(true);
      updatePlaybackControlsLayout(true);
    } else {
      scheduleBubbleOverlayUpdate();
      schedulePlaybackControlsUpdate();
    }
    syncPlaybackControls({ force: true });
    broadcast(true);
    // 设置修改后立即落盘，避免仅靠 roam / ready-to-show 等事件顺带保存导致重启后回退。
    persistConfig();
    return { ...config };
  }

  function setVisible(visible) {
    return applyPatch({ visible: Boolean(visible) });
  }

  function setLocked(locked) {
    return applyPatch({ locked: Boolean(locked) });
  }

  function setAlwaysOnTop(enabled) {
    return applyPatch({ alwaysOnTop: Boolean(enabled) });
  }

  function setSkin(skin) {
    if (!isValidSkin(skin)) return { ...config };
    return applyPatch({ skin });
  }

  function setLyricBubble(enabled) {
    return applyPatch({ lyricBubble: Boolean(enabled) });
  }

  function setPlaybackControls(enabled) {
    return applyPatch({ playbackControls: Boolean(enabled) });
  }

  function setPlaybackControlsMode(mode) {
    return applyPatch({ playbackControlsMode: normalizePlaybackControlsMode(mode) });
  }

  function setMoodLink(enabled) {
    return applyPatch({ moodLink: Boolean(enabled) });
  }

  function setLuluOutfit(outfit, meta = {}) {
    const next = outfitsLib.normalizeOutfit(outfit);
    if (next === config.luluOutfit) return { ...config };
    const reason = meta && typeof meta.reason === 'string' && meta.reason ? meta.reason : 'manual';
    fileLog(`luluOutfit ${config.luluOutfit} -> ${next} reason=${reason}`);
    return applyPatch({ luluOutfit: next });
  }

  function setAutonomousBehavior(enabled) {
    return applyPatch({ autonomousBehavior: Boolean(enabled) });
  }

  function setAutonomousBubble(enabled) {
    return applyPatch({ autonomousBubble: Boolean(enabled) });
  }

  function setDesktopRoam(enabled) {
    return applyPatch({ desktopRoam: Boolean(enabled) });
  }

  function setSize(size) {
    return applyPatch({ size: clampSize(size) });
  }

  function setBeatReactive(enabled) {
    return applyPatch({ beatReactive: Boolean(enabled) });
  }

  function resetPosition() {
    if (roamState) cancelRoam('reset-position');
    if (!win || win.isDestroyed()) {
      config.position = null;
      config.visible = true;
      persistConfig();
      broadcast(true);
      return { ...config };
    }
    const bounds = defaultBounds();
    win.setBounds(bounds);
    return applyPatch({ position: null, visible: true }, { position: { x: bounds.x, y: bounds.y } });
  }

  function focusMainWindow() {
    try {
      // 只选 Folia 自己的窗口：排除桌宠、设置中心、歌词与迷你播放器。
      // 之前漏掉 playbackControlsWin，迷你播放器可见时会把焦点/恢复操作落在它身上，主窗口无法从托盘恢复。
      const candidates = BrowserWindow.getAllWindows().filter(
        (item) => item && !isOwnWindow(item) && !item.isDestroyed(),
      );
      if (!candidates.length) return false;
      const areaOf = (item) => {
        try {
          const bounds = item.getBounds();
          return Math.max(0, Number(bounds.width) || 0) * Math.max(0, Number(bounds.height) || 0);
        } catch {
          return 0;
        }
      };
      // 优先可见窗口，再选面积最大的（Folia 主窗口），避免聚焦到歌词等小浮窗。
      const visible = candidates.filter((item) => item.isVisible() || item.isMinimized());
      const pool = visible.length ? visible : candidates;
      const target = pool.sort((a, b) => areaOf(b) - areaOf(a))[0];
      if (!target) return false;
      if (target.isMinimized()) target.restore();
      target.show();
      target.focus();
      if (typeof target.moveTop === 'function') target.moveTop();
      return true;
    } catch (error) {
      api.log.warn('聚焦 Folia 主窗口失败', error);
      return false;
    }
  }

  // ---------- 拖动（使用 screenX/screenY，不使用 -webkit-app-region 以免吞掉点击） ----------

  // 拖动后保持自由摆放：松手就停在当前屏幕工作区内的任意位置（越界时夹回屏幕，不下落、不吸附边缘）。
  function dragStart(payload) {
    roamBlocked = true;
    if (roamState) cancelRoam('drag');
    if (restMode) setRestMode(false);
    if (!win || win.isDestroyed() || config.locked) return false;
    if (!payload || !Number.isFinite(Number(payload.x)) || !Number.isFinite(Number(payload.y))) return false;
    const bounds = win.getBounds();
    const size = clampSize(config.size);
    dragState = {
      pointerX: Number(payload.x),
      pointerY: Number(payload.y),
      windowX: bounds.x,
      windowY: bounds.y,
      size,
    };
    return true;
  }

  function dragMove(payload) {
    if (!dragState || !win || win.isDestroyed()) return false;
    if (!payload || !Number.isFinite(Number(payload.x)) || !Number.isFinite(Number(payload.y))) return false;
    const nextX = dragState.windowX + (Number(payload.x) - dragState.pointerX);
    const nextY = dragState.windowY + (Number(payload.y) - dragState.pointerY);
    const size = dragState.size;
    win.setBounds({ x: Math.round(nextX), y: Math.round(nextY), width: size, height: size });
    scheduleBubbleOverlayUpdate();
    return true;
  }

  function dragEnd() {
    if (!dragState) return false;
    dragState = null;
    roamBlocked = true;
    if (!win || win.isDestroyed()) return false;
    const clamped = clampToDisplay(win.getBounds());
    win.setBounds(clamped);
    scheduleBubbleOverlayUpdate();
    config.position = { x: clamped.x, y: clamped.y };
    persistConfig();
    broadcast(true);
    return true;
  }

  // ---------- 形象资源、管理窗口与管理 IPC ----------

  function buildSkinAssets(skinId) {
    if (skinsLib.isBuiltinSkin(skinId)) {
      const meta = skinsLib.getBuiltinSkin(__dirname, skinId);
      if (!meta) return null;
      // 内置噜噜使用实时 3D 模型，不读取也不回退 2D 状态图。
      return { meta, assets: {} };
    }
    const meta =
      customSkinCache.find((item) => item.id === skinId) ||
      (dataDir ? skinsLib.getCustomSkin(dataDir, skinId) : null);
    if (!meta) return null;
    let skinDir = '';
    try {
      skinDir = skinsLib.customSkinDir(dataDir, meta.id);
    } catch {
      return null;
    }
    const assets = {};
    for (const state of skinsLib.STATES) {
      const relative = meta.assets[state];
      if (!relative) continue;
      const abs = path.join(skinDir, relative);
      assets[state] = `${pathToFileURL(abs).href}?v=${encodeURIComponent(meta.updatedAt || '')}`;
    }
    return { meta, assets };
  }

  function managerSkinEntry(meta, built) {
    return {
      id: meta.id,
      name: meta.name,
      builtin: Boolean(meta.builtin),
      mode: meta.builtin ? '3d' : meta.mode === 'single' ? 'single' : 'states',
      active: config.skin === meta.id,
      createdAt: meta.createdAt || null,
      updatedAt: meta.updatedAt || null,
      previewUrl: built && built.assets.idle ? built.assets.idle : '',
      assets: built ? built.assets : {},
      assetFiles: { ...(meta.assets || {}) },
    };
  }

  function managerSkinList() {
    const list = [];
    for (const builtin of skinsLib.BUILTIN_SKINS) {
      const built = buildSkinAssets(builtin.id);
      if (!built) continue;
      list.push(managerSkinEntry(built.meta, built));
    }
    for (const meta of customSkinCache) {
      const built = buildSkinAssets(meta.id);
      if (!built) continue;
      list.push(managerSkinEntry(meta, built));
    }
    return list;
  }

  function managerPayload(extra = {}) {
    return {
      ok: true,
      activeSkin: config.skin,
      activeSkinLabel: skinLabel(config.skin),
      skins: managerSkinList(),
      config: { ...config },
      listening: managerListeningReport(),
      ...extra,
    };
  }

  function resolvePetSkinAssets(skinId) {
    if (skinsLib.isBuiltinSkin(skinId)) {
      return { ok: true, skin: skinId, builtin: true, assets: {} };
    }
    const built = buildSkinAssets(skinId);
    if (!built || !built.assets.idle) {
      return { ok: false, skin: skinId, error: '找不到这个自定义形象' };
    }
    return {
      ok: true,
      skin: skinId,
      builtin: false,
      updatedAt: built.meta.updatedAt || '',
      assets: built.assets,
    };
  }

  function normalizeManagerTab(tab) {
    if (tab === 'skins' || tab === 'listening') return tab;
    return 'settings';
  }

  function showManagerTab(tab) {
    if (!managerWin || managerWin.isDestroyed()) return;
    const target = normalizeManagerTab(tab);
    const sendTab = () => {
      if (!managerWin || managerWin.isDestroyed()) return;
      try {
        managerWin.webContents.send('manager:switch-tab', target);
      } catch {
        // 管理窗口可能正在关闭
      }
    };
    if (managerWin.webContents.isLoading()) {
      managerWin.webContents.once('did-finish-load', sendTab);
    } else {
      sendTab();
    }
  }

  function openManagerWindow(initialTab = 'settings') {
    const tab = normalizeManagerTab(initialTab);
    roamBlocked = true;
    if (roamState) cancelRoam('manager');
    if (managerWin && !managerWin.isDestroyed()) {
      if (managerWin.isMinimized()) managerWin.restore();
      managerWin.show();
      managerWin.focus();
      showManagerTab(tab);
      return true;
    }
    managerWin = new BrowserWindow({
      width: 1040,
      height: 760,
      minWidth: 860,
      minHeight: 600,
      title: MANAGER_TITLE,
      backgroundColor: '#0d1018',
      show: false,
      autoHideMenuBar: true,
      resizable: true,
      minimizable: true,
      maximizable: true,
      webPreferences: {
        preload: path.join(__dirname, 'manager-preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
      },
    });
    try {
      managerWin.setMenuBarVisibility(false);
      managerWin.setMenu(null);
    } catch {
      // 忽略
    }
    managerWin.once('ready-to-show', () => {
      if (disposed || !managerWin || managerWin.isDestroyed()) return;
      managerWin.show();
      managerWin.focus();
      fileLog('manager window shown');
    });
    managerWin.on('closed', () => {
      managerWin = null;
      roamBlocked = true;
      clearAuxWindowReload('manager');
      fileLog('manager window closed');
      syncAuxTimers();
    });
    managerWin.webContents.on('console-message', (_event, level, message) => {
      if (level >= 2) fileLog(`manager console[${level}] ${message}`);
    });
    managerWin.webContents.on('render-process-gone', (_event, details) => {
      api.log.warn('桌宠设置中心渲染进程退出', details);
      fileLog(`manager render-process-gone ${JSON.stringify(details)}`);
      const reason = String((details && details.reason) || '');
      const scheduled = scheduleAuxWindowReload('manager', () => managerWin, details);
      if (!scheduled && reason !== 'clean-exit' && !disposed && !isQuitting) {
        // 频繁崩溃时关闭窗口，下一次打开设置中心会重新创建干净的渲染进程。
        closeManagerWindow();
      }
    });
    managerWin.loadFile(path.join(__dirname, 'manager.html'), { query: { tab } }).catch((error) => {
      api.log.error('加载桌宠设置中心失败', error);
      fileLog(`manager load failed ${String((error && error.stack) || error)}`);
    });
    fileLog(`manager window open tab=${tab}`);
    return true;
  }

  function closeManagerWindow() {
    if (!managerWin || managerWin.isDestroyed()) return;
    try {
      managerWin.close();
    } catch {
      // 忽略关闭失败
    }
  }

  async function pickImageFile(title) {
    const options = {
      title,
      properties: ['openFile'],
      filters: [
        {
          name: '图片（PNG / GIF / APNG / WebP / JPEG）',
          extensions: ['png', 'gif', 'apng', 'webp', 'jpg', 'jpeg'],
        },
      ],
    };
    const parent = managerWin && !managerWin.isDestroyed() ? managerWin : undefined;
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (!result || result.canceled || !Array.isArray(result.filePaths) || !result.filePaths[0]) {
      return null;
    }
    return result.filePaths[0];
  }

  function afterSkinMutation(extra = {}) {
    reloadSkins(true);
    broadcast(true);
    return managerPayload(extra);
  }

  const managerIpcHandlers = {
    'manager:list': async () => managerPayload(),
    'manager:save-settings': async (patch) => {
      const safePatch = buildSettingsPatch(patch);
      applyPatch(safePatch);
      fileLog(`manager apply-settings ${JSON.stringify(safePatch)}`);
      return managerPayload();
    },
    'manager:reset-settings': async () => {
      // 恢复默认设置：保留当前形象与窗口位置，其余设置与迷你播放器自定义尺寸回到默认值。
      const resetPatch = buildSettingsPatch({ ...DEFAULT_CONFIG, skin: config.skin });
      applyPatch({ ...resetPatch, playbackControlsSize: null });
      fileLog('manager reset-settings defaults');
      return managerPayload();
    },
    ...createManagerIpcHandlers({
      skinsLib,
      app,
      dialog,
      shell,
      listeningLib,
      DEFAULT_CONFIG,
      LISTENING_EXPORT_MAX_BASE64,
      getDataDir: () => dataDir,
      getConfig: () => config,
      getManagerWindow: () => managerWin,
      pickImageFile,
      afterSkinMutation,
      fileLog,
      reloadSkins,
      broadcast,
      managerPayload,
      isValidSkin,
      setSkin,
      applyPatch,
      managerListeningReport,
    }),
  };

  // ---------- 播放控制：悬浮控制条 + 右键子菜单 + Folia RPC 桥接 ----------

  function dispatchPlaybackAction(action, source = 'ui', payload = {}) {
    const act = String(action || '');
    if (!PLAYBACK_ACTIONS.includes(act)) {
      return { ok: false, error: `unknown playback action: ${act}` };
    }
    const extra = payload && typeof payload === 'object' ? payload : {};
    const message = { action: act, source, at: Date.now() };
    if (act === 'seek') {
      const seconds = Number(extra.seconds);
      if (!Number.isFinite(seconds) || seconds < 0) {
        return { ok: false, error: 'invalid seek position' };
      }
      message.seconds = seconds;
    }
    if (act === 'volume') {
      const value = Number(extra.value);
      if (!Number.isFinite(value)) return { ok: false, error: 'invalid volume value' };
      message.value = Math.min(1, Math.max(0, value));
    }
    if (act === 'mute') {
      if (typeof extra.muted === 'boolean') message.muted = extra.muted;
    }
    if (act === 'like') {
      playbackLikeSeq += 1;
      pendingLikeRequestId = `like-${playbackLikeSeq}`;
      message.requestId = pendingLikeRequestId;
    }
    try {
      api.rpc.send('pet-playback', message);
      fileLog(
        `playback action=${act} source=${source} rpcReady=${rpcReady}${act === 'seek' ? ` seconds=${message.seconds}` : ''}`,
      );
      return { ok: true, action: act, ...(act === 'seek' ? { seconds: message.seconds } : {}) };
    } catch (error) {
      const errorMessage = String((error && error.message) || error);
      fileLog(`playback action failed action=${act} source=${source} error=${errorMessage}`);
      return { ok: false, error: errorMessage };
    }
  }

  function requestPlaybackDetails(force = false) {
    if (disposed || !rpcReady) return;
    const now = Date.now();
    if (
      !force &&
      playbackDetails.queried &&
      now - playbackDetails.updatedAt < Math.max(3500, PLAYBACK_DETAIL_COOLDOWN_MS)
    ) {
      return;
    }
    if (!force && now - playbackDetailRequestedAt < PLAYBACK_DETAIL_COOLDOWN_MS) return;
    playbackDetailRequestedAt = now;
    playbackDetailSeq += 1;
    const requestId = playbackDetailSeq;
    try {
      api.rpc.send('pet-playback', {
        action: 'query',
        source: 'controls',
        requestId,
        at: now,
      });
    } catch {
      // client 尚未激活时忽略，下一次显示控制条或切歌会重新查询
    }
  }

  function resetPlaybackDetails(songKey) {
    const previousLoopMode = LOOP_MODES.includes(playbackDetails.loopMode) ? playbackDetails.loopMode : 'off';
    playbackDetails = {
      songKey: String(songKey || ''),
      queried: false,
      likeReady: false,
      liked: false,
      canLike: false,
      loopMode: previousLoopMode,
      volume: playbackDetails.volume,
      muted: playbackDetails.muted === true,
      queue: { kind: '', length: 0, currentIndex: -1, next: null },
      updatedAt: 0,
    };
    playbackDetailSeq += 1;
    playbackDetailRequestedAt = 0;
    pendingLikeRequestId = '';
  }

  function songKeyOfSnapshot(snapshot) {
    const summary = snapshot && typeof snapshot === 'object' ? snapshot : summarizeSnapshot(null);
    const song = String(summary.song || '');
    const artist = String(summary.artist || '');
    return song ? `${song}\u0000${artist}` : '';
  }

  function ensurePlaybackDetailsForSnapshot(snapshot, request = false) {
    const songKey = songKeyOfSnapshot(snapshot);
    if (playbackDetails.songKey !== songKey) {
      resetPlaybackDetails(songKey);
      if (request) requestPlaybackDetails(true);
    }
  }

  // 歌曲封面状态机已拆到 main/cover-sync.cjs，这里保留主进程内的薄封装以复用现有调用点。
  function coverSongKeyOfSnapshot(snapshot) {
    return coverSync.coverSongKeyOfSnapshot(snapshot);
  }

  function resetPlaybackCover(songKey = '') {
    return coverSync.resetPlaybackCover(songKey);
  }

  function ensurePlaybackCoverForSnapshot(snapshot) {
    return coverSync.ensurePlaybackCoverForSnapshot(snapshot);
  }

  function pushPlaybackControlsCover(snapshot) {
    return coverSync.pushPlaybackControlsCover(snapshot);
  }

  function buildPetCoverPayload(snapshot) {
    return coverSync.buildPetCoverPayload(snapshot);
  }

  function pushPlaybackCoverToPet(snapshot) {
    return coverSync.pushPlaybackCoverToPet(snapshot);
  }

  function syncPlaybackCover(snapshot) {
    return coverSync.syncPlaybackCover(snapshot);
  }

  function resetPlaybackControlsCoverDedupe() {
    coverSync.resetPlaybackControlsCoverDedupe();
  }

  function resetPetPlaybackCoverDedupe() {
    coverSync.resetPetCoverDedupe();
  }
  // ---------- 0.9.7 迷你播放器「收藏到歌单」：面板状态、60 秒缓存、超时与切歌保护 ----------

  function createPlaylistPanelState(placement = 'up') {
    return {
      open: false,
      placement: placement === 'down' ? 'down' : 'up',
      songRef: null,
      status: 'idle',
      loading: false,
      playlists: [],
      error: '',
      addingId: '',
      addError: '',
      requestId: 0,
    };
  }

  function isPlaylistAuthReason(reason) {
    const text = String(reason || '').trim().toLowerCase();
    return text === 'not-signed-in' || text === 'auth-required' || text === 'session-expired' || text === 'account-changed';
  }

  function clearPlaylistListTimer() {
    if (playlistListTimer) {
      clearTimeout(playlistListTimer);
      playlistListTimer = null;
    }
  }

  function clearPlaylistAddTimer() {
    if (playlistAddTimer) {
      clearTimeout(playlistAddTimer);
      playlistAddTimer = null;
    }
  }

  function invalidatePlaylistRequests() {
    playlistRequestSeq += 1;
    playlistListPendingId = 0;
    clearPlaylistListTimer();
    playlistAddSeq += 1;
    playlistAddPendingId = 0;
    clearPlaylistAddTimer();
  }

  function resetPlaylistPanelState() {
    invalidatePlaylistRequests();
    playlistPanel = createPlaylistPanelState(playlistPanel.placement);
  }

  function buildPlaylistPanelPayload() {
    const panel = playlistPanel;
    return {
      open: panel.open,
      placement: panel.placement,
      status: panel.status,
      loading: panel.loading,
      song: panel.songRef ? { song: panel.songRef.song, artist: panel.songRef.artist } : null,
      playlists: panel.open ? panel.playlists.map((item) => ({ ...item })) : [],
      error: panel.error,
      addingId: panel.addingId,
      addError: panel.addError,
    };
  }

  function pushPlaybackPlaylistPanel() {
    sendToPlaybackControls('desktop-controls:playlist-panel', buildPlaylistPanelPayload());
  }

  function sendPlaylistFeedback(ok, message, tone) {
    const safeTone = tone === 'info' || tone === 'error' || tone === 'success' ? tone : (ok ? 'success' : 'error');
    sendToPlaybackControls('desktop-controls:feedback', {
      action: 'playlist',
      ok: Boolean(ok),
      message: String(message || ''),
      tone: safeTone,
    });
  }

  function updatePlaybackPlaylistControl(snapshot = lastKnownSnapshot) {
    const summary = snapshot && typeof snapshot === 'object' ? snapshot : summarizeSnapshot(null);
    const available = playlistCapability.available !== false;
    const canPlaylist = available && playlistsLib.canAddSummaryToPlaylist(summary);
    let playlistLabel = '收藏到歌单';
    if (!available) {
      playlistLabel = playlistsLib.mapPlaylistFailure(playlistCapability.reason || 'unsupported');
    } else if (!summary.song || summary.state === 'stopped') {
      playlistLabel = '打开 Folia 播放歌曲后可以收藏到歌单';
    } else if (!playlistsLib.isNeteaseSong(summary)) {
      playlistLabel = '仅支持网易云音乐歌曲加入歌单';
    }
    return { canPlaylist, playlistLabel };
  }

  function finishPlaylistListFailure(seq, info) {
    if (seq !== playlistRequestSeq) return;
    if (playlistListPendingId === seq) playlistListPendingId = 0;
    clearPlaylistListTimer();
    const failure = info && typeof info === 'object' ? info : {};
    const message = playlistsLib.mapPlaylistFailure({
      reason: failure.reason,
      remoteCode: failure.remoteCode,
    });
    // 失败后不保留“新鲜”缓存：下次打开会重新拉取，避免把旧列表当作当前数据。
    if (playlistCache) playlistCache = { ...playlistCache, fetchedAt: 0 };
    if (playlistPanel.open) {
      playlistPanel.status = 'error';
      playlistPanel.loading = false;
      playlistPanel.error = message;
      playlistPanel.playlists = [];
      playlistPanel.addingId = '';
      playlistPanel.addError = '';
      pushPlaybackPlaylistPanel();
    }
    fileLog(
      `playlist list failed seq=${seq} reason=${String(failure.reason || '')} code=${failure.remoteCode === undefined ? '' : failure.remoteCode}`,
    );
  }

  function requestPlaylistList() {
    if (disposed || !playlistPanel.open || playlistPanel.addingId) return;
    clearPlaylistListTimer();
    playlistRequestSeq += 1;
    const seq = playlistRequestSeq;
    playlistListPendingId = seq;
    playlistPanel.loading = true;
    playlistPanel.error = '';
    playlistPanel.addError = '';
    if (!playlistPanel.playlists.length) playlistPanel.status = 'loading';
    pushPlaybackPlaylistPanel();
    if (!rpcReady) {
      finishPlaylistListFailure(seq, { reason: 'network' });
      return;
    }
    try {
      api.rpc.send('pet-playlists', { action: 'list', requestId: seq });
    } catch (error) {
      fileLog(`playlist list send failed ${String((error && error.message) || error)}`);
      finishPlaylistListFailure(seq, { reason: 'network' });
      return;
    }
    playlistListTimer = setTimeout(() => {
      playlistListTimer = null;
      if (disposed || seq !== playlistRequestSeq || playlistListPendingId !== seq) return;
      playlistListPendingId = 0;
      finishPlaylistListFailure(seq, { reason: 'timeout' });
    }, playlistsLib.LIST_TIMEOUT_MS);
  }

  function openPlaylistPanel() {
    const summary = lastKnownSnapshot || summarizeSnapshot(null);
    const songRef = playlistsLib.playlistSongRef(summary);
    if (!songRef) {
      sendPlaylistFeedback(false, '仅支持网易云音乐歌曲加入歌单');
      return;
    }
    if (playlistCapability.available === false) {
      sendPlaylistFeedback(false, playlistsLib.mapPlaylistFailure(playlistCapability.reason || 'unsupported'));
      return;
    }
    if (!rpcReady) {
      sendPlaylistFeedback(false, '正在连接 Folia，请稍后再试');
      return;
    }
    if (queuePanel.open) closeQueuePanel('switch');
    invalidatePlaylistRequests();
    playlistPanel.open = true;
    playlistPanel.songRef = songRef;
    playlistPanel.status = 'loading';
    playlistPanel.loading = false;
    playlistPanel.playlists = [];
    playlistPanel.error = '';
    playlistPanel.addingId = '';
    playlistPanel.addError = '';
    playlistPanel.requestId = playlistRequestSeq;
    updatePlaybackControlsLayout(true);
    if (playlistsLib.isPlaylistCacheFresh(playlistCache, Date.now())) {
      playlistPanel.status = 'ready';
      playlistPanel.playlists = playlistCache.playlists.map((item) => ({ ...item }));
      playlistPanel.loading = false;
      pushPlaybackPlaylistPanel();
      fileLog(`playlist panel open cached count=${playlistPanel.playlists.length}`);
      return;
    }
    pushPlaybackPlaylistPanel();
    fileLog(`playlist panel open songId=${songRef.songId}`);
    requestPlaylistList();
  }

  function closePlaylistPanel(reason = '') {
    if (!playlistPanel.open) return;
    const placement = playlistPanel.placement;
    invalidatePlaylistRequests();
    playlistPanel = createPlaylistPanelState(placement);
    if (!disposed && playbackControlsWin && !playbackControlsWin.isDestroyed()) {
      updatePlaybackControlsLayout(true);
      pushPlaybackPlaylistPanel();
    }
    if (reason) fileLog(`playlist panel closed reason=${reason}`);
  }

  function togglePlaylistPanel() {
    if (playlistPanel.open) {
      closePlaylistPanel('toggle');
      return;
    }
    openPlaylistPanel();
  }

  function refreshPlaylistPanel() {
    if (!playlistPanel.open || playlistPanel.addingId) return;
    requestPlaylistList();
  }

  function handlePlaylistAddFailure(seq, info, alreadyCleared = false) {
    if (!alreadyCleared && seq !== playlistAddPendingId) return;
    playlistAddPendingId = 0;
    clearPlaylistAddTimer();
    const failure = info && typeof info === 'object' ? info : {};
    const message = playlistsLib.mapPlaylistFailure({
      reason: failure.reason,
      remoteCode: failure.remoteCode,
    });
    if (isPlaylistAuthReason(failure.reason)) playlistCache = null;
    else if (playlistCache) playlistCache = { ...playlistCache, fetchedAt: 0 };
    if (playlistPanel.open) {
      playlistPanel.addingId = '';
      playlistPanel.addError = message;
      pushPlaybackPlaylistPanel();
    }
    sendPlaylistFeedback(false, message, 'error');
    fileLog(
      `playlist add failed seq=${seq} reason=${String(failure.reason || '')} code=${failure.remoteCode === undefined ? '' : failure.remoteCode}`,
    );
  }

  function addPlaylistSong(payload) {
    if (!playlistPanel.open || playlistPanel.status !== 'ready' || playlistPanel.loading || playlistPanel.addingId) return;
    const info = payload && typeof payload === 'object' ? payload : {};
    const playlistId = playlistsLib.normalizeId(info.playlistId);
    if (!playlistId) return;
    const target = playlistPanel.playlists.find((item) => item.id === playlistId);
    if (!target) return;
    const summary = lastKnownSnapshot || summarizeSnapshot(null);
    if (!playlistPanel.songRef || !playlistsLib.playlistMatchesSummary(playlistPanel.songRef, summary) || !playlistsLib.canAddSummaryToPlaylist(summary)) {
      closePlaylistPanel('song-changed');
      sendPlaylistFeedback(false, '歌曲已切换，请重新打开歌单面板');
      return;
    }
    if (!rpcReady) {
      playlistPanel.addError = '正在连接 Folia，请稍后再试';
      pushPlaybackPlaylistPanel();
      sendPlaylistFeedback(false, playlistPanel.addError, 'error');
      return;
    }
    playlistAddSeq += 1;
    const seq = playlistAddSeq;
    playlistAddPendingId = seq;
    playlistPanel.addingId = playlistId;
    playlistPanel.addError = '';
    pushPlaybackPlaylistPanel();
    clearPlaylistAddTimer();
    try {
      api.rpc.send('pet-playlists', {
        action: 'add',
        requestId: seq,
        playlistId,
        songId: playlistPanel.songRef.songId,
        playlistName: target.name,
      });
    } catch (error) {
      fileLog(`playlist add send failed ${String((error && error.message) || error)}`);
      handlePlaylistAddFailure(seq, { reason: 'network' });
      return;
    }
    playlistAddTimer = setTimeout(() => {
      playlistAddTimer = null;
      if (disposed || playlistAddPendingId !== seq || !playlistPanel.open) return;
      playlistAddPendingId = 0;
      if (playlistPanel.addingId === playlistId) playlistPanel.addingId = '';
      // 超时不能证明外部写入没发生，提示用户先确认再重试，避免重复操作。
      playlistPanel.addError = '操作超时，歌曲可能已加入，请先到歌单确认再重试';
      pushPlaybackPlaylistPanel();
      sendPlaylistFeedback(false, playlistPanel.addError, 'error');
      fileLog(`playlist add timeout seq=${seq} playlist=${playlistId}`);
    }, playlistsLib.ADD_TIMEOUT_MS);
  }

  function handlePlaylistActionResult(payload) {
    const info = payload && typeof payload === 'object' ? payload : {};
    const action = String(info.action || '');
    if (action === 'list') {
      const seq = Number(info.requestId);
      if (!Number.isFinite(seq) || seq !== playlistListPendingId) return { ok: true };
      playlistListPendingId = 0;
      clearPlaylistListTimer();
      if (info.ok !== true) {
        finishPlaylistListFailure(seq, { reason: info.reason, remoteCode: info.remoteCode });
        return { ok: true };
      }
      const playlists = playlistsLib.normalizeUserPlaylists(info.playlists || []);
      playlistCache = playlistsLib.createPlaylistCacheEntry(info.accountKey, playlists, Date.now());
      if (seq === playlistRequestSeq && playlistPanel.open) {
        playlistPanel.status = 'ready';
        playlistPanel.loading = false;
        playlistPanel.playlists = playlists;
        playlistPanel.error = '';
        playlistPanel.addError = '';
        playlistPanel.updatedAt = Date.now();
        pushPlaybackPlaylistPanel();
      }
      fileLog(`playlist list ok seq=${seq} count=${playlists.length}`);
      return { ok: true };
    }
    if (action === 'add') {
      const seq = Number(info.requestId);
      if (!Number.isFinite(seq) || seq !== playlistAddPendingId) return { ok: true };
      const playlistAddIdForResult = playlistPanel.addingId;
      const playlistAddTarget = playlistPanel.playlists.find((item) => item.id === playlistAddIdForResult);
      playlistAddPendingId = 0;
      clearPlaylistAddTimer();
      if (info.ok !== true) {
        if (info.reason === 'duplicate') {
          playlistPanel.addingId = '';
          const duplicateMessage = playlistsLib.playlistDuplicateMessage(playlistAddTarget ? playlistAddTarget.name : '');
          if (playlistPanel.open) closePlaylistPanel('duplicate');
          sendPlaylistFeedback(true, duplicateMessage, 'info');
          fileLog(`playlist add duplicate seq=${seq} playlist=${playlistAddIdForResult}`);
          return { ok: true };
        }
        handlePlaylistAddFailure(seq, { reason: info.reason, remoteCode: info.remoteCode }, true);
        return { ok: true };
      }
      const playlistId = playlistPanel.addingId;
      const target = playlistPanel.playlists.find((item) => item.id === playlistId);
      const addedSongId = playlistPanel.songRef ? playlistPanel.songRef.songId : '';
      playlistPanel.addingId = '';
      if (playlistCache) playlistCache = { ...playlistCache, fetchedAt: 0 };
      const message = playlistsLib.playlistAddedMessage(target ? target.name : '');
      if (playlistPanel.open) closePlaylistPanel('added');
      sendPlaylistFeedback(true, message);
      fileLog(`playlist add ok seq=${seq} playlist=${playlistId} song=${addedSongId}`);
      return { ok: true };
    }
    return { ok: true };
  }

  // 0.9.9：Folia 0.8.3+ 的网易云音源模组可能比桌宠晚就绪；渲染层会自动重探并回传能力变化。
  function handlePlaylistCapability(payload) {
    const info = payload && typeof payload === 'object' ? payload : {};
    const wasChecked = playlistCapability.checked === true;
    const wasAvailable = playlistCapability.available !== false;
    const previousReason = playlistCapability.reason;
    const reason = String(info.reason || '');
    playlistCapability = {
      checked: true,
      available: info.available === true,
      reason,
    };
    const nowAvailable = playlistCapability.available;
    if (!nowAvailable && playlistPanel.open) closePlaylistPanel('unsupported');
    if (nowAvailable && wasChecked && !wasAvailable) {
      // 音源从不可用恢复时丢弃旧缓存与错误文案，下一次打开按当前账号重新读取。
      playlistCache = null;
      if (playlistPanel.open) {
        playlistPanel.error = '';
        playlistPanel.addError = '';
        playlistPanel.status = 'idle';
      }
    }
    if (!disposed) updatePlaybackControlsUI(lastKnownSnapshot, true);
    const changed = !wasChecked || wasAvailable !== nowAvailable || previousReason !== reason;
    fileLog(`playlist capability available=${nowAvailable} reason=${reason} changed=${changed}`);
    return { ok: true };
  }

  // ---------- 0.9.10 迷你播放器「下一首预告 / 播放队列」 ----------

  function createQueuePanelState(placement = 'up') {
    return {
      open: false,
      placement: placement === 'down' ? 'down' : 'up',
      status: 'idle',
      loading: false,
      kind: '',
      length: 0,
      currentIndex: -1,
      version: '',
      items: [],
      error: '',
      pendingIndex: -1,
      songKey: '',
      requestId: 0,
    };
  }

  function isAnyPlaybackPanelOpen() {
    return Boolean(playlistPanel.open || queuePanel.open);
  }

  function activePlaybackPanel() {
    if (playlistPanel.open) return playlistPanel;
    if (queuePanel.open) return queuePanel;
    return null;
  }

  function pushActivePlaybackPanel() {
    if (playlistPanel.open) pushPlaybackPlaylistPanel();
    else if (queuePanel.open) pushPlaybackQueuePanel();
  }

  function normalizeQueueSummary(raw) {
    const src = raw && typeof raw === 'object' ? raw : null;
    if (!src) return { kind: '', length: 0, currentIndex: -1, next: null };
    const kind = src.kind === 'stage' || src.kind === 'fm' ? src.kind : 'queue';
    const length = Math.max(0, Number.isFinite(Number(src.length)) ? Math.floor(Number(src.length)) : 0);
    let currentIndex = Number.isFinite(Number(src.currentIndex)) ? Math.floor(Number(src.currentIndex)) : -1;
    if (length > 0) currentIndex = Math.min(length - 1, Math.max(-1, currentIndex));
    else currentIndex = -1;
    let next = null;
    if (kind !== 'stage' && src.next && typeof src.next === 'object' && src.next.name) {
      next = {
        name: String(src.next.name).trim().slice(0, 160),
        artist: String(src.next.artist || '').trim().slice(0, 120),
      };
    }
    return { kind, length, currentIndex, next };
  }

  function normalizeQueueItems(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const items = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const index = Number(entry.index);
      if (!Number.isInteger(index) || index < 0 || seen.has(index)) continue;
      const name = String(entry.name || '').trim().slice(0, 160);
      if (!name) continue;
      seen.add(index);
      items.push({
        index,
        name,
        artist: String(entry.artist || '').trim().slice(0, 120),
        ref: typeof entry.ref === 'string' ? entry.ref.slice(0, 240) : '',
      });
    }
    items.sort((a, b) => a.index - b.index);
    return items.slice(0, QUEUE_MAX_ITEMS);
  }

  function buildQueuePanelPayload() {
    const panel = queuePanel;
    return {
      open: panel.open,
      placement: panel.placement,
      status: panel.status,
      loading: panel.loading,
      kind: panel.kind,
      length: panel.length,
      currentIndex: panel.currentIndex,
      version: panel.version,
      items: panel.open ? panel.items.map((item) => ({ ...item })) : [],
      error: panel.error,
      pendingIndex: panel.pendingIndex,
      truncated: panel.open && panel.length > panel.items.length && panel.items.length > 0,
    };
  }

  function pushPlaybackQueuePanel() {
    sendToPlaybackControls('desktop-controls:queue-panel', buildQueuePanelPayload());
  }

  function sendQueueFeedback(ok, message, tone) {
    sendToPlaybackControls('desktop-controls:feedback', {
      action: 'queue',
      ok: Boolean(ok),
      message: String(message || ''),
      tone: tone || (ok ? 'success' : 'error'),
    });
  }

  function clearQueueListTimer() {
    if (queueListTimer) {
      clearTimeout(queueListTimer);
      queueListTimer = null;
    }
  }

  function clearQueuePlayTimer() {
    if (queuePlayTimer) {
      clearTimeout(queuePlayTimer);
      queuePlayTimer = null;
    }
  }

  function invalidateQueueRequests() {
    queueRequestSeq += 1;
    queueListPendingId = 0;
    clearQueueListTimer();
    queuePlaySeq += 1;
    queuePlayPendingId = 0;
    clearQueuePlayTimer();
  }

  function resetQueuePanelState() {
    invalidateQueueRequests();
    queuePanel = createQueuePanelState(queuePanel.placement);
  }

  function queueFailureMessage(reason) {
    const value = String(reason || '');
    if (value === 'unavailable') return '当前 Folia 版本不支持读取播放队列';
    if (value === 'timeout') return '读取播放队列超时，请重试';
    if (value === 'network') return '正在连接 Folia，请稍后再试';
    return '播放队列读取失败，请重试';
  }

  function applyQueuePanelSnapshot(queue) {
    const summary = normalizeQueueSummary(queue);
    const version =
      queue && (typeof queue.version === 'string' || typeof queue.version === 'number') ? queue.version : '';
    queuePanel.kind = summary.kind;
    queuePanel.length = summary.length;
    queuePanel.currentIndex = summary.currentIndex;
    queuePanel.version = version;
    queuePanel.items = summary.kind === 'stage' ? [] : normalizeQueueItems(queue && queue.items);
    queuePanel.status = 'ready';
    queuePanel.loading = false;
    queuePanel.error = '';
    queuePanel.songKey = songKeyOfSnapshot(lastKnownSnapshot);
  }

  function finishQueueListFailure(seq, info, alreadyCleared = false) {
    if (!alreadyCleared && seq !== queueListPendingId) return;
    queueListPendingId = 0;
    clearQueueListTimer();
    const failure = info && typeof info === 'object' ? info : {};
    const message = queueFailureMessage(failure.reason);
    if (queuePanel.open) {
      queuePanel.status = 'error';
      queuePanel.loading = false;
      queuePanel.error = message;
      queuePanel.items = [];
      queuePanel.pendingIndex = -1;
      pushPlaybackQueuePanel();
    }
    fileLog(`queue list failed seq=${seq} reason=${String(failure.reason || '')}`);
  }

  function requestQueueList() {
    if (disposed || !queuePanel.open) return;
    clearQueueListTimer();
    queueRequestSeq += 1;
    const seq = queueRequestSeq;
    queueListPendingId = seq;
    queuePanel.loading = true;
    queuePanel.error = '';
    if (!queuePanel.items.length) queuePanel.status = 'loading';
    pushPlaybackQueuePanel();
    if (!rpcReady) {
      finishQueueListFailure(seq, { reason: 'network' });
      return;
    }
    try {
      api.rpc.send('pet-queue', { action: 'list', requestId: seq });
    } catch (error) {
      fileLog(`queue list send failed ${String((error && error.message) || error)}`);
      finishQueueListFailure(seq, { reason: 'network' });
      return;
    }
    queueListTimer = setTimeout(() => {
      queueListTimer = null;
      if (disposed || seq !== queueRequestSeq || queueListPendingId !== seq) return;
      finishQueueListFailure(seq, { reason: 'timeout' });
    }, QUEUE_LIST_TIMEOUT_MS);
  }

  function openQueuePanel() {
    if (!rpcReady) {
      sendQueueFeedback(false, '正在连接 Folia，请稍后再试', 'error');
      return;
    }
    if (playlistPanel.open) closePlaylistPanel('switch');
    clearQueueListTimer();
    clearQueuePlayTimer();
    queuePlayPendingId = 0;
    queuePanel.open = true;
    queuePanel.status = 'loading';
    queuePanel.loading = false;
    queuePanel.kind = '';
    queuePanel.length = 0;
    queuePanel.currentIndex = -1;
    queuePanel.version = '';
    queuePanel.items = [];
    queuePanel.error = '';
    queuePanel.pendingIndex = -1;
    queuePanel.songKey = songKeyOfSnapshot(lastKnownSnapshot);
    queuePanel.requestId = queueRequestSeq;
    updatePlaybackControlsLayout(true);
    pushPlaybackQueuePanel();
    fileLog('queue panel open');
    requestQueueList();
  }

  function closeQueuePanel(reason = '') {
    if (!queuePanel.open) return;
    const placement = queuePanel.placement;
    invalidateQueueRequests();
    queuePanel = createQueuePanelState(placement);
    if (!disposed && playbackControlsWin && !playbackControlsWin.isDestroyed()) {
      updatePlaybackControlsLayout(true);
      pushPlaybackQueuePanel();
    }
    if (reason) fileLog(`queue panel closed reason=${reason}`);
  }

  function toggleQueuePanel() {
    if (queuePanel.open) {
      closeQueuePanel('toggle');
      return;
    }
    openQueuePanel();
  }

  function refreshQueuePanel() {
    if (!queuePanel.open || queuePanel.pendingIndex >= 0) return;
    requestQueueList();
  }

  function handleQueuePlayFailure(seq, info, alreadyCleared = false) {
    if (!alreadyCleared && seq !== queuePlayPendingId) return;
    queuePlayPendingId = 0;
    clearQueuePlayTimer();
    const failure = info && typeof info === 'object' ? info : {};
    const reason = String(failure.reason || '');
    const message =
      reason === 'timeout'
        ? '切换歌曲超时，请重试'
        : reason === 'stage'
          ? '当前播放模式无法从队列切歌'
          : reason === 'queue-changed'
            ? '播放队列已更新，请重新选择歌曲'
            : reason === 'invalid-index'
              ? '这首歌不在当前播放队列中'
              : reason === 'unavailable'
                ? '当前 Folia 版本不支持从队列切歌'
                : '切换歌曲失败，请重试';
    if (queuePanel.open) {
      queuePanel.pendingIndex = -1;
      queuePanel.error = message;
      pushPlaybackQueuePanel();
    }
    sendQueueFeedback(false, message, 'error');
    fileLog(`queue play failed seq=${seq} reason=${reason}`);
    if (reason === 'queue-changed' && queuePanel.open) requestQueueList();
  }

  function playQueueItemFromPanel(payload) {
    if (!queuePanel.open || queuePanel.status !== 'ready' || queuePanel.loading || queuePanel.pendingIndex >= 0) return;
    const info = payload && typeof payload === 'object' ? payload : {};
    const index = Number(info.index);
    if (!Number.isInteger(index) || index < 0) return;
    const target = queuePanel.items.find((item) => item.index === index);
    if (!target || index === queuePanel.currentIndex) return;
    if (!rpcReady) {
      queuePanel.error = '正在连接 Folia，请稍后再试';
      pushPlaybackQueuePanel();
      sendQueueFeedback(false, queuePanel.error, 'error');
      return;
    }
    queuePlaySeq += 1;
    const seq = queuePlaySeq;
    queuePlayPendingId = seq;
    queuePanel.pendingIndex = index;
    queuePanel.error = '';
    pushPlaybackQueuePanel();
    clearQueuePlayTimer();
    try {
      api.rpc.send('pet-queue', {
        action: 'play',
        requestId: seq,
        index,
        version: queuePanel.version === '' ? undefined : queuePanel.version,
      });
    } catch (error) {
      fileLog(`queue play send failed ${String((error && error.message) || error)}`);
      handleQueuePlayFailure(seq, { reason: 'network' });
      return;
    }
    queuePlayTimer = setTimeout(() => {
      queuePlayTimer = null;
      if (disposed || seq !== queuePlaySeq || queuePlayPendingId !== seq) return;
      handleQueuePlayFailure(seq, { reason: 'timeout' });
    }, QUEUE_PLAY_TIMEOUT_MS);
  }

  function handleQueueActionResult(payload) {
    const info = payload && typeof payload === 'object' ? payload : {};
    const action = String(info.action || '');
    if (action === 'list') {
      const seq = Number(info.requestId);
      if (!Number.isFinite(seq) || seq !== queueListPendingId) return { ok: true };
      queueListPendingId = 0;
      clearQueueListTimer();
      if (info.ok !== true) {
        finishQueueListFailure(seq, { reason: info.reason }, true);
        return { ok: true };
      }
      const queue = info.queue && typeof info.queue === 'object' ? info.queue : null;
      if (!queue) {
        finishQueueListFailure(seq, { reason: 'failed' }, true);
        return { ok: true };
      }
      playbackDetails.queue = normalizeQueueSummary(queue);
      if (seq === queueRequestSeq && queuePanel.open) {
        applyQueuePanelSnapshot(queue);
        pushPlaybackQueuePanel();
      }
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      fileLog(
        `queue list ok seq=${seq} kind=${playbackDetails.queue.kind} length=${playbackDetails.queue.length} items=${normalizeQueueItems(queue.items).length}`,
      );
      return { ok: true };
    }
    if (action === 'play') {
      const seq = Number(info.requestId);
      if (!Number.isFinite(seq) || seq !== queuePlayPendingId) return { ok: true };
      queuePlayPendingId = 0;
      clearQueuePlayTimer();
      if (info.ok !== true) {
        handleQueuePlayFailure(seq, { reason: info.reason }, true);
        return { ok: true };
      }
      const index = queuePanel.pendingIndex;
      const target = queuePanel.items.find((item) => item.index === index);
      queuePanel.pendingIndex = -1;
      if (queuePanel.open) closeQueuePanel('played');
      sendQueueFeedback(true, target ? `正在播放：${target.name}` : '已切换歌曲', 'success');
      fileLog(`queue play ok seq=${seq} index=${index}`);
      return { ok: true };
    }
    return { ok: true };
  }

  function playbackLoopLabel(mode) {
    if (mode === 'all') return '列表循环';
    if (mode === 'one') return '单曲循环';
    return '顺序播放';
  }

  function buildPlaybackMenu() {
    const snapshot = lastKnownSnapshot || summarizeSnapshot(null);
    ensurePlaybackDetailsForSnapshot(snapshot, true);
    const playing = snapshot.state === 'playing';
    const title = String(snapshot.song || '').trim();
    const shortTitle = title.length > 12 ? `${title.slice(0, 11)}…` : title;
    const canLike = playbackDetails.likeReady && playbackDetails.canLike;
    return {
      label: shortTitle ? `播放控制 · ${shortTitle}` : '播放控制',
      submenu: [
        {
          label: '上一曲',
          click: () => dispatchPlaybackAction('previous', 'menu'),
        },
        {
          label: playing ? '暂停' : '播放',
          click: () => dispatchPlaybackAction('toggle', 'menu'),
        },
        {
          label: '下一曲',
          click: () => dispatchPlaybackAction('next', 'menu'),
        },
        { type: 'separator' },
        {
          label: playbackDetails.liked ? '取消收藏当前歌曲' : '收藏当前歌曲',
          enabled: Boolean(title && canLike),
          click: () => dispatchPlaybackAction('like', 'menu'),
        },
        {
          label: '打乱队列',
          click: () => dispatchPlaybackAction('shuffle', 'menu'),
        },
        {
          label: `播放模式：${playbackLoopLabel(playbackDetails.loopMode)}`,
          click: () => dispatchPlaybackAction('loop-next', 'menu'),
        },
        { type: 'separator' },
        {
          label: '悬浮播放控制条',
          type: 'checkbox',
          checked: config.playbackControls,
          click: (item) => {
            fileLog(`menu playbackControls ${config.playbackControls} -> ${item.checked}`);
            setPlaybackControls(item.checked);
          },
        },
      ],
    };
  }

  function sendToPlaybackControls(channel, payload, options = {}) {
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    if (!options.force && playbackControlsWin.webContents.isLoading()) return;
    try {
      playbackControlsWin.webContents.send(channel, payload);
    } catch (error) {
      api.log.warn('发送播放控制条消息失败', error);
    }
  }

  // 迷你播放器节拍小柱：复用节拍引擎旁路分析结果（不读麦克风），控制条可见时每 60ms 推送一次平滑等级。
  function playbackControlsBeatPayload() {
    const empty = { active: false, level: 0, pulse: 0, bass: 0, bpm: 0 };
    if (!config.beatReactive) return empty;
    const snapshot = lastKnownSnapshot || summarizeSnapshot(null);
    if (!snapshot || snapshot.state !== 'playing') return empty;
    const beat = beatEngine.snapshot(Date.now());
    const clamp01 = (value) => {
      const number = Number(value);
      return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0;
    };
    return {
      active: Boolean(beat && beat.active && (clamp01(beat.level) > 0.015 || clamp01(beat.bass) > 0.02)),
      level: Number(clamp01(beat && beat.level).toFixed(3)),
      pulse: Number(clamp01(beat && beat.pulse).toFixed(3)),
      bass: Number(clamp01(beat && beat.bass).toFixed(3)),
      bpm: Math.max(0, Math.round(Number(beat && beat.bpm) || 0)),
    };
  }

  function pushPlaybackControlsBeat(force = false) {
    if (disposed || !playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    if (!playbackControlsReady || playbackControlsWin.webContents.isLoading()) return;
    if (!playbackControlsVisible && !force) return;
    const payload = playbackControlsBeatPayload();
    const key = `${payload.active ? 1 : 0}|${payload.level.toFixed(2)}|${payload.pulse.toFixed(2)}|${payload.bass.toFixed(2)}|${payload.bpm}`;
    if (!force && key === playbackControlsBeatSentKey) return;
    playbackControlsBeatSentKey = key;
    sendToPlaybackControls('desktop-controls:beat', payload);
  }

  function startPlaybackControlsBeatLoop() {
    if (disposed || playbackControlsBeatTimer) return;
    pushPlaybackControlsBeat(true);
    playbackControlsBeatTimer = setInterval(() => {
      if (disposed) return;
      if (!playbackControlsVisible) return;
      pushPlaybackControlsBeat(false);
    }, PLAYBACK_CONTROLS_BEAT_MS);
  }

  function stopPlaybackControlsBeatLoop(sendIdle = false) {
    if (playbackControlsBeatTimer) {
      clearInterval(playbackControlsBeatTimer);
      playbackControlsBeatTimer = null;
    }
    if (sendIdle) {
      playbackControlsBeatSentKey = '';
      pushPlaybackControlsBeat(true);
    } else {
      playbackControlsBeatSentKey = '';
    }
  }

  function playbackControlsLayout() {
    const customSize = playbackControlsLib.normalizeCustomSize(config.playbackControlsSize);
    const width = customSize ? customSize.width : playbackControlsLib.WIDTH;
    const height = customSize ? customSize.height : playbackControlsLib.HEIGHT;
    if (!win || win.isDestroyed()) {
      return { x: 0, y: 0, width, height, side: 'bottom' };
    }
    const petBounds = win.getBounds();
    const area = displayWorkAreaFor(petBounds);
    let bubbleBounds = null;
    if (bubbleWin && !bubbleWin.isDestroyed() && bubbleWin.isVisible()) {
      try {
        bubbleBounds = bubbleWin.getBounds();
      } catch {
        bubbleBounds = null;
      }
    }
    return playbackControlsLib.positionPlaybackControls({
      petBounds,
      area,
      bubbleBounds,
      preference: config.playbackControlsPosition,
      gap: PLAYBACK_CONTROLS_GAP,
      width,
      height,
      lockWidth: Boolean(customSize),
    });
  }

  function currentPlaybackControlsLayout() {
    const base = playbackControlsLayout();
    if (!isAnyPlaybackPanelOpen()) return { base, layout: base, placement: 'up' };
    let area;
    try {
      area = displayWorkAreaFor({ x: base.x, y: base.y, width: base.width, height: base.height });
    } catch {
      area = { x: 0, y: 0, width: 1280, height: 720 };
    }
    // 歌单面板只临时占用标准 90px 控制条之外的空间；关闭后仍恢复自定义高度。
    const panelBase = { ...base, height: playbackControlsLib.HEIGHT };
    const expanded = playbackControlsLib.expandPlaybackControlsLayout(panelBase, {
      panelHeight: playbackControlsLib.PANEL_MAX_HEIGHT,
      area,
    });
    return { base, layout: { ...base, ...expanded }, placement: expanded.placement };
  }

  function updatePlaybackControlsLayout(force = false) {
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    if (playbackControlsResize) return;
    const computed = currentPlaybackControlsLayout();
    const layout = computed.layout;
    const activePanel = activePlaybackPanel();
    const placement = activePanel ? computed.placement : 'up';
    const placementChanged = Boolean(activePanel && activePanel.placement !== placement);
    if (activePanel) activePanel.placement = placement;
    const key = `${layout.x},${layout.y},${layout.width},${layout.height},${layout.side || ''},${activePanel ? placement : ''}`;
    if (!force && key === playbackControlsLastLayoutKey) {
      if (placementChanged) pushActivePlaybackPanel();
      return;
    }
    playbackControlsLastLayoutKey = key;
    try {
      playbackControlsWin.setBounds({
        x: layout.x,
        y: layout.y,
        width: layout.width,
        height: layout.height,
      });
    } catch (error) {
      api.log.warn('设置播放控制条位置失败', error);
    }
    // 迷你播放器可能因屏幕边缘夹取与歌词浮窗重叠；重排后把歌词窗重新抬回最上层。
    if (
      config.alwaysOnTop &&
      bubbleWin &&
      !bubbleWin.isDestroyed() &&
      bubbleWin.isVisible()
    ) {
      try {
        bubbleWin.moveTop();
      } catch {
        // 忽略置顶失败
      }
    }
    if (placementChanged) pushActivePlaybackPanel();
  }

  function schedulePlaybackControlsUpdate() {
    if (playbackControlsLayoutTimer) return;
    playbackControlsLayoutTimer = setTimeout(() => {
      playbackControlsLayoutTimer = null;
      if (disposed) return;
      updatePlaybackControlsLayout(true);
    }, 16);
  }

  function resetPlaybackControlsSize() {
    if (playbackControlsResize) return;
    if (config.playbackControlsSize != null) {
      config.playbackControlsSize = null;
      persistConfig();
      playbackControlsLastLayoutKey = '';
      fileLog('controls size reset auto');
    }
    updatePlaybackControlsLayout(true);
  }

  function onPlaybackControlsResize(event, payload) {
    if (!isPlaybackControlsSender(event)) return;
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const phase = String(data.phase || '');
    if (phase === 'reset') {
      resetPlaybackControlsSize();
      return;
    }
    if (phase === 'start') {
      if (playbackControlsResize) return;
      const edge = playbackControlsLib.normalizeResizeEdge(data.edge);
      if (!edge) return;
      if (playlistPanel.open) closePlaylistPanel('resize');
      if (queuePanel.open) closeQueuePanel('resize');
      let bounds;
      try {
        bounds = playbackControlsWin.getBounds();
      } catch {
        return;
      }
      playbackControlsResize = {
        edge,
        startBounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        startX: Number(data.screenX) || 0,
        startY: Number(data.screenY) || 0,
      };
      playbackControlsInteracting = true;
      playbackControlsHideAt = 0;
      if (playbackControlsVisible) updatePlaybackControlsVisibility(true);
      fileLog(`controls resize start edge=${edge} bounds=${bounds.x},${bounds.y},${bounds.width},${bounds.height}`);
      return;
    }
    const state = playbackControlsResize;
    if (!state) return;
    const dx = (Number(data.screenX) || 0) - state.startX;
    const dy = (Number(data.screenY) || 0) - state.startY;
    const area = displayWorkAreaFor(state.startBounds);
    const next = playbackControlsLib.resizePlaybackBounds(state.startBounds, state.edge, dx, dy, area);
    if (phase === 'move') {
      try {
        const current = playbackControlsWin.getBounds();
        if (current.x !== next.x || current.y !== next.y || current.width !== next.width || current.height !== next.height) {
          playbackControlsWin.setBounds(next);
        }
      } catch (error) {
        api.log.warn('调整播放控制条大小失败', error);
      }
      playbackControlsLastLayoutKey = '';
      return;
    }
    if (phase === 'end') {
      playbackControlsResize = null;
      const changed =
        next.x !== state.startBounds.x ||
        next.y !== state.startBounds.y ||
        next.width !== state.startBounds.width ||
        next.height !== state.startBounds.height;
      if (!changed) {
        playbackControlsLastLayoutKey = '';
        playbackControlsInteracting = false;
        fileLog(`controls resize noop edge=${state.edge}`);
        updatePlaybackControlsLayout(true);
        return;
      }
      try {
        playbackControlsWin.setBounds(next);
      } catch (error) {
        api.log.warn('保存播放控制条大小失败', error);
      }
      const sameAsDefault = next.width === playbackControlsLib.WIDTH && next.height === playbackControlsLib.HEIGHT;
      const size = sameAsDefault ? null : playbackControlsLib.normalizeCustomSize({ width: next.width, height: next.height });
      config.playbackControlsSize = size;
      persistConfig();
      playbackControlsLastLayoutKey = '';
      playbackControlsInteracting = false;
      fileLog(`controls resize end edge=${state.edge} bounds=${next.x},${next.y},${next.width},${next.height} size=${size ? `${size.width}x${size.height}` : 'auto'}`);
      updatePlaybackControlsLayout(true);
      return;
    }
    if (phase === 'cancel') {
      playbackControlsResize = null;
      try {
        playbackControlsWin.setBounds(state.startBounds);
      } catch {}
      playbackControlsLastLayoutKey = '';
      playbackControlsInteracting = false;
      fileLog(`controls resize cancel edge=${state.edge}`);
      updatePlaybackControlsLayout(true);
    }
  }

  function updatePlaybackControlsUI(snapshot, force = false) {
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    if (playbackControlsWin.webContents.isLoading() && !force) return;
    const summary = snapshot && typeof snapshot === 'object' ? snapshot : summarizeSnapshot(null);
    const playing = summary.state === 'playing';
    const song = String(summary.song || '');
    const artist = String(summary.artist || '');
    const songKey = songKeyOfSnapshot(summary);
    ensurePlaybackDetailsForSnapshot(summary, true);
    ensurePlaybackCoverForSnapshot(summary);
    pushPlaybackControlsCover(summary);
    pushPlaybackCoverToPet(summary);
    const now = Date.now();
    const duration = Math.max(0, Number(summary.duration) || 0);
    const position = Math.max(0, Number(summary.position) || 0);
    const mood = moodEngine.getState();
    const moodActive = Boolean(mood && mood.active && playing);
    const playlistControl = updatePlaybackPlaylistControl(summary);
    const lyric = String(summary.lyric || '').trim().slice(0, 120);
    const lyricBubble = config.lyricBubble !== false;
    const loopMode = LOOP_MODES.includes(playbackDetails.loopMode) ? playbackDetails.loopMode : 'off';
    const payload = {
      playing,
      state: ['playing', 'paused', 'stopped'].includes(summary.state) ? summary.state : 'stopped',
      song,
      artist,
      lyric,
      lyricBubble,
      style: normalizePlaybackControlsStyle(config.playbackControlsStyle),
      position,
      duration,
      loopMode,
      mood: mood
        ? {
            active: moodActive,
            id: moodActive ? mood.id : 'none',
            label: moodActive ? mood.label : '',
            color: moodActive ? mood.color : '#ffffff',
            accent: moodActive ? mood.accent : '#ffffff',
            bpm: moodActive ? mood.bpm : 0,
          }
        : null,
      liked: playbackDetails.songKey === songKey ? playbackDetails.liked : false,
      canLike: playbackDetails.songKey === songKey && playbackDetails.likeReady && playbackDetails.canLike,
      likeReady: playbackDetails.songKey === songKey && playbackDetails.likeReady,
      alwaysVisible: playbackControlsLib.isAlwaysVisibleMode(config.playbackControlsMode),
      canPlaylist: playlistControl.canPlaylist,
      playlistLabel: playlistControl.playlistLabel,
      volume:
        playbackDetails.volume !== null && Number.isFinite(Number(playbackDetails.volume))
          ? Math.min(1, Math.max(0, Number(playbackDetails.volume)))
          : null,
      muted: playbackDetails.muted === true,
      spectrum: normalizePlaybackControlsSpectrum(config.playbackControlsSpectrum),
      palette: normalizePlaybackControlsPalette(config.playbackControlsPalette),
      companionDays:
        growth && Number.isFinite(Number(growth.companionDays)) ? Math.max(0, Number(growth.companionDays)) : 0,
      upNext: {
        kind: playbackDetails.queue ? playbackDetails.queue.kind : '',
        length: playbackDetails.queue ? playbackDetails.queue.length : 0,
        currentIndex: playbackDetails.queue ? playbackDetails.queue.currentIndex : -1,
        next:
          playbackDetails.queue && playbackDetails.queue.next
            ? { ...playbackDetails.queue.next }
            : null,
      },
    };
    const key = JSON.stringify({
      playing: payload.playing,
      state: payload.state,
      song: payload.song,
      artist: payload.artist,
      lyric: payload.lyric,
      lyricBubble: payload.lyricBubble,
      style: payload.style,
      duration: Math.round(payload.duration * 10),
      loopMode: payload.loopMode,
      mood: payload.mood ? [payload.mood.active, payload.mood.id, payload.mood.label, payload.mood.color, payload.mood.bpm] : null,
      liked: payload.liked,
      canLike: payload.canLike,
      likeReady: payload.likeReady,
      alwaysVisible: payload.alwaysVisible,
      canPlaylist: payload.canPlaylist,
      playlistLabel: payload.playlistLabel,
      volume: payload.volume === null ? null : Math.round(payload.volume * 200),
      muted: payload.muted,
      spectrum: payload.spectrum,
      palette: payload.palette,
      companionDays: payload.companionDays,
      upNext: payload.upNext,
    });
    const periodic = playbackControlsVisible && playing && now - playbackControlsLastUiSentAt >= PLAYBACK_CONTROLS_UI_MIN_MS;
    if (!force && key === playbackControlsLastUiKey && !periodic) return;
    if (!force && key === playbackControlsLastUiKey && periodic) {
      // 播放中只在进度变化足够明显时更新，保持进度条平滑又不过度发送。
      const lastPosition = Number(playbackControlsLastUiPosition) || 0;
      if (Math.abs(payload.position - lastPosition) < 0.2) return;
    }
    playbackControlsLastUiKey = key;
    playbackControlsLastUiPosition = position;
    playbackControlsLastUiSentAt = now;
    sendToPlaybackControls('desktop-controls:state', payload, { force });
  }

  function isCursorOverPlaybackControlsTarget() {
    try {
      const cursor = screen.getCursorScreenPoint();
      const inside = (bounds, pad) =>
        bounds &&
        cursor.x >= bounds.x - pad &&
        cursor.x <= bounds.x + bounds.width + pad &&
        cursor.y >= bounds.y - pad &&
        cursor.y <= bounds.y + bounds.height + pad;
      if (win && !win.isDestroyed() && win.isVisible() && inside(win.getBounds(), 8)) return true;
      if (
        playbackControlsVisible &&
        playbackControlsWin &&
        !playbackControlsWin.isDestroyed() &&
        playbackControlsWin.isVisible() &&
        inside(playbackControlsWin.getBounds(), 10)
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function isOwnWindow(candidate) {
    return Boolean(
      candidate &&
        (candidate === win ||
          candidate === managerWin ||
          candidate === bubbleWin ||
          candidate === playbackControlsWin),
    );
  }

  function attachFoliaWindowFullscreen(target) {
    if (!target || target.isDestroyed() || isOwnWindow(target) || attachedFoliaWindows.has(target)) return;
    const update = () => syncFoliaFullscreen();
    const onEnter = () => {
      nativeFullscreenWindows.add(target);
      update();
    };
    const onLeave = () => {
      nativeFullscreenWindows.delete(target);
      update();
    };
    const onEnterHtml = () => {
      htmlFullscreenWindows.add(target);
      update();
    };
    const onLeaveHtml = () => {
      htmlFullscreenWindows.delete(target);
      update();
    };
    const onClosed = () => {
      detachFoliaWindowFullscreen(target);
      syncFoliaFullscreen();
    };
    const logLifecycle = (state) => {
      if (disposed) return;
      fileLog(
        `folia window ${state} petVisible=${Boolean(win && !win.isDestroyed() && win.isVisible())} configVisible=${config.visible} controlsVisible=${playbackControlsVisible}`,
      );
    };
    const onShow = () => {
      logLifecycle('show');
      syncPlaybackControls({ force: true });
    };
    const onHide = () => logLifecycle('hide');
    const onMinimize = () => logLifecycle('minimize');
    const onRestore = () => {
      logLifecycle('restore');
      syncPlaybackControls({ force: true });
    };
    try {
      target.on('enter-full-screen', onEnter);
      target.on('leave-full-screen', onLeave);
      target.on('show', onShow);
      target.on('hide', onHide);
      target.on('minimize', onMinimize);
      target.on('restore', onRestore);
      target.on('closed', onClosed);
      target.webContents.on('enter-html-full-screen', onEnterHtml);
      target.webContents.on('leave-html-full-screen', onLeaveHtml);
      if (target.isFullScreen()) nativeFullscreenWindows.add(target);
      attachedFoliaWindows.set(target, {
        cleanup: () => {
          try {
            target.removeListener('enter-full-screen', onEnter);
            target.removeListener('leave-full-screen', onLeave);
            target.removeListener('show', onShow);
            target.removeListener('hide', onHide);
            target.removeListener('minimize', onMinimize);
            target.removeListener('restore', onRestore);
            target.removeListener('closed', onClosed);
            target.webContents.removeListener('enter-html-full-screen', onEnterHtml);
            target.webContents.removeListener('leave-html-full-screen', onLeaveHtml);
          } catch {
            // 窗口销毁后监听自动释放
          }
        },
      });
    } catch (error) {
      fileLog(`fullscreen watch attach failed ${String((error && error.message) || error)}`);
    }
  }

  function detachFoliaWindowFullscreen(target) {
    nativeFullscreenWindows.delete(target);
    htmlFullscreenWindows.delete(target);
    const entry = attachedFoliaWindows.get(target);
    if (entry) entry.cleanup();
    attachedFoliaWindows.delete(target);
  }

  function syncFoliaFullscreen() {
    if (disposed) return;
    let active = false;
    for (const target of attachedFoliaWindows.keys()) {
      if (!target || target.isDestroyed() || isOwnWindow(target)) continue;
      if (nativeFullscreenWindows.has(target) || htmlFullscreenWindows.has(target)) {
        active = true;
        break;
      }
    }
    if (active === playbackControlsFullscreenHidden) return;
    playbackControlsFullscreenHidden = active;
    fileLog(`folia fullscreen=${active} hide playback controls`);
    if (active) {
      playbackControlsHideAt = 0;
      hidePlaybackControls({ immediate: true });
    } else {
      updatePlaybackControlsVisibility(true);
    }
  }

  function initFullscreenWatch() {
    try {
      const windows = BrowserWindow.getAllWindows();
      for (const target of windows) {
        if (!isOwnWindow(target)) attachFoliaWindowFullscreen(target);
      }
    } catch (error) {
      fileLog(`fullscreen watch init failed ${String((error && error.message) || error)}`);
    }
    try {
      app.on('browser-window-created', onBrowserWindowCreated);
    } catch {
      // 忽略
    }
    syncFoliaFullscreen();
  }

  function onBrowserWindowCreated(_event, target) {
    // 延迟一拍：此时我们自己的辅助窗口可能刚完成赋值，避免误把迷你播放器当作 Folia 主窗口监听。
    setImmediate(() => {
      if (disposed || !target || target.isDestroyed()) return;
      if (isOwnWindow(target)) return;
      attachFoliaWindowFullscreen(target);
      syncFoliaFullscreen();
    });
  }

  function disposeFullscreenWatch() {
    try {
      app.removeListener('browser-window-created', onBrowserWindowCreated);
    } catch {
      // 忽略
    }
    for (const target of [...attachedFoliaWindows.keys()]) detachFoliaWindowFullscreen(target);
    nativeFullscreenWindows.clear();
    htmlFullscreenWindows.clear();
    playbackControlsFullscreenHidden = false;
  }

  function showPlaybackControls() {
    if (disposed || playbackControlsFullscreenHidden) return;
    if (!playbackControlsWin || playbackControlsWin.isDestroyed() || !playbackControlsReady) return;
    if (playbackControlsHideTimer) {
      clearTimeout(playbackControlsHideTimer);
      playbackControlsHideTimer = null;
    }
    updatePlaybackControlsLayout(true);
    const wasVisible = playbackControlsVisible;
    if (!playbackControlsWin.isVisible()) {
      try {
        playbackControlsWin.showInactive();
      } catch (error) {
        api.log.warn('显示播放控制条失败', error);
        return;
      }
    }
    playbackControlsVisible = true;
    // 每次确保显示时都重新下发可见性，避免 did-finish-load / 渲染层重载时首条消息丢失后舞台永久停在 opacity: 0。
    sendToPlaybackControls('desktop-controls:visibility', { visible: true }, { force: true });
    if (!wasVisible) {
      updatePlaybackControlsUI(lastKnownSnapshot, true);
    }
    startPlaybackControlsBeatLoop();
    requestPlaybackDetails();
  }

  function hidePlaybackControls(options = {}) {
    const immediate = Boolean(options && options.immediate);
    if (playbackControlsResize) {
      playbackControlsResize = null;
      playbackControlsInteracting = false;
    }
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) {
      playbackControlsVisible = false;
      stopPlaybackControlsBeatLoop();
      resetPlaylistPanelState();
      resetQueuePanelState();
      return;
    }
    if (playlistPanel.open) closePlaylistPanel('controls-hidden');
    if (queuePanel.open) closeQueuePanel('controls-hidden');
    if (!playbackControlsVisible) {
      if (immediate && playbackControlsWin.isVisible()) {
        try {
          playbackControlsWin.hide();
        } catch {
          // 忽略隐藏失败
        }
      }
      return;
    }
    playbackControlsVisible = false;
    stopPlaybackControlsBeatLoop();
    sendToPlaybackControls('desktop-controls:visibility', { visible: false });
    if (playbackControlsHideTimer) {
      clearTimeout(playbackControlsHideTimer);
      playbackControlsHideTimer = null;
    }
    if (immediate) {
      try {
        playbackControlsWin.hide();
      } catch {
        // 忽略隐藏失败
      }
      return;
    }
    playbackControlsHideTimer = setTimeout(() => {
      playbackControlsHideTimer = null;
      if (playbackControlsVisible) return;
      if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
      try {
        playbackControlsWin.hide();
      } catch {
        // 忽略隐藏失败
      }
    }, PLAYBACK_CONTROLS_HIDE_FADE_MS);
  }

  function updatePlaybackControlsVisibility(force = false) {
    if (disposed || !playbackControlsWin || playbackControlsWin.isDestroyed() || !playbackControlsReady) return;
    const now = Date.now();
    const available = playbackControlsLib.isControlsAvailable({
      enabled: config.playbackControls,
      mode: config.playbackControlsMode,
      fullscreen: playbackControlsFullscreenHidden,
      petVisible: Boolean(win && !win.isDestroyed() && win.isVisible() && config.visible),
      locked: config.locked,
    });
    if (!available) {
      playbackControlsHideAt = 0;
      playbackControlsLastPlaying = false;
      playbackControlsInteracting = false;
      hidePlaybackControls({ immediate: true });
      return;
    }
    if (queuePanel.open) {
      // 播放队列面板打开时同样不自动隐藏，便于连续点歌。
      playbackControlsHideAt = 0;
      showPlaybackControls();
      return;
    }
    if (playbackControlsInteracting || playlistPanel.open) {
      // 歌单 / 队列面板打开时（包括键盘打开、光标暂时移出窗口）不自动隐藏，避免面板被 1.5 秒计时连带关闭。
      playbackControlsHideAt = 0;
      showPlaybackControls();
      return;
    }
    const snapshot = lastKnownSnapshot || summarizeSnapshot(null);
    const playing = snapshot.state === 'playing';
    const songKey = snapshot.song ? `${snapshot.song}\u0000${snapshot.artist || ''}` : '';
    const mode = normalizePlaybackControlsMode(config.playbackControlsMode);
    if (mode === 'auto') {
      if ((playing && !playbackControlsLastPlaying) || (songKey && songKey !== playbackControlsLastSongKey)) {
        playbackControlsPeekUntil = now + PLAYBACK_CONTROLS_PEEK_MS;
      }
    }
    playbackControlsLastPlaying = playing;
    playbackControlsLastSongKey = songKey;
    if (force) playbackControlsHideAt = 0;

    if (mode === 'always') {
      playbackControlsHideAt = 0;
      showPlaybackControls();
      return;
    }
    if (isCursorOverPlaybackControlsTarget()) {
      playbackControlsHideAt = 0;
      showPlaybackControls();
      return;
    }
    if (mode === 'auto' && now < playbackControlsPeekUntil) {
      playbackControlsHideAt = 0;
      showPlaybackControls();
      return;
    }
    if (playbackControlsVisible) {
      if (!playbackControlsHideAt) playbackControlsHideAt = now + PLAYBACK_CONTROLS_HOVER_OUTSIDE_MS;
      if (now >= playbackControlsHideAt) {
        playbackControlsHideAt = 0;
        hidePlaybackControls();
      }
    } else {
      playbackControlsHideAt = 0;
    }
  }

  function syncPlaybackControls(options = {}) {
    if (disposed) return;
    lastKnownSnapshot = readSnapshot();
    if (
      playlistPanel.open &&
      (!playlistPanel.songRef ||
        !playlistsLib.playlistMatchesSummary(playlistPanel.songRef, lastKnownSnapshot) ||
        !playlistsLib.canAddSummaryToPlaylist(lastKnownSnapshot))
    ) {
      closePlaylistPanel('song-changed');
    }
    ensurePlaybackDetailsForSnapshot(lastKnownSnapshot, false);
    if (queuePanel.open) {
      const songKey = songKeyOfSnapshot(lastKnownSnapshot);
      if (queuePanel.songKey !== songKey && !queuePanel.loading && !queueListPendingId) {
        queuePanel.songKey = songKey;
        requestQueueList();
      }
    }
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    updatePlaybackControlsLayout(true);
    updatePlaybackControlsUI(lastKnownSnapshot, Boolean(options.force));
    updatePlaybackControlsVisibility(Boolean(options.force));
    if (playbackControlsVisible) requestPlaybackDetails();
  }

  function createPlaybackControlsWindow() {
    if (playbackControlsWin && !playbackControlsWin.isDestroyed()) return playbackControlsWin;
    const layout = playbackControlsLayout();
    playbackControlsWin = new BrowserWindow({
      x: layout.x,
      y: layout.y,
      width: layout.width,
      height: layout.height,
      title: '桌面宠物 · 播放控制',
      frame: false,
      transparent: true,
      hasShadow: false,
      thickFrame: false,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: config.alwaysOnTop,
      // Windows 上 focusable:false（WS_EX_NOACTIVATE）会让真实鼠标点击无法激活窗口并落进按钮事件；
      // 控制条是交互窗口，必须可聚焦；仍保留 showInactive()，单纯显示时不抢焦点。
      focusable: true,
      acceptFirstMouse: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'controls-preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
        backgroundThrottling: false,
      },
    });
    if (config.alwaysOnTop) playbackControlsWin.setAlwaysOnTop(true, 'normal');
    try {
      playbackControlsWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch {
      // 某些桌面环境不支持，忽略即可
    }
    try {
      playbackControlsWin.setMenuBarVisibility(false);
      playbackControlsWin.setMenu(null);
    } catch {
      // 忽略
    }
    playbackControlsReady = false;
    playbackControlsVisible = false;
    playbackControlsInteracting = false;
    playbackControlsLastUiKey = '';
    playbackControlsLastLayoutKey = '';
    playbackControlsLastUiSentAt = 0;
    playbackControlsWin.on('closed', () => {
      stopPlaybackControlsBeatLoop();
      playbackControlsWin = null;
      playbackControlsReady = false;
      playbackControlsVisible = false;
      playbackControlsInteracting = false;
      playbackControlsResize = null;
      playbackControlsLastUiKey = '';
      playbackControlsLastLayoutKey = '';
      playbackControlsLastUiSentAt = 0;
      resetPlaybackControlsCoverDedupe();
      resetPlaylistPanelState();
      clearAuxWindowReload('controls');
      resetQueuePanelState();
      syncAuxTimers();
    });
    playbackControlsWin.webContents.on('did-finish-load', () => {
      if (disposed || !playbackControlsWin || playbackControlsWin.isDestroyed()) return;
      playbackControlsReady = true;
      playbackControlsInteracting = false;
      playbackControlsLastUiKey = '';
      playbackControlsLastUiSentAt = 0;
      resetPlaybackControlsCoverDedupe();
      resetPlaylistPanelState();
      resetQueuePanelState();
      lastKnownSnapshot = readSnapshot();
      updatePlaybackControlsLayout(true);
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      pushPlaybackPlaylistPanel();
      pushPlaybackQueuePanel();
      fileLog(`playback controls did-finish-load bounds=${JSON.stringify(playbackControlsWin.getBounds())}`);
      syncPlaybackControls({ force: true });
      syncAuxTimers();
    });
    playbackControlsWin.webContents.on('render-process-gone', (_event, details) => {
      stopPlaybackControlsBeatLoop();
      playbackControlsReady = false;
      playbackControlsVisible = false;
      playbackControlsInteracting = false;
      playbackControlsLastUiKey = '';
      playbackControlsLastUiSentAt = 0;
      resetPlaybackControlsCoverDedupe();
      resetPlaylistPanelState();
      resetQueuePanelState();
      try {
        if (playbackControlsWin && !playbackControlsWin.isDestroyed()) playbackControlsWin.hide();
      } catch {
        // 忽略隐藏失败
      }
      fileLog(`playback controls render-process-gone ${JSON.stringify(details)}`);
      // 隐藏后按限频策略自动重载；加载完成时 did-finish-load 会重新同步当前歌曲与可见性。
      scheduleAuxWindowReload('controls', () => playbackControlsWin, details);
      syncAuxTimers();
    });
    playbackControlsWin.webContents.on('console-message', (_event, level, message) => {
      if (level >= 2) fileLog(`playback controls console[${level}] ${message}`);
    });
    playbackControlsWin.loadFile(path.join(__dirname, 'controls.html')).catch((error) => {
      fileLog(`playback controls load failed ${String((error && error.message) || error)}`);
    });
    return playbackControlsWin;
  }

  // ---------- 右键菜单 ----------

  function showContextMenu(point) {
    if (!win || win.isDestroyed()) return;
    roamBlocked = true;
    if (roamState) cancelRoam('menu');
    menuOpen = true;
    const nextSize = nextSizePreset(config.size);
    const now = Date.now();
    const companionInfo = growthLib.companionSummary(growth, now);
    const items = buildPetContextMenuTemplate({
      config,
      restMode,
      companionInfo,
      nextSize,
      modVersion: MOD_VERSION,
      skinLabel,
      triggerInteraction,
      triggerRandomEmote,
      fileLog,
      setRestMode,
      openManagerWindow,
      buildPlaybackMenu,
      setLocked,
      setAlwaysOnTop,
      setSize,
      resetPosition,
      setVisible,
    });
    const menu = Menu.buildFromTemplate(items);
    // 持有引用直到下一次打开，避免菜单对象在显示期间失去引用。
    activeMenu = menu;
    menu.once('menu-will-close', () => {
      menuOpen = false;
      roamBlocked = true;
      if (activeMenu === menu) activeMenu = null;
    });
    const popupOptions = { window: win };
    // Electron 的 popup x/y 为窗口内坐标（与当前鼠标位置语义一致）；调用方传入窗口内点击点。
    if (
      point &&
      Number.isFinite(Number(point.x)) &&
      Number.isFinite(Number(point.y))
    ) {
      popupOptions.x = Math.round(Number(point.x));
      popupOptions.y = Math.round(Number(point.y));
    }
    const at = popupOptions.x === undefined ? 'cursor' : `${popupOptions.x},${popupOptions.y}`;
    fileLog(`menu open skin=${config.skin} at=${at}`);
    try {
      menu.popup(popupOptions);
    } catch (error) {
      activeMenu = null;
      menuOpen = false;
      fileLog(`menu popup failed ${String((error && error.message) || error)}`);
      api.log.warn('打开桌宠右键菜单失败', error);
    }
  }

  function commandResult(command) {
    const now = Date.now();
    return {
      ok: true,
      command,
      ...config,
      position: config.position ? { ...config.position } : null,
      roam: roamSnapshot(),
      rest: restMode,
      luluOutfitLabel: outfitsLib.outfitLabel(config.luluOutfit),
      skinLabel: skinLabel(config.skin),
      beat: config.beatReactive ? beatEngine.snapshot(now) : beatLib.emptySnapshot(),
    };
  }

  function handleCommand(name, arg) {
    switch (name) {
      case 'toggle-visible':
        setVisible(!config.visible);
        return commandResult(name);
      case 'toggle-lock':
        setLocked(!config.locked);
        return commandResult(name);
      case 'next-skin': {
        const next = nextSkinId(config.skin);
        setSkin(next);
        return commandResult(name);
      }
      case 'manage-settings':
        openManagerWindow('settings');
        return commandResult(name);
      case 'manage-skins':
        openManagerWindow('skins');
        return commandResult(name);
      case 'manage-listening':
        openManagerWindow('listening');
        return commandResult(name);
      case 'toggle-bubble':
        setLyricBubble(!config.lyricBubble);
        return commandResult(name);
      case 'bubble-sync': {
        const payload = arg && typeof arg === 'object' ? arg : {};
        const kind = payload.kind === 'song' ? 'song' : 'lyric';
        const text = String(payload.text || '').trim();
        bubbleOverlayState = {
          visible: payload.visible !== false && Boolean(text),
          text,
          kind,
        };
        updateBubbleOverlay();
        return { ok: true };
      }
      case 'set-lulu-outfit': {
        const outfit = arg && typeof arg === 'object' ? arg.outfit || arg.id : arg;
        const reason = arg && typeof arg === 'object' && arg.reason ? String(arg.reason) : 'command';
        setLuluOutfit(outfit, { reason });
        return commandResult(name);
      }
      case 'toggle-autonomy':
        setAutonomousBehavior(!config.autonomousBehavior);
        return commandResult(name);
      case 'toggle-autobubble':
        setAutonomousBubble(!config.autonomousBubble);
        return commandResult(name);
      case 'toggle-roam':
        setDesktopRoam(!config.desktopRoam);
        return commandResult(name);
      case 'interact': {
        const kind = typeof arg === 'string' ? arg : arg && arg.kind;
        const interaction = triggerInteraction(String(kind || ''), 'command');
        return { ...commandResult(name), interaction };
      }
      case 'toggle-mood':
        setMoodLink(!config.moodLink);
        return commandResult(name);
      case 'playback-like':
        return { ...commandResult(name), ...dispatchPlaybackAction('like', 'command') };
      case 'toggle-beat':
        setBeatReactive(!config.beatReactive);
        return commandResult(name);
      case 'reset-position':
        resetPosition();
        return commandResult(name);
      case 'open-folia':
        focusMainWindow();
        return commandResult(name);
      case 'context-menu':
        showContextMenu(arg);
        return commandResult(name);
      case 'drag-start':
        dragStart(arg);
        return commandResult(name);
      case 'drag-move':
        dragMove(arg);
        return commandResult(name);
      case 'drag-end':
        dragEnd();
        return commandResult(name);
      case 'toggle-rest':
        setRestMode(!restMode);
        return commandResult(name);
      case 'set-rest':
        setRestMode(arg === true);
        return commandResult(name);
      case 'random-emote':
        triggerRandomEmote('command');
        return commandResult(name);
      case 'playback-previous':
        dispatchPlaybackAction('previous', 'command');
        return commandResult(name);
      case 'playback-next':
        dispatchPlaybackAction('next', 'command');
        return commandResult(name);
      case 'playback-toggle':
        dispatchPlaybackAction('toggle', 'command');
        return commandResult(name);
      case 'playback-shuffle':
        dispatchPlaybackAction('shuffle', 'command');
        return commandResult(name);
      case 'playback-loop':
        return { ...commandResult(name), ...dispatchPlaybackAction('loop-next', 'command') };
      case 'playback-action': {
        const action = typeof arg === 'string' ? arg : arg && arg.action;
        const result = dispatchPlaybackAction(action, 'command');
        return { ...commandResult(name), playback: result };
      }
      default:
        return { ok: false, error: `unknown command: ${name}` };
    }
  }

  // ---------- 窗口创建 ----------

  // 渲染进程崩溃后限频自动重载；60 秒内最多自动重载 2 次，避免崩溃循环。
  function schedulePetReload(details) {
    if (disposed || isQuitting || !win || win.isDestroyed()) return false;
    const reason = String((details && details.reason) || '');
    if (reason === 'clean-exit') return false;
    if (dragState) dragState = null;
    const now = Date.now();
    petCrashReloadTimes = petCrashReloadTimes.filter((ts) => now - ts < PET_RELOAD_WINDOW_MS);
    if (petCrashReloadTimes.length >= PET_RELOAD_MAX) {
      fileLog(`pet reload suppressed reason=${reason} recent=${petCrashReloadTimes.length}`);
      api.log.warn('桌宠渲染进程连续异常，暂缓自动重载');
      return false;
    }
    petCrashReloadTimes.push(now);
    const attempt = petCrashReloadTimes.length;
    if (petReloadTimer) clearTimeout(petReloadTimer);
    petReloadTimer = setTimeout(() => {
      petReloadTimer = null;
      if (disposed || isQuitting || !win || win.isDestroyed()) return;
      try {
        if (win.webContents.isDestroyed()) return;
        fileLog(`pet reload attempt=${attempt} reason=${reason}`);
        win.webContents.reload();
      } catch (error) {
        api.log.warn('自动重载桌宠页面失败', error);
        fileLog(`pet reload failed ${String((error && error.message) || error)}`);
      }
    }, 600 * attempt);
    fileLog(`pet reload scheduled attempt=${attempt} delay=${600 * attempt} reason=${reason}`);
    return true;
  }

  // 辅助窗口（设置中心 / 播放控制条 / 歌词浮窗）同样做限频重载，避免一次崩溃后永久白板。
  function clearAuxWindowReload(key) {
    const state = auxWindowReloadState[key];
    if (!state) return;
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    state.times = [];
  }

  function clearAllAuxWindowReloads() {
    for (const key of Object.keys(auxWindowReloadState)) clearAuxWindowReload(key);
  }

  function scheduleAuxWindowReload(key, getWindow, details) {
    const state = auxWindowReloadState[key];
    if (!state || disposed || isQuitting) return false;
    const target = typeof getWindow === 'function' ? getWindow() : null;
    if (!target || target.isDestroyed()) return false;
    const reason = String((details && details.reason) || '');
    if (reason === 'clean-exit') return false;
    const now = Date.now();
    state.times = state.times.filter((ts) => now - ts < AUX_RELOAD_WINDOW_MS);
    if (state.times.length >= AUX_RELOAD_MAX) {
      fileLog(`${state.label} reload suppressed reason=${reason} recent=${state.times.length}`);
      api.log.warn(`桌宠辅助窗口连续异常，暂缓自动重载：${state.label}`);
      return false;
    }
    state.times.push(now);
    const attempt = state.times.length;
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      state.timer = null;
      if (disposed || isQuitting) return;
      const current = getWindow();
      if (!current || current.isDestroyed()) return;
      try {
        if (!current.webContents || current.webContents.isDestroyed()) return;
        fileLog(`${state.label} reload attempt=${attempt} reason=${reason}`);
        current.webContents.reload();
      } catch (error) {
        api.log.warn(`自动重载辅助窗口失败：${state.label}`, error);
        fileLog(`${state.label} reload failed ${String((error && error.message) || error)}`);
      }
    }, 600 * attempt);
    fileLog(`${state.label} reload scheduled attempt=${attempt} delay=${600 * attempt} reason=${reason}`);
    return true;
  }

  // ---------- 歌词/歌名：透明侧边浮窗（不遮挡桌宠脸部，鼠标完全穿透） ----------

  function bubbleOverlayFontSize() {
    return clampSetting(
      config.lyricFontSize,
      LYRIC_FONT_SIZE_MIN,
      LYRIC_FONT_SIZE_MAX,
      LYRIC_FONT_SIZE_DEFAULT,
    );
  }

  function bubbleOverlayDisplay() {
    return normalizeLyricDisplay(config.lyricDisplay);
  }

  function bubbleOverlayColor() {
    return normalizeLyricColor(config.lyricColor);
  }

  function bubbleOverlayBeatSnapshot() {
    if (!config.beatReactive) return { active: false, pulse: 0, side: 1 };
    const snapshot = beatEngine.snapshot(Date.now());
    return {
      active: Boolean(snapshot.active),
      pulse: Math.max(0, Math.min(1, Number(snapshot.pulse) || 0)),
      side: snapshot.side < 0 ? -1 : 1,
    };
  }

  function pushBubbleOverlayBeat() {
    if (!bubbleWin || bubbleWin.isDestroyed()) return;
    if (!bubbleOverlayReady || bubbleWin.webContents.isDestroyed()) return;
    const beat = bubbleOverlayBeatSnapshot();
    const key = `${beat.active ? 1 : 0}|${beat.pulse.toFixed(2)}|${beat.side}`;
    if (key === bubbleOverlayBeatSent) return;
    bubbleOverlayBeatSent = key;
    bubbleWin.webContents.send('desktop-pet:lyric-overlay', { beat });
  }

  function startBubbleOverlayBeatLoop() {
    if (!config.beatReactive) {
      if (bubbleOverlayBeatTimer) {
        clearInterval(bubbleOverlayBeatTimer);
        bubbleOverlayBeatTimer = null;
      }
      bubbleOverlayBeatSent = '';
      pushBubbleOverlayBeat();
      return;
    }
    if (bubbleOverlayBeatTimer) return;
    pushBubbleOverlayBeat();
    bubbleOverlayBeatTimer = setInterval(pushBubbleOverlayBeat, BUBBLE_OVERLAY_BEAT_MS);
  }

  function stopBubbleOverlayBeatLoop() {
    if (bubbleOverlayBeatTimer) {
      clearInterval(bubbleOverlayBeatTimer);
      bubbleOverlayBeatTimer = null;
    }
    bubbleOverlayBeatSent = '';
  }

  function bubbleOverlayLayout() {
    const fontSize = bubbleOverlayFontSize();
    const bubbleMode = bubbleOverlayDisplay() === 'bubble';
    const padX = bubbleMode ? BUBBLE_OVERLAY_BUBBLE_PAD_X : 12;
    const padY = bubbleMode ? BUBBLE_OVERLAY_BUBBLE_PAD_Y : 0;
    const textWidth = Math.round(Math.max(120, Math.min(300, fontSize * 13))) + padX;
    const textHeight = Math.round(fontSize * BUBBLE_OVERLAY_LINE_HEIGHT * BUBBLE_OVERLAY_MAX_LINES + 10 + padY);
    if (!win || win.isDestroyed()) {
      return { x: 0, y: 0, width: textWidth, height: textHeight, side: 'right' };
    }
    const petBounds = win.getBounds();
    let area = { x: 0, y: 0, width: 1280, height: 720 };
    try {
      const display = screen.getDisplayMatching(petBounds);
      if (display && display.workArea) area = display.workArea;
    } catch {
      // 忽略屏幕信息读取失败，使用保守回退区域
    }
    const rightTextX = petBounds.x + petBounds.width + BUBBLE_OVERLAY_GAP;
    const leftTextX = petBounds.x - BUBBLE_OVERLAY_GAP - textWidth;
    let side = 'right';
    let x = rightTextX - BUBBLE_OVERLAY_TAIL;
    let width = textWidth + BUBBLE_OVERLAY_TAIL;
    let height = textHeight;
    if (rightTextX + textWidth > area.x + area.width - 4) {
      if (leftTextX >= area.x + 4) {
        side = 'left';
        x = leftTextX;
      } else {
        // 左右都放不下时，先选更宽的一侧贴边；两侧都太窄则退到桌宠上方。
        const rightRoom = area.x + area.width - 4 - rightTextX;
        const leftRoom = petBounds.x - BUBBLE_OVERLAY_GAP - (area.x + 4);
        if (Math.max(rightRoom, leftRoom) >= 96) {
          side = rightRoom >= leftRoom ? 'right' : 'left';
          if (side === 'right') {
            x = area.x + area.width - 4 - textWidth - BUBBLE_OVERLAY_TAIL;
          } else {
            x = area.x + 4;
          }
        } else {
          side = 'top';
          width = textWidth + 8 + (bubbleMode ? BUBBLE_OVERLAY_BUBBLE_PAD_X : 12);
          height = textHeight + BUBBLE_OVERLAY_TAIL;
          x = Math.round(petBounds.x + petBounds.width / 2 - width / 2);
        }
      }
    }
    x = Math.max(area.x + 4, Math.min(area.x + area.width - width - 4, Math.round(x)));
    let y;
    if (side === 'top') {
      y = petBounds.y - BUBBLE_OVERLAY_GAP - textHeight;
      if (y < area.y + 4) y = area.y + 4;
    } else {
      // 与角色耳朵 / 脸中部对齐，不再固定在窗口顶端。
      y = petBounds.y + Math.round(petBounds.height * BUBBLE_OVERLAY_ANCHOR_Y - height / 2);
    }
    y = Math.max(area.y + 4, Math.min(area.y + area.height - height - 4, Math.round(y)));
    return { x, y, width, height, side };
  }

  function updateBubbleOverlay(force = false) {
    if (!bubbleWin || bubbleWin.isDestroyed()) return;
    const layout = bubbleOverlayLayout();
    const petReady = Boolean(win && !win.isDestroyed() && win.isVisible() && config.visible);
    const shouldShow = Boolean(bubbleOverlayState.visible && bubbleOverlayState.text && petReady);

    if (!shouldShow) {
      const bubbleWasVisible = Boolean(bubbleWin && !bubbleWin.isDestroyed() && bubbleWin.isVisible());
      stopBubbleOverlayBeatLoop();
      try {
        if (bubbleWin && !bubbleWin.isDestroyed()) bubbleWin.hide();
      } catch {
        // 忽略隐藏失败
      }
      if (bubbleWasVisible) schedulePlaybackControlsUpdate();
      if (bubbleOverlayReady && bubbleOverlaySentKey !== 'hidden' && !bubbleWin.webContents.isDestroyed()) {
        bubbleOverlaySentKey = 'hidden';
        bubbleWin.webContents.send('desktop-pet:lyric-overlay', {
          visible: false,
          text: '',
          kind: bubbleOverlayState.kind === 'song' ? 'song' : 'lyric',
          fontSize: bubbleOverlayFontSize(),
          display: bubbleOverlayDisplay(),
          color: bubbleOverlayColor(),
          side: layout.side,
        });
      }
      return;
    }

    const bounds = { x: layout.x, y: layout.y, width: layout.width, height: layout.height };
    const current = bubbleWin.getBounds();
    const boundsChanged =
      force ||
      current.x !== bounds.x ||
      current.y !== bounds.y ||
      current.width !== bounds.width ||
      current.height !== bounds.height;
    if (boundsChanged) bubbleWin.setBounds(bounds);
    const wasVisible = bubbleWin.isVisible();
    const visibilityChanged = bubbleOverlayReady && !wasVisible;
    if (bubbleOverlayReady && !bubbleWin.isVisible()) bubbleWin.showInactive();
    // 透明置顶歌词窗移动/改尺寸后重新抬到顶层，避免被桌宠或迷你播放器压住。
    if (boundsChanged && bubbleWin.isVisible() && config.alwaysOnTop) {
      try {
        bubbleWin.moveTop();
      } catch {
        // 忽略置顶失败
      }
    }
    // 歌词显示、隐藏、换边或改尺寸后，迷你播放器按最新联合区域重新居中。
    if (visibilityChanged || (boundsChanged && bubbleWin.isVisible())) {
      schedulePlaybackControlsUpdate();
    }
    if (bubbleOverlayReady && !bubbleWin.webContents.isDestroyed()) {
      const payload = {
        visible: true,
        text: bubbleOverlayState.text,
        kind: bubbleOverlayState.kind === 'song' ? 'song' : 'lyric',
        fontSize: bubbleOverlayFontSize(),
        display: bubbleOverlayDisplay(),
        color: bubbleOverlayColor(),
        side: layout.side,
        beat: bubbleOverlayBeatSnapshot(),
      };
      const key = JSON.stringify(payload);
      if (force || key !== bubbleOverlaySentKey) {
        bubbleOverlaySentKey = key;
        bubbleWin.webContents.send('desktop-pet:lyric-overlay', payload);
      }
    }
    startBubbleOverlayBeatLoop();
  }

  function scheduleBubbleOverlayUpdate() {
    if (bubbleOverlayTimer) return;
    bubbleOverlayTimer = setTimeout(() => {
      bubbleOverlayTimer = null;
      updateBubbleOverlay();
    }, 16);
  }

  function createBubbleWindow() {
    if (bubbleWin && !bubbleWin.isDestroyed()) return bubbleWin;
    const layout = bubbleOverlayLayout();
    bubbleWin = new BrowserWindow({
      x: layout.x,
      y: layout.y,
      width: layout.width,
      height: layout.height,
      title: '桌面宠物 · 歌词',
      frame: false,
      transparent: true,
      hasShadow: false,
      thickFrame: false,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: config.alwaysOnTop,
      focusable: false,
      acceptFirstMouse: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'lyric-preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
        backgroundThrottling: false,
      },
    });
    if (config.alwaysOnTop) bubbleWin.setAlwaysOnTop(true, 'normal');
    try {
      bubbleWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch {
      // 某些桌面环境不支持，忽略即可
    }
    try {
      bubbleWin.setMenuBarVisibility(false);
    } catch {
      // 忽略
    }
    try {
      bubbleWin.setIgnoreMouseEvents(true);
    } catch {
      // 忽略
    }
    bubbleOverlayReady = false;
    bubbleOverlaySentKey = '';
    bubbleWin.on('closed', () => {
      stopBubbleOverlayBeatLoop();
      bubbleWin = null;
      bubbleOverlayReady = false;
      bubbleOverlaySentKey = '';
      clearAuxWindowReload('bubble');
      schedulePlaybackControlsUpdate();
    });
    bubbleWin.webContents.on('did-finish-load', () => {
      if (disposed || !bubbleWin || bubbleWin.isDestroyed()) return;
      bubbleOverlayReady = true;
      bubbleOverlaySentKey = '';
      updateBubbleOverlay(true);
      fileLog(`lyric overlay did-finish-load bounds=${JSON.stringify(bubbleWin.getBounds())}`);
    });
    bubbleWin.webContents.on('render-process-gone', (_event, details) => {
      bubbleOverlayReady = false;
      bubbleOverlaySentKey = '';
      stopBubbleOverlayBeatLoop();
      try {
        if (bubbleWin && !bubbleWin.isDestroyed()) bubbleWin.hide();
      } catch {
        // 忽略隐藏失败
      }
      schedulePlaybackControlsUpdate();
      fileLog(`lyric overlay render-process-gone ${JSON.stringify(details)}`);
      // 先隐藏避免空白浮窗残留；重载完成后 did-finish-load 会按当前歌词/歌名恢复显示。
      scheduleAuxWindowReload('bubble', () => bubbleWin, details);
    });
    bubbleWin.webContents.on('console-message', (_event, level, message) => {
      if (level >= 2) fileLog(`lyric overlay console[${level}] ${message}`);
    });
    bubbleWin.loadFile(path.join(__dirname, 'lyric.html')).catch((error) => {
      fileLog(`lyric overlay load failed ${String((error && error.message) || error)}`);
    });
    return bubbleWin;
  }

  async function createWindow() {
    const bounds = initialBounds();
    win = new BrowserWindow({
      ...bounds,
      title: WINDOW_TITLE,
      frame: false,
      transparent: true,
      hasShadow: false,
      thickFrame: false,
      backgroundColor: '#00000000',
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: config.alwaysOnTop,
      acceptFirstMouse: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true,
        backgroundThrottling: false,
      },
    });

    if (config.alwaysOnTop) win.setAlwaysOnTop(true, 'normal');
    try {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch {
      // 某些桌面环境不支持，忽略即可
    }
    try {
      win.setMenuBarVisibility(false);
    } catch {
      // 忽略
    }

    createBubbleWindow();
    createPlaybackControlsWindow();

    win.once('ready-to-show', () => {
      if (disposed || !win || win.isDestroyed()) return;
      if (config.visible) {
        // 窗口尺寸始终按配置回收，避免无边框透明窗口被系统额外边框撑大。
        const current = win.getBounds();
        const size = clampSize(config.size);
        const clamped = clampToDisplay({ x: current.x, y: current.y, width: size, height: size });
        win.setBounds(clamped);
        config.position = { x: clamped.x, y: clamped.y };
        win.showInactive();
      }
      if (config.locked) win.setIgnoreMouseEvents(true, { forward: true });
      persistConfig();
      fileLog(`ready-to-show bounds=${JSON.stringify(win.getBounds())}`);
      broadcast(true);
      scheduleBubbleOverlayUpdate();
      schedulePlaybackControlsUpdate();
      syncPlaybackControls({ force: true });
    });

    win.on('move', () => {
      if (disposed) return;
      scheduleBubbleOverlayUpdate();
      schedulePlaybackControlsUpdate();
    });

    win.on('resize', () => {
      if (disposed) return;
      scheduleBubbleOverlayUpdate();
      schedulePlaybackControlsUpdate();
    });

    win.on('moved', () => {
      if (disposed) return;
      clearTimeout(savePositionTimer);
      savePositionTimer = setTimeout(() => {
        savePositionTimer = null;
        if (disposed || !win || win.isDestroyed()) return;
        const current = win.getBounds();
        const clamped = clampToDisplay(current);
        if (current.x !== clamped.x || current.y !== clamped.y) win.setBounds(clamped);
        config.position = { x: clamped.x, y: clamped.y };
        persistConfig();
        updatePlaybackControlsLayout(true);
        broadcast(true);
      }, 180);
    });

    win.on('close', (event) => {
      if (disposed || isQuitting) return;
      event.preventDefault();
      // 桌宠没有关闭按钮，正常隐藏只走设置中心 / 右键开关。收到意外的窗口关闭请求时
      // 只记录日志并保持现场，不再写 config.visible=false：此前一旦触发会把桌宠和
      // 迷你播放器一起藏掉并持久化，下一次启动仍不可见，看起来像“桌宠没了、节拍柱也没了”。
      fileLog('unexpected pet window close ignored (keeps visibility state)');
    });

    win.on('closed', () => {
      win = null;
      if (petReloadTimer) {
        clearTimeout(petReloadTimer);
        petReloadTimer = null;
      }
      hidePlaybackControls({ immediate: true });
      updateBubbleOverlay();
    });

    win.webContents.on('did-finish-load', () => {
      fileLog('pet page did-finish-load');
      // 页面重载后上一次拖动会话已不存在，清理主进程残留状态，避免阻挡自动散步。
      dragState = null;
      resetPetPlaybackCoverDedupe();
      broadcast(true);
    });

    win.webContents.on('render-process-gone', (_event, details) => {
      api.log.warn('桌宠页面渲染进程退出', details);
      fileLog(`render-process-gone ${JSON.stringify(details)}`);
      schedulePetReload(details);
    });

    win.webContents.on('console-message', (_event, level, message) => {
      if (level >= 2) fileLog(`pet console[${level}] ${message}`);
    });

    await win.loadFile(path.join(__dirname, 'pet.html'));
    fileLog('loadFile finished');
  }

  // ---------- IPC（只接受桌宠页面发来的消息） ----------

  function isPetSender(event) {
    return Boolean(win && !win.isDestroyed() && event && event.sender === win.webContents);
  }

  const onIpcCommand = (event, name, arg) => {
    if (!isPetSender(event)) return;
    try {
      handleCommand(String(name || ''), arg);
    } catch (error) {
      api.log.warn('桌宠页面命令失败', name, error);
      fileLog(`ipc command failed ${name} ${String((error && error.message) || error)}`);
    }
  };

  const onIpcGetState = (event) => {
    if (!isPetSender(event)) throw new Error('desktop-pet: forbidden sender');
    return buildState();
  };

  const onIpcGetCover = (event) => {
    if (!isPetSender(event)) throw new Error('desktop-pet: forbidden sender');
    return buildPetCoverPayload(lastKnownSnapshot || readSnapshot());
  };

  const onIpcGetSkinAssets = (event, skinId) => {
    if (!isPetSender(event)) throw new Error('desktop-pet: forbidden sender');
    return resolvePetSkinAssets(String(skinId || ''));
  };

  ipcMain.on('desktop-pet:command', onIpcCommand);
  ipcMain.handle('desktop-pet:get-state', onIpcGetState);
  ipcMain.handle('desktop-pet:get-cover', onIpcGetCover);
  ipcMain.handle('desktop-pet:get-skin-assets', onIpcGetSkinAssets);

  // ---------- 悬浮播放控制条 IPC（只接受控制条页发来的消息） ----------

  function isPlaybackControlsSender(event) {
    return Boolean(
      playbackControlsWin &&
        !playbackControlsWin.isDestroyed() &&
        event &&
        event.sender === playbackControlsWin.webContents,
    );
  }

  const onPlaybackControlsCommand = (event, command) => {
    if (!isPlaybackControlsSender(event)) return;
    let act = '';
    let payload = {};
    if (typeof command === 'string') {
      act = command;
    } else if (command && typeof command === 'object') {
      act = String(command.action || '');
      payload = command.payload && typeof command.payload === 'object' ? command.payload : {};
    }
    if (act === 'focus') {
      focusMainWindow();
      return;
    }
    if (act === 'open-listening') {
      openManagerWindow('listening');
      return;
    }
    if (act === 'pet-react') {
      triggerPetReaction(String(payload.kind || ''));
      return;
    }
    if (act === 'always-visible') {
      setPlaybackControlsMode(playbackControlsLib.modeForAlwaysVisible(payload.enabled === true));
      return;
    }
    if (act === 'playlist') {
      togglePlaylistPanel();
      return;
    }
    if (act === 'playlist-refresh') {
      refreshPlaylistPanel();
      return;
    }
    if (act === 'playlist-close') {
      closePlaylistPanel(String(payload.reason || 'dismiss'));
      return;
    }
    if (act === 'playlist-add') {
      addPlaylistSong(payload);
      return;
    }
    if (act === 'queue') {
      toggleQueuePanel();
      return;
    }
    if (act === 'queue-refresh') {
      refreshQueuePanel();
      return;
    }
    if (act === 'queue-close') {
      closeQueuePanel(String(payload.reason || 'dismiss'));
      return;
    }
    if (act === 'queue-play') {
      playQueueItemFromPanel(payload);
      return;
    }
    if (act === 'volume') {
      const value = Number(payload.value);
      if (!Number.isFinite(value)) return;
      dispatchPlaybackAction('volume', 'controls', { value });
      return;
    }
    if (act === 'mute') {
      dispatchPlaybackAction(
        'mute',
        'controls',
        typeof payload.muted === 'boolean' ? { muted: payload.muted } : {},
      );
      return;
    }
    if (!PLAYBACK_ACTIONS.includes(act)) return;
    if (act === 'seek') {
      const seconds = Number(payload.seconds);
      if (!Number.isFinite(seconds) || seconds < 0) return;
      dispatchPlaybackAction('seek', 'controls', { seconds });
      return;
    }
    dispatchPlaybackAction(act, 'controls');
  };
  const onPlaybackControlsInteraction = (event, payload) => {
    if (!isPlaybackControlsSender(event)) return;
    playbackControlsInteracting = Boolean(payload && payload.active);
    if (playbackControlsInteracting) {
      playbackControlsHideAt = 0;
      if (playbackControlsVisible) updatePlaybackControlsVisibility(true);
      else showPlaybackControls();
    }
  };
  ipcMain.on('desktop-controls:command', onPlaybackControlsCommand);
  ipcMain.on('desktop-controls:interaction', onPlaybackControlsInteraction);
  ipcMain.on('desktop-controls:resize', onPlaybackControlsResize);

  // 0.9.10：迷你播放器「生成歌词卡片」导出 PNG（仅接受控制条页面提交的 data URL）。
  const onExportSongCard = async (event, payload) => {
    if (!isPlaybackControlsSender(event)) return { ok: false, error: 'forbidden' };
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return { ok: false, error: 'window unavailable' };
    const info = payload && typeof payload === 'object' ? payload : {};
    const png = typeof info.png === 'string' ? info.png : '';
    const prefix = 'data:image/png;base64,';
    if (!png.startsWith(prefix)) return { ok: false, error: 'invalid png payload' };
    const base64 = png.slice(prefix.length);
    if (!base64 || base64.length > LISTENING_EXPORT_MAX_BASE64) return { ok: false, error: 'image too large' };
    let buffer;
    try {
      buffer = Buffer.from(base64, 'base64');
    } catch {
      return { ok: false, error: 'invalid base64' };
    }
    if (
      buffer.length < 8 ||
      buffer[0] !== 0x89 ||
      buffer[1] !== 0x50 ||
      buffer[2] !== 0x4e ||
      buffer[3] !== 0x47
    ) {
      return { ok: false, error: 'invalid png' };
    }
    const cleanPart = (value, fallback) =>
      String(value || '')
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60) || fallback;
    const now = new Date();
    const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const defaultName = `桌宠歌词卡片-${cleanPart(info.song, '当前歌曲')}-${datePart}.png`;
    let baseDir = '';
    try {
      baseDir = app.getPath('pictures');
    } catch {
      baseDir = '';
    }
    if (!baseDir || !fs.existsSync(baseDir)) {
      try {
        baseDir = app.getPath('documents');
      } catch {
        baseDir = app.getPath('home');
      }
    }
    try {
      const result = await dialog.showSaveDialog(playbackControlsWin, {
        title: '保存歌词卡片',
        defaultPath: path.join(baseDir, defaultName),
        buttonLabel: '保存',
        filters: [{ name: 'PNG 图片', extensions: ['png'] }],
      });
      if (result.canceled || !result.filePath) return { ok: true, canceled: true };
      let filePath = result.filePath;
      if (!/\.png$/i.test(filePath)) filePath = `${filePath}.png`;
      await fs.promises.writeFile(filePath, buffer);
      const filename = path.basename(filePath);
      fileLog(`song card exported ${filename} bytes=${buffer.length}`);
      return { ok: true, filePath, filename };
    } catch (error) {
      const message = String((error && error.message) || error);
      fileLog(`song card export failed ${message}`);
      return { ok: false, error: message };
    }
  };
  ipcMain.handle('desktop-controls:export-song-card', onExportSongCard);

  const onPlaybackControlsContextMenu = (event) => {
    if (!isPlaybackControlsSender(event)) return;
    if (!playbackControlsWin || playbackControlsWin.isDestroyed()) return;
    const menu = Menu.buildFromTemplate([
      {
        label: '生成歌词卡片…',
        enabled: Boolean(lastKnownSnapshot && lastKnownSnapshot.song && lastKnownSnapshot.state !== 'stopped'),
        click: () => {
          fileLog('controls context export-card');
          sendToPlaybackControls('desktop-controls:export-card-request', {});
        },
      },
      {
        label: '播放队列…',
        click: () => {
          if (!queuePanel.open) openQueuePanel();
        },
      },
      { type: 'separator' },
      {
        label: '恢复默认尺寸',
        click: () => {
          fileLog('controls context reset-size');
          resetPlaybackControlsSize();
        },
      },
      { type: 'separator' },
      {
        label: '桌宠设置中心…',
        click: () => openManagerWindow('settings'),
      },
    ]);
    menu.popup({ window: playbackControlsWin });
  };
  ipcMain.on('desktop-controls:context-menu', onPlaybackControlsContextMenu);

  // ---------- 桌宠设置中心 IPC（只接受设置中心页发来的消息） ----------

  function isManagerSender(event) {
    return Boolean(
      managerWin &&
        !managerWin.isDestroyed() &&
        event &&
        event.sender === managerWin.webContents,
    );
  }

  const managerListeners = {};
  for (const [channel, handler] of Object.entries(managerIpcHandlers)) {
    const wrapped = async (event, ...args) => {
      if (!isManagerSender(event)) return { ok: false, error: 'forbidden' };
      try {
        return await handler(...args);
      } catch (error) {
        const message = String((error && error.message) || error);
        api.log.warn(`桌宠设置中心操作失败 ${channel}`, error);
        fileLog(`manager op failed ${channel} ${message}`);
        return { ok: false, error: message };
      }
    };
    managerListeners[channel] = wrapped;
    ipcMain.handle(channel, wrapped);
  }

  const onManagerClose = (event) => {
    if (!isManagerSender(event)) return;
    closeManagerWindow();
  };
  ipcMain.on('manager:close', onManagerClose);

  // ---------- RPC：client.mjs ↔ main.cjs ----------

  api.rpc.handle('ping', (info) => {
    clientReady = true;
    rpcReady = true;
    fileLog(`rpc ping ${JSON.stringify(info || null)}`);
    broadcast(true);
    return { ok: true, version: MOD_VERSION, state: buildState() };
  });

  api.rpc.handle('pet-command', (command, arg) => {
    rpcReady = true;
    return handleCommand(String(command || ''), arg);
  });

  // M4：client.mjs 从 Folia 播放音频的 AnalyserNode 采到能量帧后上报；主进程负责节拍判定与状态广播。
  api.rpc.handle('beat-frame', (frame) => {
    rpcReady = true;
    if (disposed) return { ok: false, beat: false };
    // 即使关闭了节拍律动，也继续分析播放音频，供歌曲氛围（BPM / 能量）使用；关闭时不下发律动广播。
    const result = beatEngine.push(frame, Date.now());
    if (!config.beatReactive) {
      return { ok: true, ignored: true, beat: false, beats: 0 };
    }
    if (result.beat) broadcastState(false);
    return {
      ok: true,
      beat: result.beat,
      strength: Number(result.strength.toFixed(3)),
      beats: result.beats,
    };
  });

  api.rpc.handle('playback-action-result', (payload) => {
    rpcReady = true;
    const info = payload && typeof payload === 'object' ? payload : {};
    const action = String(info.action || '');
    if (info.ok === false) {
      if (action === 'like') {
        if (
          info.requestId !== undefined &&
          String(info.requestId) === pendingLikeRequestId
        ) {
          pendingLikeRequestId = '';
        }
        sendToPlaybackControls('desktop-controls:feedback', {
          action,
          ok: false,
          message: String(info.message || '收藏操作未生效'),
        });
      } else if (action === 'seek') {
        sendToPlaybackControls('desktop-controls:feedback', {
          action,
          ok: false,
          message: String(info.message || '调整播放进度失败'),
        });
      } else if (action === 'volume' || action === 'mute') {
        sendToPlaybackControls('desktop-controls:feedback', {
          action,
          ok: false,
          message: String(info.message || (action === 'volume' ? '调整音量失败' : '切换静音失败')),
        });
      } else {
        sendToPlaybackControls('desktop-controls:feedback', {
          action,
          ok: false,
          message: String(info.message || '操作未生效'),
        });
      }
      fileLog(`playback action result ok=false action=${action} reason=${String(info.reason || info.message || '')}`);
      return { ok: true };
    }
    if (action === 'query') {
      const requestId = Number(info.requestId);
      if (!Number.isFinite(requestId) || requestId !== playbackDetailSeq) return { ok: true };
      const summary = lastKnownSnapshot || summarizeSnapshot(null);
      const songKey = summary.song ? `${String(summary.song)}\u0000${String(summary.artist || '')}` : '';
      if (songKey !== playbackDetails.songKey) return { ok: true };
      const likeReady = info.likeReady === true;
      playbackDetails.queried = true;
      playbackDetails.likeReady = likeReady;
      playbackDetails.liked = info.liked === true;
      playbackDetails.canLike = likeReady && info.canLike !== false;
      if (LOOP_MODES.includes(info.loopMode)) playbackDetails.loopMode = info.loopMode;
      if (info.volume !== undefined && Number.isFinite(Number(info.volume))) {
        playbackDetails.volume = Math.min(1, Math.max(0, Number(info.volume)));
      }
      if (typeof info.muted === 'boolean') playbackDetails.muted = info.muted;
      if (info.queue && typeof info.queue === 'object') playbackDetails.queue = normalizeQueueSummary(info.queue);
      playbackDetails.updatedAt = Date.now();
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      return { ok: true };
    }
    if (action === 'loop-next') {
      if (!LOOP_MODES.includes(info.loopMode)) return { ok: true };
      playbackDetails.loopMode = info.loopMode;
      playbackDetails.updatedAt = Date.now();
      sendToPlaybackControls('desktop-controls:feedback', {
        action,
        ok: true,
        loopMode: info.loopMode,
        message: `播放模式：${playbackLoopLabel(info.loopMode)}`,
      });
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      fileLog(`playback action result action=loop-next loopMode=${info.loopMode}`);
      return { ok: true };
    }
    if (action === 'like') {
      if (
        !pendingLikeRequestId ||
        info.requestId === undefined ||
        String(info.requestId) !== pendingLikeRequestId
      ) {
        return { ok: true };
      }
      pendingLikeRequestId = '';
      playbackDetails.queried = true;
      playbackDetails.likeReady = info.likeReady === undefined ? true : info.likeReady === true;
      playbackDetails.liked = info.liked === true;
      playbackDetails.canLike =
        playbackDetails.likeReady && info.canLike !== false;
      playbackDetails.updatedAt = Date.now();
      sendToPlaybackControls('desktop-controls:feedback', { action, ok: true });
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      // 客户端先按切换前状态立即返回新收藏值；稍后重查一次，与 Folia 宿主真实状态对齐。
      if (playbackLikeVerifyTimer) clearTimeout(playbackLikeVerifyTimer);
      playbackLikeVerifyTimer = setTimeout(() => {
        playbackLikeVerifyTimer = null;
        if (disposed) return;
        requestPlaybackDetails(true);
      }, 450);
      fileLog(`playback action result action=like liked=${playbackDetails.liked} likeReady=${playbackDetails.likeReady}`);
      return { ok: true };
    }
    if (action === 'seek') {
      sendToPlaybackControls('desktop-controls:feedback', {
        action,
        ok: true,
        seconds: Number(info.seconds),
      });
      return { ok: true };
    }
    if (action === 'volume') {
      if (info.volume !== undefined && Number.isFinite(Number(info.volume))) {
        playbackDetails.volume = Math.min(1, Math.max(0, Number(info.volume)));
      }
      if (typeof info.muted === 'boolean') playbackDetails.muted = info.muted;
      playbackDetails.updatedAt = Date.now();
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      return { ok: true };
    }
    if (action === 'mute') {
      if (typeof info.muted === 'boolean') playbackDetails.muted = info.muted;
      if (info.volume !== undefined && Number.isFinite(Number(info.volume))) {
        playbackDetails.volume = Math.min(1, Math.max(0, Number(info.volume)));
      }
      playbackDetails.updatedAt = Date.now();
      const percent =
        playbackDetails.volume === null ? null : Math.round(playbackDetails.volume * 100);
      sendToPlaybackControls('desktop-controls:feedback', {
        action,
        ok: true,
        muted: playbackDetails.muted,
        message: playbackDetails.muted
          ? '已静音'
          : percent === null
            ? '已恢复声音'
            : `已恢复声音 · ${percent}%`,
      });
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      fileLog(`playback action result action=mute muted=${playbackDetails.muted}`);
      return { ok: true };
    }
    return { ok: true };
  });

  // Folia 宿主（或用户点 Folia 自带收藏按钮）改变收藏状态时，同步到悬浮迷你播放器。
  api.rpc.handle('playback-like-sync', (payload) => {
    rpcReady = true;
    const info = payload && typeof payload === 'object' ? payload : {};
    if (typeof info.liked !== 'boolean') return { ok: true, ignored: true };
    if (pendingLikeRequestId) return { ok: true, ignored: true };
    const summary = lastKnownSnapshot || summarizeSnapshot(null);
    const songKey = songKeyOfSnapshot(summary);
    if (!songKey || playbackDetails.songKey !== songKey) return { ok: true, ignored: true };
    const changed = !playbackDetails.likeReady || playbackDetails.liked !== info.liked;
    playbackDetails.queried = true;
    playbackDetails.likeReady = true;
    playbackDetails.canLike = true;
    playbackDetails.liked = info.liked;
    playbackDetails.updatedAt = Date.now();
    if (changed) {
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      fileLog(`playback like synced liked=${info.liked}`);
    }
    return { ok: true };
  });

  // Folia 宿主自身切换播放模式（含自带按钮）时，同步到悬浮迷你播放器。
  api.rpc.handle('playback-loop-sync', (payload) => {
    rpcReady = true;
    const info = payload && typeof payload === 'object' ? payload : {};
    if (!LOOP_MODES.includes(info.loopMode)) return { ok: true, ignored: true };
    const changed = playbackDetails.loopMode !== info.loopMode;
    playbackDetails.loopMode = info.loopMode;
    playbackDetails.updatedAt = Date.now();
    if (changed) {
      updatePlaybackControlsUI(lastKnownSnapshot, true);
      fileLog(`playback loop mode synced mode=${info.loopMode}`);
    }
    return { ok: true };
  });

  // 0.9.10：Folia 音量变化同步（含 Folia 自带音量条或系统媒体键）。
  api.rpc.handle('playback-volume-sync', (payload) => {
    rpcReady = true;
    const info = payload && typeof payload === 'object' ? payload : {};
    let changed = false;
    if (info.volume !== undefined && Number.isFinite(Number(info.volume))) {
      const volume = Math.min(1, Math.max(0, Number(info.volume)));
      if (playbackDetails.volume === null || Math.abs(playbackDetails.volume - volume) > 0.001) {
        playbackDetails.volume = volume;
        changed = true;
      }
    }
    if (typeof info.muted === 'boolean' && playbackDetails.muted !== info.muted) {
      playbackDetails.muted = info.muted;
      changed = true;
    }
    if (changed) {
      playbackDetails.updatedAt = Date.now();
      updatePlaybackControlsUI(lastKnownSnapshot, true);
    }
    return { ok: true };
  });

  // 0.9.10：Folia 播放队列变化（切歌 / 打乱 / 增删）同步到「下一首预告」与队列面板。
  api.rpc.handle('playback-queue-sync', (payload) => {
    rpcReady = true;
    const info = payload && typeof payload === 'object' ? payload : {};
    const queue = info.queue && typeof info.queue === 'object' ? info.queue : null;
    if (!queue) return { ok: true, ignored: true };
    playbackDetails.queue = normalizeQueueSummary(queue);
    if (queuePanel.open) {
      applyQueuePanelSnapshot(queue);
      pushPlaybackQueuePanel();
    }
    updatePlaybackControlsUI(lastKnownSnapshot, true);
    return { ok: true };
  });

  // 0.9.10：client 返回播放队列读取 / 点歌结果。
  api.rpc.handle('queue-action-result', (payload) => {
    rpcReady = true;
    return handleQueueActionResult(payload);
  });

  // 0.9.7：client.mjs 探测 platform.raw 能力并回传；歌单读取 / 加入歌单结果也由此通道返回。
  api.rpc.handle('playlist-capability', (payload) => {
    rpcReady = true;
    return handlePlaylistCapability(payload);
  });

  api.rpc.handle('playlist-action-result', (payload) => {
    rpcReady = true;
    return handlePlaylistActionResult(payload);
  });

  function broadcast(force = false) {
    broadcastState(force);
    syncAuxTimers();
    if (force) {
      if (managerWin && !managerWin.isDestroyed() && !managerWin.webContents.isLoading()) {
        try {
          managerWin.webContents.send('manager:payload', managerPayload());
        } catch {
          // 管理窗口可能正在关闭
        }
      }
    }
  }

  // ---------- 定时轮询播放快照 ----------

  pollTimer = setInterval(() => {
    if (disposed) return;
    if (!win || win.isDestroyed() || win.webContents.isLoading()) {
      lastKnownSnapshot = readSnapshot();
    } else {
      broadcast(false);
    }
    const now = Date.now();
    try {
      observeListening(now);
    } catch (error) {
      api.log.warn('记录听歌统计失败', error);
    }
  }, POLL_MS);

  playbackControlsPollTimer = null;
  // 视线跟随、散步检查与播放控制条轮询改为按需启停：仅在对应功能可见 / 可用时运行，避免空转。
  function stopGazeTimer() {
    if (gazeTimer) clearInterval(gazeTimer);
    gazeTimer = null;
  }

  function stopRoamCheckTimer() {
    if (roamCheckTimer) clearInterval(roamCheckTimer);
    roamCheckTimer = null;
  }

  function stopPlaybackControlsPollTimer() {
    if (playbackControlsPollTimer) clearInterval(playbackControlsPollTimer);
    playbackControlsPollTimer = null;
  }

  function syncAuxTimers() {
    if (disposed) {
      stopGazeTimer();
      stopRoamCheckTimer();
      stopPlaybackControlsPollTimer();
      return;
    }
    // 内置形象 3D 视线跟随：只在当前形象启用 3D 且窗口可见时轮询鼠标位置。
    if (shouldTrackGaze()) {
      if (!gazeTimer) {
        gazeTimer = setInterval(trackGaze, GAZE_MS);
        trackGaze();
      }
    } else {
      stopGazeTimer();
      lastGazeKey = '';
    }

    const winUsable = Boolean(win && !win.isDestroyed() && win.isVisible() && config.visible);
    // 桌面散步：关闭散步、隐藏、鼠标穿透或歇息时停止 250ms 检查。
    const roamNeeded = Boolean(
      winUsable &&
        config.desktopRoam &&
        !config.locked &&
        !restMode &&
        !(managerWin && !managerWin.isDestroyed()),
    );
    if (roamNeeded) {
      if (!roamCheckTimer) roamCheckTimer = setInterval(maybeAutoRoam, 250);
    } else {
      stopRoamCheckTimer();
    }

    // 播放控制条：始终显示模式不需要 80ms 轮询；关闭 / 隐藏 / 穿透 / 面板未就绪时停表。
    const controlsMode = normalizePlaybackControlsMode(config.playbackControlsMode);
    const controlsNeeded = Boolean(
      winUsable &&
        config.playbackControls &&
        !config.locked &&
        playbackControlsReady &&
        playbackControlsWin &&
        !playbackControlsWin.isDestroyed() &&
        controlsMode !== 'always',
    );
    if (controlsNeeded) {
      if (!playbackControlsPollTimer) {
        playbackControlsPollTimer = setInterval(() => {
          if (disposed) return;
          updatePlaybackControlsVisibility(false);
        }, PLAYBACK_CONTROLS_POLL_MS);
      }
    } else {
      stopPlaybackControlsPollTimer();
    }
  }

  // ---------- 成长陪伴天数跨日滚动（每 60 秒检查一次） ----------

  function runGrowthTick() {
    if (disposed) return;
    const now = Date.now();
    const touched = growthLib.touchDay(growth, now);
    if (touched !== growth) {
      growth = touched;
      persistGrowth();
      broadcast(true);
    }
  }

  growthTimer = setInterval(runGrowthTick, GROWTH_ROLLOVER_MS);

  // ---------- 内置形象 3D 视线跟随：读取桌面鼠标相对桌宠窗口的方向 ----------

  function shouldTrackGaze() {
    if (
      disposed ||
      !win ||
      win.isDestroyed() ||
      !win.isVisible() ||
      !config.visible
    ) {
      return false;
    }
    if (config.skin === 'lulu') return true;
    return false;
  }

  function trackGaze() {
    if (!shouldTrackGaze()) {
      lastGazeKey = '';
      return;
    }
    try {
      const cursor = screen.getCursorScreenPoint();
      const bounds = win.getBounds();
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;
      const spanX = Math.max(160, bounds.width * 1.6);
      const spanY = Math.max(160, bounds.height * 1.6);
      const x = Math.max(-1, Math.min(1, (cursor.x - centerX) / spanX));
      const y = Math.max(-1, Math.min(1, (cursor.y - centerY) / spanY));
      const key = `${x.toFixed(2)},${y.toFixed(2)}`;
      if (key === lastGazeKey) return;
      lastGazeKey = key;
      sendToPet('desktop-pet:gaze', {
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
      });
    } catch (error) {
      if (!gazeWarned) {
        gazeWarned = true;
        fileLog(`gaze track failed ${String((error && error.message) || error)}`);
      }
    }
  }

  // 按需启动视线跟随、散步检查与播放控制条轮询；后续由 broadcast / 生命周期事件重新同步。
  syncAuxTimers();

  // ---------- 生命周期清理 ----------

  api.onDispose(() => {
    disposed = true;
    try {
      app.removeListener('before-quit', onBeforeQuit);
    } catch {
      // 忽略
    }
    disposeFullscreenWatch();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    flushListening();
    listeningTracker = null;
    if (gazeTimer) clearInterval(gazeTimer);
    gazeTimer = null;
    if (growthTimer) clearInterval(growthTimer);
    growthTimer = null;
    if (roamCheckTimer) clearInterval(roamCheckTimer);
    roamCheckTimer = null;
    if (roamMoveTimer) clearInterval(roamMoveTimer);
    roamMoveTimer = null;
    roamState = null;
    if (restMoveTimer) clearInterval(restMoveTimer);
    restMoveTimer = null;
    restMode = false;
    if (petReloadTimer) clearTimeout(petReloadTimer);
    petReloadTimer = null;
    petCrashReloadTimes = [];
    clearAllAuxWindowReloads();
    if (bubbleOverlayTimer) clearTimeout(bubbleOverlayTimer);
    bubbleOverlayTimer = null;
    if (playbackControlsPollTimer) clearInterval(playbackControlsPollTimer);
    playbackControlsPollTimer = null;
    stopPlaybackControlsBeatLoop();
    if (playbackControlsLayoutTimer) clearTimeout(playbackControlsLayoutTimer);
    playbackControlsLayoutTimer = null;
    if (playbackControlsHideTimer) clearTimeout(playbackControlsHideTimer);
    playbackControlsHideTimer = null;
    playbackControlsVisible = false;
    playbackControlsReady = false;
    stopBubbleOverlayBeatLoop();
    try {
      beatEngine.reset();
    } catch {
      // 忽略
    }
    if (playbackLikeVerifyTimer) clearTimeout(playbackLikeVerifyTimer);
    playbackLikeVerifyTimer = null;
    invalidatePlaylistRequests();
    playlistPanel = createPlaylistPanelState();
    invalidateQueueRequests();
    queuePanel = createQueuePanelState();
    lastGazeKey = '';
    const positionSavePending = Boolean(savePositionTimer);
    clearTimeout(savePositionTimer);
    savePositionTimer = null;
    if (positionSavePending && win && !win.isDestroyed()) {
      // 退出时把 180ms 防抖窗口内尚未写入的最终位置落盘，避免下次启动回到旧位置。
      try {
        const current = win.getBounds();
        const clamped = clampToDisplay(current);
        config.position = { x: clamped.x, y: clamped.y };
        persistConfig();
      } catch {
        // 忽略退出时的位置保存失败
      }
    }
    dragState = null;
    if (activeMenu) {
      try {
        activeMenu.closePopup();
      } catch {
        // 忽略
      }
      activeMenu = null;
    }
    try {
      ipcMain.removeListener('desktop-pet:command', onIpcCommand);
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeHandler('desktop-pet:get-state');
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeHandler('desktop-pet:get-cover');
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeHandler('desktop-pet:get-skin-assets');
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeListener('desktop-controls:command', onPlaybackControlsCommand);
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeListener('desktop-controls:interaction', onPlaybackControlsInteraction);
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeListener('desktop-controls:resize', onPlaybackControlsResize);
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeListener('desktop-controls:context-menu', onPlaybackControlsContextMenu);
    } catch {
      // 忽略
    }
    try {
      ipcMain.removeHandler('desktop-controls:export-song-card');
    } catch {
      // 忽略
    }
    for (const channel of Object.keys(managerListeners)) {
      try {
        ipcMain.removeHandler(channel);
      } catch {
        // 忽略
      }
    }
    try {
      ipcMain.removeListener('manager:close', onManagerClose);
    } catch {
      // 忽略
    }
    if (managerWin && !managerWin.isDestroyed()) {
      try {
        managerWin.removeAllListeners('closed');
        managerWin.destroy();
      } catch {
        // 忽略
      }
    }
    managerWin = null;
    if (bubbleWin && !bubbleWin.isDestroyed()) {
      try {
        bubbleWin.removeAllListeners('closed');
        bubbleWin.destroy();
      } catch {
        // 忽略
      }
    }
    bubbleWin = null;
    bubbleOverlayReady = false;
    bubbleOverlaySentKey = '';
    bubbleOverlayState = { visible: false, text: '', kind: 'lyric' };
    if (playbackControlsWin && !playbackControlsWin.isDestroyed()) {
      try {
        playbackControlsWin.removeAllListeners('closed');
        playbackControlsWin.destroy();
      } catch {
        // 忽略
      }
    }
    playbackControlsWin = null;
    playbackControlsResize = null;
    playbackControlsLastUiKey = '';
    playbackControlsLastLayoutKey = '';
    if (win && !win.isDestroyed()) {
      try {
        win.removeAllListeners('close');
        win.destroy();
      } catch {
        // 忽略
      }
    }
    win = null;
    fileLog('disposed');
  });

  // 监听 Folia 主窗口全屏：进入全屏时自动隐藏迷你播放器，退出后恢复
  initFullscreenWatch();

  // 启动窗口
  createWindow().catch((error) => {
    api.log.error('创建桌宠窗口失败', error);
    fileLog(`createWindow failed ${String((error && error.stack) || error)}`);
  });
};