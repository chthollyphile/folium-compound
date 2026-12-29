'use strict';

// 桌面宠物：自定义形象存储与图片导入。
// 自定义形象保存在 Folia 数据目录的 skins/<id>/ 下，不改动模组安装目录，
// 因此不会影响 Folia 的模组完整性摘要。支持 PNG / GIF / APNG / WebP / JPEG，
// 并提供单图模式与按状态替换两种结构。

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const STATES = Object.freeze(['idle', 'play', 'sleep', 'happy']);
const STATE_LABELS = Object.freeze({
  idle: '待机',
  play: '听歌',
  sleep: '休息',
  happy: '开心',
});

const BUILTIN_SKINS = Object.freeze([
  Object.freeze({ id: 'lulu', name: '噜噜' }),
]);

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 4096;
const MAX_IMAGE_PIXELS = 16 * 1024 * 1024;
const MAX_IMAGE_FRAMES = 300;
const MAX_ANIMATED_PIXELS = 64 * 1024 * 1024;
const SUPPORTED_EXTENSIONS = Object.freeze({
  '.png': { ext: '.png', mime: 'image/png' },
  '.apng': { ext: '.png', mime: 'image/png' },
  '.gif': { ext: '.gif', mime: 'image/gif' },
  '.webp': { ext: '.webp', mime: 'image/webp' },
  '.jpg': { ext: '.jpg', mime: 'image/jpeg' },
  '.jpeg': { ext: '.jpg', mime: 'image/jpeg' },
});

const CUSTOM_ID_RE = /^custom-[a-z0-9-]{3,40}$/;
const SAFE_ASSET_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const NAME_MAX = 30;

function isBuiltinSkin(id) {
  return BUILTIN_SKINS.some((skin) => skin.id === id);
}

function builtinName(id) {
  const found = BUILTIN_SKINS.find((skin) => skin.id === id);
  return found ? found.name : '';
}

function isValidCustomId(id) {
  return typeof id === 'string' && CUSTOM_ID_RE.test(id) && !isBuiltinSkin(id);
}

function getCustomSkinsRoot(dataDir) {
  if (!dataDir) throw new Error('数据目录不可用');
  return path.resolve(dataDir, 'skins');
}

function customSkinDir(dataDir, id) {
  if (!isValidCustomId(id)) throw new Error('无效的自定义形象 ID');
  const root = getCustomSkinsRoot(dataDir);
  const dir = path.resolve(root, id);
  if (dir !== path.join(root, id)) throw new Error('无效的形象路径');
  return dir;
}

function sanitizeName(name, fallback = '我的形象') {
  const cleaned = String(name == null ? '' : name)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(cleaned);
  if (!chars.length) return fallback;
  return chars.slice(0, NAME_MAX).join('').trim() || fallback;
}

function nameFromFile(sourcePath) {
  const base = path.basename(String(sourcePath || ''), path.extname(String(sourcePath || '')));
  return sanitizeName(base, '我的形象');
}

function fitNameWithSuffix(base, suffix) {
  const chars = Array.from(base);
  const room = Math.max(1, NAME_MAX - Array.from(suffix).length);
  return `${chars.slice(0, room).join('').trim()}${suffix}`;
}

function uniqueName(existingNames, base) {
  const used = new Set((existingNames || []).map((name) => sanitizeName(name, '')));
  const safeBase = sanitizeName(base, '我的形象');
  if (!used.has(safeBase)) return safeBase;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = fitNameWithSuffix(safeBase, ` ${index}`);
    if (!used.has(candidate)) return candidate;
  }
  return fitNameWithSuffix(safeBase, ` ${Date.now().toString(36).slice(-4)}`);
}

function nextTimestamp(previous) {
  const now = Date.now();
  const prev = previous ? Date.parse(previous) : NaN;
  return new Date(Number.isFinite(prev) && prev >= now ? prev + 1 : now).toISOString();
}

function inspectPng(buffer) {
  if (buffer.length < 24) return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  let frames = 1;
  let pos = 8;
  while (pos + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('latin1', pos + 4, pos + 8);
    const dataStart = pos + 8;
    if (type === 'acTL' && dataStart + 4 <= buffer.length) {
      const declared = buffer.readUInt32BE(dataStart);
      frames = Math.max(1, Math.min(declared, MAX_IMAGE_FRAMES + 1));
      break;
    }
    if (type === 'IDAT' || type === 'IEND') break;
    const next = dataStart + length + 4;
    if (!Number.isFinite(next) || next <= pos || next > buffer.length) break;
    pos = next;
  }
  return { width, height, frames };
}

function inspectGif(buffer) {
  if (buffer.length < 13) return null;
  const width = buffer.readUInt16LE(6);
  const height = buffer.readUInt16LE(8);
  const packed = buffer[10];
  let pos = 13;
  if (packed & 0x80) pos += 3 * (1 << ((packed & 7) + 1));
  let frames = 0;
  while (pos < buffer.length) {
    const marker = buffer[pos++];
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      if (pos >= buffer.length) break;
      pos += 1; // extension label
      while (pos < buffer.length) {
        const size = buffer[pos++];
        if (size === 0) break;
        pos += size;
      }
    } else if (marker === 0x2c) {
      frames += 1;
      if (frames > MAX_IMAGE_FRAMES) break;
      if (pos + 9 > buffer.length) break;
      const localPacked = buffer[pos + 8];
      pos += 9;
      if (localPacked & 0x80) pos += 3 * (1 << ((localPacked & 7) + 1));
      if (pos < buffer.length) pos += 1; // LZW minimum code size
      while (pos < buffer.length) {
        const size = buffer[pos++];
        if (size === 0) break;
        pos += size;
      }
    } else if (marker === 0) {
      continue;
    } else {
      break;
    }
  }
  return { width, height, frames: Math.max(1, frames) };
}

function inspectWebp(buffer) {
  if (buffer.length < 20) return null;
  const fourcc = buffer.toString('latin1', 12, 16);
  let width = 0;
  let height = 0;
  let frames = 1;
  if (fourcc === 'VP8X') {
    if (buffer.length < 30) return null;
    width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
    height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
    let pos = 12;
    let count = 0;
    while (pos + 8 <= buffer.length) {
      const type = buffer.toString('latin1', pos, pos + 4);
      const size = buffer.readUInt32LE(pos + 4);
      if (type === 'ANMF') count += 1;
      if (count > MAX_IMAGE_FRAMES) break;
      const next = pos + 8 + size + (size % 2);
      if (!Number.isFinite(next) || next <= pos) break;
      pos = next;
    }
    if (count > 0) frames = count;
  } else if (fourcc === 'VP8 ') {
    if (buffer.length < 30) return null;
    if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) return null;
    width = buffer.readUInt16LE(26) & 0x3fff;
    height = buffer.readUInt16LE(28) & 0x3fff;
  } else if (fourcc === 'VP8L') {
    if (buffer.length < 25 || buffer[20] !== 0x2f) return null;
    const bits = buffer.readUInt32LE(21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  } else {
    return null;
  }
  return { width, height, frames };
}

function inspectJpeg(buffer) {
  if (buffer.length < 4) return null;
  let pos = 2;
  while (pos + 4 <= buffer.length) {
    if (buffer[pos] !== 0xff) {
      pos += 1;
      continue;
    }
    let marker = buffer[pos + 1];
    while (marker === 0xff && pos + 2 < buffer.length) {
      pos += 1;
      marker = buffer[pos + 1];
    }
    pos += 2;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break;
    if (pos + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(pos);
    if (segmentLength < 2) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      if (pos + 7 > buffer.length) return null;
      return {
        width: buffer.readUInt16BE(pos + 5),
        height: buffer.readUInt16BE(pos + 3),
        frames: 1,
      };
    }
    pos += segmentLength;
  }
  return null;
}

function inspectImageDimensions(kind, buffer) {
  if (kind === 'png') return inspectPng(buffer);
  if (kind === 'gif') return inspectGif(buffer);
  if (kind === 'webp') return inspectWebp(buffer);
  if (kind === 'jpeg') return inspectJpeg(buffer);
  return null;
}

function assertImageBudget(info) {
  if (!info || !Number.isFinite(info.width) || !Number.isFinite(info.height) || info.width <= 0 || info.height <= 0) {
    throw new Error('无法读取图片尺寸，请换一张常见格式的图片再试');
  }
  const width = Math.round(info.width);
  const height = Math.round(info.height);
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new Error(`图片尺寸过大（单边最多 ${MAX_IMAGE_DIMENSION} 像素），请缩小后再导入`);
  }
  const pixels = width * height;
  if (pixels > MAX_IMAGE_PIXELS) {
    throw new Error('图片像素总量过大，请压缩或缩小后再导入');
  }
  const frames = Math.max(1, Math.floor(Number(info.frames) || 1));
  if (frames > MAX_IMAGE_FRAMES) {
    throw new Error(`动图帧数过多（最多 ${MAX_IMAGE_FRAMES} 帧），请缩短后再导入`);
  }
  if (pixels * frames > MAX_ANIMATED_PIXELS) {
    throw new Error('动图总像素量过大，请缩小尺寸或减少帧数后再导入');
  }
  return { width, height, frames };
}

function sniffImage(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    throw new Error('找不到所选图片文件');
  }
  if (!stat.isFile()) throw new Error('请选择一个图片文件');
  if (stat.size <= 0) throw new Error('所选图片是空文件');
  if (stat.size > MAX_IMAGE_BYTES) {
    throw new Error(`图片不能超过 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB`);
  }
  const sourceExt = path.extname(String(filePath)).toLowerCase();
  if (!SUPPORTED_EXTENSIONS[sourceExt]) {
    throw new Error('仅支持 PNG / GIF / APNG / WebP / JPEG 图片');
  }
  let buffer;
  try {
    buffer = fs.readFileSync(filePath);
  } catch {
    throw new Error('所选图片无法读取');
  }
  const view = buffer.subarray(0, Math.min(buffer.length, 16));
  let kind = '';
  if (view.length >= 8 && view.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    kind = 'png';
  } else if (view.length >= 6 && (view.subarray(0, 6).toString('latin1') === 'GIF87a' || view.subarray(0, 6).toString('latin1') === 'GIF89a')) {
    kind = 'gif';
  } else if (view.length >= 12 && view.subarray(0, 4).toString('latin1') === 'RIFF' && view.subarray(8, 12).toString('latin1') === 'WEBP') {
    kind = 'webp';
  } else if (view.length >= 3 && view[0] === 0xff && view[1] === 0xd8 && view[2] === 0xff) {
    kind = 'jpeg';
  }
  if (!kind) {
    throw new Error('文件内容不是有效的图片（支持 PNG / GIF / APNG / WebP / JPEG）');
  }
  const expectedKind = {
    '.png': 'png',
    '.apng': 'png',
    '.gif': 'gif',
    '.webp': 'webp',
    '.jpg': 'jpeg',
    '.jpeg': 'jpeg',
  }[sourceExt];
  if (kind !== expectedKind) {
    throw new Error('图片扩展名与实际文件格式不一致，请改成正确的扩展名再导入');
  }
  const dimensions = assertImageBudget(inspectImageDimensions(kind, buffer));
  const info = SUPPORTED_EXTENSIONS[sourceExt];
  return {
    kind,
    ext: info.ext,
    mime: info.mime,
    size: stat.size,
    originalExt: sourceExt,
    width: dimensions.width,
    height: dimensions.height,
    frames: dimensions.frames,
  };
}

function validateImageFile(filePath) {
  return sniffImage(filePath);
}

function writeMeta(skinDir, meta) {
  fs.mkdirSync(skinDir, { recursive: true });
  const file = path.join(skinDir, 'skin.json');
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, file);
}

function uniqueAssetFileName(skinDir, base, ext) {
  const cleanBase = String(base || 'asset').replace(/[^A-Za-z0-9_-]/g, '') || 'asset';
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${attempt}`;
    const name = `${cleanBase}${suffix}${ext}`;
    if (!fs.existsSync(path.join(skinDir, name))) return name;
  }
  return `${cleanBase}-${crypto.randomBytes(4).toString('hex')}${ext}`;
}

function newCustomId(dataDir) {
  const root = getCustomSkinsRoot(dataDir);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const id = `custom-${crypto.randomBytes(4).toString('hex')}`;
    if (!fs.existsSync(path.join(root, id))) return id;
  }
  throw new Error('无法生成新的形象编号');
}

function normalizeAssets(skinDir, rawAssets, mode) {
  const assets = {};
  if (!rawAssets || typeof rawAssets !== 'object') return assets;
  for (const state of STATES) {
    const value = rawAssets[state];
    if (typeof value !== 'string' || !SAFE_ASSET_RE.test(value) || value.includes('..')) continue;
    const abs = path.resolve(skinDir, value);
    if (path.dirname(abs) !== path.resolve(skinDir)) continue;
    try {
      if (fs.statSync(abs).isFile()) assets[state] = value;
    } catch {
      // 缺失的资源不保留映射
    }
  }
  if (!assets.idle) {
    const first = STATES.find((state) => assets[state]);
    if (first) assets.idle = assets[first];
  }
  if (mode === 'single') {
    return assets.idle ? { idle: assets.idle } : {};
  }
  const ordered = {};
  for (const state of STATES) {
    if (assets[state]) ordered[state] = assets[state];
  }
  return ordered;
}

function readMetaFromDir(dataDir, id) {
  if (!isValidCustomId(id)) return null;
  let skinDir;
  try {
    skinDir = customSkinDir(dataDir, id);
  } catch {
    return null;
  }
  const metaFile = path.join(skinDir, 'skin.json');
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.id !== id || raw.builtin === true) return null;
  const mode = raw.mode === 'single' ? 'single' : 'states';
  const assets = normalizeAssets(skinDir, raw.assets, mode);
  if (!assets.idle) return null;
  let mtime = '';
  try {
    mtime = new Date(fs.statSync(metaFile).mtimeMs).toISOString();
  } catch {
    mtime = new Date().toISOString();
  }
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : mtime;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : mtime;
  return {
    schema: 2,
    id,
    name: sanitizeName(raw.name, '我的形象'),
    builtin: false,
    mode,
    assets,
    createdAt,
    updatedAt: updatedAt >= createdAt ? updatedAt : createdAt,
  };
}

function listCustomSkins(dataDir) {
  if (!dataDir) return [];
  const root = getCustomSkinsRoot(dataDir);
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
  const list = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !isValidCustomId(entry.name)) continue;
    const meta = readMetaFromDir(dataDir, entry.name);
    if (meta) list.push(meta);
  }
  list.sort((a, b) => {
    const byCreated = String(a.createdAt).localeCompare(String(b.createdAt));
    return byCreated || a.id.localeCompare(b.id);
  });
  return list;
}

function getCustomSkin(dataDir, id) {
  return readMetaFromDir(dataDir, id);
}

function getBuiltinSkin(builtinRoot, id) {
  const name = builtinName(id);
  if (!name) return null;
  // 内置噜噜是实时 3D 形象，不再打包 2D 状态图。
  return {
    id,
    name,
    builtin: true,
    mode: '3d',
    assets: {},
    createdAt: null,
    updatedAt: null,
  };
}

function getAllSkinEntries(dataDir, builtinRoot) {
  const entries = BUILTIN_SKINS.map((skin) => ({ id: skin.id, name: skin.name, builtin: true }));
  for (const meta of listCustomSkins(dataDir)) {
    entries.push({ id: meta.id, name: meta.name, builtin: false });
  }
  if (builtinRoot) {
    // builtinRoot 只用于确认调用方有完整上下文；内置顺序固定不变
  }
  return entries;
}

function getSkinName(dataDir, id) {
  if (isBuiltinSkin(id)) return builtinName(id);
  const meta = getCustomSkin(dataDir, id);
  return meta ? meta.name : '';
}

function isValidSkinId(dataDir, id) {
  if (typeof id !== 'string' || !id) return false;
  if (isBuiltinSkin(id)) return true;
  return Boolean(getCustomSkin(dataDir, id));
}

function cycleSkinId(dataDir, current) {
  const ids = getAllSkinEntries(dataDir).map((skin) => skin.id);
  if (!ids.length) return 'lulu';
  const index = ids.indexOf(current);
  return ids[(index + 1 + ids.length) % ids.length] || ids[0];
}

function getAssetMime(fileName) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'image/png';
}

function removeUnreferencedFiles(skinDir, meta) {
  const referenced = new Set(Object.values(meta.assets || {}));
  let entries = [];
  try {
    entries = fs.readdirSync(skinDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name === 'skin.json' || entry.name.endsWith('.tmp')) continue;
    if (referenced.has(entry.name)) continue;
    try {
      fs.unlinkSync(path.join(skinDir, entry.name));
    } catch {
      // 清理旧资源失败不阻断主要操作
    }
  }
}

function importSingleImage(dataDir, sourcePath, options = {}) {
  const info = validateImageFile(sourcePath);
  const id = newCustomId(dataDir);
  const skinDir = customSkinDir(dataDir, id);
  fs.mkdirSync(skinDir, { recursive: true });
  const fileName = uniqueAssetFileName(skinDir, 'image', info.ext);
  fs.copyFileSync(sourcePath, path.join(skinDir, fileName));
  const existingNames = listCustomSkins(dataDir).map((skin) => skin.name);
  const requestedName = options.name ? sanitizeName(options.name, '我的形象') : nameFromFile(sourcePath);
  const createdAt = nextTimestamp();
  const meta = {
    schema: 2,
    id,
    name: uniqueName(existingNames, requestedName),
    builtin: false,
    mode: 'single',
    assets: { idle: fileName },
    createdAt,
    updatedAt: createdAt,
  };
  writeMeta(skinDir, meta);
  return meta;
}

function copyCustomSkin(dataDir, sourceId, options = {}) {
  const source = getCustomSkin(dataDir, sourceId);
  if (!source) throw new Error('找不到要复制的自定义形象');
  const sourceDir = customSkinDir(dataDir, sourceId);
  const newId = newCustomId(dataDir);
  const targetDir = customSkinDir(dataDir, newId);
  fs.mkdirSync(targetDir, { recursive: true });
  const assets = {};
  for (const state of STATES) {
    const relative = source.assets[state];
    if (!relative) continue;
    const sourceFile = path.join(sourceDir, relative);
    if (!fs.existsSync(sourceFile)) continue;
    const ext = SUPPORTED_EXTENSIONS[path.extname(relative).toLowerCase()]
      ? SUPPORTED_EXTENSIONS[path.extname(relative).toLowerCase()].ext
      : '.png';
    const fileName = uniqueAssetFileName(targetDir, state, ext);
    fs.copyFileSync(sourceFile, path.join(targetDir, fileName));
    assets[state] = fileName;
  }
  if (!assets.idle) {
    fs.rmSync(targetDir, { recursive: true, force: true });
    throw new Error('源形象缺少可用的待机图片');
  }
  const existingNames = listCustomSkins(dataDir).map((skin) => skin.name);
  const baseName = options.name ? sanitizeName(options.name, `${source.name} 副本`) : `${source.name} 副本`;
  const createdAt = nextTimestamp();
  const meta = {
    schema: 2,
    id: newId,
    name: uniqueName(existingNames, baseName),
    builtin: false,
    mode: source.mode,
    assets: source.mode === 'single' ? { idle: assets.idle } : assets,
    createdAt,
    updatedAt: createdAt,
  };
  writeMeta(targetDir, meta);
  return meta;
}

function renameCustomSkin(dataDir, id, name) {
  const meta = getCustomSkin(dataDir, id);
  if (!meta) throw new Error('找不到要重命名的自定义形象');
  const next = sanitizeName(name, meta.name);
  meta.name = next;
  meta.updatedAt = nextTimestamp(meta.updatedAt);
  writeMeta(customSkinDir(dataDir, id), meta);
  return meta;
}

function replaceSingleImage(dataDir, id, sourcePath) {
  const meta = getCustomSkin(dataDir, id);
  if (!meta) throw new Error('找不到要更新的自定义形象');
  if (meta.mode !== 'single') throw new Error('当前形象不是单图模式');
  const info = validateImageFile(sourcePath);
  const skinDir = customSkinDir(dataDir, id);
  const fileName = uniqueAssetFileName(skinDir, 'image', info.ext);
  fs.copyFileSync(sourcePath, path.join(skinDir, fileName));
  meta.assets = { idle: fileName };
  meta.updatedAt = nextTimestamp(meta.updatedAt);
  writeMeta(skinDir, meta);
  removeUnreferencedFiles(skinDir, meta);
  return meta;
}

function convertToStates(dataDir, id) {
  const meta = getCustomSkin(dataDir, id);
  if (!meta) throw new Error('找不到要编辑的自定义形象');
  if (meta.mode === 'states') return meta;
  const idle = meta.assets.idle;
  if (!idle) throw new Error('当前形象缺少待机图片');
  meta.mode = 'states';
  meta.assets = { idle, play: idle, sleep: idle, happy: idle };
  meta.updatedAt = nextTimestamp(meta.updatedAt);
  writeMeta(customSkinDir(dataDir, id), meta);
  return meta;
}

function setStateAsset(dataDir, id, state, sourcePath) {
  if (!STATES.includes(state)) throw new Error('未知的状态类型');
  let meta = getCustomSkin(dataDir, id);
  if (!meta) throw new Error('找不到要更新的自定义形象');
  const info = validateImageFile(sourcePath);
  if (meta.mode === 'single') meta = convertToStates(dataDir, id);
  const skinDir = customSkinDir(dataDir, id);
  const fileName = uniqueAssetFileName(skinDir, `${state}-${Date.now().toString(36)}`, info.ext);
  fs.copyFileSync(sourcePath, path.join(skinDir, fileName));
  meta.assets = { ...meta.assets, [state]: fileName };
  meta.mode = 'states';
  meta.updatedAt = nextTimestamp(meta.updatedAt);
  writeMeta(skinDir, meta);
  removeUnreferencedFiles(skinDir, meta);
  return meta;
}

function clearStateAsset(dataDir, id, state) {
  if (!STATES.includes(state)) throw new Error('未知的状态类型');
  if (state === 'idle') throw new Error('待机图片不能清除，请直接替换它');
  const meta = getCustomSkin(dataDir, id);
  if (!meta) throw new Error('找不到要更新的自定义形象');
  if (meta.mode !== 'states') throw new Error('单图模式没有可清除的单独状态');
  if (!meta.assets[state]) return meta;
  meta.assets = { ...meta.assets };
  delete meta.assets[state];
  meta.updatedAt = nextTimestamp(meta.updatedAt);
  writeMeta(customSkinDir(dataDir, id), meta);
  removeUnreferencedFiles(customSkinDir(dataDir, id), meta);
  return meta;
}

function deleteCustomSkin(dataDir, id) {
  const dir = customSkinDir(dataDir, id);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

module.exports = {
  STATES,
  STATE_LABELS,
  BUILTIN_SKINS,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_FRAMES,
  isBuiltinSkin,
  builtinName,
  isValidCustomId,
  getCustomSkinsRoot,
  customSkinDir,
  validateImageFile,
  getAssetMime,
  listCustomSkins,
  getCustomSkin,
  getBuiltinSkin,
  getAllSkinEntries,
  getSkinName,
  isValidSkinId,
  cycleSkinId,
  importSingleImage,
  copyCustomSkin,
  renameCustomSkin,
  replaceSingleImage,
  convertToStates,
  setStateAsset,
  clearStateAsset,
  deleteCustomSkin,
};