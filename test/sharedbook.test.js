// The shared EF Tools book (ef-tools.db) used by several EF apps at once, each its own process.
// These are the results kept with the Microsoft Store submission, so
// with SHAREDBOOK_REPORT=<file> they are also written to a file, and SHAREDBOOK_SCALE=<n>
// multiplies the amount of work (the Store workflow runs it at 10x on Windows).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');

const WORKER = path.join(__dirname, 'sharedbook-worker.js');
const SCALE = Math.max(1, Number(process.env.SHAREDBOOK_SCALE) || 1);
const report = [];
const note = (t, line) => {
  report.push(line);
  t.diagnostic(line);
};

function freshDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-shared-'));
  // The book as Komanda first makes it, plus the one production every app will fight over.
  const { db } = require('../src/db').open(dir);
  db.prepare("INSERT INTO productions(id,name,change_no,created) VALUES('shared-prod','Night Train',1,?)").run(new Date().toISOString());
  db.close();
  return dir;
}

function run(role, dir, n, startAt, onLine) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [WORKER, role, dir, String(n), String(startAt)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '',
      err = '';
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (onLine) onLine(line, p);
        if (line.startsWith('{')) p.result = JSON.parse(line);
      }
    });
    p.stderr.on('data', (d) => (err += d));
    p.on('exit', (code, signal) =>
      code === 0 || signal ? resolve({ code, signal, result: p.result, err }) : reject(new Error(role + ' failed: ' + err))
    );
    p.on('error', reject);
  });
}

function check(dir) {
  const db = new Database(path.join(dir, 'ef-tools.db'));
  try {
    return {
      integrity: db.pragma('integrity_check', { simple: true }),
      people: db.prepare('SELECT COUNT(*) n FROM people').get().n,
      jobs: db.prepare('SELECT COUNT(*) n FROM jobs').get().n,
      orphans:
        db.prepare('SELECT COUNT(*) n FROM people p WHERE NOT EXISTS (SELECT 1 FROM jobs j WHERE j.person_id=p.id)').get().n +
        db.prepare('SELECT COUNT(*) n FROM jobs j WHERE NOT EXISTS (SELECT 1 FROM people p WHERE p.id=j.person_id)').get().n,
      changeNo: db.prepare("SELECT change_no FROM productions WHERE id='shared-prod'").get().change_no,
      byRole: db.prepare("SELECT substr(id,1,instr(id,'-')-1) role, COUNT(*) n FROM people GROUP BY 1").all(),
    };
  } finally {
    db.close();
  }
}

test('two EF apps writing the shared book at the same time: nothing lost, nothing damaged', { timeout: 600000 }, async (t) => {
  const dir = freshDir();
  const n = 300 * SCALE;
  const startAt = Date.now() + 1500;
  const t0 = Date.now();
  const runs = await Promise.all([
    run('komanda', dir, n, startAt),
    run('wrangler', dir, n, startAt),
    run('wrangler', dir, n, startAt),
    run('reader', dir, n, startAt),
  ]);
  const ms = Date.now() - t0 - 1500;
  const r = runs.map((x) => x.result);
  const c = check(dir);
  const writers = r.filter((x) => x.role !== 'reader');
  const wins = writers.reduce((a, x) => a + x.casWins, 0);
  const lost = writers.reduce((a, x) => a + x.casLost, 0);

  note(
    t,
    `Concurrent run: 1 Komanda process + 2 independent writer processes (EF Wrangler rules) + 1 reader, ${n} saves each, ${ms} ms, ${os.platform()} ${os.release()}, Node ${process.version}, SQLite ${new Database(':memory:').prepare('select sqlite_version() v').get().v}`
  );
  note(t, `  integrity_check: ${c.integrity}`);
  note(t, `  people rows: ${c.people} (expected ${n * 3}), job rows: ${c.jobs} (expected ${n * 3}), half-saved records: ${c.orphans}`);
  note(
    t,
    `  shared production change number: ${c.changeNo} (expected 1 + ${wins} successful saves); ${lost} saves correctly refused because another app saved first`
  );
  note(
    t,
    `  reader looks: ${r.find((x) => x.role === 'reader').reads}, looks that saw data shift mid-look: ${r.find((x) => x.role === 'reader').unstable}`
  );
  note(
    t,
    `  busy retries: ${r.reduce((a, x) => a + x.busy, 0)}, journal checkpoints by Komanda during the run: ${r.find((x) => x.role === 'komanda').checkpoints}`
  );

  assert.strictEqual(c.integrity, 'ok');
  assert.strictEqual(c.people, n * 3);
  assert.strictEqual(c.jobs, n * 3);
  assert.strictEqual(c.orphans, 0);
  assert.strictEqual(c.changeNo, 1 + wins, 'no save was silently overwritten');
  assert.strictEqual(wins + lost, n * 3);
  assert.strictEqual(r.find((x) => x.role === 'reader').unstable, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an EF app killed in the middle of saving does not damage the shared book', { timeout: 600000 }, async (t) => {
  const dir = freshDir();
  const n = 100000; // more than it will ever finish
  const startAt = Date.now() + 1000;
  let commits = 0;
  const killAfter = 200 * SCALE;
  const runs = await Promise.all([
    run('crasher', dir, n, startAt, (line, p) => {
      if (line.startsWith('commit ') && ++commits === killAfter) p.kill('SIGKILL');
    }),
    run('komanda', dir, 150 * SCALE, startAt),
  ]);
  const c = check(dir);
  const crasherRows = (c.byRole.find((x) => x.role === 'crasher') || {}).n || 0;
  note(
    t,
    `Crash run: an independent writer was force-killed (${runs[0].signal || 'exit ' + runs[0].code}) after ${killAfter} saves while Komanda kept saving`
  );
  note(
    t,
    `  integrity_check: ${c.integrity}, half-saved records: ${c.orphans}, killed app's saved rows kept: ${crasherRows} (at least ${killAfter}), Komanda rows: ${(c.byRole.find((x) => x.role === 'komanda') || {}).n}`
  );
  // Komanda opens the book again afterwards, as it would on its next start.
  const again = require('../src/db').open(dir);
  const ok = again.db.pragma('integrity_check', { simple: true });
  again.db.close();
  note(t, `  Komanda reopened the book afterwards: integrity_check ${ok}`);

  assert.ok(runs[0].signal || runs[0].code !== 0 || commits < n, 'the writer was stopped mid-run');
  assert.strictEqual(c.integrity, 'ok');
  assert.strictEqual(c.orphans, 0, 'a save is all or nothing');
  assert.ok(crasherRows >= killAfter);
  assert.strictEqual((c.byRole.find((x) => x.role === 'komanda') || {}).n, 150 * SCALE);
  assert.strictEqual(ok, 'ok');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Store copy: the book cannot be moved into a private part of AppData', () => {
  const save = {
    ws: process.windowsStore,
    APPDATA: process.env.APPDATA,
    LOCALAPPDATA: process.env.LOCALAPPDATA,
    USERPROFILE: process.env.USERPROFILE,
  };
  const home = path.join(os.tmpdir(), 'komanda-home');
  process.env.USERPROFILE = home;
  process.env.APPDATA = path.join(home, 'AppData', 'Roaming');
  process.env.LOCALAPPDATA = path.join(home, 'AppData', 'Local');
  for (const m of Object.keys(require.cache)) if (m.includes(`${path.sep}src${path.sep}`)) delete require.cache[m];
  const BK = require('../src/book');
  try {
    process.windowsStore = true;
    assert.strictEqual(BK.storePrivate(path.join(process.env.APPDATA, 'Other')), true);
    assert.strictEqual(BK.storePrivate(path.join(process.env.LOCALAPPDATA, 'Thing')), true);
    assert.strictEqual(BK.storePrivate(path.join(home, 'AppData', 'LocalLow', 'X')), true);
    assert.strictEqual(
      BK.storePrivate(path.join(process.env.APPDATA, 'EF Tools')),
      true,
      'the pre-1.7.3 place is private to the Store copy too'
    );
    assert.strictEqual(BK.storePrivate(path.join(home, 'EF Tools')), false, 'the usual place is fine');
    assert.strictEqual(BK.storePrivate(path.join(home, 'Documents', 'EF Book')), false);
    assert.strictEqual(BK.moveTo(path.join(process.env.APPDATA, 'Other')).ok, false);
    process.windowsStore = false;
    assert.strictEqual(BK.storePrivate(path.join(process.env.APPDATA, 'Other')), false, 'the website copy is not limited');
  } finally {
    process.windowsStore = save.ws;
    for (const k of ['APPDATA', 'LOCALAPPDATA', 'USERPROFILE']) {
      if (save[k] === undefined) delete process.env[k];
      else process.env[k] = save[k];
    }
    for (const m of Object.keys(require.cache)) if (m.includes(`${path.sep}src${path.sep}`)) delete require.cache[m];
  }
});

test.after(() => {
  if (process.env.SHAREDBOOK_REPORT) fs.writeFileSync(process.env.SHAREDBOOK_REPORT, report.join('\n') + '\n');
});
