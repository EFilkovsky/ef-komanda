// The look every EF app shares: Eyal's Theme, Light, Dark or Match Windows, picked in any one app
// and followed by all of them (design-specs\look-picker.md, Piece 2). It lives in one small file,
// %USERPROFILE%\EF Tools\ef-tools-settings.json, holding { "version": 1, "look": "eyal" }. No
// uninstaller deletes it, and Komanda changes only the look in it, keeping anything else there.
//
// Two rules for when the file is not as it should be (DEC-137 items 11 and 12):
//   - A save that fails keeps Komanda's own pick until it closes or a later save works. Meanwhile it
//     does not follow the other apps, or the look would jump back under the person's hands.
//   - A file that isn't JSON is read again 150 ms later, since another app may be halfway through
//     writing it. Still not JSON, it is replaced with the look in use. A file that can't be read at
//     all (locked, or no permission) is left alone.
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOOKS = ['eyal', 'light', 'dark', 'windows'];
const RETRY_MS = 150;
const defaultFile = () => path.join(os.homedir(), 'EF Tools', 'ef-tools-settings.json');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// One look at the file: 'ok' with its look, 'unknown' (JSON, but no look Komanda knows),
// 'missing', 'notjson', or 'unreadable'.
function readOnce(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    return e && e.code === 'ENOENT' ? { state: 'missing' } : { state: 'unreadable', code: (e && e.code) || 'error' };
  }
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return { state: 'notjson' };
  }
  const data = v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  if (data && LOOKS.includes(data.look)) return { state: 'ok', look: data.look, data };
  return { state: 'unknown', data };
}

// The file as it stands, with the second look 150 ms later when the first was not JSON.
async function read(file, pause = wait) {
  const a = readOnce(file);
  if (a.state !== 'notjson') return a;
  await pause(RETRY_MS);
  const b = readOnce(file);
  return b.state === 'notjson' ? { state: 'notjson', twice: true } : b;
}

// Writes the look whole: a new file next to it, then swapped in, so no app ever reads half of it.
function write(file, look, data) {
  const out = Object.assign({}, data && typeof data === 'object' && !Array.isArray(data) ? data : {}, { version: 1, look });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.part`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2) + '\n');
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* not there */
    }
    throw e;
  }
}

// The splash reads the shared file itself (design-specs\splash.md, section 7): the look the person
// picked, Light or Dark for Match Windows, and Eyal's Theme when there is no file or it can't be
// read. windowsIsDark says which way Windows is set.
function splashLook(file, windowsIsDark) {
  const r = readOnce(file);
  if (r.state !== 'ok') return 'eyal';
  if (r.look === 'windows') return windowsIsDark ? 'dark' : 'light';
  return r.look;
}
// The page color of each look, for the splash window before its page has painted.
const SPLASH_PAGE = { eyal: '#09090a', light: '#f4f1ec', dark: '#1c1d21' };

/**
 * @param {{ file?: string, pause?: (ms: number) => Promise<any>, fallback?: () => string, log?: (line: string) => void }} [options]
 */
function createLook({ file = defaultFile(), pause = wait, fallback = () => 'eyal', log = () => {} } = {}) {
  let pick = null; // the look in use
  let failed = false; // a save failed: keep our own pick, and don't follow the other apps
  let last = null; // the file's other keys, kept when Komanda writes the look
  let watcher = null;
  let timer = null;

  const known = (t) => (LOOKS.includes(t) ? t : 'eyal');

  // At start: the shared file's look. When there is no file yet, the look this book had before
  // 1.8.0 (it was kept inside the book) is written into it once, so it isn't lost on the update.
  async function load() {
    const r = await read(file, pause);
    if (r.state === 'ok') {
      last = r.data;
      pick = r.look;
    } else if (r.state === 'unknown') {
      last = r.data;
      pick = 'eyal';
    } else if (r.state === 'missing') {
      pick = known(fallback());
      if (pick !== 'eyal') save(pick);
    } else if (r.state === 'notjson') {
      pick = known(fallback());
      save(pick);
    } else {
      pick = known(fallback());
      log(`the shared look file could not be read (${r.code}); it is left alone`);
    }
    return pick;
  }

  function save(look) {
    try {
      write(file, look, last);
      last = Object.assign({}, last || {}, { version: 1, look });
      failed = false;
      return { ok: true, look };
    } catch (e) {
      failed = true;
      log(`the shared look file could not be saved (${(e && e.code) || e})`);
      return { ok: false, look, error: 'save' };
    }
  }

  // A pick in Komanda's own Settings. The look changes either way; the answer says whether the
  // other apps will follow.
  function set(look) {
    if (!LOOKS.includes(look)) return { ok: false, error: 'No such look.' };
    pick = look;
    return save(look);
  }

  // What the file says now, for when it changes on disk. Gives the look to show, or null for none.
  async function recheck() {
    if (failed) return null;
    const r = await read(file, pause);
    if (failed) return null;
    if (r.state === 'ok') {
      last = r.data;
      if (r.look === pick) return null;
      pick = r.look;
      return pick;
    }
    if (r.state === 'unknown') {
      last = r.data;
      if (pick === 'eyal') return null;
      pick = 'eyal';
      return pick;
    }
    if (r.state === 'notjson') save(pick || 'eyal');
    return null; // missing or unreadable: keep what is showing
  }

  // Follows the other apps: when the file changes, the look changes here too, at once.
  function watch(onChange) {
    stop();
    const dir = path.dirname(file);
    const name = path.basename(file);
    const kick = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const t = await recheck().catch(() => null);
        if (t) onChange(t);
      }, 60);
    };
    try {
      fs.mkdirSync(dir, { recursive: true });
      watcher = fs.watch(dir, (ev, f) => {
        if (!f || f === name) kick();
      });
      watcher.on('error', () => stop());
    } catch (e) {
      log(`the shared look file cannot be watched (${(e && e.code) || e})`);
    }
  }
  function stop() {
    clearTimeout(timer);
    if (watcher)
      try {
        watcher.close();
      } catch {
        /* closed */
      }
    watcher = null;
  }

  return {
    file,
    load,
    set,
    recheck,
    watch,
    stop,
    current: () => pick || 'eyal',
    failed: () => failed,
  };
}

module.exports = { LOOKS, RETRY_MS, defaultFile, readOnce, read, write, createLook, splashLook, SPLASH_PAGE };
