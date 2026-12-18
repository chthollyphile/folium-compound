// Runs in Folia's player renderer. Only this entry can operate the player.
const label = (zh, en) => ({ 'zh-CN': zh, en });
const select = (key, name, options) => ({
  key,
  label: name,
  type: 'select',
  defaultValue: options[0][0],
  options: options.map(([value, zh, en]) => ({ value, label: label(zh, en) })),
});
const toggle = (key, name, defaultValue) => ({ key, label: name, type: 'boolean', defaultValue });
const number = (key, name, min, max, step, defaultValue) => ({
  key,
  label: name,
  type: 'number',
  min,
  max,
  step,
  defaultValue,
});

const fields = [
  toggle('visible', label('显示桌面卡片', 'Show on desktop'), true),
  select('variant', label('卡片样式', 'Card style'), [
    ['square', '弹性海报', 'Expanding poster'],
    ['edge', '弧形贴边黑胶', 'Edge vinyl'],
    ['strip', '横向卡片', 'Horizontal'],
    ['remote', '常驻遥控器', 'Controller'],
    ['portrait', '封面竖卡', 'Portrait'],
  ]),
  number('scale', label('尺寸 (%)', 'Size (%)'), 80, 140, 5, 100),
  toggle('top', label('保持置顶', 'Keep on top'), true),
  toggle('locked', label('锁定位置', 'Lock position'), false),
  toggle('still', label('减少动效', 'Reduce motion'), false),
  select('finish', label('弹性海报质感', 'Poster finish'), [
    ['bleed', '流光融色', 'Ambient bleed'],
    ['matte', '哑光抽页', 'Matte sheet'],
  ]),
  select('deck', label('竖卡外观', 'Portrait style'), [
    ['depth', '3D 唱机', '3D turntable'],
    ['flat', '俯视唱机', 'Top-down turntable'],
    ['plain', '简洁封面', 'Cover and controls'],
  ]),
  select('compact', label('遥控器外观', 'Controller style'), [
    ['keys', '常驻按钮', 'Always-on controls'],
    ['capsule', '单行胶囊', 'Capsule'],
  ]),
  select('side', label('黑胶停靠位置', 'Dock side'), [
    ['right', '右侧', 'Right'],
    ['left', '左侧', 'Left'],
  ]),
  select('etch', label('黑胶刻字', 'Vinyl lettering'), [
    ['fixed', '静态歌名', 'Fixed title'],
    ['orbit', '环形流动', 'Rotating'],
    ['none', '无字', 'None'],
  ]),
  toggle('reveal', label('停留在海报上方欣赏原图', 'Reveal artwork on long hover'), true),
  number('speed', label('唱片每圈秒数', 'Seconds per rotation'), 3, 15, 1, 5),
  number('azimuth', label('3D 水平角度', 'Turntable azimuth'), -42, 42, 1, -22),
  number('elevation', label('3D 俯角', 'Turntable elevation'), 23, 65, 1, 37),
];

const LOOP_MODES = ['off', 'all', 'one'];
const QUEUE_PAGE_SIZE = 200;
const trim = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const seconds = (n) => (Number.isFinite(n) ? Math.max(0, n) : 0);
const safeLoopMode = (mode) => (LOOP_MODES.includes(mode) ? mode : 'off');
const normalize = (s) =>
  trim(s)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s,，、/／&·]+/gu, '');

export function snapshot(s, loopMode = 'off') {
  const song = s.song;
  const key = song ? JSON.stringify([song.source, song.id, song.title, song.artist, song.album]) : '';
  return {
    key,
    title: trim(song?.title),
    artist: trim(song?.artist),
    album: trim(song?.album),
    playing: !!song && s.state === 'playing',
    liked: !!s.liked,
    canLike: !!song && !!s.canLike,
    position: seconds(s.position),
    duration: seconds(s.duration),
    loopMode: safeLoopMode(loopMode),
  };
}

export function sanitizeQueue(raw) {
  const version = typeof raw?.version === 'string' ? raw.version.slice(0, 128) : '';
  const kind = typeof raw?.kind === 'string' && raw.kind ? raw.kind.slice(0, 32) : 'queue';
  const rawItems = Array.isArray(raw?.items) ? raw.items : [];
  const items = [];
  const refs = new Map();
  for (const entry of rawItems) {
    const index = Number(entry?.index);
    if (!Number.isInteger(index) || index < 0) continue;
    const song = entry?.song || {};
    items.push({
      index,
      title: trim(song.title, 200),
      artist: trim(song.artist || song.album, 200),
      duration: seconds(song.duration),
    });
    if (typeof song.ref === 'string' && song.ref) refs.set(index, song.ref);
  }
  const length = Number.isInteger(raw?.length) && raw.length >= 0 ? raw.length : items.length;
  const currentIndex = Number.isInteger(raw?.currentIndex) ? raw.currentIndex : -1;
  const offset = items.length ? items[0].index : 0;
  return {
    payload: { version, kind, length, currentIndex, offset, items },
    refs,
  };
}

export function artworkUrl(song, folium, meta) {
  if (!song) return '';
  const same =
    meta &&
    normalize(meta.title) === normalize(song.title) &&
    (!meta.artist || !song.artist || normalize(meta.artist) === normalize(song.artist)) &&
    (!meta.album || !song.album || normalize(meta.album) === normalize(song.album));
  const safe = (url) =>
    typeof url === 'string' &&
    /^(https?:\/\/|blob:|data:image\/(?:png|jpe?g|webp|avif|gif);|folia[-\w]*:\/\/)/i.test(url)
      ? url
      : '';
  if (same) {
    const url = safe(meta.artwork?.[0]?.src);
    if (url) return url;
  }
  try {
    return safe(folium.omni?.describeSong(song)?.coverUrl);
  } catch {
    return '';
  }
}

async function flatten(url, signal) {
  const remote = /^https?:/.test(url);
  const image = new Image();
  image.referrerPolicy = 'no-referrer';
  if (remote) image.crossOrigin = 'anonymous';
  const cancel = () => image.removeAttribute('src');
  const timeout = setTimeout(cancel, 8000);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    image.src = url;
    await image.decode();
    if (signal.aborted || !image.naturalWidth || !image.naturalHeight) return '';
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.92);
  } catch {
    return remote && url.length < 8192 && !signal.aborted ? url : '';
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}

export default function activate(folium) {
  if (folium.env.context !== 'main') return;
  let disposed = false,
    timer,
    scheduled = false,
    queueScheduled = false,
    previous = '',
    previousArt = '',
    previousQueue = '';
  let pendingArt,
    failed = false,
    visible = true,
    queueOpen = false,
    queueOffset = null,
    queueVersion = '',
    queueRefs = new Map();
  const disposers = [];
  const { settings } = folium.registries.settingsSections.register({
    id: 'cards',
    label: label('留声卡', '留声卡'),
    description: label(
      '拖动封面或歌名即可移动卡片，右键可切换五种样式、播放模式、播放列表与质感。弧形贴边黑胶沿屏幕侧边自由滑动。',
      'Drag artwork or text to move. Right-click for styles, repeat mode, queue, finish, and position.'
    ),
    settings: fields,
  });
  function send(name, payload) {
    if (disposed) return Promise.resolve(false);
    return folium.rpc
      .call(name, payload)
      .then(() => true)
      .catch(() => {
        if (!disposed && !failed) folium.log.warn('留声卡窗口暂未连接，将自动重试。');
        failed = true;
        return false;
      });
  }
  function syncSettings() {
    const prefs = { ...settings.get() };
    const wasVisible = visible;
    visible = prefs.visible !== false;
    void send('preferences', prefs);
    if (!visible) {
      clearTimeout(timer);
      pendingArt?.abort();
      previousArt = '';
      queueOpen = false;
    } else if (!wasVisible) notify();
  }
  const readTheme = () => {
    try {
      const t = folium.theme.getCurrent();
      return [trim(t.backgroundColor, 48), trim(t.accentColor, 48)];
    } catch {
      return [];
    }
  };
  const readLoopMode = () => {
    try {
      return typeof folium.playback.getLoopMode === 'function'
        ? safeLoopMode(folium.playback.getLoopMode())
        : 'off';
    } catch {
      return 'off';
    }
  };
  function syncQueue(force = false, explicitOffset = null) {
    if (disposed || !visible) return;
    if (typeof folium.playback.getQueue !== 'function') {
      void send('queue', {
        version: '',
        kind: 'unsupported',
        length: 0,
        currentIndex: -1,
        offset: 0,
        items: [],
      });
      return;
    }
    try {
      const opts = Number.isInteger(explicitOffset) && explicitOffset >= 0
        ? { offset: explicitOffset, limit: QUEUE_PAGE_SIZE }
        : { limit: QUEUE_PAGE_SIZE };
      let raw = folium.playback.getQueue(opts);
      // Defensive centering when host does not auto-center around currentIndex on omitted offset.
      if (
        opts.offset === undefined &&
        raw &&
        Number.isInteger(raw.currentIndex) &&
        raw.currentIndex >= 0 &&
        Number.isInteger(raw.length) &&
        raw.length > QUEUE_PAGE_SIZE &&
        Array.isArray(raw.items) &&
        !raw.items.some((it) => it?.index === raw.currentIndex)
      ) {
        const centered = Math.max(
          0,
          Math.min(raw.length - QUEUE_PAGE_SIZE, raw.currentIndex - Math.floor(QUEUE_PAGE_SIZE / 2))
        );
        raw = folium.playback.getQueue({ offset: centered, limit: QUEUE_PAGE_SIZE });
      }
      const { payload, refs } = sanitizeQueue(raw);
      queueVersion = payload.version;
      queueRefs = refs;
      const sig = JSON.stringify(payload);
      if (force || sig !== previousQueue) {
        previousQueue = sig;
        void send('queue', payload);
      }
    } catch {
      // Ignore transient host queue read errors; next queueChanged event will retry.
    }
  }
  function notifyQueue(force = false, explicitOffset = null) {
    if (disposed || !visible || !queueOpen) return;
    if (explicitOffset !== null) queueOffset = explicitOffset;
    if (queueScheduled && !force) return;
    queueScheduled = true;
    queueMicrotask(() => {
      queueScheduled = false;
      if (queueOpen) syncQueue(force, queueOffset);
    });
  }
  function sync(force = false) {
    if (disposed || !visible) return;
    clearTimeout(timer);
    try {
      if (failed) {
        failed = false;
        force = true;
        previousArt = '';
        previousQueue = '';
        void syncSettings();
      }
      const state = folium.playback.getState();
      const current = snapshot(state, readLoopMode());
      const data = { ...current, theme: readTheme() };
      const signature = JSON.stringify(data);
      if (force || previous !== signature) {
        previous = signature;
        void send('track', data);
      }
      const url = artworkUrl(state.song, folium, globalThis.navigator?.mediaSession?.metadata);
      const token = current.key + '\n' + url;
      if (token !== previousArt) {
        previousArt = token;
        pendingArt?.abort();
        pendingArt = new AbortController();
        const { signal } = pendingArt;
        if (url)
          void flatten(url, signal).then((src) => {
            if (!disposed && !signal.aborted && src && token === previousArt)
              void send('artwork', { key: current.key, src });
          });
      }
      timer = setTimeout(sync, current.playing ? 950 : 1750);
    } catch {
      timer = setTimeout(() => sync(true), 1800);
    }
  }
  function notify() {
    if (scheduled || disposed || !visible) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      sync(true);
    });
  }
  disposers.push(
    settings.onChange(() => {
      void syncSettings();
    })
  );
  for (const event of [
    'playback.songChanged',
    'playback.stateChanged',
    'playback.seeked',
    'playback.likeChanged',
    'playback.loopModeChanged',
    'theme.changed',
  ]) {
    disposers.push(
      folium.events.on(event, () => {
        notify();
        if (event === 'playback.songChanged' && queueOpen) {
          queueOffset = null;
          notifyQueue(false);
        }
      })
    );
  }
  disposers.push(
    folium.events.on('playback.queueChanged', () => {
      if (queueOpen) {
        queueOffset = null;
        notifyQueue(true);
      }
    })
  );
  disposers.push(
    folium.rpc.on('preferences', (patch) => {
      if (!disposed && patch && typeof patch === 'object') settings.set(patch);
    })
  );
  disposers.push(
    folium.rpc.on('queue', (req) => {
      if (disposed || !visible || !req || typeof req !== 'object') return;
      queueOpen = req.open === true;
      if (!queueOpen) {
        queueOffset = null;
        return;
      }
      queueOffset = Number.isInteger(req.offset) && req.offset >= 0 ? req.offset : null;
      syncQueue(true, queueOffset);
    })
  );
  disposers.push(
    folium.rpc.on('control', (command) => {
      if (disposed || !visible || !command) return;
      // Playback-level commands that do not depend on exact current song key
      if (command.name === 'loop') {
        if (typeof folium.playback.setLoopMode !== 'function') return;
        const currentMode = readLoopMode();
        const nextMode = LOOP_MODES.includes(command.value)
          ? command.value
          : LOOP_MODES[(LOOP_MODES.indexOf(currentMode) + 1) % LOOP_MODES.length];
        folium.playback.setLoopMode(nextMode);
        notify();
        return;
      }
      if (command.name === 'shuffle') {
        if (typeof folium.playback.shuffleQueue !== 'function') return;
        const ok = !!folium.playback.shuffleQueue();
        void send('notice', {
          text: ok ? '已保留当前曲目，随机打乱后续队列' : '当前队列暂不支持打乱',
        });
        if (queueOpen) {
          queueOffset = 0;
          syncQueue(true, 0);
        }
        return;
      }
      if (command.name === 'playQueue') {
        if (!queueOpen) return;
        const index = command.value?.index;
        if (!Number.isInteger(index) || index < 0) return;
        if (typeof folium.playback.playQueueItem !== 'function') return;
        const expectedVersion = typeof command.value?.version === 'string' ? command.value.version : '';
        const expectedRef = queueRefs.get(index);
        // Never let an index from an old page select a different track.
        if (!expectedVersion || expectedVersion !== queueVersion || !expectedRef) {
          syncQueue(true, queueOffset);
          void send('notice', { text: '队列已更新，请重新选择曲目' });
          return;
        }
        const onFailure = () => {
          if (disposed || !visible || !queueOpen) return;
          syncQueue(true, queueOffset);
          void send('notice', { text: '无法播放这首曲目，已刷新队列' });
        };
        Promise.resolve(folium.playback.playQueueItem(index, expectedRef))
          .then((ok) => {
            if (!ok) return onFailure();
            if (disposed) return;
            notify();
            if (queueOpen) syncQueue(false, queueOffset);
          })
          .catch(onFailure);
        return;
      }

      const s = snapshot(folium.playback.getState(), readLoopMode());
      if (!s.key || s.key !== command.key) {
        notify();
        return;
      }
      switch (command.name) {
        case 'previous':
          folium.playback.previous();
          break;
        case 'next':
          folium.playback.next();
          break;
        case 'toggle':
          folium.playback.toggle();
          break;
        case 'like':
          if (s.canLike) folium.playback.toggleLike();
          break;
        case 'seek':
          if (s.duration > 0 && Number.isFinite(command.value))
            folium.playback.seek(Math.max(0, Math.min(command.value, s.duration)));
          break;
        default:
          return;
      }
      notify();
    })
  );
  folium.registries.commands.register({
    id: 'show',
    label: label('显示或隐藏留声卡', 'Toggle 留声卡'),
    globalShortcut: true,
    run: () => {
      settings.set({ visible: !settings.get().visible });
    },
  });
  folium.registries.commands.register({
    id: 'reset',
    label: label('找回留声卡并重置位置', 'Restore 留声卡 position'),
    run: () => {
      settings.set({ visible: true });
      void send('reset', null);
    },
  });
  folium.onDispose(() => {
    disposed = true;
    clearTimeout(timer);
    pendingArt?.abort();
    for (const off of disposers) off?.();
  });
  void syncSettings();
  sync(true);
}
