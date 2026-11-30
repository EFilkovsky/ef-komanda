const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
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
  pickFolder: async (def) => { const r = await dialog.showOpenDialog(win, { defaultPath: def && fs.existsSync(def) ? def : app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; },
  saveFile: async (o) => { const r = await dialog.showSaveDialog(win, o); return r.canceled ? null : r.filePath; },
  openPath: (p) => shell.openPath(p).then((e) => ({ ok: !e, error: e })),
  openUrl: (u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); return { ok: true }; },
  showItem: (f) => { shell.showItemInFolder(f); return { ok: true }; },
  pdf: async (html, file) => { const w = new BrowserWindow({ show: false }); await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const buf = await w.webContents.printToPDF({ printBackground: true, landscape: /landscape/.test(html) }); fs.writeFileSync(file, buf); w.destroy(); },
  quit: () => app.quit(),
  // If the other app is already running, bring its window to the front. Otherwise start it.
  openApp: (p) => new Promise((resolve) => {
    const start = () => shell.openPath(p).then((e) => resolve({ ok: !e, error: e }));
    if (process.platform !== 'win32') return start();
    const ps = `$n=[IO.Path]::GetFileNameWithoutExtension($env:EF_APP_EXE);$p=Get-Process -Name $n -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0}|Select-Object -First 1;
if(-not $p){'none';exit};Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);';
$h=$p.MainWindowHandle;if([W.U]::IsIconic($h)){[W.U]::ShowWindowAsync($h,9)|Out-Null}else{[W.U]::ShowWindowAsync($h,5)|Out-Null};[W.U]::SetForegroundWindow($h)|Out-Null;'front'`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { env: { ...process.env, EF_APP_EXE: p }, timeout: 8000, windowsHide: true }, (err, out) => {
      if (!err && String(out).trim() === 'front') resolve({ ok: true, brought: true }); else start(); });
  }),
  // Address suggestions while typing (free OpenStreetMap search, like EF Call Sheet Studio).
  suggest: async (text) => {
    try {
      const t = String(text || '').trim(); if (t.length < 3) return [];
      const r = await fetch('https://photon.komoot.io/api/?' + new URLSearchParams({ q: t, limit: '8', lang: 'en' }), { headers: { 'User-Agent': 'EFKomanda/1.1 (+https://www.eyalf.com)' }, signal: AbortSignal.timeout(6000) });
      const j = await r.json();
      return (j.features || []).map((f) => { const p = f.properties || {}; const street = [p.housenumber, p.street].filter(Boolean).join(' ');
        return { name: p.name && p.name !== p.street ? p.name : '', street, city: p.city || p.town || p.village || p.locality || '', state: p.state || '', zip: p.postcode || '', country: p.countrycode || '' }; })
        .filter((x) => x.street || x.name).sort((a, b) => (b.country === 'US') - (a.country === 'US'));
    } catch { return null; }
  },
  printHtml: async (html, title) => {
    const w = new BrowserWindow({ width: 760, height: 560, parent: win, modal: true, autoHideMenuBar: true, title: title || 'Print', backgroundColor: '#ffffff' });
    const page = html.replace('</body>', '<div class="np" style="margin-top:20px"><button onclick="window.print()" style="font:15px sans-serif;padding:8px 18px">Print</button> <button onclick="window.close()" style="font:15px sans-serif;padding:8px 18px">Close</button></div><style>@media print{.np{display:none}}</style></body>');
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page)); return { ok: true };
  },
};

async function createWindow() {
  win = new BrowserWindow({ width: 1240, height: 800, minWidth: 980, minHeight: 640, backgroundColor: '#09090a', title: 'EF Komanda',
    icon: path.join(__dirname, 'assets', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, spellcheck: true } });
  Menu.setApplicationMenu(null);
  try { win.webContents.session.setSpellCheckerLanguages(['en-US']); } catch { /* uses the system list */ }
  win.webContents.on('context-menu', (_e, p) => {
    const t = [];
    if (p.misspelledWord) {
      for (const s of (p.dictionarySuggestions || []).slice(0, 5)) t.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (!t.length) t.push({ label: 'No spelling suggestions', enabled: false });
      t.push({ label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' });
    }
    if (p.isEditable) t.push({ role: 'undo', enabled: p.editFlags.canUndo }, { type: 'separator' }, { role: 'cut', enabled: p.editFlags.canCut }, { role: 'copy', enabled: p.editFlags.canCopy }, { role: 'paste', enabled: p.editFlags.canPaste }, { role: 'selectAll' });
    else if (p.selectionText) t.push({ role: 'copy' }, { role: 'selectAll' });
    if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
  });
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
