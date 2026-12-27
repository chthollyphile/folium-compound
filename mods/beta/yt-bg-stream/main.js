'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { Worker } = require('worker_threads');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { buildQuery, cleanTitle, splitArtists, rankCandidates, pickReferences } = require('./matcher.js');
const { MIN_MATCH, RATE } = require('./align.js');

const VIDEO_ID = /^[\w-]{11}$/;
const HEX_TOKEN = /^[0-9a-f]{32}$/;
const HEX_SECRET = /^[0-9a-f]{64}$/;
const CACHE_VERSION = 3; // aumenta quando o alinhamento melhora, para refazer as sincronias antigas
const DAY = 24 * 60 * 60 * 1000;
const TOKEN_TTL = 2 * 60 * 60 * 1000;
const MAX_STREAM_TOKENS = 64;
const MAX_THUMB_TOKENS = 128;
const MAX_THUMB_CACHE = 64;
const HEIGHTS = [480, 720, 1080, 1440, 2160];
const MAX_YT_DLP = 2;
const MAX_FILE = 700 * 1024 * 1024;
const KEEP_FILES = 12;
const KEEP_BYTES = 1536 * 1024 * 1024;
const PROXY_CHUNK = 4 * 1024 * 1024;
const CACHE_CHUNK = 2 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const YT_HEADERS = {
  'User-Agent': UA,
  'Accept': '*/*',
  'Origin': 'https://www.youtube.com',
  'Referer': 'https://www.youtube.com/'
};

const parseHeight = (value) => (HEIGHTS.includes(Number(value)) ? Number(value) : 1080);

function makeAbortError() {
  const err = new Error('aborted');
  err.aborted = true;
  return err;
}

function isAbortedError(err) {
  return Boolean(err && (err.aborted || err.message === 'aborted'));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function lowerPriority(child) {
  if (!child || !child.pid) return;
  try {
    os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch (_) {}
}

function isLoopbackAddress(addr) {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isPrivateLiteralIp(ip) {
  const v = net.isIP(ip);
  if (v === 4) {
    return /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  }
  if (v === 6) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (/^(fc|fd|fe[89ab])/.test(low)) return true;
    if (low.startsWith('::ffff:')) {
      const tail = low.slice(7);
      if (net.isIP(tail) === 4) return isPrivateLiteralIp(tail);
      const m = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
      if (m) {
        const hi = parseInt(m[1], 16);
        const lo = parseInt(m[2], 16);
        return isPrivateLiteralIp((hi >> 8) + '.' + (hi & 255) + '.' + (lo >> 8) + '.' + (lo & 255));
      }
    }
  }
  return false;
}

// Exige HTTPS e bloqueia hosts literais locais/privados (sem bloquear Fake-IP de proxies TUN no DNS).
function isSafeUpstreamUrl(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch (_) {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
  if (isPrivateLiteralIp(host)) return false;
  return true;
}

function canonicalOrigin(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'null' || trimmed === '*') return '';
  try {
    const u = new URL(trimmed);
    if (u.origin && u.origin !== 'null') return u.origin.toLowerCase();
    // Esquemas personalizados do Electron (ex.: app://, folia://) tem u.origin === 'null' na spec WHATWG.
    if (u.protocol && u.protocol !== 'file:' && u.host) {
      return (u.protocol + '//' + u.host).toLowerCase();
    }
  } catch (_) {}
  return '';
}

function songKey(song) {
  return [song.title, song.artist, Math.round(song.duration)].join('|').toLowerCase();
}

function normalizeSong(input) {
  return {
    title: String((input && input.title) || '').trim().slice(0, 300),
    artist: String((input && input.artist) || '').trim().slice(0, 300),
    duration: Math.max(0, parseFloat(input && input.duration) || 0)
  };
}

function pickSubtitle(info) {
  const manual = info.subtitles || {};
  const auto = info.automatic_captions || {};
  const names = Object.keys(manual).filter((k) => k !== 'live_chat');
  const options = names.map((k) => manual[k]);
  // Das automaticas so serve a do idioma original; o resto e traducao de maquina.
  Object.keys(auto).filter((k) => /-orig$/.test(k)).forEach((k) => options.push(auto[k]));
  for (const list of options) {
    const item = Array.isArray(list) && list.find((f) => f.ext === 'json3' && f.url);
    if (item) return item.url;
  }
  return '';
}

module.exports = function activateMain(api) {
  let workDir = path.join(os.tmpdir(), 'yt-bg-stream');
  try {
    const paths = api && api.storage && api.storage.paths;
    const dir = paths && (paths.cache || paths.data);
    if (dir) workDir = dir;
  } catch (_) {}

  const log = (msg) => { try { api && api.log && api.log.warn(msg); } catch (_) {} };
  const logError = (msg) => { try { api && api.log && api.log.error(msg); } catch (_) {} };

  // Credencial aleatoria por inicializacao: nenhuma chamada HTTP sem ela inicia processos, rede ou cache.
  const sessionSecret = crypto.randomBytes(32).toString('hex');
  const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 6, keepAliveMsecs: 15000 });

  let disposed = false;
  let server = null;
  let serverPort = 0;
  let serverPromise = null;
  let resolvedCmd = null;
  let resolvingCmd = null;
  let ffmpegBin = null;
  let store = { version: CACHE_VERSION, searches: {}, syncs: {} };
  let saveTimer = null;
  let savingStore = Promise.resolve();

  // Origem autorizada informada pelo proprio client do mod via RPC do host.
  const allowedOrigins = new Set();
  let allowedProtocol = '';

  const infoCache = new Map();
  const pending = new Map();
  const streamTokens = new Map();
  const thumbTokens = new Map();
  const thumbCache = new Map();
  const activeChildren = new Set(); // { child, gen }
  const activeNetReqs = new Set();

  let activeGen = 0;
  let activeVideoKey = '';
  let activeSyncCount = 0;
  let activeProxyCount = 0;
  let cacheDownloadAbort = null;
  let cacheDelayTimer = null;

  // Fila de processos yt-dlp com limite de concorrencia e cancelamento por geracao.
  let runningYtDlp = 0;
  const ytDlpQueue = [];

  // Worker persistente para alinhamento de audio (evita recriar V8 a cada faixa e cancela em <2 ms).
  let alignWorker = null;
  let alignIdleTimer = null;
  let alignJobSeq = 0;
  let alignCancelSab = null;
  let alignCancelView = null;
  let alignQueue = Promise.resolve();
  let alignActive = null; // { jobId, gen, resolve, reject }

  function registerClientOrigin(origin, protocol) {
    if (typeof protocol === 'string' && /^[a-z][a-z0-9+.-]*:$/.test(protocol)) {
      allowedProtocol = protocol.toLowerCase();
    }
    const norm = canonicalOrigin(origin);
    if (norm) {
      if (allowedOrigins.size >= 4 && !allowedOrigins.has(norm)) {
        allowedOrigins.delete(allowedOrigins.keys().next().value);
      }
      allowedOrigins.add(norm);
    }
  }

  function isStale(gen) {
    return disposed || (gen > 0 && gen !== activeGen);
  }

  function trackChild(child, gen) {
    const entry = { child, gen };
    activeChildren.add(entry);
    lowerPriority(child);
    const remove = () => activeChildren.delete(entry);
    child.once('exit', remove);
    child.once('error', remove);
    return entry;
  }

  function killChild(child) {
    try { child.kill(); } catch (_) {}
  }

  function abortCacheDownload() {
    clearTimeout(cacheDelayTimer);
    cacheDelayTimer = null;
    if (cacheDownloadAbort) {
      cacheDownloadAbort.abort();
      cacheDownloadAbort = null;
    }
  }

  function cancelGeneration(minGen) {
    // Remove da fila chamadas yt-dlp obsoletas sem sequer inicia-las.
    for (let i = ytDlpQueue.length - 1; i >= 0; i--) {
      if (ytDlpQueue[i].gen > 0 && ytDlpQueue[i].gen < minGen) {
        const dropped = ytDlpQueue.splice(i, 1)[0];
        dropped.reject(makeAbortError());
      }
    }
    // Encerra processos filhos (yt-dlp / ffmpeg) de faixas anteriores.
    for (const entry of activeChildren) {
      if (entry.gen > 0 && entry.gen < minGen) killChild(entry.child);
    }
    // Cancela alinhamento em andamento de faixa anterior.
    if (alignActive && alignActive.gen > 0 && alignActive.gen < minGen) {
      if (alignCancelView) Atomics.store(alignCancelView, 0, 0);
      else if (alignWorker) {
        try { alignWorker.terminate(); } catch (_) {}
        alignWorker = null;
      }
    }
    abortCacheDownload();
  }

  function loadStore() {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(workDir, 'cache.json'), 'utf8'));
      if (data && data.version === CACHE_VERSION) store = data;
    } catch (_) {}
  }

  function saveStore() {
    if (disposed) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (disposed) return;
      for (const name of ['searches', 'syncs']) {
        const keys = Object.keys(store[name]);
        if (keys.length > 600) {
          keys.sort((a, b) => store[name][a].at - store[name][b].at);
          keys.slice(0, keys.length - 500).forEach((k) => { delete store[name][k]; });
        }
      }
      const payload = JSON.stringify(store);
      const file = path.join(workDir, 'cache.json');
      const tmp = file + '.tmp';
      savingStore = savingStore.then(async () => {
        if (disposed) return;
        try {
          await fs.promises.mkdir(workDir, { recursive: true });
          await fs.promises.writeFile(tmp, payload);
          await fs.promises.rename(tmp, file);
        } catch (_) {}
      });
    }, 500);
  }

  async function ensureYtDlp() {
    if (resolvedCmd) return resolvedCmd;
    if (resolvingCmd) return resolvingCmd;

    resolvingCmd = (async () => {
      const localBin = path.join(__dirname, 'yt-dlp.exe');
      try {
        await fs.promises.access(localBin);
        resolvedCmd = { bin: localBin, prefixArgs: [] };
        return resolvedCmd;
      } catch (_) {}

      const foundWhere = await new Promise((resolve) => {
        execFile('where.exe', ['yt-dlp'], { encoding: 'utf8', windowsHide: true, timeout: 3000 }, (err, out) => {
          if (err || !out) return resolve('');
          resolve(out.trim().split(/\r?\n/)[0].trim());
        });
      });
      if (foundWhere) {
        try {
          await fs.promises.access(foundWhere);
          resolvedCmd = { bin: foundWhere, prefixArgs: [] };
          return resolvedCmd;
        } catch (_) {}
      }

      const home = os.homedir();
      const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
      const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
      const candidates = [
        path.join(localAppData, 'Programs', 'Python', 'Python311', 'Scripts', 'yt-dlp.exe'),
        path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
        path.join(home, 'scoop', 'shims', 'yt-dlp.exe'),
        path.join(appData, 'Python', 'Scripts', 'yt-dlp.exe'),
        'C:\\Windows\\System32\\yt-dlp.exe'
      ];
      for (const c of candidates) {
        try {
          await fs.promises.access(c);
          resolvedCmd = { bin: c, prefixArgs: [] };
          return resolvedCmd;
        } catch (_) {}
      }

      resolvedCmd = { bin: 'python', prefixArgs: ['-m', 'yt_dlp'] };
      return resolvedCmd;
    })().finally(() => { resolvingCmd = null; });

    return resolvingCmd;
  }

  function findFfmpeg() {
    if (ffmpegBin) return ffmpegBin;
    const bundled = process.resourcesPath ? path.join(process.resourcesPath, 'ffmpeg-audio', 'ffmpeg.exe') : '';
    if (bundled && fs.existsSync(bundled)) ffmpegBin = bundled;
    else ffmpegBin = 'ffmpeg';
    return ffmpegBin;
  }

  function once(key, run) {
    if (pending.has(key)) return pending.get(key);
    const p = Promise.resolve().then(run).finally(() => pending.delete(key));
    pending.set(key, p);
    return p;
  }

  function drainYtDlpQueue() {
    while (runningYtDlp < MAX_YT_DLP && ytDlpQueue.length) {
      const next = ytDlpQueue.shift();
      if (isStale(next.gen)) {
        next.reject(makeAbortError());
        continue;
      }
      next.start();
    }
  }

  function ytDlp(args, timeout, gen = 0) {
    if (isStale(gen)) return Promise.reject(makeAbortError());
    return new Promise((resolve, reject) => {
      const start = async () => {
        if (isStale(gen)) return reject(makeAbortError());
        runningYtDlp++;
        try {
          const cmd = await ensureYtDlp();
          if (isStale(gen)) {
            runningYtDlp--;
            drainYtDlpQueue();
            return reject(makeAbortError());
          }
          const child = execFile(
            cmd.bin,
            cmd.prefixArgs.concat(['--no-warnings', '--no-playlist'], args),
            { timeout, windowsHide: true, maxBuffer: 40 * 1024 * 1024 },
            (err, stdout) => {
              runningYtDlp--;
              drainYtDlpQueue();
              if (err) {
                if (isStale(gen)) return reject(makeAbortError());
                if (err.code === 'ENOENT') err.message = 'yt-dlp-not-found';
                return reject(err);
              }
              if (isStale(gen)) return reject(makeAbortError());
              resolve(stdout);
            }
          );
          trackChild(child, gen);
        } catch (err) {
          runningYtDlp--;
          drainYtDlpQueue();
          reject(err);
        }
      };

      if (runningYtDlp < MAX_YT_DLP) start();
      else ytDlpQueue.push({ gen, start, reject });
    });
  }

  function search(query, count, gen) {
    return ytDlp(['--flat-playlist', '--dump-single-json', 'ytsearch' + count + ':' + query], 20000, gen)
      .then((out) => JSON.parse(out).entries || []);
  }

  function findCandidates(song, mode, gen) {
    const key = mode + '|' + songKey(song);
    const saved = store.searches[key];
    if (saved && Date.now() - saved.at < 14 * DAY) return Promise.resolve(saved.list);

    return once('search:' + key, async () => {
      const entries = await search(buildQuery(song.title, song.artist, mode), 12, gen);
      let list = rankCandidates(entries, song, mode);
      // Nada convincente: tenta de novo sem o sufixo do modo.
      if (!list.length || list[0].score < 70) {
        if (isStale(gen)) throw makeAbortError();
        const plain = splitArtists(song.artist)[0] + ' ' + cleanTitle(song.title);
        const more = await search(plain, 10, gen).catch((err) => {
          if (isAbortedError(err)) throw err;
          return [];
        });
        list = rankCandidates(entries.concat(more), song, mode);
      }
      list = list.slice(0, 8);
      if (list.length) {
        store.searches[key] = { at: Date.now(), list };
        saveStore();
      }
      return list;
    });
  }

  function videoInfo(id, height, fresh, gen = 0) {
    const key = id + ':' + height;
    const cached = infoCache.get(key);
    if (!fresh && cached && Date.now() - cached.at < 45 * 60 * 1000) return Promise.resolve(cached);

    return once('info:' + key + (fresh ? ':fresh' : ''), async () => {
      // Evita AV1 (decodificacao por CPU em varias GPUs) quando VP9/H.264 estao disponiveis.
      const format = 'bestvideo[protocol=https][vcodec!^=av01]/bestvideo[protocol=https]/best[ext=mp4][protocol=https]/18';
      const sort = 'hdr:sdr,res:' + height + ',vcodec:vp9,fps';
      const out = await ytDlp(['--dump-single-json', '-f', format, '-S', sort, 'https://www.youtube.com/watch?v=' + id], 25000, gen);
      const raw = JSON.parse(out);
      const url = raw.url || (raw.requested_formats && raw.requested_formats[0] && raw.requested_formats[0].url) || '';
      if (!isSafeUpstreamUrl(url)) throw new Error('no-direct-url');
      const info = {
        at: Date.now(),
        id,
        height,
        ext: raw.ext === 'webm' ? 'webm' : 'mp4',
        url,
        format: String(raw.format_id || '0').replace(/[^\w-]/g, ''),
        title: raw.title || '',
        channel: raw.channel || raw.uploader || '',
        duration: parseFloat(raw.duration) || 0,
        chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
        subUrl: pickSubtitle(raw)
      };
      if (infoCache.size > 40) infoCache.delete(infoCache.keys().next().value);
      infoCache.set(key, info);
      return info;
    });
  }

  function extractWavPcm(wavBuf) {
    const at = wavBuf.indexOf('data');
    if (at < 0 || at + 8 >= wavBuf.length) throw new Error('bad-wav');
    const begin = at + 8;
    const byteLength = (wavBuf.length - begin) & ~1;
    if (byteLength < RATE * 2) throw new Error('short-wav');
    return wavBuf.subarray(begin, begin + byteLength);
  }

  // Baixa e decodifica direto em memoria (yt-dlp -> pipe -> ffmpeg), sem gravar audio em disco
  // e sem converter amostras na thread principal.
  function audioPipe(id, format, maxSec, gen) {
    if (isStale(gen)) return Promise.reject(makeAbortError());
    return new Promise((resolve, reject) => {
      const start = async () => {
        if (isStale(gen)) return reject(makeAbortError());
        runningYtDlp++;
        let finished = false;
        let yt = null;
        let ff = null;
        let timer = null;

        const done = (err, val) => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          if (yt) killChild(yt);
          if (ff) killChild(ff);
          runningYtDlp--;
          drainYtDlpQueue();
          if (err) reject(err);
          else resolve(val);
        };

        try {
          const cmd = await ensureYtDlp();
          if (isStale(gen)) return done(makeAbortError());
          yt = spawn(
            cmd.bin,
            cmd.prefixArgs.concat(['--no-warnings', '--no-playlist', '-q', '-f', format, '--max-filesize', '40M', '-o', '-', 'https://www.youtube.com/watch?v=' + id]),
            { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
          );
          ff = spawn(
            findFfmpeg(),
            ['-v', 'error', '-threads', '1', '-i', 'pipe:0', '-t', String(maxSec), '-vn', '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_s16le', '-f', 'wav', '-'],
            { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
          );
          trackChild(yt, gen);
          trackChild(ff, gen);

          const chunks = [];
          let totalBytes = 0;
          const maxBytes = 40 * 1024 * 1024;
          let ytStderr = '';
          let ffStderr = '';

          timer = setTimeout(() => done(new Error('audio-timeout')), 30000);

          yt.stdout.pipe(ff.stdin);
          yt.stdout.on('error', () => {});
          ff.stdin.on('error', () => {});
          yt.stderr.on('data', (d) => { if (ytStderr.length < 400) ytStderr += d.toString(); });
          ff.stderr.on('data', (d) => { if (ffStderr.length < 400) ffStderr += d.toString(); });

          yt.on('error', (err) => {
            if (err.code === 'ENOENT') err.message = 'yt-dlp-not-found';
            done(err);
          });
          ff.on('error', (err) => done(err));

          ff.stdout.on('data', (d) => {
            totalBytes += d.length;
            if (totalBytes > maxBytes) return done(new Error('audio-too-large'));
            chunks.push(d);
          });

          ff.on('close', (code) => {
            if (isStale(gen)) return done(makeAbortError());
            if (code !== 0 || !chunks.length) {
              return done(new Error((ytStderr || ffStderr || ('ffmpeg-' + code)).trim()));
            }
            try {
              done(null, extractWavPcm(Buffer.concat(chunks, totalBytes)));
            } catch (err) {
              done(err);
            }
          });
        } catch (err) {
          done(err);
        }
      };

      if (runningYtDlp < MAX_YT_DLP) start();
      else ytDlpQueue.push({ gen, start, reject });
    });
  }

  // Reserva para container MP4 nao fragmentado (formato 18) que exige leitura do arquivo temporario.
  async function audioViaTempFile(id, format, maxSec, gen) {
    const dir = path.join(workDir, 'audio');
    await fs.promises.mkdir(dir, { recursive: true });
    const base = id + '-' + Date.now();
    const clean = async () => {
      try {
        const files = await fs.promises.readdir(dir);
        await Promise.all(files.filter((f) => f.startsWith(base)).map((f) => fs.promises.unlink(path.join(dir, f)).catch(() => {})));
      } catch (_) {}
    };
    try {
      await ytDlp(['-q', '-f', format, '--max-filesize', '40M', '-o', path.join(dir, base + '.%(ext)s'), 'https://www.youtube.com/watch?v=' + id], 30000, gen);
      const files = await fs.promises.readdir(dir);
      const file = files.find((f) => f.startsWith(base) && !f.endsWith('.part'));
      if (!file) throw new Error('no-audio');
      const fullPath = path.join(dir, file);
      const wavBuf = await new Promise((resolve, reject) => {
        const child = execFile(
          findFfmpeg(),
          ['-v', 'error', '-threads', '1', '-i', fullPath, '-t', String(maxSec), '-vn', '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_s16le', '-f', 'wav', '-'],
          { encoding: 'buffer', windowsHide: true, timeout: 30000, maxBuffer: 40 * 1024 * 1024 },
          (err, out) => {
            if (err) return reject(isStale(gen) ? makeAbortError() : err);
            resolve(out);
          }
        );
        trackChild(child, gen);
      });
      return extractWavPcm(wavBuf);
    } finally {
      await clean();
    }
  }

  function audioOf(id, maxSec, gen) {
    const cap = Math.max(90, Math.min(900, Math.ceil(maxSec || 600)));
    return once('audio:' + id + ':' + gen, async () => {
      let lastError = null;
      // O YouTube recusa (403) um formato ou outro de vez em quando: tenta o proximo.
      for (const format of ['139/140', '140/251', '251/bestaudio']) {
        if (isStale(gen)) throw makeAbortError();
        try {
          return await audioPipe(id, format, cap, gen);
        } catch (err) {
          if (isAbortedError(err) || err.message === 'yt-dlp-not-found') throw err;
          lastError = err;
        }
      }
      if (isStale(gen)) throw makeAbortError();
      try {
        return await audioViaTempFile(id, '18', cap, gen);
      } catch (err) {
        if (isAbortedError(err)) throw err;
        throw lastError || err || new Error('no-audio');
      }
    });
  }

  function disposeAlignWorker() {
    clearTimeout(alignIdleTimer);
    alignIdleTimer = null;
    if (alignActive) {
      const prev = alignActive;
      alignActive = null;
      prev.reject(makeAbortError());
    }
    if (alignWorker) {
      const w = alignWorker;
      alignWorker = null;
      try { w.terminate(); } catch (_) {}
    }
  }

  function ensureAlignWorker() {
    clearTimeout(alignIdleTimer);
    if (alignWorker) return alignWorker;
    if (!alignCancelSab && typeof SharedArrayBuffer === 'function') {
      try {
        alignCancelSab = new SharedArrayBuffer(4);
        alignCancelView = new Int32Array(alignCancelSab);
      } catch (_) {
        alignCancelSab = null;
        alignCancelView = null;
      }
    }
    const w = new Worker(path.join(__dirname, 'align.js'), {
      workerData: { ytBgAlign: true, persistent: true, cancelSab: alignCancelSab }
    });
    w.on('message', (m) => {
      if (!alignActive || alignActive.jobId !== m.jobId) return;
      const job = alignActive;
      alignActive = null;
      scheduleAlignIdle();
      if (m.ok) job.resolve(m.result);
      else job.reject(m.aborted ? makeAbortError() : new Error(m.error || 'align-error'));
    });
    w.on('error', (err) => {
      if (alignWorker === w) alignWorker = null;
      if (alignActive) {
        const job = alignActive;
        alignActive = null;
        job.reject(err);
      }
    });
    w.on('exit', () => {
      if (alignWorker === w) alignWorker = null;
      if (alignActive) {
        const job = alignActive;
        alignActive = null;
        job.reject(makeAbortError());
      }
    });
    alignWorker = w;
    return w;
  }

  function scheduleAlignIdle() {
    clearTimeout(alignIdleTimer);
    alignIdleTimer = setTimeout(() => {
      if (!alignActive) disposeAlignWorker();
    }, 90000);
  }

  function align(songPcmBuf, videoPcmBuf, gen) {
    const run = () => new Promise((resolve, reject) => {
      if (isStale(gen)) return reject(makeAbortError());
      const worker = ensureAlignWorker();
      const jobId = ++alignJobSeq;
      if (alignCancelView) Atomics.store(alignCancelView, 0, jobId);

      // Copia compacta em Int16 para transferir sem travar a main thread nem destacar o buffer de reuso.
      const a = songPcmBuf.buffer.slice(songPcmBuf.byteOffset, songPcmBuf.byteOffset + songPcmBuf.byteLength);
      const b = videoPcmBuf.buffer.slice(videoPcmBuf.byteOffset, videoPcmBuf.byteOffset + videoPcmBuf.byteLength);
      alignActive = { jobId, gen, resolve, reject };
      worker.postMessage({ jobId, kind: 'i16', song: a, video: b }, [a, b]);
    });

    const p = alignQueue.then(run, run);
    alignQueue = p.catch(() => {});
    return p;
  }

  function checkSponsorBlock(videoId, gen) {
    if (!videoId || isStale(gen)) return Promise.resolve(null);
    const url = 'https://sponsor.ajay.app/api/skipSegments?videoID=' + encodeURIComponent(videoId) + '&categories=["music_offtopic","intro"]';
    return new Promise((resolve) => {
      const req = https.get(url, { agent: httpsAgent, timeout: 3000 }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return resolve(null);
        }
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => {
          try {
            const arr = JSON.parse(body);
            if (Array.isArray(arr)) {
              for (let i = 0; i < arr.length; i++) {
                const seg = arr[i].segment;
                if (Array.isArray(seg) && seg[0] <= 2.5 && seg[1] > 1.5 && seg[1] <= 90) {
                  return resolve({ offset: Math.round(seg[1] * 10) / 10, method: 'SponsorBlock' });
                }
              }
            }
          } catch (_) {}
          resolve(null);
        });
      });
      activeNetReqs.add(req);
      req.on('close', () => activeNetReqs.delete(req));
      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
    });
  }

  function fetchSubtitlesCues(subUrl, gen) {
    if (!subUrl || !isSafeUpstreamUrl(subUrl) || isStale(gen)) return Promise.resolve([]);
    return new Promise((resolve) => {
      const req = https.get(subUrl, { agent: httpsAgent, timeout: 3500 }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return resolve([]);
        }
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => {
          const cues = [];
          try {
            const subJson = JSON.parse(body);
            const events = Array.isArray(subJson.events) ? subJson.events : [];
            for (let j = 0; j < events.length; j++) {
              const ev = events[j];
              if (ev && Array.isArray(ev.segs) && typeof ev.tStartMs === 'number') {
                const txt = ev.segs.map((s) => s.utf8 || '').join('').replace(/\s+/g, ' ').trim();
                if (txt && txt.length >= 3 && txt.indexOf('[') === -1 && txt.indexOf('♪') === -1) {
                  cues.push({ sec: Math.round((ev.tStartMs / 1000) * 10) / 10, text: txt });
                  if (cues.length >= 60) break;
                }
              }
            }
          } catch (_) {}
          resolve(cues);
        });
      });
      activeNetReqs.add(req);
      req.on('close', () => activeNetReqs.delete(req));
      req.on('error', () => resolve([]));
      req.on('timeout', () => { req.destroy(); resolve([]); });
    });
  }

  async function syncByAudio(song, id, mode, forced, gen) {
    const key = songKey(song) + '|' + id;
    const saved = store.syncs[key];
    if (saved && (!forced || saved.videoId === id)) return saved;
    if (isStale(gen)) throw makeAbortError();

    const plain = splitArtists(song.artist)[0] + ' ' + cleanTitle(song.title);
    const found = await search(plain + ' topic audio', 10, gen);
    let refs = pickReferences(found, song).filter((r) => r.id !== id);
    if (!refs.length) {
      if (isStale(gen)) throw makeAbortError();
      refs = pickReferences(await search(plain + ' lyrics', 10, gen), song).filter((r) => r.id !== id);
    }
    if (!refs.length || isStale(gen)) return null;

    const remember = (videoId, result) => {
      const entry = { at: Date.now(), videoId, match: result.match, segments: result.segments };
      store.syncs[songKey(song) + '|' + videoId] = entry;
      saveStore();
      return entry;
    };

    const refCap = Math.min(900, Math.ceil((song.duration || 360) + 30));
    const vidCap = Math.min(900, Math.max(420, Math.ceil((song.duration || 300) * 2 + 120)));

    const [refAudio, videoAudio] = await Promise.all([
      audioOf(refs[0].id, refCap, gen),
      audioOf(id, vidCap, gen)
    ]);
    if (isStale(gen)) throw makeAbortError();

    let result = await align(refAudio, videoAudio, gen);
    if (result.match >= MIN_MATCH && result.segments.length) return remember(id, result);

    if (refs[1] && !isStale(gen)) {
      const ref2Audio = await audioOf(refs[1].id, refCap, gen);
      result = await align(ref2Audio, videoAudio, gen);
      if (result.match >= MIN_MATCH && result.segments.length) return remember(id, result);
    }

    // O audio do video nao e o desta musica. Num MV isso quer dizer video errado:
    // procura entre os outros resultados um que comprovadamente bata.
    if (!forced && !isStale(gen) && (mode === 'mv' || mode === 'vis')) {
      const others = (await findCandidates(song, mode, gen)).filter((c) => c.id !== id && c.score >= 55).slice(0, 2);
      for (const other of others) {
        if (isStale(gen)) throw makeAbortError();
        try {
          const altAudio = await audioOf(other.id, vidCap, gen);
          const alt = await align(refAudio, altAudio, gen);
          if (alt.match >= 0.3 && alt.segments.length) {
            const entry = remember(other.id, alt);
            store.syncs[key] = entry; // da proxima vez ja sabe para qual trocar
            return entry;
          }
        } catch (err) {
          if (isAbortedError(err)) throw err;
        }
      }
    }
    return null;
  }

  async function startSync(song, id, mode, forced, gen) {
    if (!(song.duration > 0) || isStale(gen)) return null;
    activeSyncCount++;
    abortCacheDownload();
    try {
      return await once('sync:' + gen + ':' + songKey(song) + ':' + id + ':' + (forced ? '1' : '0'), () =>
        syncByAudio(song, id, mode, forced, gen)
      );
    } catch (err) {
      if (!isAbortedError(err)) {
        log('Sincronia por audio falhou em ' + id + ': ' + String(err.message).slice(0, 300));
      }
      return null;
    } finally {
      activeSyncCount = Math.max(0, activeSyncCount - 1);
    }
  }

  // ---- Copia local do video: so comeca depois da sincronia e com ritmo leve ----
  const videoDir = () => path.join(workDir, 'video');
  const videoFile = (info) => path.join(videoDir(), info.id + '.' + info.format + '.' + info.ext);
  const videoKey = (info) => info.id + '.' + info.format + '.' + info.ext;

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) return reject(makeAbortError());
      const t = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(t);
        reject(makeAbortError());
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  function pipeRangeToFile(url, from, to, outHandle, left, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) return reject(makeAbortError());
      if (!isSafeUpstreamUrl(url)) return reject(new Error('unsafe-url'));
      const headers = Object.assign({}, YT_HEADERS, { Range: 'bytes=' + from + '-' + to });
      const req = https.get(url, { agent: httpsAgent, headers, timeout: 15000 }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && left > 0) {
          res.resume();
          let nextUrl;
          try { nextUrl = new URL(res.headers.location, url).href; } catch (_) { return reject(new Error('unsafe-url')); }
          if (!isSafeUpstreamUrl(nextUrl)) return reject(new Error('unsafe-url'));
          return pipeRangeToFile(nextUrl, from, to, outHandle, left - 1, signal).then(resolve, reject);
        }
        if (res.statusCode !== 206) {
          res.resume();
          return reject(new Error('http-' + res.statusCode));
        }
        const total = parseInt(String(res.headers['content-range'] || '').split('/')[1], 10) || 0;
        if (!total || total > MAX_FILE) {
          res.resume();
          return reject(new Error('size'));
        }
        let written = 0;
        let writing = Promise.resolve();
        let failed = false;
        res.on('data', (chunk) => {
          if (failed) return;
          if (signal && signal.aborted) {
            failed = true;
            req.destroy();
            return;
          }
          res.pause();
          writing = writing.then(() => outHandle.write(chunk)).then(() => {
            written += chunk.length;
            if (!failed) res.resume();
          }).catch((err) => {
            failed = true;
            req.destroy();
            reject(err);
          });
        });
        res.on('error', (err) => { failed = true; reject(err); });
        res.on('aborted', () => { failed = true; reject(makeAbortError()); });
        res.on('end', () => {
          writing.then(() => {
            if (!failed) resolve({ written, total });
          }).catch(reject);
        });
      });

      const onAbort = () => req.destroy(makeAbortError());
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      activeNetReqs.add(req);
      req.on('close', () => {
        activeNetReqs.delete(req);
        if (signal) signal.removeEventListener('abort', onAbort);
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
    });
  }

  async function pruneVideoCache() {
    try {
      const dir = videoDir();
      const names = (await fs.promises.readdir(dir)).filter((f) => /^[\w-]{11}\.[\w-]+\.(mp4|webm)$/.test(f));
      const items = [];
      for (const name of names) {
        const full = path.join(dir, name);
        try {
          const st = await fs.promises.stat(full);
          items.push({ f: full, t: st.mtimeMs, size: st.size });
        } catch (_) {}
      }
      items.sort((a, b) => b.t - a.t);
      let used = 0;
      for (let i = 0; i < items.length; i++) {
        used += items[i].size;
        if (i > 0 && (i >= KEEP_FILES || used > KEEP_BYTES)) {
          await fs.promises.unlink(items[i].f).catch(() => {});
        }
      }
    } catch (_) {}
  }

  function scheduleLocalCopy(info, gen, delayMs) {
    if (disposed || !info || isStale(gen)) return;
    if (videoKey(info) !== activeVideoKey) return;
    abortCacheDownload();
    cacheDelayTimer = setTimeout(() => {
      cacheDelayTimer = null;
      if (disposed || isStale(gen) || activeSyncCount > 0 || videoKey(info) !== activeVideoKey) return;
      keepLocalCopy(info, gen);
    }, delayMs);
  }

  function keepLocalCopy(info, gen) {
    const file = videoFile(info);
    const key = videoKey(info);
    const ac = new AbortController();
    cacheDownloadAbort = ac;
    const { signal } = ac;

    once('file:' + file, async () => {
      try {
        await fs.promises.access(file);
        return; // ja existe no disco
      } catch (_) {}

      const temp = file + '.part';
      await fs.promises.mkdir(videoDir(), { recursive: true });
      const out = await fs.promises.open(temp, 'w');
      try {
        let at = 0;
        let total = Infinity;
        let currentUrl = info.url;
        let refreshed = false;

        while (at < total) {
          if (signal.aborted || isStale(gen) || activeSyncCount > 0 || key !== activeVideoKey) {
            throw makeAbortError();
          }
          // Cede banda enquanto o player esta puxando um trecho da rede.
          while (activeProxyCount > 0) {
            await sleep(120, signal);
          }
          let got;
          try {
            got = await pipeRangeToFile(currentUrl, at, at + CACHE_CHUNK - 1, out, 3, signal);
          } catch (err) {
            if ((err.message === 'http-403' || err.message === 'http-410') && !refreshed && !signal.aborted) {
              refreshed = true;
              const fresh = await videoInfo(info.id, info.height, true, gen);
              currentUrl = fresh.url;
              continue;
            }
            throw err;
          }
          if (!got.total || got.total > MAX_FILE || !got.written) throw new Error('size');
          total = got.total;
          at += got.written;
          if (at < total) await sleep(60, signal);
        }
        await out.close();
        await fs.promises.rename(temp, file);
        await pruneVideoCache();
      } catch (err) {
        await out.close().catch(() => {});
        await fs.promises.unlink(temp).catch(() => {});
        throw err;
      } finally {
        if (cacheDownloadAbort === ac) cacheDownloadAbort = null;
      }
    }).catch((err) => {
      if (!isAbortedError(err)) log('Copia local de ' + info.id + ' falhou: ' + err.message);
    });
  }

  // ---- Tokens de midia emitidos somente por RPC autorizado ----------------
  function pruneMap(map, maxSize) {
    const now = Date.now();
    for (const [k, v] of map) {
      if (v.expiresAt <= now) map.delete(k);
    }
    while (map.size > maxSize) map.delete(map.keys().next().value);
  }

  function mediaUrl(kind, tok) {
    return 'http://127.0.0.1:' + serverPort + '/media/' + sessionSecret + '/' + kind + '/' + tok;
  }

  function issueStreamUrl(info) {
    const tok = crypto.randomBytes(16).toString('hex');
    streamTokens.set(tok, { info, expiresAt: Date.now() + TOKEN_TTL });
    pruneMap(streamTokens, MAX_STREAM_TOKENS);
    return mediaUrl('stream', tok);
  }

  function issueThumbUrl(id) {
    if (!VIDEO_ID.test(id)) return '';
    const now = Date.now();
    for (const [k, v] of thumbTokens) {
      if (v.id === id && v.expiresAt > now + 60000) return mediaUrl('thumb', k);
    }
    const tok = crypto.randomBytes(16).toString('hex');
    thumbTokens.set(tok, { id, expiresAt: now + TOKEN_TTL });
    pruneMap(thumbTokens, MAX_THUMB_TOKENS);
    return mediaUrl('thumb', tok);
  }

  async function sendLocal(file, req, res) {
    let size;
    try {
      size = (await fs.promises.stat(file)).size;
    } catch (_) {
      return false;
    }
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    const from = m ? Number(m[1]) : 0;
    const to = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (from > to || from >= size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size, 'X-Content-Type-Options': 'nosniff' });
      res.end();
      return true;
    }
    const headers = {
      'Content-Type': file.endsWith('.webm') ? 'video/webm' : 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': to - from + 1
    };
    if (m) headers['Content-Range'] = 'bytes ' + from + '-' + to + '/' + size;
    res.writeHead(m ? 206 : 200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    const stream = fs.createReadStream(file, { start: from, end: to });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
    return true;
  }

  function proxyVideoStream(entry, clientReq, clientRes, retried) {
    const info = entry.info;
    let proxyReleased = false;
    activeProxyCount++;
    const releaseProxy = () => {
      if (proxyReleased) return;
      proxyReleased = true;
      activeProxyCount = Math.max(0, activeProxyCount - 1);
    };
    clientRes.once('close', releaseProxy);
    clientRes.once('finish', releaseProxy);

    const open = (targetUrl, left) => {
      const fail = (code) => {
        releaseProxy();
        if (!clientRes.headersSent) clientRes.writeHead(code, { 'X-Content-Type-Options': 'nosniff' });
        clientRes.end();
      };
      if (left <= 0 || disposed || !isSafeUpstreamUrl(targetUrl)) return fail(502);

      const headers = Object.assign({}, YT_HEADERS);
      // Em pedacos: logo que a copia local fica pronta, o resto do video ja sai do disco.
      const range = /^bytes=(\d+)-(\d*)$/.exec(clientReq.headers.range || '');
      if (range) {
        const from = Number(range[1]);
        const to = from + PROXY_CHUNK - 1;
        headers.Range = 'bytes=' + from + '-' + (range[2] ? Math.min(Number(range[2]), to) : to);
      }

      let upstream;
      try {
        upstream = https.request(targetUrl, {
          method: clientReq.method === 'HEAD' ? 'HEAD' : 'GET',
          agent: httpsAgent,
          headers,
          timeout: 15000
        });
      } catch (_) {
        return fail(400);
      }
      activeNetReqs.add(upstream);
      const abort = () => upstream.destroy();
      clientRes.once('close', abort);
      upstream.on('close', () => activeNetReqs.delete(upstream));
      upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
      upstream.on('error', () => { try { fail(502); } catch (_) {} });
      upstream.on('response', (res) => {
        if ([301, 302, 303, 307, 308].indexOf(res.statusCode) !== -1 && res.headers.location) {
          res.resume();
          let nextUrl;
          try { nextUrl = new URL(res.headers.location, targetUrl).href; } catch (_) { return fail(502); }
          if (!isSafeUpstreamUrl(nextUrl)) return fail(502);
          return open(nextUrl, left - 1);
        }
        // Link vencido ou recusado num token ja autenticado: renova uma vez.
        if ((res.statusCode === 403 || res.statusCode === 410) && !retried) {
          res.resume();
          releaseProxy();
          return videoInfo(info.id, info.height, true, 0).then(
            (fresh) => {
              if (disposed || clientRes.destroyed || clientRes.writableEnded) return;
              entry.info = fresh;
              return proxyVideoStream(entry, clientReq, clientRes, true);
            },
            () => fail(502)
          );
        }
        const out = {
          'Content-Type': res.headers['content-type'] || (info.ext === 'webm' ? 'video/webm' : 'video/mp4'),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff'
        };
        if (res.headers['content-length']) out['Content-Length'] = res.headers['content-length'];
        if (res.headers['content-range']) out['Content-Range'] = res.headers['content-range'];
        if (!clientRes.headersSent) clientRes.writeHead(res.statusCode || 200, out);
        if (clientReq.method === 'HEAD') {
          res.resume();
          return clientRes.end();
        }
        res.on('error', () => clientRes.end());
        res.pipe(clientRes);
      });
      upstream.end();
    };
    open(info.url, 5);
  }

  function serveThumb(id, req, res) {
    const cached = thumbCache.get(id);
    if (cached) {
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': cached.length,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(req.method === 'HEAD' ? undefined : cached);
    }

    const upstream = https.get('https://i.ytimg.com/vi/' + id + '/mqdefault.jpg', { agent: httpsAgent, timeout: 5000 }, (img) => {
      if (img.statusCode !== 200) {
        img.resume();
        if (!res.headersSent) res.writeHead(img.statusCode || 502, { 'X-Content-Type-Options': 'nosniff' });
        return res.end();
      }
      const chunks = [];
      let total = 0;
      img.on('data', (d) => {
        total += d.length;
        if (total <= 512 * 1024) chunks.push(d);
      });
      img.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      img.on('end', () => {
        const buf = Buffer.concat(chunks, Math.min(total, 512 * 1024));
        if (buf.length && total <= 512 * 1024) {
          if (thumbCache.size >= MAX_THUMB_CACHE) thumbCache.delete(thumbCache.keys().next().value);
          thumbCache.set(id, buf);
        }
        if (!res.headersSent) {
          res.writeHead(200, {
            'Content-Type': 'image/jpeg',
            'Content-Length': buf.length,
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff'
          });
        }
        res.end(req.method === 'HEAD' ? undefined : buf);
      });
    });
    activeNetReqs.add(upstream);
    upstream.on('close', () => activeNetReqs.delete(upstream));
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
  }

  function isAllowedOriginAndReferer(req) {
    const origin = req.headers.origin;
    if (origin !== undefined) {
      const norm = canonicalOrigin(origin);
      if (!norm || !allowedOrigins.has(norm)) return false;
    }
    const referer = req.headers.referer;
    if (referer !== undefined && referer !== '') {
      let refUrl;
      try {
        refUrl = new URL(referer);
      } catch (_) {
        return false;
      }
      const norm = canonicalOrigin(referer);
      const okOrigin = Boolean(norm && allowedOrigins.has(norm));
      const okFile = allowedProtocol === 'file:' && refUrl.protocol === 'file:';
      if (!okOrigin && !okFile) return false;
    }
    return true;
  }

  function deny(res, code) {
    res.writeHead(code, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end();
  }

  // Servidor local restrito a midia ja autorizada por RPC: sem CORS coringa, sem rotas de controle.
  async function handleMediaRequest(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return deny(res, 405);
    if (!isLoopbackAddress(req.socket && req.socket.remoteAddress)) return deny(res, 403);

    // Anti-DNS-rebinding: exige exatamente 127.0.0.1:<porta>.
    const host = String(req.headers.host || '').toLowerCase();
    if (host !== '127.0.0.1:' + serverPort) return deny(res, 403);

    if (!isAllowedOriginAndReferer(req)) return deny(res, 403);

    let parsed;
    try {
      parsed = new URL(req.url || '/', 'http://127.0.0.1:' + serverPort);
    } catch (_) {
      return deny(res, 400);
    }

    // Formato obrigatorio: /media/<sessionSecret>/<stream|thumb>/<opaqueToken>
    const parts = parsed.pathname.split('/');
    if (parts.length !== 5 || parts[0] !== '' || parts[1] !== 'media') return deny(res, 403);
    const gotSecret = parts[2];
    const kind = parts[3];
    const tok = parts[4];

    if (!HEX_SECRET.test(gotSecret) || !safeEqual(gotSecret, sessionSecret)) return deny(res, 403);
    if ((kind !== 'stream' && kind !== 'thumb') || !HEX_TOKEN.test(tok)) return deny(res, 404);

    // Se o navegador enviar Fetch Metadata, bloqueia fetch()/XHR/iframe/document.
    const dest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
    if (dest) {
      if (kind === 'stream' && dest !== 'video') return deny(res, 403);
      if (kind === 'thumb' && dest !== 'image') return deny(res, 403);
    }

    const now = Date.now();
    if (kind === 'stream') {
      const entry = streamTokens.get(tok);
      if (!entry || entry.expiresAt <= now) {
        streamTokens.delete(tok);
        return deny(res, 404);
      }
      const servedLocal = await sendLocal(videoFile(entry.info), req, res);
      if (servedLocal) return;
      return proxyVideoStream(entry, req, res, false);
    }

    const thumb = thumbTokens.get(tok);
    if (!thumb || thumb.expiresAt <= now) {
      thumbTokens.delete(tok);
      return deny(res, 404);
    }
    return serveThumb(thumb.id, req, res);
  }

  function ensureMediaServer() {
    if (server && serverPort) return Promise.resolve(serverPort);
    if (serverPromise) return serverPromise;
    serverPromise = new Promise((resolve, reject) => {
      const s = http.createServer((req, res) => {
        handleMediaRequest(req, res).catch(() => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
      });
      s.once('error', (err) => {
        serverPromise = null;
        logError('Servidor de midia indisponivel: ' + err.message);
        reject(err);
      });
      s.listen(0, '127.0.0.1', () => {
        if (disposed) {
          try { s.close(); } catch (_) {}
          return reject(makeAbortError());
        }
        server = s;
        serverPort = s.address().port;
        resolve(serverPort);
      });
    });
    return serverPromise;
  }

  // ---- Controladores RPC do host (autenticados pelo IPC do Folia) ----------
  async function rpcResolve(input) {
    const req = input && typeof input === 'object' ? input : {};
    registerClientOrigin(req.origin, req.protocol);

    const song = normalizeSong(req);
    const id = String(req.v || '').trim();
    const mode = String(req.mode || 'mv').trim() || 'mv';
    const height = parseHeight(req.q);
    if (id && !VIDEO_ID.test(id)) return { ok: false, error: 'bad-id' };
    if (!song.title) return { ok: false, error: 'no-title' };

    const gen = ++activeGen;
    cancelGeneration(gen);

    try {
      await ensureMediaServer();
      const list = await findCandidates(song, mode, gen).catch((err) => {
        if (isAbortedError(err)) throw err;
        if (id) return [];
        throw err;
      });
      if (isStale(gen)) return { ok: false, aborted: true };

      const tries = id ? [id] : list.slice(0, 3).map((c) => c.id);
      let info = null;
      let error = 'not-found';
      // Bloqueado na regiao, removido ou com idade: passa para o proximo.
      for (const v of tries) {
        if (isStale(gen)) return { ok: false, aborted: true };
        try {
          info = await videoInfo(v, height, false, gen);
          break;
        } catch (err) {
          if (isAbortedError(err)) return { ok: false, aborted: true };
          error = err.message;
        }
      }

      const candidates = list.map((c) => ({
        id: c.id,
        title: c.title,
        channel: c.channel,
        duration: c.duration,
        score: c.score,
        thumbUrl: issueThumbUrl(c.id)
      }));

      if (!info) return { ok: false, error, candidates };
      if (isStale(gen)) return { ok: false, aborted: true };

      activeVideoKey = videoKey(info);
      const streamUrl = issueStreamUrl(info);
      const saved = song.duration > 0 ? store.syncs[songKey(song) + '|' + info.id] : null;
      const forced = Boolean(id);
      const cachedSync = saved && (!forced || saved.videoId === info.id) && saved.videoId === info.id
        ? { method: 'audio', videoId: saved.videoId, match: saved.match, segments: saved.segments }
        : null;

      if (cachedSync) scheduleLocalCopy(info, gen, 2500);

      return {
        ok: true,
        gen,
        video: {
          id: info.id,
          title: info.title,
          channel: info.channel,
          duration: info.duration,
          thumbUrl: issueThumbUrl(info.id)
        },
        candidates,
        streamUrl,
        cachedSync
      };
    } catch (err) {
      if (isAbortedError(err)) return { ok: false, aborted: true };
      return { ok: false, error: String((err && err.message) || err) };
    }
  }

  async function rpcPrepareStream(input) {
    const req = input && typeof input === 'object' ? input : {};
    registerClientOrigin(req.origin, req.protocol);

    const id = String(req.v || '').trim();
    const height = parseHeight(req.q);
    const fresh = Boolean(req.fresh);
    if (!VIDEO_ID.test(id)) return { ok: false, error: 'bad-id' };

    const gen = activeGen;
    try {
      await ensureMediaServer();
      const info = await videoInfo(id, height, fresh, gen);
      if (isStale(gen)) return { ok: false, aborted: true };
      activeVideoKey = videoKey(info);
      const streamUrl = issueStreamUrl(info);
      if (activeSyncCount === 0) scheduleLocalCopy(info, gen, 2500);
      return {
        ok: true,
        streamUrl,
        video: {
          id: info.id,
          title: info.title,
          channel: info.channel,
          duration: info.duration,
          thumbUrl: issueThumbUrl(info.id)
        }
      };
    } catch (err) {
      if (isAbortedError(err)) return { ok: false, aborted: true };
      return { ok: false, error: String((err && err.message) || err) };
    }
  }

  async function rpcSync(input) {
    const req = input && typeof input === 'object' ? input : {};
    registerClientOrigin(req.origin, req.protocol);

    const song = normalizeSong(req);
    const id = String(req.v || '').trim();
    const mode = String(req.mode || 'mv').trim() || 'mv';
    const height = parseHeight(req.q);
    const forced = Boolean(req.forced);
    const fresh = Boolean(req.fresh);
    const gen = Number(req.gen) || activeGen;

    if (!VIDEO_ID.test(id)) return { ok: false, error: 'bad-id' };
    if (isStale(gen)) return { ok: false, aborted: true };

    if (fresh) delete store.syncs[songKey(song) + '|' + id];

    const audio = await startSync(song, id, mode, forced, gen);
    if (isStale(gen)) return { ok: false, aborted: true };

    if (audio) {
      let switched = null;
      if (audio.videoId !== id) {
        try {
          await ensureMediaServer();
          const altInfo = await videoInfo(audio.videoId, height, false, gen);
          if (!isStale(gen)) {
            activeVideoKey = videoKey(altInfo);
            switched = {
              video: {
                id: altInfo.id,
                title: altInfo.title,
                channel: altInfo.channel,
                duration: altInfo.duration,
                thumbUrl: issueThumbUrl(altInfo.id)
              },
              streamUrl: issueStreamUrl(altInfo)
            };
            scheduleLocalCopy(altInfo, gen, 1500);
          }
        } catch (_) {}
      } else {
        const curInfo = infoCache.get(id + ':' + height);
        if (curInfo) scheduleLocalCopy(curInfo, gen, 1500);
      }
      return {
        ok: true,
        method: 'audio',
        videoId: audio.videoId,
        match: audio.match,
        segments: audio.segments,
        switched
      };
    }

    const info = await videoInfo(id, height, false, gen).catch(() => null);
    if (!info || isStale(gen)) return { ok: false, aborted: isStale(gen) };
    const [sponsorBlock, cues] = await Promise.all([
      checkSponsorBlock(id, gen),
      fetchSubtitlesCues(info.subUrl, gen)
    ]);
    if (isStale(gen)) return { ok: false, aborted: true };
    scheduleLocalCopy(info, gen, 1500);
    return { ok: true, method: '', videoId: id, sponsorBlock, cues, chapters: info.chapters };
  }

  function rpcCancel() {
    const gen = ++activeGen;
    activeVideoKey = '';
    cancelGeneration(gen);
    return { ok: true };
  }

  loadStore();

  if (api && api.rpc && typeof api.rpc.handle === 'function') {
    api.rpc.handle('resolve', rpcResolve);
    api.rpc.handle('prepareStream', rpcPrepareStream);
    api.rpc.handle('sync', rpcSync);
    api.rpc.handle('cancel', rpcCancel);
  } else {
    logError('Host RPC indisponivel; atualize o Folia para usar yt-bg-stream.');
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    activeGen++;
    activeVideoKey = '';
    clearTimeout(saveTimer);
    abortCacheDownload();
    disposeAlignWorker();
    while (ytDlpQueue.length) ytDlpQueue.shift().reject(makeAbortError());
    activeChildren.forEach((entry) => killChild(entry.child));
    activeChildren.clear();
    activeNetReqs.forEach((r) => { try { r.destroy(); } catch (_) {} });
    activeNetReqs.clear();
    streamTokens.clear();
    thumbTokens.clear();
    thumbCache.clear();
    httpsAgent.destroy();
    if (server) {
      try { server.close(); } catch (_) {}
      if (server.closeAllConnections) {
        try { server.closeAllConnections(); } catch (_) {}
      }
      server = null;
      serverPort = 0;
    }
  }

  if (api && typeof api.onDispose === 'function') {
    api.onDispose(dispose);
  }

  return dispose;
};
