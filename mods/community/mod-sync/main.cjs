// mods/mod-sync/main.cjs
// 模组同步的 Node 端（主进程）：拉官方模组市场目录、下载 zip 并校验、只读扫描已装模组。
//
// 为什么这些放在 main：渲染端拿不到任意磁盘路径，而「拉 catalog → 下载到本模组缓存 → 校验 SHA-256」
// 需要落盘。安装与启用不在这里做：zip 校验通过后由渲染端把本地路径交给宿主自己的安装器
// （window.electron.mods.installModFromZip），启用再走宿主的 setModEnabled（原生确认窗）。
// 本文件不写 userData/mods、不删任何模组、不碰 mod-system.json；只写 api.storage.paths.cache。

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const os = require('os');

const CATALOG_ORIGIN = 'https://folium-compound.cielaniska.top';
const CATALOG_URL = `${CATALOG_ORIGIN}/catalog.json`;
const CATALOG_FORMAT = 'folium-market-catalog';

/** WebDAV 用户配置存放在宿主设置里；密码与它绑定的规范化地址/账号分开由宿主加密存储。 */
const WEBDAV_SECRET_KEY = 'webdavPassword';
const WEBDAV_BINDING_SECRET_KEY = 'webdavPasswordBinding';
const WEBDAV_BINDING_FORMAT = 'mod-sync-webdav-binding';
const WEBDAV_BINDING_VERSION = 1;
const WEBDAV_TIMEOUT_MS = 15000;
const WEBDAV_TRANSFER_TIMEOUT_MS = 120000;
const WEBDAV_LIST_FILE = 'folia-mod-list.json';
const WEBDAV_MANIFEST_FILE = 'mod-sync-manifest.json';
const WEBDAV_SNAPSHOT_FORMAT = 'folia-mod-snapshot';
const WEBDAV_SNAPSHOT_VERSION = 1;
const WEBDAV_LIST_MAX_BYTES = 256 * 1024;
const WEBDAV_MANIFEST_MAX_BYTES = 6 * 1024 * 1024;
const WEBDAV_LISTING_MAX_BYTES = 1024 * 1024;
const WEBDAV_ICON_MAX_CHARS = 8192;
const WEBDAV_PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>';
const WEBDAV_DIR_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const COMPUTER_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MOD_ICON_MAX_BYTES = 2 * 1024 * 1024;
const MOD_ICON_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const WEBDAV_SNAPSHOT_MAX_MODS = 500;
const ZIP_LIMITS = {
    maxArchiveBytes: 64 * 1024 * 1024,
    maxEntries: 2000,
    maxTotalBytes: 64 * 1024 * 1024,
    maxFileBytes: 32 * 1024 * 1024,
};

/** 与宿主 0.7.x 安装器上限一致：超过 64MB 的包宿主也不会收，提前拒掉省一次下载。 */
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15000;
const DOWNLOAD_TIMEOUT_MS = 120000;
/** 官方 catalog 的 Cache-Control 是 300 秒；本地缓存稍长一点，避免每次打网。 */
const LOCAL_TTL_MS = 10 * 60 * 1000;
const MOD_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** 读目录失败时自动再试一次（网络抖动）；被主动中止（超时 / 停用）不重试。 */
const fetchWithRetry = async (fetchImpl, url, init, attempts = 2) => {
    let lastError = null;
    for (let index = 0; index < attempts; index += 1) {
        try {
            return await fetchImpl(url, init);
        } catch (error) {
            lastError = error;
            if (init && init.signal && init.signal.aborted) break;
            if (index < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 2000));
        }
    }
    throw lastError;
};

const readJson = (file) => {
    try {
        const text = fs.readFileSync(file, 'utf8');
        return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
    } catch {
        return null;
    }
};

const writeJson = (file, value) => {
    const temp = `${file}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
        fs.writeFileSync(temp, JSON.stringify(value), 'utf8');
        fs.renameSync(temp, file);
    } catch (error) {
        try {
            fs.rmSync(temp, { force: true });
        } catch {
            // 清理失败不覆盖原始错误
        }
        throw error;
    }
};

/** 提前结束响应时把没读完的 body 取消掉，免得连接一直占着。 */
const cancelResponseBody = (response) => {
    try {
        const body = response && response.body;
        if (!body || typeof body.cancel !== 'function') return;
        const pending = body.cancel();
        if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch {
        // 取消失败无所谓
    }
};

/** 读取响应体并限制最大字节数；真实 fetch 的 body 走流式读取，超限立即取消。 */
const readBodyLimited = async (response, maxBytes, tooLargeCode) => {
    const body = response && response.body;
    if (body && typeof body.getReader === 'function') {
        const reader = body.getReader();
        const chunks = [];
        let total = 0;
        try {
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
                total += bytes.byteLength;
                if (total > maxBytes) {
                    try {
                        await reader.cancel();
                    } catch {
                        // 已经在失败路径上
                    }
                    const error = new Error(tooLargeCode);
                    error.code = tooLargeCode;
                    throw error;
                }
                chunks.push(bytes);
            }
        } finally {
            try {
                reader.releaseLock();
            } catch {
                // 已经释放
            }
        }
        const buffer = Buffer.alloc(total);
        let offset = 0;
        chunks.forEach((chunk) => {
            Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).copy(buffer, offset);
            offset += chunk.byteLength;
        });
        return buffer;
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) {
        const error = new Error(tooLargeCode);
        error.code = tooLargeCode;
        throw error;
    }
    return buffer;
};

/*
 * 只认官方站 `/downloads/` 下的包，且必须是同一个源：catalog 被篡改也换不成别的上游。
 */
const resolveDownloadUrl = (raw) => {
    if (typeof raw !== 'string' || raw.length === 0) return null;
    let url;
    try {
        url = new URL(raw, CATALOG_ORIGIN);
    } catch {
        return null;
    }
    if (url.origin !== CATALOG_ORIGIN || !url.pathname.startsWith('/downloads/')) return null;
    if (url.username || url.password) return null;
    return url.toString();
};

/** 封面图同样只允许官方站 `/previews/`（比 mod-market 更严一点）。 */
const resolvePreviewUrl = (raw) => {
    if (typeof raw !== 'string' || raw.length === 0) return null;
    let url;
    try {
        url = new URL(raw, CATALOG_ORIGIN);
    } catch {
        return null;
    }
    if (url.origin !== CATALOG_ORIGIN || !url.pathname.startsWith('/previews/')) return null;
    if (url.username || url.password) return null;
    return url.toString();
};

/**
 * 把 catalog 里的一条模组规范化。任何必需字段缺失/非法就整条丢弃（与宿主 catalog 客户端同一口径）：
 * id 符合宿主规则、version 是 X.Y.Z、download.url 同源且在 /downloads/ 下、download.sha256 是 64 位十六进制。
 */
const normalizeEntry = (entry) => {
    if (!isObject(entry) || !MOD_ID_PATTERN.test(String(entry.id ?? ''))) return null;
    const version = String(entry.version ?? '');
    if (!VERSION_PATTERN.test(version)) return null;
    const download = isObject(entry.download) ? entry.download : null;
    if (!download) return null;
    const url = resolveDownloadUrl(download.url);
    if (!url) return null;
    const sha256 = String(download.sha256 ?? '').toLowerCase();
    if (!SHA256_HEX_PATTERN.test(sha256)) return null;
    const preview = isObject(entry.preview) ? entry.preview : null;
    const previewUrl = preview ? resolvePreviewUrl(preview.url) : null;
    return {
        id: String(entry.id),
        name: String(entry.name ?? entry.id).slice(0, 120),
        version,
        author: entry.author ? String(entry.author).slice(0, 120) : '',
        description: String(entry.description ?? '').slice(0, 2000),
        origin: entry.origin === 'official' ? 'official' : 'community',
        channel: entry.channel === 'beta' ? 'beta' : 'release',
        permissions: Array.isArray(entry.permissions) ? entry.permissions.filter((id) => typeof id === 'string') : [],
        depends: Array.isArray(entry.depends) ? entry.depends.filter((id) => typeof id === 'string') : [],
        folia: entry.folia ? String(entry.folia) : null,
        download: { url, size: Number(download.size) || 0, sha256 },
        preview: previewUrl ? { url: previewUrl } : null,
    };
};

/** 顶层 catalog：format 必须匹配、mods 必须是数组；按 id 去重（先出现的为准）。 */
const normalizeCatalog = (raw) => {
    if (!isObject(raw) || raw.format !== CATALOG_FORMAT || !Array.isArray(raw.mods)) return null;
    const seen = new Set();
    const mods = [];
    raw.mods.forEach((item) => {
        const entry = normalizeEntry(item);
        if (!entry || seen.has(entry.id)) return;
        seen.add(entry.id);
        mods.push(entry);
    });
    return {
        format: CATALOG_FORMAT,
        version: Number(raw.version) || 0,
        commit: raw.commit ? String(raw.commit) : '',
        mods,
    };
};

const sha256Of = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

/* ------------------------------------------------------------ WebDAV + ZIP */

const isLoopbackHost = (hostname) => {
    const host = String(hostname ?? '').toLowerCase();
    return host === 'localhost' || host === '::1' || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);
};

/**
 * 规范化 WebDAV 配置：仅 https（回环地址允许 http）、URL 不能带凭据/查询/片段；
 * 远程目录按 `/` 拆成安全段（默认 mod-sync）。返回 { ok, config:{ baseUrl, segments, user } } 或错误码。
 */
const normalizeWebdavConfig = (raw) => {
    const input = isObject(raw) ? raw : {};
    const text = typeof input.url === 'string' ? input.url.trim() : '';
    if (!text) return { ok: false, error: 'webdav-url-invalid' };
    let parsed;
    try {
        parsed = new URL(text);
    } catch {
        return { ok: false, error: 'webdav-url-invalid' };
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        return { ok: false, error: 'webdav-url-invalid' };
    }
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname))) {
        return { ok: false, error: 'webdav-url-insecure' };
    }
    if (!parsed.pathname.endsWith('/')) parsed.pathname += '/';
    const baseUrl = parsed.toString();
    const rawDir = typeof input.dir === 'string' ? input.dir.trim() : '';
    const dirText = rawDir.length > 0 ? rawDir : 'mod-sync';
    const parts = dirText.split('/').filter((part) => part.length > 0);
    if (parts.length === 0 || parts.some((part) => part === '.' || part === '..' || !WEBDAV_DIR_SEGMENT_PATTERN.test(part))) {
        return { ok: false, error: 'webdav-dir-invalid' };
    }
    const user = typeof input.user === 'string' ? input.user.trim() : '';
    return { ok: true, config: { baseUrl, segments: parts, user } };
};

/** 在已校验的配置下拼出 WebDAV URL：segments 是相对基础 URL 的完整目录段；filename 省略时是目录（结尾 /）。 */
const webdavUrlFor = (config, segments, filename) => {
    const url = new URL(config.baseUrl);
    const prefix = url.pathname.replace(/\/+$/, '');
    const names = filename === undefined ? segments : [...segments, filename];
    const pathPart = names.map((segment) => encodeURIComponent(segment)).join('/');
    url.pathname = `${prefix}/${pathPart}${filename === undefined ? '/' : ''}`;
    return url.toString();
};

const buildWebdavAuthHeader = (user, password) => {
    if (!user && !password) return null;
    const token = Buffer.from(`${user}:${password ?? ''}`, 'utf8').toString('base64');
    return `Basic ${token}`;
};

/** 密码绑定记录：规范化服务器地址 + 账号 + 密码哈希，三项必须与当前配置和密码一致才允许发 Basic Auth。 */
const serializeWebdavBinding = (config, password) => JSON.stringify({
    format: WEBDAV_BINDING_FORMAT,
    version: WEBDAV_BINDING_VERSION,
    serverUrl: config.baseUrl,
    user: config.user,
    passwordHash: sha256Of(Buffer.from(String(password ?? ''), 'utf8')),
});

const parseWebdavBinding = (raw) => {
    if (typeof raw !== 'string' || raw.length === 0) return null;
    let data;
    try {
        data = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!isObject(data)
        || data.format !== WEBDAV_BINDING_FORMAT
        || Number(data.version) !== WEBDAV_BINDING_VERSION
        || typeof data.serverUrl !== 'string'
        || typeof data.user !== 'string'
        || typeof data.passwordHash !== 'string'
        || !SHA256_HEX_PATTERN.test(data.passwordHash)) {
        return null;
    }
    const normalized = normalizeWebdavConfig({ url: data.serverUrl, user: data.user, dir: 'mod-sync' });
    if (!normalized.ok) return null;
    return {
        serverUrl: normalized.config.baseUrl,
        user: normalized.config.user,
        passwordHash: data.passwordHash,
    };
};

/** 把宿主的电脑名清洗成安全的 WebDAV 目录名；不合规字符替换为连字符。 */
const sanitizeComputerName = (raw) => {
    const source = String(raw ?? '').trim() || 'computer';
    let base = source
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/^[^A-Za-z0-9]+/, '')
        .replace(/[^A-Za-z0-9]+$/, '')
        .replace(/[._-]{2,}/g, '-')
        .slice(0, 64)
        .replace(/[^A-Za-z0-9]+$/, '');
    if (!base) base = 'computer';
    if (base === 'mods') base = 'mods-pc';
    if (source !== base) {
        // 清洗后与原电脑名不同（或用了保留名）时加原文哈希后缀，避免不同电脑撞到同一个远端目录。
        const suffix = sha256Of(Buffer.from(source, 'utf8')).slice(0, 8);
        const head = base.slice(0, Math.max(1, 64 - 1 - suffix.length)).replace(/[^A-Za-z0-9]+$/, '') || 'computer';
        base = `${head}-${suffix}`;
    }
    if (!COMPUTER_SEGMENT_PATTERN.test(base)) {
        const suffix = sha256Of(Buffer.from(source, 'utf8')).slice(0, 8);
        base = `computer-${suffix}`;
    }
    return base;
};

const localComputerName = () => sanitizeComputerName(os.hostname());

const normalizeComputerSegment = (raw) => {
    const name = typeof raw === 'string' ? raw.trim() : '';
    return COMPUTER_SEGMENT_PATTERN.test(name) ? name : null;
};

/** 清单里可选的小图标（缩略图 data URL）；格式或长度不合规就当作没有图标。 */
const normalizeSnapshotIcon = (value) => {
    if (typeof value !== 'string' || value.length === 0 || value.length > WEBDAV_ICON_MAX_CHARS) return null;
    if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
    return value;
};

const decodeXmlEntities = (text) => String(text).replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos));/g, (whole, hex, dec, named) => {
    if (hex) {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    if (dec) {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    const map = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    return map[String(named).toLowerCase()] ?? whole;
});

/** 线性扫描 WebDAV PROPFIND Depth:1 的 multistatus（不做跨块正则回溯），取出直接子目录。 */
const parseWebdavComputerFolders = (xml, listUrl) => {
    if (typeof xml !== 'string') return null;
    let base;
    try {
        base = new URL(listUrl);
    } catch {
        return null;
    }
    const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
    const names = new Set();
    let sawMultistatus = false;
    let inResponse = false;
    let hrefStart = -1;
    let hrefRaw = '';
    let isCollection = false;
    const acceptResponse = () => {
        if (!hrefRaw) return;
        const rawHref = decodeXmlEntities(hrefRaw.trim());
        if (!rawHref) return;
        if (!isCollection && !/\/\s*$/.test(rawHref)) return;
        let resolved;
        try {
            resolved = new URL(rawHref, base.toString());
        } catch {
            return;
        }
        if (resolved.origin !== base.origin) return;
        if (!resolved.pathname.startsWith(basePath)) return;
        const rest = resolved.pathname.slice(basePath.length).replace(/\/+$/, '');
        if (!rest || rest.includes('/')) return;
        let segment;
        try {
            segment = decodeURIComponent(rest);
        } catch {
            return;
        }
        const name = normalizeComputerSegment(segment);
        if (!name || name === 'mods') return;
        names.add(name);
    };
    let index = 0;
    while (index < xml.length) {
        const lt = xml.indexOf('<', index);
        if (lt < 0) break;
        const gt = xml.indexOf('>', lt + 1);
        if (gt < 0) break;
        const raw = xml.slice(lt + 1, gt);
        index = gt + 1;
        if (!raw || raw.startsWith('?') || raw.startsWith('!')) continue;
        let cursor = 0;
        while (cursor < raw.length && /\s/.test(raw[cursor])) cursor += 1;
        let closing = false;
        if (raw[cursor] === '/') {
            closing = true;
            cursor += 1;
        }
        while (cursor < raw.length && /\s/.test(raw[cursor])) cursor += 1;
        const nameStart = cursor;
        while (cursor < raw.length && /[A-Za-z0-9_.:-]/.test(raw[cursor])) cursor += 1;
        if (cursor === nameStart) continue;
        const qname = raw.slice(nameStart, cursor).toLowerCase();
        const local = qname.includes(':') ? qname.slice(qname.indexOf(':') + 1) : qname;
        const selfClosing = /\/\s*$/.test(raw);
        if (local === 'multistatus') {
            sawMultistatus = true;
            continue;
        }
        if (local === 'response') {
            if (!closing) {
                inResponse = true;
                hrefStart = -1;
                hrefRaw = '';
                isCollection = false;
            } else if (inResponse) {
                acceptResponse();
                inResponse = false;
                hrefStart = -1;
                hrefRaw = '';
                isCollection = false;
            }
            continue;
        }
        if (local === 'href') {
            if (!closing && !selfClosing) {
                hrefStart = gt + 1;
            } else if (closing && inResponse && hrefStart >= 0) {
                hrefRaw = xml.slice(hrefStart, lt);
                hrefStart = -1;
            }
            continue;
        }
        if (local === 'collection' && !closing && inResponse) isCollection = true;
    }
    if (!sawMultistatus) return null;
    return [...names].sort((left, right) => left.localeCompare(right));
};

const normalizeSnapshotEntry = (entry) => {
    if (!isObject(entry)) return null;
    const id = String(entry.id ?? '');
    if (!MOD_ID_PATTERN.test(id)) return null;
    const version = String(entry.version ?? '');
    if (!VERSION_PATTERN.test(version)) return null;
    const file = String(entry.file ?? '');
    if (file !== `${id}-${version}.zip`) return null;
    const sha256 = String(entry.sha256 ?? '').toLowerCase();
    if (!SHA256_HEX_PATTERN.test(sha256)) return null;
    const size = Number(entry.size);
    if (!Number.isInteger(size) || size < 0 || size > MAX_ARCHIVE_BYTES) return null;
    if (typeof entry.enabled !== 'boolean') return null;
    const icon = normalizeSnapshotIcon(entry.icon);
    return { id, version, enabled: entry.enabled === true, file, sha256, size, ...(icon ? { icon } : {}) };
};

/** 整份快照清单必须全部合法：任一坏条目、重复 id 或超上限都整份拒绝。 */
const normalizeSnapshot = (raw) => {
    if (!isObject(raw) || raw.format !== WEBDAV_SNAPSHOT_FORMAT || Number(raw.version) !== WEBDAV_SNAPSHOT_VERSION || !Array.isArray(raw.mods)) {
        return null;
    }
    if (raw.mods.length > WEBDAV_SNAPSHOT_MAX_MODS) return null;
    const seen = new Set();
    const mods = [];
    for (const item of raw.mods) {
        const entry = normalizeSnapshotEntry(item);
        if (!entry || seen.has(entry.id)) return null;
        seen.add(entry.id);
        mods.push(entry);
    }
    return {
        format: WEBDAV_SNAPSHOT_FORMAT,
        version: WEBDAV_SNAPSHOT_VERSION,
        exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
        mods,
    };
};

const crc32 = (buffer) => {
    let crc = 0xffffffff;
    for (let index = 0; index < buffer.length; index += 1) {
        crc ^= buffer[index];
        for (let bit = 0; bit < 8; bit += 1) {
            crc = (crc & 1) === 1 ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
};

const zipError = (code) => {
    const error = new Error(code);
    error.code = code;
    return error;
};

/** 用内置 zlib 打最小 ZIP（deflate/store、UTF-8 文件名、固定时间戳，按路径排序，输出可复现）。 */
const createZipBuffer = (entries) => {
    if (entries.length > ZIP_LIMITS.maxEntries) throw zipError('webdav-zip-too-many-files');
    const chunks = [];
    const centralParts = [];
    let offset = 0;
    let totalUncompressed = 0;
    const dosTime = 0;
    const dosDate = 0x0021; // 1980-01-01
    for (const entry of entries) {
        const nameBuffer = Buffer.from(entry.name, 'utf8');
        const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
        if (data.length > ZIP_LIMITS.maxFileBytes) throw zipError('webdav-zip-too-large');
        totalUncompressed += data.length;
        if (totalUncompressed > ZIP_LIMITS.maxTotalBytes) throw zipError('webdav-zip-too-large');

        const deflated = zlib.deflateRawSync(data, { level: 6 });
        const useDeflate = deflated.length < data.length;
        const method = useDeflate ? 8 : 0;
        const body = useDeflate ? deflated : data;
        const checksum = crc32(data);

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt16LE(dosTime, 10);
        local.writeUInt16LE(dosDate, 12);
        local.writeUInt32LE(checksum, 14);
        local.writeUInt32LE(body.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuffer.length, 26);
        local.writeUInt16LE(0, 28);

        if (offset + local.length + nameBuffer.length + body.length > ZIP_LIMITS.maxArchiveBytes) {
            throw zipError('webdav-zip-too-large');
        }
        chunks.push(local, nameBuffer, body);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt16LE(dosTime, 12);
        central.writeUInt16LE(dosDate, 14);
        central.writeUInt32LE(checksum, 16);
        central.writeUInt32LE(body.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBuffer.length, 28);
        central.writeUInt16LE(0, 30);
        central.writeUInt16LE(0, 32);
        central.writeUInt16LE(0, 34);
        central.writeUInt16LE(0, 36);
        central.writeUInt32LE(0, 38);
        central.writeUInt32LE(offset, 42);
        centralParts.push(central, nameBuffer);

        offset += local.length + nameBuffer.length + body.length;
    }
    const centralBuffer = Buffer.concat(centralParts);
    if (offset + centralBuffer.length + 22 > ZIP_LIMITS.maxArchiveBytes) throw zipError('webdav-zip-too-large');
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralBuffer.length, 12);
    end.writeUInt32LE(offset, 16);
    end.writeUInt16LE(0, 20);
    return Buffer.concat([...chunks, centralBuffer, end]);
};

/** 读取一个模组目录的所有普通文件（跳过符号链接/特殊文件），按相对路径排序后打成 ZIP。 */
const createZipFromDirectory = (rootDir) => {
    const files = [];
    let totalBytes = 0;
    const isVanished = (error) => error && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
    const readError = (error, relative) => {
        const code = error && error.code ? error.code : String(error);
        return zipError(`webdav-zip-read-failed:${code}:${relative}`);
    };
    const walk = (dir, relativeParts) => {
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (error) {
            // 正在运行的模组可能让子目录/文件在遍历时消失；根目录本身不在就直接报错。
            if (relativeParts.length > 0 && isVanished(error)) return;
            throw readError(error, relativeParts.join('/') || '.');
        }
        entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isSymbolicLink()) continue;
            const nextParts = [...relativeParts, entry.name];
            if (entry.isDirectory()) {
                walk(full, nextParts);
                continue;
            }
            if (!entry.isFile()) continue;
            if (files.length + 1 > ZIP_LIMITS.maxEntries) throw zipError('webdav-zip-too-many-files');
            let stat;
            try {
                stat = fs.statSync(full);
            } catch (error) {
                // 已消失的文件跳过（与宿主算目录摘要时的容错一致），其余错误带上相对路径。
                if (isVanished(error)) continue;
                throw readError(error, nextParts.join('/'));
            }
            if (stat.size > ZIP_LIMITS.maxFileBytes) throw zipError('webdav-zip-too-large');
            totalBytes += stat.size;
            if (totalBytes > ZIP_LIMITS.maxTotalBytes) throw zipError('webdav-zip-too-large');
            let data;
            try {
                data = fs.readFileSync(full);
            } catch (error) {
                if (isVanished(error)) continue;
                throw readError(error, nextParts.join('/'));
            }
            files.push({ name: nextParts.join('/'), data });
        }
    };
    walk(rootDir, []);
    return createZipBuffer(files);
};

function activate(api) {
    // 缓存目录来自 api.storage.paths.cache（需要 filesystem.data）：.../mods-cache/<模组 id>。
    // 由它反推 userData 再拼出 userData/mods（与 mod-market 同一条约定），用来只读扫描已装模组。
    let cacheDir = null;
    let userModsDir = null;
    /** 进行中的请求：模组停用时一起 abort，免得关掉后还在写缓存。 */
    const inflight = new Set();

    const ensureDirs = () => {
        if (!cacheDir) {
            cacheDir = api.storage && api.storage.paths && api.storage.paths.cache;
            if (!cacheDir) throw new Error('storage-paths-unavailable');
            const userDataDir = path.dirname(path.dirname(cacheDir));
            userModsDir = path.join(userDataDir, 'mods');
        }
        return cacheDir;
    };

    const track = (controller) => {
        inflight.add(controller);
        return () => inflight.delete(controller);
    };

    /* ---------------------------------------------------------------- catalog */

    const catalogCacheFile = () => path.join(ensureDirs(), 'catalog.json');

    const readCachedCatalog = () => {
        const cached = readJson(catalogCacheFile());
        if (!isObject(cached) || cached.origin !== CATALOG_ORIGIN) return null;
        const catalog = normalizeCatalog(cached.catalog);
        if (!catalog) return null;
        return {
            catalog,
            etag: typeof cached.etag === 'string' ? cached.etag : '',
            fetchedAt: Number(cached.fetchedAt) || 0,
        };
    };

    const shapeCatalog = (catalog, extra) => ({
        ok: true,
        version: catalog.version,
        commit: catalog.commit,
        mods: catalog.mods,
        ...extra,
    });

    const fetchCatalog = async ({ force } = {}) => {
        const cached = readCachedCatalog();
        const fresh = cached && !force && Date.now() - cached.fetchedAt < LOCAL_TTL_MS;
        if (fresh) {
            return shapeCatalog(cached.catalog, { source: 'cache', stale: false, fetchedAt: cached.fetchedAt, etag: cached.etag });
        }

        const controller = new AbortController();
        const untrack = track(controller);
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
            const headers = { accept: 'application/json' };
            if (cached && cached.etag) headers['if-none-match'] = cached.etag;
            const fetchImpl = fetch;
            const response = await fetchWithRetry(fetchImpl, CATALOG_URL, {
                headers,
                signal: controller.signal,
                cache: 'no-store',
                // 目录也只认同源直出：除了 304 协商，3xx 一律拒绝（不跟到别的主机）。
                redirect: 'manual',
            });

            if (response.status === 304 && cached) {
                cancelResponseBody(response);
                const fetchedAt = Date.now();
                writeJson(catalogCacheFile(), { origin: CATALOG_ORIGIN, catalog: cached.catalog, etag: cached.etag, fetchedAt });
                return shapeCatalog(cached.catalog, { source: 'cache', stale: false, fetchedAt, etag: cached.etag });
            }
            if (response.status >= 300 && response.status < 400) {
                cancelResponseBody(response);
                throw new Error('catalog-redirect-blocked');
            }
            if (!response.ok) {
                cancelResponseBody(response);
                throw new Error(`catalog-http:${response.status}`);
            }

            const text = (await readBodyLimited(response, 8 * 1024 * 1024, 'catalog-too-large')).toString('utf8');
            let parsed;
            try {
                parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
            } catch {
                throw new Error('catalog-not-json');
            }
            const catalog = normalizeCatalog(parsed);
            if (!catalog) throw new Error('catalog-unexpected-format');

            const etag = response.headers.get('etag') || '';
            const fetchedAt = Date.now();
            writeJson(catalogCacheFile(), { origin: CATALOG_ORIGIN, catalog, etag, fetchedAt });
            return shapeCatalog(catalog, { source: 'network', stale: false, fetchedAt, etag });
        } catch (error) {
            const code = controller.signal.aborted ? 'catalog-timeout' : String(error && error.message ? error.message : error);
            api.log.warn(`拉取官方模组目录失败：${code}`);
            if (cached) {
                // 断网时先给旧目录，让导入计划还能算；界面会标明「可能是缓存」。
                return shapeCatalog(cached.catalog, {
                    source: 'cache',
                    stale: true,
                    fetchedAt: cached.fetchedAt,
                    etag: cached.etag,
                    error: code,
                });
            }
            return { ok: false, error: code, mods: [] };
        } finally {
            clearTimeout(timer);
            untrack();
        }
    };

    /* -------------------------------------------------------------- installed */

    /** 一个目录里可能多套一层（手动解压的常见形态），与宿主发现规则一致。 */
    const resolveModRoot = (dir) => {
        if (fs.existsSync(path.join(dir, 'mod.json'))) return dir;
        let children = [];
        try {
            children = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
            return dir;
        }
        const candidates = children
            .filter((child) => child.isDirectory() && !child.name.startsWith('.'))
            .map((child) => path.join(dir, child.name))
            .filter((child) => fs.existsSync(path.join(child, 'mod.json')));
        return candidates.length === 1 ? candidates[0] : dir;
    };

    const modIconCache = new Map();

    /** 读取模组目录里的 preview（或 assets/icon）并转为 data URL；路径必须留在模组目录内。 */
    const readModIconDataUrl = (root, manifest) => {
        const candidates = [];
        if (isObject(manifest) && typeof manifest.preview === 'string' && manifest.preview.trim()) {
            candidates.push(manifest.preview.trim());
        }
        candidates.push('assets/icon.png', 'assets/icon.jpg', 'assets/icon.jpeg', 'assets/icon.webp', 'icon.png', 'icon.jpg', 'icon.jpeg', 'icon.webp');
        const rootResolved = path.resolve(root);
        for (const relative of candidates) {
            if (typeof relative !== 'string' || relative.length === 0 || relative.includes('\\') || path.isAbsolute(relative)) continue;
            const parts = relative.split('/');
            if (parts.some((part) => !part || part === '.' || part === '..')) continue;
            const mime = MOD_ICON_MIME[path.extname(relative).toLowerCase()];
            if (!mime) continue;
            const full = path.resolve(rootResolved, ...parts);
            if (!full.startsWith(rootResolved + path.sep)) continue;
            try {
                let valid = true;
                let current = rootResolved;
                let stat = null;
                for (let index = 0; index < parts.length; index += 1) {
                    current = path.join(current, parts[index]);
                    stat = fs.lstatSync(current);
                    if (stat.isSymbolicLink()) {
                        valid = false;
                        break;
                    }
                    if (index < parts.length - 1) {
                        if (!stat.isDirectory()) {
                            valid = false;
                            break;
                        }
                    } else if (!stat.isFile() || stat.size <= 0 || stat.size > MOD_ICON_MAX_BYTES) {
                        valid = false;
                    }
                }
                if (!valid || !stat) continue;
                const cacheKey = `${full}:${stat.size}:${stat.mtimeMs}`;
                const cached = modIconCache.get(cacheKey);
                if (cached) return cached;
                const dataUrl = `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
                if (modIconCache.size < 256) modIconCache.set(cacheKey, dataUrl);
                return dataUrl;
            } catch {
                // 试下一个候选
            }
        }
        return null;
    };

    /** 只读扫描 userData/mods 下的用户安装模组（不含内置 resources/mods、仓库 mods/ 开发版）。 */
    const readInstalled = (options = {}) => {
        ensureDirs();
        const withIcons = Boolean(options && options.icons === true);
        let entries = [];
        try {
            entries = fs.readdirSync(userModsDir, { withFileTypes: true });
        } catch (error) {
            // 目录还不存在 = 没装过用户模组；其它读取错误不能当成空列表，否则会把已装模组重新规划成「安装」。
            if (error && error.code === 'ENOENT') return { ok: true, mods: [], computer: localComputerName() };
            api.log.warn(`扫描已安装模组失败：${error && (error.code || error.message) ? (error.code || error.message) : String(error)}`);
            return { ok: false, error: 'installed-unavailable' };
        }
        const mods = [];
        const seenIds = new Set();
        entries
            .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
            .forEach((entry) => {
                const root = resolveModRoot(path.join(userModsDir, entry.name));
                const manifest = readJson(path.join(root, 'mod.json'));
                if (!isObject(manifest) || !MOD_ID_PATTERN.test(String(manifest.id ?? ''))) return;
                const id = String(manifest.id);
                // 同一 id 有多个目录时只保留第一个（与宿主发现顺序一致），避免列表重复、上传取错目录或重复 id 清单被拒。
                if (seenIds.has(id)) return;
                seenIds.add(id);
                const mod = {
                    id,
                    version: String(manifest.version ?? ''),
                    name: String(manifest.name ?? manifest.id),
                    folder: entry.name,
                };
                if (withIcons) {
                    const icon = readModIconDataUrl(root, manifest);
                    if (icon) mod.icon = icon;
                }
                mods.push(mod);
            });
        mods.sort((left, right) => left.id.localeCompare(right.id));
        return { ok: true, mods, computer: localComputerName() };
    };

    /* --------------------------------------------------------------- download */

    const packagePath = (id, version) => {
        const safeVersion = String(version).replace(/[^0-9A-Za-z.+_-]/g, '_').slice(0, 32) || '0';
        return path.join(ensureDirs(), 'packages', `${id}-${safeVersion}.zip`);
    };

    /**
     * 下载一个模组包到本模组缓存目录并核对 catalog 声明的 SHA-256。
     * 返回绝对路径，渲染端再把这个路径交给宿主安装器。校验不过的 buffer 不会写盘。
     */
    const downloadPackage = async ({ id, url, sha256, version } = {}) => {
        if (!MOD_ID_PATTERN.test(String(id ?? ''))) return { ok: false, error: 'download-bad-id' };
        const target = resolveDownloadUrl(url);
        if (!target) return { ok: false, error: 'download-bad-url' };
        const expected = String(sha256 ?? '').toLowerCase();
        if (!SHA256_HEX_PATTERN.test(expected)) return { ok: false, error: 'download-no-checksum' };

        const file = packagePath(id, version);
        // 同一个包重复同步时不必再下一次（按哈希确认缓存里那份没坏）。
        try {
            const existing = fs.readFileSync(file);
            if (existing.length <= MAX_ARCHIVE_BYTES && sha256Of(existing) === expected) {
                return { ok: true, path: file, size: existing.length, cached: true };
            }
        } catch {
            // 没命中缓存
        }

        const controller = new AbortController();
        const untrack = track(controller);
        const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
        try {
            const fetchImpl = fetch;
            const response = await fetchImpl(target, {
                headers: { accept: 'application/zip,application/octet-stream' },
                signal: controller.signal,
                // 不跟随任何跳转：下载只接受官方站同源 /downloads/ 直接返回的文件。
                redirect: 'manual',
            });
            if (response.status >= 300 && response.status < 400) {
                cancelResponseBody(response);
                return { ok: false, error: 'download-redirect-blocked' };
            }
            if (!response.ok) {
                cancelResponseBody(response);
                return { ok: false, error: `download-http:${response.status}` };
            }
            const declared = Number(response.headers.get('content-length'));
            if (Number.isFinite(declared) && declared > MAX_ARCHIVE_BYTES) {
                cancelResponseBody(response);
                return { ok: false, error: 'download-too-large' };
            }
            const buffer = await readBodyLimited(response, MAX_ARCHIVE_BYTES, 'download-too-large');
            if (buffer.length === 0) return { ok: false, error: 'download-empty' };
            const actual = sha256Of(buffer);
            if (actual !== expected) {
                api.log.warn(`下载的模组包哈希不符：${id}（期望 ${expected.slice(0, 12)}…，实际 ${actual.slice(0, 12)}…）`);
                return { ok: false, error: 'download-checksum-mismatch' };
            }

            fs.mkdirSync(path.dirname(file), { recursive: true });
            // 先写 .part 再改名（随机后缀避免并发实例撞名）：中途失败不会留下一个看起来完整的 zip。
            const temp = `${file}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.part`;
            try {
                fs.writeFileSync(temp, buffer);
                fs.renameSync(temp, file);
            } catch (error) {
                try {
                    fs.rmSync(temp, { force: true });
                } catch {
                    // 清理失败保留原始错误
                }
                throw error;
            }
            api.log.info(`已下载 ${id} v${version}（${buffer.length} 字节，SHA-256 已核对）`);
            return { ok: true, path: file, size: buffer.length, cached: false };
        } catch (error) {
            if (error && error.code === 'download-too-large') return { ok: false, error: 'download-too-large' };
            if (controller.signal.aborted) return { ok: false, error: 'download-timeout' };
            return { ok: false, error: `download-failed:${String(error && error.message ? error.message : error)}` };
        } finally {
            clearTimeout(timer);
            untrack();
        }
    };

    /** 安装成功后清掉缓存里的 zip（省地方）；路径必须在本模组 cache/packages 内。 */
    const dropPackage = ({ path: file } = {}) => {
        if (typeof file !== 'string' || !file.toLowerCase().endsWith('.zip')) {
            return { ok: false, error: 'download-bad-path' };
        }
        const root = path.join(ensureDirs(), 'packages');
        if (!path.resolve(file).startsWith(path.resolve(root) + path.sep)) {
            return { ok: false, error: 'download-outside-cache' };
        }
        try {
            fs.rmSync(file, { force: true });
            return { ok: true };
        } catch {
            return { ok: false, error: 'download-drop-failed' };
        }
    };

    const prunePackages = () => {
        let root = '';
        try {
            root = path.join(ensureDirs(), 'packages');
        } catch {
            return { ok: true, removed: 0 };
        }
        let entries = [];
        try {
            entries = fs.readdirSync(root, { withFileTypes: true });
        } catch {
            return { ok: true, removed: 0 };
        }
        const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
        let removed = 0;
        entries.forEach((entry) => {
            if (!entry.isFile()) return;
            const full = path.join(root, entry.name);
            try {
                if (fs.statSync(full).mtimeMs < cutoff) {
                    fs.rmSync(full, { force: true });
                    removed += 1;
                }
            } catch {
                // 清缓存是顺手的，失败就算了
            }
        });
        return { ok: true, removed };
    };

    /* ----------------------------------------------------------------- webdav */

    /**
     * 区分「确认未设置」与「已设置但暂时读不到」：
     * - has 明确返回 false 才是 none（唯一允许匿名请求的情况）；
     * - has 抛错 / 不可用 / 返回非布尔 → unreadable（状态未知，不发 WebDAV 请求）；
     * - has 为 true 但 get 抛错或返回空串 / null → unreadable（保留绑定，提示重试）。
     */
    const readWebdavSecret = async (key) => {
        if (!api.secrets || typeof api.secrets.has !== 'function' || typeof api.secrets.get !== 'function') {
            return { state: 'unreadable', error: 'webdav-secrets-unavailable' };
        }
        let present;
        try {
            present = await api.secrets.has(key);
        } catch (error) {
            api.log.warn(`WebDAV 密钥状态读取失败（${key}）`, error);
            return { state: 'unreadable', error: 'webdav-secrets-unavailable' };
        }
        if (present === false) return { state: 'none' };
        if (present !== true) {
            api.log.warn(`WebDAV 密钥状态未知（${key}）`);
            return { state: 'unreadable', error: 'webdav-secrets-unavailable' };
        }
        let value;
        try {
            value = await api.secrets.get(key);
        } catch (error) {
            api.log.warn(`WebDAV 密钥读取失败（${key}）`, error);
            return { state: 'unreadable', error: 'webdav-password-unreadable' };
        }
        if (typeof value !== 'string' || value.length === 0) {
            api.log.warn(`WebDAV 密钥读取为空（${key}）`);
            return { state: 'unreadable', error: 'webdav-password-unreadable' };
        }
        return { state: 'present', value };
    };

    /**
     * 读取密码并核对绑定：确认没有密码 → none（允许匿名请求）；已设置但读不到 → unreadable；
     * 旧配置没有绑定记录 → unbound；地址/账号/密码哈希任一对不上 → mismatch。
     * unreadable / unbound / mismatch 都不允许发 WebDAV 请求，也不改动已有绑定记录。
     */
    const readWebdavCredential = async (config) => {
        const passwordEntry = await readWebdavSecret(WEBDAV_SECRET_KEY);
        if (passwordEntry.state === 'none') return { state: 'none' };
        if (passwordEntry.state !== 'present') {
            return { state: 'unreadable', error: passwordEntry.error || 'webdav-password-unreadable' };
        }
        const password = passwordEntry.value;
        const bindingEntry = await readWebdavSecret(WEBDAV_BINDING_SECRET_KEY);
        if (bindingEntry.state === 'unreadable') {
            return { state: 'unreadable', error: bindingEntry.error || 'webdav-password-unreadable' };
        }
        if (bindingEntry.state === 'none') return { state: 'unbound' };
        const binding = parseWebdavBinding(bindingEntry.value);
        if (!binding) return { state: 'unbound' };
        const passwordHash = sha256Of(Buffer.from(password, 'utf8'));
        if (binding.serverUrl !== config.baseUrl || binding.user !== config.user || binding.passwordHash !== passwordHash) {
            return { state: 'mismatch' };
        }
        return { state: 'bound', password };
    };

    const writeWebdavBinding = async (config, password) => {
        if (!api.secrets || typeof api.secrets.set !== 'function') {
            return { ok: false, error: 'webdav-secrets-unavailable' };
        }
        try {
            await api.secrets.set(WEBDAV_BINDING_SECRET_KEY, serializeWebdavBinding(config, password));
            return { ok: true, state: 'bound' };
        } catch (error) {
            api.log.warn('WebDAV 密码绑定写入失败', error);
            return { ok: false, error: 'webdav-binding-write-failed' };
        }
    };

    const requireWebdavConfig = (raw) => {
        const normalized = normalizeWebdavConfig(raw);
        return normalized.ok ? normalized : { ok: false, error: normalized.error };
    };

    const webdavRequest = async (config, method, url, options = {}) => {
        const { headers = {}, body = null, maxBytes = 0, timeoutMs = WEBDAV_TIMEOUT_MS, allowStatuses = [] } = options;
        const credential = await readWebdavCredential(config);
        if (credential.state === 'unreadable') {
            return { ok: false, error: credential.error || 'webdav-password-unreadable' };
        }
        if (credential.state === 'unbound' || credential.state === 'mismatch') {
            return { ok: false, error: 'webdav-password-unbound' };
        }
        const password = credential.state === 'bound' ? credential.password : null;
        const auth = buildWebdavAuthHeader(config.user, password);
        const controller = new AbortController();
        const untrack = track(controller);
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const requestHeaders = { ...headers };
            if (auth) requestHeaders.authorization = auth;
            const response = await fetch(url, {
                method,
                headers: requestHeaders,
                body: body === null || body === undefined ? undefined : body,
                signal: controller.signal,
                redirect: 'manual',
            });
            if (response.status >= 300 && response.status < 400) {
                cancelResponseBody(response);
                return { ok: false, error: 'webdav-redirect-blocked' };
            }
            const allowed = response.ok || allowStatuses.includes(response.status);
            if (!allowed) {
                cancelResponseBody(response);
                if (response.status === 404) return { ok: false, error: 'webdav-not-found' };
                if (response.status === 401 || response.status === 403) return { ok: false, error: 'webdav-auth-failed' };
                return { ok: false, error: `webdav-http:${response.status}` };
            }
            if (maxBytes > 0) {
                let buffer;
                try {
                    buffer = await readBodyLimited(response, maxBytes, 'webdav-too-large');
                } catch (error) {
                    if (error && error.code === 'webdav-too-large') return { ok: false, error: 'webdav-too-large' };
                    throw error;
                }
                return { ok: true, status: response.status, buffer };
            }
            cancelResponseBody(response);
            return { ok: true, status: response.status };
        } catch (error) {
            if (controller.signal.aborted) return { ok: false, error: 'webdav-timeout' };
            return { ok: false, error: `webdav-failed:${String(error && error.message ? error.message : error)}` };
        } finally {
            clearTimeout(timer);
            untrack();
        }
    };

    const ensureWebdavDirs = async (config, options = {}) => {
        const { computer = null, withMods = false } = options || {};
        for (let index = 0; index < config.segments.length; index += 1) {
            const url = webdavUrlFor(config, config.segments.slice(0, index + 1));
            const res = await webdavRequest(config, 'MKCOL', url, { allowStatuses: [405] });
            if (!res.ok) return res;
        }
        if (!computer) return { ok: true };
        const computerUrl = webdavUrlFor(config, [...config.segments, computer]);
        const computerRes = await webdavRequest(config, 'MKCOL', computerUrl, { allowStatuses: [405] });
        if (!computerRes.ok) return computerRes;
        if (!withMods) return { ok: true };
        const modsUrl = webdavUrlFor(config, [...config.segments, computer, 'mods']);
        const modsRes = await webdavRequest(config, 'MKCOL', modsUrl, { allowStatuses: [405] });
        return modsRes.ok ? { ok: true } : modsRes;
    };

    const uploadWebdavText = async (config, filename, text, contentType, computer = null) => {
        const computerSegment = computer ? normalizeComputerSegment(computer) : null;
        if (computer && !computerSegment) return { ok: false, error: 'webdav-computer-invalid' };
        const dirs = await ensureWebdavDirs(config, { computer: computerSegment });
        if (!dirs.ok) return dirs;
        const body = Buffer.from(text, 'utf8');
        const targetSegments = computerSegment ? [...config.segments, computerSegment] : config.segments;
        const res = await webdavRequest(config, 'PUT', webdavUrlFor(config, targetSegments, filename), {
            headers: { 'content-type': contentType },
            body,
            timeoutMs: WEBDAV_TRANSFER_TIMEOUT_MS,
        });
        return res.ok ? { ok: true, bytes: body.length } : res;
    };

    const uploadWebdavMod = async (request) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const id = String(request.id ?? '');
        const version = String(request.version ?? '');
        if (!MOD_ID_PATTERN.test(id) || !VERSION_PATTERN.test(version)) return { ok: false, error: 'webdav-bad-mod' };
        const installed = readInstalled();
        if (!installed.ok) return installed;
        const found = installed.mods.find((item) => item.id === id);
        if (!found) return { ok: false, error: 'webdav-mod-not-installed' };
        if (String(found.version ?? '') !== version) return { ok: false, error: 'webdav-bad-mod' };
        const root = resolveModRoot(path.join(userModsDir, found.folder));
        if (!fs.existsSync(root)) return { ok: false, error: `webdav-zip-read-failed:ENOENT:${found.folder}` };
        let zipBuffer;
        try {
            zipBuffer = createZipFromDirectory(root);
        } catch (error) {
            const code = error && error.code ? error.code : `webdav-zip-read-failed:${String(error && error.message ? error.message : error)}`;
            api.log.warn(`打包 ${id} v${version} 失败：${code}`);
            return { ok: false, error: code };
        }
        const computer = localComputerName();
        const dirs = await ensureWebdavDirs(configResult.config, { computer, withMods: true });
        if (!dirs.ok) return dirs;
        const file = `${id}-${version}.zip`;
        const res = await webdavRequest(configResult.config, 'PUT', webdavUrlFor(configResult.config, [...configResult.config.segments, computer, 'mods'], file), {
            headers: { 'content-type': 'application/zip' },
            body: zipBuffer,
            timeoutMs: WEBDAV_TRANSFER_TIMEOUT_MS,
        });
        if (!res.ok) return res;
        const sha256 = sha256Of(zipBuffer);
        api.log.info(`已上传 ${id} v${version} 到 WebDAV（${zipBuffer.length} 字节，SHA-256 已计算）`);
        return { ok: true, id, version, file, size: zipBuffer.length, sha256, computer };
    };

    const downloadWebdavMod = async (request) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const id = String(request.id ?? '');
        const version = String(request.version ?? '');
        const expected = String(request.sha256 ?? '').toLowerCase();
        const computer = normalizeComputerSegment(request.computer);
        if (!computer) return { ok: false, error: 'webdav-computer-invalid' };
        if (!MOD_ID_PATTERN.test(id) || !VERSION_PATTERN.test(version) || !SHA256_HEX_PATTERN.test(expected)) {
            return { ok: false, error: 'webdav-bad-mod' };
        }
        const cacheFile = path.join(ensureDirs(), 'packages', `webdav-${computer}-${id}-${version}.zip`);
        try {
            const existing = fs.readFileSync(cacheFile);
            if (existing.length <= MAX_ARCHIVE_BYTES && sha256Of(existing) === expected) {
                return { ok: true, path: cacheFile, size: existing.length, cached: true };
            }
        } catch {
            // 没有缓存
        }
        const file = `${id}-${version}.zip`;
        const res = await webdavRequest(configResult.config, 'GET', webdavUrlFor(configResult.config, [...configResult.config.segments, computer, 'mods'], file), {
            maxBytes: MAX_ARCHIVE_BYTES,
            timeoutMs: WEBDAV_TRANSFER_TIMEOUT_MS,
        });
        if (!res.ok) return res;
        const buffer = res.buffer;
        if (buffer.length === 0) return { ok: false, error: 'webdav-empty' };
        const actual = sha256Of(buffer);
        if (actual !== expected) {
            api.log.warn(`WebDAV 快照里的模组包哈希不符：${id}`);
            return { ok: false, error: 'webdav-checksum-mismatch' };
        }
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        const temp = `${cacheFile}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.part`;
        try {
            fs.writeFileSync(temp, buffer);
            fs.renameSync(temp, cacheFile);
        } catch (error) {
            try {
                fs.rmSync(temp, { force: true });
            } catch {
                // 清理失败保留原始错误
            }
            return { ok: false, error: `webdav-cache-failed:${String(error && error.message ? error.message : error)}` };
        }
        api.log.info(`已从 WebDAV 下载 ${id} v${version}（${buffer.length} 字节，SHA-256 已核对）`);
        return { ok: true, path: cacheFile, size: buffer.length, cached: false };
    };

    /* ------------------------------------------------------------------- rpc */

    api.rpc.handle('sync.catalog', (options) => fetchCatalog({ force: options && options.force === true }));
    api.rpc.handle('sync.installed', (request = {}) => readInstalled({ icons: Boolean(request && request.icons === true) }));
    api.rpc.handle('sync.download', (request) => downloadPackage(request || {}));
    api.rpc.handle('sync.dropPackage', (request) => dropPackage(request || {}));
    api.rpc.handle('sync.prune', () => prunePackages());

    api.rpc.handle('webdav.passwordStatus', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const credential = await readWebdavCredential(configResult.config);
        return { ok: true, state: credential.state };
    });

    api.rpc.handle('webdav.bindPassword', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const passwordEntry = await readWebdavSecret(WEBDAV_SECRET_KEY);
        if (passwordEntry.state === 'none') return { ok: false, error: 'webdav-password-missing' };
        if (passwordEntry.state !== 'present') {
            return { ok: false, error: passwordEntry.error || 'webdav-password-unreadable' };
        }
        return writeWebdavBinding(configResult.config, passwordEntry.value);
    });

    api.rpc.handle('webdav.uploadList', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const text = typeof request.text === 'string' ? request.text : '';
        if (text.length === 0 || Buffer.byteLength(text, 'utf8') > WEBDAV_LIST_MAX_BYTES) {
            return { ok: false, error: 'webdav-list-invalid' };
        }
        return uploadWebdavText(configResult.config, WEBDAV_LIST_FILE, text, 'application/json; charset=utf-8');
    });

    api.rpc.handle('webdav.fetchList', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const res = await webdavRequest(configResult.config, 'GET', webdavUrlFor(configResult.config, configResult.config.segments, WEBDAV_LIST_FILE), {
            maxBytes: WEBDAV_LIST_MAX_BYTES,
            timeoutMs: WEBDAV_TIMEOUT_MS,
        });
        if (!res.ok) return res;
        return { ok: true, text: res.buffer.toString('utf8'), bytes: res.buffer.length };
    });

    api.rpc.handle('webdav.uploadMod', async (request = {}) => uploadWebdavMod(request));

    api.rpc.handle('webdav.uploadManifest', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const manifest = normalizeSnapshot({
            format: WEBDAV_SNAPSHOT_FORMAT,
            version: WEBDAV_SNAPSHOT_VERSION,
            exportedAt: typeof request.exportedAt === 'string' ? request.exportedAt : new Date().toISOString(),
            mods: request.mods,
        });
        if (!manifest) return { ok: false, error: 'webdav-invalid-manifest' };
        const computer = localComputerName();
        const uploaded = await uploadWebdavText(
            configResult.config,
            WEBDAV_MANIFEST_FILE,
            JSON.stringify(manifest, null, 2),
            'application/json; charset=utf-8',
            computer,
        );
        if (!uploaded.ok) return uploaded;
        api.log.info(`已上传模组快照清单到 WebDAV（${manifest.mods.length} 个模组）`);
        return { ok: true, count: manifest.mods.length, bytes: uploaded.bytes, computer };
    });

    api.rpc.handle('webdav.listComputers', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const listUrl = webdavUrlFor(configResult.config, configResult.config.segments);
        const res = await webdavRequest(configResult.config, 'PROPFIND', listUrl, {
            headers: { depth: '1', 'content-type': 'application/xml; charset=utf-8' },
            body: Buffer.from(WEBDAV_PROPFIND_BODY, 'utf8'),
            maxBytes: WEBDAV_LISTING_MAX_BYTES,
            timeoutMs: WEBDAV_TIMEOUT_MS,
            allowStatuses: [404],
        });
        if (!res.ok) return res;
        if (res.status === 404) return { ok: true, computers: [], localComputer: localComputerName() };
        const computers = parseWebdavComputerFolders(res.buffer.toString('utf8'), listUrl);
        if (!computers) return { ok: false, error: 'webdav-invalid-listing' };
        return { ok: true, computers, localComputer: localComputerName() };
    });

    api.rpc.handle('webdav.fetchManifest', async (request = {}) => {
        const configResult = requireWebdavConfig(request.config);
        if (!configResult.ok) return configResult;
        const computer = normalizeComputerSegment(request.computer);
        if (!computer) return { ok: false, error: 'webdav-computer-invalid' };
        const res = await webdavRequest(configResult.config, 'GET', webdavUrlFor(configResult.config, [...configResult.config.segments, computer], WEBDAV_MANIFEST_FILE), {
            maxBytes: WEBDAV_MANIFEST_MAX_BYTES,
            timeoutMs: WEBDAV_TIMEOUT_MS,
        });
        if (!res.ok) return res;
        let parsed;
        try {
            const text = res.buffer.toString('utf8');
            parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
        } catch {
            return { ok: false, error: 'webdav-invalid-manifest' };
        }
        const manifest = normalizeSnapshot(parsed);
        if (!manifest) return { ok: false, error: 'webdav-invalid-manifest' };
        return { ok: true, format: manifest.format, version: manifest.version, exportedAt: manifest.exportedAt, mods: manifest.mods, computer };
    });

    api.rpc.handle('webdav.downloadMod', async (request = {}) => downloadWebdavMod(request));

    if (typeof api.onDispose === 'function') {
        api.onDispose(() => {
            inflight.forEach((controller) => {
                try {
                    controller.abort();
                } catch {
                    // 已经结束
                }
            });
            inflight.clear();
        });
    }

    prunePackages();
    api.log.info('模组同步已就绪');
}

module.exports = activate;
module.exports.__test = {
    CATALOG_ORIGIN,
    CATALOG_URL,
    CATALOG_FORMAT,
    MAX_ARCHIVE_BYTES,
    WEBDAV_LIST_FILE,
    WEBDAV_MANIFEST_FILE,
    WEBDAV_ICON_MAX_CHARS,
    WEBDAV_SNAPSHOT_FORMAT,
    WEBDAV_SNAPSHOT_VERSION,
    WEBDAV_SECRET_KEY,
    WEBDAV_BINDING_SECRET_KEY,
    WEBDAV_BINDING_FORMAT,
    WEBDAV_BINDING_VERSION,
    ZIP_LIMITS,
    resolveDownloadUrl,
    resolvePreviewUrl,
    normalizeEntry,
    normalizeCatalog,
    isLoopbackHost,
    normalizeWebdavConfig,
    webdavUrlFor,
    buildWebdavAuthHeader,
    serializeWebdavBinding,
    parseWebdavBinding,
    sanitizeComputerName,
    localComputerName,
    normalizeComputerSegment,
    normalizeSnapshotIcon,
    parseWebdavComputerFolders,
    normalizeSnapshotEntry,
    normalizeSnapshot,
    crc32,
    createZipBuffer,
    createZipFromDirectory,
};
