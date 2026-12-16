import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
// Exercise the shipped module through its public RPC entry, without rewriting
// the signed bundle or depending on its generated internal function names.
const modulePath = require.resolve('../mods/official/qishui/index.cjs');
const ID = '7711486874775275558';
const AUDIO_URL = 'https://v3-dy-o.zjcdn.com/folia-test.m4a';
const player = {
  full: {
    video_model_info: {
      video_model: {
        video_list: [{ main_url: AUDIO_URL, video_meta: { quality: 'medium', bitrate: 128000 } }],
      },
    },
  },
};
const row = (id = ID, playerInfo = player) => ({
  entity: { track: { base_info: { id, name: 'Folia test song' }, player_info: playerInfo } },
});

function setup(t, { byIdPlayer, rows = [row()], hasMore = false, nextCursor = '0', searchFailure = false } = {}) {
  // The bundle owns a module-scoped playback cache. Reload it for each fixture
  // so one test cannot supply another test's recovered audio.
  delete require.cache[modulePath];
  const activate = require(modulePath);
  const calls = [];
  const issuedUrls = [];
  const unexpected = [];
  const store = new Map([['QISHUI_DEVICE_ID', '1234567890123456789']]);
  const entity = {
    base_info: { id: ID, name: 'Folia test song' },
    related_info: { artist_links: [{ name: 'Test artist' }] },
    ...(byIdPlayer ? { player_info: byIdPlayer } : {}),
  };
  let request;
  activate({
    legacy: { store },
    seal: { available: () => false },
    media: { allow: () => ({ add: (url) => issuedUrls.push(url) }) },
    rpc: { handle: (name, handler) => {
      assert.equal(name, 'request');
      request = handler;
    } },
    net: { async fetch(url, options = {}) {
      const path = new URL(url).pathname;
      const body = options.body ? JSON.parse(options.body) : {};
      calls.push({ path, body, credentials: options.credentials });
      let result;
      if (path.endsWith('/client/token/get/')) {
        result = { client_token: 'fixture-token' };
      } else if (path.endsWith('/media/mget/')) {
        result = { data: { media_list: [{ media_id: ID, track_entity: entity }] } };
      } else if (path.endsWith('/search/')) {
        if (searchFailure) return { ok: false, status: 503 };
        result = { data: { result_groups: [{
          id: 'tracks', data: rows, has_more: hasMore,
          next_cursor: typeof nextCursor === 'function' ? nextCursor(body) : nextCursor,
        }] } };
      } else {
        unexpected.push(path);
        throw new Error(`Unexpected fixture request: ${path}`);
      }
      return { ok: true, status: 200, headers: new Headers(), json: async () => structuredClone(result) };
    } },
  });
  assert.equal(typeof request, 'function');
  t.after(() => assert.deepEqual(unexpected, [], 'all requests must be handled by offline fixtures'));
  const searches = () => calls.filter(({ path }) => path.endsWith('/search/'));
  return { request, calls, searches, issuedUrls };
}

const audio = (request) => request('audio', { id: ID, quality: 'standard' });
const notPlayable = (result) => {
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, 'not-playable');
};

test('Qishui audio recovers missing player_info from the exact search track', async (t) => {
  const { request, calls, searches, issuedUrls } = setup(t);
  const result = await audio(request);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.url, AUDIO_URL);
  assert.equal(result.data.preview, false);
  assert.equal(searches().length, 1);
  assert.equal(searches()[0].body.q, 'Folia test song Test artist');
  assert.deepEqual(issuedUrls, [AUDIO_URL]);
  assert.ok(calls.every(({ credentials }) => credentials === 'omit'));
});

test('Qishui existing by-id playback skips search', async (t) => {
  const { request, searches } = setup(t, { byIdPlayer: player });
  const result = await audio(request);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.url, AUDIO_URL);
  assert.equal(searches().length, 0);
});

test('Qishui does not substitute a same-title track with a different ID', async (t) => {
  const { request, searches, issuedUrls } = setup(t, { rows: [row('999')] });
  notPlayable(await audio(request));
  assert.equal(searches().length, 2);
  assert.deepEqual(issuedUrls, []);
});

test('Qishui skips wrong-ID search rows before accepting the exact track', async (t) => {
  const { request, searches } = setup(t, { rows: [row('999'), row()] });
  const result = await audio(request);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.url, AUDIO_URL);
  assert.equal(searches().length, 1);
});

test('Qishui empty results with non-advancing cursors terminate', async (t) => {
  const { request, searches } = setup(t, { rows: [], hasMore: true });
  notPlayable(await audio(request));
  assert.deepEqual(searches().map(({ body }) => body.q), ['Folia test song Test artist', 'Folia test song']);
  assert.ok(searches().every(({ body }) => body.cursor === '0'));
});

test('Qishui advancing search pagination is bounded to three pages per query', async (t) => {
  const { request, searches } = setup(t, {
    rows: [], hasMore: true, nextCursor: ({ cursor }) => String(Number(cursor) + 1),
  });
  notPlayable(await audio(request));
  assert.deepEqual(searches().map(({ body }) => body.cursor), ['0', '1', '2', '0', '1', '2']);
});

test('Qishui song metadata remains public without playback hydration', async (t) => {
  const { request, searches } = setup(t);
  const result = await request('song_detail', { id: ID });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.id, ID);
  assert.equal(result.data.base_info.name, 'Folia test song');
  assert.equal('player_info' in result.data, false);
  assert.equal(searches().length, 0);
});

test('Qishui failed search does not invent playable audio', async (t) => {
  const { request, searches, issuedUrls } = setup(t, { searchFailure: true });
  notPlayable(await audio(request));
  assert.equal(searches().length, 2);
  assert.deepEqual(issuedUrls, []);
});

test('Qishui recovered encrypted audio remains unsupported', async (t) => {
  const encrypted = { full: { video_model_info: { video_model: {
    video_list: [{ main_url: AUDIO_URL, Encrypt: 1 }],
  } } } };
  const { request, issuedUrls } = setup(t, { rows: [row(ID, encrypted)] });
  const result = await audio(request);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'unsupported');
  assert.deepEqual(issuedUrls, []);
});

test('Qishui recovered audio still rejects untrusted media hosts', async (t) => {
  const unsafe = { full: { video_model_info: { video_model: {
    video_list: [{ main_url: 'https://example.com/unsafe.m4a' }],
  } } } };
  const { request, issuedUrls } = setup(t, { rows: [row(ID, unsafe)] });
  const result = await audio(request);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'invalid-response');
  assert.deepEqual(issuedUrls, []);
});

test('Qishui recovered preview audio retains its preview marker and clip offset', async (t) => {
  const preview = { preview: { ...player.full, duration: { start_ms: 30000 } } };
  const { request } = setup(t, { rows: [row(ID, preview)] });
  const result = await audio(request);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.preview, true);
  assert.equal(result.data.clipStartMs, 30000);
});

test('Qishui recovered playback cache avoids redundant searches', async (t) => {
  const { request, searches } = setup(t);
  assert.equal((await audio(request)).ok, true);
  assert.equal((await audio(request)).ok, true);
  assert.equal(searches().length, 1);
});
