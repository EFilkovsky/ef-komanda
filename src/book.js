// Where the book lives, safety copies, and Undo for big changes.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const core = require('./core');
const D = require('./db');
const { state } = core;

const KEEP = 6;
let undo = null;       // { file, label, writes }
let writes = 0;
const bump = () => { writes++; };
const READ = /^(status|strength|.*(Get|All|List|Count|Usage|Overview|Suggest|Stats|Info|Simple|Text|Title|Costs|Preview|Pick|Path)|duplicates|cs(Html|Lookup|Get|Days)|mail(Recipients|Attach|Test|Open|Send)|creditsFlat|ask|about|show.*|open.*|print.*|zoom.*|login.*|recent.*|pref.*|otherApps|exportFile|saveCredits|backupSaveCopy|undo.*|tryRemember|lockNow|lock|unlock|book.*|importPath|csvPick|rollCardText|photoGet)$/;
const isRead = (name) => READ.test(name);

function safeDir() { const d = path.join(state.dir, 'safety copies'); fs.mkdirSync(d, { recursive: true }); return d; }
// Always makes a copy of the whole book first. Needs no backup place.
function snapshot(label) {
  const f = path.join(safeDir(), 'before-' + new Date().toISOString().replace(/[:.]/g, '-') + '.db');
  state.db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  const all = fs.readdirSync(safeDir()).filter((x) => /^before-.*\.db$/.test(x)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) { try { fs.unlinkSync(path.join(safeDir(), old)); } catch { /* in use */ } }
  return f;
}
let lastSmall = 0;
// A single person save only gets a copy if the book is small and it is not part of a rush of saves.
function worthCopy(name) {
  if (name !== 'personSave') return true;
  let big = false; try { big = fs.statSync(state.file).size > 30 * 1024 * 1024; } catch { /* ignore */ }
  const now = Date.now(); const rush = now - lastSmall < 3000; lastSmall = now; return !big && !rush;
}
function offerUndo(file, label) { undo = { file, label, writes }; }
function undoInfo() { return undo && undo.writes === writes && fs.existsSync(undo.file) ? { ok: true, label: undo.label } : { ok: false }; }
function undoDo() {
  const u = undoInfo(); if (!u.ok) return { ok: false, error: 'Something changed after that, so Undo is not safe any more. Open a safety copy from Backups instead.' };
  const file = undo.file;
  try { state.db.pragma('wal_checkpoint(TRUNCATE)'); } catch { /* ignore */ }
  // Same rename-into-place as a restore: never leave the book half written.
  const tmp = state.file + '.undoing';
  fs.copyFileSync(file, tmp);
  state.db.close();
  try {
    for (const x of ['-wal', '-shm']) { try { fs.unlinkSync(state.file + x); } catch { /* none */ } }
    fs.renameSync(tmp, state.file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* none */ }
    const back = D.open(state.dir); state.db = back.db; if (state.dk) core.loadCache();
    return { ok: false, error: 'Undo could not be finished, so nothing was changed. ' + e.message };
  }
  const o = D.open(state.dir); state.db = o.db; if (state.dk) core.loadCache();
  const label = undo.label; undo = null; writes++;
  return { ok: true, label };
}

// Move the book: copy, check the copy, then point every EF app at it. The old file stays.
function moveTo(folder) {
  if (!folder) return { ok: false, error: 'No folder picked.' };
  if (path.resolve(folder) === path.resolve(state.dir)) return { ok: false, error: 'That is where the book already is.' };
  const dest = path.join(folder, 'ef-tools.db');
  if (fs.existsSync(dest)) return { ok: false, error: 'That folder already has an EF book. Pick an empty folder, or use "Use a book from a folder".' };
  try {
    fs.mkdirSync(folder, { recursive: true });
    state.db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    const t = new Database(dest, { readonly: true });
    let a, b;
    try { a = state.db.prepare('SELECT COUNT(*) n FROM people').get().n; b = t.prepare('SELECT COUNT(*) n FROM people').get().n; }
    finally { t.close(); }  // an open handle here would stop the unlink below on Windows
    if (a !== b) { fs.unlinkSync(dest); return { ok: false, error: 'The copy did not match. Nothing was changed.' }; }
    const rem = path.join(state.dir, 'komanda-remember.bin'); if (fs.existsSync(rem)) fs.copyFileSync(rem, path.join(folder, 'komanda-remember.bin'));
    D.pointerWrite(folder);
    return { ok: true, from: state.dir, to: folder, relaunch: true };
  } catch (e) { return { ok: false, error: e.message }; }
}
function useFolder(folder) {
  if (!folder || !fs.existsSync(path.join(folder, 'ef-tools.db'))) return { ok: false, error: 'There is no EF book in that folder.' };
  D.pointerWrite(folder); return { ok: true, to: folder, relaunch: true };
}
module.exports = { worthCopy, snapshot, offerUndo, undoInfo, undoDo, moveTo, useFolder, bump, isRead };
