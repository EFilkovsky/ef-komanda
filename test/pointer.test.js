const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// db.js reads APPDATA and USERPROFILE when it loads, so each case gets its own folder and its own copy.
function freshDb() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr-'));
  process.env.APPDATA = root;
  process.env.USERPROFILE = root;
  delete require.cache[require.resolve('../src/db')];
  const D = require('../src/db');
  const dir = path.join(root, 'EF Tools');
  fs.mkdirSync(dir, { recursive: true });
  return { D, root, dir, pointer: path.join(dir, 'location.json') };
}
const elsewhere = () => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'book-'));
  fs.writeFileSync(path.join(p, 'ef-tools.db'), 'a book');
  return p;
};

test('no note at all means the book is in the usual place', () => {
  const { D, dir } = freshDb();
  assert.strictEqual(D.dataDir(), dir);
});

test('a note pointing somewhere real is followed', () => {
  const { D, pointer } = freshDb();
  const where = elsewhere();
  fs.writeFileSync(pointer, JSON.stringify({ path: where }));
  assert.strictEqual(D.dataDir(), where);
});

test('a damaged note is reported, never treated as if there were no note', () => {
  // This is the one that matters. Falling back quietly sent Komanda to the usual place and
  // started an empty book, while the real one sat untouched wherever it had been moved to.
  for (const junk of ['{"path":"/half/writ', '', '   ', 'null', '[]', 'not json at all']) {
    const { D, pointer } = freshDb();
    fs.writeFileSync(pointer, junk);
    let err = null;
    try {
      D.dataDir();
    } catch (e) {
      err = e;
    }
    assert.ok(err, `a note reading ${JSON.stringify(junk)} must not pass silently`);
    assert.strictEqual(err.code, 'POINTER_UNREADABLE');
    assert.match(err.message, /has not been touched/i, 'and it must say the book is still safe');
  }
});

test('an empty path in the note means the usual place, and is not damage', () => {
  // pointerWrite stores an empty path when the book is where it normally lives.
  const { D, dir, pointer } = freshDb();
  fs.writeFileSync(pointer, JSON.stringify({ path: '' }));
  assert.strictEqual(D.dataDir(), dir);
});

test('a note pointing at a book that is gone says so, and says where it looked', () => {
  const { D, pointer } = freshDb();
  fs.writeFileSync(pointer, JSON.stringify({ path: '/no/such/folder' }));
  let err = null;
  try {
    D.dataDir();
  } catch (e) {
    err = e;
  }
  assert.ok(err);
  assert.strictEqual(err.code, 'BOOK_MISSING');
  assert.match(err.message, /\/no\/such\/folder/);
});

test('the note is written whole, so losing power halfway cannot damage it', () => {
  const { D, dir, pointer } = freshDb();
  const where = elsewhere();
  D.pointerWrite(where);
  assert.strictEqual(JSON.parse(fs.readFileSync(pointer, 'utf8')).path, where);
  assert.deepStrictEqual(
    fs.readdirSync(dir).filter((f) => f.includes('.part')),
    [],
    'no half-written leftovers'
  );

  // Whatever a torn write leaves behind, the next good write must still land cleanly.
  fs.writeFileSync(pointer, '{"path":"/half');
  D.pointerWrite(where);
  assert.strictEqual(JSON.parse(fs.readFileSync(pointer, 'utf8')).path, where);
});
