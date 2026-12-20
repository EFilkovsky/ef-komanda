// R013: a real uninstall removes AppData\Local\ef-komanda-updater, where the installer leaves a
// full copy of itself (installer.exe). An update keeps it. NSIS cannot run here, so these tests
// read build/installer.nsh and electron-builder's own installer templates.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const NSH = read('build/installer.nsh');
const TPL = 'node_modules/app-builder-lib/templates/nsis/';

function macro(name) {
  const m = new RegExp('!macro ' + name + '\\b[^\\n]*\\n([\\s\\S]*?)\\n!macroend').exec(NSH);
  assert.ok(m, 'installer.nsh has a macro called ' + name);
  return m[1]
    .split('\n')
    .map((l) => l.replace(/^\s*;.*$/, '').trim())
    .filter(Boolean);
}
const RM = 'RMDir /r "$LOCALAPPDATA\\ef-komanda-updater"';

test('the folder is the one electron-builder makes: the app name plus -updater, holding installer.exe', () => {
  const name = JSON.parse(read('package.json')).name;
  assert.equal(name, 'ef-komanda');
  assert.match(read('node_modules/app-builder-lib/out/appInfo.js'), /return this\.sanitizedName\.toLowerCase\(\) \+ "-updater";/);
  // What makes it: the installer copies itself there at every install (not a web installer).
  assert.match(read('node_modules/app-builder-lib/out/targets/nsis/NsisTarget.js'), /APP_INSTALLER_STORE_FILE = `\$\{appInfo\.updaterCacheDirName\}\\\\\$\{builder_util_runtime_1\.CURRENT_APP_INSTALLER_FILE_NAME\}`/);
  assert.match(read(TPL + 'include/installer.nsh'), /copyFile "\$EXEPATH" "\$LOCALAPPDATA\\\$\{APP_INSTALLER_STORE_FILE\}"/);
  assert.equal(require('builder-util-runtime').CURRENT_APP_INSTALLER_FILE_NAME, 'installer.exe');
});

test('a real uninstall removes it, whatever the answer about the book, with clicks or /S', () => {
  const un = macro('customUnInstall');
  const at = un.indexOf(RM);
  assert.ok(at > 0, 'the uninstaller removes the updater folder');
  const q = un.findIndex((l) => l.startsWith('MessageBox'));
  assert.ok(at < q, 'before the question, so Yes and No both remove it, and /S too');
  // Only that one folder in AppData\Local, and nothing else of the user's there.
  assert.deepEqual(
    un.filter((l) => /\$LOCALAPPDATA/.test(l)),
    [RM]
  );
});

test('an update keeps it: skipped on --updated and on /KEEP_APP_DATA, the two flags the new installer gives the old uninstaller', () => {
  const un = macro('customUnInstall');
  const at = un.indexOf(RM);
  const upd = un.lastIndexOf('${ifNot} ${isUpdated}', at);
  assert.ok(upd >= 0 && upd < at, 'inside ${ifNot} ${isUpdated}');
  // The /KEEP_APP_DATA check right before it: removed only when the flag is not there.
  assert.deepEqual(un.slice(at - 9, at), [
    'Push $R0',
    'Push $R1',
    'ClearErrors',
    '${GetParameters} $R0',
    '${GetOptions} $R0 "/KEEP_APP_DATA" $R1',
    '${if} ${Errors}',
    '${if} $installMode == "all"',
    'SetShellVarContext current',
    '${endif}',
  ]);
  assert.deepEqual(un.slice(at + 1, at + 8), ['${if} $installMode == "all"', 'SetShellVarContext all', '${endif}', '${endif}', 'ClearErrors', 'Pop $R1', 'Pop $R0']);
  // electron-builder runs the old uninstaller with both flags in an update, in place and from temp.
  const util = read(TPL + 'include/installUtil.nsh');
  assert.match(util, /StrCpy \$0 "\$0 --updated"/);
  assert.equal((util.match(/ExecWait '"\$uninstallerFileName(?:Temp)?" \/S \/KEEP_APP_DATA \$0 _\?=\$installationDir' \$R0/g) || []).length, 2);
});

test('for everyone, it is the folder of the person the uninstaller runs as, and the setting is put back', () => {
  const un = macro('customUnInstall');
  const at = un.indexOf(RM);
  assert.equal(un[at - 2], 'SetShellVarContext current');
  assert.equal(un[at + 2], 'SetShellVarContext all');
  // No other profile is guessed at.
  assert.doesNotMatch(NSH, /C:\\\\Users|\$PROFILE\\\.\.|Users\\\*/);
});

test('the book, the settings, the shared folder and apps\\komanda.json are handled as before', () => {
  const un = macro('customUnInstall').join('\n');
  assert.match(un, /Delete "\$PROFILE\\EF Tools\\apps\\komanda\.json"/);
  assert.match(un, /!insertmacro komandaDeleteOwnFiles "\$PROFILE\\EF Tools"/);
  assert.match(un, /RMDir \/r "\$APPDATA\\ef-komanda"/);
  const q = un.indexOf('MessageBox'),
    keep = un.indexOf('keepbook:');
  assert.ok(un.indexOf('RMDir /r "$APPDATA\\ef-komanda"') > q && un.indexOf('RMDir /r "$APPDATA\\ef-komanda"') < keep, 'settings only on Yes');
});

test('the splash names the 256 px icon file, falls back to the 512 px one, and the file is never committed', () => {
  const h = read('renderer/splash.html');
  assert.match(h, /<img src="img\/splash-icon-256\.png" alt="" \/>/);
  assert.match(h, /var FALLBACK = '\.\.\/assets\/icon\.png';/);
  assert.match(h, /iconReady\(\),/);
  const ignore = read('.gitignore').split('\n');
  assert.ok(ignore.includes('renderer/img/splash-icon-256.png'));
  assert.ok(ignore.includes('build/installer-sidebar.bmp'));
});
