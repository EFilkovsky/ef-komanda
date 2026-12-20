// R015: why Local State stays and Preferences goes at an uninstall answered No; and the log says
// "No backup: no location is set." when there is nowhere to back up to, not "could not be made".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

test('Local State stays: it holds the key that opens the saved email password and the remembered sign in', () => {
  const m = read('main.js');
  // Electron keeps safeStorage's key in Local State (os_crypt). The app hands safeStorage to the core.
  assert.match(m, /platform\.safe = safeStorage\.isEncryptionAvailable\(\)/);
  assert.match(read('src/mail.js'), /state\.platform\.safe\.decrypt\(/, 'the saved email password');
  assert.match(read('src/core.js'), /sp\.encrypt\(payload\)/, 'the remembered sign in');
  assert.match(read('build/installer.nsh'), /; Kept, Local State: /);
});

test('Preferences goes: the app sets what it holds at every start, and the text size lives elsewhere', () => {
  const m = read('main.js');
  assert.match(m, /setSpellCheckerLanguages\(\['en-US'\]\)/, 'spelling is set again at every start');
  assert.match(m, /if \(st\.zoom\) win\.webContents\.setZoomFactor\(st\.zoom\)/, 'the text size comes from window-state.json');
  assert.match(read('build/installer.nsh'), /Delete "\$\{DIR\}\\Preferences"/);
});

test('the log says "No backup: no location is set." when there is no location, and a real failure keeps its line', () => {
  const R = require('../src/report');
  assert.equal(R.LABELS.backup_no_place, 'No backup: no location is set.');
  assert.equal(R.LABELS.backup_failed, 'a backup could not be made');
  assert.deepEqual(R.activity('backupAuto', [], { ok: false, noPlace: true, error: 'Add a backup location first.' }), { label: 'backup_no_place' });
  assert.deepEqual(R.activity('backupNow', [], { ok: false, noPlace: true }), { label: 'backup_no_place' });
  assert.deepEqual(R.activity('backupAuto', [], { ok: false, results: [{ id: 'a', ok: false, error: 'EACCES' }] }), { label: 'backup_failed' });
  // The words go into the log and read back as a clean line.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r15 '));
  try {
    const log = path.join(dir, 'komanda-report.log');
    R.note(log, 'backup_no_place');
    const text = fs.readFileSync(log, 'utf8');
    assert.match(text, /No backup: no location is set\./);
    assert.ok(text.trim().split('\n').every((l) => R.cleanLine(l)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the backup code marks "no location" as its own answer, and only then', () => {
  const b = read('src/backup.js');
  assert.match(b, /if \(!pl\.length\) return \{ ok: false, noPlace: true, error: 'Add a backup location first\.' \};/);
  assert.equal((b.match(/noPlace: true/g) || []).length, 1);
});

test('the top-bar Make a password button sets the Password tab before it opens Settings', () => {
  const m = read('renderer/main.js');
  assert.match(m, /onClick: \(\) => \{\s*K\.stab = 'pass';\s*go\('settings'\);\s*\},\s*\},\s*'Make a password'/);
});
