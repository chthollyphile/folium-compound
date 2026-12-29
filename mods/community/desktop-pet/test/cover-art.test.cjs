'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const coverLib = require('../lib/cover-art.cjs');

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

function makeHeaders(values = {}) {
  const map = new Map(Object.entries(values).map(([key, value]) => [String(key).toLowerCase(), String(value)]));
  return {
    get(name) {
      const key = String(name).toLowerCase();
      return map.has(key) ? map.get(key) : null;
    },
  };
}

function fakeJsonResponse(payload, status = 200) {
  const text = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: makeHeaders({ 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text, 'utf8')) }),
    text: async () => text,
    arrayBuffer: async () => new TextEncoder().encode(text).buffer,
  };
}

function fakeImageResponse(bytes, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: makeHeaders({ 'content-type': 'image/jpeg', 'content-length': String(bytes.byteLength) }),
    text: async () => '',
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

function fakeStreamResponse(chunks, options = {}) {
  const state = options.state || {};
  let index = 0;
  return {
    ok: options.status === undefined || (options.status >= 200 && options.status < 300),
    status: options.status || 200,
    headers: makeHeaders(options.headers || {}),
    body: {
      getReader() {
        return {
          async read() {
            if (state.cancelled || index >= chunks.length) return { done: true, value: undefined };
            const chunk = chunks[index];
            index += 1;
            state.reads = (state.reads || 0) + 1;
            return { done: false, value: chunk };
          },
          async cancel() {
            state.cancelled = true;
          },
          releaseLock() {},
        };
      },
    },
  };
}

test('封面来源识别：声明白名单内的 coverUrl 优先，域名/协议/凭据/端口不合规时不联网', () => {
  const direct = coverLib.describeSong({ coverUrl: 'http://example.com/cover.jpg' });
  assert.equal(direct.fetchKind, 'none');
  assert.equal(direct.cacheKey, '');

  const allowed = coverLib.describeSong({ coverUrl: 'http://p1.music.126.net/cover.jpg' });
  assert.equal(allowed.fetchKind, 'url');
  assert.equal(allowed.coverUrl, 'https://p1.music.126.net/cover.jpg');
  assert.equal(allowed.cacheKey.startsWith('url:'), true);

  for (const invalid of [
    'https://evil.example/cover.jpg',
    'https://p1.music.126.net.evil.example/cover.jpg',
    'https://evil-126.net/cover.jpg',
    'https://user:pass@p1.music.126.net/cover.jpg',
    'https://p1.music.126.net:8443/cover.jpg',
    'ftp://p1.music.126.net/cover.jpg',
    'https://music.163.com/cover.jpg',
    'https://126.net.evil.example/cover.jpg',
  ]) {
    const info = coverLib.describeSong({ coverUrl: invalid });
    assert.equal(info.fetchKind, 'none', `不合规地址不应联网：${invalid}`);
    assert.equal(info.cacheKey, '', `不合规地址不应生成缓存键：${invalid}`);
  }

  const netease = coverLib.describeSong({ source: 'netease', songId: '190233' });
  assert.equal(netease.fetchKind, 'netease');
  assert.equal(netease.cacheKey, 'netease:190233');
  assert.equal(
    coverLib.neteaseSongDetailUrl('190233'),
    'https://music.163.com/api/song/detail/?id=190233&ids=%5B190233%5D',
  );

  const unsupported = coverLib.describeSong({ source: 'qq', songId: 'abc123' });
  assert.equal(unsupported.fetchKind, 'unsupported');
  assert.equal(coverLib.describeSong({ source: 'netease' }).fetchKind, 'none');
  assert.equal(coverLib.describeSong({ source: 'netease', songId: '../evil' }).fetchKind, 'none');
});

test('网易云封面解析只接受 126.net 图片并自动升级 https', () => {
  assert.equal(
    coverLib.extractNeteaseCoverUrl({ songs: [{ album: { picUrl: 'http://p1.music.126.net/abc.jpg' } }] }),
    'https://p1.music.126.net/abc.jpg',
  );
  assert.equal(
    coverLib.extractNeteaseCoverUrl({ songs: [{ album: { picUrl: 'https://evil.example/cover.jpg' } }] }),
    '',
  );
  assert.equal(coverLib.extractNeteaseCoverUrl({ songs: [] }), '');
  assert.equal(
    coverLib.preferNeteaseThumbnail('https://p2.music.126.net/cover.jpg'),
    'https://p2.music.126.net/cover.jpg?param=300y300',
  );
  assert.equal(
    coverLib.preferNeteaseThumbnail('https://p2.music.126.net/cover.jpg?param=300y300'),
    'https://p2.music.126.net/cover.jpg?param=300y300',
  );
  assert.equal(coverLib.detectImageMime(JPEG_BYTES), 'image/jpeg');
  assert.equal(coverLib.detectImageMime(Buffer.from('<html></html>')), '');
});

test('按歌曲 ID 拉取网易云封面、校验后缓存并可从磁盘命中', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-cover-'));
  try {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).includes('/api/song/detail/')) {
        return fakeJsonResponse({ code: 200, songs: [{ album: { picUrl: 'http://p2.music.126.net/cover.jpg' } }] });
      }
      if (String(url).includes('music.126.net/cover.jpg')) return fakeImageResponse(JPEG_BYTES);
      throw new Error(`unexpected url ${url}`);
    };
    let now = 1000;
    const service = new coverLib.CoverArtService({
      cacheDir: path.join(dir, coverLib.CACHE_DIR_NAME),
      fetchImpl,
      now: () => now,
    });
    const song = { source: 'netease', songId: '190233' };
    assert.equal(service.getCached(song), '');
    const result = await service.resolve(song);
    assert.ok(result && result.dataUrl.startsWith('data:image/jpeg;base64,'));
    assert.equal(result.cacheKey, 'netease:190233');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://music.163.com/api/song/detail/?id=190233&ids=%5B190233%5D');
    assert.equal(calls[1].url, 'https://p2.music.126.net/cover.jpg?param=300y300');
    assert.equal(calls[0].options.headers.Referer, 'https://music.163.com/');
    assert.equal(calls[0].options.redirect, 'manual');
    assert.equal(calls[1].options.redirect, 'manual');
    assert.ok(calls[0].options.signal, '网络请求应带超时中止信号');

    const cacheDir = path.join(dir, coverLib.CACHE_DIR_NAME);
    const files = fs.readdirSync(cacheDir).filter((name) => name.endsWith('.json'));
    assert.equal(files.length, 1);

    // 新实例不带内存缓存，应能从磁盘读回同一张封面。
    const fresh = new coverLib.CoverArtService({ cacheDir, fetchImpl: async () => { throw new Error('should not fetch'); } });
    assert.equal(fresh.getCached(song), result.dataUrl);
    const cached = await fresh.resolve(song);
    assert.equal(cached.fromCache, true);
    assert.equal(cached.dataUrl, result.dataUrl);
    now += 1000;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('网络失败、非图片响应与损坏缓存都安全回退，不抛异常', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-cover-fail-'));
  try {
    const failing = new coverLib.CoverArtService({
      cacheDir: path.join(dir, coverLib.CACHE_DIR_NAME),
      fetchImpl: async () => fakeImageResponse(Buffer.from('<html>bad gateway</html>')),
    });
    const song = { source: 'netease', songId: '42' };
    assert.equal(await failing.resolve(song), null);
    const noFetch = new coverLib.CoverArtService({ fetchImpl: null });
    assert.equal(await noFetch.resolve(song), null);

    const cacheDir = path.join(dir, coverLib.CACHE_DIR_NAME);
    fs.mkdirSync(cacheDir, { recursive: true });
    const good = new coverLib.CoverArtService({
      cacheDir,
      fetchImpl: async () => fakeImageResponse(JPEG_BYTES),
    });
    const resolved = await good.resolve({ coverUrl: 'https://p1.music.126.net/direct.jpg' });
    assert.ok(resolved);
    const files = fs.readdirSync(cacheDir).filter((name) => name.endsWith('.json'));
    fs.writeFileSync(path.join(cacheDir, files[0]), '{broken', 'utf8');
    const fresh = new coverLib.CoverArtService({ cacheDir, fetchImpl: null });
    assert.equal(fresh.getCached({ coverUrl: 'https://p1.music.126.net/direct.jpg' }), '');
    assert.equal(fs.existsSync(path.join(cacheDir, files[0])), false, '损坏缓存应被清理');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('宿主提供合规封面地址时优先使用，不请求网易云详情接口', async () => {
  const calls = [];
  const service = new coverLib.CoverArtService({
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return fakeImageResponse(JPEG_BYTES);
    },
  });
  const result = await service.resolve({
    source: 'netease',
    songId: '190233',
    coverUrl: 'https://p2.music.126.net/from-host.jpg',
  });
  assert.ok(result && result.dataUrl.startsWith('data:image/jpeg;base64,'));
  assert.equal(calls.length, 1, '已有宿主封面时不应再请求详情接口');
  assert.equal(calls[0].url, 'https://p2.music.126.net/from-host.jpg?param=300y300');
  assert.equal(calls[0].options.redirect, 'manual');
});

test('非声明域名不发起请求，详情与图片响应的跨域跳转一律拒绝', async () => {
  let initialCalls = 0;
  const service = new coverLib.CoverArtService({
    fetchImpl: async () => {
      initialCalls += 1;
      return fakeImageResponse(JPEG_BYTES);
    },
  });
  assert.equal(await service.resolve({ coverUrl: 'https://evil.example/cover.jpg' }), null);
  assert.equal(initialCalls, 0, '非白名单初始地址不应发起任何网络请求');

  const redirectCalls = [];
  const redirectingService = new coverLib.CoverArtService({
    fetchImpl: async (url, options) => {
      redirectCalls.push({ url: String(url), options });
      return {
        ok: false,
        status: 302,
        headers: makeHeaders({ location: 'https://evil.example/cover.jpg' }),
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0),
      };
    },
  });
  assert.equal(await redirectingService.resolve({ coverUrl: 'https://p1.music.126.net/redirect.jpg' }), null);
  assert.equal(redirectCalls.length, 1, '302 必须直接拒绝，不能继续跟随跳转');
  assert.equal(redirectCalls[0].options.redirect, 'manual');

  redirectCalls.length = 0;
  assert.equal(await redirectingService.resolve({ source: 'netease', songId: '190233' }), null);
  assert.equal(redirectCalls.length, 1, '详情接口 302 也必须直接拒绝');
  assert.equal(redirectCalls[0].options.redirect, 'manual');
  assert.equal(redirectCalls[0].url, 'https://music.163.com/api/song/detail/?id=190233&ids=%5B190233%5D');
});

test('缺少 Content-Length 时按流限制字节数，超限立即取消读取', async () => {
  const imageState = { reads: 0, cancelled: false };
  const chunk = Buffer.alloc(20, 0xff);
  const imageService = new coverLib.CoverArtService({
    fetchImpl: async () => fakeStreamResponse([chunk, chunk, chunk, chunk], { headers: {}, state: imageState }),
    maxImageBytes: 32,
  });
  assert.equal(await imageService.resolve({ coverUrl: 'https://p1.music.126.net/stream.jpg' }), null);
  assert.equal(imageState.cancelled, true, '图片超限后应立即取消响应流');
  assert.equal(imageState.reads, 2, '读到超过上限的第二块后应停止，不再读取剩余数据');

  const detailState = { reads: 0, cancelled: false };
  const detailService = new coverLib.CoverArtService({
    fetchImpl: async () =>
      fakeStreamResponse([Buffer.from('{"songs":['), Buffer.from('] }')], { headers: {}, state: detailState }),
    maxJsonBytes: 8,
  });
  assert.equal(await detailService.resolve({ source: 'netease', songId: '190233' }), null);
  assert.equal(detailState.cancelled, true, '详情响应超限后应立即取消响应流');
  assert.equal(detailState.reads, 1, '详情首块超限即取消，不再读取后续分块');
});

test('Content-Length 已声明超限时在读取正文前取消响应', async () => {
  const state = { reads: 0, cancelled: false };
  const service = new coverLib.CoverArtService({
    fetchImpl: async () =>
      fakeStreamResponse([Buffer.alloc(16)], {
        headers: { 'content-length': String(8 * 1024 * 1024) },
        state,
      }),
    maxImageBytes: 1024,
  });
  assert.equal(await service.resolve({ coverUrl: 'https://p1.music.126.net/huge.jpg' }), null);
  assert.equal(state.cancelled, true);
  assert.equal(state.reads, 0, 'Content-Length 超限时不应读取正文');
});

test('缓存按条目数与总大小上限清理最旧封面', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-cover-prune-'));
  try {
    const fetchImpl = async (url) => {
      if (String(url).includes('/api/song/detail/')) {
        return fakeJsonResponse({ songs: [{ album: { picUrl: 'https://p1.music.126.net/a.jpg' } }] });
      }
      return fakeImageResponse(JPEG_BYTES);
    };
    let now = 1000;
    const cacheDir = path.join(dir, coverLib.CACHE_DIR_NAME);
    const service = new coverLib.CoverArtService({
      cacheDir,
      fetchImpl,
      now: () => now,
      maxEntries: 2,
    });
    assert.ok(await service.resolve({ source: 'netease', songId: '1' }));
    now = 2000;
    assert.ok(await service.resolve({ source: 'netease', songId: '2' }));
    now = 3000;
    assert.ok(await service.resolve({ source: 'netease', songId: '3' }));
    assert.equal(fs.readdirSync(cacheDir).filter((name) => name.endsWith('.json')).length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});