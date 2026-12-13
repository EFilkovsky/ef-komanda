// 1.7.4: the uninstaller removes only what Komanda itself made in an EF Tools folder. The folder is
// shared with the other EF apps, so it is never deleted as a whole.
//
// NSIS cannot run here, so this test reads build/installer.nsh and carries out its delete lines on a
// real folder, the way NSIS does: Delete takes * and ?, RMDir /r removes a folder and everything in
// it, RMDir alone removes a folder only when it is empty.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NSH = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');

// The lines of one macro, without comments.
function macro(name) {
  const m = new RegExp('!macro ' + name + '\\b[^\\n]*\\n([\\s\\S]*?)\\n!macroend').exec(NSH);
  assert.ok(m, 'installer.nsh has a macro called ' + name);
  return m[1]
    .split('\n')
    .map((l) => l.replace(/^\s*;.*$/, '').trim())
    .filter(Boolean);
}
const glob = (pat) =>
  new RegExp(
    '^' +
      pat
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.') +
      '$',
    'i'
  );
// Carries out komandaDeleteOwnFiles with ${DIR} set to dir.
function runOwnFiles(dir) {
  for (const line of macro('komandaDeleteOwnFiles')) {
    const m = /^(Delete|RMDir \/r|RMDir) "\$\{DIR\}(?:\\(.+))?"$/.exec(line);
    assert.ok(m, 'every line is a Delete or an RMDir inside ${DIR}: ' + line);
    const [, cmd, rel] = m;
    if (cmd === 'Delete') {
      const re = glob(rel);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f);
        if (re.test(f) && fs.statSync(p).isFile()) fs.unlinkSync(p);
      }
    } else if (cmd === 'RMDir /r') {
      assert.ok(rel, 'RMDir /r is never used on the EF Tools folder itself');
      fs.rmSync(path.join(dir, rel), { recursive: true, force: true });
    } else {
      assert.equal(rel, undefined, 'RMDir without /r is only for the EF Tools folder itself');
      if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
    }
  }
}
const put = (dir, rel, text = 'x') => {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};
// Every file and folder Komanda's own code can leave in an EF Tools folder.
const KOMANDA_MADE = [
  'ef-tools.db',
  'ef-tools.db-wal',
  'ef-tools.db-shm',
  'ef-tools.db.undoing',
  'ef-tools.db.restoring',
  'ef-tools.moving.db',
  'ef-tools.moving.db-wal',
  'ef-tools.moved.db',
  'ef-tools.damaged-2026-12-13T15-01-02-003Z.db',
  'ef-tools.damaged-2026-12-13T15-01-02-003Z.db-wal',
  'komanda-remember.bin',
  'location.json',
  'location.json.4812.part',
  'safety copies/before-2026-12-13_10-05-31-112.db',
  'safety copies/before-restore-2026-12-13_10-06-00-000.db',
];
// What other EF apps keep there, and anything else a person might have put there.
const NOT_KOMANDAS = [
  'Dubldit/projects/Night Train.json',
  'Dubldit/reports/Day 1.pdf',
  'ef-tools-settings.json',
  'notes from Eyal.txt',
  'ef-tools.db backup I made by hand.zip',
];

test('No: only the files Komanda made go, and the other EF apps keep theirs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ef tools '));
  for (const f of [...KOMANDA_MADE, ...NOT_KOMANDAS]) put(dir, f);
  runOwnFiles(dir);
  for (const f of KOMANDA_MADE.filter((x) => !x.startsWith('safety copies/'))) assert.ok(!fs.existsSync(path.join(dir, f)), f + ' is gone');
  assert.ok(!fs.existsSync(path.join(dir, 'safety copies')), 'the safety copies folder is gone');
  for (const f of NOT_KOMANDAS) assert.ok(fs.existsSync(path.join(dir, f)), f + ' is still there');
  assert.ok(fs.existsSync(dir), 'the EF Tools folder stays, because other files are in it');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('No: the EF Tools folder goes only when nothing else is left in it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ef tools '));
  for (const f of KOMANDA_MADE) put(dir, f);
  runOwnFiles(dir);
  assert.ok(!fs.existsSync(dir), 'an EF Tools folder that held only Komanda files is removed');
  // And a folder that is not there at all (a PC that never had 1.7.2) is not a problem.
  assert.doesNotThrow(() => runOwnFiles(dir));
});

test('the uninstaller never deletes an EF Tools folder as a whole, in either place', () => {
  const code = NSH.split('\n')
    .map((l) => l.replace(/;.*$/, ''))
    .join('\n');
  assert.doesNotMatch(code, /RMDir \/r "\$(PROFILE|APPDATA)\\EF Tools"/);
  assert.doesNotMatch(code, /ef-tools-settings\.json/, 'the shared look file is not named in any delete');
  assert.doesNotMatch(code, /\\Dubldit/, "EF Dubldit's folder is not named in any delete");
  const un = macro('customUnInstall').join('\n');
  assert.match(un, /!insertmacro komandaDeleteOwnFiles "\$PROFILE\\EF Tools"/, 'the usual place, from 1.7.3');
  assert.match(un, /!insertmacro komandaDeleteOwnFiles "\$APPDATA\\EF Tools"/, 'the old place, up to 1.7.2');
  assert.match(un, /RMDir \/r "\$APPDATA\\ef-komanda"/, "Komanda's own settings folder still goes");
});

test('Yes is the safe answer, a silent uninstall keeps everything, and an update deletes nothing', () => {
  const un = macro('customUnInstall').join('\n');
  // The question and its wording are as in 1.7.3.
  assert.match(
    un,
    /MessageBox MB_YESNO\|MB_ICONQUESTION "Keep your EF Komanda book\?\$\\r\$\\n\$\\r\$\\nYes keeps your people, projects and locations\. The file is shared with other EF apps\.\$\\r\$\\nNo deletes it for good\." \/SD IDYES IDYES keepbook/
  );
  // Everything is inside ${ifNot} ${isUpdated}, so an update from 1.7.3 to 1.7.4 touches no data.
  assert.match(un, /^\$\{ifNot\} \$\{isUpdated\}/);
  assert.match(un, /\$\{endIf\}$/);
  // The deletes sit between the question and the keepbook label, which Yes jumps to.
  const q = un.indexOf('MessageBox'),
    keep = un.indexOf('keepbook:');
  for (const d of ['!insertmacro komandaDeleteOwnFiles', 'RMDir /r "$APPDATA\\ef-komanda"']) {
    const at = un.indexOf(d);
    assert.ok(at > q && at < keep, d + ' runs only on No');
  }
});

test('the uninstaller knows every file name Komanda writes into the book folder', () => {
  // The names the code puts in the book folder. A new one added to the code without the
  // uninstaller learning it fails here.
  const code = ['main.js', 'src/db.js', 'src/book.js', 'src/backup.js', 'src/core.js']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))
    .join('\n');
  const named = new Set();
  for (const m of code.matchAll(/'((?:ef-tools|komanda-remember|location)[^'\s/\\]*)'/g)) named.add(m[1]);
  for (const m of code.matchAll(/(?:state\.file|file) \+ '(\.[a-z]+)'/g)) named.add('ef-tools.db' + m[1]);
  const lines = macro('komandaDeleteOwnFiles');
  const covered = (name) =>
    lines.some((l) => {
      const m = /^Delete "\$\{DIR\}\\(.+)"$/.exec(l);
      // a name the code builds from a start and a time (ef-tools.damaged-<time>.db) is tried as such
      return m && [name, name + '2026-12-13.db', name + '.db'].some((x) => glob(m[1]).test(x));
    });
  for (const n of named) {
    // Table and command names that only start with "location" are not files.
    if (n.startsWith('ef-tools.') || n.startsWith('komanda-remember') || n.startsWith('location.json'))
      assert.ok(covered(n), 'the uninstaller deletes ' + n);
  }
});
