'use strict';

// 只向形象管理页暴露受控的本地能力，不开放 Node / 文件系统任意访问。

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('desktopPetManager', {
  list: () => invoke('manager:list'),
  saveSettings: (patch) => invoke('manager:save-settings', patch && typeof patch === 'object' ? patch : {}),
  resetSettings: () => invoke('manager:reset-settings'),
  importSingle: () => invoke('manager:import-single'),
  copyCustom: (id) => invoke('manager:copy-custom', String(id || '')),
  rename: (id, name) => invoke('manager:rename', { id: String(id || ''), name: String(name || '') }),
  replaceSingle: (id) => invoke('manager:replace-single', String(id || '')),
  convertToStates: (id) => invoke('manager:convert-to-states', String(id || '')),
  setStateImage: (id, state) =>
    invoke('manager:set-state-image', { id: String(id || ''), state: String(state || '') }),
  clearState: (id, state) =>
    invoke('manager:clear-state', { id: String(id || ''), state: String(state || '') }),
  deleteSkin: (id) => invoke('manager:delete-skin', String(id || '')),
  activate: (id) => invoke('manager:activate', String(id || '')),
  openFolder: () => invoke('manager:open-folder'),
  listeningReport: (weekOffset) =>
    invoke('manager:listening-report', Number(weekOffset) || 0),
  exportListeningReport: (payload) =>
    invoke('manager:export-listening-report', payload && typeof payload === 'object' ? payload : {}),
  close: () => ipcRenderer.send('manager:close'),
  onPayload: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => {
      try {
        handler(payload);
      } catch {
        // 忽略页面回调异常，避免影响主进程消息
      }
    };
    ipcRenderer.on('manager:payload', listener);
    return () => ipcRenderer.removeListener('manager:payload', listener);
  },
  onSwitchTab: (handler) => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, tab) => {
      try {
        handler(tab);
      } catch {
        // 忽略页面回调异常，避免影响主进程消息
      }
    };
    ipcRenderer.on('manager:switch-tab', listener);
    return () => ipcRenderer.removeListener('manager:switch-tab', listener);
  },
});