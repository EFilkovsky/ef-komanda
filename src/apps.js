// The other EF apps on this PC, as design-specs\other-apps-list.md (Piece 5) says. Honest: it only
// reports what it can really see.
//
// How the apps find each other (sections 7b and 7c), the same in all four apps:
//   1. Each app writes %USERPROFILE%\EF Tools\apps\<app>.json at every start. Komanda writes
//      komanda.json and reads the others'. A file that names a program is believed when that
//      program is there. A file that names a Store copy is believed when Windows' Start menu list
//      still holds its app ID, since a Store copy's program moves with every Store update.
//   2. An app with no file, or a broken one, is looked for in Windows' Start menu list, by its
//      full name.
//   3. Neither: not installed.
// No folder is searched and nothing in the registry is read, so a folder left behind by an
// uninstall never looks like an install.
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// In the family's order (Komanda, Dubldit, Image Tool, Opys), leaving out Komanda itself.
// released: shown whether installed or not. Not released: shown only when found on this PC, and
// otherwise left out completely, so an app that is not out yet is never named (DEC-020).
// page: the app's own page on eyalf.com, opened when it is not installed (DEC-110 item 3). An
// unreleased app has none until its page is live, and needs none: its tile only shows installed.
// exe: the program's name, used only to bring a window that is already open to the front.
const APPS = [
  { id: 'dubldit', name: 'EF Dubldit', released: false, exe: 'EF Dubldit.exe', page: '' },
  { id: 'imagetool', name: 'EF Image Tool', released: true, exe: 'EF Image Tool.exe', page: 'https://www.eyalf.com/efimagetool.html' },
  { id: 'opys', name: 'EF Opys', released: false, exe: 'EF Opys.exe', page: '' },
];
const OWN = { id: 'komanda', name: 'EF Komanda' };

const appsDir = () => path.join(os.homedir(), 'EF Tools', 'apps');

// A Store copy puts its Windows app ID in "launch": a package family name, "!", an app name.
const isAppId = (s) => /^[A-Za-z0-9.-]+_[a-z0-9]{13}![A-Za-z0-9.]+$/.test(String(s || ''));

// The app's own file in the apps folder, or null when there is none, it is half-written or it is
// not this family's shape: no version 1, or a key missing. Such a file counts as no file at all,
// and is never changed or removed here (section 7b).
function note(a, dir) {
  let j;
  try {
    j = JSON.parse(fs.readFileSync(path.join(dir, a.id + '.json'), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || Array.isArray(j) || j.version !== 1) return null;
  for (const k of ['name', 'app_version', 'program', 'launch', 'updated']) if (typeof j[k] !== 'string' || !j[k]) return null;
  if (isAppId(j.launch)) return { store: true, program: j.program, launch: j.launch };
  // A direct-download copy: the program is a program file with a full path, and nothing else.
  if (!path.isAbsolute(j.program) || !/\.exe$/i.test(j.program)) return null;
  return { store: false, program: j.program, launch: '' };
}

// ---- Windows' Start menu list (section 7c, part 2) ----
// One command, the same in every EF app. It gives each Start menu entry whose name begins "EF ",
// with its app ID: a Store copy through its package, a direct-download copy through the shortcut
// its installer made.
const LIST_COMMAND = "Get-StartApps | Where-Object { $_.Name -like 'EF *' } | Select-Object Name,AppID | ConvertTo-Json -Compress";
const LIST_EVERY_MS = 60 * 1000; // read at most once a minute; in between, the last list is used
const start = { list: null, at: 0, reading: null };

// What the command printed, as [{ name, id }], or null when it is not a list at all.
function parseList(out) {
  const text = String(out || '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!text) return null;
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const rows = (Array.isArray(j) ? j : [j])
    .filter((r) => r && typeof r.Name === 'string' && typeof r.AppID === 'string' && r.Name && r.AppID)
    .map((r) => ({ name: r.Name.trim(), id: r.AppID.trim() }));
  return rows.length ? rows : null;
}
// Windows PowerShell, hidden, with no window. Resolves with what it printed, or '' when it failed.
function runList() {
  if (process.platform !== 'win32') return Promise.resolve('');
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve) => {
    execFile(
      ps,
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', LIST_COMMAND],
      { timeout: 20000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (err, out) => resolve(err ? '' : out)
    );
  });
}
// Is the list needed at all? Only while some other app has no file, or its file names a Store copy.
function needsList({ dir = appsDir() } = {}) {
  return APPS.some((a) => {
    const n = note(a, dir);
    return !n || n.store;
  });
}
// Reads the list when it is needed and the last read is a minute old or more. If the command
// fails or gives nothing, the last list read stays. Never throws.
async function refresh({ dir = appsDir(), run = runList, now = Date.now(), force = false } = {}) {
  if (!needsList({ dir })) return { read: false, why: 'not needed' };
  if (!force && start.at && now - start.at < LIST_EVERY_MS) return { read: false, why: 'read less than a minute ago' };
  if (start.reading) return start.reading;
  start.at = now;
  start.reading = (async () => {
    try {
      const got = parseList(await run());
      if (got) start.list = got;
      return { read: true, ok: !!got };
    } catch {
      return { read: true, ok: false };
    } finally {
      start.reading = null;
    }
  })();
  return start.reading;
}
const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

// list: Windows' Start menu list as last read ([{ name, id }]), or null when it has not been read.
function detect({ dir = appsDir(), list = start.list } = {}) {
  const rows = list || [];
  return APPS.map((a) => {
    const n = note(a, dir);
    let found = false,
      program = null,
      launch = '';
    if (n && !n.store) {
      // Its file names a program: installed when the program is there. Nothing else is looked at.
      found = fs.existsSync(n.program);
      program = found ? n.program : null;
    } else if (n && n.store) {
      // Its file names a Store copy: installed while Windows' list holds that app ID.
      found = rows.some((r) => sameName(r.id, n.launch));
      launch = found ? n.launch : '';
    } else {
      // No file, or a broken one: Windows' list, by the app's full name, exactly.
      const row = rows.find((r) => sameName(r.name, a.name));
      found = !!row;
      launch = row ? row.id : '';
    }
    return { id: a.id, name: a.name, found, path: program, launch, exe: a.exe, page: a.page, released: a.released };
  }).filter((a) => a.released || a.found);
}

// When the note was written: ISO 8601, this PC's own time with its offset, such as
// 2026-12-19T15:40:12-05:00 (section 7b). Nothing decides anything from it.
function stamp(d) {
  const p = (n) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  return (
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` +
    `${off < 0 ? '-' : '+'}${p(off / 60)}:${p(off % 60)}`
  );
}
// Komanda's own note. Written to komanda.json.tmp first and then renamed over the old file, so
// another app never reads a half-written one (DEC-078). Failing to write it stops nothing.
// program: the program's full path as the running app sees it; for a Store copy that is inside
// its package folder. launch: the Store app ID for a Store copy, or the program's path.
function writeOwn({ dir = appsDir(), version, program, launch, now = new Date() } = {}) {
  const file = path.join(dir, OWN.id + '.json');
  const tmp = file + '.tmp';
  try {
    fs.mkdirSync(dir, { recursive: true });
    const body = {
      version: 1,
      name: OWN.name,
      app_version: String(version || ''),
      program,
      launch: launch || program,
      updated: stamp(now),
    };
    fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + '\n');
    fs.renameSync(tmp, file);
    return { ok: true, file };
  } catch (e) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* nothing to clear */
    }
    return { ok: false, code: (e && e.code) || 'failed' };
  }
}
// The Store copy's Windows app ID, worked out from where Windows keeps the package:
// ...\WindowsApps\<Name>_<version>_<arch>__<publisher id>\app\EF Komanda.exe gives
// <Name>_<publisher id>!<application id>. Null when the program is not inside a package.
// The application id is "EFKomanda" (package.json, build.appx.applicationId), in 1.8.0 as in 1.7.4.
function storeAppId(execPath, applicationId = 'EFKomanda') {
  const m = /[\\/]WindowsApps[\\/]([A-Za-z0-9.-]+)_[0-9.]+_[A-Za-z0-9]*_[^_\\/]*_([a-z0-9]{13})[\\/]/.exec(String(execPath || ''));
  return m ? `${m[1]}_${m[2]}!${applicationId}` : null;
}
// For tests: forget the list that was read.
function forgetList() {
  start.list = null;
  start.at = 0;
  start.reading = null;
}

module.exports = {
  detect,
  refresh,
  needsList,
  parseList,
  runList,
  writeOwn,
  storeAppId,
  isAppId,
  appsDir,
  stamp,
  forgetList,
  APPS,
  LIST_COMMAND,
  LIST_EVERY_MS,
};
