// The other EF apps on this PC, as design-specs\other-apps-list.md (Piece 5) says. Honest: it only
// reports what it can really see.
//
// How the apps find each other: each one writes %USERPROFILE%\EF Tools\apps\<app>.json on every
// start. Komanda writes komanda.json and reads the others'. An entry whose program can't be found
// counts as not installed. Until an app writes its file, Komanda finds it the way it always did,
// by looking in the usual program folders.
const fs = require('fs');
const os = require('os');
const path = require('path');

// In the family's order (Komanda, Dubldit, Image Tool, Opys), leaving out Komanda itself.
// released: shown whether installed or not. Not released: shown only when found on this PC, and
// otherwise left out completely, so an app that is not out yet is never named (DEC-020).
// page: the app's own page on eyalf.com, opened when it is not installed (DEC-110 item 3). An
// unreleased app has none until its page is live, and needs none: its tile only shows installed.
const APPS = [
  { id: 'dubldit', name: 'EF Dubldit', released: false, folders: ['EF Dubldit'], exes: ['EF Dubldit.exe'], page: '' },
  {
    id: 'imagetool',
    name: 'EF Image Tool',
    released: true,
    folders: ['EF Image Tool', 'EF ImageTool'],
    exes: ['EF Image Tool.exe', 'EF ImageTool.exe'],
    page: 'https://www.eyalf.com/efimagetool.html',
  },
  { id: 'opys', name: 'EF Opys', released: false, folders: ['EF Opys'], exes: ['EF Opys.exe'], page: '' },
];
const OWN = { id: 'komanda', name: 'EF Komanda' };

const appsDir = () => path.join(os.homedir(), 'EF Tools', 'apps');

function roots() {
  const e = process.env;
  return [e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Programs'), e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean);
}
// The old way: the usual program folders.
function scan(a) {
  for (const r of roots())
    for (const f of a.folders) {
      const dir = path.join(r, f);
      if (!fs.existsSync(dir)) continue;
      for (const x of a.exes) {
        const p = path.join(dir, x);
        if (fs.existsSync(p)) return p;
      }
    }
  return null;
}
// The app's own note in the apps folder, or null when there is none, it is half-written, it is not
// this family's shape, or the program it names is gone.
function note(a, dir) {
  let j;
  try {
    j = JSON.parse(fs.readFileSync(path.join(dir, a.id + '.json'), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || j.version !== 1 || typeof j.program !== 'string' || !j.program) return null;
  if (!path.isAbsolute(j.program) || !/\.exe$/i.test(j.program)) return null;
  if (!fs.existsSync(j.program)) return null;
  return { program: j.program, launch: typeof j.launch === 'string' ? j.launch : '' };
}
// A Store copy puts its Windows app ID in "launch": a package family name, "!", an app name.
const isAppId = (s) => /^[A-Za-z0-9.-]+_[a-z0-9]{13}![A-Za-z0-9.]+$/.test(String(s || ''));

function detect({ dir = appsDir() } = {}) {
  return APPS.map((a) => {
    const n = note(a, dir);
    const program = n ? n.program : scan(a);
    return {
      id: a.id,
      name: a.name,
      found: !!program,
      path: program,
      launch: n && isAppId(n.launch) ? n.launch : '',
      page: a.page,
      released: a.released,
    };
  }).filter((a) => a.released || a.found);
}

// Komanda's own note. Written to komanda.json.tmp first and then renamed over the old file, so
// another app never reads a half-written one (DEC-078). Failing to write it stops nothing.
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
      updated: now.toISOString(),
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
function storeAppId(execPath, applicationId = 'EFKomanda') {
  const m = /[\\/]WindowsApps[\\/]([A-Za-z0-9.-]+)_[0-9.]+_[A-Za-z0-9]*_[^_\\/]*_([a-z0-9]{13})[\\/]/.exec(String(execPath || ''));
  return m ? `${m[1]}_${m[2]}!${applicationId}` : null;
}

module.exports = { detect, writeOwn, storeAppId, isAppId, appsDir, APPS };
