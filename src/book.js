// Where the book lives, safety copies, and Undo for big changes.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const core = require('./core');
const D = require('./db');
const { state } = core;

const B = require('./backup');
const KEEP = 6;
let undo = null; // { file, label, writes }
let redo = null; // the same, for a change that was just taken back
let copyProblem = ''; // why the last safety copy could not be made, if it could not
let writes = 0;
const bump = () => {
  writes++;
};
// Which API calls only read. A write bumps a counter, and when the counter moves Undo is no
// longer safe to offer. This used to be one long regular expression matched against method
// names, so any new method that happened not to match silently invalidated Undo, and any
// read-only one that did match kept a stale Undo alive. An explicit list cannot drift that way:
// a name missing from it is treated as a write, which is the safe direction.
const READS = new Set([
  'status',
  'strength',
  'about',
  'ask',
  'duplicates',
  'creditsFlat',
  'otherApps',
  'addressSuggest',
  'home',
  'navCounts',
  'medals',
  'medalsCheck',
  'medalsSetOn',
  'geoAll',
  'geoSave',
  'mapStatus',
  'mapTestProxy',
  'placePick',
  'mapRoute',
  'peopleAll',
  'personGet',
  'personUsage',
  'peopleSimple',
  'photoGet',
  'archiveCounts',
  'archivedCount',
  'projectsAll',
  'projectGet',
  'projectCosts',
  'locationsAll',
  'locationGet',
  'listsGet',
  'bookStats',
  'imdbList',
  'imdbText',
  'rollGet',
  'rollText',
  'rollCardText',
  'imdbTitle',
  'csGet',
  'csDays',
  'csHtml',
  'csLookup',
  'csExport',
  'mailRecipients',
  'mailAttach',
  'mailTest',
  'mailOpen',
  'mailSend',
  'profileGet',
  'backupOverview',
  'backupPlaceFiles',
  'restorePreview',
  'backupPick',
  'importPick',
  'importPath',
  'importKind',
  'csvPick',
  'exportFile',
  'saveCredits',
  'savePng',
  'creditsEditor',
  'backupSaveCopy',
  'saveEverything',
  'showFile',
  'showData',
  'openUrl',
  'openApp',
  'printHtml',
  'zoomGet',
  'zoomSet',
  'fullscreen',
  'loginGet',
  'loginSet',
  'recentList',
  'prefGet',
  'prefSet',
  'setTheme',
  'undoInfo',
  'undoDo',
  'redoInfo',
  'redoDo',
  'tryRemember',
  'lock',
  'lockNow',
  'unlock',
  'updateInfo',
  'updateCheck',
  'geocode',
  'projectIcs',
  'settingsExport',
  'settingsImport',
  'quit',
]);
// Deliberately NOT reads, though the old regex counted them as such:
//   recover, changePassword, newRecoveryKey - they rewrite the key wrapping, and an Undo that
//     rolled the whole book file back would quietly undo the new password with it.
//   bookMove, bookUse - they move where the book lives and relaunch the app.
const isRead = (name) => READS.has(name);
// Writes that leave Undo on offer, because Undo and Redo carry what they wrote into the book they
// put back (see carried below). Saving a call sheet is one: a call sheet saves itself as it is
// worked on, and Save PDF saves it first, so a delete just before could not be undone (T-35).
const KEPT = new Set(['csSave', 'csCopy']);
const isKept = (name) => KEPT.has(name);

function safeDir() {
  const d = path.join(state.dir, 'safety copies');
  fs.mkdirSync(d, { recursive: true });
  return d;
}
// The time on this PC's own clock, for a file name: 2026-12-05_15-35-27-070. Safety copies were
// named by world time (UTC), so one made at 3:35 PM was called before-2026-12-05T20-35-27-070Z.
const localStamp = (d = new Date()) => {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
};
// Always makes a copy of the whole book first. Needs no backup place.
function snapshot(label) {
  const f = path.join(safeDir(), 'before-' + localStamp() + '.db');
  state.db.prepare('VACUUM INTO ?').run(f);
  // Undo and Redo each hold on to one of these copies. Tidying away the oldest must never
  // take one of those two, or taking a change back would delete the very file it needs.
  const held = new Set([undo && undo.file, redo && redo.file].filter(Boolean).map((x) => path.basename(x)));
  const all = fs
    .readdirSync(safeDir())
    .filter((x) => /^before-.*\.db$/.test(x) && !held.has(x))
    .sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) {
    try {
      fs.unlinkSync(path.join(safeDir(), old));
    } catch {
      /* in use */
    }
  }
  return f;
}
let lastSmall = 0;
// A small change gets a copy only if the book is small: one person saved, shoot days taken off,
// one pay rate, a change to a project's credits list. A single person save not when it is part of a
// rush of saves either.
const SMALL = new Set([
  'personSave',
  'daysRemoveMany',
  'historyUpdate',
  'contactArchiveUse',
  'contactArchiveDrop',
  'creditSet',
  'creditsReorder',
  'creditsGroupOrder',
]);
function worthCopy(name) {
  if (!SMALL.has(name)) return true;
  let big = false;
  try {
    big = fs.statSync(state.file).size > 30 * 1024 * 1024;
  } catch {
    /* ignore */
  }
  if (name !== 'personSave') return !big;
  const now = Date.now();
  const rush = now - lastSmall < 3000;
  lastSmall = now;
  return !big && !rush;
}
// at: when the copy was made. What a kept write saved after that is carried over.
function offerUndo(file, label, at) {
  undo = { file, label, writes, at };
  redo = null;
}
// The call sheets saved since a copy was made, to be written into the book that Undo or Redo puts
// back. Saving a call sheet is the only thing that writes them with a time; the changes Undo takes
// back only ever delete them, so a sheet with a later time was saved after the change.
function carried(since) {
  if (!since) return [];
  try {
    return state.db.prepare('SELECT production_id, date, data, updated FROM callsheets WHERE updated > ?').all(since);
  } catch {
    return [];
  }
}
function carryIn(sheets) {
  if (!sheets.length) return;
  try {
    const has = state.db.prepare('SELECT 1 FROM productions WHERE id=?');
    const put = state.db.prepare('INSERT OR REPLACE INTO callsheets(production_id,date,data,updated) VALUES(?,?,?,?)');
    state.db.transaction(() => {
      // A sheet of a project the book put back does not have stays out with it.
      for (const c of sheets) if (has.get(c.production_id)) put.run(c.production_id, c.date, c.data, c.updated);
    })();
  } catch {
    /* the book is back either way */
  }
}
// A safety copy that cannot be written means Undo quietly stops working, and until now
// nothing said so: the Undo offer simply never appeared. If the folder is unwritable or the
// disk is full, backups are in trouble too, so it is worth saying out loud.
function noteCopyProblem(e) {
  copyProblem = (e && e.message) || 'The safety copy could not be written.';
}
function clearCopyProblem() {
  copyProblem = '';
}
function undoInfo() {
  if (undo && undo.writes === writes && fs.existsSync(undo.file)) return { ok: true, label: undo.label };
  return copyProblem ? { ok: false, problem: copyProblem } : { ok: false };
}
function redoInfo() {
  return redo && redo.writes === writes && fs.existsSync(redo.file) ? { ok: true, label: redo.label } : { ok: false };
}

// Put the book back to the state held in `target`, and hand back a copy of where we were
// standing first, so the move itself can be taken back. That is what lets Undo and Redo
// pass the book between them instead of Undo being a one-way door.
function swap(target, word) {
  if (B.busy()) return { ok: false, error: `A backup is running right now. Try ${word} again in a moment.` };
  let here = null;
  const hereAt = new Date().toISOString();
  try {
    here = snapshot();
  } catch {
    here = null;
  }
  const sheets = carried(target.at);
  // Settings and saved map look-ups are saved without cancelling Undo, so Undo must not take
  // them back either. Read them now and write them into the book that is swapped in.
  // The same goes for the record of the backups: a backup made after the safety copy (the one a
  // delete makes first, or one on the timer) is a real file in the folder, and Undo took its
  // record back, so Backups showed an older "Last backup" than the newest copy there.
  let keep = [];
  try {
    keep = state.db
      .prepare("SELECT k, v FROM meta WHERE k LIKE 'ui\\_%' ESCAPE '\\' OR k IN ('theme', 'geo_cache', 'backup_status', 'last_backup_fp')")
      .all();
  } catch {
    keep = [];
  }
  if (!fs.existsSync(target.file))
    return {
      ok: false,
      error: `That safety copy is no longer there, so ${word} is not possible. Open a safety copy from Backups instead.`,
    };
  try {
    state.db.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    /* ignore */
  }
  // Same rename-into-place as a restore: never leave the book half written.
  const tmp = state.file + '.undoing';
  fs.copyFileSync(target.file, tmp);
  state.db.close();
  try {
    for (const x of ['-wal', '-shm']) {
      try {
        fs.unlinkSync(state.file + x);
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
    if (state.dk) core.loadCache();
    core.bookSwapped();
    return { ok: false, error: `${word[0].toUpperCase()}${word.slice(1)} could not be finished, so nothing was changed. ` + e.message };
  }
  const o = D.open(state.dir);
  state.db = o.db;
  if (state.dk) core.loadCache();
  core.bookSwapped();
  try {
    const put = state.db.prepare('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)');
    state.db.transaction(() => {
      for (const r of keep) put.run(r.k, r.v);
    })();
  } catch {
    /* the book is back either way */
  }
  carryIn(sheets);
  writes++;
  return { ok: true, label: target.label, here, hereAt };
}
function undoDo() {
  const u = undoInfo();
  if (!u.ok)
    return { ok: false, error: 'Something changed after that, so Undo is not safe any more. Open a safety copy from Backups instead.' };
  const was = undo;
  const r = swap(was, 'undo');
  if (!r.ok) return r;
  undo = null;
  // Where we stood a moment ago becomes what Redo puts back.
  redo = r.here ? { file: r.here, label: was.label, writes, at: r.hereAt } : null;
  return { ok: true, label: r.label };
}
function redoDo() {
  const u = redoInfo();
  if (!u.ok)
    return { ok: false, error: 'Something changed after that, so Redo is not safe any more. Open a safety copy from Backups instead.' };
  const was = redo;
  const r = swap(was, 'redo');
  if (!r.ok) return r;
  redo = null;
  // And the other way round, so the two can be pressed back and forth.
  undo = r.here ? { file: r.here, label: was.label, writes, at: r.hereAt } : null;
  return { ok: true, label: r.label };
}

// Move the book: copy, check the copy, then point every EF app at it. The old file stays.
function moveTo(folder) {
  if (!folder) return { ok: false, error: 'No folder picked.' };
  if (storePrivate(folder)) return { ok: false, error: STORE_PRIVATE_NO };
  if (path.resolve(folder) === path.resolve(state.dir)) return { ok: false, error: 'That is where the book already is.' };
  if (onNetwork(folder)) return { ok: false, error: NETWORK_NO };
  const dest = path.join(folder, 'ef-tools.db');
  if (fs.existsSync(dest))
    return { ok: false, error: 'That folder already has an EF book. Pick an empty folder, or use "Use a book from a folder".' };
  try {
    fs.mkdirSync(folder, { recursive: true });
    state.db.prepare('VACUUM INTO ?').run(dest);
    const t = new Database(dest, { readonly: true });
    let a, b;
    try {
      a = state.db.prepare('SELECT COUNT(*) n FROM people').get().n;
      b = t.prepare('SELECT COUNT(*) n FROM people').get().n;
    } finally {
      t.close();
    } // an open handle here would stop the unlink below on Windows
    if (a !== b) {
      fs.unlinkSync(dest);
      return { ok: false, error: 'The copy did not match. Nothing was changed.' };
    }
    const rem = path.join(state.dir, 'komanda-remember.bin');
    if (fs.existsSync(rem)) fs.copyFileSync(rem, path.join(folder, 'komanda-remember.bin'));
    D.pointerWrite(folder);
    return { ok: true, from: state.dir, to: folder, relaunch: true, sync: syncName(folder) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
// A live SQLite file is not safe on a network share, and a sync folder copies it mid-write.
const onNetwork = (folder) => /^(\\\\|\/\/)/.test(String(folder || ''));
const syncName = (folder) => {
  const m = /(^|[\\/])(OneDrive[^\\/]*|Dropbox|Google Drive|GoogleDrive|iCloudDrive|iCloud Drive|Box Sync|pCloud[^\\/]*)([\\/]|$)/i.exec(
    String(folder || '')
  );
  return m ? m[2] : '';
};
const NETWORK_NO =
  'That folder is on a network share. A book in use is not safe there. Keep the book on this computer and use backups to carry it to another one.';
// Windows gives the Microsoft Store copy its own private copy of anything it writes in AppData,
// so the other EF apps would never see a book kept there. The usual place, C:\Users\<name>\EF
// Tools, is outside AppData, and so is any folder the user is likely to pick.
const STORE_PRIVATE_NO =
  'That folder is inside AppData, which the Microsoft Store version of Komanda keeps private. Pick a folder outside AppData, for example in Documents, so the other EF apps can find your book.';
const under = (f, dir) => f === dir || f.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);
function storePrivate(folder) {
  if (!process.windowsStore) return false;
  const norm = (p) => path.resolve(p).toLowerCase();
  const f = norm(folder);
  if (under(f, norm(D.defaultDir()))) return false;
  const e = process.env;
  const roots = [e.APPDATA, e.LOCALAPPDATA, e.USERPROFILE && path.join(e.USERPROFILE, 'AppData')].filter(Boolean).map(norm);
  return roots.some((r) => under(f, r));
}
function useFolder(folder) {
  const file = folder && path.join(folder, 'ef-tools.db');
  if (!file || !fs.existsSync(file)) return { ok: false, error: 'There is no EF book in that folder.' };
  if (onNetwork(folder)) return { ok: false, error: NETWORK_NO };
  if (storePrivate(folder)) return { ok: false, error: STORE_PRIVATE_NO };
  // Open it before pointing the app at it: a file that is not a book would stop Komanda starting.
  let t = null;
  try {
    t = new Database(file, { readonly: true });
    t.prepare('SELECT COUNT(*) n FROM people').get();
    const need = t.prepare("SELECT v FROM meta WHERE k='needs_layout'").get();
    if (need && Number(need.v) > D.LAYOUT) return { ok: false, error: 'That book was made by a newer EF app. Update EF Komanda first.' };
  } catch {
    return { ok: false, error: 'The file in that folder is not an EF book, or it is damaged.' };
  } finally {
    if (t) {
      try {
        t.close();
      } catch {
        /* already shut */
      }
    }
  }
  D.pointerWrite(folder);
  return { ok: true, to: folder, relaunch: true, sync: syncName(folder) };
}
module.exports = {
  worthCopy,
  snapshot,
  offerUndo,
  noteCopyProblem,
  clearCopyProblem,
  undoInfo,
  undoDo,
  redoInfo,
  redoDo,
  moveTo,
  useFolder,
  storePrivate,
  bump,
  isRead,
  isKept,
};
