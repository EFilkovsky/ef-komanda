// 1.8.0: the look every EF app shares (src/look.js; look-picker.md, Piece 2; DEC-137 items 11 and 12).
// Each test has its own folder in place of %USERPROFILE%\EF Tools.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../src/look');

const fresh = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ef look ')), 'EF Tools', 'ef-tools-settings.json');
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const look = (file) => JSON.parse(fs.readFileSync(file, 'utf8')).look;
const noWait = () => Promise.resolve();

test('the four looks, and the file as every EF app writes it', async () => {
  assert.deepEqual(L.LOOKS, ['eyal', 'light', 'dark', 'windows']);
  const file = fresh();
  const s = L.createLook({ file, pause: noWait });
  assert.equal(await s.load(), 'eyal', 'no file: Eyal\u2019s Theme');
  assert.ok(!fs.existsSync(file), 'nothing is written until a look is picked');
  assert.deepEqual(s.set('windows'), { ok: true, look: 'windows' });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 1, look: 'windows' });
  assert.equal(s.set('purple').ok, false, 'no such look');
  assert.equal(look(file), 'windows');
});

test('another app\u2019s keys in the file are kept when Komanda writes the look', async () => {
  const file = fresh();
  put(file, JSON.stringify({ version: 1, look: 'dark', note: 'kept' }));
  const s = L.createLook({ file, pause: noWait });
  assert.equal(await s.load(), 'dark');
  s.set('light');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 1, look: 'light', note: 'kept' });
});

test('an unknown value shows Eyal\u2019s Theme and is not written over', async () => {
  const file = fresh();
  put(file, JSON.stringify({ version: 1, look: 'purple' }));
  const s = L.createLook({ file, pause: noWait });
  assert.equal(await s.load(), 'eyal');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).look, 'purple');
});

test('the look this book had before 1.8.0 is carried into a new shared file once', async () => {
  const file = fresh();
  const s = L.createLook({ file, pause: noWait, fallback: () => 'light' });
  assert.equal(await s.load(), 'light');
  assert.equal(look(file), 'light');
  // With a shared file already there, the file wins: one look for every app.
  const s2 = L.createLook({ file, pause: noWait, fallback: () => 'dark' });
  assert.equal(await s2.load(), 'light');
});

test('a file that isn\u2019t JSON, seen twice 150 ms apart, is replaced (DEC-137 item 12)', async () => {
  const file = fresh();
  put(file, '{ "version": 1, "lo');
  const waits = [];
  const s = L.createLook({ file, pause: (ms) => (waits.push(ms), Promise.resolve()), fallback: () => 'dark' });
  assert.equal(await s.load(), 'dark');
  assert.deepEqual(waits, [150], 'it looked again 150 ms later');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 1, look: 'dark' });
});

test('a file halfway through being written by another app is not replaced', async () => {
  const file = fresh();
  put(file, '{ "version": 1, "lo');
  const s = L.createLook({ file, pause: () => (put(file, JSON.stringify({ version: 1, look: 'light' })), Promise.resolve()) });
  assert.equal(await s.load(), 'light', 'the second look found the finished file');
  assert.equal(look(file), 'light');
});

test('a file that can\u2019t be read is left alone (DEC-137 item 12)', async () => {
  const file = fresh();
  fs.mkdirSync(file, { recursive: true }); // a folder where the file should be: it can't be read
  const s = L.createLook({ file, pause: noWait, fallback: () => 'dark' });
  assert.equal(await s.load(), 'dark');
  assert.ok(fs.statSync(file).isDirectory(), 'left as it was');
});

test('a failed save keeps Komanda\u2019s own pick, without following the other apps, until a later save works (DEC-137 item 11)', async () => {
  const file = fresh();
  put(file, JSON.stringify({ version: 1, look: 'eyal' }));
  const s = L.createLook({ file, pause: noWait });
  await s.load();
  // The file can't be replaced: a folder in the way of the new file's name stands in for a locked file.
  const dir = path.dirname(file);
  const realRename = fs.renameSync;
  fs.renameSync = () => {
    throw Object.assign(new Error('locked'), { code: 'EBUSY' });
  };
  try {
    const r = s.set('dark');
    assert.deepEqual(r, { ok: false, look: 'dark', error: 'save' });
    assert.equal(s.current(), 'dark', 'the look changed here anyway');
    assert.equal(s.failed(), true);
    assert.deepEqual(
      fs.readdirSync(dir).filter((f) => f.endsWith('.part')),
      [],
      'no half-written file is left behind'
    );
  } finally {
    fs.renameSync = realRename;
  }
  // Another app picks Light meanwhile: Komanda keeps Dark.
  put(file, JSON.stringify({ version: 1, look: 'light' }));
  assert.equal(await s.recheck(), null);
  assert.equal(s.current(), 'dark');
  // A later save works: Komanda follows the other apps again.
  assert.equal(s.set('dark').ok, true);
  assert.equal(s.failed(), false);
  put(file, JSON.stringify({ version: 1, look: 'light' }));
  assert.equal(await s.recheck(), 'light');
  assert.equal(s.current(), 'light');
});

test('a change another app makes is followed at once', async () => {
  const file = fresh();
  put(file, JSON.stringify({ version: 1, look: 'eyal' }));
  const s = L.createLook({ file, pause: noWait });
  await s.load();
  const seen = new Promise((res) => s.watch(res));
  await new Promise((r) => setTimeout(r, 50));
  put(file, JSON.stringify({ version: 1, look: 'dark' }));
  const t = await Promise.race([seen, new Promise((r) => setTimeout(() => r('timeout'), 4000))]);
  s.stop();
  assert.equal(t, 'dark');
  assert.equal(await s.recheck(), null, 'nothing new the second time');
});

test('no uninstaller line and no Komanda code deletes the shared look file', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'look.js'), 'utf8');
  assert.doesNotMatch(code, /unlinkSync\(file\)|rmSync\(file|unlink\(file/);
});
