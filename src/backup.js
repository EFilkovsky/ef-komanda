// Backups: locked .komanda files written to folders. Writing needs only the public key.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const Database = require('better-sqlite3');
const C = require('./crypto');
const D = require('./db');
const core = require('./core');
const { state, DAY } = core;

const MAGIC = Buffer.from('EFKOMANDA1\n');
const NAME_RE = /^Komanda_Backup_(\d{4})-(\d{2})-(\d{2})_(\d{4})\.komanda$/;
const places = () => D.getJSON(state.db, 'backup_places', []);
const savePlaces = (p) => D.setJSON(state.db, 'backup_places', p);
const schedule = () => D.getJSON(state.db, 'backup_schedule', { freq: 'daily', time: '21:00', onClose: true });
const statusMap = () => D.getJSON(state.db, 'backup_status', {});

function fingerprint() {
  const db = state.db;
  const parts = [];
  // Every table the rev triggers watch.
  for (const t of D.REV_TABLES) parts.push(t + ':' + db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c);
  for (const t of ['people', 'productions', 'locations'])
    parts.push(t + 'c:' + db.prepare(`SELECT COALESCE(SUM(change_no),0) s FROM ${t}`).get().s);
  parts.push('priv:' + db.prepare('SELECT COALESCE(SUM(length(enc)),0) s FROM priv').get().s);
  // The counter above all: a trigger bumps it on every write, so edits that leave the row
  // counts alone (a reworded call sheet, a credit title, an hours change) still show up here.
  parts.push('rev:' + D.bookRev(db));
  return C.sha256(Buffer.from(parts.join('|')));
}

// The snapshot is an unencrypted copy of the whole book. It must never be left in %TEMP%.
async function snapshot() {
  const tmp = path.join(os.tmpdir(), 'komanda-snap-' + process.pid + '-' + Date.now() + '.db');
  try {
    await state.db.backup(tmp);
    return fs.readFileSync(tmp);
  } finally {
    for (const x of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(tmp + x);
      } catch {
        /* none */
      }
    }
  }
}

// A crash between writing one of those and deleting it leaves the book sitting in %TEMP% in the
// clear. Clear anything we left behind on a previous run.
function sweepTemp() {
  const dir = os.tmpdir();
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!/^komanda-(snap|prev|pdf|print|mail)-/.test(f)) continue;
      const full = path.join(dir, f);
      // komanda-mail-* is a folder holding a call sheet with names and phone numbers.
      try {
        if (Date.now() - fs.statSync(full).mtimeMs > 36e5) fs.rmSync(full, { recursive: true, force: true });
      } catch {
        /* in use */
      }
    }
  } catch {
    /* no temp dir */
  }
}

function buildFile(plain) {
  const pub = D.getMeta(state.db, 'backup_pub');
  if (!pub) throw new Error('Make a password first so backups can be locked.');
  const fileKey = C.randomKey();
  const header = {
    v: 1,
    created: new Date().toISOString(),
    layout: D.LAYOUT,
    app: D.APP_VERSION,
    wrap_pw: D.getJSON(state.db, 'wrap_pw'),
    wrap_rk: D.getJSON(state.db, 'wrap_rk'),
    backup_priv: D.getMeta(state.db, 'backup_priv'),
    key: C.b64(C.rsaSeal(pub, fileKey)),
    sha: C.sha256(plain),
  };
  const hb = Buffer.from(JSON.stringify(header));
  const len = Buffer.alloc(4);
  len.writeUInt32BE(hb.length);
  return { buf: Buffer.concat([MAGIC, len, hb, C.seal(fileKey, plain)]), header };
}
// Someone reaching for a backup has usually already lost something, so a half-copied or
// truncated file has to say so in those words. It used to hand over whatever Node threw:
// an offset-out-of-range, a JSON syntax error, or worst of all "that password does not
// open this backup", which sent people off retyping a password that was never the problem.
const DAMAGED = () => new Error('This backup file is damaged and cannot be opened. Try another copy, or an older backup.');
const HEADER_MAX = 1 << 20; // a header is a few hundred bytes; a megabyte is already absurd

function parseFile(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < MAGIC.length + 4) throw new Error('This is not an EF Komanda backup.');
  if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('This is not an EF Komanda backup.');
  const n = buf.readUInt32BE(MAGIC.length);
  // The length is read from the file itself, so it cannot be taken on trust.
  if (n <= 0 || n > HEADER_MAX || buf.length < MAGIC.length + 4 + n) throw DAMAGED();
  const hb = buf.subarray(MAGIC.length + 4, MAGIC.length + 4 + n);
  let header;
  try {
    header = JSON.parse(hb.toString());
  } catch {
    throw DAMAGED();
  }
  if (!header || typeof header !== 'object') throw DAMAGED();
  return { header, body: buf.subarray(MAGIC.length + 4 + n) };
}
function openFile(buf, secret, isRecovery) {
  const { header, body } = parseFile(buf);
  // Check the parts are there before trying the secret, so a missing one is reported as
  // damage rather than as a wrong password.
  const wrap = isRecovery ? header.wrap_rk : header.wrap_pw;
  if (!wrap || !header.backup_priv || !header.key || !header.sha || !body.length) throw DAMAGED();
  let dk;
  try {
    dk = isRecovery ? C.unwrapKey(header.wrap_rk, C.cleanKey(secret)) : C.unwrapKey(header.wrap_pw, secret);
  } catch {
    const e = new Error(isRecovery ? 'That recovery key does not open this backup.' : 'That password does not open this backup.');
    e.code = 'BAD_SECRET';
    throw e;
  }
  // Past this point the password was right, so anything that fails is the file itself.
  let plain;
  try {
    const priv = C.open(dk, C.unb64(header.backup_priv)).toString();
    const fileKey = C.rsaOpen(priv, C.unb64(header.key));
    plain = C.open(fileKey, body);
  } catch {
    throw DAMAGED();
  }
  if (C.sha256(plain) !== header.sha) throw DAMAGED();
  return { plain, header, dk };
}

// sha256 of a file, read a megabyte at a time.
function hashFile(file) {
  const h = require('crypto').createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const b = Buffer.alloc(1 << 20);
  try {
    for (;;) {
      const n = fs.readSync(fd, b, 0, b.length, null);
      if (!n) break;
      h.update(b.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function listIn(dir) {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => NAME_RE.test(f))
      .map((f) => {
        const m = f.match(NAME_RE);
        const st = fs.statSync(path.join(dir, f));
        return {
          file: f,
          full: path.join(dir, f),
          size: st.size,
          date: new Date(+m[1], +m[2] - 1, +m[3], +m[4].slice(0, 2), +m[4].slice(2)).toISOString(),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}
// Which book a backup file was made from. Every book has its own backup key, made with its
// password and sealed into the header of each of its files, so the header names the book. Only
// the header is read. A file that cannot be read this way gives null.
function bookOf(full) {
  let fd = null;
  try {
    fd = fs.openSync(full, 'r');
    const head = Buffer.alloc(MAGIC.length + 4);
    if (fs.readSync(fd, head, 0, head.length, 0) < head.length || !head.subarray(0, MAGIC.length).equals(MAGIC)) return null;
    const n = head.readUInt32BE(MAGIC.length);
    if (n <= 0 || n > HEADER_MAX) return null;
    const hb = Buffer.alloc(n);
    if (fs.readSync(fd, hb, 0, n, head.length) < n) return null;
    const header = JSON.parse(hb.toString());
    return header && typeof header.backup_priv === 'string' ? header.backup_priv : null;
  } catch {
    return null;
  } finally {
    if (fd !== null)
      try {
        fs.closeSync(fd);
      } catch {
        /* already closed */
      }
  }
}
// Several books can back up into one folder: Komanda suggests Documents\EF Tools Backups to every
// book, so a test book or a second book on the same PC lands there too. The newest 10 and one a
// month are counted among this book's own copies only. A copy of another book, or a file that
// cannot be read, is never deleted.
function prune(dir) {
  const mine = D.getMeta(state.db, 'backup_priv');
  if (!mine) return;
  const all = listIn(dir).filter((f) => bookOf(f.full) === mine);
  const keep = new Set(all.slice(0, 10).map((x) => x.file));
  const months = new Set();
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 12);
  for (const f of [...all].reverse()) {
    const m = f.date.slice(0, 7);
    if (!months.has(m) && new Date(f.date) >= cutoff) {
      months.add(m);
      keep.add(f.file);
    }
  }
  for (const f of all)
    if (!keep.has(f.file)) {
      try {
        fs.unlinkSync(f.full);
      } catch {
        /* skip */
      }
    }
}

function testPlace(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, 'Komanda_test_' + Date.now() + '.tmp');
    fs.writeFileSync(f, 'ok');
    fs.unlinkSync(f);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'Komanda cannot save there. ' + (e.code === 'ENOENT' ? 'The folder is not reachable.' : e.message) };
  }
}

// One backup at a time. The auto-backup on load, the "Back up now" button and the backup on
// close can all fire together; two runs share a minute-stamped file name, both write <name>.part
// into the same folder, and the second status write throws away the first one's results.
// A later caller joins the run already going instead of starting a second one.
let running = null;
function runNow(opts = {}) {
  if (running) return running;
  running = doRun(opts).finally(() => {
    running = null;
  });
  return running;
}
// True while a backup is in flight. Restore and Undo close the database, which would pull the
// connection out from under a run that is already past its first await.
const busy = () => !!running;

async function doRun({ force = true, reason = 'now' } = {}) {
  const pl = places();
  const st = statusMap();
  // noPlace: nothing went wrong; there is nowhere to put a backup yet (R015, for the log's words).
  if (!pl.length) return { ok: false, noPlace: true, error: 'Add a backup location first.' };
  const fp = fingerprint();
  if (!force && D.getMeta(state.db, 'last_backup_fp') === fp && pl.every((p) => (st[p.id] || {}).ok))
    return { ok: true, skipped: true, message: 'Nothing changed.' };
  const plain = await snapshot();
  const { buf } = buildFile(plain);
  const want = C.sha256(buf);
  const name = `Komanda_Backup_${stamp()}.komanda`;
  const results = [];
  for (const p of pl) {
    let tmp = null;
    try {
      fs.mkdirSync(p.path, { recursive: true });
      tmp = path.join(p.path, `${name}.${process.pid}.part`);
      fs.writeFileSync(tmp, buf);
      // Hash the file back in chunks. Reading it whole meant a third full copy of the book in
      // memory at once, and photos live in the database, so a big book is hundreds of megabytes.
      if (hashFile(tmp) !== want) throw new Error('The copy did not match.');
      fs.renameSync(tmp, path.join(p.path, name));
      prune(p.path);
      st[p.id] = { ok: true, ts: new Date().toISOString(), file: name, misses: 0 };
      results.push({ id: p.id, ok: true });
    } catch (e) {
      if (tmp) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* never written */
        }
      }
      const prev = st[p.id] || {};
      st[p.id] = { ...prev, ok: false, error: e.message, lastTry: new Date().toISOString(), misses: (prev.misses || 0) + 1 };
      results.push({ id: p.id, ok: false, error: e.message });
    }
  }
  D.setJSON(state.db, 'backup_status', st);
  forgetOverview();
  if (results.some((r) => r.ok)) D.setMeta(state.db, 'last_backup_fp', fp);
  return { ok: results.some((r) => r.ok), results, reason };
}

// Can we write here? Asking the folder is enough; the old code created and deleted a probe file
// on every call, which against a sleeping USB drive or an unreachable share blocks the whole
// main process for as long as the operating system takes to give up.
function reachable(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// The sidebar asks for this while the app is starting, so it has to be cheap. Each place used to
// cost two directory listings, two stats and a probe write; on a dead network drive that is
// seconds of a frozen window before anything is on screen. Hold the answer briefly instead.
let overviewCache = null;
function overview({ fresh = false } = {}) {
  if (!fresh && overviewCache && Date.now() - overviewCache.at < 30000) return overviewCache.v;
  const st = statusMap();
  const now = Date.now();
  const v = {
    places: places().map((p) => {
      const s = st[p.id] || {};
      const files = listIn(p.path);
      const last = files[0];
      const ts = s.ts || (last && last.date);
      const age = ts ? (now - new Date(ts).getTime()) / DAY : null;
      const reach = reachable(p.path);
      let color = 'green',
        text = ts ? 'Saved in the folder ' + new Date(ts).toLocaleString() : 'No backup yet';
      if (!reach) {
        color = age != null && age > 30 ? 'red' : 'amber';
        text = 'Not reachable.' + (ts ? ' Last good copy ' + Math.floor(age) + ' days ago.' : '');
      } else if (age != null && age > 30) color = 'red';
      else if (age != null && age > 7) color = 'amber';
      if (s.misses >= 2) text += ' Two or more backups were missed.';
      // Only this book's own copies, the ones "the newest 10 and one a month" keeps. A copy of
      // another book in the same folder is never pruned, so counting it made the line disagree (R010).
      const mine = D.getMeta(state.db, 'backup_priv');
      const count = mine ? files.filter((f) => bookOf(f.full) === mine).length : files.length;
      return { ...p, color, text, reachable: reach, last: ts, count };
    }),
    schedule: schedule(),
    hasKey: !!D.getMeta(state.db, 'backup_pub'),
    lastAny:
      Object.values(st)
        .map((x) => x.ts)
        .filter(Boolean)
        .sort()
        .pop() || null,
  };
  overviewCache = { at: Date.now(), v };
  return v;
}
const forgetOverview = () => {
  overviewCache = null;
};
function placeAdd(name, dir) {
  const pl = places();
  const id = C.uuid();
  pl.push({ id, name: name || path.basename(dir) || 'Backup location', path: dir });
  forgetOverview();
  savePlaces(pl);
  return { ok: true, id };
}
function placeChange(id, patch) {
  forgetOverview();
  savePlaces(places().map((p) => (p.id === id ? { ...p, ...patch } : p)));
  return { ok: true };
}
// Documents is often redirected to OneDrive or a network home folder. Building the path by hand
// from USERPROFILE then creates a second Documents folder the user never sees, so ask Electron
// (through the injected ui) where it actually is and only fall back to guessing.
const defaultDir = () => {
  const d = state.platform && state.platform.documentsDir && state.platform.documentsDir();
  return path.join(d || path.join(process.env.USERPROFILE || os.homedir(), 'Documents'), 'EF Tools Backups');
};
function placeDefault() {
  const dir = defaultDir();
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    return { ok: false, error: 'Could not make the folder ' + dir + '. ' + e.message };
  }
  const have = places().find((p) => p.path.toLowerCase() === dir.toLowerCase());
  if (have) return { ok: true, id: have.id, existed: true };
  return placeAdd('EF Tools Backups', dir);
}
function placeRemove(id) {
  forgetOverview();
  savePlaces(places().filter((p) => p.id !== id));
  return { ok: true };
}
async function scheduleSet(s) {
  D.setJSON(state.db, 'backup_schedule', s);
  return { ok: true, ...(await registerTask(s)) };
}

// Windows Task Scheduler task so backups run with Komanda closed. Runs as the user, no admin.
// Always returns a promise. It used to return a bare object on one path and a promise on the
// other, and the caller spread the result, which quietly produced {} and threw away every error.
function registerTask(s) {
  const sch = s || schedule();
  if (process.platform !== 'win32' || !state.platform.exePath) return Promise.resolve({ task: 'skipped' });
  // The time comes from the Settings screen. execFile passes arguments as a list and never
  // opens a shell, so there is nothing to inject, but a malformed time makes schtasks fail
  // with something unreadable. Check it here and fall back to the default instead.
  const when = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(sch.time || '')) ? sch.time : '21:00';
  const args = [
    '/Create',
    '/F',
    '/TN',
    'EF Komanda Backup',
    '/TR',
    `"${state.platform.exePath}" --backup`,
    '/SC',
    sch.freq === 'weekly' ? 'WEEKLY' : 'DAILY',
    '/ST',
    when,
  ];
  if (sch.freq === 'weekly') args.push('/D', 'SUN');
  args.push('/RL', 'LIMITED');
  // Both calls carry a timeout. Without one, a blocked or hung PowerShell never calls back, the
  // promise never settles, and the Settings screen waits on it for ever.
  const sys32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  return new Promise((res) =>
    execFile(path.join(sys32, 'schtasks.exe'), args, { windowsHide: true, timeout: 15000 }, (err) => {
      // StartWhenAvailable: run at next sign-in if missed
      if (!err)
        execFile(
          path.join(sys32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
          [
            '-NoProfile',
            '-Command',
            "$t=Get-ScheduledTask -TaskName 'EF Komanda Backup'; $t.Settings.StartWhenAvailable=$true; Set-ScheduledTask -InputObject $t | Out-Null",
          ],
          { windowsHide: true, timeout: 15000 },
          () => res({ task: 'ok' })
        );
      else res({ task: 'error', taskError: String(err.message).slice(0, 200) });
    })
  );
}

function restorePreview(file, secret, isRecovery) {
  const buf = fs.readFileSync(file);
  const { plain, header } = openFile(buf, secret, isRecovery);
  const tmp = path.join(os.tmpdir(), 'komanda-prev-' + process.pid + '-' + Date.now() + '.db');
  fs.writeFileSync(tmp, plain);
  // If opening or querying the copy throws, the close and the delete used to be skipped and the
  // book was left unencrypted in %TEMP%.
  let db = null;
  try {
    db = new Database(tmp, { readonly: true });
    const n = (t) => db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
    const out = {
      people: n('people'),
      projects: n('productions'),
      locations: n('locations'),
      created: header.created,
      layout: header.layout,
    };
    out.credits = db.prepare("SELECT COUNT(*) c FROM priv WHERE kind='credits'").get().c;
    return out;
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        /* already shut */
      }
    }
    for (const x of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(tmp + x);
      } catch {
        /* none */
      }
    }
  }
}
// The layout a book needs, read from a decrypted copy that is deleted again straight away.
function neededLayout(plain) {
  const tmp = path.join(os.tmpdir(), 'komanda-prev-' + process.pid + '-' + Date.now() + '.db');
  fs.writeFileSync(tmp, plain);
  let db = null;
  try {
    db = new Database(tmp, { readonly: true });
    const r = db.prepare("SELECT v FROM meta WHERE k='needs_layout'").get();
    return r ? Number(r.v) : 0;
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        /* already shut */
      }
    }
    for (const x of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(tmp + x);
      } catch {
        /* none */
      }
    }
  }
}
function restoreApply(file, secret, isRecovery) {
  if (busy()) throw new Error('A backup is running right now. Try again in a moment.');
  const buf = fs.readFileSync(file);
  const { plain, dk } = openFile(buf, secret, isRecovery);
  // Before anything is swapped: a backup this build cannot open must not replace a book it can.
  if (neededLayout(plain) > D.LAYOUT)
    throw new Error('This backup was made by a newer EF Komanda. Update the app, then restore it. Nothing was changed.');
  const safeDir = path.join(state.dir, 'safety copies');
  fs.mkdirSync(safeDir, { recursive: true });
  const safe = path.join(safeDir, 'before-restore-' + stamp() + '.db');
  state.db.pragma('wal_checkpoint(TRUNCATE)');
  fs.copyFileSync(state.file, safe);
  // Write the restored book beside the old one, then swap it in with a rename. A rename on one
  // volume either happens or does not; writing over the live file leaves no book at all if the
  // write dies part way through, which on Windows it can (antivirus, OneDrive, a dropped share).
  const tmp = state.file + '.restoring';
  fs.writeFileSync(tmp, plain);
  state.db.close();
  try {
    for (const ext of ['-wal', '-shm']) {
      try {
        fs.unlinkSync(state.file + ext);
      } catch {
        /* none */
      }
    }
    fs.renameSync(tmp, state.file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* none */
    }
    const back = D.open(state.dir);
    state.db = back.db;
    core.loadCache();
    core.bookSwapped(); // the old book is still there
    throw new Error('The restore could not be finished, so nothing was changed. ' + e.message);
  }
  const o = D.open(state.dir);
  state.db = o.db;
  state.dk = dk;
  core.loadCache();
  core.bookSwapped();
  return { ok: true, safety: safe };
}

function saveCopy(dest) {
  return snapshot().then((plain) => {
    fs.writeFileSync(dest, buildFile(plain).buf);
    return { ok: true };
  });
}

module.exports = {
  sweepTemp,
  defaultDir,
  placeDefault,
  places,
  runNow,
  busy,
  overview,
  forgetOverview,
  placeAdd,
  placeChange,
  placeRemove,
  schedule,
  scheduleSet,
  testPlace,
  listIn,
  restorePreview,
  restoreApply,
  saveCopy,
  openFile,
  fingerprint,
};
