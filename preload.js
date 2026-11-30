const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('komanda', { call: (name, ...args) => ipcRenderer.invoke('api', name, args), pathFor: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } }, on: (cb) => ipcRenderer.on('ev', (_e, ch, ...a) => cb(ch, ...a)) });
