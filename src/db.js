// The shared database (ef-tools.db). Changes to the layout only ever ADD things.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const LAYOUT = 1; // this build's layout number
const NEEDS_AT_LEAST = 1; // oldest layout this build can safely open
const APP_VERSION = require('../package.json').version;

// Never the current folder: for an installed copy that can be the program folder.
const defaultDir = () => path.join(process.env.APPDATA || path.join(process.env.HOME || require('os').homedir(), '.config'), 'EF Tools');
// Every EF app reads this small file to learn where the shared book lives.
const pointerFile = () => path.join(defaultDir(), 'location.json');
// No note at all is normal: it means the book is in the usual place. A note that cannot be
// read is not the same thing, and must never be treated as one. Falling back quietly used to
// send Komanda to the default folder and start a brand new empty book, while the real one sat
// untouched wherever it had been moved to, which looks exactly like losing everything.
function pointerRead() {
  let raw;
  try {
    raw = fs.readFileSync(pointerFile(), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return '';
    const err = new Error(
      'Komanda cannot read the note that records where your book is kept (' +
        pointerFile() +
        '). Your book has not been touched. Delete that file to go back to the usual place, or restore it from a backup.'
    );
    err.code = 'POINTER_UNREADABLE';
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  // It has to be a plain object carrying a path. An empty path is meaningful and allowed:
  // that is what gets written when the book sits in the usual place. A missing one is not,
  // and neither is an array, which is an object as far as typeof is concerned.
  const ok = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.path === 'string';
  if (!ok) {
    const err = new Error(
      'The note that records where your book is kept is damaged (' +
        pointerFile() +
        '). Your book has not been touched. Delete that file to go back to the usual place, or restore it from a backup.'
    );
    err.code = 'POINTER_UNREADABLE';
    throw err;
  }
  return parsed.path || '';
}
// Written whole and then moved into place, so losing power halfway cannot leave the note
// half finished, which is what produced the damaged file above.
function pointerWrite(dir) {
  fs.mkdirSync(defaultDir(), { recursive: true });
  const tmp = pointerFile() + '.' + process.pid + '.part';
  fs.writeFileSync(
    tmp,
    JSON.stringify(
      { path: dir || '', note: 'Where the shared EF Tools book lives. Written by EF apps.', saved: new Date().toISOString() },
      null,
      2
    )
  );
  fs.renameSync(tmp, pointerFile());
}
function dataDir(override) {
  if (override) return override;
  const p = pointerRead();
  if (p) {
    if (!fs.existsSync(path.join(p, 'ef-tools.db'))) {
      const e = new Error('Your book was not found at ' + p);
      e.code = 'BOOK_MISSING';
      e.path = p;
      throw e;
    }
    return p;
  }
  return defaultDir();
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS people(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT DEFAULT '', email TEXT DEFAULT '',
  photo BLOB, archived INTEGER DEFAULT 0, change_no INTEGER DEFAULT 1, created TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS jobs(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, dept TEXT DEFAULT '', position TEXT DEFAULT '', sort INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS jobs_p ON jobs(person_id);
CREATE TABLE IF NOT EXISTS productions(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT DEFAULT '', apps TEXT DEFAULT '[]',
  wrangler_link TEXT DEFAULT '', change_no INTEGER DEFAULT 1, created TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS prod_days(
  id TEXT PRIMARY KEY, production_id TEXT NOT NULL, date TEXT NOT NULL, source TEXT DEFAULT 'By hand');
CREATE INDEX IF NOT EXISTS pd_p ON prod_days(production_id);
CREATE TABLE IF NOT EXISTS locations(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT DEFAULT '', city TEXT DEFAULT '', state TEXT DEFAULT '',
  zip TEXT DEFAULT '', type TEXT DEFAULT '', tags TEXT DEFAULT '', notes TEXT DEFAULT '', photo BLOB,
  change_no INTEGER DEFAULT 1, created TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS location_contacts(
  id TEXT PRIMARY KEY, location_id TEXT NOT NULL, person_id TEXT NOT NULL, label TEXT DEFAULT '', note TEXT DEFAULT '', sort INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS lc_l ON location_contacts(location_id);
CREATE INDEX IF NOT EXISTS lc_p ON location_contacts(person_id);
CREATE TABLE IF NOT EXISTS prod_locations(
  id TEXT PRIMARY KEY, production_id TEXT NOT NULL, location_id TEXT NOT NULL, days INTEGER DEFAULT 1);
CREATE INDEX IF NOT EXISTS pl_p ON prod_locations(production_id);
CREATE INDEX IF NOT EXISTS pl_l ON prod_locations(location_id);
CREATE TABLE IF NOT EXISTS history(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, production_id TEXT NOT NULL, job_id TEXT,
  dept TEXT DEFAULT '', position TEXT DEFAULT '', source TEXT DEFAULT 'Entered by hand',
  credit_title TEXT DEFAULT '', include_credit INTEGER DEFAULT 1, credit_group TEXT DEFAULT '', character TEXT DEFAULT '',
  billing INTEGER DEFAULT 0, extra TEXT);
CREATE INDEX IF NOT EXISTS h_p ON history(person_id);
CREATE INDEX IF NOT EXISTS h_pr ON history(production_id);
CREATE TABLE IF NOT EXISTS history_days(
  id TEXT PRIMARY KEY, history_id TEXT NOT NULL, date TEXT NOT NULL, hours REAL DEFAULT 0);
CREATE INDEX IF NOT EXISTS hd_h ON history_days(history_id);
CREATE TABLE IF NOT EXISTS job_map(dept TEXT, position TEXT, imdb TEXT, PRIMARY KEY(dept,position));
CREATE TABLE IF NOT EXISTS not_same(a TEXT, b TEXT, PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS name_answers(name TEXT PRIMARY KEY, production_id TEXT);
CREATE TABLE IF NOT EXISTS callsheets(production_id TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL, updated TEXT, PRIMARY KEY(production_id,date));
-- Phone numbers and emails a card no longer shows: the one a merge did not keep, or what an
-- import could not read as a phone number or an email. Kept so that they can be found again.
CREATE TABLE IF NOT EXISTS contact_archive(
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, note TEXT DEFAULT '', created TEXT);
CREATE INDEX IF NOT EXISTS ca_p ON contact_archive(person_id);
-- Bumped by a trigger whenever anything in the book changes, so backups can tell
-- "nothing happened" from "something happened" without comparing the whole book.
CREATE TABLE IF NOT EXISTS book_rev(id INTEGER PRIMARY KEY CHECK(id=1), n INTEGER NOT NULL DEFAULT 0);
-- Private part: only encrypted blobs. Only EF Komanda can open them.
CREATE TABLE IF NOT EXISTS priv(owner TEXT NOT NULL, kind TEXT NOT NULL, enc BLOB NOT NULL, PRIMARY KEY(owner,kind));
`;

function open(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'ef-tools.db');
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  // Off on purpose. The tables are shared with the other EF apps and declare no references,
  // so every delete in data.js removes its own dependents by hand. Keep the two in step.
  db.pragma('foreign_keys = OFF');
  const has = db.prepare("SELECT name FROM sqlite_master WHERE name='meta'").get();
  if (has) {
    const need = db.prepare("SELECT v FROM meta WHERE k='needs_layout'").get();
    if (need && Number(need.v) > LAYOUT) {
      db.close();
      const e = new Error('APP_TOO_OLD');
      e.code = 'APP_TOO_OLD';
      e.need = Number(need.v);
      throw e;
    }
  }
  db.exec(SCHEMA);
  for (const t of ['productions', 'locations']) {
    if (
      !db
        .prepare(`PRAGMA table_info(${t})`)
        .all()
        .some((c) => c.name === 'archived')
    )
      db.exec(`ALTER TABLE ${t} ADD COLUMN archived INTEGER DEFAULT 0`);
  }
  const pcols = db
    .prepare('PRAGMA table_info(people)')
    .all()
    .map((c) => c.name);
  for (const c of ['first', 'mi', 'last', 'credit_name']) if (!pcols.includes(c)) db.exec(`ALTER TABLE people ADD COLUMN ${c} TEXT`);
  // Fill in first/mi/last for any row that has none. Asked of the rows rather than of the column
  // list, so a run that was cut short, or a row another EF app added, is finished next time.
  {
    const todo = db.prepare("SELECT id,name FROM people WHERE first IS NULL AND last IS NULL AND COALESCE(name,'')<>''").all();
    if (todo.length) {
      const N = require('./names');
      const up = db.prepare('UPDATE people SET first=?, mi=?, last=? WHERE id=?');
      db.transaction(() => {
        for (const r of todo) {
          const n = N.splitName(r.name);
          up.run(n.first || '', n.mi || '', n.last || '', r.id);
        }
      })();
    }
  }
  db.prepare('INSERT OR IGNORE INTO book_rev(id,n) VALUES(1,0)').run();
  revTriggers(db);
  const set = db.prepare('INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)');
  set.run('layout', String(LAYOUT));
  set.run('needs_layout', String(NEEDS_AT_LEAST));
  db.prepare('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)').run('komanda_version', APP_VERSION);
  // keep the higher layout numbers if another app wrote them
  return { db, file, dir };
}

// Every table whose contents are the user's book. Writes here mean a backup is worth taking.
const REV_TABLES = [
  'people',
  'jobs',
  'productions',
  'prod_days',
  'locations',
  'location_contacts',
  'prod_locations',
  'history',
  'history_days',
  'job_map',
  'not_same',
  'name_answers',
  'callsheets',
  'contact_archive',
  'priv',
];
// meta holds settings AND bookkeeping. These keys are written by the app itself, not by the user,
// so a change to one of them must not look like a change to the book.
const REV_SKIP = [
  'komanda_version',
  'layout',
  'needs_layout',
  'last_backup_fp',
  'backup_status',
  'fail_count',
  'fail_until',
  'remember_until',
  'setup_done',
  'theme',
];
function revTriggers(db) {
  const bump = 'BEGIN UPDATE book_rev SET n=n+1 WHERE id=1; END;';
  const sql = [];
  for (const t of REV_TABLES)
    for (const [sfx, ev] of [
      ['i', 'INSERT'],
      ['u', 'UPDATE'],
      ['d', 'DELETE'],
    ])
      sql.push(`CREATE TRIGGER IF NOT EXISTS rev_${t}_${sfx} AFTER ${ev} ON ${t} ${bump}`);
  // meta needs a WHEN clause so the app's own bookkeeping does not count as a change
  const skip = REV_SKIP.map((k) => `'${k}'`).join(',');
  for (const [sfx, ev, row] of [
    ['i', 'INSERT', 'NEW'],
    ['u', 'UPDATE', 'NEW'],
    ['d', 'DELETE', 'OLD'],
  ])
    sql.push(`CREATE TRIGGER IF NOT EXISTS rev_meta_${sfx} AFTER ${ev} ON meta WHEN ${row}.k NOT IN (${skip}) ${bump}`);
  db.exec(sql.join('\n'));
}
const bookRev = (db) => {
  const r = db.prepare('SELECT n FROM book_rev WHERE id=1').get();
  return r ? r.n : 0;
};

const getMeta = (db, k, d = null) => {
  const r = db.prepare('SELECT v FROM meta WHERE k=?').get(k);
  return r ? r.v : d;
};
const setMeta = (db, k, v) => db.prepare('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)').run(k, String(v));
const getJSON = (db, k, d) => {
  const v = getMeta(db, k);
  try {
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
};
const setJSON = (db, k, v) => setMeta(db, k, JSON.stringify(v));

module.exports = { open, bookRev, REV_TABLES, dataDir, defaultDir, pointerWrite, getMeta, setMeta, getJSON, setJSON, LAYOUT, APP_VERSION };
