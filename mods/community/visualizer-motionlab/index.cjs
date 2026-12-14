// mods/visualizer-motionlab/index.cjs
// 主入口：只做一件事 —— 把操作台的「一键导出」转成宿主的 api.render.exportVideo。
// 导出的画面就是 Folia 当前看到的那一套（样式 + 设置 + 歌词 + 主题），所以操作台写完设置再导出即可。

'use strict';

const fs = require('fs');
const path = require('path');

/** 操作台里需要持久化的二进制素材：只认这几个 key，文件名固定，不接收任意路径。 */
const ASSET_KEYS = Object.freeze({
  font: 'font',
  backdrop: 'backdrop',
  bgvideo: 'bgvideo',
  character: 'character',
});

/** @param {import('../folium').FoliumMainApi} api */
module.exports = function activate(api) {
  const log = (level, ...args) => {
    try {
      const fn = api && api.log && api.log[level];
      if (typeof fn === 'function') fn.call(api.log, ...args);
    } catch { /* 忽略 */ }
  };

  const assetBase = async (key) => {
    const name = ASSET_KEYS[key];
    if (!name) throw new Error('asset-unknown:' + String(key));
    const dir = path.join(api.storage.paths.data, 'assets');
    await fs.promises.mkdir(dir, { recursive: true });
    return path.join(dir, name);
  };

  api.rpc.handle('asset-read', async (key) => {
    try {
      const base = await assetBase(key);
      const blob = await fs.promises.readFile(base + '.bin');
      let meta = {};
      try { meta = JSON.parse(await fs.promises.readFile(base + '.json', 'utf8')) || {}; } catch { /* 没有元信息也能读 */ }
      return {
        ok: true,
        name: typeof meta.name === 'string' ? meta.name : '',
        mime: typeof meta.mime === 'string' ? meta.mime : 'application/octet-stream',
        data: blob.toString('base64'),
      };
    } catch (error) {
      if (error && error.code === 'ENOENT') return { ok: true, data: null };
      log('warn', '读取操作台素材失败', error);
      return { ok: false, error: String((error && error.message) || error) };
    }
  });

  api.rpc.handle('asset-write', async (key, name, mime, data) => {
    try {
      if (typeof data !== 'string' || data.length === 0) return { ok: false, error: 'asset-empty' };
      if (data.length > 200 * 1024 * 1024) return { ok: false, error: 'asset-too-large' };
      const base = await assetBase(key);
      const buffer = Buffer.from(data, 'base64');
      await fs.promises.writeFile(base + '.bin.tmp', buffer);
      await fs.promises.rename(base + '.bin.tmp', base + '.bin');
      await fs.promises.writeFile(base + '.json', JSON.stringify({
        name: typeof name === 'string' ? name : '',
        mime: typeof mime === 'string' ? mime : 'application/octet-stream',
      }), 'utf8');
      return { ok: true, bytes: buffer.length };
    } catch (error) {
      log('warn', '保存操作台素材失败', error);
      return { ok: false, error: String((error && error.message) || error) };
    }
  });

  api.rpc.handle('asset-delete', async (key) => {
    try {
      const base = await assetBase(key);
      await Promise.all([
        fs.promises.rm(base + '.bin', { force: true }),
        fs.promises.rm(base + '.bin.tmp', { force: true }),
        fs.promises.rm(base + '.json', { force: true }),
      ]);
      return { ok: true };
    } catch (error) {
      log('warn', '删除操作台素材失败', error);
      return { ok: false, error: String((error && error.message) || error) };
    }
  });

  const clean = (spec) => {
    const out = {};
    if (!spec || typeof spec !== 'object') return out;
    if (spec.codec === 'vp9' || spec.codec === 'prores') out.codec = spec.codec;
    ['width', 'height', 'fps', 'startSec', 'endSec'].forEach((key) => {
      const value = Number(spec[key]);
      if (Number.isFinite(value)) out[key] = value;
    });
    if (spec.background === 'theme' || spec.background === 'transparent') out.background = spec.background;
    return out;
  };

  api.rpc.handle('export-video', async (spec) => {
    if (!api.render || typeof api.render.exportVideo !== 'function') {
      log('warn', '宿主没有 api.render.exportVideo，导出不可用');
      return { ok: false, error: 'export-unsupported' };
    }
    try {
      const result = await api.render.exportVideo(clean(spec));
      log('info', '导出结束', result && result.outputPath);
      return {
        ok: Boolean(result && result.ok),
        path: (result && result.outputPath) || '',
        error: (result && result.error) || '',
        frames: (result && result.frameCount) || 0,
        warnings: (result && result.warnings) || [],
      };
    } catch (error) {
      log('warn', '导出失败', error);
      return { ok: false, error: String((error && error.message) || error) };
    }
  });

  if (typeof api.onDispose === 'function') {
    api.onDispose(() => {});
  }

  log('info', `visualizer-motionlab ${api.manifest.version}：一键导出接到 api.render.exportVideo；操作台素材写进模组数据目录`);
};
