const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const core = require('./src/core');
const B = require('./src/backup');
const { build } = require('./src/api');

const headless = process.argv.includes('--backup');
const platform = { exePath: process.execPath, safe: null };
let win = null, api = null, quitting = false;

function initCore() {
  platform.safe = safeStorage.isEncryptionAvailable() ? { encrypt: (s) => safeStorage.encryptString(s), decrypt: (b) => safeStorage.decryptString(b) } : null;
  core.init(process.env.EF_TOOLS_DIR || null, platform);
}

const ui = {
  pickFile: async (o) => { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], ...o }); return r.canceled ? null : r.filePaths[0]; },
  pickFolder: async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
  saveFile: async (o) => { const r = await dialog.showSaveDialog(win, o); return r.canceled ? null : r.filePath; },
  openPath: (p) => shell.openPath(p).then((e) => ({ ok: !e, error: e })),
  openUrl: (u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { ok: true }; },
  showItem: (f) => { shell.showItemInFolder(f); return { ok: true }; },
  pdf: async (html, file) => { const w = new BrowserWindow({ show: false }); await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const buf = await w.webContents.printToPDF({ printBackground: true }); fs.writeFileSync(file, buf); w.destroy(); },
  quit: () => app.quit(),
};

async function createWindow() {
  win = new BrowserWindow({ width: 1240, height: 800, minWidth: 980, minHeight: 640, backgroundColor: '#09090a', title: 'EF Komanda',
    icon: path.join(__dirname, 'assets', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false } });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(({ url }) => { ui.openUrl(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); ui.openUrl(url); } });
  await win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

if (headless) {
  app.whenReady().then(async () => {
    try { initCore(); await B.runNow({ force: false, reason: 'schedule' }); } catch (e) { fs.appendFileSync(path.join(app.getPath('userData'), 'backup-errors.log'), new Date().toISOString() + ' ' + e.message + '\n'); }
    app.exit(0);
  });
} else {
  if (!app.requestSingleInstanceLock()) app.quit();
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    try { initCore(); } catch (e) {
      try { fs.appendFileSync(path.join(app.getPath('userData'), 'start-error.log'), new Date().toISOString() + ' ' + (e.stack || e.message) + '\n'); } catch { /* ignore */ }
      dialog.showErrorBox('EF Komanda', e.code === 'APP_TOO_OLD' ? 'The shared data is newer than this app. Please update EF Komanda.' : 'EF Komanda could not open its data. ' + e.message); app.quit(); return;
    }
    api = build(ui);
    ipcMain.handle('api', async (_e, name, args) => {
      try { if (!api[name]) throw new Error('Unknown action'); return await api[name](...(args || [])); }
      catch (e) { return { ok: false, error: e.code === 'LOCKED' ? 'Unlock first.' : e.message, code: e.code }; }
    });
    createWindow();
  });
  app.on('before-quit', (e) => {
    if (quitting || !core.state.db) return; quitting = true;
    const sch = B.schedule();
    if (sch.onClose && B.places().length) { e.preventDefault(); B.runNow({ force: false, reason: 'close' }).catch(() => {}).finally(() => app.quit()); }
  });
  app.on('window-all-closed', () => app.quit());
}
