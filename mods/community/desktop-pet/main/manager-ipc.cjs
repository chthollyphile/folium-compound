'use strict';

// 桌面宠物主进程 · 桌宠设置中心 IPC 处理器（形象管理、听歌周报导出）。
// 主进程保留受控的 sender 校验、设置保存与恢复默认，本模块只承载异步业务动作。

const fs = require('node:fs');
const path = require('node:path');

function createManagerIpcHandlers(ctx = {}) {
  const {
    skinsLib,
    app,
    dialog,
    shell,
    listeningLib,
    DEFAULT_CONFIG,
    LISTENING_EXPORT_MAX_BASE64 = 12 * 1024 * 1024,
    getDataDir = () => '',
    getConfig = () => ({}),
    pickImageFile = async () => null,
    afterSkinMutation = async (extra) => ({ ok: true, ...extra }),
    fileLog = () => {},
    reloadSkins = () => {},
    broadcast = () => {},
    managerPayload = () => ({ ok: true }),
    isValidSkin = () => false,
    setSkin = () => {},
    applyPatch = () => {},
    managerListeningReport = () => null,
  } = ctx;

  return {
    'manager:import-single': async () => {
      const file = await pickImageFile('选择自定义形象图片（单图模式）');
      if (!file) return { ok: false, cancelled: true };
      const meta = skinsLib.importSingleImage(getDataDir(), file);
      fileLog(`skin import-single id=${meta.id} name=${meta.name}`);
      return afterSkinMutation({ selectedId: meta.id });
    },
    'manager:copy-custom': async (skinId) => {
      const meta = skinsLib.copyCustomSkin(getDataDir(), String(skinId || ''));
      fileLog(`skin copy-custom ${skinId} -> ${meta.id}`);
      return afterSkinMutation({ selectedId: meta.id });
    },
    'manager:rename': async (payload) => {
      const id = String((payload && payload.id) || '');
      const name = payload && payload.name;
      const meta = skinsLib.renameCustomSkin(getDataDir(), id, name);
      fileLog(`skin rename ${id} -> ${meta.name}`);
      return afterSkinMutation({ selectedId: meta.id });
    },
    'manager:replace-single': async (skinId) => {
      const id = String(skinId || '');
      const meta = skinsLib.getCustomSkin(getDataDir(), id);
      if (!meta) throw new Error('找不到要更新的自定义形象');
      if (meta.mode !== 'single') throw new Error('当前形象不是单图模式');
      const file = await pickImageFile('选择新的单图形象图片');
      if (!file) return { ok: false, cancelled: true };
      skinsLib.replaceSingleImage(getDataDir(), id, file);
      fileLog(`skin replace-single ${id}`);
      return afterSkinMutation({ selectedId: id });
    },
    'manager:convert-to-states': async (skinId) => {
      const id = String(skinId || '');
      skinsLib.convertToStates(getDataDir(), id);
      fileLog(`skin convert-to-states ${id}`);
      return afterSkinMutation({ selectedId: id });
    },
    'manager:set-state-image': async (payload) => {
      const id = String((payload && payload.id) || '');
      const state = String((payload && payload.state) || '');
      if (!skinsLib.STATES.includes(state)) throw new Error('未知的状态类型');
      const meta = skinsLib.getCustomSkin(getDataDir(), id);
      if (!meta) throw new Error('找不到要更新的自定义形象');
      const file = await pickImageFile(`选择「${skinsLib.STATE_LABELS[state]}」状态图片`);
      if (!file) return { ok: false, cancelled: true };
      skinsLib.setStateAsset(getDataDir(), id, state, file);
      fileLog(`skin set-state ${id} ${state}`);
      return afterSkinMutation({ selectedId: id });
    },
    'manager:clear-state': async (payload) => {
      const id = String((payload && payload.id) || '');
      const state = String((payload && payload.state) || '');
      skinsLib.clearStateAsset(getDataDir(), id, state);
      fileLog(`skin clear-state ${id} ${state}`);
      return afterSkinMutation({ selectedId: id });
    },
    'manager:delete-skin': async (skinId) => {
      const id = String(skinId || '');
      if (!skinsLib.isValidCustomId(id)) throw new Error('只能删除自定义形象');
      if (!skinsLib.getCustomSkin(getDataDir(), id)) throw new Error('找不到要删除的自定义形象');
      const config = getConfig();
      const wasActive = config.skin === id;
      skinsLib.deleteCustomSkin(getDataDir(), id);
      fileLog(`skin delete ${id} active=${wasActive}`);
      reloadSkins(true);
      if (wasActive) {
        applyPatch({ skin: DEFAULT_CONFIG.skin });
      } else {
        broadcast(true);
      }
      return managerPayload({
        deletedId: id,
        ...(wasActive ? { selectedId: DEFAULT_CONFIG.skin } : {}),
      });
    },
    'manager:activate': async (skinId) => {
      const id = String(skinId || '');
      if (!isValidSkin(id)) throw new Error('找不到要切换的形象');
      setSkin(id);
      fileLog(`manager activate ${id}`);
      return managerPayload();
    },
    'manager:open-folder': async () => {
      const dataDir = getDataDir();
      if (!dataDir) throw new Error('数据目录不可用');
      const root = skinsLib.getCustomSkinsRoot(dataDir);
      fs.mkdirSync(root, { recursive: true });
      const error = await shell.openPath(root);
      if (error) throw new Error(error);
      return { ok: true };
    },
    'manager:listening-report': async (weekOffset) => ({
      ok: true,
      report: managerListeningReport({ weekOffset }),
    }),
    'manager:export-listening-report': async (payload) => {
      const info = payload && typeof payload === 'object' ? payload : {};
      const dataUrl = typeof info.png === 'string' ? info.png : '';
      const prefix = 'data:image/png;base64,';
      if (!dataUrl.startsWith(prefix)) throw new Error('周报图片格式不正确');
      const base64 = dataUrl.slice(prefix.length);
      if (!base64 || base64.length > LISTENING_EXPORT_MAX_BASE64) {
        throw new Error('周报图片体积超出限制');
      }
      const buffer = Buffer.from(base64, 'base64');
      if (
        buffer.length < 8 ||
        buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
      ) {
        throw new Error('周报图片不是有效的 PNG');
      }
      const rawName = String(info.filename || '')
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
        .trim()
        .slice(0, 80);
      const dataDir = getDataDir();
      let suggestion = rawName || `桌宠听歌周报-${listeningLib.dateKey()}`;
      if (!suggestion.toLowerCase().endsWith('.png')) suggestion += '.png';
      let defaultDir = '';
      try {
        defaultDir = app.getPath('pictures');
      } catch {
        defaultDir = dataDir || '';
      }
      const options = {
        title: '导出听歌陪伴周报',
        defaultPath: defaultDir ? path.join(defaultDir, suggestion) : suggestion,
        filters: [{ name: 'PNG 图片', extensions: ['png'] }],
      };
      const parent = ctx.getManagerWindow && ctx.getManagerWindow();
      const dialogParent = parent && !parent.isDestroyed() ? parent : undefined;
      const result = dialogParent
        ? await dialog.showSaveDialog(dialogParent, options)
        : await dialog.showSaveDialog(options);
      if (!result || result.canceled || !result.filePath) {
        return { ok: false, cancelled: true };
      }
      const filePath = result.filePath.toLowerCase().endsWith('.png')
        ? result.filePath
        : `${result.filePath}.png`;
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, buffer);
      fileLog(`listening report exported bytes=${buffer.length}`);
      return { ok: true, filePath, filename: path.basename(filePath) };
    },
  };
}

module.exports = { createManagerIpcHandlers };