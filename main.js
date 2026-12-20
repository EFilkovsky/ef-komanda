const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  safeStorage,
  Menu,
  screen,
  powerMonitor,
  nativeImage,
  Notification,
  nativeTheme,
} = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const core = require('./src/core');
const B = require('./src/backup');
const { build } = require('./src/api');
const { createLook, splashLook, SPLASH_PAGE, defaultFile: defaultLookFile } = require('./src/look');
const OtherApps = require('./src/apps');
const Report = require('./src/report');
const { makeDispatch } = require('./src/dispatch');

const headless = process.argv.includes('--backup');
// Windows' own programs, by full path, so nothing earlier on the PATH can stand in for them.
const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const POWERSHELL = path.join(SYS32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const UA = 'EFKomanda/' + app.getVersion() + ' (+https://www.eyalf.com)';
// APPDATA locates the pre-1.7.3 book (src/db.js). If Windows did not hand that over, ask Electron rather than guess.
if (!process.env.APPDATA) {
  try {
    process.env.APPDATA = app.getPath('appData');
  } catch {
    /* db.js falls back to the home folder */
  }
}
// Microsoft Store (MSIX) installs live in a locked WindowsApps folder whose path changes with each
// update, so Task Scheduler and the jump list start the app through its command name instead.
const storeExe =
  process.windowsStore && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'ef-komanda.exe')
    : null;
const platform = {
  exePath: storeExe || process.execPath,
  safe: null,
  documentsDir: () => {
    try {
      return app.getPath('documents');
    } catch {
      return null;
    }
  },
};
let win = null,
  api = null,
  quitting = false;
let startAction = null; // set when start-up itself decides what the page should do first

// If the book is not where it was (a drive was unplugged, a folder was renamed), ask. Never start an empty book on our own.
function locateBook(e) {
  for (;;) {
    const r = dialog.showMessageBoxSync({
      type: 'warning',
      title: 'EF Komanda',
      message: 'We cannot find your EF book.',
      detail: 'It was last here:\n' + e.path + '\n\nIf a drive is unplugged, plug it in and choose Try again. Or find the book yourself.',
      buttons: ['Try again', 'Find my book', 'Start a new book', 'Quit'],
      defaultId: 0,
      cancelId: 3,
      noLink: true,
    });
    if (r === 3) {
      app.exit(0);
      return;
    }
    if (r === 1) {
      const f = dialog.showOpenDialogSync({
        title: 'Find ef-tools.db',
        properties: ['openFile'],
        filters: [{ name: 'EF Tools book', extensions: ['db'] }],
      });
      if (f && f[0]) {
        if (path.basename(f[0]).toLowerCase() !== 'ef-tools.db') {
          dialog.showMessageBoxSync({ message: 'That file is not called ef-tools.db. Pick the file called ef-tools.db.' });
          continue;
        }
        require('./src/db').pointerWrite(path.dirname(f[0]));
        return core.init(null, platform);
      }
    }
    if (r === 2) {
      if (
        dialog.showMessageBoxSync({
          type: 'question',
          message: 'Start a new, empty book?',
          detail: 'Your old book is not deleted. If you find it later, use Settings, This computer, Use a book from a folder.',
          buttons: ['Start a new book', 'Go back'],
          defaultId: 1,
          cancelId: 1,
          noLink: true,
        }) === 0
      ) {
        require('./src/db').pointerWrite('');
        return core.init(null, platform);
      }
    }
    try {
      core.init(null, platform);
      return;
    } catch (x) {
      if (x.code !== 'BOOK_MISSING') throw x;
      e = x;
    }
  }
}
// A damaged book must not lock people out of their own backups: Restore lives inside the app.
// Offer to move the file aside (renamed, never deleted), start an empty book and go straight to
// "Open a backup file".
function setDamagedBookAside(err) {
  const damaged =
    /^SQLITE_(NOTADB|CORRUPT)/.test(String((err && err.code) || '')) ||
    /not a database|malformed|corrupt/i.test(String((err && err.message) || ''));
  if (!damaged) return false;
  let dir;
  try {
    dir = require('./src/db').dataDir(process.env.EF_TOOLS_DIR || null);
  } catch {
    return false;
  }
  const file = path.join(dir, 'ef-tools.db');
  if (!fs.existsSync(file)) return false;
  const r = dialog.showMessageBoxSync({
    type: 'error',
    title: 'EF Komanda',
    message: 'Your EF book could not be opened.',
    detail:
      'The file looks damaged:\n' +
      file +
      '\n\nKomanda can set this file aside (it is renamed, never deleted), start an empty book, and take you straight to "Open a backup file" so you can bring your book back.',
    buttons: ['Set it aside and open a backup', 'Quit'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (r !== 0) return false;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  try {
    for (const x of ['', '-wal', '-shm']) {
      if (fs.existsSync(file + x)) fs.renameSync(file + x, path.join(dir, 'ef-tools.damaged-' + stamp + '.db' + x));
    }
    initCore();
    startAction = ['open-backup'];
    logLine('start-up: damaged book set aside as ef-tools.damaged-' + stamp + '.db');
    note('book_set_aside');
    return true;
  } catch (e) {
    logLine('set aside: ' + (e.stack || e.message));
    note('book_set_aside_failed', { err: e });
    return false;
  }
}
function initCore() {
  platform.safe = safeStorage.isEncryptionAvailable()
    ? { encrypt: (s) => safeStorage.encryptString(s), decrypt: (b) => safeStorage.decryptString(b) }
    : null;
  try {
    core.init(process.env.EF_TOOLS_DIR || null, platform);
  } catch (e) {
    if (e.code !== 'BOOK_MISSING' || headless) throw e;
    locateBook(e);
  }
}

const MP = require('./src/mapsproxy');

// The folder a file was last picked from or saved into. The next "choose a file" or "choose a
// folder" box opens there. Windows remembers this by itself for a save box but not for these:
// "Bring people in" opened in Downloads every time. Kept in window-state.json between runs.
let lastDir = null;
const isDir = (d) => {
  try {
    return !!d && fs.statSync(d).isDirectory();
  } catch {
    return false;
  }
};
const startDir = () => {
  if (lastDir === null) lastDir = String(loadState().lastDir || '');
  return isDir(lastDir) ? lastDir : '';
};
const noteDir = (dir) => {
  if (!dir || dir === lastDir) return;
  lastDir = dir;
  saveState();
};

const ui = {
  log: (text) => logLine(text),
  pickFile: async (o) => {
    const from = startDir();
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], ...(from ? { defaultPath: from } : {}), ...o });
    if (r.canceled) return null;
    noteDir(path.dirname(r.filePaths[0]));
    return r.filePaths[0];
  },
  pickFolder: async (def) => {
    const r = await dialog.showOpenDialog(win, {
      defaultPath: def && fs.existsSync(def) ? def : startDir() || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled) return null;
    noteDir(r.filePaths[0]);
    return r.filePaths[0];
  },
  saveFile: async (o) => {
    if (!app.isPackaged && process.env.EF_TEST_SAVEDIR) return path.join(process.env.EF_TEST_SAVEDIR, path.basename(o.defaultPath));
    const r = await dialog.showSaveDialog(win, o);
    if (r.canceled) return null;
    noteDir(path.dirname(r.filePath));
    return r.filePath;
  },
  // https pages, one plain email address, one plain phone number. Nothing else leaves the app.
  // The answer says whether Windows opened it, so a page can say so when no web browser opens.
  openUrl: async (u) => {
    u = String(u || '');
    const ok = /^https:\/\//i.test(u) || /^mailto:[^\s?&#%]+@[^\s?&#%]+$/i.test(u) || /^tel:\+?[0-9]{3,15}$/.test(u);
    if (!ok) return { ok: false, error: 'That link cannot be opened from here.' };
    try {
      await shell.openExternal(u);
      return { ok: true };
    } catch (e) {
      logLine('openUrl: ' + (e && e.code ? e.code : 'failed'));
      note('browser_failed', { err: e });
      return { ok: false, failed: true };
    }
  },
  // Report a problem (design-specs\report-a-problem.md). The order of steps is the spec's: save the
  // zip in Downloads, show it in File Explorer, then open the email. The zip holds about.txt and
  // the report log, never komanda.log, and nothing from the book.
  reportInfo: () => ({ version: app.getVersion(), windows: Report.windowsVersion() }),
  reportSave: async () => {
    const r = Report.save({ folder: app.getPath('downloads'), logFile: reportLogFile(), version: app.getVersion() });
    if (!r.ok) return r;
    note('report_saved');
    shell.showItemInFolder(r.file);
    let mailed = true;
    try {
      await shell.openExternal(r.mail.url);
    } catch {
      mailed = false;
    }
    return { ok: true, name: r.name, mailed };
  },
  // Only a report this app made, by its exact name, in Downloads.
  reportShow: (name) => {
    if (!/^EF Komanda - Problem report - \d{4}-\d{2}-\d{2} \d{2}-\d{2}\.zip$/.test(String(name || ''))) return { ok: false };
    const f = path.join(app.getPath('downloads'), name);
    if (!fs.existsSync(f)) return { ok: false };
    shell.showItemInFolder(f);
    return { ok: true };
  },
  // shell.openExternal rejects when Windows has no handler for mailto:, which is common when
  // the default "mail app" is a browser. The caller needs to know, or the user is left looking
  // at a browser profile picker wondering what happened.
  openMail: async (u) => {
    if (!/^mailto:/.test(u)) return { ok: false, error: 'Not an email address.' };
    try {
      await shell.openExternal(u);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'Windows could not open an email app. ' + (e.message || '') };
    }
  },
  showItem: (f) => {
    shell.showItemInFolder(f);
    return { ok: true };
  },
  // A data: URL caps out around 2 MB in Chromium and encodeURIComponent inflates the HTML up to
  // threefold, so a long crew list or a big cast quietly produced a truncated PDF. Load it from
  // a temp file instead. The window renders the user's own data and never needs scripts.
  pdf: async (html, file, opts = {}) => {
    const tmp = path.join(os.tmpdir(), `komanda-pdf-${process.pid}-${Date.now()}.html`);
    // The PDF's own title, shown in a reader's tab and in the file's properties. A page without
    // one would get the name of this temporary file. The name it is saved under says what it is.
    if (!/<title[\s>]/i.test(html)) {
      const name = path
        .basename(file)
        .replace(/\.pdf$/i, '')
        .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
      html = html.replace(/<head[^>]*>/i, (m) => m + '<title>' + name + '</title>');
    }
    fs.writeFileSync(tmp, html, 'utf8');
    const w = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, javascript: false },
    });
    try {
      await w.loadFile(tmp);
      // preferCSSPageSize: the page says which paper it is for (@page{size:...}), and the PDF
      // follows it. Without it every PDF was Letter, so an A4 or Legal call sheet was not.
      // landscape: the caller says so; a crew member called "Landscape photographer" does not.
      const buf = await w.webContents.printToPDF({ printBackground: true, landscape: !!opts.landscape, preferCSSPageSize: true });
      fs.writeFileSync(file, buf);
    } finally {
      if (!w.isDestroyed()) w.destroy();
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* gone */
      }
    }
  },
  quit: () => app.quit(),
  relaunch: () => {
    quitting = true;
    closeBook();
    app.relaunch();
    app.exit(0);
  },
  zoomGet: () => (win ? win.webContents.getZoomFactor() : 1),
  zoomSet: (f) => {
    f = Math.min(2, Math.max(0.6, Number(f) || 1));
    if (win) win.webContents.setZoomFactor(f);
    saveState();
    return { ok: true, zoom: f };
  },
  fullscreen: (on) => {
    if (win) win.setFullScreen(on == null ? !win.isFullScreen() : !!on);
    return { ok: true };
  },
  // Electron only reports the entry when asked with the same args it was saved with. A Store
  // install cannot use this switch at all: its registry writes go to a private copy.
  loginGet: () => ({
    on: process.platform === 'win32' && !process.windowsStore ? app.getLoginItemSettings({ args: ['--hidden-start'] }).openAtLogin : false,
    store: !!process.windowsStore,
  }),
  loginSet: (on) => {
    if (process.windowsStore) return { ok: false, error: 'The Microsoft Store version cannot start with Windows yet.' };
    app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden-start'] });
    return { ok: true };
  },
  recent: (f) => {
    try {
      app.addRecentDocument(f);
    } catch {
      /* not on this system */
    }
  },
  documentsDir: () => {
    try {
      return app.getPath('documents');
    } catch {
      return null;
    }
  },
  // Photon, the same service the address box already uses, so a location that autocompletes
  // can also be put on a map. Returns coordinates only.
  // Kept as the fallback, used when the proxy is not set or cannot be reached.
  // `near`, when given, is a point the answer should be close to: a place looked for by its name,
  // near where its street was found (src/mapsproxy.js).
  geocodeOSM: async (text, near) => {
    try {
      const t = String(text || '').trim();
      if (t.length < 3) return null;
      const q = { q: t, limit: '1', lang: 'en' };
      if (near && near.lat != null && near.lon != null) Object.assign(q, { lat: String(near.lat), lon: String(near.lon) });
      const r = await fetch('https://photon.komoot.io/api/?' + new URLSearchParams(q), {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return null;
      const j = await r.json();
      const f = j && j.features && j.features[0];
      if (!f || !f.geometry) return null;
      const pr = f.properties || {};
      // A hit with no house number is the street, not the door. Say which, so a pin that is
      // a hundred yards out is not presented as the front of the building.
      // The state goes along so that an answer in the wrong state can be told apart (src/mapsproxy.js).
      return {
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
        label: pr.name || t,
        // The feature's own name, when it has one: a look-up by a place's name checks it (src/mapsproxy.js).
        name: pr.name || '',
        exact: !!pr.housenumber,
        state: pr.state || '',
      };
    } catch {
      return null;
    }
  },
  updateInfo: () => updateState,
  updateCheck: async () => {
    if (process.windowsStore) return { ok: false, error: 'The Microsoft Store keeps this copy up to date.' };
    if (!app.isPackaged) return { ok: false, error: 'Updates only work in an installed copy.' };
    if (!updater) return { ok: false, error: 'Updates are turned off.' };
    updateState.checking = true;
    try {
      const r = await updater.checkForUpdates();
      const v = r && r.updateInfo && r.updateInfo.version;
      if (updateState.ready) return { ok: true, ready: true, version: updateState.version };
      // Newer, not merely different: a test build ahead of the last release was told that the
      // older release "is available".
      if (v && require('./src/version').newer(v, app.getVersion())) return { ok: true, found: true, version: v };
      return { ok: true, found: false, version: app.getVersion() };
    } catch (e) {
      return { ok: false, error: 'Could not check. ' + (e.message || 'No connection.') };
    } finally {
      updateState.checking = false;
    }
  },
  updateNow: async () => {
    if (!(updater && updateState.ready)) return { ok: true };
    quitting = true;
    // The same backup a normal close takes, then let go of the book before the installer runs.
    try {
      const sch = B.schedule();
      if (sch.onClose && B.places().length)
        await Promise.race([B.runNow({ force: false, reason: 'close' }), new Promise((r) => setTimeout(r, CLOSE_BACKUP_MS))]);
    } catch (e) {
      logLine('backup before update: ' + e.message);
      note('backup_before_update_failed', { err: e });
    }
    closeBook();
    updater.quitAndInstall(false, true);
    return { ok: true };
  },
  // If the other app is already running, bring its window to the front. Otherwise start it.
  // Windows' Start menu list of EF apps, as text (other-apps-list.md, section 7c). Hidden, no window.
  startList: () => OtherApps.runList(),
  // A Store copy, and a copy found in Windows' Start menu list, is started by its Windows app ID
  // (appId), through Explorer (other-apps-list.md, section 7c, part 3). Windows doesn't say whether
  // the app opened, so the only failure that can be told is Explorer itself not starting. The
  // answer never carries Windows' own error text: the page shows the family's words.
  openApp: (p, appId) =>
    new Promise((resolve) => {
      const start = () => {
        if (appId && process.platform === 'win32')
          return execFile('explorer.exe', ['shell:AppsFolder\\' + appId], { windowsHide: true }, (err) =>
            // Explorer ends with code 1 even when it worked. A text code (ENOENT) means it never started.
            resolve({ ok: !(err && typeof err.code === 'string') })
          );
        return shell.openPath(p).then(
          (e) => resolve({ ok: !e }),
          () => resolve({ ok: false })
        );
      };
      if (process.platform !== 'win32') return start();
      const ps = `$n=[IO.Path]::GetFileNameWithoutExtension($env:EF_APP_EXE);$p=Get-Process -Name $n -ErrorAction SilentlyContinue|Where-Object{$_.MainWindowHandle -ne 0}|Select-Object -First 1;
if(-not $p){'none';exit};Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);';
$h=$p.MainWindowHandle;if([W.U]::IsIconic($h)){[W.U]::ShowWindowAsync($h,9)|Out-Null}else{[W.U]::ShowWindowAsync($h,5)|Out-Null};[W.U]::SetForegroundWindow($h)|Out-Null;'front'`;
      execFile(
        POWERSHELL,
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps],
        { env: { ...process.env, EF_APP_EXE: p }, timeout: 8000, windowsHide: true },
        (err, out) => {
          if (!err && String(out).trim() === 'front') resolve({ ok: true, brought: true });
          else start();
        }
      );
    }),
  // Address suggestions while typing, from OpenStreetMap's free search.
  suggestOSM: async (text) => {
    try {
      const t = String(text || '').trim();
      if (t.length < 3) return [];
      const r = await fetch('https://photon.komoot.io/api/?' + new URLSearchParams({ q: t, limit: '8', lang: 'en' }), {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(6000),
      });
      const j = await r.json();
      return (j.features || [])
        .map((f) => {
          const p = f.properties || {};
          const street = [p.housenumber, p.street].filter(Boolean).join(' ');
          return {
            name: p.name && p.name !== p.street ? p.name : '',
            street,
            city: p.city || p.town || p.village || p.locality || '',
            state: p.state || '',
            zip: p.postcode || '',
            country: p.countrycode || '',
          };
        })
        .filter((x) => x.street || x.name)
        .sort((a, b) => (b.country === 'US') - (a.country === 'US'));
    } catch {
      return null;
    }
  },
  printHtml: async (html, title) => {
    // Print and Close sit in a bar that stays at the top while the page scrolls. They used to be
    // at the end of the page, under every row of the table.
    const page = html.replace(
      /<body[^>]*>/i,
      (m) =>
        m +
        '<div class="np" style="position:sticky;top:0;z-index:9;background:#fff;border-bottom:1px solid #bbb;padding:10px 0;margin-bottom:14px"><button onclick="window.print()" style="font:15px sans-serif;padding:8px 18px">Print</button> <button onclick="window.close()" style="font:15px sans-serif;padding:8px 18px">Close</button> <span style="font:13px sans-serif;color:#666;margin-left:10px">This is what will be printed.</span></div><style>@media print{.np{display:none}}</style>'
    );
    const tmp = path.join(os.tmpdir(), `komanda-print-${process.pid}-${Date.now()}.html`);
    fs.writeFileSync(tmp, page, 'utf8');
    // Scripts stay on here: the Print and Close buttons added above are inline handlers.
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    const w = new BrowserWindow({
      width: Math.min(1100, area.width - 60),
      height: Math.min(800, area.height - 60),
      parent: win,
      modal: true,
      autoHideMenuBar: true,
      title: title || 'Print',
      backgroundColor: '#ffffff',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.on('closed', () => {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* gone */
      }
    });
    await w.loadFile(tmp);
    return { ok: true };
  },
  // Addresses go through the proxy, which holds the Google key. If it is not set up, or
  // is unreachable, these fall back to the free OpenStreetMap services so the app keeps
  // working rather than stopping.
  geocode: (text, name) => MP.geocode(text, ui.geocodeOSM, name),
  suggest: (text) => MP.suggest(text, ui.suggestOSM),
  placePick: (placeId) => MP.pick(placeId),
  mapRoute: (from, to, mode) => MP.route(from, to, mode),
  mapStatus: () => MP.status(),
  mapSetProxy: (url) => MP.setProxy(url),
  mapTestProxy: (url) => MP.testProxy(url),
};

// ---- window position, size and zoom are remembered between runs ----
MP.init(app.getPath('userData'));
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
// One log, and it does not grow for ever. Past a megabyte the current file becomes
// komanda.log.1, replacing whatever was there, so there is always the recent past and the
// one before it and never an unbounded file on someone's disk.
const LOG_MAX = 1024 * 1024;
const logFile = () => path.join(app.getPath('userData'), 'komanda.log');
function logLine(text) {
  try {
    const f = logFile();
    try {
      if (fs.statSync(f).size > LOG_MAX) fs.renameSync(f, f + '.1');
    } catch {
      /* no log yet */
    }
    fs.appendFileSync(f, new Date().toISOString() + ' ' + text + '\n');
  } catch {
    /* a machine that cannot write its own log is past helping here */
  }
}
// The report log: the only log that may go in a problem report (src/report.js). A line is a time,
// a fixed label and at most a count and an error's code or class name. Nothing else can be put in.
const reportLogFile = () => path.join(app.getPath('userData'), 'komanda-report.log');
const note = (label, opts) => Report.note(reportLogFile(), label, opts);
function loadState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  } catch {
    return {};
  }
}
// Fold the journal back into the one file and let go of it, so a copy of ef-tools.db alone is always complete.
function closeBook() {
  try {
    const db = core.state.db;
    if (db) {
      db.pragma('wal_checkpoint(TRUNCATE)');
      db.close();
      core.state.db = null;
    }
  } catch (e) {
    logLine('close: ' + e.message);
    note('close_failed', { err: e });
  }
}
const CLOSE_BACKUP_MS = 20000; // how long a backup on the way out may take before we leave anyway
// Where the window is, for next time. While maximised or full screen, keep the last ordinary size.
const stateNow = () => ({
  bounds: win.isMaximized() || win.isFullScreen() ? loadState().bounds || win.getNormalBounds() : win.getBounds(),
  max: win.isMaximized(),
  zoom: win.webContents.getZoomFactor(),
  lastDir: lastDir === null ? loadState().lastDir || '' : lastDir,
});
let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(stateNow()));
    } catch {
      /* ignore */
    }
  }, 400);
}
// Use the saved place only if it is still on a screen. Otherwise open on the main screen.
function placeFor(st) {
  const def = { width: 1240, height: 800 };
  const b = st && st.bounds;
  if (!b || !b.width) return def;
  const ok = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x < a.x + a.width - 60 && b.x + b.width > a.x + 60 && b.y >= a.y - 10 && b.y < a.y + a.height - 60;
  });
  return ok ? { x: b.x, y: b.y, width: b.width, height: b.height } : def;
}
function send(ch, ...a) {
  if (win && !win.isDestroyed()) win.webContents.send('ev', ch, ...a);
}
// An action that arrived from Windows (a double-clicked backup file, the jump list). A backup
// file named on the command line is one the person chose, so the page may open it.
function act(a) {
  if (!a) return;
  if (a[0] === 'open-backup' && a[1] && ui.grantPath) ui.grantPath(a[1]);
  send(...a);
}
function buildMenu() {
  const t = [
    {
      label: '&File',
      submenu: [
        { label: 'Create &call sheet', click: () => send('goto', 'mkcs') },
        { label: 'Create c&redits', click: () => send('goto', 'mkcr') },
        { label: 'My &profile and signature', click: () => send('goto', 'myprofile') },
        { type: 'separator' },
        { label: '&New person', accelerator: 'CmdOrCtrl+N', click: () => send('new-person') },
        {
          label: '&Import / Export',
          submenu: [
            {
              label: '&Import and export people, projects and locations...',
              accelerator: 'CmdOrCtrl+Shift+I',
              click: () => send('goto', 'io'),
            },
          ],
        },
        { label: '&Open a backup file...', click: () => send('open-backup') },
        { type: 'separator' },
        { label: '&Check for updates...', click: () => send('check-updates') },
        { label: '&About EF Komanda', click: () => send('about') },
        { type: 'separator' },
        { label: 'E&xit', role: 'quit' },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        // Undo and Redo go to the page. It knows whether the cursor is in a text box (then typing
        // is undone) or not (then the last big change to the book is). As built-in roles they only
        // ever undid typing, so after a delete the menu did nothing while Ctrl+Z worked.
        { label: '&Undo', accelerator: 'CmdOrCtrl+Z', click: () => send('undo') },
        { label: '&Redo', accelerator: 'CmdOrCtrl+Y', click: () => send('redo') },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { label: 'Paste without formatting', accelerator: 'CmdOrCtrl+Shift+V', role: 'pasteAndMatchStyle' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: '&Find', accelerator: 'CmdOrCtrl+F', click: () => send('find') },
      ],
    },
    {
      label: '&View',
      submenu: [
        { label: 'Zoom &in', accelerator: 'CmdOrCtrl+=', click: () => ui.zoomSet(ui.zoomGet() + 0.1) },
        { label: 'Zoom &out', accelerator: 'CmdOrCtrl+-', click: () => ui.zoomSet(ui.zoomGet() - 0.1) },
        { label: '&Reset zoom', accelerator: 'CmdOrCtrl+0', click: () => ui.zoomSet(1) },
        { type: 'separator' },
        { label: '&Full screen', accelerator: 'F11', click: () => ui.fullscreen() },
        { label: 'Show or hide the &side bar', accelerator: 'CmdOrCtrl+B', click: () => send('toggle-side') },
        { label: '&Command palette', accelerator: 'CmdOrCtrl+K', click: () => send('palette') },
      ],
    },
    { label: '&Window', submenu: [{ role: 'minimize' }, { role: 'close', label: '&Close' }] },
    {
      label: '&Help',
      submenu: [
        { label: '&Keyboard shortcuts', accelerator: 'Shift+/', registerAccelerator: false, click: () => send('shortcuts') },
        { label: '&What is new', click: () => send('whatsnew') },
        { label: '&Check for updates...', click: () => send('check-updates') },
        { label: '&Report a problem...', click: () => send('report') },
        { type: 'separator' },
        { label: '&About EF Komanda', click: () => send('about') },
        { label: 'eyalf.com', click: () => ui.openUrl('https://www.eyalf.com') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}
// ---- quiet updates. Downloads in the background and asks before restarting. Never restarts on its own. ----
let updater = null;
const updateState = { ready: false, version: '', checking: false };
function startUpdates() {
  // The Microsoft Store updates Store installs itself; apps from the Store may not update themselves.
  if (!app.isPackaged || process.windowsStore || process.env.EF_NO_UPDATE) return;
  try {
    updater = require('electron-updater').autoUpdater;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = false;
    updater.logger = null;
    updater.on('update-downloaded', (i) => {
      updateState.ready = true;
      updateState.version = i.version;
      send('update-ready', i.version);
      notify('EF Komanda ' + i.version + ' is ready', 'It installs the next time you restart Komanda. Nothing restarts on its own.', () => {
        if (win) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
      });
    });
    // quiet on screen, but written down
    updater.on('error', (e) => {
      logLine('update: ' + ((e && e.message) || e));
      note('update_failed', { err: e });
    });
    const check = () => {
      if (!core.state.db || (api && api.prefGet('update_off'))) return;
      updater.checkForUpdates().catch(() => {});
    };
    setTimeout(check, 20000);
    setInterval(check, 6 * 3600 * 1000);
    powerMonitor.on('resume', () => setTimeout(check, 15000));
  } catch {
    /* updater not available */
  }
}
// Windows puts these in the Action Center, so they still arrive when the window is behind
// something, minimised, or not there at all during a scheduled backup. Used sparingly: only
// for things nobody would otherwise find out about.
function notify(title, body, onClick) {
  try {
    if (!Notification.isSupported()) return null;
    const n = new Notification({ title, body, icon: path.join(__dirname, 'assets', 'icon.png') });
    if (onClick) n.on('click', onClick);
    n.show();
    return n;
  } catch {
    return null;
  } // no notification service on this machine
}
function argAction(argv) {
  const a = argv.slice(1);
  if (a.includes('--new-person')) return ['new-person'];
  const f = a.find((x) => /\.komanda$/i.test(x) && fs.existsSync(x));
  if (f) return ['open-backup', f];
  return null;
}

// The splash (design-specs\splash.md, Piece 7): a small still window that says which app is
// starting. It is up from the moment the main window starts loading until that window is ready,
// with no minimum time, and it is centered on the screen the main window will open on. It reads
// the shared look file itself, takes no keyboard input and cannot be focused.
let splash = null,
  splashTimer = null;
// How long the app window waits for the splash to be drawn before it loads its own page anyway.
// The splash comes first (R012): on a clean PC its page took about 2.4 s, and a window shown before
// it painted was an empty light box. Waiting for it costs nothing once it is up, and at most this.
const SPLASH_WAIT_MS = 600;
// Resolves once the splash is on screen, or SPLASH_WAIT_MS has passed, or there is no splash.
function openSplash(place) {
  return new Promise((resolve) => {
    let over = false;
    const go = () => {
      if (over) return;
      over = true;
      clearTimeout(wait);
      resolve();
    };
    const wait = setTimeout(go, SPLASH_WAIT_MS);
    if (!makeSplash(place, go)) go();
  });
}
function makeSplash(place, shown) {
  if (process.argv.includes('--hidden-start')) return false; // started with Windows: stay out of the way
  if (!win || win.isDestroyed() || win.isVisible()) return false;
  try {
    const look = splashLook(defaultLookFile(), nativeTheme.shouldUseDarkColors);
    const W = 300,
      H = 190;
    const on = place && typeof place.x === 'number' ? screen.getDisplayMatching(place) : screen.getPrimaryDisplay();
    const a = on.workArea;
    splash = new BrowserWindow({
      width: W,
      height: H,
      x: Math.round(a.x + (a.width - W) / 2),
      y: Math.round(a.y + (a.height - H) / 2),
      frame: false,
      resizable: false,
      movable: false,
      focusable: false,
      // Hidden until its page says it is drawn, with its fonts and icon in: the first frame anyone
      // sees is the whole splash, never an empty box (R012).
      show: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: SPLASH_PAGE[look],
      // No preload and no access to anything: its one script reads the look and version below.
      // zoomFactor 1: it does not change with the app's text size.
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, zoomFactor: 1, backgroundThrottling: false },
    });
    const s = splash;
    // The page has no way to reach the app, so it says "drawn" through its title.
    s.webContents.on('page-title-updated', (e, title) => {
      e.preventDefault();
      if (title !== 'drawn' || s !== splash || s.isDestroyed()) return;
      // Too late: the app window is already up, so the splash has nothing left to stand in for.
      if (!win || win.isDestroyed() || win.isVisible()) closeSplash();
      else {
        s.showInactive();
        shown();
      }
    });
    s.loadFile(path.join(__dirname, 'renderer', 'splash.html'), { query: { look, v: app.getVersion() } });
    // If the main window never arrives, this must not be left on screen on its own.
    splashTimer = setTimeout(closeSplash, 30000);
    return true;
  } catch {
    splash = null;
    return false;
  }
}
function closeSplash() {
  if (splashTimer) {
    clearTimeout(splashTimer);
    splashTimer = null;
  }
  if (splash && !splash.isDestroyed()) {
    try {
      splash.close();
    } catch {
      /* already gone */
    }
  }
  splash = null;
}

async function createWindow() {
  const st = loadState();
  const pl = placeFor(st);
  win = new BrowserWindow({
    ...pl,
    show: false,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#09090a',
    title: 'EF Komanda',
    // On Windows the title bar, taskbar and Alt+Tab take the icon file's own sizes, each made from
    // the 512 px master, in place of one picture shrunk by Windows (window-frame.md, section 4).
    icon: path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    // The menu bar is hidden and shows when Alt is pressed, as in File Explorer and Edge. Its
    // shortcuts work either way (window-frame.md, DEC-126 approval 17).
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  buildMenu();
  const splashUp = openSplash(pl);
  // Maximized only once the page is ready (R011). On Windows, maximize() shows a hidden window at
  // once, so a window that was left maximized came up empty and dark before its page, and the
  // splash, seeing a window already on screen, never showed (items 41 to 45).
  win.once('ready-to-show', () => {
    closeSplash();
    if (st.max) win.maximize();
    if (!process.argv.includes('--hidden-start')) win.show();
    else if (!st.max) win.showInactive();
  });
  // Whatever goes wrong, the splash does not outlive the thing it was waiting for.
  win.once('closed', closeSplash);
  win.webContents.once('did-fail-load', closeSplash);
  for (const e of ['resize', 'move', 'maximize', 'unmaximize']) win.on(e, saveState);
  win.on('close', () => {
    clearTimeout(saveTimer);
    try {
      if (!win.isDestroyed()) fs.writeFileSync(stateFile(), JSON.stringify(stateNow()));
    } catch {
      /* ignore */
    }
  });
  powerMonitor.on('resume', () => send('wake'));
  try {
    win.webContents.session.setSpellCheckerLanguages(['en-US']);
  } catch {
    /* uses the system list */
  }
  win.webContents.on('context-menu', (_e, p) => {
    const t = [];
    if (p.misspelledWord) {
      for (const s of (p.dictionarySuggestions || []).slice(0, 5)) t.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (!t.length) t.push({ label: 'No spelling suggestions', enabled: false });
      t.push(
        { label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) },
        { type: 'separator' }
      );
    }
    if (p.isEditable)
      t.push(
        { role: 'undo', enabled: p.editFlags.canUndo },
        { type: 'separator' },
        { role: 'cut', enabled: p.editFlags.canCut },
        { role: 'copy', enabled: p.editFlags.canCopy },
        { role: 'paste', enabled: p.editFlags.canPaste },
        { role: 'selectAll' }
      );
    else if (p.selectionText) t.push({ role: 'copy' }, { role: 'selectAll' });
    if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    ui.openUrl(url);
    return { action: 'deny' };
  });
  // The app is one page and never navigates. Refuse every navigation; web links go to the browser.
  win.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (!String(url).startsWith('file:')) ui.openUrl(url);
  });
  win.on('closed', () => {
    win = null;
  });
  // Electron grants every permission request unless told otherwise. The app's own page keeps
  // what it uses (the clipboard); the remote map frame, and anything else, gets nothing.
  const ownPage = (url) => String(url || '').startsWith('file://');
  win.webContents.session.setPermissionRequestHandler((_wc, _permission, done, details) => done(ownPage(details && details.requestingUrl)));
  win.webContents.session.setPermissionCheckHandler((_wc, _permission, origin) => ownPage(origin));
  // The splash first, then the app's own page (R012).
  await splashUp;
  await win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (st.zoom) win.webContents.setZoomFactor(st.zoom);
  // loadFile has already waited for the page, so there is no later 'did-finish-load' to hook.
  const first = startAction || argAction(process.argv);
  if (first) setTimeout(() => act(first), 1500);
}

// Windows matches a notification to an app by this id. A normal install has none set, so
// notifications would go nowhere without this. A Store install is the opposite case: Windows
// assigns the id from the package manifest, and overriding it would break notifications,
// taskbar pinning and the Start tile all at once. So set it only when we are not in a package.
if (!process.windowsStore) {
  try {
    app.setAppUserModelId('com.eyalf.komanda');
  } catch {
    /* not Windows */
  }
}
const logCrash = (what, err) => {
  logLine(what + ' ' + ((err && (err.stack || err.message)) || String(err)));
  note('crash', { err: err instanceof Error ? err : null });
};
process.on('unhandledRejection', (reason) => logCrash('unhandledRejection', reason));
if (headless) {
  // No window and nobody watching: write it down and leave with a failure code.
  process.on('uncaughtException', (err) => {
    logCrash('uncaughtException', err);
    app.exit(1);
  });
  app.whenReady().then(async () => {
    let failed = null;
    try {
      initCore();
      const r = await B.runNow({ force: false, reason: 'schedule' });
      // runNow reports a failed place without throwing; that is still a failed backup.
      if (r && r.ok === false && B.places().length)
        throw new Error(r.error || ((r.results || []).find((x) => x.error) || {}).error || 'The backup did not finish.');
      if (r && r.ok && !r.skipped) note('backup_made');
    } catch (e) {
      failed = e;
      logLine('scheduled backup failed: ' + e.message);
      note('backup_failed', { err: e });
    }
    // A scheduled backup runs with no window, so a failure used to reach nobody but a log file.
    if (failed) {
      notify(
        'EF Komanda could not back up',
        (failed.message || 'The backup did not finish.') + ' Open Komanda and check your backup location.'
      );
      await new Promise((r) => setTimeout(r, 4000)); // let Windows collect it before we go
    }
    closeBook();
    app.exit(failed ? 1 : 0); // Task Scheduler shows this as the task's last result
  });
} else {
  // app.quit() does not stop the rest of this file running. Without the exit, a second instance
  // carried on, opened the book and could get as far as a window before the quit landed.
  // Until now an unforeseen error anywhere outside a try/catch took the whole app down
  // with nothing said and nothing written down, which is indistinguishable from Komanda
  // simply vanishing. Write it where the other start-up errors go, tell the person once,
  // and stay up: the database works in transactions, so a half-finished write is already
  // rolled back, and a live window lets them save and close properly rather than lose
  // what is on screen.
  let toldAboutCrash = false;
  process.on('uncaughtException', (err) => {
    logCrash('uncaughtException', err);
    if (toldAboutCrash) return; // one dialog, not one per repeat
    toldAboutCrash = true;
    try {
      dialog.showErrorBox(
        'EF Komanda',
        'Something went wrong inside Komanda. Your book has not been changed by it.\n\n' +
          'Save anything you are in the middle of, then restart Komanda. If it keeps happening, ' +
          'send the file komanda.log from Settings, This computer.'
      );
    } catch {
      /* no window yet */
    }
  });
  if (!app.requestSingleInstanceLock()) app.exit(0);
  app.on('second-instance', (_e, argv) => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      act(argAction(argv));
    }
  });
  app.whenReady().then(async () => {
    let opened = false;
    try {
      initCore();
      opened = true;
    } catch (e) {
      logLine('start-up: ' + (e.stack || e.message));
      note('start_failed', { err: e });
      if (!headless && setDamagedBookAside(e)) opened = true;
      else
        dialog.showErrorBox(
          'EF Komanda',
          e.code === 'APP_TOO_OLD'
            ? 'The shared data is newer than this app. Please update EF Komanda.'
            : 'EF Komanda could not open its data. ' + e.message
        );
    }
    if (!opened) {
      app.quit();
      return;
    }
    // The look every EF app shares (src/look.js). Read before the window opens, so the first
    // paint is in the right colors, then followed while Komanda is open.
    try {
      ui.look = createLook({ fallback: () => core.status().theme, log: logLine });
      await ui.look.load();
      ui.look.watch((t) => send('look', t));
    } catch (e) {
      logLine('shared look: ' + e.message);
      note('look_failed', { err: e });
    }
    // Komanda's note for the other EF apps (design-specs\other-apps-list.md, section 7), written
    // on every start of an installed copy. A copy run from the source folder writes none.
    if (app.isPackaged) {
      const exe = process.execPath;
      const r = OtherApps.writeOwn({ version: app.getVersion(), program: exe, launch: OtherApps.storeAppId(exe) || exe });
      if (!r.ok) {
        logLine('apps note: ' + r.code);
        note('apps_note_failed', { err: r.code });
      }
    }
    note('started', { version: app.getVersion() });
    api = build(ui);
    // Dragging a finished file out to the desktop, or into an email. This has to be a
    // one-way send rather than the usual invoke: startDrag must run while the mouse is
    // still held down, and a round trip can outlast the gesture.
    let dragIcon = null;
    // Only the top frame of our own window may call in. The map is a remote page in a sub-frame.
    const fromApp = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents && !!e.senderFrame && e.senderFrame.parent === null;
    ipcMain.on('dragout', (e, file) => {
      try {
        if (!fromApp(e) || !file || typeof file !== 'string' || !ui.isGranted(file) || !fs.existsSync(file)) return;
        if (!dragIcon) {
          const i = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
          dragIcon = i.isEmpty() ? i : i.resize({ width: 32, height: 32 });
        }
        e.sender.startDrag({ file, icon: dragIcon });
      } catch {
        /* the drag simply does not start */
      }
    });
    // What a call may be, and what comes back when it fails, is decided in src/dispatch.js,
    // where it can be tested without Electron. Here only the caller is checked.
    // A file dropped on the window. Only a real File object has a path, and preload.js sends
    // that path here; this is what lets that one file be opened (ui.grantPath, src/api.js).
    ipcMain.on('dropped', (e, file) => {
      if (fromApp(e) && typeof file === 'string' && file.length < 4096) ui.grantPath(file);
    });
    const dispatch = makeDispatch(api, logLine);
    ipcMain.handle('api', async (ev, name, args) => {
      if (!fromApp(ev)) return { ok: false, error: 'Not allowed.', code: 'NOT_ALLOWED' };
      const r = await dispatch(name, args);
      // The report log hears what was done, in counts and kinds only (report-a-problem.md, R011).
      try {
        const a = Report.activity(name, args, r);
        if (a) note(a.label, { count: a.count, err: a.err });
      } catch {
        /* the report log must never break a call */
      }
      return r;
    });
    createWindow().catch((e) => {
      logLine('window: ' + (e.stack || e.message));
      note('window_failed', { err: e });
      dialog.showErrorBox('EF Komanda', 'Komanda could not open its window. Reinstalling usually fixes this.');
      app.exit(1);
    });
    startUpdates();
    B.sweepTemp();
    if (process.platform === 'win32')
      app.setUserTasks([
        {
          program: platform.exePath,
          arguments: '--new-person',
          iconPath: process.execPath,
          iconIndex: 0,
          title: 'Add a person',
          description: 'Open EF Komanda and add a person',
        },
      ]);
  });
  app.on('before-quit', (e) => {
    if (quitting || !core.state.db) return;
    quitting = true;
    const sch = B.schedule();
    if (sch.onClose && B.places().length) {
      e.preventDefault();
      // Quit regardless after 20s. Without the race, a backup that never settles leaves the app
      // impossible to close from its own UI.
      const stop = new Promise((r) => setTimeout(r, CLOSE_BACKUP_MS));
      const run = B.runNow({ force: false, reason: 'close' })
        .then((r) => {
          if (r && r.ok === false) {
            logLine('backup on close failed: ' + (r.error || JSON.stringify(r.results || [])));
            note('backup_failed');
          } else if (r && r.ok && !r.skipped) note('backup_made');
        })
        .catch((e) => {
          logLine('backup on close failed: ' + e.message);
          note('backup_failed', { err: e });
        });
      Promise.race([run, stop]).finally(() => app.quit());
    }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    if (ui.look) ui.look.stop();
    note('closed');
    closeBook();
  });
}
