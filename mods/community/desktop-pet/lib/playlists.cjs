'use strict';

// 桌面宠物 · 迷你播放器「收藏到歌单」：纯数据解析、筛选、歌曲资格与错误文案。
// 只操作 Folia 网易云内置音源通过 platform.raw 开放的用户歌单接口。

const NETEASE_SOURCE = 'netease';
const PLAYLIST_CACHE_TTL_MS = 60 * 1000;
const PLAYLIST_PAGE_LIMIT = 100;
const PLAYLIST_MAX_PAGES = 5;
const LIST_TIMEOUT_MS = 20 * 1000;
const ADD_TIMEOUT_MS = 15 * 1000;
const DIGITS = /^\d{1,20}$/;

function normalizeId(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value <= 0) return '';
    return String(value);
  }
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!DIGITS.test(text)) return '';
  const canonical = text.replace(/^0+(?=\d)/, '');
  return /^0+$/.test(canonical) ? '' : canonical;
}

function normalizeTrackCount(value) {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

function normalizePlaylistName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, 80);
}

function playlistItemsOf(input) {
  if (Array.isArray(input)) return input;
  if (!input || typeof input !== 'object') return [];
  const body = input.body && typeof input.body === 'object' ? input.body : input;
  if (Array.isArray(body)) return body;
  if (Array.isArray(body.playlist)) return body.playlist;
  return [];
}

// 仅保留当前账号自己创建的歌单：
// - 收藏/订阅来的歌单（subscribed === true）不写入；
// - 「我喜欢的音乐」（specialType === 5）由红心按钮负责，排除；
// - 歌单归属与创建者不一致的条目丢弃。
function normalizeUserPlaylists(input) {
  const items = playlistItemsOf(input);
  const result = [];
  const seen = new Set();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    if (item.subscribed === true) continue;
    if (Number(item.specialType) === 5) continue;
    const id = normalizeId(item.id ?? item.playlistId);
    if (!id || seen.has(id)) continue;
    const name = normalizePlaylistName(item.name);
    if (!name) continue;
    const creatorId = item.creator && typeof item.creator === 'object' ? item.creator.userId : undefined;
    const ownerId = item.userId;
    if (
      creatorId !== undefined &&
      creatorId !== null &&
      ownerId !== undefined &&
      ownerId !== null &&
      String(creatorId) !== String(ownerId)
    ) {
      continue;
    }
    seen.add(id);
    result.push({
      id,
      name,
      trackCount: normalizeTrackCount(item.trackCount ?? item.track_count),
    });
  }
  return result;
}

function isNeteaseSource(source) {
  return String(source || '').trim().toLowerCase() === NETEASE_SOURCE;
}

function isNeteaseSong(summary) {
  if (!summary || typeof summary !== 'object') return false;
  return isNeteaseSource(summary.source) && Boolean(normalizeId(summary.songId));
}

function canAddSummaryToPlaylist(summary) {
  if (!summary || typeof summary !== 'object') return false;
  if (summary.state === 'stopped') return false;
  return isNeteaseSong(summary);
}

function playlistSongRef(summary) {
  if (!canAddSummaryToPlaylist(summary)) return null;
  const songId = normalizeId(summary.songId);
  const source = NETEASE_SOURCE;
  const song = String(summary.song || '').trim();
  const artist = String(summary.artist || '').trim();
  return {
    key: `${song}\u0000${artist}\u0000${source}\u0000${songId}`,
    source,
    songId,
    song,
    artist,
  };
}

function playlistMatchesSummary(songRef, summary) {
  if (!songRef || !summary) return false;
  return songRef.key === `${String(summary.song || '').trim()}\u0000${String(summary.artist || '').trim()}\u0000${NETEASE_SOURCE}\u0000${normalizeId(summary.songId)}`;
}

function isPlaylistCacheFresh(cache, now = Date.now(), ttl = PLAYLIST_CACHE_TTL_MS) {
  if (!cache || !Array.isArray(cache.playlists)) return false;
  const fetchedAt = Number(cache.fetchedAt) || 0;
  if (fetchedAt <= 0) return false;
  return now >= fetchedAt && now - fetchedAt < ttl;
}

function createPlaylistCacheEntry(accountKey, playlists, now = Date.now()) {
  return {
    accountKey: accountKey === null || accountKey === undefined ? null : String(accountKey),
    fetchedAt: now,
    playlists: normalizeUserPlaylists(playlists),
  };
}

function mapPlaylistFailure(failure) {
  const raw =
    failure && typeof failure === 'object'
      ? failure.reason ?? failure.code ?? failure.message ?? ''
      : failure ?? '';
  const reason = String(raw).trim().toLowerCase();
  const numericCode = Number(
    failure && typeof failure === 'object'
      ? failure.remoteCode ?? failure.bodyCode ?? NaN
      : /^\d+$/.test(reason)
        ? reason
        : NaN,
  );
  if (reason === 'not-signed-in' || reason === 'auth-required' || numericCode === 301 || numericCode === 401) {
    return '请先在 Folia 登录网易云音乐后重试';
  }
  if (reason === 'session-expired' || reason === 'account-changed') {
    return '网易云登录状态已变化，请重新登录 Folia 后再试';
  }
  if (reason.startsWith('permission-denied') || reason === 'experimental-not-declared') {
    return '未获授权访问网易云歌单，请在 Folia 中重新启用桌宠模组';
  }
  if (reason === 'source-unavailable' || reason === 'source-not-ready') {
    return '网易云音源未就绪，请确认已在 Folia 启用网易云音源模组并登录后重试';
  }
  if (reason === 'unsupported' || reason === 'endpoint-denied' || reason.startsWith('invalid-params')) {
    return '当前 Folia 版本暂不支持歌单操作';
  }
  if (reason === 'vip-required' || numericCode === 403) {
    return '当前网易云账号暂时无法使用歌单操作';
  }
  if (reason === 'rate-limited' || numericCode === 405 || numericCode === 429) {
    return '网易云请求过于频繁，请稍后再试';
  }
  if (
    reason === 'network' ||
    reason === 'timeout' ||
    reason === 'aborted' ||
    reason === 'fetch-failed' ||
    reason === 'unavailable'
  ) {
    return '网络异常，请检查网络后重试';
  }
  return '歌单操作失败，请稍后重试';
}

function playlistAddedMessage(name) {
  const safe = normalizePlaylistName(name) || '歌单';
  return `已收藏到「${safe}」`;
}

function playlistDuplicateMessage(name) {
  const safe = normalizePlaylistName(name) || '歌单';
  return `这首歌已经在「${safe}」里了`;
}

module.exports = {
  PLAYLIST_CACHE_TTL_MS,
  PLAYLIST_PAGE_LIMIT,
  PLAYLIST_MAX_PAGES,
  LIST_TIMEOUT_MS,
  ADD_TIMEOUT_MS,
  normalizeId,
  normalizeTrackCount,
  normalizePlaylistName,
  normalizeUserPlaylists,
  isNeteaseSource,
  isNeteaseSong,
  canAddSummaryToPlaylist,
  playlistSongRef,
  playlistMatchesSummary,
  isPlaylistCacheFresh,
  createPlaylistCacheEntry,
  mapPlaylistFailure,
  playlistAddedMessage,
  playlistDuplicateMessage,
};