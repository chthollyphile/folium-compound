'use strict';

// 桌面宠物主进程 · 歌曲封面同步模块（迷你播放器 + 3D 噜噜黑胶共用同一份本地缓存）。
// 从 main.cjs 拆出：只依赖注入的窗口 / IPC 能力，不直接持有 Electron 对象，便于单测回归。

const { summarizeSnapshot } = require('../lib/state.cjs');

const PLAYBACK_COVER_RETRY_MS = 60000;

function createCoverSync(deps = {}) {
  const {
    isDisposed = () => false,
    getService = () => null,
    getLastSnapshot = () => null,
    fileLog = () => {},
    canPushControls = () => false,
    sendControlsCover = () => {},
    canPushPet = () => false,
    sendPetCover = () => {},
    onCoverReady = () => {},
  } = deps;

  let playbackCoverSeq = 0;
  let playbackControlsCoverLastSentRev = -1;
  let petPlaybackCoverLastSentKey = '';
  let playbackControlsCover = {
    songKey: '',
    cacheKey: '',
    dataUrl: '',
    rev: 0,
    pendingCacheKey: '',
    failedCacheKey: '',
    failedAt: 0,
  };

  function summaryOf(snapshot) {
    return snapshot && typeof snapshot === 'object' ? snapshot : summarizeSnapshot(null);
  }

  function songKeyOfSnapshot(snapshot) {
    const summary = summaryOf(snapshot);
    const song = String(summary.song || '');
    const artist = String(summary.artist || '');
    return song ? `${song}\u0000${artist}` : '';
  }

  function coverSongKeyOfSnapshot(snapshot) {
    const summary = summaryOf(snapshot);
    if (!summary.song && !summary.songId) return '';
    return `${songKeyOfSnapshot(summary)}\u0000${String(summary.source || '')}\u0000${String(summary.songId || '')}`;
  }

  function resetPlaybackCover(songKey = '') {
    playbackCoverSeq += 1;
    playbackControlsCover = {
      songKey: String(songKey || ''),
      cacheKey: '',
      dataUrl: '',
      rev: playbackControlsCover.rev + 1,
      pendingCacheKey: '',
      failedCacheKey: '',
      failedAt: 0,
    };
  }

  // 封面独立于播放状态：切歌时立即清空旧封面并尝试读缓存 / 拉取；失败冷却 60 秒后再试。
  function ensurePlaybackCoverForSnapshot(snapshot) {
    const summary = summaryOf(snapshot);
    const songKey = coverSongKeyOfSnapshot(summary);
    if (playbackControlsCover.songKey !== songKey) resetPlaybackCover(songKey);
    const coverArtService = getService();
    if (!songKey || !coverArtService) return;
    const info = coverArtService.describe(summary);
    if (!info.cacheKey || info.fetchKind === 'none' || info.fetchKind === 'unsupported') return;
    if (playbackControlsCover.cacheKey === info.cacheKey && playbackControlsCover.dataUrl) return;
    if (playbackControlsCover.pendingCacheKey === info.cacheKey) return;
    const now = Date.now();
    if (
      playbackControlsCover.failedCacheKey === info.cacheKey &&
      now - playbackControlsCover.failedAt < PLAYBACK_COVER_RETRY_MS
    ) {
      return;
    }
    const cached = coverArtService.getCached(summary);
    if (cached) {
      playbackCoverSeq += 1;
      playbackControlsCover = {
        ...playbackControlsCover,
        songKey,
        cacheKey: info.cacheKey,
        dataUrl: cached,
        rev: playbackControlsCover.rev + 1,
        pendingCacheKey: '',
        failedCacheKey: '',
        failedAt: 0,
      };
      return;
    }
    const seq = ++playbackCoverSeq;
    playbackControlsCover.pendingCacheKey = info.cacheKey;
    coverArtService
      .resolve(summary)
      .then((result) => {
        if (isDisposed() || seq !== playbackCoverSeq) return;
        const currentSnapshot = getLastSnapshot() || summarizeSnapshot(null);
        if (coverSongKeyOfSnapshot(currentSnapshot) !== songKey) return;
        if (!result || !result.dataUrl) {
          playbackControlsCover = {
            ...playbackControlsCover,
            pendingCacheKey: '',
            failedCacheKey: info.cacheKey,
            failedAt: Date.now(),
          };
          return;
        }
        playbackControlsCover = {
          songKey,
          cacheKey: result.cacheKey,
          dataUrl: result.dataUrl,
          rev: playbackControlsCover.rev + 1,
          pendingCacheKey: '',
          failedCacheKey: '',
          failedAt: 0,
        };
        fileLog(`cover ready key=${result.cacheKey} fromCache=${Boolean(result.fromCache)} bytes=${result.dataUrl.length}`);
        const currentSummary = getLastSnapshot() || currentSnapshot;
        pushPlaybackControlsCover(currentSummary);
        pushPlaybackCoverToPet(currentSummary);
        onCoverReady(currentSummary);
      })
      .catch((error) => {
        if (seq !== playbackCoverSeq) return;
        playbackControlsCover = {
          ...playbackControlsCover,
          pendingCacheKey: '',
          failedCacheKey: info.cacheKey,
          failedAt: Date.now(),
        };
        fileLog(`cover failed key=${info.cacheKey} error=${String((error && error.message) || error).slice(0, 160)}`);
      });
  }

  function pushPlaybackControlsCover(snapshot) {
    if (!canPushControls()) return;
    const summary = summaryOf(snapshot);
    const belongs = Boolean(coverSongKeyOfSnapshot(summary)) && playbackControlsCover.songKey === coverSongKeyOfSnapshot(summary);
    const payload = {
      rev: belongs ? playbackControlsCover.rev : 0,
      cacheKey: belongs ? playbackControlsCover.cacheKey : '',
      cover: belongs ? playbackControlsCover.dataUrl : '',
    };
    if (payload.rev === playbackControlsCoverLastSentRev) return;
    playbackControlsCoverLastSentRev = payload.rev;
    sendControlsCover(payload);
  }

  function buildPetCoverPayload(snapshot) {
    const summary = summaryOf(snapshot);
    const songKey = coverSongKeyOfSnapshot(summary);
    const belongs = Boolean(songKey) && playbackControlsCover.songKey === songKey;
    return {
      rev: belongs ? playbackControlsCover.rev : 0,
      songKey: belongs ? playbackControlsCover.songKey : '',
      cover: belongs ? playbackControlsCover.dataUrl : '',
    };
  }

  function pushPlaybackCoverToPet(snapshot) {
    if (!canPushPet()) return;
    const payload = buildPetCoverPayload(snapshot);
    const key = `${payload.rev}|${payload.songKey}|${payload.cover.length}`;
    if (key === petPlaybackCoverLastSentKey) return;
    petPlaybackCoverLastSentKey = key;
    sendPetCover(payload);
  }

  // 同一份封面缓存同时服务迷你播放器与 3D 噜噜：不新增网络请求，切歌先推空封面占位。
  function syncPlaybackCover(snapshot) {
    if (isDisposed()) return;
    ensurePlaybackCoverForSnapshot(snapshot);
    pushPlaybackControlsCover(snapshot);
    pushPlaybackCoverToPet(snapshot);
  }

  function resetPlaybackControlsCoverDedupe() {
    playbackControlsCoverLastSentRev = -1;
  }

  function resetPetCoverDedupe() {
    petPlaybackCoverLastSentKey = '';
  }

  function getState() {
    return { ...playbackControlsCover };
  }

  return {
    songKeyOfSnapshot,
    coverSongKeyOfSnapshot,
    resetPlaybackCover,
    ensurePlaybackCoverForSnapshot,
    pushPlaybackControlsCover,
    buildPetCoverPayload,
    pushPlaybackCoverToPet,
    syncPlaybackCover,
    resetPlaybackControlsCoverDedupe,
    resetPetCoverDedupe,
    getState,
  };
}

module.exports = {
  PLAYBACK_COVER_RETRY_MS,
  createCoverSync,
};