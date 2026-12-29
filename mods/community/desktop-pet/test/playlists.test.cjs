'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const playlists = require(path.join(root, 'lib/playlists.cjs'));

test('normalizeId 只接受正整数或纯数字文本，拒绝小数、负数、0 与超长值', () => {
  assert.equal(playlists.normalizeId(123), '123');
  assert.equal(playlists.normalizeId(' 0042 '), '42');
  assert.equal(playlists.normalizeId('0'), '');
  assert.equal(playlists.normalizeId('000'), '');
  assert.equal(playlists.normalizeId(0), '');
  assert.equal(playlists.normalizeId(-1), '');
  assert.equal(playlists.normalizeId(1.5), '');
  assert.equal(playlists.normalizeId('12a'), '');
  assert.equal(playlists.normalizeId('1'.repeat(21)), '');
  assert.equal(playlists.normalizeId(null), '');
  assert.equal(playlists.normalizeId({}), '');
});

test('normalizeTrackCount 与 normalizePlaylistName 安全归一化', () => {
  assert.equal(playlists.normalizeTrackCount('128'), 128);
  assert.equal(playlists.normalizeTrackCount(3.9), 3);
  assert.equal(playlists.normalizeTrackCount(-5), 0);
  assert.equal(playlists.normalizeTrackCount('abc'), 0);

  assert.equal(playlists.normalizePlaylistName('  我的   歌单\n'), '我的 歌单');
  assert.equal(playlists.normalizePlaylistName(null), '');
  assert.equal(playlists.normalizePlaylistName('长'.repeat(100)).length, 80);
});

test('normalizeUserPlaylists 仅保留自己创建的歌单，排除订阅歌单与「我喜欢的音乐」', () => {
  const raw = {
    code: 200,
    more: false,
    playlist: [
      { id: 101, name: '我喜欢的音乐', trackCount: 20, specialType: 5, subscribed: false, userId: 9, creator: { userId: 9 } },
      { id: 102, name: ' 跑步  歌单 ', trackCount: '12', subscribed: false, userId: 9, creator: { userId: 9 } },
      { id: 103, name: '订阅来的', subscribed: true, userId: 8, creator: { userId: 8 } },
      { id: 104, name: '归属不一致', subscribed: false, userId: 9, creator: { userId: 8 } },
      { id: 102, name: '重复条目', subscribed: false, userId: 9, creator: { userId: 9 } },
      { id: '105', name: '只有 userId', subscribed: false, userId: 9 },
      { id: 106, name: '   ', subscribed: false, userId: 9 },
      { id: 'bad', name: '坏 ID' },
      null,
      { id: 107, name: '无 userId 但有 creator', subscribed: false, creator: { userId: 9 } },
      { playlistId: 108, name: 'playlistId 字段', subscribed: false },
    ],
  };
  const list = playlists.normalizeUserPlaylists(raw);
  assert.deepEqual(
    list.map((item) => [item.id, item.name, item.trackCount]),
    [
      ['102', '跑步 歌单', 12],
      ['105', '只有 userId', 0],
      ['107', '无 userId 但有 creator', 0],
      ['108', 'playlistId 字段', 0],
    ],
  );

  // 支持多种响应包装形态
  assert.equal(playlists.normalizeUserPlaylists([{ id: 1, name: '直接数组' }]).length, 1);
  assert.equal(playlists.normalizeUserPlaylists({ body: { playlist: [{ id: 2, name: '嵌套 body' }] } }).length, 1);
  assert.deepEqual(playlists.normalizeUserPlaylists(null), []);
});

test('歌曲资格：仅播放中的网易云歌曲可收藏到歌单', () => {
  const summary = { state: 'playing', source: 'netease', songId: 123, song: '晴天', artist: '周杰伦' };
  assert.equal(playlists.isNeteaseSource('NetEase'), true);
  assert.equal(playlists.isNeteaseSource('qq'), false);
  assert.equal(playlists.isNeteaseSong(summary), true);
  assert.equal(playlists.canAddSummaryToPlaylist(summary), true);
  assert.equal(playlists.canAddSummaryToPlaylist({ ...summary, state: 'stopped' }), false);
  assert.equal(playlists.canAddSummaryToPlaylist({ ...summary, source: 'qq' }), false);
  assert.equal(playlists.canAddSummaryToPlaylist({ ...summary, songId: '' }), false);
  assert.equal(playlists.canAddSummaryToPlaylist(null), false);

  const ref = playlists.playlistSongRef(summary);
  assert.deepEqual(
    { source: ref.source, songId: ref.songId, song: ref.song, artist: ref.artist },
    { source: 'netease', songId: '123', song: '晴天', artist: '周杰伦' },
  );
  assert.equal(playlists.playlistMatchesSummary(ref, { ...summary, songId: '123' }), true);
  assert.equal(playlists.playlistMatchesSummary(ref, { ...summary, songId: '456' }), false);
  assert.equal(playlists.playlistMatchesSummary(ref, { ...summary, artist: '别人' }), false);
  assert.equal(playlists.playlistSongRef({ ...summary, state: 'stopped' }), null);
});

test('歌单缓存 60 秒内新鲜，过期、空数据或伪造时间戳均判定失效', () => {
  const now = 1_000_000;
  const entry = playlists.createPlaylistCacheEntry('acct-1', [{ id: 11, name: '通勤' }], now);
  assert.equal(entry.accountKey, 'acct-1');
  assert.equal(entry.fetchedAt, now);
  assert.deepEqual(entry.playlists, [{ id: '11', name: '通勤', trackCount: 0 }]);

  assert.equal(playlists.isPlaylistCacheFresh(entry, now + 1), true);
  assert.equal(playlists.isPlaylistCacheFresh(entry, now + playlists.PLAYLIST_CACHE_TTL_MS - 1), true);
  assert.equal(playlists.isPlaylistCacheFresh(entry, now + playlists.PLAYLIST_CACHE_TTL_MS), false);
  assert.equal(playlists.isPlaylistCacheFresh({ ...entry, fetchedAt: now + 100 }, now), false);
  assert.equal(playlists.isPlaylistCacheFresh({ ...entry, fetchedAt: 0 }, now), false);
  assert.equal(playlists.isPlaylistCacheFresh({ fetchedAt: now, playlists: null }, now), false);
  assert.equal(playlists.isPlaylistCacheFresh(null, now), false);
});

test('mapPlaylistFailure 将宿主错误码映射为可执行的中文提示', () => {
  assert.match(playlists.mapPlaylistFailure({ code: 'not-signed-in' }), /登录网易云音乐/);
  assert.match(playlists.mapPlaylistFailure({ reason: 'auth-required' }), /登录网易云音乐/);
  assert.match(playlists.mapPlaylistFailure({ remoteCode: 301 }), /登录网易云音乐/);
  assert.match(playlists.mapPlaylistFailure({ reason: 'session-expired' }), /登录状态已变化/);
  assert.match(playlists.mapPlaylistFailure({ code: 'account-changed' }), /登录状态已变化/);
  assert.match(playlists.mapPlaylistFailure({ code: 'permission-denied:platform.netease.write' }), /未获授权/);
  assert.match(playlists.mapPlaylistFailure({ reason: 'experimental-not-declared' }), /未获授权/);
  assert.match(playlists.mapPlaylistFailure({ reason: 'source-unavailable' }), /网易云音源未就绪/);
  assert.match(playlists.mapPlaylistFailure({ code: 'source-not-ready' }), /网易云音源未就绪/);
  assert.match(playlists.mapPlaylistFailure({ code: 'unsupported' }), /暂不支持歌单操作/);
  assert.match(playlists.mapPlaylistFailure({ code: 'endpoint-denied' }), /暂不支持歌单操作/);
  assert.match(playlists.mapPlaylistFailure({ code: 'invalid-params: bad pid' }), /暂不支持歌单操作/);
  assert.match(playlists.mapPlaylistFailure({ code: 'vip-required' }), /暂时无法使用歌单操作/);
  assert.match(playlists.mapPlaylistFailure({ remoteCode: 403 }), /暂时无法使用歌单操作/);
  assert.match(playlists.mapPlaylistFailure({ code: 'rate-limited' }), /过于频繁/);
  assert.match(playlists.mapPlaylistFailure({ remoteCode: 429 }), /过于频繁/);
  assert.match(playlists.mapPlaylistFailure({ code: 'network' }), /网络异常/);
  assert.match(playlists.mapPlaylistFailure({ code: 'aborted' }), /网络异常/);
  assert.match(playlists.mapPlaylistFailure({ code: 'remote-error' }), /歌单操作失败/);
  assert.equal(playlists.mapPlaylistFailure(null), '歌单操作失败，请稍后重试');
});

test('playlistAddedMessage 生成带歌单名的成功提示并规范化空白', () => {
  assert.equal(playlists.playlistAddedMessage(' 我的   歌单 '), '已收藏到「我的 歌单」');
  assert.equal(playlists.playlistAddedMessage(''), '已收藏到「歌单」');
  assert.equal(playlists.playlistAddedMessage(null), '已收藏到「歌单」');
});

test('playlistDuplicateMessage 提示歌曲已在目标歌单中', () => {
  assert.equal(playlists.playlistDuplicateMessage(' 我的   歌单 '), '这首歌已经在「我的 歌单」里了');
  assert.equal(playlists.playlistDuplicateMessage(''), '这首歌已经在「歌单」里了');
  assert.equal(playlists.playlistDuplicateMessage(null), '这首歌已经在「歌单」里了');
});