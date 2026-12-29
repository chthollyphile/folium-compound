'use strict';

// 只向悬浮播放控制条暴露最小接口：状态订阅、显示切换、点击命令与拖动交互保持。

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPlaybackControls', {
  onState: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:state', listener);
    return () => ipcRenderer.removeListener('desktop-controls:state', listener);
  },
  onCover: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:cover', listener);
    return () => ipcRenderer.removeListener('desktop-controls:cover', listener);
  },
  onBeat: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:beat', listener);
    return () => ipcRenderer.removeListener('desktop-controls:beat', listener);
  },
  onVisibility: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:visibility', listener);
    return () => ipcRenderer.removeListener('desktop-controls:visibility', listener);
  },
  onFeedback: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:feedback', listener);
    return () => ipcRenderer.removeListener('desktop-controls:feedback', listener);
  },
  onPlaylistPanel: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:playlist-panel', listener);
    return () => ipcRenderer.removeListener('desktop-controls:playlist-panel', listener);
  },
  onQueuePanel: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:queue-panel', listener);
    return () => ipcRenderer.removeListener('desktop-controls:queue-panel', listener);
  },
  onExportCardRequest: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-controls:export-card-request', listener);
    return () => ipcRenderer.removeListener('desktop-controls:export-card-request', listener);
  },
  exportSongCard: (payload) =>
    ipcRenderer.invoke(
      'desktop-controls:export-song-card',
      payload && typeof payload === 'object'
        ? { png: String(payload.png || ''), song: String(payload.song || ''), filename: String(payload.filename || '') }
        : { png: '', song: '', filename: '' },
    ),
  command: (action, payload) =>
    ipcRenderer.send(
      'desktop-controls:command',
      payload === undefined
        ? String(action || '')
        : { action: String(action || ''), payload: payload && typeof payload === 'object' ? payload : null },
    ),
  setInteraction: (active) => ipcRenderer.send('desktop-controls:interaction', { active: Boolean(active) }),
  contextMenu: () => ipcRenderer.send('desktop-controls:context-menu'),
  resize: (payload) => {
    const data = payload && typeof payload === 'object' ? payload : {};
    ipcRenderer.send('desktop-controls:resize', {
      phase: String(data.phase || ''),
      edge: data.edge === undefined ? '' : String(data.edge),
      screenX: Number.isFinite(Number(data.screenX)) ? Number(data.screenX) : 0,
      screenY: Number.isFinite(Number(data.screenY)) ? Number(data.screenY) : 0,
    });
  },
});