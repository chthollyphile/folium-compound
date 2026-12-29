'use strict';

// 只向桌宠页面暴露最小接口：状态订阅、读取状态、发送受控命令、读取自定义形象图片地址。

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
  onState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-pet:state', listener);
    return () => ipcRenderer.removeListener('desktop-pet:state', listener);
  },
  getState: () => ipcRenderer.invoke('desktop-pet:get-state'),
  getCover: () => ipcRenderer.invoke('desktop-pet:get-cover'),
  onCover: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-pet:cover', listener);
    return () => ipcRenderer.removeListener('desktop-pet:cover', listener);
  },
  getSkinAssets: (skin) => ipcRenderer.invoke('desktop-pet:get-skin-assets', String(skin || '')),
  onGaze: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-pet:gaze', listener);
    return () => ipcRenderer.removeListener('desktop-pet:gaze', listener);
  },
  onInteraction: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-pet:interaction', listener);
    return () => ipcRenderer.removeListener('desktop-pet:interaction', listener);
  },
  onEmote: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-pet:emote', listener);
    return () => ipcRenderer.removeListener('desktop-pet:emote', listener);
  },
  onRestEnd: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event) => callback();
    ipcRenderer.on('desktop-pet:rest-end', listener);
    return () => ipcRenderer.removeListener('desktop-pet:rest-end', listener);
  },
  command: (name, arg) => ipcRenderer.send('desktop-pet:command', String(name || ''), arg),
});