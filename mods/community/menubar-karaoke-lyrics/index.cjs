'use strict';

const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const {
  DEFAULT_CONFIG,
  COLOR_PRESETS,
  normalizeConfig,
  compactLines,
  compactSong,
  songIdentity,
  formatSongLabel,
  getEffectivePosition,
  resolveLyricFrame,
} = require('./lyrics-engine.cjs');

const CH_RENDER = 'folia-menubar-karaoke-lyrics:render';
const CH_FRAME = 'folia-menubar-karaoke-lyrics:frame';
const CH_READY = 'folia-menubar-karaoke-lyrics:ready';

const PLACEHOLDER_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const SNAPSHOT_POLL_MS = 600;
const CLOCK_DRIFT_RESYNC_SEC = 0.35;

function createPlaceholderImage(nativeImage) {
  const buf = Buffer.from(PLACEHOLDER_PNG_B64, 'base64');
  const img = nativeImage.createEmpty();
  img.addRepresentation({ scaleFactor: 2, width: 18, height: 22, buffer: buf });
  return img;
}

function createRetinaImageFromDataUrl(nativeImage, dataUrl, width, height) {
  if (typeof dataUrl !== 'string') return null;
  const idx = dataUrl.indexOf('base64,');
  if (idx < 0) return null;
  const buf = Buffer.from(dataUrl.slice(idx + 7), 'base64');
  if (!buf.length) return null;
  const img = nativeImage.createEmpty();
  img.addRepresentation({
    scaleFactor: 2,
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    buffer: buf,
  });
  return img;
}

function activate(api) {
  const { app, BrowserWindow, Tray, Menu, nativeImage, nativeTheme, ipcMain } = require('electron');

  const isMac = process.platform === 'darwin';
  const instanceToken = crypto.randomBytes(8).toString('hex');

  let disposed = false;
  let config = normalizeConfig(DEFAULT_CONFIG);
  let tray = null;
  let renderWin = null;
  let rendererReady = false;
  let rendererStarting = false;
  let renderLoopTimer = null;
  let snapshotTimer = null;
  let pendingForceRender = true;
  let lastLinesVersion = -1;
  let lastSnapshotSongKey = '';
  let lastSnapshotLineCount = 0;

  const playback = {
    song: null,
    state: 'stopped',
    position: 0,
    duration: 0,
    capturedAt: Date.now(),
    liked: false,
    canLike: false,
    lines: [],
    themeAccentColor: null,
  };

  const trackedHostWindows = new WeakSet();

  const canRpcSend = () =>
    !disposed &&
    typeof api.rpc.send === 'function' &&
    (api.host.folium.major >= 2 || api.host.folium.minor >= 7);

  const sendToClient = (name, payload) => {
    if (!canRpcSend()) return;
    try {
      api.rpc.send(name, payload);
    } catch (err) {
      api.log.warn(`rpc.send ${name} failed`, err && err.message);
    }
  };

  const getHostWindows = () => {
    try {
      return BrowserWindow.getAllWindows().filter(
        (w) => w && !w.isDestroyed() && w !== renderWin
      );
    } catch {
      return [];
    }
  };

  const focusMainWindow = () => {
    const wins = getHostWindows();
    const target = wins.find((w) => w.isVisible()) || wins[0];
    if (!target) return;
    try {
      if (typeof target.isMinimized === 'function' && target.isMinimized()) {
        target.restore();
      }
      if (typeof target.show === 'function') {
        target.show();
      }
      if (typeof target.focus === 'function') {
        target.focus();
      }
      if (typeof app.focus === 'function') {
        app.focus({ steal: true });
      }
    } catch (err) {
      api.log.warn('focusMainWindow failed', err && err.message);
    }
  };

  const destroyRenderWindow = () => {
    rendererReady = false;
    rendererStarting = false;
    if (renderWin) {
      const win = renderWin;
      renderWin = null;
      try {
        if (!win.isDestroyed()) {
          win.destroy();
        }
      } catch (_) {}
    }
  };

  const trackHostWindow = (win) => {
    if (!win || win === renderWin || win.isDestroyed() || trackedHostWindows.has(win)) return;
    trackedHostWindows.add(win);
    win.on('closed', () => {
      // Ensure BrowserWindow.getAllWindows() becomes empty when all Folia windows close,
      // so macOS Dock `activate` can cleanly recreate the main window.
      if (getHostWindows().length === 0) {
        stopRenderLoop();
        destroyRenderWindow();
      }
    });
  };

  const ensureRenderWindow = () => {
    if (!isMac || disposed) return false;
    if (renderWin && !renderWin.isDestroyed()) return rendererReady;
    if (rendererStarting) return false;
    if (getHostWindows().length === 0) return false;

    rendererStarting = true;
    rendererReady = false;

    try {
      const preloadPath = path.join(__dirname, 'preload.cjs');
      const htmlUrl = pathToFileURL(path.join(__dirname, 'renderer.html'));
      htmlUrl.searchParams.set('token', instanceToken);

      const win = new BrowserWindow({
        show: false,
        width: 1,
        height: 1,
        x: -10000,
        y: -10000,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        focusable: false,
        skipTaskbar: true,
        hasShadow: false,
        enableLargerThanScreen: false,
        paintWhenInitiallyHidden: true,
        webPreferences: {
          backgroundThrottling: false,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          preload: preloadPath,
        },
      });

      if (typeof win.setVisibleOnAllWorkspaces === 'function') {
        try {
          win.setVisibleOnAllWorkspaces(false);
        } catch (_) {}
      }

      renderWin = win;

      win.on('closed', () => {
        if (renderWin === win) {
          renderWin = null;
          rendererReady = false;
          rendererStarting = false;
        }
      });

      win.webContents.on('render-process-gone', () => {
        if (renderWin === win) {
          destroyRenderWindow();
        }
      });

      const loadPromise = win.loadURL(htmlUrl.toString());
      if (loadPromise && typeof loadPromise.catch === 'function') {
        loadPromise.catch((err) => {
          api.log.error('renderer loadURL failed', err && err.message);
          if (renderWin === win) {
            destroyRenderWindow();
          }
        });
      }
    } catch (err) {
      rendererStarting = false;
      api.log.error('create render window failed', err && err.message);
    }
    return false;
  };

  const dispatchRender = (force = false) => {
    if (!isMac || disposed || !tray) return;
    if (force) pendingForceRender = true;

    if (!rendererReady || !renderWin || renderWin.isDestroyed()) {
      ensureRenderWindow();
      return;
    }

    const nowMs = Date.now();
    const systemDark = Boolean(nativeTheme && nativeTheme.shouldUseDarkColors);
    const frame = resolveLyricFrame(playback, nowMs, config, { systemDark });

    const shouldForce = pendingForceRender;
    pendingForceRender = false;

    try {
      renderWin.webContents.send(CH_RENDER, {
        token: instanceToken,
        frame,
        nowMs,
        force: shouldForce,
      });
    } catch (err) {
      api.log.warn('send render frame failed', err && err.message);
    }
  };

  const needsAnimationLoop = () => {
    if (!isMac || disposed || !config.enabled) return false;
    if (playback.state !== 'playing' || !playback.song) return false;
    return true;
  };

  const stopRenderLoop = () => {
    if (renderLoopTimer) {
      clearInterval(renderLoopTimer);
      renderLoopTimer = null;
    }
  };

  const syncRenderLoop = () => {
    stopRenderLoop();
    if (!needsAnimationLoop()) return;
    const intervalMs = Math.max(33, Math.round(1000 / Math.max(10, Math.min(30, config.fps))));
    renderLoopTimer = setInterval(() => {
      dispatchRender(false);
    }, intervalMs);
    if (typeof renderLoopTimer.unref === 'function') {
      renderLoopTimer.unref();
    }
  };

  const updateTooltip = () => {
    if (!tray || disposed) return;
    const label = formatSongLabel(playback.song);
    const stateTag =
      playback.state === 'playing'
        ? '播放中'
        : playback.state === 'paused'
          ? '已暂停'
          : '未播放';
    const tip = label ? `Folia 任务栏实时歌词 · ${label} (${stateTag})` : 'Folia 任务栏实时歌词';
    try {
      tray.setToolTip(tip);
    } catch (_) {}
  };

  const applyConfigPatch = (patch, { notifyClient = true, persist = true } = {}) => {
    if (!patch || typeof patch !== 'object') return config;
    const next = normalizeConfig({ ...config, ...patch });
    const fpsChanged = next.fps !== config.fps;
    const enabledChanged = next.enabled !== config.enabled;
    config = next;

    if (persist) {
      api.storage.set('config', config).catch((err) => {
        api.log.warn('persist config failed', err && err.message);
      });
    }
    if (notifyClient) {
      sendToClient('patchSettings', patch);
    }
    if (fpsChanged || enabledChanged) {
      syncRenderLoop();
    }
    dispatchRender(true);
    return config;
  };

  const buildContextMenu = () => {
    const songLabel = formatSongLabel(playback.song);
    const isPlaying = playback.state === 'playing';
    const hasSong = Boolean(playback.song);

    const adjustOffset = (deltaMs) => {
      const nextOffset = Math.max(-5000, Math.min(5000, (config.offsetMs || 0) + deltaMs));
      applyConfigPatch({ offsetMs: nextOffset });
    };

    const offsetSecLabel =
      config.offsetMs === 0
        ? '0.0s'
        : `${config.offsetMs > 0 ? '+' : ''}${(config.offsetMs / 1000).toFixed(1)}s`;

    const colorItems = [
      {
        label: '跟随歌曲主题色',
        type: 'radio',
        checked: config.accentMode === 'theme',
        click: () => applyConfigPatch({ accentMode: 'theme' }),
      },
      { type: 'separator' },
      ...COLOR_PRESETS.map((preset) => ({
        label: preset.label,
        type: 'radio',
        checked:
          config.accentMode === 'custom' &&
          config.accentColor.toLowerCase() === preset.color.toLowerCase(),
        click: () => applyConfigPatch({ accentMode: 'custom', accentColor: preset.color }),
      })),
    ];

    const template = [
      {
        label: songLabel || '任务栏实时歌词（当前无播放）',
        enabled: false,
      },
      { type: 'separator' },
      {
        label: isPlaying ? '暂停' : '播放',
        enabled: hasSong,
        click: () => sendToClient('command', { action: 'toggle' }),
      },
      {
        label: '上一首',
        enabled: hasSong,
        click: () => sendToClient('command', { action: 'previous' }),
      },
      {
        label: '下一首',
        enabled: hasSong,
        click: () => sendToClient('command', { action: 'next' }),
      },
      {
        label: playback.liked ? '取消喜欢' : '喜欢这首歌',
        enabled: hasSong && playback.canLike,
        click: () => sendToClient('command', { action: 'toggleLike' }),
      },
      { type: 'separator' },
      {
        label: '显示菜单栏歌词',
        type: 'checkbox',
        checked: config.enabled,
        click: () => applyConfigPatch({ enabled: !config.enabled }),
      },
      {
        label: '双行显示（歌词 + 翻译/下一句）',
        type: 'checkbox',
        checked: config.displayMode === 'dual',
        click: () =>
          applyConfigPatch({
            displayMode: config.displayMode === 'dual' ? 'single' : 'dual',
          }),
      },
      {
        label: '外观适配',
        submenu: [
          {
            label: '自动跟随系统',
            type: 'radio',
            checked: config.appearance === 'auto',
            click: () => applyConfigPatch({ appearance: 'auto' }),
          },
          {
            label: '浅色菜单栏（深色文字）',
            type: 'radio',
            checked: config.appearance === 'light',
            click: () => applyConfigPatch({ appearance: 'light' }),
          },
          {
            label: '深色菜单栏（浅色文字）',
            type: 'radio',
            checked: config.appearance === 'dark',
            click: () => applyConfigPatch({ appearance: 'dark' }),
          },
        ],
      },
      {
        label: '高亮颜色',
        submenu: colorItems,
      },
      {
        label: '图标样式',
        submenu: [
          {
            label: '自动（播歌词时简洁无重复图标）',
            type: 'radio',
            checked: config.iconMode === 'auto',
            click: () => applyConfigPatch({ iconMode: 'auto' }),
          },
          {
            label: '右侧音符图标',
            type: 'radio',
            checked: config.iconMode === 'right-note',
            click: () => applyConfigPatch({ iconMode: 'right-note' }),
          },
          {
            label: '左侧音符图标',
            type: 'radio',
            checked: config.iconMode === 'left-note',
            click: () => applyConfigPatch({ iconMode: 'left-note' }),
          },
          {
            label: '始终不显示图标',
            type: 'radio',
            checked: config.iconMode === 'none',
            click: () => applyConfigPatch({ iconMode: 'none' }),
          },
        ],
      },
      {
        label: `歌词时间微调（当前 ${offsetSecLabel}）`,
        submenu: [
          { label: '提前 0.5 秒 (+0.5s)', click: () => adjustOffset(500) },
          { label: '提前 0.2 秒 (+0.2s)', click: () => adjustOffset(200) },
          { label: '归零 (0.0s)', click: () => applyConfigPatch({ offsetMs: 0 }) },
          { label: '延后 0.2 秒 (-0.2s)', click: () => adjustOffset(-200) },
          { label: '延后 0.5 秒 (-0.5s)', click: () => adjustOffset(-500) },
        ],
      },
      { type: 'separator' },
      {
        label: '显示 Folia 主窗口',
        click: () => focusMainWindow(),
      },
      {
        label: '打开歌词外观设置…',
        click: () => {
          focusMainWindow();
          sendToClient('command', { action: 'openSettings' });
        },
      },
    ];

    return Menu.buildFromTemplate(template);
  };

  const popupTrayMenu = () => {
    if (!tray || disposed) return;
    try {
      tray.popUpContextMenu(buildContextMenu());
    } catch (err) {
      api.log.warn('popUpContextMenu failed', err && err.message);
    }
  };

  const ensureTray = () => {
    if (!isMac || disposed || tray) return;
    try {
      tray = new Tray(createPlaceholderImage(nativeImage));
      if (typeof tray.setIgnoreDoubleClickEvents === 'function') {
        tray.setIgnoreDoubleClickEvents(true);
      }
      updateTooltip();

      tray.on('right-click', () => {
        popupTrayMenu();
      });

      tray.on('click', () => {
        if (config.leftClickAction === 'toggle') {
          if (playback.song) {
            sendToClient('command', { action: 'toggle' });
          } else {
            focusMainWindow();
          }
        } else if (config.leftClickAction === 'focus') {
          focusMainWindow();
        } else {
          popupTrayMenu();
        }
      });
    } catch (err) {
      api.log.error('create Tray failed', err && err.message);
      tray = null;
    }
  };

  const syncFromRuntimeSnapshot = () => {
    if (!isMac || disposed) return;
    let snap = null;
    try {
      snap = api.runtime.getPlaybackSnapshot();
    } catch {
      return;
    }
    if (!snap || typeof snap !== 'object') return;

    const nowMs = Date.now();
    const snapSong = compactSong(snap.song);
    const snapSongKey = songIdentity(snapSong);
    const curSongKey = songIdentity(playback.song);
    const snapState = snap.state || 'stopped';
    const snapDuration = Number.isFinite(snap.duration) ? snap.duration : 0;
    const snapPosition = Number.isFinite(snap.position) ? snap.position : 0;
    const snapAccent =
      snap.theme && typeof snap.theme.accentColor === 'string'
        ? snap.theme.accentColor
        : null;
    const snapLinesCount = Array.isArray(snap.lines) ? snap.lines.length : 0;

    let changed = false;
    let forceRender = false;

    if (snapSongKey !== curSongKey) {
      playback.song = snapSong;
      playback.lines = compactLines(snap.lines);
      playback.position = snapPosition;
      playback.duration = snapDuration;
      playback.state = snapState;
      playback.capturedAt = nowMs;
      if (snapAccent) playback.themeAccentColor = snapAccent;
      lastSnapshotSongKey = snapSongKey;
      lastSnapshotLineCount = snapLinesCount;
      changed = true;
      forceRender = true;
      updateTooltip();
    } else {
      if (
        snapLinesCount > 0 &&
        (playback.lines.length === 0 ||
          (snapSongKey === lastSnapshotSongKey && snapLinesCount !== lastSnapshotLineCount))
      ) {
        playback.lines = compactLines(snap.lines);
        lastSnapshotLineCount = snapLinesCount;
        changed = true;
        forceRender = true;
      }

      if (snapState !== playback.state) {
        playback.state = snapState;
        playback.position = snapPosition;
        playback.capturedAt = nowMs;
        changed = true;
        forceRender = true;
        updateTooltip();
      } else if (snapState === 'playing') {
        const localPos = getEffectivePosition(playback, nowMs);
        if (Math.abs(localPos - snapPosition) > CLOCK_DRIFT_RESYNC_SEC) {
          playback.position = snapPosition;
          playback.capturedAt = nowMs;
          changed = true;
        }
      } else if (Math.abs(playback.position - snapPosition) > 0.2) {
        playback.position = snapPosition;
        playback.capturedAt = nowMs;
        changed = true;
        forceRender = true;
      }

      if (snapDuration > 0 && Math.abs(playback.duration - snapDuration) > 0.5) {
        playback.duration = snapDuration;
      }
      if (snapAccent && snapAccent !== playback.themeAccentColor) {
        playback.themeAccentColor = snapAccent;
        if (config.accentMode === 'theme') forceRender = true;
      }
    }

    if (changed) {
      syncRenderLoop();
    }
    if (forceRender) {
      dispatchRender(true);
    }
  };

  const onRendererReady = (_event, payload) => {
    if (disposed || !payload || payload.token !== instanceToken) return;
    rendererReady = true;
    rendererStarting = false;
    dispatchRender(true);
  };

  const onRendererFrame = (_event, payload) => {
    if (disposed || !tray || !payload || payload.token !== instanceToken) return;
    const img = createRetinaImageFromDataUrl(
      nativeImage,
      payload.dataUrl,
      payload.width,
      payload.height
    );
    if (!img) return;
    try {
      tray.setImage(img);
    } catch (err) {
      api.log.warn('tray.setImage failed', err && err.message);
    }
  };

  const onThemeUpdated = () => {
    if (disposed) return;
    if (config.appearance === 'auto') {
      dispatchRender(true);
    }
  };

  const onBrowserWindowCreated = (_event, win) => {
    if (disposed || !win || win === renderWin) return;
    trackHostWindow(win);
    if (!renderWin && isMac) {
      ensureRenderWindow();
    }
  };

  const onBeforeQuit = () => {
    cleanup();
  };

  api.rpc.handle('getStatus', () => ({
    supported: isMac,
    config,
    systemDark: Boolean(nativeTheme && nativeTheme.shouldUseDarkColors),
    themeAccentColor: playback.themeAccentColor,
    playback: {
      song: playback.song,
      state: playback.state,
      position: getEffectivePosition(playback, Date.now()),
      duration: playback.duration,
      liked: playback.liked,
      canLike: playback.canLike,
      lineCount: playback.lines.length,
    },
  }));

  api.rpc.handle('configure', (nextRaw) => {
    if (!nextRaw || typeof nextRaw !== 'object') return config;
    return applyConfigPatch(nextRaw, { notifyClient: false, persist: true });
  });

  api.rpc.handle('toggleEnabled', () => {
    const next = applyConfigPatch(
      { enabled: !config.enabled },
      { notifyClient: true, persist: true }
    );
    return { enabled: next.enabled };
  });

  api.rpc.handle('toggleDisplayMode', () => {
    const nextMode = config.displayMode === 'dual' ? 'single' : 'dual';
    const next = applyConfigPatch(
      { displayMode: nextMode },
      { notifyClient: true, persist: true }
    );
    return { displayMode: next.displayMode };
  });

  api.rpc.handle('syncState', (payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false };
    const nowMs = Date.now();
    let forceRender = false;
    let loopNeedsSync = false;

    if (payload.song !== undefined) {
      const nextSong = compactSong(payload.song);
      if (songIdentity(nextSong) !== songIdentity(playback.song)) {
        playback.song = nextSong;
        playback.lines = [];
        lastLinesVersion = -1;
        forceRender = true;
        loopNeedsSync = true;
        updateTooltip();
      }
    }

    if (typeof payload.state === 'string' && payload.state !== playback.state) {
      playback.state = payload.state;
      forceRender = true;
      loopNeedsSync = true;
      updateTooltip();
    }

    if (Number.isFinite(payload.position)) {
      const clientNow = Number.isFinite(payload.capturedAt) ? payload.capturedAt : nowMs;
      const transitDelaySec =
        playback.state === 'playing'
          ? Math.max(0, Math.min(0.5, (nowMs - clientNow) / 1000))
          : 0;
      playback.position = Math.max(0, payload.position + transitDelaySec);
      playback.capturedAt = nowMs;
      if (payload.reason === 'seek' || payload.reason === 'state') {
        forceRender = true;
      }
    }

    if (Number.isFinite(payload.duration)) {
      playback.duration = Math.max(0, payload.duration);
    }

    if (typeof payload.liked === 'boolean') {
      playback.liked = payload.liked;
    }
    if (typeof payload.canLike === 'boolean') {
      playback.canLike = payload.canLike;
    }

    if (typeof payload.themeAccentColor === 'string' && payload.themeAccentColor) {
      if (payload.themeAccentColor !== playback.themeAccentColor) {
        playback.themeAccentColor = payload.themeAccentColor;
        if (config.accentMode === 'theme') forceRender = true;
      }
    }

    if (Array.isArray(payload.lines)) {
      const ver = Number.isFinite(payload.linesVersion) ? payload.linesVersion : lastLinesVersion + 1;
      if (ver !== lastLinesVersion || payload.lines.length !== playback.lines.length) {
        playback.lines = compactLines(payload.lines);
        lastLinesVersion = ver;
        forceRender = true;
      }
    }

    if (isMac) {
      ensureTray();
      ensureRenderWindow();
      if (loopNeedsSync) syncRenderLoop();
      if (forceRender) dispatchRender(true);
    }

    return { ok: true };
  });

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    disposed = true;

    stopRenderLoop();
    if (snapshotTimer) {
      clearInterval(snapshotTimer);
      snapshotTimer = null;
    }

    if (ipcMain && typeof ipcMain.removeListener === 'function') {
      ipcMain.removeListener(CH_READY, onRendererReady);
      ipcMain.removeListener(CH_FRAME, onRendererFrame);
    }
    if (nativeTheme && typeof nativeTheme.removeListener === 'function') {
      nativeTheme.removeListener('updated', onThemeUpdated);
    }
    if (app && typeof app.removeListener === 'function') {
      app.removeListener('browser-window-created', onBrowserWindowCreated);
      app.removeListener('before-quit', onBeforeQuit);
    }

    destroyRenderWindow();

    if (tray) {
      const t = tray;
      tray = null;
      try {
        if (typeof t.isDestroyed !== 'function' || !t.isDestroyed()) {
          t.destroy();
        }
      } catch (_) {}
    }
  };

  if (isMac) {
    ipcMain.on(CH_READY, onRendererReady);
    ipcMain.on(CH_FRAME, onRendererFrame);
    if (nativeTheme && typeof nativeTheme.on === 'function') {
      nativeTheme.on('updated', onThemeUpdated);
    }
    if (app && typeof app.on === 'function') {
      app.on('browser-window-created', onBrowserWindowCreated);
      app.on('before-quit', onBeforeQuit);
    }

    for (const w of getHostWindows()) {
      trackHostWindow(w);
    }

    ensureTray();

    Promise.resolve(api.storage.get('config'))
      .then((saved) => {
        if (disposed) return;
        if (saved && typeof saved === 'object') {
          config = normalizeConfig(saved);
        }
        syncFromRuntimeSnapshot();
        ensureRenderWindow();
        syncRenderLoop();
        dispatchRender(true);
      })
      .catch(() => {
        if (disposed) return;
        syncFromRuntimeSnapshot();
        ensureRenderWindow();
        syncRenderLoop();
        dispatchRender(true);
      });

    snapshotTimer = setInterval(syncFromRuntimeSnapshot, SNAPSHOT_POLL_MS);
    if (typeof snapshotTimer.unref === 'function') {
      snapshotTimer.unref();
    }
  } else {
    api.log.info('menubar-karaoke-lyrics is macOS only; disabled on ' + process.platform);
  }

  api.onDispose(cleanup);
  return cleanup;
}

module.exports = activate;
