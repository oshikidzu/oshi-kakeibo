const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('finApi', {
  onHistoryShortcut: (cb) => {
    if (typeof cb === 'function') ipcRenderer.on('history-shortcut', (_event, action) => cb(action));
  },
  textHistory: (action) => { if (action === 'undo' || action === 'redo') ipcRenderer.send('fin:text-history', action); },
  // Тема приложения: главный процесс красит подложку окна под неё.
  setTheme: (dark) => ipcRenderer.send('fin:theme', !!dark),
  version: () => ipcRenderer.invoke('fin:version'),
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

// Версия: сначала спрашиваем у главного процесса (app.getVersion()),
// это работает и внутри asar, и при сборке. Резерв — package.json напрямую.
let version = '';
try { version = require('./package.json').version || ''; } catch (e) {}
contextBridge.exposeInMainWorld('__APP_VERSION__', version);
ipcRenderer.invoke('fin:version').then((v) => {
  if (v) window.__APP_VERSION__ = v;
}).catch(() => {});
