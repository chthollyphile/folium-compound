'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const CH_RENDER = 'folia-menubar-karaoke-lyrics:render';
const CH_FRAME = 'folia-menubar-karaoke-lyrics:frame';
const CH_READY = 'folia-menubar-karaoke-lyrics:ready';

contextBridge.exposeInMainWorld('menubarKaraokeBridge', {
  onRender(handler) {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => {
      try {
        handler(payload);
      } catch (_) {}
    };
    ipcRenderer.on(CH_RENDER, listener);
    return () => ipcRenderer.removeListener(CH_RENDER, listener);
  },
  sendFrame(result) {
    ipcRenderer.send(CH_FRAME, result);
  },
  signalReady(token) {
    ipcRenderer.send(CH_READY, { token });
  },
});
