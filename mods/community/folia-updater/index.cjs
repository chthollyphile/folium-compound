'use strict';

const fs = require('fs');
const os = require('os');
const netMod = require('net');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const REPO = 'chthollyphile/folia-major';
const BUNDLE_ID = 'top.izuna.foliamajor';
const META_URL = 'https://github.com/' + REPO + '/releases/latest/download/latest-mac.yml';
const READY_SCHEMA_VERSION = 2;
const META_TIMEOUT_MS = 15_000;
const CONNECT_TIMEOUT_MS = 20_000;
const MAX_META_BYTES = 256 * 1024;
const MAX_PACKAGE_BYTES = 1024 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const MAX_NOTES_LENGTH = 8000;
const PROGRESS_THROTTLE_MS = 250;
const STALL_TIMEOUT_MS = 60_000;

const SAFE_VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.+-]{1,40})?$/;
const SAFE_ASSET_NAME_RE = /^Folia-[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.+-]{1,40})?-(?:arm64|x64|universal)\.zip$/;
const SAFE_SHA512_BASE64_RE = /^[A-Za-z0-9+/]{86}==$/;

let electronOverride = null;
let targetAppPathOverride = undefined;
let allowInsecureLocalFetchForTest = false;

function setElectron(mock) {
  electronOverride = mock;
}

function setTargetAppPath(mockPath) {
  targetAppPathOverride = mockPath;
}

function setAllowInsecureLocalFetchForTest(val) {
  allowInsecureLocalFetchForTest = Boolean(val);
}

function getElectron() {
  if (electronOverride) return electronOverride;
  return require('electron');
}

function createCodedError(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function stripQuotes(val) {
  const s = String(val || '').trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1);
  }
  return s;
}

function isPrivateOrLocalHostname(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipType = netMod.isIP(host);
  if (ipType === 4) {
    const parts = host.split('.').map((n) => Number(n));
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (ipType === 6) {
    if (host === '::' || host === '::1') return true;
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
    if (host.startsWith('::ffff:')) {
      return isPrivateOrLocalHostname(host.slice('::ffff:'.length));
    }
    return false;
  }
  return false;
}

function isOfficialGithubHost(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase();
  return (
    host === 'github.com' ||
    host.endsWith('.github.com') ||
    host === 'githubusercontent.com' ||
    host.endsWith('.githubusercontent.com')
  );
}

function validateRemoteUrl(rawUrl, { officialGithubOnly = false, allowTestLocal = false } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    throw createCodedError('invalid-url', '无效的下载地址');
  }

  if (parsed.username || parsed.password) {
    throw createCodedError('invalid-url', '地址不得包含用户名或密码');
  }

  if (allowTestLocal) {
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw createCodedError('invalid-protocol', `不支持的协议: ${parsed.protocol}`);
    }
    return parsed.toString();
  }

  if (parsed.protocol !== 'https:') {
    throw createCodedError('insecure-protocol', '只允许使用 HTTPS 下载更新');
  }

  if (isPrivateOrLocalHostname(parsed.hostname)) {
    throw createCodedError('blocked-host', '拒绝连接到本机或内网地址');
  }

  if (officialGithubOnly && !isOfficialGithubHost(parsed.hostname)) {
    throw createCodedError('unexpected-redirect-host', `官方直连跳转到非 GitHub 域名: ${parsed.hostname}`);
  }

  return parsed.toString();
}

function normalizeMirror(raw, { allowTestLocal = allowInsecureLocalFetchForTest } = {}) {
  const s = String(raw || '').trim();
  if (!s) return '';
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return '';
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return '';
  }
  if (!allowTestLocal) {
    if (parsed.protocol !== 'https:') return '';
    if (isPrivateOrLocalHostname(parsed.hostname)) return '';
  } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return '';
  }
  const pathname = parsed.pathname.endsWith('/') ? parsed.pathname : parsed.pathname + '/';
  return parsed.origin + pathname;
}

function parseLatestYml(text) {
  const lines = String(text || '').split(/\r?\n/);
  let version = '';
  let releaseDate = '';
  const files = [];
  let inFiles = false;
  let currentFile = null;
  let inNotes = false;
  const noteLines = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (inNotes) {
      if (/^[a-zA-Z0-9_-]+:\s*/.test(line)) {
        inNotes = false;
      } else {
        noteLines.push(line.startsWith('  ') ? line.slice(2) : line);
        continue;
      }
    }

    if (inFiles) {
      if (/^[a-zA-Z0-9_-]+:\s*/.test(line)) {
        inFiles = false;
        currentFile = null;
      } else {
        const urlMatch = line.match(/^\s*-\s*url:\s*(.+)$/);
        if (urlMatch) {
          currentFile = { url: stripQuotes(urlMatch[1]), sha512: '', size: 0 };
          files.push(currentFile);
          continue;
        }
        if (currentFile) {
          const shaMatch = line.match(/^\s+sha512:\s*(.+)$/);
          if (shaMatch) {
            currentFile.sha512 = stripQuotes(shaMatch[1]);
            continue;
          }
          const sizeMatch = line.match(/^\s+size:\s*(\d+)/);
          if (sizeMatch) {
            currentFile.size = Number(sizeMatch[1]);
            continue;
          }
        }
        continue;
      }
    }

    const verMatch = line.match(/^version:\s*(.+)$/);
    if (verMatch) {
      version = stripQuotes(verMatch[1]);
      continue;
    }

    const dateMatch = line.match(/^releaseDate:\s*(.+)$/);
    if (dateMatch) {
      releaseDate = stripQuotes(dateMatch[1]);
      continue;
    }

    if (/^files:\s*$/.test(line)) {
      inFiles = true;
      currentFile = null;
      continue;
    }

    if (/^releaseNotes:\s*\|[-+]?\s*$/.test(line)) {
      inNotes = true;
      continue;
    }
  }

  let notes = noteLines.join('\n').trim();
  if (notes.length > MAX_NOTES_LENGTH) {
    notes = notes.slice(0, MAX_NOTES_LENGTH) + '\n…';
  }

  return { version, releaseDate, notes, files };
}

function validateMetadataAndAsset(meta, arch = process.arch) {
  if (!meta || !SAFE_VERSION_RE.test(String(meta.version || ''))) {
    throw createCodedError('invalid-meta', '版本清单中的版本号格式无效');
  }
  const asset = pickAsset(meta, arch);
  if (!asset) {
    throw createCodedError('no-asset', `未找到适用于 ${arch} 的安装包`);
  }
  const assetName = String(asset.url || '');
  if (!SAFE_ASSET_NAME_RE.test(assetName) || path.basename(assetName) !== assetName) {
    throw createCodedError('invalid-asset-name', '版本清单中的安装包文件名不合法');
  }
  if (!SAFE_SHA512_BASE64_RE.test(String(asset.sha512 || ''))) {
    throw createCodedError('missing-sha512', '版本清单缺少有效的官方 SHA-512 校验值');
  }
  if (!Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_PACKAGE_BYTES) {
    throw createCodedError('invalid-asset-size', '版本清单中的安装包大小无效或超出安全上限');
  }
  return {
    version: meta.version,
    releaseDate: meta.releaseDate,
    notes: meta.notes,
    asset: {
      url: assetName,
      sha512: asset.sha512,
      size: asset.size,
    },
  };
}

function parseVersionParts(raw) {
  const cleaned = String(raw || '').trim().replace(/^v/i, '');
  const dashIdx = cleaned.indexOf('-');
  const coreStr = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const preStr = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : '';
  const core = coreStr.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) ? n : 0;
  });
  return { core, pre: preStr };
}

function compareVersions(a, b) {
  const va = parseVersionParts(a);
  const vb = parseVersionParts(b);
  const len = Math.max(va.core.length, vb.core.length);
  for (let i = 0; i < len; i += 1) {
    const na = va.core[i] || 0;
    const nb = vb.core[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  if (!va.pre && vb.pre) return 1;
  if (va.pre && !vb.pre) return -1;
  if (va.pre === vb.pre) return 0;
  return va.pre > vb.pre ? 1 : -1;
}

function pickAsset(meta, arch = process.arch) {
  if (!meta || !Array.isArray(meta.files)) return null;
  const exactName = `Folia-${meta.version}-${arch}.zip`;
  const exact = meta.files.find((f) => f && f.url === exactName);
  if (exact) return exact;
  const suffix = `-${arch}.zip`;
  return meta.files.find((f) => f && typeof f.url === 'string' && f.url.endsWith(suffix)) || null;
}

function isRedirectStatus(status) {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

function createElectronNetAdapter(netModule) {
  if (!netModule || typeof netModule.request !== 'function') return null;

  return function electronNetRequest({
    url,
    headers = {},
    signal,
    officialGithubOnly = false,
    allowTestLocal = allowInsecureLocalFetchForTest,
    maxRedirects = MAX_REDIRECTS,
  }) {
    return new Promise((resolve, reject) => {
      let currentUrl;
      try {
        currentUrl = validateRemoteUrl(url, { officialGithubOnly, allowTestLocal });
      } catch (err) {
        reject(err);
        return;
      }

      if (signal && signal.aborted) {
        reject(createCodedError('aborted', '请求已取消'));
        return;
      }

      let settled = false;
      let hops = 0;
      let redirectErr = null;
      let abortedBySignal = false;
      let activeResponse = null;

      const req = netModule.request({
        method: 'GET',
        url: currentUrl,
        redirect: 'manual',
      });

      for (const [k, v] of Object.entries(headers || {})) {
        if (v !== undefined && v !== null) {
          req.setHeader(k, String(v));
        }
      }

      const cleanupSignal = () => {
        if (signal) signal.removeEventListener('abort', onSignalAbort);
      };

      const onSignalAbort = () => {
        abortedBySignal = true;
        try {
          req.abort();
        } catch (_) {}
        if (activeResponse && typeof activeResponse.destroy === 'function') {
          try {
            activeResponse.destroy(createCodedError('aborted', '请求已取消'));
          } catch (_) {}
        }
        if (!settled) {
          settled = true;
          cleanupSignal();
          reject(createCodedError('aborted', '请求已取消'));
        }
      };

      if (signal) {
        signal.addEventListener('abort', onSignalAbort, { once: true });
      }

      req.on('redirect', (_statusCode, _method, redirectUrl) => {
        try {
          hops += 1;
          if (hops > maxRedirects) {
            throw createCodedError('too-many-redirects', '重定向次数过多');
          }
          const nextRaw = new URL(String(redirectUrl || ''), currentUrl).toString();
          currentUrl = validateRemoteUrl(nextRaw, { officialGithubOnly, allowTestLocal });
          req.followRedirect();
        } catch (err) {
          redirectErr = err;
          try {
            req.abort();
          } catch (_) {}
        }
      });

      req.on('response', (response) => {
        if (settled) return;
        settled = true;
        activeResponse = response;

        const rawHeaders = response.headers || {};
        const headerAccessor = {
          get(name) {
            const val = rawHeaders[String(name || '').toLowerCase()];
            if (Array.isArray(val)) return val.join(', ');
            return val === undefined ? null : String(val);
          },
        };

        // Attach listeners synchronously inside the response callback because
        // Electron's IncomingMessage may emit data/end before async iteration begins.
        const queue = [];
        let done = false;
        let streamErr = null;
        let wake = null;

        const notify = () => {
          if (wake) {
            const fn = wake;
            wake = null;
            fn();
          }
        };

        const cleanupStreamListeners = () => {
          response.removeListener('data', onData);
          response.removeListener('end', onEnd);
          response.removeListener('error', onErr);
          response.removeListener('aborted', onAborted);
          response.removeListener('close', onEnd);
          if (signal) signal.removeEventListener('abort', onStreamAbort);
          cleanupSignal();
        };

        const onData = (chunk) => {
          queue.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          notify();
        };
        const onEnd = () => {
          done = true;
          notify();
        };
        const onErr = (err) => {
          streamErr = err || createCodedError('stream-error', '网络传输中断');
          done = true;
          notify();
        };
        const onAborted = () => {
          if (!streamErr) {
            streamErr = abortedBySignal
              ? createCodedError('aborted', '请求已取消')
              : createCodedError('stream-aborted', '连接被中断');
          }
          done = true;
          notify();
        };
        const onStreamAbort = () => {
          abortedBySignal = true;
          done = true;
          notify();
        };

        response.on('data', onData);
        response.once('end', onEnd);
        response.once('error', onErr);
        response.once('aborted', onAborted);
        response.once('close', onEnd);
        if (signal) signal.addEventListener('abort', onStreamAbort, { once: true });

        const bodyStream = {
          async *[Symbol.asyncIterator]() {
            try {
              while (true) {
                if (abortedBySignal || (signal && signal.aborted)) {
                  throw createCodedError('aborted', '请求已取消');
                }
                if (queue.length > 0) {
                  yield queue.shift();
                  continue;
                }
                if (streamErr) throw streamErr;
                if (done) break;
                await new Promise((r) => {
                  wake = r;
                });
              }
            } finally {
              cleanupStreamListeners();
              if (!done) {
                try {
                  req.abort();
                } catch (_) {}
              }
            }
          },
          cancel() {
            cleanupStreamListeners();
            try {
              req.abort();
            } catch (_) {}
            return Promise.resolve();
          },
        };

        const status = Number(response.statusCode) || 0;
        resolve({
          res: {
            ok: status >= 200 && status < 300,
            status,
            headers: headerAccessor,
            body: bodyStream,
            async text() {
              const chunks = [];
              for await (const c of bodyStream) chunks.push(c);
              return Buffer.concat(chunks).toString('utf8');
            },
          },
          finalUrl: currentUrl,
        });
      });

      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        cleanupSignal();
        if (redirectErr) {
          reject(redirectErr);
        } else if (abortedBySignal || (signal && signal.aborted)) {
          reject(createCodedError('aborted', '请求已取消'));
        } else {
          reject(err);
        }
      });

      req.on('abort', () => {
        if (settled) return;
        settled = true;
        cleanupSignal();
        if (redirectErr) {
          reject(redirectErr);
        } else {
          reject(createCodedError('aborted', '请求已取消'));
        }
      });

      req.end();
    });
  };
}

async function fetchWithSafeRedirects({
  url,
  fetchImpl,
  electronRequest = null,
  headers = {},
  signal,
  officialGithubOnly = false,
  allowTestLocal = allowInsecureLocalFetchForTest,
  maxRedirects = MAX_REDIRECTS,
}) {
  if (typeof electronRequest === 'function') {
    return await electronRequest({
      url,
      headers,
      signal,
      officialGithubOnly,
      allowTestLocal,
      maxRedirects,
    });
  }

  let currentUrl = validateRemoteUrl(url, { officialGithubOnly, allowTestLocal });
  for (let hops = 0; hops <= maxRedirects; hops += 1) {
    if (signal && signal.aborted) {
      throw createCodedError('aborted', '请求已取消');
    }
    const res = await fetchImpl(currentUrl, {
      headers,
      redirect: 'manual',
      signal,
    });
    if (isRedirectStatus(res.status)) {
      const loc = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
      if (res.body && typeof res.body.cancel === 'function') {
        res.body.cancel().catch(() => {});
      }
      if (!loc) {
        throw createCodedError(`http-${res.status}`, `重定向响应缺少 Location（HTTP ${res.status}）`);
      }
      if (hops === maxRedirects) {
        throw createCodedError('too-many-redirects', '重定向次数过多');
      }
      const nextRaw = new URL(loc, currentUrl).toString();
      currentUrl = validateRemoteUrl(nextRaw, { officialGithubOnly, allowTestLocal });
      continue;
    }
    return { res, finalUrl: currentUrl };
  }
  throw createCodedError('too-many-redirects', '重定向次数过多');
}

async function readResponseTextWithLimit(res, maxBytes, signal) {
  const clHeader = res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : null;
  if (clHeader !== null && clHeader !== undefined && clHeader !== '') {
    const cl = Number(clHeader);
    if (Number.isFinite(cl) && cl > maxBytes) {
      throw createCodedError('meta-too-large', '版本清单体积超过安全上限');
    }
  }

  if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      if (signal && signal.aborted) {
        throw createCodedError('aborted', '请求已取消');
      }
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        throw createCodedError('meta-too-large', '版本清单体积超过安全上限');
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  const text = await res.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw createCodedError('meta-too-large', '版本清单体积超过安全上限');
  }
  return text;
}

async function hashExistingFile(filePath) {
  const hash = crypto.createHash('sha512');
  let size = 0;
  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(filePath);
    rs.on('data', (chunk) => {
      hash.update(chunk);
      size += chunk.length;
    });
    rs.on('error', reject);
    rs.on('end', resolve);
  });
  return { hash, size };
}

async function verifyZipArchive(zipPath, expectedSha512, expectedSize) {
  if (!SAFE_SHA512_BASE64_RE.test(String(expectedSha512 || ''))) {
    return { ok: false, reason: 'missing-sha512' };
  }
  if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0 || expectedSize > MAX_PACKAGE_BYTES) {
    return { ok: false, reason: 'invalid-size' };
  }
  let st;
  try {
    st = await fs.promises.lstat(zipPath);
  } catch {
    return { ok: false, reason: 'missing-file' };
  }
  if (!st.isFile() || st.isSymbolicLink()) {
    return { ok: false, reason: 'not-regular-file' };
  }
  if (st.size !== expectedSize) {
    return { ok: false, reason: 'size-mismatch', actualSize: st.size };
  }
  try {
    const { hash, size } = await hashExistingFile(zipPath);
    if (size !== expectedSize) {
      return { ok: false, reason: 'size-mismatch', actualSize: size };
    }
    const digest = hash.digest('base64');
    if (digest !== expectedSha512) {
      return { ok: false, reason: 'sha512-mismatch', actualSha512: digest };
    }
    return { ok: true, size, sha512: digest };
  } catch {
    return { ok: false, reason: 'read-error' };
  }
}

function validateStoredReadyRecord(record, downloadsDir) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
  if (record.schemaVersion !== READY_SCHEMA_VERSION) return false;
  if (record.metaSource !== 'github') return false;
  if (!SAFE_VERSION_RE.test(String(record.version || ''))) return false;
  const assetUrl = String(record.assetUrl || '');
  if (!SAFE_ASSET_NAME_RE.test(assetUrl) || path.basename(assetUrl) !== assetUrl) return false;
  if (!SAFE_SHA512_BASE64_RE.test(String(record.sha512 || ''))) return false;
  if (!Number.isSafeInteger(record.size) || record.size <= 0 || record.size > MAX_PACKAGE_BYTES) {
    return false;
  }
  if (typeof record.zipPath !== 'string' || !record.zipPath) return false;
  const expectedZipPath = path.resolve(downloadsDir, assetUrl);
  if (path.resolve(record.zipPath) !== expectedZipPath) return false;
  return true;
}

function parseContentRange(header) {
  const m = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(String(header || '').trim());
  if (!m) return null;
  return {
    start: Number(m[1]),
    end: Number(m[2]),
    total: m[3] === '*' ? null : Number(m[3]),
  };
}

async function downloadSingleUrl({
  url,
  partPath,
  dest,
  expectedSha512,
  expectedSize,
  fetchImpl,
  electronRequest = null,
  onProgress,
  signal,
  officialGithubOnly = false,
  allowTestLocal = allowInsecureLocalFetchForTest,
  connectTimeoutMs = CONNECT_TIMEOUT_MS,
  stallTimeoutMs = STALL_TIMEOUT_MS,
}) {
  if (!SAFE_SHA512_BASE64_RE.test(String(expectedSha512 || ''))) {
    throw createCodedError('missing-sha512', '缺少有效的 SHA-512 校验值，已拒绝下载');
  }
  if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0 || expectedSize > MAX_PACKAGE_BYTES) {
    throw createCodedError('invalid-asset-size', '安装包大小无效或超出安全上限');
  }

  let startOffset = 0;
  let hash = crypto.createHash('sha512');

  if (fs.existsSync(partPath)) {
    const st = await fs.promises.lstat(partPath);
    if (st.isFile() && !st.isSymbolicLink() && st.size > 0 && st.size < expectedSize) {
      const existing = await hashExistingFile(partPath);
      startOffset = existing.size;
      hash = existing.hash;
    } else {
      await fs.promises.unlink(partPath).catch(() => {});
    }
  }

  const attemptController = new AbortController();
  let stalled = false;
  let timedOutConnect = false;
  let stallTimer = null;

  const setWatchdog = (ms, isConnect) => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      if (isConnect) timedOutConnect = true;
      else stalled = true;
      attemptController.abort();
    }, ms);
    if (typeof stallTimer.unref === 'function') stallTimer.unref();
  };

  const onOuterAbort = () => attemptController.abort();
  if (signal) {
    if (signal.aborted) {
      throw createCodedError('aborted', '下载已取消');
    }
    signal.addEventListener('abort', onOuterAbort, { once: true });
  }

  let ws = null;
  let shouldDeletePart = false;
  try {
    setWatchdog(connectTimeoutMs, true);
    const headers = {};
    if (startOffset > 0) {
      headers.Range = `bytes=${startOffset}-`;
    }

    const { res } = await fetchWithSafeRedirects({
      url,
      fetchImpl,
      electronRequest,
      headers,
      signal: attemptController.signal,
      officialGithubOnly,
      allowTestLocal,
    });

    if (!res.ok) {
      throw createCodedError(`http-${res.status}`, `HTTP ${res.status}`);
    }

    setWatchdog(stallTimeoutMs, false);

    let isResume = false;
    if (res.status === 206 && startOffset > 0) {
      const crHeader =
        res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-range') : null;
      const cr = parseContentRange(crHeader);
      if (!cr || cr.start !== startOffset || (cr.total !== null && cr.total !== expectedSize)) {
        shouldDeletePart = true;
        throw createCodedError('invalid-content-range', '断点续传响应范围与预期不符');
      }
      isResume = true;
    } else if (res.status === 200) {
      startOffset = 0;
      hash = crypto.createHash('sha512');
    } else {
      throw createCodedError(`http-${res.status}`, `意外的 HTTP 状态码 ${res.status}`);
    }

    const clHeader =
      res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : null;
    if (clHeader !== null && clHeader !== undefined && clHeader !== '') {
      const cl = Number(clHeader);
      if (Number.isFinite(cl) && cl >= 0) {
        const expectedTransfer = isResume ? expectedSize - startOffset : expectedSize;
        if (cl > expectedTransfer || cl > MAX_PACKAGE_BYTES) {
          shouldDeletePart = true;
          throw createCodedError(
            'size-mismatch',
            `文件大小不匹配（预期 ${expectedSize}，响应 ${startOffset + cl}）`
          );
        }
      }
    }

    ws = fs.createWriteStream(partPath, { flags: isResume ? 'a' : 'w' });
    let received = startOffset;
    let lastEmitAt = 0;
    let lastSpeedAt = Date.now();
    let lastSpeedBytes = received;
    let speed = 0;

    if (onProgress) {
      onProgress({ received, total: expectedSize, speed: 0 });
    }

    if (!res.body) {
      throw createCodedError('empty-body', '响应正文为空');
    }

    for await (const chunk of res.body) {
      if (signal && signal.aborted) {
        throw createCodedError('aborted', '下载已取消');
      }
      setWatchdog(stallTimeoutMs, false);
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buf.length;
      if (received > expectedSize || received > MAX_PACKAGE_BYTES) {
        shouldDeletePart = true;
        throw createCodedError('size-mismatch', `下载内容超过预期大小（上限 ${expectedSize} 字节）`);
      }
      hash.update(buf);

      if (!ws.write(buf)) {
        await new Promise((resolve, reject) => {
          const onDrain = () => {
            ws.removeListener('error', onErr);
            resolve();
          };
          const onErr = (e) => {
            ws.removeListener('drain', onDrain);
            reject(e);
          };
          ws.once('drain', onDrain);
          ws.once('error', onErr);
        });
      }

      const now = Date.now();
      if (now - lastEmitAt >= PROGRESS_THROTTLE_MS) {
        const dt = (now - lastSpeedAt) / 1000;
        if (dt >= 0.5) {
          speed = Math.max(0, Math.round((received - lastSpeedBytes) / dt));
          lastSpeedAt = now;
          lastSpeedBytes = received;
        }
        lastEmitAt = now;
        if (onProgress) {
          onProgress({ received, total: expectedSize, speed });
        }
      }
    }

    await new Promise((resolve, reject) => {
      ws.end((err) => (err ? reject(err) : resolve()));
    });
    ws = null;

    if (onProgress) {
      onProgress({ received, total: expectedSize, speed });
    }

    if (received !== expectedSize) {
      shouldDeletePart = true;
      throw createCodedError('size-mismatch', `文件大小不匹配（预期 ${expectedSize}，实际 ${received}）`);
    }

    const digest = hash.digest('base64');
    if (digest !== expectedSha512) {
      shouldDeletePart = true;
      throw createCodedError('sha512-mismatch', 'SHA-512 校验失败，已删除损坏的临时文件');
    }

    await fs.promises.rename(partPath, dest);
    return dest;
  } catch (err) {
    if (ws) {
      await new Promise((resolve) => ws.end(resolve));
    }
    if (shouldDeletePart) {
      await fs.promises.unlink(partPath).catch(() => {});
    }
    if (signal && signal.aborted) {
      throw createCodedError('aborted', '下载已取消');
    }
    if (timedOutConnect) {
      throw createCodedError('connect-timeout', '连接下载服务器超时');
    }
    if (stalled) {
      throw createCodedError('download-stalled', '下载超时无响应');
    }
    throw err;
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    if (signal) signal.removeEventListener('abort', onOuterAbort);
  }
}

async function downloadFile({
  urls,
  dest,
  expectedSha512,
  expectedSize,
  fetchImpl,
  electronRequest = null,
  onProgress,
  signal,
  allowTestLocal = allowInsecureLocalFetchForTest,
  connectTimeoutMs = CONNECT_TIMEOUT_MS,
  stallTimeoutMs = STALL_TIMEOUT_MS,
}) {
  if (!Array.isArray(urls) || urls.length === 0) {
    throw createCodedError('no-urls', '没有可用的下载地址');
  }
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  const partPath = dest + '.part';

  let lastErr = null;
  for (let i = 0; i < urls.length; i += 1) {
    const item = urls[i];
    const url = typeof item === 'string' ? item : item.url;
    const officialGithubOnly = Boolean(typeof item === 'object' && item && item.officialGithubOnly);

    if (signal && signal.aborted) {
      throw createCodedError('aborted', '下载已取消');
    }
    // Switching from a failed source (e.g. mirror -> official GitHub): discard any partial data written by the previous source.
    if (i > 0) {
      await fs.promises.unlink(partPath).catch(() => {});
    }
    try {
      return await downloadSingleUrl({
        url,
        partPath,
        dest,
        expectedSha512,
        expectedSize,
        fetchImpl,
        electronRequest,
        onProgress,
        signal,
        officialGithubOnly,
        allowTestLocal,
        connectTimeoutMs,
        stallTimeoutMs,
      });
    } catch (err) {
      if (err && err.code === 'aborted') throw err;
      lastErr = err;
    }
  }
  throw lastErr || createCodedError('download-failed', '下载失败');
}

async function readPlist(appPath, key) {
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  const { stdout } = await execFileAsync('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plistPath]);
  return stdout.trim();
}

function assertInsideRoot(targetPath, rootDir, code, msg) {
  const resolvedRoot = fs.realpathSync(rootDir);
  const resolvedTarget = fs.realpathSync(targetPath);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw createCodedError(code, msg);
  }
}

async function extractAndValidate(zipPath, stagingDir, expectedVersion) {
  await fs.promises.rm(stagingDir, { recursive: true, force: true });
  await fs.promises.mkdir(stagingDir, { recursive: true });
  await execFileAsync('/usr/bin/ditto', ['-x', '-k', zipPath, stagingDir]);

  const appPath = path.join(stagingDir, 'Folia.app');
  if (!fs.existsSync(appPath)) {
    throw createCodedError('invalid-bundle', '解压后的安装包中未找到 Folia.app');
  }
  const appStat = await fs.promises.lstat(appPath);
  if (!appStat.isDirectory() || appStat.isSymbolicLink()) {
    throw createCodedError('invalid-bundle', '解压后的 Folia.app 结构异常');
  }
  assertInsideRoot(appPath, stagingDir, 'invalid-bundle', '解压后的 Folia.app 路径越界');

  const binPath = path.join(appPath, 'Contents', 'MacOS', 'Folia');
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  if (!fs.existsSync(binPath) || !fs.existsSync(plistPath)) {
    throw createCodedError('invalid-bundle', '解压后的安装包缺少可执行文件或 Info.plist');
  }
  assertInsideRoot(binPath, appPath, 'invalid-bundle', '安装包可执行文件路径越界');
  assertInsideRoot(plistPath, appPath, 'invalid-bundle', '安装包 Info.plist 路径越界');

  const bundleId = await readPlist(appPath, 'CFBundleIdentifier');
  if (bundleId !== BUNDLE_ID) {
    throw createCodedError('bundle-id-mismatch', `Bundle ID 不匹配（${bundleId}）`);
  }

  const version = await readPlist(appPath, 'CFBundleShortVersionString');
  if (expectedVersion && version !== expectedVersion) {
    throw createCodedError('version-mismatch', `安装包版本不匹配（预期 ${expectedVersion}，实际 ${version}）`);
  }

  return appPath;
}

// Copy archive into a private 0700 directory, re-verify SHA-512 & size against the official digest,
// and extract a fresh validated Folia.app there to eliminate cache/staging tampering windows.
async function prepareVerifiedBundleInPrivateDir({ zipPath, expectedSha512, expectedSize, expectedVersion, prefix = 'folia-upd-' }) {
  const privateDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), prefix));
  await fs.promises.chmod(privateDir, 0o700);
  try {
    let srcStat;
    try {
      srcStat = await fs.promises.lstat(zipPath);
    } catch {
      throw createCodedError('missing-staged', '缓存中的安装包已被清理，请重新下载');
    }
    if (!srcStat.isFile() || srcStat.isSymbolicLink()) {
      throw createCodedError('archive-tampered', '缓存安装包文件类型异常，请重新下载');
    }

    const privateZip = path.join(privateDir, 'package.zip');
    await fs.promises.copyFile(zipPath, privateZip);

    const verifyRes = await verifyZipArchive(privateZip, expectedSha512, expectedSize);
    if (!verifyRes.ok) {
      throw createCodedError('archive-tampered', '本地待安装归档与官方摘要不匹配，已清除缓存，请重新下载');
    }

    const privateStage = path.join(privateDir, 'stage');
    const appPath = await extractAndValidate(privateZip, privateStage, expectedVersion);
    await fs.promises.unlink(privateZip).catch(() => {});
    return { privateDir, appPath };
  } catch (err) {
    await fs.promises.rm(privateDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

const INSTALL_SCRIPT = [
  '#!/bin/bash',
  '# Folia 更新安装脚本（folia-updater 临时生成，用完自动清理）。只替换校验通过的 Folia.app 并移除下载隔离标记。',
  'set -u',
  '',
  'verify_bundle() {',
  '  local app="$1" expected_bid="$2" expected_ver="$3"',
  '  [ -d "$app" ] && [ ! -L "$app" ] || return 1',
  '  [ -f "$app/Contents/Info.plist" ] && [ ! -L "$app/Contents/Info.plist" ] || return 1',
  '  [ -e "$app/Contents/MacOS/Folia" ] && [ ! -L "$app/Contents/MacOS/Folia" ] || return 1',
  '  local bid ver',
  '  bid=$(/usr/libexec/PlistBuddy -c \'Print :CFBundleIdentifier\' "$app/Contents/Info.plist" 2>/dev/null || echo "")',
  '  [ "$bid" = "$expected_bid" ] || return 1',
  '  if [ -n "$expected_ver" ]; then',
  '    ver=$(/usr/libexec/PlistBuddy -c \'Print :CFBundleShortVersionString\' "$app/Contents/Info.plist" 2>/dev/null || echo "")',
  '    [ "$ver" = "$expected_ver" ] || return 1',
  '  fi',
  '  return 0',
  '}',
  '',
  'if [ "${1:-}" = "swap" ]; then',
  '  target="$2"; new="$3"; backup="$4"; ver="$5"; expected_bid="$6"',
  '  case "$target" in *.app) ;; *) exit 76 ;; esac',
  '  case "$new" in *.app) ;; *) exit 76 ;; esac',
  '  target_dir=$(dirname "$target")',
  '  backup_dir=$(dirname "$backup")',
  '  backup_base=$(basename "$backup")',
  '  [ "$backup_dir" = "$target_dir" ] || exit 76',
  '  case "$backup_base" in .Folia-updater-backup*.app) ;; *) exit 76 ;; esac',
  '  [ ! -L "$target" ] && [ ! -L "$new" ] && [ ! -L "$backup" ] || exit 76',
  '  verify_bundle "$new" "$expected_bid" "$ver" || exit 76',
  '  if [ -e "$target" ]; then',
  '    verify_bundle "$target" "$expected_bid" "" || exit 76',
  '  fi',
  '  [ -w "$target_dir" ] || exit 77',
  '  if [ -e "$backup" ]; then',
  '    /bin/rm -rf "$backup" 2>/dev/null || true',
  '    if [ -e "$backup" ]; then',
  '      backup="$target_dir/.Folia-updater-backup-$$.app"',
  '      [ ! -e "$backup" ] && [ ! -L "$backup" ] || exit 78',
  '    fi',
  '  fi',
  '  if [ -e "$target" ]; then /bin/mv "$target" "$backup" || exit 78; fi',
  '  if ! /bin/mv "$new" "$target"; then',
  '    [ -e "$backup" ] && /bin/mv "$backup" "$target" 2>/dev/null || true',
  '    exit 79',
  '  fi',
  '  /usr/bin/xattr -dr com.apple.quarantine "$target" 2>/dev/null || true',
  '  /usr/bin/xattr -drs com.apple.quarantine "$target" 2>/dev/null || true',
  '  if verify_bundle "$target" "$expected_bid" "$ver"; then',
  '    [ -e "$backup" ] && /bin/rm -rf "$backup" 2>/dev/null || true',
  '    exit 0',
  '  else',
  '    /bin/rm -rf "$target" 2>/dev/null || true',
  '    [ -e "$backup" ] && /bin/mv "$backup" "$target" 2>/dev/null || true',
  '    exit 80',
  '  fi',
  'fi',
  '',
  '# run 模式: run PID NEW TARGET LOG VERSION MARKER RELAUNCH BUNDLE_ID CLEANUP_DIR',
  'pid="$2"; new="$3"; target="$4"; log="$5"; ver="$6"; marker="$7"; relaunch="$8"; expected_bid="$9"; cleanup_dir="${10:-}"',
  'cleanup() {',
  '  if [ -n "$cleanup_dir" ] && [ -d "$cleanup_dir" ] && [ ! -L "$cleanup_dir" ]; then',
  '    case "$(basename "$cleanup_dir")" in folia-upd-*) /bin/rm -rf "$cleanup_dir" 2>/dev/null || true ;; esac',
  '  fi',
  '}',
  'trap cleanup EXIT',
  'mkdir -p "$(dirname "$log")"',
  'mkdir -p "$(dirname "$marker")"',
  'exec >>"$log" 2>&1',
  '',
  'log_msg() {',
  '  printf \'[%s] %s\\n\' "$(/bin/date \'+%Y-%m-%d %H:%M:%S\')" "$1"',
  '}',
  '',
  'json_esc() {',
  '  printf \'%s\' "$1" | /usr/bin/sed \'s/\\\\/\\\\\\\\/g; s/"/\\\\"/g\'',
  '}',
  '',
  'write_marker() {',
  '  local ok="$1" reason="$2"',
  '  local ver_e log_e at_e reason_json',
  '  ver_e=$(json_esc "$ver")',
  '  log_e=$(json_esc "$log")',
  '  at_e=$(/bin/date -u \'+%Y-%m-%dT%H:%M:%SZ\')',
  '  if [ -z "$reason" ]; then',
  '    reason_json="null"',
  '  else',
  '    reason_json="\\"$(json_esc "$reason")\\""',
  '  fi',
  '  printf \'{"ok":%s,"version":"%s","reason":%s,"log":"%s","at":"%s"}\\n\' "$ok" "$ver_e" "$reason_json" "$log_e" "$at_e" > "$marker"',
  '}',
  '',
  'log_msg "开始安装 Folia v${ver}，等待主进程 ${pid} 退出..."',
  'i=0',
  'while /bin/kill -0 "$pid" 2>/dev/null; do',
  '  i=$((i + 1))',
  '  if [ "$i" -ge 240 ]; then',
  '    log_msg "等待 Folia 进程退出超时"',
  '    write_marker "false" "timeout"',
  '    exit 1',
  '  fi',
  '  /bin/sleep 0.5',
  'done',
  '/bin/sleep 1',
  '',
  'backup="$(dirname "$target")/.Folia-updater-backup.app"',
  'log_msg "执行原子替换: ${new} -> ${target}"',
  '/bin/bash "$0" swap "$target" "$new" "$backup" "$ver" "$expected_bid"',
  'rc=$?',
  '',
  'if [ "$rc" -eq 77 ]; then',
  '  log_msg "目标目录无写权限，请求管理员授权..."',
  '  osa_out=$(/usr/bin/osascript -e \'on run argv\' -e \'do shell script "/bin/bash " & quoted form of item 1 of argv & " swap " & quoted form of item 2 of argv & " " & quoted form of item 3 of argv & " " & quoted form of item 4 of argv & " " & quoted form of item 5 of argv & " " & quoted form of item 6 of argv with administrator privileges\' -e \'end run\' "$0" "$target" "$new" "$backup" "$ver" "$expected_bid" 2>&1)',
  '  osa_rc=$?',
  '  if [ "$osa_rc" -eq 0 ]; then',
  '    rc=0',
  '  else',
  '    log_msg "管理员授权或替换失败 (osa_rc=${osa_rc}): ${osa_out}"',
  '    case "$osa_out" in',
  '      *"(-128)"*) write_marker "false" "admin-cancelled" ;;',
  '      *"(78)"*) write_marker "false" "app-management" ;;',
  '      *"(80)"*|*"(76)"*) write_marker "false" "verify-failed" ;;',
  '      *) write_marker "false" "move-failed" ;;',
  '    esac',
  '    [ "$relaunch" = "1" ] && [ -e "$target" ] && /usr/bin/open "$target"',
  '    exit 1',
  '  fi',
  'fi',
  '',
  'if [ "$rc" -eq 0 ]; then',
  '  write_marker "true" ""',
  '  log_msg "更新安装与校验完成"',
  'elif [ "$rc" -eq 76 ]; then',
  '  log_msg "安装包或目标应用安全校验未通过 (rc=76)"',
  '  write_marker "false" "verify-failed"',
  'elif [ "$rc" -eq 78 ]; then',
  '  log_msg "移动旧应用失败 (rc=78，可能需要 App 管理权限)"',
  '  write_marker "false" "app-management"',
  'elif [ "$rc" -eq 79 ]; then',
  '  log_msg "移入新应用失败 (rc=79)"',
  '  write_marker "false" "move-failed"',
  'elif [ "$rc" -eq 80 ]; then',
  '  log_msg "替换后版本校验失败并已回滚 (rc=80)"',
  '  write_marker "false" "verify-failed"',
  'else',
  '  log_msg "替换失败 (rc=${rc})"',
  '  write_marker "false" "move-failed"',
  'fi',
  '',
  'if [ "$relaunch" = "1" ] && [ -e "$target" ]; then',
  '  log_msg "重新启动 Folia: ${target}"',
  '  /usr/bin/open "$target"',
  'fi',
  'exit 0',
].join('\n');

function getTargetAppPath() {
  if (targetAppPathOverride !== undefined) return targetAppPathOverride;
  const m = String(process.execPath || '').match(/^(.*?\.app)(?:\/|$)/);
  return m ? m[1] : null;
}

function checkNeedsAdmin(targetPath) {
  if (!targetPath) return false;
  try {
    fs.accessSync(path.dirname(targetPath), fs.constants.W_OK);
    return false;
  } catch {
    return true;
  }
}

function activate(api) {
  const electron = getElectron();
  const { app, net, dialog, shell, BrowserWindow } = electron;
  const electronRequest = createElectronNetAdapter(net);

  const isMac = process.platform === 'darwin';
  const currentVersion = app.getVersion();
  const targetPath = isMac ? getTargetAppPath() : null;

  const state = {
    status: isMac ? 'idle' : 'unsupported',
    currentVersion,
    latest: null,
    progress: null,
    ready: null,
    pendingInstall: false,
    error: null,
    mirrorWarning: null,
    lastCheckedAt: null,
    targetPath,
    needsAdmin: isMac ? checkNeedsAdmin(targetPath) : false,
  };

  let config = {
    autoCheck: true,
    checkIntervalHours: 6,
    autoDownload: true,
    promptWhenReady: true,
    mirror: '',
  };
  let configuredOnce = false;
  let initialTimer = null;
  let intervalTimer = null;
  let activeTask = null;
  let checkController = null;
  let downloadController = null;
  let installController = null;
  let disposed = false;

  const canRpcSend = () =>
    !disposed &&
    typeof api.rpc.send === 'function' &&
    (api.host.folium.major >= 2 || api.host.folium.minor >= 7);

  const emitState = () => {
    if (disposed) return;
    state.needsAdmin = isMac ? checkNeedsAdmin(state.targetPath) : false;
    if (canRpcSend()) {
      try {
        api.rpc.send('state', state);
      } catch (err) {
        api.log.warn('rpc.send state failed', err && err.message);
      }
    }
  };

  const emitNotice = (type, message) => {
    if (disposed) return;
    if (canRpcSend()) {
      try {
        api.rpc.send('notice', { type, message });
      } catch (err) {
        api.log.warn('rpc.send notice failed', err && err.message);
      }
    }
  };

  const setError = (code, message) => {
    if (disposed) return;
    state.status = 'error';
    state.progress = null;
    state.pendingInstall = false;
    state.error = { code, message };
    emitState();
  };

  const getDataPaths = () => {
    const dataRoot = api.storage.paths.data;
    const logsDir = path.join(dataRoot, 'logs');
    const markerPath = path.join(dataRoot, 'last-install.json');
    return { dataRoot, logsDir, markerPath };
  };

  const getCachePaths = () => {
    const cacheRoot = api.storage.paths.cache;
    return {
      cacheRoot,
      downloadsDir: path.join(cacheRoot, 'downloads'),
      stagingDir: path.join(cacheRoot, 'staging'),
    };
  };

  const invalidateReady = async ({ deleteArchive = false } = {}) => {
    const prevReady = state.ready;
    state.ready = null;
    await api.storage.delete('ready').catch(() => {});
    const { downloadsDir, stagingDir } = getCachePaths();
    await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    if (deleteArchive && prevReady && typeof prevReady.zipPath === 'string' && prevReady.zipPath) {
      const resolvedDownloads = path.resolve(downloadsDir);
      const resolvedZip = path.resolve(prevReady.zipPath);
      if (resolvedZip.startsWith(resolvedDownloads + path.sep)) {
        await fs.promises.unlink(resolvedZip).catch(() => {});
        await fs.promises.unlink(resolvedZip + '.part').catch(() => {});
      }
    }
  };

  // Always fetch latest-mac.yml directly from GitHub so expected SHA-512 & size are authoritative.
  const fetchOfficialMeta = async (outerSignal) => {
    const controller = new AbortController();
    let timedOut = false;
    const onOuterAbort = () => controller.abort();
    if (outerSignal) {
      if (outerSignal.aborted) throw createCodedError('aborted', '检查已取消');
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, META_TIMEOUT_MS);
    if (typeof timer.unref === 'function') timer.unref();
    try {
      const { res } = await fetchWithSafeRedirects({
        url: META_URL,
        fetchImpl: (...args) => net.fetch(...args),
        electronRequest,
        signal: controller.signal,
        officialGithubOnly: true,
      });
      if (!res.ok) {
        throw createCodedError(`http-${res.status}`, `HTTP ${res.status}`);
      }
      const text = await readResponseTextWithLimit(res, MAX_META_BYTES, controller.signal);
      const parsed = parseLatestYml(text);
      const validated = validateMetadataAndAsset(parsed, process.arch);
      return {
        ...validated,
        metaSource: 'github',
      };
    } catch (err) {
      if (outerSignal && outerSignal.aborted) {
        throw createCodedError('aborted', '检查已取消');
      }
      if (timedOut) {
        throw createCodedError('timeout', '连接 GitHub 官方核验版本清单超时，请检查网络或系统代理');
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
    }
  };

  const clearTimers = () => {
    if (initialTimer) {
      clearTimeout(initialTimer);
      initialTimer = null;
    }
    if (intervalTimer) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
  };

  const scheduleTimers = () => {
    clearTimers();
    if (!isMac || disposed || !config.autoCheck) return;
    const hours = Math.min(48, Math.max(1, Number(config.checkIntervalHours) || 6));
    intervalTimer = setInterval(() => {
      if (disposed) return;
      runCheck({ manual: false }).catch((err) => {
        api.log.error('scheduled check failed', err && err.message);
      });
    }, hours * 3600 * 1000);
    if (typeof intervalTimer.unref === 'function') intervalTimer.unref();
    if (!configuredOnce) {
      initialTimer = setTimeout(() => {
        initialTimer = null;
        if (disposed) return;
        runCheck({ manual: false }).catch((err) => {
          api.log.error('initial check failed', err && err.message);
        });
      }, 20_000);
      if (typeof initialTimer.unref === 'function') initialTimer.unref();
    }
  };

  const runCheck = async ({ manual, installAfter = false } = {}) => {
    if (!isMac || disposed) return state;
    if (activeTask) {
      if (installAfter && (activeTask === 'check' || activeTask === 'download')) {
        state.pendingInstall = true;
        emitState();
      }
      return state;
    }

    activeTask = 'check';
    state.status = 'checking';
    state.error = null;
    if (installAfter) {
      state.pendingInstall = true;
    }
    emitState();

    checkController = new AbortController();

    try {
      const validated = await fetchOfficialMeta(checkController.signal);
      if (disposed) return state;

      state.lastCheckedAt = new Date().toISOString();
      await api.storage.set('lastCheckedAt', state.lastCheckedAt);
      if (disposed) return state;

      state.latest = {
        version: validated.version,
        releaseDate: validated.releaseDate,
        notes: validated.notes,
        metaSource: 'github',
        asset: validated.asset,
      };

      if (compareVersions(validated.version, state.currentVersion) <= 0) {
        if (state.ready) {
          await invalidateReady({ deleteArchive: false });
        }
        const wasPendingInstall = state.pendingInstall;
        state.pendingInstall = false;
        state.status = 'up-to-date';
        emitState();
        if (wasPendingInstall) {
          emitNotice('info', `当前 v${state.currentVersion} 已是最新版本`);
        }
        return state;
      }

      const { downloadsDir } = getCachePaths();
      if (state.ready) {
        const matchesOfficial =
          validateStoredReadyRecord(state.ready, downloadsDir) &&
          state.ready.version === validated.version &&
          state.ready.assetUrl === validated.asset.url &&
          state.ready.sha512 === validated.asset.sha512 &&
          state.ready.size === validated.asset.size &&
          (await verifyZipArchive(state.ready.zipPath, validated.asset.sha512, validated.asset.size)).ok;

        if (disposed) return state;

        if (matchesOfficial) {
          state.status = 'ready';
          emitState();
          if (state.pendingInstall && !disposed) {
            activeTask = null;
            return await runInstall();
          }
          return state;
        }

        // Official digest/version changed, legacy/non-official cache detected, or archive modified: invalidate immediately.
        await invalidateReady({ deleteArchive: true });
        if (disposed) return state;
      }

      state.status = 'available';
      emitState();

      if (state.pendingInstall && !disposed) {
        activeTask = null;
        return await runDownload({ auto: false, installAfter: true });
      }

      if (!manual && !disposed) {
        const skipped = await api.storage.get('skippedVersion');
        if (disposed || skipped === validated.version) {
          return state;
        }
        if (config.autoDownload) {
          activeTask = null;
          return await runDownload({ auto: true });
        }
        emitNotice(
          'info',
          `发现 Folia 新版本 v${validated.version}，可在设置中查看并一键更新`
        );
      }
      return state;
    } catch (err) {
      if (disposed || (err && err.code === 'aborted')) {
        state.pendingInstall = false;
        if (!disposed) {
          state.status = state.latest ? 'available' : 'idle';
          emitState();
        }
        return state;
      }
      const msg = err && err.message ? err.message : '检查更新失败';
      api.log.error('check failed', msg);
      setError((err && err.code) || 'check-failed', msg);
      return state;
    } finally {
      checkController = null;
      if (activeTask === 'check') activeTask = null;
    }
  };

  const promptInstallDialog = async (version) => {
    if (disposed) return;
    const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
    const parent = wins.find((w) => w.isVisible()) || wins[0] || null;
    const { response } = await dialog.showMessageBox(parent, {
      type: 'info',
      title: 'Folia 更新已就绪',
      message: `Folia v${version} 已下载并通过官方校验`,
      detail: '安装会退出 Folia、替换应用并自动重新打开，用户数据不受影响。',
      buttons: ['立即安装并重启', '稍后', '跳过此版本'],
      defaultId: 0,
      cancelId: 1,
    });
    if (disposed) return;
    if (response === 0) {
      await runInstall();
    } else if (response === 2) {
      await api.storage.set('skippedVersion', version);
    }
  };

  const runDownload = async ({ auto = false, installAfter = false } = {}) => {
    if (!isMac || disposed) return state;
    if (activeTask) {
      if (installAfter && activeTask === 'download') {
        state.pendingInstall = true;
        emitState();
      }
      return state;
    }
    if (!state.latest || state.latest.metaSource !== 'github' || !state.latest.asset) {
      throw createCodedError('no-latest', '请先从 GitHub 官方检查更新以获取官方校验摘要');
    }

    const { version, asset } = state.latest;
    if (
      !SAFE_VERSION_RE.test(String(version || '')) ||
      !SAFE_ASSET_NAME_RE.test(String(asset.url || '')) ||
      path.basename(asset.url) !== asset.url ||
      !SAFE_SHA512_BASE64_RE.test(String(asset.sha512 || '')) ||
      !Number.isSafeInteger(asset.size) ||
      asset.size <= 0 ||
      asset.size > MAX_PACKAGE_BYTES
    ) {
      throw createCodedError('invalid-meta', '官方版本元数据异常，请重新检查更新');
    }

    activeTask = 'download';
    state.error = null;
    if (installAfter) {
      state.pendingInstall = true;
    }
    state.status = 'downloading';
    state.progress = { received: 0, total: asset.size || 0, speed: 0 };
    emitState();

    await api.storage.delete('skippedVersion').catch(() => {});
    if (disposed) return state;

    const githubUrl = `https://github.com/${REPO}/releases/download/v${version}/${asset.url}`;
    const mirror = normalizeMirror(config.mirror);
    // Mirror is only used to accelerate package download; official SHA-512 is enforced and failures fall back to GitHub direct.
    const urls = mirror
      ? [
          { url: mirror + githubUrl, officialGithubOnly: false },
          { url: githubUrl, officialGithubOnly: true },
        ]
      : [{ url: githubUrl, officialGithubOnly: true }];

    const { downloadsDir, stagingDir } = getCachePaths();
    const zipDest = path.resolve(downloadsDir, asset.url);

    downloadController = new AbortController();

    try {
      await downloadFile({
        urls,
        dest: zipDest,
        expectedSha512: asset.sha512,
        expectedSize: asset.size,
        fetchImpl: (...args) => net.fetch(...args),
        electronRequest,
        onProgress: (p) => {
          if (disposed) return;
          state.progress = p;
          emitState();
        },
        signal: downloadController.signal,
      });
      if (disposed) return state;

      state.status = 'verifying';
      emitState();

      state.status = 'extracting';
      state.progress = null;
      emitState();

      // Validate archive contents inside a private 0700 temp directory, then remove it immediately.
      const { privateDir } = await prepareVerifiedBundleInPrivateDir({
        zipPath: zipDest,
        expectedSha512: asset.sha512,
        expectedSize: asset.size,
        expectedVersion: version,
        prefix: 'folia-verify-',
      });
      await fs.promises.rm(privateDir, { recursive: true, force: true }).catch(() => {});
      await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      if (disposed) return state;

      state.ready = {
        schemaVersion: READY_SCHEMA_VERSION,
        version,
        assetUrl: asset.url,
        zipPath: zipDest,
        sha512: asset.sha512,
        size: asset.size,
        metaSource: 'github',
        releaseDate: state.latest.releaseDate || '',
        notes: state.latest.notes || '',
      };
      state.status = 'ready';
      await api.storage.set('ready', state.ready);
      if (disposed) return state;
      emitState();

      if (state.pendingInstall && !disposed) {
        activeTask = null;
        return await runInstall();
      }

      emitNotice('success', `Folia v${version} 更新已就绪`);
      if (auto && config.promptWhenReady && !disposed) {
        await promptInstallDialog(version);
      }
      return state;
    } catch (err) {
      if (disposed) {
        state.pendingInstall = false;
        return state;
      }
      if (err && err.code === 'aborted') {
        state.status = 'available';
        state.progress = null;
        state.pendingInstall = false;
        emitState();
        return state;
      }
      const msg = err && err.message ? err.message : '下载或校验失败';
      api.log.error('download failed', msg);
      setError((err && err.code) || 'download-failed', msg);
      return state;
    } finally {
      downloadController = null;
      if (activeTask === 'download') activeTask = null;
    }
  };

  const runInstall = async () => {
    if (!isMac) throw createCodedError('unsupported', '仅支持 macOS');
    if (disposed) return state;
    if (state.status === 'installing' || activeTask === 'install') return state;

    const { downloadsDir } = getCachePaths();
    if (state.status !== 'ready' || !state.ready) {
      state.pendingInstall = false;
      emitState();
      throw createCodedError('not-ready', '更新尚未下载就绪');
    }

    if (!validateStoredReadyRecord(state.ready, downloadsDir)) {
      await invalidateReady({ deleteArchive: false });
      const err = createCodedError('invalid-ready-cache', '就绪缓存缺少官方校验信息或来源不可信，已清除缓存，请重新检查并下载');
      setError(err.code, err.message);
      throw err;
    }

    activeTask = 'install';
    let installTempDir = null;
    installController = new AbortController();
    try {
      const target = state.targetPath || getTargetAppPath();
      if (!target || !target.endsWith('.app')) {
        throw createCodedError('no-target', '无法确定当前 Folia.app 路径');
      }
      if (target.includes('/AppTranslocation/') || target.startsWith('/Volumes/')) {
        throw createCodedError('invalid-location', '请先把 Folia 移到 应用程序 再更新');
      }

      const targetStat = await fs.promises.lstat(target);
      if (!targetStat.isDirectory() || targetStat.isSymbolicLink()) {
        throw createCodedError('invalid-location', '当前应用路径不是常规 .app 目录');
      }

      const currentBundleId = await readPlist(target, 'CFBundleIdentifier');
      if (currentBundleId !== BUNDLE_ID) {
        throw createCodedError('current-bundle-mismatch', `当前应用标识异常（${currentBundleId}）`);
      }

      // Step 1: Independently re-verify expected digest directly from GitHub official latest-mac.yml before installing.
      state.status = 'verifying';
      state.error = null;
      emitState();

      let official;
      try {
        official = await fetchOfficialMeta(installController.signal);
      } catch (err) {
        if (disposed || (err && err.code === 'aborted')) {
          return state;
        }
        throw createCodedError(
          'official-verify-failed',
          `无法从 GitHub 官方独立核验摘要，已停止安装（${err && err.message ? err.message : '网络错误'}）`
        );
      }
      if (disposed) return state;

      state.latest = {
        version: official.version,
        releaseDate: official.releaseDate,
        notes: official.notes,
        metaSource: 'github',
        asset: official.asset,
      };

      const readyRecord = state.ready;
      if (compareVersions(official.version, state.currentVersion) <= 0) {
        await invalidateReady({ deleteArchive: true });
        state.pendingInstall = false;
        state.status = 'up-to-date';
        emitState();
        return state;
      }

      if (official.version !== readyRecord.version) {
        await invalidateReady({ deleteArchive: true });
        throw createCodedError(
          'official-version-changed',
          `GitHub 官方版本已更新至 v${official.version}，原 v${readyRecord.version} 缓存已失效，请重新下载`
        );
      }

      if (
        official.asset.url !== readyRecord.assetUrl ||
        official.asset.sha512 !== readyRecord.sha512 ||
        official.asset.size !== readyRecord.size
      ) {
        await invalidateReady({ deleteArchive: true });
        throw createCodedError(
          'official-digest-changed',
          `GitHub 官方 v${official.version} 摘要已变更，旧缓存已失效，请重新下载`
        );
      }

      // Step 2: Copy archive into an exclusive 0700 private directory, re-verify SHA-512 against official digest,
      // and extract a fresh validated Folia.app right before swapping.
      state.status = 'extracting';
      emitState();

      let prepared;
      try {
        prepared = await prepareVerifiedBundleInPrivateDir({
          zipPath: readyRecord.zipPath,
          expectedSha512: official.asset.sha512,
          expectedSize: official.asset.size,
          expectedVersion: official.version,
          prefix: 'folia-upd-',
        });
      } catch (err) {
        if (err && (err.code === 'archive-tampered' || err.code === 'missing-staged' || err.code === 'invalid-bundle' || err.code === 'bundle-id-mismatch' || err.code === 'version-mismatch')) {
          await invalidateReady({ deleteArchive: true });
        }
        throw err;
      }

      installTempDir = prepared.privateDir;
      const stagedApp = prepared.appPath;

      if (disposed) {
        await fs.promises.rm(installTempDir, { recursive: true, force: true }).catch(() => {});
        installTempDir = null;
        return state;
      }

      const { logsDir, markerPath } = getDataPaths();
      await fs.promises.mkdir(logsDir, { recursive: true });

      const scriptPath = path.join(installTempDir, 'install.sh');
      await fs.promises.writeFile(scriptPath, INSTALL_SCRIPT, { mode: 0o700, flag: 'wx' });

      const logPath = path.join(logsDir, `install-${Date.now()}.log`);

      const child = spawn(
        '/bin/bash',
        [
          scriptPath,
          'run',
          String(process.pid),
          stagedApp,
          target,
          logPath,
          official.version,
          markerPath,
          '1',
          BUNDLE_ID,
          installTempDir,
        ],
        { detached: true, stdio: 'ignore' }
      );
      child.unref();
      installTempDir = null;

      state.status = 'installing';
      state.pendingInstall = false;
      state.error = null;
      emitState();

      setTimeout(() => {
        try {
          app.quit();
        } catch (err) {
          api.log.error('app.quit failed', err && err.message);
        }
      }, 300);

      const fallbackExit = setTimeout(() => {
        try {
          app.exit(0);
        } catch (_) {}
      }, 8000);
      if (typeof fallbackExit.unref === 'function') fallbackExit.unref();

      return state;
    } catch (err) {
      if (installTempDir) {
        await fs.promises.rm(installTempDir, { recursive: true, force: true }).catch(() => {});
      }
      if (disposed) {
        state.pendingInstall = false;
        return state;
      }
      const msg = err && err.message ? err.message : '安装启动失败';
      api.log.error('install failed', msg);
      setError((err && err.code) || 'install-failed', msg);
      throw err;
    } finally {
      installController = null;
      if (activeTask === 'install') activeTask = null;
    }
  };

  const runOneClickUpdate = async () => {
    if (!isMac || disposed) return state;
    if (state.status === 'installing' || activeTask === 'install') return state;

    if (activeTask === 'check' || activeTask === 'download') {
      state.pendingInstall = true;
      emitState();
      return state;
    }

    const { downloadsDir } = getCachePaths();
    if (state.status === 'ready') {
      if (validateStoredReadyRecord(state.ready, downloadsDir)) {
        return await runInstall();
      }
      await invalidateReady({ deleteArchive: false });
    }

    if (state.ready && validateStoredReadyRecord(state.ready, downloadsDir)) {
      return await runCheck({ manual: true, installAfter: true });
    }

    if (
      state.latest &&
      state.latest.metaSource === 'github' &&
      state.latest.asset &&
      compareVersions(state.latest.version, state.currentVersion) > 0
    ) {
      return await runDownload({ auto: false, installAfter: true });
    }

    return await runCheck({ manual: true, installAfter: true });
  };

  const cleanupCacheAndCheckMarker = async () => {
    try {
      const { markerPath } = getDataPaths();
      if (fs.existsSync(markerPath)) {
        try {
          const raw = await fs.promises.readFile(markerPath, 'utf8');
          await fs.promises.unlink(markerPath).catch(() => {});
          if (disposed) return;
          const info = JSON.parse(raw);
          if (info && info.ok && info.version === currentVersion) {
            emitNotice('success', `已更新到 v${currentVersion}`);
          } else if (info && !info.ok) {
            let reasonText = `更新失败（详情见日志：${info.log || ''}）`;
            if (info.reason === 'admin-cancelled') {
              reasonText = '更新已取消：未获得管理员授权';
            } else if (info.reason === 'app-management') {
              reasonText = '更新失败：请在 系统设置→隐私与安全性→App 管理 中允许 Folia 后重试';
            } else if (info.reason === 'verify-failed') {
              reasonText = '更新失败：新版本校验未通过，已回滚至原版本';
            }
            emitNotice('error', reasonText);
          }
        } catch (err) {
          api.log.error('read marker failed', err && err.message);
        }
      }
      if (disposed) return;

      const storedLastChecked = await api.storage.get('lastCheckedAt');
      if (disposed) return;
      if (storedLastChecked) state.lastCheckedAt = storedLastChecked;

      const { downloadsDir, stagingDir } = getCachePaths();
      // Remove any legacy persistent staging directory: installation always extracts freshly to a private 0700 dir.
      await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      if (disposed) return;

      const storedReady = await api.storage.get('ready');
      if (disposed) return;
      if (storedReady) {
        if (
          validateStoredReadyRecord(storedReady, downloadsDir) &&
          compareVersions(storedReady.version, currentVersion) > 0
        ) {
          const checkZip = await verifyZipArchive(
            storedReady.zipPath,
            storedReady.sha512,
            storedReady.size
          );
          if (disposed) return;
          if (checkZip.ok) {
            state.ready = {
              schemaVersion: READY_SCHEMA_VERSION,
              version: storedReady.version,
              assetUrl: storedReady.assetUrl,
              zipPath: storedReady.zipPath,
              sha512: storedReady.sha512,
              size: storedReady.size,
              metaSource: storedReady.metaSource,
              releaseDate: storedReady.releaseDate || '',
              notes: storedReady.notes || '',
            };
            if (!state.latest) {
              state.latest = {
                version: storedReady.version,
                releaseDate: storedReady.releaseDate || '',
                notes: storedReady.notes || '',
                metaSource: storedReady.metaSource,
                asset: {
                  url: storedReady.assetUrl,
                  sha512: storedReady.sha512,
                  size: storedReady.size,
                },
              };
            }
            state.status = 'ready';
          } else {
            await api.storage.delete('ready').catch(() => {});
            await fs.promises.unlink(storedReady.zipPath).catch(() => {});
          }
        } else {
          // Legacy ready cache (missing digest/source) or non-official source: invalidate without fabricating source.
          await api.storage.delete('ready').catch(() => {});
        }
      }
      if (disposed) return;

      if (fs.existsSync(downloadsDir)) {
        const entries = await fs.promises.readdir(downloadsDir).catch(() => []);
        for (const name of entries) {
          const m = name.match(/^Folia-([0-9]+\.[0-9]+\.[0-9]+(?:-[^-]+)?)-/);
          if (m && compareVersions(m[1], currentVersion) <= 0) {
            await fs.promises.rm(path.join(downloadsDir, name), { recursive: true, force: true }).catch(() => {});
          }
        }
      }
      emitState();
    } catch (err) {
      api.log.error('startup cleanup failed', err && err.message);
    }
  };

  api.rpc.handle('getState', () => {
    state.needsAdmin = isMac ? checkNeedsAdmin(state.targetPath) : false;
    return state;
  });

  api.rpc.handle('configure', (values) => {
    if (values && typeof values === 'object') {
      const rawMirror = typeof values.mirror === 'string' ? values.mirror.trim() : '';
      const validMirror = normalizeMirror(rawMirror);
      state.mirrorWarning =
        rawMirror && !validMirror
          ? '镜像前缀仅支持公网 HTTPS 地址（不含凭据与查询参数），已忽略当前输入'
          : null;
      config = {
        autoCheck: values.autoCheck !== false,
        checkIntervalHours: Number(values.checkIntervalHours) || 6,
        autoDownload: values.autoDownload !== false,
        promptWhenReady: values.promptWhenReady !== false,
        mirror: validMirror,
      };
    }
    scheduleTimers();
    configuredOnce = true;
    emitState();
    return state;
  });

  api.rpc.handle('check', (opts) => runCheck({ manual: !(opts && opts.manual === false) }));
  api.rpc.handle('download', () => runDownload({ auto: false }));
  api.rpc.handle('oneClickUpdate', () => runOneClickUpdate());
  api.rpc.handle('cancel', () => {
    state.pendingInstall = false;
    if (downloadController) {
      downloadController.abort();
    } else {
      emitState();
    }
    return state;
  });
  api.rpc.handle('install', () => runInstall());
  api.rpc.handle('openRelease', () => {
    const rawVer = state.latest && state.latest.version ? String(state.latest.version) : '';
    const ver = SAFE_VERSION_RE.test(rawVer) ? `tag/v${rawVer}` : 'latest';
    return shell.openExternal(`https://github.com/${REPO}/releases/${ver}`);
  });
  api.rpc.handle('openLogs', async () => {
    const { logsDir } = getDataPaths();
    await fs.promises.mkdir(logsDir, { recursive: true });
    return shell.openPath(logsDir);
  });

  api.onDispose(() => {
    disposed = true;
    state.pendingInstall = false;
    clearTimers();
    if (checkController) {
      checkController.abort();
    }
    if (downloadController) {
      downloadController.abort();
    }
    if (installController) {
      installController.abort();
    }
  });

  if (isMac) {
    cleanupCacheAndCheckMarker().catch((err) => {
      api.log.error('init error', err && err.message);
    });
  }
}

module.exports = activate;
module.exports._internals = {
  READY_SCHEMA_VERSION,
  parseLatestYml,
  validateMetadataAndAsset,
  validateStoredReadyRecord,
  verifyZipArchive,
  prepareVerifiedBundleInPrivateDir,
  compareVersions,
  pickAsset,
  normalizeMirror,
  validateRemoteUrl,
  isPrivateOrLocalHostname,
  createElectronNetAdapter,
  fetchWithSafeRedirects,
  readResponseTextWithLimit,
  downloadFile,
  extractAndValidate,
  readPlist,
  INSTALL_SCRIPT,
  setElectron,
  setTargetAppPath,
  setAllowInsecureLocalFetchForTest,
};
