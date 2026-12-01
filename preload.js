const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('finApi', {
  version: () => require('./package.json').version,
  load: () => ipcRenderer.invoke('fin:load'),
  save: (payload) => ipcRenderer.invoke('fin:save', payload),
  checkUpdates: () => ipcRenderer.invoke('fin:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('fin:download-update'),
  installUpdate: () => ipcRenderer.invoke('fin:install-update'),
  status: () => ipcRenderer.invoke('fin:status'),
  revealData: () => ipcRenderer.invoke('fin:reveal-data'),
  onUpdateStatus: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('update-status', (_e, msg) => cb(msg));
    ipcRenderer.invoke('fin:status').then((msg) => { if (msg) cb(msg); });
  }
});

contextBridge.exposeInMainWorld('__APP_VERSION__', require('./package.json').version);
