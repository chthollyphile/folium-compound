'use strict';

// 透明歌词浮窗只接收主进程推送的歌词/歌名文本，不暴露任何 Node 或 IPC 能力给页面。

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lyricOverlay', {
  onBubble: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop-pet:lyric-overlay', listener);
    return () => ipcRenderer.removeListener('desktop-pet:lyric-overlay', listener);
  },
});