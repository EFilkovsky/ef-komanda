const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('komanda', {
  call: (name, ...args) => ipcRenderer.invoke('api', name, args),
  pathFor: (f) => {
    try {
      const p = webUtils.getPathForFile(f);
      if (p) ipcRenderer.send('dropped', p);
      return p;
    } catch {
      return '';
    }
  },
  dragOut: (file) => ipcRenderer.send('dragout', file),
  on: (cb) => {
    const fn = (_e, ch, ...a) => cb(ch, ...a);
    ipcRenderer.on('ev', fn);
    return () => ipcRenderer.removeListener('ev', fn);
  },
});
