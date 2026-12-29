'use strict';

// 桌面宠物：把 Folia 的播放快照整理成桌宠需要的最小字段，并推导外观状态。

const { normalizeCoverImageUrl } = require('./cover-url.cjs');

function summarizeSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return {
      available: false,
      state: 'stopped',
      song: '',
      artist: '',
      songId: '',
      source: '',
      album: '',
      coverUrl: '',
      position: 0,
      duration: 0,
      lyric: '',
      lyricContext: '',
      lineIndex: -1,
    };
  }

  const state = ['playing', 'paused', 'stopped'].includes(snapshot.state) ? snapshot.state : 'stopped';
  const song = snapshot.song && typeof snapshot.song === 'object' ? snapshot.song : {};
  const title = String(song.name || song.title || snapshot.title || '').trim();
  const rawSongId = song.id ?? snapshot.songId ?? snapshot.id;
  const songId =
    rawSongId === null || rawSongId === undefined || typeof rawSongId === 'object'
      ? ''
      : String(rawSongId).trim();
  const source = String(song.source ?? song.providerId ?? snapshot.source ?? '').trim().toLowerCase();
  const albumObject = song.album && typeof song.album === 'object' ? song.album : null;
  const albumValue = albumObject ? albumObject.name || albumObject.title : song.album;
  const album = String(albumValue || snapshot.album || '').trim();
  // 优先使用宿主快照自带的封面地址，但只保留声明范围内的 *.126.net HTTPS 封面链接。
  const rawCoverUrl = String(
    song.coverUrl ||
      song.cover ||
      (albumObject && (albumObject.coverUrl || albumObject.picUrl)) ||
      snapshot.coverUrl ||
      '',
  ).trim();
  const coverUrl = normalizeCoverImageUrl(rawCoverUrl);

  let artist = '';
  if (Array.isArray(song.artists)) {
    artist = song.artists
      .map((item) => (typeof item === 'string' ? item : (item && (item.name || item.title)) || ''))
      .filter(Boolean)
      .join(' / ');
  }
  if (!artist) artist = String(song.artist || '').trim();

  const rawPosition = Number(snapshot.position);
  const rawDuration = Number(snapshot.duration);
  const position = Number.isFinite(rawPosition) ? Math.max(0, rawPosition) : 0;
  const duration = Number.isFinite(rawDuration) ? Math.max(0, rawDuration) : 0;

  const lines = Array.isArray(snapshot.lines) ? snapshot.lines : [];
  let lyric = '';
  let lineIndex = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const start = Number(line && (line.startTime ?? line.start));
    if (Number.isFinite(start) && start <= position + 0.001) {
      const text = String(line.fullText || line.text || '').trim();
      if (text) {
        lyric = text;
        lineIndex = index;
      }
    } else if (Number.isFinite(start)) {
      break;
    }
  }

  // 给歌曲氛围推断提供当前句前后各一句的上下文；歌词本身用于显示时仍只使用 lyric 当前句。
  let lyricContext = '';
  if (lines.length) {
    const from = lineIndex >= 0 ? Math.max(0, lineIndex - 1) : 0;
    const to = lineIndex >= 0 ? Math.min(lines.length - 1, lineIndex + 1) : Math.min(lines.length - 1, 1);
    const parts = [];
    for (let index = from; index <= to; index += 1) {
      const line = lines[index];
      const text = String(line && (line.fullText || line.text) || '').trim();
      if (text) parts.push(text);
    }
    lyricContext = parts.join(' ').slice(0, 160);
  }

  return {
    available: true,
    state,
    song: title,
    artist,
    songId,
    source,
    album,
    coverUrl,
    position,
    duration,
    lyric,
    lyricContext,
    lineIndex,
  };
}

function visualState(summary) {
  if (!summary || !summary.available || summary.state === 'stopped') return 'idle';
  if (summary.state === 'paused') return 'sleep';
  return 'play';
}

module.exports = { summarizeSnapshot, visualState };