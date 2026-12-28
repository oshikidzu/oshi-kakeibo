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

/* ---------- Геометрия окна ---------- */
// Запоминаем размер и положение окна, чтобы при следующем запуске открыть так же.
function windowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(windowStateFile(), 'utf8');
    const st = JSON.parse(raw);
    // базовая проверка, чтобы не открыть окно за пределами экрана
    if (st && Number.isFinite(st.width) && Number.isFinite(st.height)) {
      return {
        width: Math.max(600, Math.round(st.width)),
        height: Math.max(520, Math.round(st.height)),
        x: Number.isFinite(st.x) ? Math.round(st.x) : undefined,
        y: Number.isFinite(st.y) ? Math.round(st.y) : undefined,
        maximized: !!st.maximized
      };
    }
  } catch (e) {}
  return null;
}

let saveGeometryTimer = null;
function scheduleSaveGeometry() {
  if (saveGeometryTimer) clearTimeout(saveGeometryTimer);
  saveGeometryTimer = setTimeout(saveGeometryNow, 500); // не дёргаем диск на каждый пиксель
}

function saveGeometryNow() {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    // если окно развёрнуто — запоминаем нормальные (неразвёрнутые) размеры
    const b = maximized ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(windowStateFile()), { recursive: true });
    fs.writeFileSync(windowStateFile(), JSON.stringify({
      width: b.width, height: b.height, x: b.x, y: b.y, maximized: maximized
    }, null, 2), 'utf8');
  } catch (e) {}
}

/* ---------- Окно ---------- */
// Windows в тёмной теме ожидает светлую иконку — выбираем нужную
function systemPrefersDark() {
  try {
    const { nativeTheme } = require('electron');
    return nativeTheme && nativeTheme.shouldUseDarkColors === true;
  } catch (e) { return false; }
}

// Цвет подложки окна до первой отрисовки: иначе в тёмной теме окно
// моргает светлым, пока страница не загрузилась.
const WINDOW_BG = { light: '#f1f4f6', dark: '#151519' };
function windowBackgroundColor(dark) {
  const isDark = typeof dark === 'boolean' ? dark : systemPrefersDark();
  return isDark ? WINDOW_BG.dark : WINDOW_BG.light;
}

function appIconPath() {
  const dark = path.join(__dirname, 'icon-dark.ico');
  const light = path.join(__dirname, 'icon.ico');
  if (systemPrefersDark() && fs.existsSync(dark)) return dark;
  return light;
}

function createWindow() {
  const geo = loadWindowState();
  const opts = {
    width: geo ? geo.width : 1180,
    height: geo ? geo.height : 820,
    minWidth: 600,
    minHeight: 520,
    autoHideMenuBar: true,
    backgroundColor: windowBackgroundColor(),
    icon: appIconPath(),
    title: 'OSHI Kakeibo',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  };
  if (geo && geo.x !== undefined && geo.y !== undefined) {
    opts.x = geo.x;
    opts.y = geo.y;
  }
  win = new BrowserWindow(opts);

  // восстановить «развёрнуто»
  if (geo && geo.maximized) {
    win.once('ready-to-show', () => { try { win.maximize(); } catch (e) {} });
  }

  // Route shortcuts before Electron's default Edit menu consumes them.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    const key = String(input.key).toLowerCase();
    const undo = input.code === 'KeyZ' || key === 'z';
    const redo = input.code === 'KeyY' || key === 'y';
    if (!undo && !(redo && !input.shift)) return;
    event.preventDefault();
    win.webContents.send('history-shortcut', redo || input.shift ? 'redo' : 'undo');
  });
  win.loadFile(path.join(__dirname, 'index.html'));

  // сохраняем геометрию при изменении и закрытии
  ['resize', 'move', 'maximize', 'unmaximize'].forEach((evt) => {
    win.on(evt, scheduleSaveGeometry);
  });
  win.on('close', () => { saveGeometryNow(); });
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

// Человеческий текст вместо простыни от GitHub
function humanizeUpdateError(err) {
  const raw = String((err && (err.message || err.stack)) || err || '');
  if (/YOUR_GITHUB_USERNAME|YOUR_GITHUB/i.test(raw)) {
    return 'Обновления не настроены: в сборке не указан адрес GitHub';
  }
  if (/404|Not Found|not found/i.test(raw)) {
    return 'Релиз не найден на GitHub — проверь, что он опубликован';
  }
  if (/401|authentication|token/i.test(raw)) {
    return 'GitHub закрыт для чтения — репозиторий должен быть публичным';
  }
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|getaddrinfo|network/i.test(raw)) {
    return 'Нет связи с GitHub — проверь интернет';
  }
  // на всякий случай обрезаем и убираем переводы строк
  const short = raw.replace(/\s+/g, ' ').slice(0, 120);
  return 'Не удалось проверить обновления: ' + short;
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

  // если в сборке остался адрес-заглушка — обновления просто выключены,
  // и приложение не полезет в интернет за заведомо несуществующим релизом
  try {
    const cfgFile = path.join(process.resourcesPath, 'app-update.yml');
    const cfgText = fs.existsSync(cfgFile) ? fs.readFileSync(cfgFile, 'utf8') : '';
    if (/YOUR_GITHUB_USERNAME/i.test(cfgText)) {
      updater = null;
      sendStatus('Обновления не настроены');
      return;
    }
  } catch (e) {}
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;

  updater.on('checking-for-update', () => sendStatus('Проверяю обновления…'));
  updater.on('update-available', (info) => sendStatus('Доступна версия ' + info.version + ', скачиваю…'));
  updater.on('update-not-available', () => sendStatus('Обновлений нет'));
  updater.on('error', (err) => {
    // длинную простыню от GitHub в окно не печатаем
    let msg = humanizeUpdateError(err);
    // если GitHub вернул 404 — релиза ещё нет, это не авария
    if (/Релиз не найден/.test(msg)) msg = 'Обновлений нет';
    sendStatus(msg);
  });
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
// Страница сообщает свою тему (она может отличаться от системной).
ipcMain.on('fin:theme', (_event, dark) => {
  if (!win || win.isDestroyed()) return;
  try { win.setBackgroundColor(windowBackgroundColor(!!dark)); } catch (e) {}
});
ipcMain.on('fin:text-history', (event, action) => {
  if (action === 'undo') event.sender.undo();
  else if (action === 'redo') event.sender.redo();
});
ipcMain.handle('fin:version', () => app.getVersion());
ipcMain.handle('fin:load', () => readData());
ipcMain.handle('fin:save', (_e, payload) => {
  try { return writeData(payload); } catch (e) { return false; }
});
ipcMain.handle('fin:check-updates', async () => {
  if (!updater) { sendStatus('Обновления не настроены'); return false; }
  try { await updater.checkForUpdates(); return true; }
  catch (e) { sendStatus(humanizeUpdateError(e)); return false; }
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
function watchTheme() {
  try {
    const { nativeTheme } = require('electron');
    if (!nativeTheme) return;
    nativeTheme.on('updated', () => {
      if (win && !win.isDestroyed()) {
        try { win.setIcon(appIconPath()); } catch (e) {}
        try { win.setBackgroundColor(windowBackgroundColor()); } catch (e) {}
        // сообщаем странице, чтобы она тоже переключила оформление
        try { win.webContents.send('theme-changed', nativeTheme.shouldUseDarkColors); } catch (e) {}
      }
    });
  } catch (e) {}
}

app.whenReady().then(() => {
  backupOnStart();
  createWindow();
  watchTheme();
  initUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
