const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let win = null;
let updater = null;
let updateStatus = '';

/* ---------- Хранение данных ---------- */
// Данные лежат рядом с профилем приложения:
// Windows: %APPDATA%\OSHI Kakeibo\oshi-kakeibo-data.json
function dataFile() {
  return path.join(app.getPath('userData'), 'oshi-kakeibo-data.json');
}

function readData() {
  try {
    const txt = fs.readFileSync(dataFile(), 'utf8');
    return JSON.parse(txt);
  } catch (e) {
    return null;
  }
}

function writeData(payload) {
  const file = dataFile();
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, file); // атомарная запись — файл не побьётся при сбое
  return true;
}

// резервная копия при каждом запуске (последние 10)
function backupOnStart() {
  try {
    const file = dataFile();
    if (!fs.existsSync(file)) return;
    const dir = path.join(app.getPath('userData'), 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 10);
    const dest = path.join(dir, 'oshi-kakeibo-' + stamp + '.json');
    if (!fs.existsSync(dest)) fs.copyFileSync(file, dest);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
    while (files.length > 10) {
      const old = files.shift();
      try { fs.unlinkSync(path.join(dir, old)); } catch (e) {}
    }
  } catch (e) {}
}

/* ---------- Окно ---------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: '#f1f4f6',
    icon: path.join(__dirname, 'icon.ico'),
    title: 'OSHI Kakeibo',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('closed', () => { win = null; });

  // внешние ссылки — в системный браузер
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/* ---------- Автообновление ---------- */
function sendStatus(msg) {
  updateStatus = msg;
  if (win && !win.isDestroyed()) win.webContents.send('update-status', msg);
}

function initUpdater() {
  if (!app.isPackaged) {
    sendStatus('Обновления: режим разработки');
    return;
  }
  try {
    updater = require('electron-updater').autoUpdater;
  } catch (e) {
    sendStatus('Обновления недоступны');
    return;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;

  updater.on('checking-for-update', () => sendStatus('Проверяю обновления…'));
  updater.on('update-available', (info) => sendStatus('Доступна версия ' + info.version + ', скачиваю…'));
  updater.on('update-not-available', () => sendStatus('Обновлений нет'));
  updater.on('error', (err) => sendStatus('Ошибка обновления: ' + (err && err.message ? err.message : err)));
  updater.on('download-progress', (p) => sendStatus('Скачивание… ' + Math.round(p.percent) + '%'));
  updater.on('update-downloaded', async (info) => {
    sendStatus('Обновление скачано');
    if (!win || win.isDestroyed()) return;
    const res = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Обновление готово',
      message: 'Версия ' + info.version + ' скачана. Перезапустить сейчас?',
      buttons: ['Перезапустить', 'Позже'],
      defaultId: 0,
      cancelId: 1
    });
    if (res.response === 0) updater.quitAndInstall();
  });

  setTimeout(() => { try { updater.checkForUpdates(); } catch (e) {} }, 4000);
}

/* ---------- IPC ---------- */
ipcMain.handle('fin:load', () => readData());
ipcMain.handle('fin:save', (_e, payload) => {
  try { return writeData(payload); } catch (e) { return false; }
});
ipcMain.handle('fin:check-updates', async () => {
  if (!updater) { sendStatus('Обновления: режим разработки'); return false; }
  try { await updater.checkForUpdates(); return true; } catch (e) { sendStatus('Не удалось проверить'); return false; }
});
ipcMain.handle('fin:status', () => updateStatus);
ipcMain.handle('fin:download-update', async () => {
  if (!updater) { sendStatus('Обновления недоступны'); return false; }
  try { await updater.downloadUpdate(); return true; } catch (e) { sendStatus('Ошибка загрузки: ' + (e && e.message ? e.message : e)); return false; }
});
ipcMain.handle('fin:install-update', () => {
  if (!updater) return false;
  try { updater.quitAndInstall(); return true; } catch (e) { return false; }
});
ipcMain.handle('fin:reveal-data', () => {
  try { shell.showItemInFolder(dataFile()); return true; } catch (e) { return false; }
});

/* ---------- Старт ---------- */
app.whenReady().then(() => {
  backupOnStart();
  createWindow();
  initUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
