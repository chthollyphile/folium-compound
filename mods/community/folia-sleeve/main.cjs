'use strict';

const path = require('node:path');
const { BrowserWindow, Menu, screen, ipcMain, app } = require('electron');
const {
  variants,
  preferences,
  kind,
  fit,
  restorePosition,
  remember,
  expandsUpward,
  queueExpandsUpward,
  panelBounds,
} = require('./layout.cjs');
const channel = 'folia-sleeve:panel';
const positionKey = 'locations-v1';
const displayEvents = ['display-added', 'display-removed', 'display-metrics-changed'];
const loopLabels = { off: '顺序播放', all: '列表循环', one: '单曲循环' };

module.exports = function activate(api) {
  let panel,
    ready = false,
    disposed = false,
    prefs = preferences(),
    track = null,
    artwork = '',
    queueData = null;
  let g,
    bounds,
    up = false,
    queueUp = false,
    drag = null,
    menu = null,
    expanded = false,
    wide = false,
    queueOpen = false,
    queueWide = false;
  let cropTimer = null,
    queueCropTimer = null,
    paintTimer = null,
    layoutTimer = null;
  let positions = {},
    loaded = false,
    gotSettings = false;

  function currentArea() {
    return screen.getDisplayMatching(bounds).workArea;
  }
  function viewPayload(extra = {}) {
    return { prefs, g: { ...g, up, queueUp, queueWide }, ...extra };
  }
  function send(type, data) {
    if (ready && panel && !panel.isDestroyed()) panel.webContents.send(channel, type, data);
  }
  function hydrate() {
    send('view', viewPayload());
    if (track) send('track', track);
    if (track && artwork) send('artwork', { key: track.key, src: artwork });
    if (queueOpen && queueData) send('queue', queueData);
  }
  function rememberHere() {
    const display = screen.getDisplayMatching(bounds);
    positions[kind(prefs)] = remember(display, bounds);
    void api.storage.set(positionKey, positions).catch(() => api.log.warn('未能保存卡片位置。'));
  }
  function reset() {
    if (!loaded) return;
    delete positions[kind(prefs)];
    moveHome();
    rememberHere();
  }
  function moveHome() {
    const saved = positions[kind(prefs)];
    const display =
      screen.getAllDisplays().find((d) => d.id === saved?.display) || screen.getPrimaryDisplay();
    ({ g, bounds } = restorePosition(display, prefs, saved));
    up = expandsUpward(g, bounds, display.workArea);
    queueUp = queueExpandsUpward(g, bounds, display.workArea);
    drag = null;
    clearTimeout(cropTimer);
    clearTimeout(queueCropTimer);
    expanded = wide = queueWide = false;
    if (queueOpen) {
      queueOpen = false;
      if (!disposed) api.rpc.send('queue', { open: false });
    }
    if (panel && !panel.isDestroyed()) {
      panel.setBounds(panelBounds(g, bounds, false, display.workArea, false), false);
      send('view', viewPayload({ reset: true }));
    }
  }
  function displaysChanged() {
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(() => {
      if (!disposed && loaded && gotSettings) moveHome();
    }, 150);
  }
  function readPosition() {
    const area = currentArea();
    const frame = panel.getBounds();
    const expected = panelBounds(g, bounds, wide, area, queueWide);
    bounds.x += frame.x - expected.x;
    bounds.y += frame.y - expected.y;
    const nextUp = expandsUpward(g, bounds, area);
    const nextQueueUp = queueExpandsUpward(g, bounds, area);
    if (nextUp !== up || nextQueueUp !== queueUp) {
      up = nextUp;
      queueUp = nextQueueUp;
      send('view', viewPayload());
    }
  }
  function resize(nextWide, nextQueueWide = queueWide) {
    if (!panel || panel.isDestroyed() || disposed) return;
    if (wide === nextWide && queueWide === nextQueueWide) return;
    readPosition();
    const area = currentArea();
    up = expandsUpward(g, bounds, area);
    queueUp = queueExpandsUpward(g, bounds, area);
    wide = nextWide;
    queueWide = nextQueueWide;
    panel.setBounds(panelBounds(g, bounds, wide, area, queueWide), false);
    send('view', viewPayload());
  }
  function openTray(open) {
    expanded = open;
    clearTimeout(cropTimer);
    if (!g.edge && !g.extra) return;
    if (open) resize(true, queueWide);
    else if (wide && !drag && !queueOpen) {
      cropTimer = setTimeout(
        () => {
          if (!expanded && !drag && !queueOpen) resize(false, queueWide);
        },
        prefs.still ? 0 : g.edge ? 475 : 440
      );
    }
  }
  function setQueueState(open, offset) {
    const wasOpen = queueOpen;
    queueOpen = open;
    clearTimeout(queueCropTimer);
    if (!disposed) api.rpc.send('queue', { open: queueOpen, offset });
    if (queueOpen) {
      if (g.drawer > 0) resize(g.extra ? true : wide, true);
      else if (g.edge || g.extra) resize(true, false);
      if (!wasOpen && panel && !panel.isDestroyed()) panel.focus();
    } else if (queueWide && !drag) {
      queueCropTimer = setTimeout(
        () => {
          if (!queueOpen && !drag) resize(expanded, false);
        },
        prefs.still ? 0 : 320
      );
    } else if (!expanded && wide && !drag) {
      openTray(false);
    }
  }
  function moveDrag() {
    const cursor = screen.getCursorScreenPoint();
    const x = g.edge ? drag.left : drag.left + cursor.x - drag.x;
    const y = drag.top + cursor.y - drag.y;
    if (bounds.x === x && bounds.y === y) return;
    bounds.x = x;
    bounds.y = y;
    const frame = panelBounds(g, bounds, wide, currentArea(), queueWide);
    panel.setPosition(frame.x, frame.y, false);
  }
  function dragEvent(phase) {
    if (phase === 'start' && !prefs.locked && !drag) {
      readPosition();
      clearTimeout(cropTimer);
      clearTimeout(queueCropTimer);
      drag = { ...screen.getCursorScreenPoint(), left: bounds.x, top: bounds.y, active: false };
    } else if (drag && phase === 'move') {
      drag.active = true;
      moveDrag();
    } else if (drag && (phase === 'end' || phase === 'cancel')) {
      const moved = drag.active;
      if (moved && phase === 'end') moveDrag();
      drag = null;
      if (moved && phase === 'end') {
        readPosition();
        const display = screen.getDisplayMatching(panel.getBounds());
        bounds = fit(display.workArea, g, bounds.x, bounds.y);
        up = expandsUpward(g, bounds, display.workArea);
        queueUp = queueExpandsUpward(g, bounds, display.workArea);
        panel.setBounds(panelBounds(g, bounds, wide, display.workArea, queueWide), false);
        send('view', viewPayload());
        rememberHere();
      } else if (moved) moveHome();
      if (!expanded && wide && !queueOpen) openTray(false);
      if (!queueOpen && queueWide) setQueueState(false);
    }
  }
  function popup() {
    if (menu || !panel) return;
    const set = (patch) => {
      if (!disposed) api.rpc.send('preferences', patch);
    };
    function radios(key, options) {
      return Object.entries(options).map(([value, label]) => ({
        label,
        type: 'radio',
        checked: String(prefs[key]) === value,
        click: () => set({ [key]: key === 'scale' ? Number(value) : value }),
      }));
    }
    function check(key, label) {
      return { label, type: 'checkbox', checked: prefs[key], click: () => set({ [key]: !prefs[key] }) };
    }
    const currentLoop = track?.loopMode || 'off';
    const loopMenu = Object.entries(loopLabels).map(([mode, label]) => ({
      label,
      type: 'radio',
      checked: currentLoop === mode,
      click: () => {
        if (!disposed) api.rpc.send('control', { name: 'loop', value: mode });
      },
    }));
    const extra = [];
    if (g.edge) {
      extra.push(
        { label: '刻字', submenu: radios('etch', { fixed: '静态歌名', orbit: '环形流动', none: '无字' }) },
        { label: '停靠', submenu: radios('side', { left: '屏幕左侧', right: '屏幕右侧' }) }
      );
    }
    if (prefs.variant === 'remote')
      extra.push({
        label: '遥控器外观',
        submenu: radios('compact', { keys: '常驻按钮', capsule: '单行胶囊' }),
      });
    if (prefs.variant === 'portrait') {
      extra.push({
        label: '竖卡外观',
        submenu: radios('deck', { depth: '3D 唱机', flat: '俯视唱机', plain: '简洁封面' }),
      });
      if (prefs.deck === 'depth')
        extra.push({
          label: '唱机视角',
          submenu: [
            { label: '左前方', click: () => set({ azimuth: -22, elevation: 37 }) },
            { label: '正前方', click: () => set({ azimuth: 0, elevation: 42 }) },
            { label: '右上方', click: () => set({ azimuth: 26, elevation: 55 }) },
          ],
        });
    }
    if (prefs.variant === 'square') {
      extra.push(
        { label: '延展质感', submenu: radios('finish', { bleed: '流光融色', matte: '哑光抽页' }) },
        check('reveal', '停留时欣赏原图')
      );
    }
    const sizes = Object.fromEntries(
      [...new Set([80, 90, 100, 110, 120, 140, prefs.scale])].map((n) => [String(n), n + '%'])
    );
    menu = Menu.buildFromTemplate([
      ...radios('variant', variants),
      { type: 'separator' },
      { label: '播放模式', submenu: loopMenu },
      {
        label: '播放列表',
        type: 'checkbox',
        checked: queueOpen,
        click: () => send('queue-toggle', !queueOpen),
      },
      {
        label: '打乱后续队列',
        click: () => {
          if (!disposed) api.rpc.send('control', { name: 'shuffle' });
        },
      },
      { type: 'separator' },
      ...extra,
      { label: '尺寸', submenu: radios('scale', sizes) },
      check('top', '保持置顶'),
      check('still', '减少动效'),
      check('locked', '锁定位置'),
      { type: 'separator' },
      { label: '重置位置', click: reset },
      { label: '隐藏卡片', click: () => set({ visible: false }) },
    ]);
    menu.popup({
      window: panel,
      callback: () => {
        menu = null;
      },
    });
  }
  function receive(event, type, value) {
    if (
      disposed ||
      !panel ||
      event.sender !== panel.webContents ||
      event.senderFrame !== panel.webContents.mainFrame
    )
      return;
    if (type === 'ready') {
      ready = true;
      hydrate();
      if (prefs.visible) panel.showInactive();
      return;
    }
    if (!prefs.visible || !ready) return;
    if (type === 'open') openTray(value === true);
    if (type === 'queue' && value && typeof value === 'object') {
      setQueueState(value.open === true, Number.isInteger(value.offset) ? value.offset : undefined);
    }
    if (type === 'drag') dragEvent(value);
    if (type === 'menu') popup();
    if (type === 'control' && value && typeof value === 'object') {
      const { name } = value;
      if (name === 'loop') {
        const mode = ['off', 'all', 'one'].includes(value.value) ? value.value : undefined;
        api.rpc.send('control', { name: 'loop', value: mode });
        return;
      }
      if (name === 'shuffle') {
        api.rpc.send('control', { name: 'shuffle' });
        return;
      }
      if (name === 'playQueue') {
        const idx = Number(value.value?.index);
        if (!Number.isInteger(idx) || idx < 0) return;
        const version = typeof value.value?.version === 'string' ? value.value.version : '';
        api.rpc.send('control', { name: 'playQueue', value: { index: idx, version } });
        return;
      }
      if (!track?.key || value.key !== track.key) return;
      if (!['toggle', 'next', 'previous', 'like', 'seek'].includes(name)) return;
      if (name === 'like' && !track.canLike) return;
      if (name === 'seek' && (!Number.isFinite(value.value) || !(track.duration > 0))) return;
      api.rpc.send('control', { name, key: track.key, value: name === 'seek' ? value.value : undefined });
    }
  }
  function create() {
    moveHome();
    const win = new BrowserWindow({
      ...panelBounds(g, bounds, false, currentArea(), false),
      title: '留声卡',
      frame: false,
      transparent: true,
      hasShadow: false,
      show: false,
      backgroundColor: '#00000000',
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      acceptFirstMouse: true,
      autoHideMenuBar: true,
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        partition: 'sleeve-artwork',
      },
    });
    panel = win;
    ready = false;

    win.setAlwaysOnTop(prefs.top, 'floating');
    if (process.platform === 'darwin')
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false, skipTransformProcessType: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('will-attach-webview', (e) => e.preventDefault());
    win.webContents.on('render-process-gone', () => {
      if (disposed || win !== panel) return;
      ready = false;
      api.log.warn('留声卡渲染进程已退出，正在重新打开。');
      clearTimeout(paintTimer);
      paintTimer = setTimeout(() => {
        if (!disposed && panel === win && !win.isDestroyed()) win.reload();
      }, 1200);
    });
    win.on('blur', () => {
      // Clicking anywhere outside the desktop card closes an open queue cleanly
      // (skip while native right-click context menu is active).
      if (!disposed && queueOpen && !menu) send('queue-toggle', false);
    });
    win.on('close', (event) => {
      if (!disposed && !quitting) {
        event.preventDefault();
        win.hide();
        api.rpc.send('preferences', { visible: false });
      }
    });
    win.on('closed', () => {
      clearTimeout(cropTimer);
      clearTimeout(queueCropTimer);
      ready = false;
      panel = null;
    });
    win.loadFile(path.join(__dirname, 'card.html')).catch((err) => {
      if (!disposed) api.log.error('留声卡窗口载入失败', String(err));
    });
  }
  function update(next) {
    const last = prefs;
    prefs = preferences(next);
    if (!loaded || disposed) return;
    if (!panel) {
      if (prefs.visible) create();
      return;
    }
    if (last.top !== prefs.top) panel.setAlwaysOnTop(prefs.top, 'floating');
    if (kind(last) !== kind(prefs) || last.scale !== prefs.scale || last.side !== prefs.side) moveHome();
    else send('view', viewPayload());
    if (!prefs.visible) {
      panel.hide();
      drag = null;
      clearTimeout(cropTimer);
      clearTimeout(queueCropTimer);
      expanded = false;
      if (queueOpen) {
        queueOpen = false;
        api.rpc.send('queue', { open: false });
      }
      resize(false, false);
    } else if (!last.visible || !panel.isVisible()) {
      if (ready) {
        hydrate();
        panel.showInactive();
      }
    }
  }
  let quitting = false;
  const onQuit = () => {
    quitting = true;
  };
  app.on('before-quit', onQuit);
  ipcMain.on(channel, receive);
  for (const name of displayEvents) screen.on(name, displaysChanged);
  api.rpc.handle('preferences', (p) => {
    gotSettings = true;
    update(p);
  });
  api.rpc.handle('reset', reset);
  api.rpc.handle('track', (state) => {
    if (!state || typeof state.key !== 'string' || typeof state.title !== 'string') return;
    if (track?.key !== state.key) artwork = '';
    track = state;
    if (prefs.visible) send('track', track);
  });
  api.rpc.handle('artwork', (data) => {
    if (!track?.key || track.key !== data?.key || typeof data.src !== 'string') return;
    if (!/^data:image\/webp;base64,/.test(data.src) && !/^https?:\/\//.test(data.src)) return;
    if (data.src.length > 2000000) return;
    artwork = data.src;
    if (prefs.visible) send('artwork', data);
  });
  api.rpc.handle('queue', (data) => {
    if (!data || !Array.isArray(data.items)) return;
    queueData = data;
    if (prefs.visible) send('queue', queueData);
  });
  api.rpc.handle('notice', (data) => {
    if (!data || typeof data.text !== 'string') return;
    if (prefs.visible) send('notice', { text: data.text.slice(0, 120) });
  });
  api.onDispose(() => {
    disposed = true;
    clearTimeout(cropTimer);
    clearTimeout(queueCropTimer);
    clearTimeout(paintTimer);
    clearTimeout(layoutTimer);
    ipcMain.removeListener(channel, receive);
    app.removeListener('before-quit', onQuit);
    for (const name of displayEvents) screen.removeListener(name, displaysChanged);
    menu?.closePopup();
    if (panel && !panel.isDestroyed()) panel.destroy();
  });
  return api.storage
    .get(positionKey)
    .catch(() => null)
    .then((data) => {
      if (disposed) return;
      if (data && typeof data === 'object' && !Array.isArray(data)) positions = data;
      loaded = true;
      if (gotSettings) update(prefs);
    });
};
