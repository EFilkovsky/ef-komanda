// One "app" for test/sharedbook.test.js, run as its own process, the way EF Komanda and EF Wrangler
// are separate programs on one PC. Arguments: role, book folder, number of changes, start time.
//
//   komanda   opens the book exactly as Komanda does (src/db.js open: WAL, busy_timeout, schema,
//             triggers), adds people with their job in one transaction, bumps the shared
//             production with a change-number check, and now and then folds the journal back
//             into the book the way a backup does (wal_checkpoint TRUNCATE).
//   wrangler  a different program that knows only the published rules for the shared book:
//             plain SQLite, WAL, busy_timeout 5000, a transaction per save, change numbers.
//   reader    long read-only looks, checking that what it sees inside one look never shifts.
//   crasher   like wrangler, but is killed by the test in the middle of its work.
//
// Prints one JSON line at the end (or a "commit" line per change for the crasher).
const path = require('path');
const [role, dir, nArg, startAt] = process.argv.slice(2);
const N = Number(nArg) || 100;
const Database = require('better-sqlite3');

const tag = role + '-' + process.pid;
const out = { role, pid: process.pid, inserted: 0, casWins: 0, casLost: 0, busy: 0, checkpoints: 0, reads: 0, unstable: 0 };

let db;
if (role === 'komanda') {
  db = require('../src/db').open(dir).db;
} else {
  db = new Database(path.join(dir, 'ef-tools.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
}

// Everyone starts at the same moment, so the changes really overlap.
while (Date.now() < Number(startAt)) {
  /* wait */
}

const now = () => new Date().toISOString();
// Save the shared production the way every EF app must: the change number seen when the screen
// was opened is checked at save time, so a save never overwrites what another app saved meanwhile.
const seenNo = () => db.prepare("SELECT change_no FROM productions WHERE id='shared-prod'").get().change_no;
function bumpProduction(seen) {
  const r = db.prepare("UPDATE productions SET change_no=change_no+1, extra=? WHERE id='shared-prod' AND change_no=?").run(tag, seen);
  if (r.changes === 1) out.casWins++;
  else out.casLost++; // someone else saved first: the app shows "Same person, two versions"
}

function retry(fn) {
  for (;;) {
    try {
      return fn();
    } catch (e) {
      if (e.code === 'SQLITE_BUSY' || e.code === 'SQLITE_BUSY_SNAPSHOT') {
        out.busy++;
        continue;
      }
      throw e;
    }
  }
}

if (role === 'reader') {
  for (let i = 0; i < N; i++) {
    retry(() =>
      db.transaction(() => {
        const a = db.prepare('SELECT COUNT(*) n FROM people').get().n;
        const s = db.prepare('SELECT COUNT(*) n FROM jobs').get().n;
        for (let k = 0; k < 200; k++); // hold the look open a moment
        const b = db.prepare('SELECT COUNT(*) n FROM people').get().n;
        if (a !== b) out.unstable++;
        if (s < 0) out.unstable++;
      })()
    );
    out.reads++;
  }
} else {
  const addPerson = db.prepare('INSERT INTO people(id,name,phone,email,created,first,last) VALUES(?,?,?,?,?,?,?)');
  const addJob = db.prepare('INSERT INTO jobs(id,person_id,dept,position) VALUES(?,?,?,?)');
  for (let i = 0; i < N; i++) {
    const id = tag + '-' + i;
    const seen = retry(seenNo);
    retry(() =>
      db
        .transaction(() => {
          addPerson.run(id, 'Test Person ' + i, '555-0100', 'person' + i + '@example.com', now(), 'Test', 'Person ' + i);
          addJob.run(id + '-job', id, role === 'komanda' ? 'Camera' : 'DIT', role === 'komanda' ? 'Operator' : 'Data Wrangler');
          bumpProduction(seen);
        })
        .immediate()
    );
    out.inserted++;
    if (role === 'crasher') process.stdout.write('commit ' + id + '\n');
    if (role === 'komanda' && i % 50 === 49) {
      retry(() => db.pragma('wal_checkpoint(TRUNCATE)'));
      out.checkpoints++;
    }
  }
}

db.close();
process.stdout.write(JSON.stringify(out) + '\n');
