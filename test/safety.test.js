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
  fs.renameSync = () => {
    const e = new Error('EPERM: operation not permitted');
    e.code = 'EPERM';
    throw e;
  };
  let threw = null;
  try {
    t.B.restoreApply(file, PW, false);
  } catch (e) {
    threw = e;
  }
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
  let writes = 0,
    unlinks = 0,
    reads = 0;
  fs.writeFileSync = (...a) => {
    writes++;
    return real.w(...a);
  };
  fs.unlinkSync = (...a) => {
    unlinks++;
    return real.u(...a);
  };
  fs.readdirSync = (...a) => {
    reads++;
    return real.r(...a);
  };
  try {
    t.B.overview();
    assert.strictEqual(writes, 0, 'no probe file may be written on the startup path');
    assert.strictEqual(unlinks, 0);
    assert.strictEqual(reads, 1, 'one listing per folder, not three');
    const after = reads;
    t.B.overview();
    t.B.overview();
    assert.strictEqual(reads, after, 'repeat calls inside 30s must come from the cache');
  } finally {
    fs.writeFileSync = real.w;
    fs.unlinkSync = real.u;
    fs.readdirSync = real.r;
  }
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
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const CSV = require('../src/csvio');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'csvinj-')), 'out.csv');
  CSV.writeTable(f, 'csv', {
    title: 'People',
    head: ['Name', 'Note'],
    rows: [
      ["=cmd|' /c calc'!A1", 'ok'],
      ['+1-570-555-0101', 'ok'],
      ['-lead', 'ok'],
      ['@SUM(A1:A9)', 'ok'],
      ['Ada Vance', 'plain'],
    ],
  });
  const out = fs.readFileSync(f, 'utf8');
  for (const bad of ['\n=cmd', ',=cmd', '\n+1-570', '\n-lead', '\n@SUM', '"=cmd', '"+1-570', '"-lead', '"@SUM']) {
    assert.ok(!out.includes(bad), `a cell still starts with a formula character: ${bad}`);
  }
  assert.ok(out.includes("'=cmd"), 'the risky cell should be defused with a leading apostrophe');
  assert.ok(out.includes('Ada Vance'), 'ordinary names must be left exactly as they are');
  assert.ok(!out.includes("'Ada Vance"), 'an ordinary name must not gain an apostrophe');
});

test('Redo puts back a change that Undo took away, and the two can pass it back and forth', async () => {
  const t = await seeded();
  const before = (await t.api.peopleAll()).length;
  const id = (await t.api.personSave({ first: 'Rosalind', last: 'Vance' })).id;
  await t.api.personDelete(id);
  const gone = (await t.api.peopleAll()).length;
  assert.strictEqual(gone, before, 'the delete took the person back out');

  assert.strictEqual(t.BK.undoDo().ok, true);
  assert.strictEqual((await t.api.peopleAll()).length, gone + 1, 'Undo brought the person back');
  assert.strictEqual(t.BK.redoInfo().ok, true, 'Redo is offered after an Undo');

  assert.strictEqual(t.BK.redoDo().ok, true);
  assert.strictEqual((await t.api.peopleAll()).length, gone, 'Redo re-applied the delete');
  assert.strictEqual(t.BK.undoInfo().ok, true, 'Undo is offered again after a Redo');

  assert.strictEqual(t.BK.undoDo().ok, true);
  assert.strictEqual((await t.api.peopleAll()).length, gone + 1, 'and back again');
});

test('a fresh change ends the Redo trail, so Redo cannot jump over newer work', async () => {
  const t = await seeded();
  const id = (await t.api.personSave({ first: 'Ida', last: 'Okonkwo' })).id;
  await t.api.personDelete(id);
  assert.strictEqual(t.BK.undoDo().ok, true);
  assert.strictEqual(t.BK.redoInfo().ok, true);

  await t.api.personSave({ first: 'Someone', last: 'Else' });
  assert.strictEqual(t.BK.redoInfo().ok, false, 'Redo is withdrawn once something new happens');
  assert.match(t.BK.redoDo().error, /not safe any more/i);
});

test('tidying safety copies never deletes the one Undo or Redo is holding', async () => {
  const t = await seeded();
  const id = (await t.api.personSave({ first: 'Marguerite', last: 'Delacroix-Oyelaran' })).id;
  await t.api.personDelete(id);
  const held = t.BK.undoInfo();
  assert.strictEqual(held.ok, true);
  // Far more snapshots than the six that are normally kept.
  for (let i = 0; i < 9; i++) t.BK.snapshot();
  assert.strictEqual(t.BK.undoInfo().ok, true, 'the copy Undo needs survived the tidying');
  assert.strictEqual(t.BK.undoDo().ok, true, 'and it still works');
});

test('a damaged backup says so in plain words, and never blames the password', async () => {
  const t = await seeded();
  const bdir = withBackupDir(t);
  await t.B.runNow({ force: true });
  const file = path.join(bdir, komandaFiles(bdir)[0]);
  const good = fs.readFileSync(file);

  // The real thing still opens: the checks below must not have broken the ordinary path.
  assert.ok(t.B.openFile(good, PW, false).plain.length > 0, 'an undamaged backup still opens');

  const MAGIC = good.subarray(0, 11);
  const len = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
  const damaged = {
    'cut off just after the header': Buffer.concat([MAGIC]),
    'only half a length field': Buffer.concat([MAGIC, Buffer.from([0, 0])]),
    'length points past the end': Buffer.concat([MAGIC, len(4096)]),
    'the header is not readable': Buffer.concat([MAGIC, len(5), Buffer.from('xxxxx')]),
    'a nonsense length': Buffer.concat([MAGIC, len(0xffffffff), Buffer.from('{}')]),
    'header but nothing after it': Buffer.concat([MAGIC, len(2), Buffer.from('{}')]),
    'the body has been mangled': Buffer.concat([good.subarray(0, good.length - 40), Buffer.alloc(40, 7)]),
  };
  for (const [what, buf] of Object.entries(damaged)) {
    let msg = '(no error at all)';
    try {
      t.B.openFile(buf, PW, false);
    } catch (e) {
      msg = e.message;
    }
    assert.match(msg, /damaged|not an EF Komanda backup/i, `${what}: got ${JSON.stringify(msg)}`);
    assert.doesNotMatch(msg, /password|recovery key/i, `${what}: a broken file must not be reported as a wrong password`);
    assert.doesNotMatch(msg, /offset|JSON|token|undefined|RangeError/i, `${what}: no raw technical error`);
  }

  // And a genuinely wrong password still says exactly that.
  let pw = '';
  try {
    t.B.openFile(good, 'not the password', false);
  } catch (e) {
    pw = e.message;
  }
  assert.match(pw, /password/i, 'a wrong password is still reported as a wrong password');
});

test('a damaged row in the database does not stop a screen opening', async () => {
  const t = await seeded();
  const pid = (await t.api.projectSave({ name: 'Night Shoot' })).id;

  // Something wrote nonsense where JSON should be: a half-finished write, or a bad import.
  t.D.run("UPDATE productions SET apps='{not json' WHERE id=?", pid);
  const list = await t.api.projectsAll();
  const proj = list.find((p) => p.id === pid);
  assert.ok(proj, 'the project still lists');
  assert.deepStrictEqual(proj.apps, [], 'the unreadable value reads as empty');
  assert.ok(await t.api.projectGet(pid), 'and the project still opens');

  // The same for a saved call sheet.
  const CS = require('../src/callsheet');
  t.D.run('INSERT INTO callsheets(production_id,date,data,updated) VALUES(?,?,?,?)', pid, '2026-07-01', '{broken', Date.now());
  const cs = CS.get(pid, '2026-07-01');
  assert.ok(cs, 'the call sheet still opens');
  assert.strictEqual(cs.saved, false, 'it opens as a fresh one rather than throwing');
});

test('a truncated sealed blob says it is damaged, not something about tag lengths', () => {
  const C = require('../src/crypto');
  const key = C.randomKey();
  const good = C.seal(key, Buffer.from('a real secret'));
  assert.strictEqual(C.open(key, good).toString(), 'a real secret', 'a whole blob still opens');
  // Exactly 28 bytes is an empty value, sealed, and must still open: rejecting it broke
  // every stored setting that happened to be empty.
  const emptySealed = C.seal(key, Buffer.alloc(0));
  assert.strictEqual(emptySealed.length, 28);
  assert.strictEqual(C.open(key, emptySealed).length, 0, 'an empty sealed value is not damage');
  // A BLOB column can return a plain Uint8Array rather than a Buffer, and that is not damage either.
  assert.strictEqual(C.open(key, new Uint8Array(good)).toString(), 'a real secret', 'a Uint8Array opens too');
  for (const bad of [Buffer.alloc(0), Buffer.alloc(12), Buffer.alloc(27), good.subarray(0, 20)]) {
    let msg = '';
    try {
      C.open(key, bad);
    } catch (e) {
      msg = e.message;
    }
    assert.match(msg, /damaged or incomplete/i, `got ${JSON.stringify(msg)}`);
  }
});

test('when a safety copy cannot be written, Undo says why instead of vanishing', async () => {
  const t = await seeded();
  const id = (await t.api.personSave({ first: 'Opal', last: 'Rendell' })).id;

  // The safety copies folder has gone unwritable: a full disk, or a sync tool holding it.
  t.BK.noteCopyProblem(new Error('The safety copies folder could not be written to.'));

  const info = t.BK.undoInfo();
  assert.strictEqual(info.ok, false, 'undo is genuinely not available');
  assert.match(info.problem, /could not be written/i, 'and the reason is carried, not dropped');

  // Once a copy succeeds again, the warning clears rather than nagging for ever.
  t.BK.clearCopyProblem();
  assert.strictEqual(t.BK.undoInfo().problem, undefined);
  assert.ok(id);
});
