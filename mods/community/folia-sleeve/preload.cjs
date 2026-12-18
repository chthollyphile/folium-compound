'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const channel = 'folia-sleeve:panel';
contextBridge.exposeInMainWorld('sleeve', {
  subscribe(callback) {
    const listener = (_event, kind, value) => callback(kind, value);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  ready: () => ipcRenderer.send(channel, 'ready'),
  open: (value) => ipcRenderer.send(channel, 'open', Boolean(value)),
  queue: (open, offset) =>
    ipcRenderer.send(channel, 'queue', { open: Boolean(open), offset: Number.isInteger(offset) ? offset : undefined }),
  drag: (phase) => ipcRenderer.send(channel, 'drag', phase),
  play: (name, key, value) => ipcRenderer.send(channel, 'control', { name, key, value }),
  menu: () => ipcRenderer.send(channel, 'menu'),
});
