const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('komanda', { call: (name, ...args) => ipcRenderer.invoke('api', name, args) });
