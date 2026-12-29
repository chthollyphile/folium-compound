'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeSnapshot, visualState } = require('../lib/state.cjs');

test('空快照回退为待机状态', () => {
  const result = summarizeSnapshot(null);
  assert.equal(result.available, false);
  assert.equal(result.state, 'stopped');
  assert.equal(result.song, '');
  assert.equal(result.lyric, '');
  assert.equal(visualState(result), 'idle');
});

test('播放中快照提取歌名、歌手与当前歌词', () => {
  const snapshot = {
    state: 'playing',
    position: 13.2,
    duration: 240,
    song: { name: '晴天', artists: [{ name: '周杰伦' }] },
    lines: [
      { startTime: 0, fullText: '故事的小黄花' },
      { startTime: 5, fullText: '从出生那年就飘着' },
      { startTime: 15, fullText: '童年的荡秋千' },
    ],
  };
  const result = summarizeSnapshot(snapshot);
  assert.equal(result.available, true);
  assert.equal(result.state, 'playing');
  assert.equal(result.song, '晴天');
  assert.equal(result.artist, '周杰伦');
  assert.equal(result.lyric, '从出生那年就飘着');
  assert.equal(result.lineIndex, 1);
  assert.equal(visualState(result), 'play');
});

test('暂停时进入休息外观，不影响歌曲信息', () => {
  const result = summarizeSnapshot({
    state: 'paused',
    position: 4,
    duration: 100,
    song: { title: 'Lulu', artist: 'Someone' },
    lines: [{ startTime: 0, text: 'line one' }],
  });
  assert.equal(result.state, 'paused');
  assert.equal(result.song, 'Lulu');
  assert.equal(result.artist, 'Someone');
  assert.equal(result.lyric, 'line one');
  assert.equal(visualState(result), 'sleep');
});

test('歌词行不会越过当前播放位置', () => {
  const result = summarizeSnapshot({
    state: 'playing',
    position: 1,
    lines: [
      { startTime: 0, fullText: '第一句' },
      { startTime: 10, fullText: '还没到' },
    ],
  });
  assert.equal(result.lyric, '第一句');
  assert.equal(result.lineIndex, 0);
});

test('未知状态安全回退', () => {
  const result = summarizeSnapshot({ state: 'buffering', position: -5, song: {} });
  assert.equal(result.state, 'stopped');
  assert.equal(result.position, 0);
  assert.equal(visualState(result), 'idle');
});

test('快照封面地址只保留声明范围内的 126.net HTTPS 链接', () => {
  const fromSong = summarizeSnapshot({
    song: { name: '晴天', coverUrl: 'http://p1.music.126.net/abc.jpg' },
  });
  assert.equal(fromSong.coverUrl, 'https://p1.music.126.net/abc.jpg');

  const fromAlbum = summarizeSnapshot({
    song: { name: '晴天', album: { name: '叶惠美', picUrl: 'https://p2.music.126.net/album.jpg' } },
  });
  assert.equal(fromAlbum.coverUrl, 'https://p2.music.126.net/album.jpg');

  for (const coverUrl of [
    'https://evil.example/cover.jpg',
    'https://p1.music.126.net.evil.example/cover.jpg',
    'https://music.163.com/cover.jpg',
    'https://user:pass@p1.music.126.net/cover.jpg',
    'ftp://p1.music.126.net/cover.jpg',
  ]) {
    const result = summarizeSnapshot({ song: { name: '晴天', coverUrl } });
    assert.equal(result.coverUrl, '', `快照不应透传非声明封面地址：${coverUrl}`);
  }
});