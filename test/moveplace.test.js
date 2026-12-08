// 1.7.3 moved the usual place for the shared book from %APPDATA%\EF Tools to the user's own
// folder (C:\Users\<name>\EF Tools), so the Microsoft Store copy needs no special access.
// These cover the one-time move of a book that is still in the old place.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

function fresh() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-home-'));
  process.env.USERPROFILE = home;
  process.env.APPDATA = path.join(home, 'AppData', 'Roaming');
  delete require.cache[require.resolve('../src/db')];
  const D = require('../src/db');
  return { D, home, oldDir: path.join(process.env.APPDATA, 'EF Tools'), newDir: path.join(home, 'EF Tools') };
}
// A book as 1.7.2 left it: made, filled and closed in the old place.
function oldBook(D, dir, people = 3) {
  const { db } = D.open(dir);
  for (let i = 0; i < people; i++) db.prepare('INSERT INTO people(id,name) VALUES(?,?)').run('p' + i, 'Test Person ' + i);
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  fs.writeFileSync(path.join(dir, 'komanda-remember.bin'), 'remembered');
  fs.mkdirSync(path.join(dir, 'safety copies'));
  fs.writeFileSync(path.join(dir, 'safety copies', 'copy1.db'), 'a safety copy');
}
const count = (dir) => {
  const t = new Database(path.join(dir, 'ef-tools.db'), { readonly: true });
  try {
    return t.prepare('SELECT COUNT(*) n FROM people').get().n;
  } finally {
    t.close();
  }
};
const note = (file) => JSON.parse(fs.readFileSync(file, 'utf8')).path;
const asStore = (on, fn) => {
  const was = process.windowsStore;
  process.windowsStore = on;
  try {
    return fn();
  } finally {
    process.windowsStore = was;
  }
};

test('a new user gets the book in their own folder, and nothing is written in AppData', () => {
  const { D, newDir, oldDir } = fresh();
  assert.strictEqual(D.dataDir(), newDir);
  D.open(D.dataDir()).db.close();
  assert.ok(fs.existsSync(path.join(newDir, 'ef-tools.db')));
  assert.ok(!fs.existsSync(oldDir));
});

test('website copy: a book in the old place is moved, and older EF apps are pointed at it', () => {
  const { D, newDir, oldDir } = fresh();
  oldBook(D, oldDir, 5);
  const r = asStore(false, () => D.dataDir());
  assert.strictEqual(r, newDir);
  assert.strictEqual(count(newDir), 5);
  assert.strictEqual(fs.readFileSync(path.join(newDir, 'komanda-remember.bin'), 'utf8'), 'remembered');
  assert.ok(fs.existsSync(path.join(newDir, 'safety copies', 'copy1.db')));
  assert.strictEqual(note(path.join(oldDir, 'location.json')), newDir, 'the old note sends older apps to the new place');
  assert.ok(!fs.existsSync(path.join(oldDir, 'ef-tools.db')), 'the old file is renamed so nothing opens it by mistake');
  assert.ok(fs.existsSync(path.join(oldDir, 'ef-tools.moved.db')), 'and never deleted');
  assert.ok(!fs.existsSync(path.join(newDir, 'ef-tools.moving.db')));
  // Next start: nothing more happens.
  assert.strictEqual(D.dataDir(), newDir);
  assert.strictEqual(count(newDir), 5);
});

test('Store copy: a book in the old place is copied, and the old place is only read', () => {
  const { D, newDir, oldDir } = fresh();
  oldBook(D, oldDir, 4);
  const before = fs.readdirSync(oldDir).sort();
  const r = asStore(true, () => D.dataDir());
  assert.strictEqual(r, newDir);
  assert.strictEqual(count(newDir), 4);
  assert.deepStrictEqual(fs.readdirSync(oldDir).sort(), before, 'nothing in AppData was added, changed or renamed');
});

test('a book an older version moved somewhere else stays there', () => {
  const { D, newDir, oldDir } = fresh();
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-elsewhere-'));
  oldBook(D, elsewhere, 2);
  fs.mkdirSync(oldDir, { recursive: true });
  fs.writeFileSync(path.join(oldDir, 'location.json'), JSON.stringify({ path: elsewhere }));
  for (const store of [false, true])
    assert.strictEqual(
      asStore(store, () => D.dataDir()),
      elsewhere
    );
  assert.ok(!fs.existsSync(path.join(newDir, 'ef-tools.db')), 'no second book was started');
});

test('a book still open in another app is not moved, and the user is told', () => {
  const { D, oldDir, newDir } = fresh();
  oldBook(D, oldDir, 2);
  const other = new Database(path.join(oldDir, 'ef-tools.db')); // another EF app with the book open
  other.prepare('SELECT COUNT(*) FROM people').get();
  try {
    for (const store of [false, true]) {
      assert.throws(
        () => asStore(store, () => D.dataDir()),
        (e) => e.code === 'BOOK_BUSY'
      );
    }
    assert.ok(!fs.existsSync(path.join(newDir, 'ef-tools.db')));
    assert.ok(fs.existsSync(path.join(oldDir, 'ef-tools.db')));
  } finally {
    other.close();
  }
  // Once the other app is closed, the move goes ahead.
  assert.strictEqual(
    asStore(false, () => D.dataDir()),
    newDir
  );
  assert.strictEqual(count(newDir), 2);
});

test('a damaged book in the old place is not moved, and is left as it was', () => {
  const { D, oldDir, newDir } = fresh();
  fs.mkdirSync(oldDir, { recursive: true });
  fs.writeFileSync(path.join(oldDir, 'ef-tools.db'), 'not a database at all '.repeat(100));
  assert.throws(
    () => asStore(false, () => D.dataDir()),
    (e) => e.code === 'BOOK_MOVE_FAILED'
  );
  assert.ok(!fs.existsSync(path.join(newDir, 'ef-tools.db')));
  assert.ok(!fs.existsSync(path.join(newDir, 'ef-tools.moving.db')));
  assert.ok(fs.existsSync(path.join(oldDir, 'ef-tools.db')));
});

test('moving the book later keeps the note older apps read in step (website copy only)', () => {
  const { D, oldDir, newDir } = fresh();
  oldBook(D, oldDir, 1);
  asStore(false, () => D.dataDir());
  const later = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-later-'));
  asStore(false, () => D.pointerWrite(later));
  assert.strictEqual(note(path.join(newDir, 'location.json')), later);
  assert.strictEqual(note(path.join(oldDir, 'location.json')), later);
  asStore(true, () => D.pointerWrite(newDir));
  assert.strictEqual(note(path.join(newDir, 'location.json')), newDir);
  assert.strictEqual(note(path.join(oldDir, 'location.json')), later, 'the Store copy leaves AppData alone');
});
