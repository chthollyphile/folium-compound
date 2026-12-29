// 桌面宠物 · Folia 渲染层入口（0.9.7）
// 注册命令面板并上报播放 / 歌词 / 节拍；设置页已由桌宠设置中心承接；M4 起在 Folia 播放音频图里旁路读取 AnalyserNode 能量并上报节拍；M6 增加噜噜自主行为 / 偶尔冒泡 / 桌面散步开关；0.9.3 增加控制条收藏 / 进度跳转与歌曲氛围联动设置；0.9.4 迷你播放器增加歌曲封面（联网获取并缓存）与三档外观样式；0.9.5 移除喝水 / 久坐提醒设置与命令，只分析 Folia 自身播放的音频，不访问麦克风；0.9.6 修复迷你播放器歌名与歌手首字被左侧 overflow 裁切的问题；0.9.7 迷你播放器新增「收藏到歌单」（仅网易云、仅自己创建的歌单，通过 platform.raw 读写）。

const LOCALE = (zhCN, en) => ({ 'zh-CN': zhCN, en });
export default async function activate(folium) {
  const log = folium.log;
  const hasRpc = Boolean(folium.rpc && typeof folium.rpc.call === 'function');
  const call = (name, ...args) => {
    if (!hasRpc) return Promise.reject(new Error('Folia RPC 不可用'));
    return folium.rpc.call(name, ...args);
  };
  const BEAT_FRAME_TIMEOUT_MS = 1500;
  const withTimeout = (promise, ms, label = '操作') =>
    new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`${label}超时`));
      }, ms);
      Promise.resolve(promise).then(
        (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  const toast = (message) => {
    try {
      if (folium.ui && typeof folium.ui.toast === 'function') folium.ui.toast(message);
    } catch {
      // 通知失败不影响功能
    }
  };

  // 0.9.10：迷你播放器音量与播放队列共用读取 / 归一化逻辑。
  function readVolumeState(playback = folium.playback) {
    if (!playback || typeof playback.getVolume !== 'function') return null;
    try {
      const raw = playback.getVolume();
      if (!raw || typeof raw !== 'object') return null;
      const volume = Number(raw.volume);
      if (!Number.isFinite(volume)) return null;
      return { volume: Math.min(1, Math.max(0, volume)), muted: raw.muted === true };
    } catch (error) {
      log.warn('读取 Folia 音量失败', error);
      return null;
    }
  }

  function normalizeQueueSong(song, index) {
    if (!song || typeof song !== 'object') return null;
    const name = String(song.name || song.title || '').trim().slice(0, 160);
    if (!name) return null;
    let artist = '';
    if (Array.isArray(song.artists)) {
      artist = song.artists
        .map((item) => (typeof item === 'string' ? item : (item && (item.name || item.title)) || ''))
        .filter(Boolean)
        .join(' / ');
    }
    if (!artist) artist = String(song.artist || '').trim();
    const ref = typeof song.ref === 'string' ? song.ref : '';
    return { index, name, artist: artist.slice(0, 120), ref };
  }

  function readQueueSnapshot(playback = folium.playback, limit = 80) {
    if (!playback || typeof playback.getQueue !== 'function') return null;
    try {
      const raw = playback.getQueue({ limit });
      if (!raw || typeof raw !== 'object') return null;
      const kind = raw.kind === 'stage' || raw.kind === 'fm' ? raw.kind : 'queue';
      const length = Math.max(0, Number.isFinite(Number(raw.length)) ? Math.floor(Number(raw.length)) : 0);
      const currentIndex = Number.isFinite(Number(raw.currentIndex)) ? Math.floor(Number(raw.currentIndex)) : -1;
      const version = typeof raw.version === 'string' || typeof raw.version === 'number' ? raw.version : '';
      const items = [];
      if (kind !== 'stage' && Array.isArray(raw.items)) {
        for (const entry of raw.items) {
          if (!entry || typeof entry !== 'object') continue;
          const index = Number.isFinite(Number(entry.index)) ? Math.floor(Number(entry.index)) : items.length;
          const song = normalizeQueueSong(entry.song || entry, index);
          if (song) items.push(song);
        }
      }
      return { kind, length, currentIndex, version, items };
    } catch (error) {
      log.warn('读取 Folia 播放队列失败', error);
      return null;
    }
  }

  function summarizeQueue(queue) {
    if (!queue || typeof queue !== 'object') return null;
    const kind = queue.kind === 'stage' || queue.kind === 'fm' ? queue.kind : 'queue';
    const length = Math.max(0, Number(queue.length) || 0);
    const currentIndex = Number.isFinite(Number(queue.currentIndex)) ? Math.floor(Number(queue.currentIndex)) : -1;
    let next = null;
    if (kind !== 'stage' && Array.isArray(queue.items)) {
      const target = currentIndex + 1;
      const item = queue.items.find((entry) => entry && entry.index === target);
      if (item) next = { name: item.name, artist: item.artist || '' };
    }
    return { kind, length, currentIndex, next };
  }

  // 悬浮播放控制条 / 右键菜单 / 命令面板共用的 Folia 播放控制入口。
  // shuffleQueue() 返回 false 表示当前队列无法打乱；成功时由宿主自己给出反馈。
  function invokePlaybackAction(action, options = {}) {
    const act = String(action || '');
    const silent = Boolean(options && options.silent);
    const playback = folium.playback;
    if (!playback || typeof playback !== 'object') {
      if (!silent) toast('当前 Folia 版本不支持播放控制');
      return { ok: false, action: act, reason: 'unavailable', message: '当前 Folia 版本不支持播放控制' };
    }
    const fail = (message, reason = 'failed', error = null) => {
      if (error) log.warn(`播放控制失败 ${act}`, error);
      if (!silent) toast(message);
      return { ok: false, action: act, reason, message };
    };
    const readState = () => {
      if (typeof playback.getState !== 'function') return null;
      try {
        const state = playback.getState();
        return state && typeof state === 'object' ? state : null;
      } catch (error) {
        log.warn('读取 Folia 播放详情失败', error);
        return null;
      }
    };
    const readLoopMode = () => {
      try {
        if (typeof playback.getLoopMode === 'function') {
          const mode = playback.getLoopMode();
          if (mode === 'all' || mode === 'one' || mode === 'off') return mode;
        }
      } catch (error) {
        log.warn('读取 Folia 播放模式失败', error);
      }
      const state = readState();
      return state && (state.loopMode === 'all' || state.loopMode === 'one') ? state.loopMode : 'off';
    };
    const detailFromState = (state) => {
      if (!state) return { likeReady: false, liked: false, canLike: false };
      const likeReady = typeof state.liked === 'boolean' || typeof state.canLike === 'boolean';
      return {
        likeReady,
        liked: state.liked === true,
        canLike: likeReady && state.canLike !== false,
      };
    };
    try {
      if (act === 'query') {
        const state = readState();
        const volume = readVolumeState(playback);
        const queue = summarizeQueue(readQueueSnapshot(playback, 80));
        const extra = {
          ...(volume ? { volume: volume.volume, muted: volume.muted } : {}),
          ...(queue ? { queue } : {}),
        };
        if (!state) {
          return {
            ok: true,
            action: act,
            likeReady: false,
            liked: false,
            canLike: false,
            loopMode: readLoopMode(),
            ...extra,
          };
        }
        const detail = detailFromState(state);
        return {
          ok: true,
          action: act,
          ...detail,
          loopMode: readLoopMode(),
          state: ['playing', 'paused', 'stopped'].includes(state.state) ? state.state : '',
          position: Number.isFinite(Number(state.position)) ? Math.max(0, Number(state.position)) : null,
          duration: Number.isFinite(Number(state.duration)) ? Math.max(0, Number(state.duration)) : null,
          ...extra,
        };
      }
      if (act === 'previous') {
        if (typeof playback.previous !== 'function') return fail('当前 Folia 版本不支持上一曲', 'unavailable');
        playback.previous();
        return { ok: true, action: act };
      }
      if (act === 'next') {
        if (typeof playback.next !== 'function') return fail('当前 Folia 版本不支持下一曲', 'unavailable');
        playback.next();
        return { ok: true, action: act };
      }
      if (act === 'toggle') {
        if (typeof playback.toggle === 'function') {
          playback.toggle();
          return { ok: true, action: act };
        }
        const state = readState();
        const playing = Boolean(state && state.state === 'playing');
        if (playing && typeof playback.pause === 'function') {
          playback.pause();
          return { ok: true, action: act };
        }
        if (!playing && typeof playback.play === 'function') {
          playback.play();
          return { ok: true, action: act };
        }
        return fail('当前 Folia 版本不支持播放 / 暂停', 'unavailable');
      }
      if (act === 'play') {
        if (typeof playback.play !== 'function') return fail('当前 Folia 版本不支持播放', 'unavailable');
        playback.play();
        return { ok: true, action: act };
      }
      if (act === 'pause') {
        if (typeof playback.pause !== 'function') return fail('当前 Folia 版本不支持暂停', 'unavailable');
        playback.pause();
        return { ok: true, action: act };
      }
      if (act === 'shuffle') {
        if (typeof playback.shuffleQueue !== 'function') return fail('当前 Folia 版本不支持打乱队列', 'unavailable');
        const changed = playback.shuffleQueue();
        if (!changed) return fail('当前队列无法打乱', 'unshufflable');
        return { ok: true, action: act };
      }
      if (act === 'loop-next') {
        if (typeof playback.setLoopMode !== 'function') {
          return fail('当前 Folia 版本不支持切换播放模式', 'unavailable');
        }
        const current = readLoopMode();
        const next = current === 'off' ? 'all' : current === 'all' ? 'one' : 'off';
        playback.setLoopMode(next);
        const label = next === 'all' ? '列表循环' : next === 'one' ? '单曲循环' : '顺序播放';
        return { ok: true, action: act, loopMode: next, message: `播放模式：${label}` };
      }
      if (act === 'volume') {
        if (typeof playback.setVolume !== 'function') return fail('当前 Folia 版本不支持调节音量', 'unavailable');
        const rawValue = Number(options && options.value);
        if (!Number.isFinite(rawValue)) return fail('音量数值无效', 'invalid');
        const value = Math.min(1, Math.max(0, rawValue));
        const before = readVolumeState(playback);
        playback.setVolume(value);
        let muted = before ? before.muted : false;
        if (muted && value > 0.001 && typeof playback.setMuted === 'function') {
          try {
            playback.setMuted(false);
            muted = false;
          } catch (error) {
            log.warn('取消静音失败', error);
          }
        }
        const after = readVolumeState(playback);
        return {
          ok: true,
          action: act,
          volume: after ? after.volume : value,
          muted: after ? after.muted : muted,
        };
      }
      if (act === 'mute') {
        if (typeof playback.setMuted !== 'function') return fail('当前 Folia 版本不支持静音', 'unavailable');
        const before = readVolumeState(playback);
        const target =
          typeof (options && options.muted) === 'boolean' ? options.muted : !(before && before.muted);
        playback.setMuted(target);
        const after = readVolumeState(playback);
        return {
          ok: true,
          action: act,
          muted: after ? after.muted : target,
          ...(after ? { volume: after.volume } : {}),
        };
      }
      if (act === 'seek') {
        if (typeof playback.seek !== 'function') return fail('当前 Folia 版本不支持调整播放进度', 'unavailable');
        const seconds = Number(options && options.seconds);
        if (!Number.isFinite(seconds) || seconds < 0) return fail('播放进度无效', 'invalid');
        const state = readState();
        const duration = state && Number.isFinite(Number(state.duration)) ? Math.max(0, Number(state.duration)) : 0;
        const target = duration > 0 ? Math.min(duration, Math.max(0, seconds)) : Math.max(0, seconds);
        playback.seek(target);
        return { ok: true, action: act, seconds: target };
      }
      if (act === 'like') {
        if (typeof playback.toggleLike !== 'function') {
          return fail('当前 Folia 版本不支持收藏歌曲', 'unavailable');
        }
        const before = readState();
        if (before && before.canLike === false) return fail('这首歌暂不支持收藏', 'unavailable');
        const changed = playback.toggleLike();
        if (changed === false) return fail('收藏操作未生效', 'failed');
        const after = readState();
        const detail = detailFromState(after);
        // Folia 的 getState() 要等宿主状态刷新后才反映新收藏值；先按切换前状态给出确定结果，
        // 主进程稍后会再查询一次与宿主对齐，避免首次返回旧值导致按钮回弹。
        if (before && typeof before.liked === 'boolean') {
          detail.likeReady = true;
          detail.liked = !before.liked;
          detail.canLike = before.canLike !== false;
        }
        return { ok: true, action: act, ...detail };
      }
      return fail('未知的播放控制操作', 'unknown');
    } catch (error) {
      return fail('播放控制失败，请确认 Folia 正在播放音乐', 'error', error);
    }
  }

  // ---------- 0.9.7 迷你播放器「收藏到歌单」：走 Folia 实验接口 platform.raw（仅网易云） ----------
  const PLAYLIST_PAGE_LIMIT = 100;
  const PLAYLIST_MAX_PAGES = 5;
  const PLAYLIST_ID_RE = /^\d{1,20}$/;

  function getPlatformRaw() {
    try {
      const experimental = folium && folium.experimental;
      if (!experimental) return null;
      const raw = experimental['platform.raw'];
      if (!raw || typeof raw.request !== 'function' || typeof raw.describe !== 'function') return null;
      return raw;
    } catch {
      // 某些宿主版本没有实验接口，按不支持处理
      return null;
    }
  }

  function playlistCapability() {
    const raw = getPlatformRaw();
    if (!raw) return { available: false, reason: 'unsupported' };
    try {
      const info = raw.describe('netease');
      return info && info.supported === true
        ? { available: true, reason: '' }
        : { available: false, reason: 'source-unavailable' };
    } catch {
      return { available: false, reason: 'source-unavailable' };
    }
  }

  function playlistErrorReason(error) {
    if (error && typeof error.code === 'string' && error.code) return error.code.slice(0, 96);
    if (error && typeof error.message === 'string' && error.message) return error.message.slice(0, 96);
    return 'network';
  }

  function slimPlaylistItem(item) {
    if (!item || typeof item !== 'object') return null;
    const creator = item.creator && typeof item.creator === 'object' ? item.creator.userId : undefined;
    return {
      id: item.id ?? item.playlistId,
      name: item.name,
      trackCount: item.trackCount ?? item.track_count,
      subscribed: item.subscribed,
      specialType: item.specialType,
      userId: item.userId,
      creator: creator === undefined ? null : { userId: creator },
    };
  }

  async function listNeteasePlaylists(requestId) {
    const raw = getPlatformRaw();
    if (!raw) return { ok: false, action: 'list', requestId, reason: 'unsupported' };
    const playlists = [];
    let accountKey = null;
    let offset = 0;
    try {
      for (let page = 0; page < PLAYLIST_MAX_PAGES; page += 1) {
        const response = await raw.request('netease', 'user_playlist', {
          limit: PLAYLIST_PAGE_LIMIT,
          offset,
        });
        const body = response && response.body !== undefined ? response.body : response;
        if (response && response.accountKey !== undefined) accountKey = response.accountKey;
        const inner = body && body.body && typeof body.body === 'object' ? body.body : null;
        const code = Number((inner && inner.code) ?? (body && body.code));
        if (Number.isFinite(code) && code !== 200) {
          const reason = code === 301 || code === 401 || code === 403 ? 'auth-required' : code === 405 || code === 429 ? 'rate-limited' : 'remote-error';
          return { ok: false, action: 'list', requestId, reason, remoteCode: code };
        }
        const pageItems = inner && Array.isArray(inner.playlist)
          ? inner.playlist
          : body && Array.isArray(body.playlist)
            ? body.playlist
            : Array.isArray(body)
              ? body
              : null;
        if (!pageItems) return { ok: false, action: 'list', requestId, reason: 'invalid-response' };
        for (const item of pageItems) {
          const slim = slimPlaylistItem(item);
          if (slim) playlists.push(slim);
        }
        offset += pageItems.length;
        const more = Boolean((inner && inner.more === true) || (body && body.more === true));
        if (!more || pageItems.length === 0) break;
      }
    } catch (error) {
      const reason = playlistErrorReason(error);
      log.warn('读取网易云歌单失败', error);
      return { ok: false, action: 'list', requestId, reason };
    }
    return { ok: true, action: 'list', requestId, accountKey, playlists };
  }

  async function addNeteasePlaylistSong(payload) {
    const requestId = payload && payload.requestId;
    const playlistId = String((payload && payload.playlistId) || '').trim();
    const songId = String((payload && payload.songId) || '').trim();
    if (!PLAYLIST_ID_RE.test(playlistId) || !PLAYLIST_ID_RE.test(songId)) {
      return { ok: false, action: 'add', requestId, reason: 'invalid-params' };
    }
    const raw = getPlatformRaw();
    if (!raw) return { ok: false, action: 'add', requestId, reason: 'unsupported' };
    try {
      const response = await raw.request('netease', 'playlist_tracks', {
        op: 'add',
        pid: playlistId,
        tracks: songId,
        timestamp: Date.now(),
      });
      const body = response && response.body !== undefined ? response.body : response;
      const inner = body && body.body && typeof body.body === 'object' ? body.body : null;
      const code = Number((inner && inner.code) ?? (body && body.code));
      if (!Number.isFinite(code) || code !== 200) {
        const remoteMessage = String((inner && (inner.message || inner.msg)) || (body && (body.message || body.msg)) || '').replace(/\s+/g, ' ');
        if (code === 502 && /重复|已存在/.test(remoteMessage)) {
          return { ok: false, action: 'add', requestId, reason: 'duplicate' };
        }
        const reason = code === 301 || code === 401 || code === 403
          ? 'auth-required'
          : code === 405 || code === 429
            ? 'rate-limited'
            : 'remote-error';
        return { ok: false, action: 'add', requestId, reason, remoteCode: Number.isFinite(code) ? code : undefined };
      }
      // 完成提示由主进程交回悬浮播放器，用窗口内本地 toast 展示，避免依赖宿主 ui.toast。
      return { ok: true, action: 'add', requestId };
    } catch (error) {
      const reason = playlistErrorReason(error);
      log.warn('添加歌曲到网易云歌单失败', error);
      return { ok: false, action: 'add', requestId, reason };
    }
  }

  // Folia 0.8.3+ 的网易云改由音源模组提供，音源模组可能比桌宠晚一步就绪；
  // 探测结果不可用时按退避节奏自动重探，恢复后立即回传并停止重试。
  const PLAYLIST_PROBE_DELAYS_MS = [1000, 3000, 8000, 15000, 30000];
  let playlistProbeTimer = null;
  let playlistProbeAttempt = 0;
  let lastPlaylistCapabilityKey = '';

  function clearPlaylistProbeTimer() {
    if (playlistProbeTimer) {
      clearTimeout(playlistProbeTimer);
      playlistProbeTimer = null;
    }
  }

  function schedulePlaylistProbe() {
    if (playlistProbeTimer) return;
    const index = Math.min(playlistProbeAttempt, PLAYLIST_PROBE_DELAYS_MS.length - 1);
    const delay = PLAYLIST_PROBE_DELAYS_MS[index];
    playlistProbeAttempt += 1;
    playlistProbeTimer = setTimeout(() => {
      playlistProbeTimer = null;
      probePlaylistCapability(false);
    }, delay);
  }

  function probePlaylistCapability(forceReport = false) {
    const result = playlistCapability();
    const key = `${result.available ? '1' : '0'}|${result.reason}`;
    let reporting = false;
    if (forceReport || key !== lastPlaylistCapabilityKey) {
      reporting = true;
      lastPlaylistCapabilityKey = key;
      call('playlist-capability', result)
        .then(() => {
          if (lastPlaylistCapabilityKey !== key) return;
          if (result.available) {
            playlistProbeAttempt = 0;
            clearPlaylistProbeTimer();
          }
        })
        .catch(() => {
          // RPC 尚未就绪时允许下一次探测重新上报；已排期的重探保留，不能在这里被成功分支清掉。
          if (lastPlaylistCapabilityKey === key) lastPlaylistCapabilityKey = '';
          schedulePlaylistProbe();
        });
    }
    if (result.available) {
      // 上报请求进行中时不提前清掉退避定时器，等上报成功后再停；失败则继续按退避重探。
      if (!reporting) {
        playlistProbeAttempt = 0;
        clearPlaylistProbeTimer();
      }
    } else {
      schedulePlaylistProbe();
    }
    return result;
  }

  function reportPlaylistCapability() {
    return probePlaylistCapability(false);
  }

  const cleanups = [];

  // ---------- M4：Folia 播放音频旁路采样 ----------
  // Folia 播放音频图末段固定为「… → 均衡器 → 音效链 → 淡入淡出 → 音量 → Analyser(fftSize=2048, smoothing=0.6) → destination」。
  // 我们只包一层 AudioNode.prototype.connect / disconnect 记录并跟踪 Folia 实际播放链的 Analyser，
  // 不改变音频路由；以 20Hz 读取频段能量与 RMS 上报主进程，不访问麦克风、不联网。
  // 若桌宠启用/重载晚于 Folia 建图（钩子错过当时已经 connect 的 Analyser），则退回捕获本页
  // Folia 自身正在播放的 <audio> 元素输出到独立 Analyser（不接 destination，不产生重复声音）。
  function installBeatTap() {
    if (typeof window === 'undefined' || typeof window.AudioNode !== 'function') return () => {};
    const proto = window.AudioNode.prototype;
    const prevConnect = proto.connect;
    if (typeof prevConnect !== 'function') return () => {};
    const prevDisconnect = proto.disconnect;
    const hasPrevDisconnect = typeof prevDisconnect === 'function';
    const analysers = new Set();
    const buffers = new WeakMap();
    // 原生图漏抓时的兜底：Folia 页面内正在播放的 <audio> → MediaStreamSource → Analyser。
    const fallbackEntries = new Map();
    let fallbackCtx = null;
    let fallbackScanAt = 0;
    // 只记录宿主的连接关系，用来识别 Folia 实际播放图（而不是按 fftSize 乱抓分析器）。
    const incomingEdges = new WeakMap();
    const outgoingEdges = new WeakMap();
    const tap = {
      hooked: false,
      hookedAt: 0,
      analysers: 0,
      nativeAnalysers: 0,
      fallbackAnalysers: 0,
      fallbackBackend: '',
      frames: 0,
      sent: 0,
      beats: 0,
      lastBeatAt: 0,
      lastError: '',
      lastFrame: null,
    };
    let disposed = false;
    let inFlight = false;
    let lastSentZero = true;
    let tickCount = 0;

    function syncTapStats() {
      tap.nativeAnalysers = analysers.size;
      tap.fallbackAnalysers = fallbackEntries.size;
      tap.analysers = tap.nativeAnalysers + tap.fallbackAnalysers;
    }

    try {
      window.__foliaPetBeatTap = tap;
      window.__foliaPetBeatDebug = () => ({ ...tap });
    } catch {
      // 调试接口失败不影响采样
    }

    function trackEdge(src, dest) {
      if (!src || !dest || typeof src !== 'object' || typeof dest !== 'object') return;
      let outs = outgoingEdges.get(src);
      if (!outs) {
        outs = new Set();
        outgoingEdges.set(src, outs);
      }
      outs.add(dest);
      let ins = incomingEdges.get(dest);
      if (!ins) {
        ins = new Set();
        incomingEdges.set(dest, ins);
      }
      ins.add(src);
    }

    function untrackEdge(src, dest) {
      if (!src || !dest || typeof src !== 'object' || typeof dest !== 'object') return;
      const outs = outgoingEdges.get(src);
      if (outs) outs.delete(dest);
      const ins = incomingEdges.get(dest);
      if (ins) ins.delete(src);
    }

    function untrackAllOutgoing(src) {
      if (!src || typeof src !== 'object') return;
      const outs = outgoingEdges.get(src);
      if (!outs) return;
      for (const dest of [...outs]) {
        const ins = incomingEdges.get(dest);
        if (ins) ins.delete(src);
      }
      outs.clear();
    }

    const isBiquadFilter = (node) =>
      !!(
        node &&
        typeof node === 'object' &&
        typeof node.type === 'string' &&
        /^(lowpass|highpass|bandpass|lowshelf|highshelf|peaking|notch|allpass)$/.test(node.type) &&
        node.frequency &&
        node.Q &&
        node.gain
      );
    const isWaveShaper = (node) => !!(node && typeof node === 'object' && 'oversample' in node && 'curve' in node);
    const isDynamicsCompressor = (node) =>
      !!(
        node &&
        typeof node === 'object' &&
        node.threshold &&
        node.knee &&
        node.ratio &&
        node.attack &&
        node.release
      );

    // Folia 播放图固定为：decks → 分轨 → ReplayGain → 均衡器 → 音效链 → 淡入淡出 → 音量 → Analyser → destination。
    // 真正播放链的 Analyser 上游必然包含均衡器（BiquadFilter）、音效链（WaveShaper）与动态压缩器；
    // 仅凭 fftSize=2048 会把其他模组创建的独立分析器也卷进来，所以必须同时核对上游拓扑签名。
    function isFoliaPlaybackAnalyser(analyser, ctx) {
      if (!analyser || analyser.context !== ctx) return false;
      if (typeof analyser.frequencyBinCount !== 'number') return false;
      if (analyser.fftSize !== 2048) return false;
      // Folia 建图时固定平滑系数 0.6；其他模组常用默认 0.8。
      if (
        typeof analyser.smoothingTimeConstant === 'number' &&
        Math.abs(analyser.smoothingTimeConstant - 0.6) > 0.02
      ) {
        return false;
      }
      const first = incomingEdges.get(analyser);
      if (!first || !first.size) return false;
      const seen = new Set([analyser]);
      const queue = [];
      for (const src of first) {
        if (!seen.has(src)) {
          seen.add(src);
          queue.push(src);
        }
      }
      let hasFilter = false;
      let hasShaper = false;
      let hasCompressor = false;
      for (let scanned = 0; queue.length && scanned < 512; scanned += 1) {
        const node = queue.shift();
        if (isBiquadFilter(node)) hasFilter = true;
        if (isWaveShaper(node)) hasShaper = true;
        if (isDynamicsCompressor(node)) hasCompressor = true;
        if (hasFilter && hasShaper && hasCompressor) return true;
        const ins = incomingEdges.get(node);
        if (!ins) continue;
        for (const prev of ins) {
          if (!seen.has(prev)) {
            seen.add(prev);
            queue.push(prev);
          }
        }
      }
      return false;
    }

    // 桌宠只读采样，不修改路由；宿主断开分析器后立即释放引用，绝不重新接回。
    function releaseAnalyser(analyser) {
      if (!analyser) return;
      if (analysers.delete(analyser)) {
        buffers.delete(analyser);
        syncTapStats();
      }
    }

    function closeFallbackContext() {
      const ctx = fallbackCtx;
      fallbackCtx = null;
      if (!ctx || ctx.state === 'closed' || typeof ctx.close !== 'function') return;
      try {
        const pending = ctx.close();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      } catch {
        // 关闭失败不影响卸载
      }
    }

    function releaseFallbackEntry(audio) {
      const entry = fallbackEntries.get(audio);
      if (!entry) return;
      fallbackEntries.delete(audio);
      try {
        entry.source.disconnect();
      } catch {
        // 忽略断开失败
      }
      try {
        const tracks = entry.stream && typeof entry.stream.getTracks === 'function'
          ? entry.stream.getTracks()
          : entry.track
            ? [entry.track]
            : [];
        for (const track of tracks) track.stop();
      } catch {
        // 忽略停止失败
      }
      buffers.delete(entry.analyser);
      syncTapStats();
    }

    function releaseAllMediaFallback() {
      for (const audio of [...fallbackEntries.keys()]) releaseFallbackEntry(audio);
      closeFallbackContext();
      tap.fallbackBackend = '';
      syncTapStats();
    }

    function resumeFallbackOnGesture() {
      if (!fallbackCtx || fallbackCtx.state !== 'suspended' || typeof fallbackCtx.resume !== 'function') return;
      try {
        const pending = fallbackCtx.resume();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
      } catch {
        // 忽略恢复失败
      }
    }

    try {
      if (typeof window.addEventListener === 'function') {
        window.addEventListener('pointerdown', resumeFallbackOnGesture, true);
        window.addEventListener('keydown', resumeFallbackOnGesture, true);
      }
    } catch {
      // 忽略事件监听失败
    }

    function ensureFallbackContext() {
      if (fallbackCtx && fallbackCtx.state !== 'closed') return fallbackCtx;
      const Ctor =
        (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null;
      if (typeof Ctor !== 'function') return null;
      try {
        fallbackCtx = new Ctor();
      } catch (error) {
        fallbackCtx = null;
        tap.lastError = String((error && error.message) || error);
        return null;
      }
      if (fallbackCtx.state === 'suspended') resumeFallbackOnGesture();
      return fallbackCtx;
    }

    function isActiveMediaAudio(audio) {
      if (!audio || audio.paused || audio.ended) return false;
      if (typeof audio.readyState === 'number' && audio.readyState < 2) return false;
      if (!(audio.currentSrc || audio.src)) return false;
      const duration = Number(audio.duration);
      // Folia 的播放音频是完整歌曲（或长音频）；排除其他模组/提示音的短音效。
      if (Number.isFinite(duration) && duration > 0 && duration < 5) return false;
      return true;
    }

    function captureAudioElement(audio, ctx) {
      if (typeof audio.captureStream !== 'function') {
        tap.fallbackBackend = 'unavailable';
        return null;
      }
      let stream = null;
      try {
        stream = audio.captureStream();
      } catch (error) {
        tap.lastError = String((error && error.message) || error);
        return null;
      }
      const tracks =
        stream && typeof stream.getAudioTracks === 'function' ? stream.getAudioTracks() : [];
      const track = tracks && tracks[0];
      if (!stream || !track) return null;
      let source = null;
      let analyser = null;
      try {
        source = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.6;
        // 仅分析，不连到 destination：不会把 Folia 的音频再播一遍。
        source.connect(analyser);
      } catch (error) {
        tap.lastError = String((error && error.message) || error);
        try {
          if (source && typeof source.disconnect === 'function') source.disconnect();
        } catch {
          // 忽略清理失败
        }
        try {
          for (const item of typeof stream.getTracks === 'function' ? stream.getTracks() : tracks) {
            item.stop();
          }
        } catch {
          // 忽略清理失败
        }
        return null;
      }
      fallbackEntries.set(audio, { audio, stream, track, source, analyser });
      tap.fallbackBackend = 'audio-capture-stream';
      tap.hooked = true;
      tap.hookedAt = tap.hookedAt || Date.now();
      while (fallbackEntries.size > 6) {
        const oldest = fallbackEntries.keys().next().value;
        if (oldest === undefined || oldest === audio) break;
        releaseFallbackEntry(oldest);
      }
      syncTapStats();
      return fallbackEntries.get(audio);
    }

    function syncMediaFallback() {
      if (typeof document === 'undefined' || !document || typeof document.querySelectorAll !== 'function') {
        return;
      }
      let audios = [];
      try {
        audios = Array.from(document.querySelectorAll('audio'));
      } catch {
        return;
      }
      const connected = new Set(audios);
      for (const [audio, entry] of [...fallbackEntries]) {
        const gone = typeof audio.isConnected === 'boolean' ? !audio.isConnected : !connected.has(audio);
        if (gone || !entry.track || entry.track.readyState === 'ended' || !isActiveMediaAudio(audio)) {
          releaseFallbackEntry(audio);
        }
      }
      const active = audios.filter(isActiveMediaAudio);
      if (!active.length) return;
      const ctx = ensureFallbackContext();
      if (!ctx) {
        tap.fallbackBackend = 'unavailable';
        return;
      }
      if (ctx.state === 'suspended') resumeFallbackOnGesture();
      for (const audio of active) {
        if (fallbackEntries.has(audio)) continue;
        captureAudioElement(audio, ctx);
      }
    }

    const patchedConnect = function connect(dest, ...rest) {
      if (disposed) {
        // 如果外层模组已卸载并把 connect 还原到我们这层，顺带把已停用的包装摘掉。
        if (proto.connect === patchedConnect) {
          try {
            proto.connect = prevConnect;
          } catch {
            // 忽略恢复失败
          }
        }
        return prevConnect.apply(this, [dest, ...rest]);
      }
      try {
        trackEdge(this, dest);
        const ctx = this && this.context;
        // 只认带 Folia 播放链拓扑签名、且接到本 context destination 的 Analyser，其它连接原样透传。
        if (dest && ctx && dest === ctx.destination && isFoliaPlaybackAnalyser(this, ctx)) {
          if (!analysers.has(this)) {
            while (analysers.size >= 6) {
              const oldest = analysers.values().next().value;
              if (!oldest) break;
              releaseAnalyser(oldest);
            }
            analysers.add(this);
            // 原生播放图已恢复，立即释放 captureStream 兜底，避免双份采样与额外 AudioContext。
            releaseAllMediaFallback();
            tap.hooked = true;
            tap.hookedAt = tap.hookedAt || Date.now();
            syncTapStats();
          }
        }
      } catch (error) {
        tap.lastError = String((error && error.message) || error);
      }
      return prevConnect.apply(this, [dest, ...rest]);
    };
    proto.connect = patchedConnect;

    const patchedDisconnect = function disconnect(...args) {
      if (disposed) {
        if (hasPrevDisconnect && proto.disconnect === patchedDisconnect) {
          try {
            proto.disconnect = prevDisconnect;
          } catch {
            // 忽略恢复失败
          }
        }
        return hasPrevDisconnect ? prevDisconnect.apply(this, args) : undefined;
      }
      try {
        const src = this;
        const first = args[0];
        let target = null;
        let allOutgoing = false;
        if (!args.length) allOutgoing = true;
        else if (typeof first === 'number') allOutgoing = true;
        else if (first && typeof first === 'object') target = first;
        if (allOutgoing) untrackAllOutgoing(src);
        else if (target) untrackEdge(src, target);
        if (analysers.has(src)) {
          const ctx = src && src.context;
          if (allOutgoing || (ctx && target === ctx.destination)) releaseAnalyser(src);
        }
      } catch (error) {
        tap.lastError = String((error && error.message) || error);
      }
      return hasPrevDisconnect ? prevDisconnect.apply(this, args) : undefined;
    };
    if (hasPrevDisconnect) proto.disconnect = patchedDisconnect;

    function getBuffers(analyser) {
      let entry = buffers.get(analyser);
      if (!entry || entry.freq.length !== analyser.frequencyBinCount) {
        entry = {
          freq: new Uint8Array(analyser.frequencyBinCount),
          freqFloat:
            typeof analyser.getFloatFrequencyData === 'function'
              ? new Float32Array(analyser.frequencyBinCount)
              : null,
          time:
            typeof analyser.getFloatTimeDomainData === 'function'
              ? new Float32Array(analyser.fftSize || 2048)
              : null,
        };
        buffers.set(analyser, entry);
      }
      return entry;
    }

    function normalizeDb(db, floorDb) {
      const safe = Number.isFinite(db) ? Math.max(floorDb, Math.min(0, db)) : floorDb;
      return Math.max(0, Math.min(1, (safe - floorDb) / (0 - floorDb)));
    }

    function readAnalyser(analyser, now) {
      const ctx = analyser.context;
      if (!ctx || ctx.state === 'closed') {
        releaseAnalyser(analyser);
        return null;
      }
      const entry = getBuffers(analyser);
      const bins = entry.freq.length;
      const nyquist = (ctx.sampleRate || 48000) / 2;
      const binAt = (hz) =>
        Math.min(bins - 1, Math.max(0, Math.round((hz / nyquist) * bins)));

      function bandAverageDb(fromHz, toHz) {
        const start = binAt(fromHz);
        const end = binAt(toHz);
        let sum = 0;
        let count = 0;
        for (let i = start; i <= end; i += 1) {
          const db = entry.freqFloat ? entry.freqFloat[i] : entry.freq[i];
          if (Number.isFinite(db) && db > -115) {
            sum += db;
            count += 1;
          }
        }
        return count ? sum / count : -120;
      }

      let bass;
      let mid;
      let high;
      let bassDb;
      let midDb;
      let highDb;
      if (entry.freqFloat && typeof analyser.getFloatFrequencyData === 'function') {
        // 用真实 dBFS 浮点频谱计算频段能量：避免 getByteFrequencyData 在响歌里顶部饱和成 255，
        // 保留鼓点起音的 dB 跳变，再线性映射到 0~1 交给主进程节拍引擎。
        analyser.getFloatFrequencyData(entry.freqFloat);
        bassDb = bandAverageDb(40, 180);
        midDb = bandAverageDb(180, 2000);
        highDb = bandAverageDb(2000, 10000);
        bass = normalizeDb(bassDb, -70);
        mid = normalizeDb(midDb, -75);
        high = normalizeDb(highDb, -80);
      } else {
        analyser.getByteFrequencyData(entry.freq);
        bassDb = bandAverageDb(40, 180);
        midDb = bandAverageDb(180, 2000);
        highDb = bandAverageDb(2000, 10000);
        bass = Math.min(1, (bassDb / 255) * 1.15);
        mid = Math.min(1, (midDb / 255) * 1.2);
        high = Math.min(1, (highDb / 255) * 1.3);
      }
      tap.lastBands = {
        bassDb: Number(bassDb.toFixed(1)),
        midDb: Number(midDb.toFixed(1)),
        highDb: Number(highDb.toFixed(1)),
      };
      let rms = 0;
      if (entry.time && typeof analyser.getFloatTimeDomainData === 'function') {
        try {
          analyser.getFloatTimeDomainData(entry.time);
          let sumSq = 0;
          for (let i = 0; i < entry.time.length; i += 1) {
            sumSq += entry.time[i] * entry.time[i];
          }
          rms = Math.sqrt(sumSq / entry.time.length);
        } catch {
          rms = 0;
        }
      }
      if (!Number.isFinite(rms)) rms = 0;
      if (!entry.time && entry.freqFloat) rms = Math.max(bass, mid) * 0.7;
      return {
        bass,
        mid,
        high,
        rms: Math.min(1, rms * 2.2),
        at: now,
      };
    }

    function sample() {
      if (disposed) return;
      const now = Date.now();
      tickCount += 1;
      let best = null;
      for (const analyser of [...analysers]) {
        if (!analysers.has(analyser)) continue;
        try {
          const frame = readAnalyser(analyser, now);
          if (!frame) continue;
          if (!best || frame.rms + frame.bass > best.rms + best.bass) best = frame;
        } catch (error) {
          tap.lastError = String((error && error.message) || error);
        }
      }
      if (analysers.size > 0) {
        // 原生播放图可用时绝不再保留兜底采样。
        if (fallbackEntries.size) releaseAllMediaFallback();
      } else {
        // 钩子安装晚于 Folia 建图时，周期性发现本页正在播放的 Folia <audio> 并兜底接管。
        if (now - fallbackScanAt >= 200) {
          fallbackScanAt = now;
          syncMediaFallback();
        }
        for (const entry of [...fallbackEntries.values()]) {
          if (!fallbackEntries.has(entry.audio)) continue;
          if (!isActiveMediaAudio(entry.audio) || (entry.track && entry.track.readyState === 'ended')) {
            releaseFallbackEntry(entry.audio);
            continue;
          }
          try {
            const frame = readAnalyser(entry.analyser, now);
            if (!frame) {
              releaseFallbackEntry(entry.audio);
              continue;
            }
            if (!best || frame.rms + frame.bass > best.rms + best.bass) best = frame;
          } catch (error) {
            tap.lastError = String((error && error.message) || error);
          }
        }
      }
      if (!best) best = { bass: 0, mid: 0, high: 0, rms: 0, at: now };
      tap.lastFrame = best;
      const energetic = best.rms > 0.015 || best.bass > 0.03 || best.mid > 0.06;
      if (energetic) {
        tap.frames += 1;
        lastSentZero = false;
      } else if (lastSentZero && tickCount % 10 !== 0) {
        // 静音时只以 2Hz 发送零帧，让主进程的 active/level 平滑回落后停止广播。
        return;
      }
      if (inFlight) return;
      inFlight = true;
      // 本地 IPC 正常在毫秒级返回；加超时保护，避免一次挂起后本会话节拍采样永久停摆。
      withTimeout(call('beat-frame', best), BEAT_FRAME_TIMEOUT_MS, 'beat-frame')
        .then((result) => {
          tap.sent += 1;
          if (result && result.beat) {
            tap.beats += 1;
            tap.lastBeatAt = Date.now();
          }
          if (!energetic) lastSentZero = true;
        })
        .catch((error) => {
          tap.lastError = String((error && error.message) || error);
        })
        .finally(() => {
          inFlight = false;
        });
    }

    const timer = setInterval(sample, 50);

    return () => {
      if (disposed) return;
      disposed = true;
      if (timer) clearInterval(timer);
      releaseAllMediaFallback();
      analysers.clear();
      syncTapStats();
      tap.hooked = false;
      try {
        if (typeof window.removeEventListener === 'function') {
          window.removeEventListener('pointerdown', resumeFallbackOnGesture, true);
          window.removeEventListener('keydown', resumeFallbackOnGesture, true);
        }
      } catch {
        // 忽略事件监听清理失败
      }
      try {
        if (proto.connect === patchedConnect) proto.connect = prevConnect;
      } catch {
        // 忽略恢复失败
      }
      if (hasPrevDisconnect) {
        try {
          if (proto.disconnect === patchedDisconnect) proto.disconnect = prevDisconnect;
        } catch {
          // 忽略恢复失败
        }
      }
      try {
        if (window.__foliaPetBeatTap === tap) delete window.__foliaPetBeatTap;
        delete window.__foliaPetBeatDebug;
      } catch {
        // 忽略
      }
    };
  }

  // 音频图钩子要尽早安装（在 Folia 建播放图之前），卸载时一并还原。
  try {
    const offBeatTap = installBeatTap();
    if (typeof offBeatTap === 'function') cleanups.push(offBeatTap);
  } catch (error) {
    log.warn('安装桌宠节拍采样钩子失败', error);
  }

  // 1. 尝试与主进程握手（主进程可能比渲染层稍晚准备好，失败不阻塞激活）
  try {
    const pong = await call('ping', { at: Date.now() });
    if (!pong || pong.ok !== true) log.warn('桌面宠物主进程握手返回异常', pong);
  } catch (error) {
    log.warn('桌面宠物主进程尚未就绪，稍后由用户操作时重试', error);
  }
  try {
    reportPlaylistCapability();
  } catch {
    // 实验接口探测失败不影响其它功能
  }

  // 2. 低频设置已统一收口到「桌宠设置中心」，Folia 设置页与设置同步链路均已移除。
  // 3. 监听主进程的播放控制、收藏 / 播放模式事件与歌单动作。
  if (folium.rpc && typeof folium.rpc.on === 'function') {
    try {
      const offPlayback = folium.rpc.on('pet-playback', (payload) => {
        const action = payload && typeof payload.action === 'string' ? payload.action : '';
        const seconds = payload && payload.seconds !== undefined ? payload.seconds : undefined;
        const value = payload && payload.value !== undefined ? payload.value : undefined;
        const muted = payload && payload.muted !== undefined ? payload.muted : undefined;
        const requestId = payload && payload.requestId !== undefined ? payload.requestId : undefined;
        const result = invokePlaybackAction(action, {
          silent: action === 'shuffle' || action === 'query' || action === 'loop-next' || action === 'volume',
          seconds,
          value,
          muted,
          requestId,
        });
        // 成功也回传：主进程据此同步收藏状态 / 进度条 / 播放模式；失败时回到主进程让悬浮控制条抖动提示。
        call('playback-action-result', {
          action,
          requestId,
          ok: result.ok,
          reason: result.reason || '',
          message: result.message || '',
          liked: result.liked,
          canLike: result.canLike,
          likeReady: result.likeReady,
          loopMode: result.loopMode,
          seconds: result.seconds,
          state: result.state,
          position: result.position,
          duration: result.duration,
          volume: result.volume,
          muted: result.muted,
          queue: result.queue,
        }).catch(() => {});
      });
      if (typeof offPlayback === 'function') cleanups.push(offPlayback);
    } catch (error) {
      log.warn('订阅播放控制事件失败', error);
    }
    try {
      if (folium.events && typeof folium.events.on === 'function') {
        // 用户在 Folia 自己的界面点收藏 / 取消收藏时同步给迷你播放器，避免两边状态不一致。
        const offLike = folium.events.on('playback.likeChanged', (event) => {
          const liked = Boolean(event && event.liked);
          call('playback-like-sync', { liked }).catch(() => {});
        });
        if (typeof offLike === 'function') cleanups.push(offLike);
        const offLoop = folium.events.on('playback.loopModeChanged', (event) => {
          const mode = event && typeof event.mode === 'string' ? event.mode : '';
          if (mode === 'off' || mode === 'all' || mode === 'one') {
            call('playback-loop-sync', { loopMode: mode }).catch(() => {});
          }
        });
        if (typeof offLoop === 'function') cleanups.push(offLoop);
        // 0.9.10：Folia 自身调节音量或队列变化时同步给迷你播放器。
        const offVolume = folium.events.on('playback.volumeChanged', (event) => {
          let state = readVolumeState(folium.playback);
          if (event && typeof event === 'object') {
            const volume = Number(event.volume);
            if (Number.isFinite(volume)) {
              state = {
                volume: Math.min(1, Math.max(0, volume)),
                muted: event.muted === undefined ? Boolean(state && state.muted) : event.muted === true,
              };
            }
          }
          if (state) call('playback-volume-sync', state).catch(() => {});
        });
        if (typeof offVolume === 'function') cleanups.push(offVolume);
        const offQueue = folium.events.on('playback.queueChanged', () => {
          const queue = readQueueSnapshot(folium.playback, 80);
          if (queue) call('playback-queue-sync', { queue }).catch(() => {});
        });
        if (typeof offQueue === 'function') cleanups.push(offQueue);
        for (const eventName of ['playback.songChanged', 'account.changed']) {
          const offProbe = folium.events.on(eventName, () => {
            probePlaylistCapability(false);
          });
          if (typeof offProbe === 'function') cleanups.push(offProbe);
        }
      }
    } catch (error) {
      log.warn('订阅收藏 / 播放模式变化事件失败', error);
    }
    // 0.9.7：主进程转发的歌单读取 / 加入歌单动作，结果统一通过 playlist-action-result 回传。
    try {
      const offPlaylist = folium.rpc.on('pet-playlists', (payload) => {
        const info = payload && typeof payload === 'object' ? payload : {};
        const action = String(info.action || '');
        const requestId = info.requestId;
        const reply = (result) => {
          call('playlist-action-result', result).catch(() => {});
        };
        if (action === 'list') {
          const capability = probePlaylistCapability(false);
          if (!capability.available) {
            reply({ ok: false, action: 'list', requestId, reason: capability.reason || 'unsupported' });
            return;
          }
          listNeteasePlaylists(requestId).then(reply);
          return;
        }
        if (action === 'add') {
          const capability = probePlaylistCapability(false);
          if (!capability.available) {
            reply({ ok: false, action: 'add', requestId, reason: capability.reason || 'unsupported' });
            return;
          }
          addNeteasePlaylistSong({
            requestId,
            playlistId: info.playlistId,
            songId: info.songId,
            playlistName: info.playlistName,
          }).then(reply);
          return;
        }
        reply({ ok: false, action, requestId, reason: 'unsupported' });
      });
      if (typeof offPlaylist === 'function') cleanups.push(offPlaylist);
    } catch (error) {
      log.warn('订阅歌单操作失败', error);
    }
    // 0.9.10：主进程转发的播放队列读取 / 点歌动作，结果通过 queue-action-result 回传。
    try {
      const offQueueAction = folium.rpc.on('pet-queue', async (payload) => {
        const info = payload && typeof payload === 'object' ? payload : {};
        const action = String(info.action || '');
        const requestId = info.requestId;
        const reply = (result) => {
          call('queue-action-result', { action, requestId, ...result }).catch(() => {});
        };
        if (action === 'list') {
          const queue = readQueueSnapshot(folium.playback, 80);
          if (!queue) {
            reply({ ok: false, reason: 'unavailable' });
            return;
          }
          reply({ ok: true, queue });
          return;
        }
        if (action === 'play') {
          const playback = folium.playback;
          if (!playback || typeof playback.playQueueItem !== 'function') {
            reply({ ok: false, reason: 'unavailable' });
            return;
          }
          const index = Number(info.index);
          if (!Number.isInteger(index) || index < 0) {
            reply({ ok: false, reason: 'invalid-index' });
            return;
          }
          // Folia 的 playQueueItem(index, expectedRef?) 第二个参数是「预期歌曲 ref」而非队列 version；
          // 传队列 version 会被宿主校验为不匹配并返回 false，因此这里只传 index。
          // 队列模式/下标合法性先由 getQueue 快照判断，便于区分真正原因。
          const before = readQueueSnapshot(playback, 1);
          if (before && before.kind === 'stage') {
            reply({ ok: false, reason: 'stage' });
            return;
          }
          if (before && before.kind !== 'fm' && before.length > 0 && index >= before.length) {
            reply({ ok: false, reason: 'queue-changed' });
            return;
          }
          try {
            const played = await playback.playQueueItem(index);
            if (!played) {
              reply({ ok: false, reason: 'queue-changed' });
              return;
            }
            reply({ ok: true, index });
          } catch (error) {
            log.warn('切换播放队列歌曲失败', error);
            reply({
              ok: false,
              reason: 'failed',
              message: error && error.message ? String(error.message).slice(0, 120) : '',
            });
          }
          return;
        }
        reply({ ok: false, reason: 'unsupported' });
      });
      if (typeof offQueueAction === 'function') cleanups.push(offQueueAction);
    } catch (error) {
      log.warn('订阅播放队列操作失败', error);
    }
  }

  // 4. 命令面板
  const commands = [
    {
      id: 'pet-toggle-visible',
      label: LOCALE('桌宠：显示 / 隐藏', 'Pet: show / hide'),
      description: LOCALE('显示或隐藏桌面上的宠物窗口。', 'Show or hide the desktop pet window.'),
      keywords: ['桌宠', '宠物', '显示', '隐藏', 'pet', 'visible'],
      run: async () => {
        const result = await call('pet-command', 'toggle-visible');
        toast(result && result.visible ? '桌宠已显示' : '桌宠已隐藏');
        return result;
      },
    },
    {
      id: 'pet-toggle-lock',
      label: LOCALE('桌宠：切换鼠标穿透', 'Pet: toggle click-through'),
      description: LOCALE('开启后点击会穿过桌宠，适合全屏看歌词或打游戏。', 'Let mouse clicks pass through the pet.'),
      keywords: ['桌宠', '穿透', '锁定', '鼠标', 'pet', 'lock', 'through'],
      run: async () => {
        const result = await call('pet-command', 'toggle-lock');
        toast(result && result.locked ? '桌宠已开启鼠标穿透' : '桌宠已关闭鼠标穿透');
        return result;
      },
    },
    {
      id: 'pet-toggle-bubble',
      label: LOCALE('桌宠：切换歌词气泡', 'Pet: toggle lyrics bubble'),
      description: LOCALE('开启或关闭桌宠头顶的歌词气泡。', 'Turn the lyrics bubble above the pet on or off.'),
      keywords: ['桌宠', '歌词', '气泡', '歌词气泡', 'pet', 'lyric', 'bubble'],
      run: async () => {
        const result = await call('pet-command', 'toggle-bubble');
        toast(result && result.lyricBubble ? '已开启歌词气泡' : '已关闭歌词气泡');
        return result;
      },
    },
    {
      id: 'pet-playback-previous',
      label: LOCALE('桌宠：上一曲', 'Pet: previous track'),
      description: LOCALE('控制 Folia 播放队列的上一曲。', 'Play the previous track in Folia.'),
      keywords: ['桌宠', '音乐', '播放', '上一曲', '上一首', 'pet', 'music', 'previous', 'track'],
      run: async () => {
        const result = invokePlaybackAction('previous');
        if (result.ok) toast('上一曲');
        return result;
      },
    },
    {
      id: 'pet-playback-toggle',
      label: LOCALE('桌宠：播放 / 暂停', 'Pet: play / pause'),
      description: LOCALE('切换 Folia 当前歌曲的播放与暂停。', 'Toggle play / pause in Folia.'),
      keywords: ['桌宠', '音乐', '播放', '暂停', '继续', 'pet', 'music', 'play', 'pause', 'toggle'],
      run: async () => {
        const result = invokePlaybackAction('toggle');
        if (result.ok) toast('已切换播放 / 暂停');
        return result;
      },
    },
    {
      id: 'pet-playback-next',
      label: LOCALE('桌宠：下一曲', 'Pet: next track'),
      description: LOCALE('控制 Folia 播放队列的下一曲。', 'Play the next track in Folia.'),
      keywords: ['桌宠', '音乐', '播放', '下一曲', '下一首', 'pet', 'music', 'next', 'track'],
      run: async () => {
        const result = invokePlaybackAction('next');
        if (result.ok) toast('下一曲');
        return result;
      },
    },
    {
      id: 'pet-playback-shuffle',
      label: LOCALE('桌宠：打乱队列', 'Pet: shuffle queue'),
      description: LOCALE('打乱 Folia 当前的播放队列；无法打乱时会提示原因。', 'Shuffle the current Folia play queue.'),
      keywords: ['桌宠', '音乐', '播放', '打乱', '随机', '队列', 'pet', 'music', 'shuffle', 'queue'],
      run: async () => invokePlaybackAction('shuffle'),
    },
    {
      id: 'pet-playback-loop',
      label: LOCALE('桌宠：切换播放模式', 'Pet: cycle play mode'),
      description: LOCALE(
        '在顺序播放、列表循环、单曲循环之间切换 Folia 的播放模式。',
        'Cycle Folia playback mode between sequential, repeat all and repeat one.',
      ),
      keywords: ['桌宠', '音乐', '播放', '模式', '循环', '单曲', '列表', '顺序', 'pet', 'music', 'loop', 'repeat'],
      run: async () => {
        const result = invokePlaybackAction('loop-next');
        if (result.ok && result.message) toast(result.message);
        return result;
      },
    },
    {
      id: 'pet-toggle-mood',
      label: LOCALE('桌宠：切换歌曲氛围联动', 'Pet: toggle song mood atmosphere'),
      description: LOCALE('开启或关闭跟随歌曲氛围变化的光晕、粒子与律动微调。', 'Turn the song mood glow, particles and motion bias on or off.'),
      keywords: ['桌宠', '氛围', '光效', '情绪', '歌曲', 'pet', 'mood', 'atmosphere', 'glow'],
      run: async () => {
        const result = await call('pet-command', 'toggle-mood');
        toast(result && result.moodLink ? '已开启歌曲氛围联动' : '已关闭歌曲氛围联动');
        return result;
      },
    },
    {
      id: 'pet-toggle-beat',
      label: LOCALE('桌宠：切换节拍律动', 'Pet: toggle beat-reactive motion'),
      description: LOCALE(
        '开启或关闭跟随 Folia 播放音频的节拍律动（仅分析播放音频，不使用麦克风）。',
        'Turn beat-reactive motion from Folia playback audio on or off (no microphone).',
      ),
      keywords: ['桌宠', '节拍', '律动', '音乐', '摇摆', 'pet', 'beat', 'rhythm'],
      run: async () => {
        const result = await call('pet-command', 'toggle-beat');
        toast(
          result && result.beatReactive
            ? `已开启节拍律动（强度 ${result.beatIntensity}）`
            : '已关闭节拍律动',
        );
        return result;
      },
    },
    {
      id: 'pet-toggle-autonomy',
      label: LOCALE('桌宠：切换自主行为', 'Pet: toggle autonomous actions'),
      description: LOCALE('开启或关闭噜噜在待机和听歌时自己活动（张望、伸懒腰、打哈欠、挠头、小跳等）。', 'Turn Lulu autonomous actions on or off while idle or listening.'),
      keywords: ['桌宠', '噜噜', '自主', '行为', '动作', 'pet', 'lulu', 'autonomy'],
      run: async () => {
        const result = await call('pet-command', 'toggle-autonomy');
        toast(result && result.autonomousBehavior ? '已开启桌宠自主行为' : '已关闭桌宠自主行为');
        return result;
      },
    },
    {
      id: 'pet-toggle-autobubble',
      label: LOCALE('桌宠：切换偶尔冒泡', 'Pet: toggle occasional bubbles'),
      description: LOCALE('开启或关闭噜噜自主行为时偶尔冒出的短句气泡。', 'Turn the pet’s occasional short bubbles on or off.'),
      keywords: ['桌宠', '噜噜', '冒泡', '气泡', 'pet', 'lulu', 'bubble'],
      run: async () => {
        const result = await call('pet-command', 'toggle-autobubble');
        toast(result && result.autonomousBubble ? '已开启桌宠偶尔冒泡' : '已关闭桌宠偶尔冒泡');
        return result;
      },
    },
    {
      id: 'pet-toggle-roam',
      label: LOCALE('桌宠：切换桌面散步', 'Pet: toggle desktop stroll'),
      description: LOCALE('开启或关闭固定节拍的桌面散步：走动或小跑，听歌、暂停时也会触发。', 'Turn the fixed-rhythm desktop stroll on or off; the pet walks or jogs even while music is playing or paused.'),
      keywords: ['桌宠', '散步', '溜达', '移动', 'pet', 'roam', 'walk'],
      run: async () => {
        const result = await call('pet-command', 'toggle-roam');
        toast(result && result.desktopRoam ? '已开启桌面散步' : '已关闭桌面散步');
        return result;
      },
    },
    {
      id: 'pet-switch-skin',
      label: LOCALE('桌宠：切换下一个形象', 'Pet: switch to next skin'),
      description: LOCALE('依次切换内置与自定义形象；自定义形象可在「桌宠设置中心 → 形象管理」中导入。', 'Cycle through built-in and custom skins; import new ones in the Skin Management tab of the Desktop Pet Settings Center.'),
      keywords: ['桌宠', '形象', '皮肤', '噜噜', '自定义', 'pet', 'skin', 'next'],
      run: async () => {
        const result = await call('pet-command', 'next-skin');
        const label = result && result.skinLabel ? result.skinLabel : '';
        toast(label ? `已切换为「${label}」` : '已切换形象');
        return result;
      },
    },
    {
      id: 'pet-open-settings',
      label: LOCALE('桌宠：打开桌宠设置中心', 'Pet: open settings center'),
      description: LOCALE(
        '打开独立的「桌宠设置中心」窗口，在「桌宠设置」标签页集中调整显示、歌词、换装、行为与互动，也可切换到「形象管理」标签页。',
        'Open the standalone Desktop Pet Settings Center with Pet Settings and Skin Management tabs.',
      ),
      keywords: ['桌宠', '设置', '设置中心', '歌词', '换装', '互动', 'pet', 'settings', 'center'],
      run: async () => {
        const result = await call('pet-command', 'manage-settings');
        toast('已打开桌宠设置中心');
        return result;
      },
    },
    {
      id: 'pet-manage-skins',
      label: LOCALE('桌宠：打开形象管理', 'Pet: manage custom skins'),
      description: LOCALE(
        '打开桌宠设置中心的「形象管理」标签页：导入 PNG / GIF / APNG / WebP / JPEG，单图使用或按待机/听歌/休息/开心替换，也可以改名、复制或删除自定义形象。',
        'Open the Skin Management tab in the Desktop Pet Settings Center: import PNG/GIF/APNG/WebP/JPEG, use a single image or replace each state, and rename, duplicate or delete custom skins.',
      ),
      keywords: ['桌宠', '形象', '皮肤', '自定义', '导入', '图片', 'gif', 'webp', '管理', 'pet', 'skin', 'manager'],
      run: async () => {
        const result = await call('pet-command', 'manage-skins');
        toast('已打开形象管理');
        return result;
      },
    },
    {
      id: 'pet-listening-report',
      label: LOCALE('桌宠：听歌陪伴周报', 'Pet: listening companion weekly report'),
      description: LOCALE(
        '打开桌宠设置中心的「听歌陪伴」标签页：查看今天、本周与累计听歌时长、常听歌曲和歌手、最活跃时段，并导出周报 PNG。所有统计只保存在本机。',
        'Open the Listening Companion tab: view today/week/all-time listening time, top songs and artists, peak hour, and export a weekly report PNG. Everything stays local.',
      ),
      keywords: ['桌宠', '听歌', '陪伴', '周报', '统计', '时长', '歌单', '导出', 'png', 'pet', 'listening', 'report'],
      run: async () => {
        const result = await call('pet-command', 'manage-listening');
        toast('已打开听歌陪伴周报');
        return result;
      },
    },
    {
      id: 'pet-toggle-rest',
      label: LOCALE('桌宠：陪我歇会儿 / 结束歇息', 'Pet: rest together / end rest'),
      description: LOCALE('让桌宠滑到屏幕右下角打盹（显示 Z），再次执行结束歇息。', 'Let the pet doze in the bottom-right corner, or end the rest.'),
      keywords: ['桌宠', '歇息', '休息', '打盹', '陪我', 'pet', 'rest', 'nap'],
      run: async () => {
        const result = await call('pet-command', 'toggle-rest');
        toast(result && result.resting ? '好呀，陪你歇会儿' : '歇息结束');
        return result;
      },
    },
    {
      id: 'pet-random-emote',
      label: LOCALE('桌宠：随机表情动作', 'Pet: random emote'),
      description: LOCALE('让桌宠立刻做一个随机动作或表情彩蛋。', 'Trigger a random pet action or emote.'),
      keywords: ['桌宠', '随机', '动作', '表情', '彩蛋', 'pet', 'random', 'emote'],
      run: async () => {
        const result = await call('pet-command', 'random-emote');
        return result;
      },
    },
    {
      id: 'pet-reset-position',
      label: LOCALE('桌宠：重置位置', 'Pet: reset position'),
      description: LOCALE('把桌宠收回主屏幕右下角并恢复显示。', 'Move the pet back to the bottom-right corner.'),
      keywords: ['桌宠', '位置', '重置', '回家', 'pet', 'reset', 'position'],
      run: async () => {
        const result = await call('pet-command', 'reset-position');
        toast('桌宠已回到右下角');
        return result;
      },
    },
    {
      id: 'pet-open-folia',
      label: LOCALE('桌宠：打开 Folia 主窗口', 'Pet: open Folia window'),
      description: LOCALE('从桌宠唤起 Folia 主窗口。', 'Bring the Folia main window to the front.'),
      keywords: ['桌宠', '打开', 'Folia', '窗口', 'pet', 'open'],
      run: async () => {
        const result = await call('pet-command', 'open-folia');
        toast('已切换到 Folia');
        return result;
      },
    },
  ];

  for (const command of commands) {
    try {
      folium.registries.commands.register({ ...command, globalShortcut: true });
    } catch (error) {
      log.warn('注册桌宠命令失败', command.id, error);
    }
  }

  // 6. 卸载清理
  const cleanup = () => {
    clearPlaylistProbeTimer();
    for (const off of cleanups.splice(0)) {
      try {
        if (typeof off === 'function') off();
      } catch {
        // 忽略清理失败
      }
    }
  };
  if (typeof folium.onDispose === 'function') {
    try {
      folium.onDispose(cleanup);
    } catch {
      // 忽略
    }
  }
}