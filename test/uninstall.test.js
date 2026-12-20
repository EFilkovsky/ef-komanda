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

// On Windows the file is checked out with CRLF line ends; they are taken off, so a comment line is
// seen as one there too.
const NSH = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8').replace(/\r\n/g, '\n');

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
  // GitHub's Windows test run checks files out with CRLF line ends. "." stops at "\r", so the
  // "\r" goes first, or no comment would be taken out there.
  const code = NSH.split('\n')
    .map((l) => l.replace(/\r$/, '').replace(/;.*$/, ''))
    .join('\n');
  assert.doesNotMatch(code, /RMDir \/r "\$(PROFILE|APPDATA)\\EF Tools"/);
  assert.doesNotMatch(code, /ef-tools-settings\.json/, 'the shared look file is not named in any delete');
  assert.doesNotMatch(code, /\\Dubldit/, "EF Dubldit's folder is not named in any delete");
  const un = macro('customUnInstall').join('\n');
  assert.match(un, /!insertmacro komandaDeleteOwnFiles "\$PROFILE\\EF Tools"/, 'the usual place, from 1.7.3');
  assert.match(un, /!insertmacro komandaDeleteOwnFiles "\$APPDATA\\EF Tools"/, 'the old place, up to 1.7.2');
  assert.match(un, /RMDir \/r "\$APPDATA\\ef-komanda"/, "Komanda's own settings folder still goes");
});

test('1.8.0: Piece 8 question, No is the safe answer, a silent uninstall keeps everything, and an update deletes nothing', () => {
  const un = macro('customUnInstall').join('\n');
  // Piece 8's question, word for word (DEC-126, R004 approval 20). No is the default button, and
  // the silent answer is No too, so Enter and a silent uninstall both keep the book.
  assert.match(
    un,
    /MessageBox MB_YESNO\|MB_ICONQUESTION\|MB_DEFBUTTON2 "Also delete your EF Komanda book and settings\?\$\\r\$\\n\$\\r\$\\nYour book holds your people, projects and locations\. Any other EF app that uses your book loses them too\.\$\\r\$\\n\$\\r\$\\nChoose No to keep it\." \/SD IDNO IDNO keepbook/
  );
  // Everything but Komanda's note in the apps folder (the next test) is inside
  // ${ifNot} ${isUpdated}, so an update touches no data and asks nothing.
  const start = un.indexOf('${ifNot} ${isUpdated}');
  assert.ok(start >= 0);
  assert.match(un, /\$\{endIf\}$/);
  const before = un
    .slice(0, start)
    .split('\n')
    .filter((l) => l.trim());
  assert.deepEqual(before, [
    '${if} $installMode == "all"',
    'SetShellVarContext current',
    '${endif}',
    'Delete "$PROFILE\\EF Tools\\apps\\komanda.json"',
    'Delete "$PROFILE\\EF Tools\\apps\\komanda.json.tmp"',
    '${if} $installMode == "all"',
    'SetShellVarContext all',
    '${endif}',
  ]);
  for (const d of ['schtasks.exe', 'DeleteRegValue', 'MessageBox', 'komandaDeleteOwnFiles', 'RMDir'])
    assert.ok(un.indexOf(d) > start, d + ' is not reached during an update');
  // The deletes sit between the question and the keepbook label, which No jumps to.
  const q = un.indexOf('MessageBox'),
    keep = un.indexOf('keepbook:');
  for (const d of ['!insertmacro komandaDeleteOwnFiles', 'RMDir /r "$APPDATA\\ef-komanda"']) {
    const at = un.indexOf(d);
    assert.ok(at > q && at < keep, d + ' runs only on Yes');
  }
});

test('1.8.0: uninstalling takes Komanda\u2019s own note out of the apps folder, whatever the answer, and no other app\u2019s (other-apps-list.md)', () => {
  const lines = macro('customUnInstall');
  const un = lines.join('\n');
  const q = un.indexOf('MessageBox');
  // The note says where Komanda is installed, so it goes on every uninstall: before the question,
  // and before the line that skips the rest during an update (section 7b: "also a quiet one, one
  // an update runs"). Komanda writes it again at its next start.
  const update = un.indexOf('${ifNot} ${isUpdated}');
  assert.ok(update > 0 && update < q);
  for (const d of ['Delete "$PROFILE\\EF Tools\\apps\\komanda.json"', 'Delete "$PROFILE\\EF Tools\\apps\\komanda.json.tmp"']) {
    const at = un.indexOf(d);
    assert.ok(at >= 0 && at < update, d + ' runs on every uninstall');
  }
  // Only Komanda's own file. The apps folder stays, also when it is left empty, and so does the
  // EF Tools folder (DEC-078, DEC-156 item 2): no line removes a folder there.
  for (const l of lines) assert.doesNotMatch(l, /^RMDir\b.*\\EF Tools(\\apps)?"\s*$/, l);
  const named = lines.filter((l) => /\\apps\b/.test(l));
  assert.equal(named.length, 2, 'only komanda.json and its .tmp: ' + named.join(' | '));
  assert.doesNotMatch(un, /apps\\(dubldit|imagetool|opys)|apps\\\*/);
});

test('1.8.0: the build keeps a copy of the signed uninstaller, so Windows\u2019 check can read it without an install (R009 Job 5)', () => {
  const os = require('os');
  const { keepUninstaller } = require('../build/sign-hook');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dist '));
  const was = process.env.EF_SIGN;
  try {
    delete process.env.EF_SIGN;
    // The uninstaller, under the name electron-builder gives it while it builds.
    const un = path.join(dir, '__uninstaller-nsis-ef-komanda.exe');
    fs.writeFileSync(un, 'signed uninstaller');
    keepUninstaller(un);
    const kept = path.join(dir, 'uninstaller-as-built', 'Uninstall EF Komanda.exe');
    assert.equal(fs.readFileSync(kept, 'utf8'), 'signed uninstaller', 'byte for byte');
    // The program and the installer are not uninstallers: nothing more is kept.
    for (const f of ['EF Komanda.exe', 'EF-Komanda-Setup-1.8.0.exe']) {
      fs.writeFileSync(path.join(dir, f), 'x');
      keepUninstaller(path.join(dir, f));
    }
    assert.deepEqual(fs.readdirSync(path.join(dir, 'uninstaller-as-built')), ['Uninstall EF Komanda.exe']);
    // An unsigned build keeps nothing, so an unsigned copy can never pass for a signed one.
    fs.rmSync(path.join(dir, 'uninstaller-as-built'), { recursive: true });
    process.env.EF_SIGN = '0';
    keepUninstaller(un);
    assert.equal(fs.existsSync(path.join(dir, 'uninstaller-as-built')), false);
    // A copy that can't be made stops nothing.
    delete process.env.EF_SIGN;
    assert.doesNotThrow(() => keepUninstaller(path.join(dir, 'gone', '__uninstaller-nsis-ef-komanda.exe')));
  } finally {
    if (was === undefined) delete process.env.EF_SIGN;
    else process.env.EF_SIGN = was;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // The copy is made after the signing, never before.
  const hook = fs.readFileSync(path.join(__dirname, '..', 'build', 'sign-hook.js'), 'utf8');
  assert.ok(hook.indexOf('signFiles([configuration.path]);') < hook.indexOf('keepUninstaller(configuration.path);'));
});

test('1.8.0: GitHub never tries to sign: the build run is by hand only, unsigned, and can publish nothing (R009 Job 5; DEC-155 item 8)', () => {
  const dir = path.join(__dirname, '..', '.github', 'workflows');
  for (const f of fs.readdirSync(dir)) {
    const y = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
    const code = y.replace(/^\s*#.*$/gm, '');
    // No run starts on a tag, so a v tag shows no failed run.
    assert.doesNotMatch(code, /^\s*tags:/m, f + ' does not run on tags');
    // Wherever a run builds the installer, it says so: unsigned.
    if (/electron-builder/.test(code)) assert.match(code, /EF_SIGN: '0'/, f + ' builds unsigned');
    // Nothing on GitHub can make a release or upload to one.
    assert.doesNotMatch(code, /gh release|softprops\/action-gh-release|--publish (always|onTag|onTagOrDraft)|contents: write/, f);
  }
  const rel = fs.readFileSync(path.join(dir, 'release.yml'), 'utf8');
  assert.match(rel, /workflow_dispatch:/);
  assert.match(rel, /electron-builder --win --publish never/);
});

test('1.8.0: GitHub makes the installer on every push, the way the PC does, so a stop in the installer compiler shows there (R010 Job 0)', () => {
  const y = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'test.yml'), 'utf8').replace(/\r\n/g, '\n');
  const job = y.slice(y.indexOf('\n  package:'));
  const code = job.replace(/^\s*#.*$/gm, '');
  // The same command as tools\build-1.8.0.ps1 on the PC, unsigned.
  assert.match(code, /run: npx electron-builder --win --publish never\n\s+env:\n\s+EF_SIGN: '0'/);
  // Not the packaged folder alone: "--dir" makes no installer, so installer.nsh is never compiled.
  assert.doesNotMatch(code, /--dir\b/);
  // And the job looks for the installer it made.
  assert.match(code, /EF-Komanda-Setup-\$version\.exe/);
  assert.match(code, /No installer was made/);
  assert.match(y, /^on:\n  push:\n  pull_request:/m, 'on every push');
});

test('1.8.0: an Everyone uninstall works from the temp folder, so the program folder can go (R003 Finding 1)', () => {
  // The copy that waits for Windows' approval used to hold the program folder as its working
  // folder, which left an empty C:\Program Files\EF Komanda behind.
  assert.deepEqual(macro('customUnInit'), ['SetOutPath $TEMP']);
});

test('1.8.0: the install-for page (Piece 8, as far as the installer allows)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.build.nsis.selectPerMachineByDefault, true, 'Everyone on this PC is picked when the page opens (DEC-106)');
  assert.equal(pkg.build.nsis.perMachine, false, 'Just me is still offered');
  const head = macro('customHeader').join('\n');
  const words = (id) => {
    const m = new RegExp('^!define ' + id + ' "([^"]*)"$', 'm').exec(head);
    assert.ok(m, 'installer.nsh has the words ' + id);
    return m[1];
  };
  // Piece 8's words, word for word.
  assert.equal(words('KOMANDA_FOR_ALL'), 'Everyone on this PC');
  assert.equal(words('KOMANDA_JUST_ME'), 'Just me');
  assert.equal(words('KOMANDA_FRESH_EVERYONE'), 'Windows asks for approval now and for each update. Goes in Program Files.');
  assert.equal(words('KOMANDA_FRESH_JUST_ME'), 'No approval needed. Goes in your own user folder.');
  assert.equal(
    words('KOMANDA_UPDATE_EVERYONE'),
    'EF Komanda is already installed for everyone on this PC. To change that, uninstall it first.'
  );
  assert.equal(words('KOMANDA_UPDATE_JUST_ME'), 'EF Komanda is already installed just for you. To change that, uninstall it first.');

  // R010: the first 1.8.0 build on the PC stopped in the installer compiler. Two things stop it,
  // and neither may come back.
  const code = NSH.split('\n')
    .map((l) => l.replace(/^\s*;.*$/, ''))
    .join('\n');
  // 1. A text of electron-builder's own set here: it sets the same name later (warning 6030).
  // 2. Any language text at all: the installer carries every language, and one set for English
  //    alone is warning 6040 for each of the others.
  assert.doesNotMatch(code, /^\s*LangString\b/m, 'installer.nsh sets no language text');
  assert.doesNotMatch(code, /\$\((forAll|onlyForMe|freshInstallForAll|freshInstallForCurrent|komanda\w*)\)/, 'and uses none of its own');
  // Nor is a warning switched off to get a line through.
  assert.doesNotMatch(code, /!pragma\s+warning/, 'no warning is switched off');
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.nsis.warningsAsErrors,
    undefined,
    'warnings still stop the build'
  );

  // The words are written onto the page's own controls when the page shows.
  assert.match(macro('customWelcomePage').join('\n'), /MUI_PAGE_CUSTOMFUNCTION_SHOW komandaInstallModeShow/);
  assert.match(head, /SendMessage \$MultiUser\.InstallModePage\.AllUsers \$\{WM_SETTEXT\} 0 "STR:\$\{KOMANDA_FOR_ALL\}"/);
  assert.match(head, /SendMessage \$MultiUser\.InstallModePage\.CurrentUser \$\{WM_SETTEXT\} 0 "STR:\$\{KOMANDA_JUST_ME\} \(\$0\)"/);
  // A fresh install: the line follows the choice, and the shield shows when Windows will ask.
  const fresh = head.slice(head.indexOf('Function komandaFreshChange'));
  assert.match(
    fresh,
    /"\$1" == "0"[\s\S]*KOMANDA_FRESH_JUST_ME[\s\S]*BCM_SETSHIELD\} 0 0[\s\S]*KOMANDA_FRESH_EVERYONE[\s\S]*\$\{ifNot\} \$\{UAC_IsAdmin\}[\s\S]*BCM_SETSHIELD\} 0 1/
  );
  assert.match(head, /NSD_OnClick\} \$MultiUser\.InstallModePage\.AllUsers komandaFreshChange/);
  assert.match(head, /NSD_OnClick\} \$MultiUser\.InstallModePage\.CurrentUser komandaFreshChange/);
  // On an update the other way is locked and the hint says why.
  assert.match(head, /EnableWindow \$MultiUser\.InstallModePage\.CurrentUser 0[\s\S]*KOMANDA_UPDATE_EVERYONE/);
  assert.match(head, /EnableWindow \$MultiUser\.InstallModePage\.AllUsers 0[\s\S]*KOMANDA_UPDATE_JUST_ME/);
  // Every function is the installer's alone: the uninstaller's pass must not see one it never calls.
  assert.match(head, /^!ifndef BUILD_UNINSTALLER/);
  assert.match(head, /!endif$/);
  // A silent install that can't ask for approval goes in for Just me (DEC-125 item 2).
  const init = macro('customInit').join('\n');
  assert.match(
    init,
    /\$\{If\} \$\{Silent\}[\s\S]*\$hasPerMachineInstallation == "0"[\s\S]*\$\{AndIfNot\} \$\{UAC_IsAdmin\}[\s\S]*setInstallModePerUser/
  );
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
