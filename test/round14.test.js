// R014: Installed apps shows the install folder; after an uninstall answered No (or /S) Electron's
// caches go and the person's own files stay; and no line says another EF app is there from the
// shared book alone. NSIS cannot run here, so the installer tests read build/installer.nsh and
// electron-builder's own templates.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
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

test('Installed apps gets the install folder, for one person and for everyone, and it goes with the entry', () => {
  // The first line of customInstall; R020 adds the shortcuts and the icon notice after it (round20.test.js).
  assert.equal(macro('customInstall')[0], 'WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"');
  assert.equal(macro('customInstall').filter((l) => /InstallLocation/.test(l)).length, 1);
  // SHELL_CONTEXT is HKCU for one person and HKLM for everyone: the same key DisplayName is written to.
  const inst = read(TPL + 'include/installer.nsh');
  assert.match(inst, /WriteRegStr SHELL_CONTEXT "\$\{UNINSTALL_REGISTRY_KEY\}" DisplayName/);
  // electron-builder writes InstallLocation only under its own key, which is why Installed apps showed nothing.
  assert.match(inst, /WriteRegStr SHELL_CONTEXT "\$\{INSTALL_REGISTRY_KEY\}" InstallLocation "\$INSTDIR"/);
  assert.doesNotMatch(inst, /UNINSTALL_REGISTRY_KEY\}" InstallLocation/);
  // customInstall runs after the entry is written, and the uninstaller deletes the whole entry.
  const sec = read(TPL + 'installSection.nsh');
  assert.ok(sec.indexOf('!insertmacro registryAddInstallInfo') < sec.indexOf('!insertmacro customInstall'));
  assert.match(read(TPL + 'uninstaller.nsh'), /DeleteRegKey SHELL_CONTEXT "\$\{UNINSTALL_REGISTRY_KEY\}"/);
});

// The R015 list: the same names as EF Dubldit's, less what Komanda keeps (Local Storage, Local State).
const CACHE_DIRS = ['Cache', 'Code Cache', 'GPUCache', 'GrShaderCache', 'ShaderCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'GPUPersistentCache', 'blob_storage', 'Network', 'Shared Dictionary', 'SharedStorage', 'Session Storage', 'IndexedDB', 'Service Worker', 'WebStorage', 'Extension State', 'Crashpad'];
const CACHE_FILES = ['DIPS', 'DIPS-wal', 'DIPS-journal', 'SharedStorage-wal', 'declarative_performance_observer.db', 'declarative_performance_observer.db-journal', 'Preferences', 'lockfile', '.updaterId'];

test("an uninstall answered No, or /S, removes Electron's own folders and files by name, and nothing else", () => {
  assert.deepEqual(macro('komandaDeleteCaches'), [
    ...CACHE_DIRS.map((c) => `RMDir /r "\${DIR}\\${c}"`),
    ...CACHE_FILES.map((c) => `Delete "\${DIR}\\${c}"`),
  ]);
  const un = macro('customUnInstall');
  const keep = un.indexOf('keepbook:');
  const at = un.indexOf('!insertmacro komandaDeleteCaches "$APPDATA\\ef-komanda"');
  assert.ok(keep > 0 && at > keep, 'after the question: on No, and on /S, whose answer is No');
  // In the person's own folders when installed for everyone, and put back after.
  assert.equal(un[at - 2], 'SetShellVarContext current');
  assert.equal(un[at + 2], 'SetShellVarContext all');
  // Skipped when /KEEP_APP_DATA is given, which the new installer always gives the old uninstaller.
  assert.deepEqual(un.slice(at - 7, at - 3), ['ClearErrors', '${GetParameters} $R0', '${GetOptions} $R0 "/KEEP_APP_DATA" $R1', '${if} ${Errors}']);
  // And it is inside "not an update": the last ${ifNot} ${isUpdated} before it is still open.
  const upd = un.lastIndexOf('${ifNot} ${isUpdated}', at);
  assert.ok(upd >= 0 && !un.slice(upd, at).includes('${endIf}'), 'inside ${ifNot} ${isUpdated}');
});

test("the person's own files are never in the list, and EF Tools is not touched by it", () => {
  const names = macro('komandaDeleteCaches').map((l) => l.replace(/^(RMDir \/r|Delete) "\$\{DIR\}\\/, '').replace(/"$/, ''));
  for (const mine of ['window-state.json', 'maps.json', 'komanda-report.log', 'komanda.log', 'Local Storage', 'Local State', 'EF Tools', 'ef-tools.db']) {
    assert.ok(!names.includes(mine), mine + ' stays');
  }
  // No wildcard: every line names one folder or one file.
  for (const n of names) assert.doesNotMatch(n, /[*?]/);
  // The app's own files that are kept, as main.js names them.
  const m = read('main.js');
  assert.match(m, /'window-state\.json'/);
  assert.match(m, /'komanda-report\.log'/);
});

test('report only, kept true: another EF app shows as on this PC only when its program is really there', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'r14 '));
  try {
    const dir = path.join(root, 'EF Tools', 'apps');
    fs.mkdirSync(dir, { recursive: true });
    // The shared book is there, and Opys' note names a program that is not: it is not shown.
    fs.writeFileSync(path.join(root, 'EF Tools', 'ef-tools.db'), '');
    const gone = path.join(root, 'Program Files', 'EF Opys', 'EF Opys.exe');
    fs.writeFileSync(path.join(dir, 'opys.json'), JSON.stringify({ version: 1, name: 'EF Opys', app_version: '0.1.0', program: gone, launch: gone, updated: '2026-12-20T09:00:00-05:00' }));
    delete require.cache[require.resolve('../src/apps')];
    const A = require('../src/apps');
    const list = A.detect({ dir, list: [] });
    assert.deepEqual(
      list.map((a) => [a.id, a.found]),
      [['imagetool', false]]
    );
    // The program comes back: now it shows, found.
    fs.mkdirSync(path.dirname(gone), { recursive: true });
    fs.writeFileSync(gone, '');
    assert.deepEqual(
      A.detect({ dir, list: [] }).map((a) => [a.id, a.found]),
      [
        ['imagetool', false],
        ['opys', true],
      ]
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  // The only words on screen about another app being there come from that same `found`.
  const s = read('renderer/settings.js');
  assert.match(s, /a\.found \? 'Found on this PC' : 'Not found on this PC'/);
  const side = read('renderer/main.js');
  assert.match(side, /a\.found \? null : h\('span', \{ class: 'osub' \}, 'Not installed'\)/);
  // No screen code reads the book for another app's name.
  for (const f of fs.readdirSync(path.join(ROOT, 'renderer')).filter((n) => n.endsWith('.js'))) {
    assert.doesNotMatch(read('renderer/' + f), /\b(Dubldit|Opys)\b/, f + ' names no unreleased app');
  }
});
