// The ways EF Komanda can lose or damage a user's book.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { PW, seeded, withBackupDir, komandaFiles } = require('./helpers');

test('a restore that fails part way leaves the book intact and the app working', async () => {
  const t = await seeded();
  const bdir = withBackupDir(t);
  await t.B.runNow({ force: true });
  const file = path.join(bdir, komandaFiles(bdir)[0]);
  await t.api.personSave({ first: 'Must', last: 'Survive' });
  const before = t.D.q('SELECT COUNT(*) c FROM people')[0].c;

  const real = fs.renameSync;
  fs.renameSync = () => { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e; };
  let threw = null;
  try { t.B.restoreApply(file, PW, false); } catch (e) { threw = e; }
  fs.renameSync = real;

  assert.ok(threw, 'a failed restore must report an error, not pretend it worked');
  assert.match(threw.message, /nothing was changed/i);
  assert.ok(fs.existsSync(t.core.state.file), 'the book must still exist');
  assert.ok(!fs.existsSync(t.core.state.file + '.restoring'), 'the temp file must be cleaned up');
  assert.strictEqual(t.D.q('SELECT COUNT(*) c FROM people')[0].c, before, 'nothing may be lost');
  assert.ok((await t.api.personSave({ first: 'Still', last: 'Writable' })).id, 'the database must be reopened');
});

test('a restore that succeeds rolls the book back and keeps a safety copy', async () => {
  const t = await seeded();
  const bdir = withBackupDir(t);
  await t.B.runNow({ force: true });
  const file = path.join(bdir, komandaFiles(bdir)[0]);
  const before = t.D.q('SELECT COUNT(*) c FROM people')[0].c;
  await t.api.personSave({ first: 'Added', last: 'Later' });

  const r = t.B.restoreApply(file, PW, false);
  assert.ok(r.ok);
  assert.strictEqual(t.D.q('SELECT COUNT(*) c FROM people')[0].c, before);
  assert.ok(fs.existsSync(r.safety), 'the pre-restore book must be kept');
  assert.strictEqual((await t.api.status()).unlocked, true, 'still unlocked afterwards');
});

test('three backups started at once produce one file, not three', async () => {
  const t = await seeded();
  const bdir = withBackupDir(t);
  const [a, b, c] = await Promise.all([t.B.runNow({ force: true }), t.B.runNow({ force: true }), t.B.runNow({ force: true })]);
  assert.strictEqual(komandaFiles(bdir).length, 1);
  assert.strictEqual(fs.readdirSync(bdir).filter((f) => f.includes('.part')).length, 0, 'no leftover .part files');
  assert.ok(a === b && b === c, 'later callers join the run already going');
  assert.strictEqual(t.B.busy(), false);
});

test('Undo is refused while a backup is running, and still works afterwards', async () => {
  const t = await seeded();
  withBackupDir(t);
  const victim = (await t.api.personSave({ first: 'Doomed', last: 'Person' })).id;
  await t.api.personDelete(victim);
  assert.strictEqual((await t.api.undoInfo()).ok, true);

  const running = t.B.runNow({ force: true });
  const during = t.BK.undoDo();
  await running;
  assert.strictEqual(during.ok, false);
  assert.match(during.error, /backup is running/i);

  assert.strictEqual(t.BK.undoDo().ok, true, 'the same Undo works once the backup finishes');
  assert.strictEqual(t.D.q("SELECT COUNT(*) c FROM people WHERE first='Doomed'")[0].c, 1);
});

test('checking the backup folders writes nothing and lists each folder once', async () => {
  const t = await seeded();
  withBackupDir(t);
  await t.B.runNow({ force: true });
  t.B.forgetOverview();

  const real = { w: fs.writeFileSync, u: fs.unlinkSync, r: fs.readdirSync };
  let writes = 0, unlinks = 0, reads = 0;
  fs.writeFileSync = (...a) => { writes++; return real.w(...a); };
  fs.unlinkSync = (...a) => { unlinks++; return real.u(...a); };
  fs.readdirSync = (...a) => { reads++; return real.r(...a); };
  try {
    t.B.overview();
    assert.strictEqual(writes, 0, 'no probe file may be written on the startup path');
    assert.strictEqual(unlinks, 0);
    assert.strictEqual(reads, 1, 'one listing per folder, not three');
    const after = reads;
    t.B.overview(); t.B.overview();
    assert.strictEqual(reads, after, 'repeat calls inside 30s must come from the cache');
  } finally { fs.writeFileSync = real.w; fs.unlinkSync = real.u; fs.readdirSync = real.r; }
});

test('an unreachable backup folder is still reported as unreachable', async () => {
  const t = await seeded();
  withBackupDir(t);
  t.B.placeAdd('Dead', path.join(t.dir, 'no-such-drive'));
  t.B.forgetOverview();
  const dead = t.B.overview().places.find((p) => p.name === 'Dead');
  assert.strictEqual(dead.reachable, false);
  assert.match(dead.text, /not reachable/i);
});

test('a name that is not in the read list counts as a write', async () => {
  const t = await seeded();
  assert.ok(t.BK.isRead('peopleAll') && t.BK.isRead('csGet'));
  assert.ok(!t.BK.isRead('personSave') && !t.BK.isRead('csSave'));
  assert.ok(!t.BK.isRead('someMethodAddedLater'), 'the safe default is to treat it as a write');
  assert.ok(!t.BK.isRead('recover'), 'recover rewrites the key wrapping, so Undo must not survive it');
});

// A name is data, not a command. Spreadsheets disagree unless you stop them.
test('a crew name that looks like a formula cannot run when the sheet is opened', () => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
  const CSV = require('../src/csvio');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'csvinj-')), 'out.csv');
  CSV.writeTable(f, 'csv', { title: 'People', head: ['Name', 'Note'], rows: [
    ['=cmd|\' /c calc\'!A1', 'ok'],
    ['+1-570-555-0101', 'ok'],
    ['-lead', 'ok'],
    ['@SUM(A1:A9)', 'ok'],
    ['Ada Vance', 'plain'],
  ] });
  const out = fs.readFileSync(f, 'utf8');
  for (const bad of ['\n=cmd', ',=cmd', '\n+1-570', '\n-lead', '\n@SUM', '"=cmd', '"+1-570', '"-lead', '"@SUM']) {
    assert.ok(!out.includes(bad), `a cell still starts with a formula character: ${bad}`);
  }
  assert.ok(out.includes("'=cmd"), 'the risky cell should be defused with a leading apostrophe');
  assert.ok(out.includes('Ada Vance'), 'ordinary names must be left exactly as they are');
  assert.ok(!out.includes("'Ada Vance"), 'an ordinary name must not gain an apostrophe');
});
