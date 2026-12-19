// The other-apps list (design-specs\other-apps-list.md, Piece 5). Image Tool is released and always
// shows. Dubldit and Opys are not released and show only when found on this PC (DEC-020). The order
// is the family's. Apps find each other through %USERPROFILE%\EF Tools\apps\<app>.json, and until
// an app writes its note Komanda looks in the usual program folders, as it always did.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// A pretend PC: program folders with the given installs, and an apps folder with the given notes.
function pc(installs, notes = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc '));
  const env = { LOCALAPPDATA: path.join(root, 'Local'), ProgramFiles: path.join(root, 'Program Files') };
  env['ProgramFiles(x86)'] = path.join(root, 'Program Files (x86)');
  const made = {};
  for (const [where, folder, exe] of installs) {
    const d = path.join(env[where], ...(where === 'LOCALAPPDATA' ? ['Programs', folder] : [folder]));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, exe), '');
    made[exe] = path.join(d, exe);
  }
  const dir = path.join(root, 'EF Tools', 'apps');
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, body] of Object.entries(notes)) {
    const text = typeof body === 'function' ? body(root, made) : body;
    fs.writeFileSync(path.join(dir, id + '.json'), typeof text === 'string' ? text : JSON.stringify(text));
  }
  const keep = {};
  for (const k of Object.keys(env)) {
    keep[k] = process.env[k];
    process.env[k] = env[k];
  }
  delete require.cache[require.resolve('../src/apps')];
  const A = require('../src/apps');
  const list = A.detect({ dir });
  for (const k of Object.keys(env)) process.env[k] = keep[k];
  return { list, root, dir, A, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const shown = (l) => l.map((a) => [a.name, a.found]);

test('nothing installed: only EF Image Tool shows, marked not installed, with its own page', () => {
  const p = pc([]);
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  assert.equal(p.list[0].page, 'https://www.eyalf.com/efimagetool.html', 'its own page, not the front page (DEC-110 item 3)');
  p.done();
});

test('the order is the family\u2019s: Dubldit, Image Tool, Opys (Komanda leaves itself out)', () => {
  const p = pc([
    ['ProgramFiles', 'EF Opys', 'EF Opys.exe'],
    ['LOCALAPPDATA', 'EF Image Tool', 'EF Image Tool.exe'],
    ['LOCALAPPDATA', 'EF Dubldit', 'EF Dubldit.exe'],
  ]);
  assert.deepEqual(shown(p.list), [
    ['EF Dubldit', true],
    ['EF Image Tool', true],
    ['EF Opys', true],
  ]);
  assert.ok(!p.list.some((a) => /Komanda/.test(a.name)));
  p.done();
});

test('an app that is not released shows only when it is on this PC, and is never shown as not installed', () => {
  const p = pc([['ProgramFiles', 'EF Opys', 'EF Opys.exe']]);
  assert.deepEqual(shown(p.list), [
    ['EF Image Tool', false],
    ['EF Opys', true],
  ]);
  for (const a of p.A.APPS) if (!a.released) assert.equal(a.page, '', a.name + ' has no page to open until it is released');
  p.done();
});

test('the apps folder: a note that names a program that is there counts as installed, wherever it is', () => {
  const p = pc([], {
    dubldit: (root) => {
      const exe = path.join(root, 'Somewhere Else', 'EF Dubldit.exe');
      fs.mkdirSync(path.dirname(exe), { recursive: true });
      fs.writeFileSync(exe, '');
      return { version: 1, name: 'EF Dubldit', app_version: '0.2.0', program: exe, launch: exe, updated: '2026-12-19T10:00:00.000Z' };
    },
  });
  assert.deepEqual(shown(p.list), [
    ['EF Dubldit', true],
    ['EF Image Tool', false],
  ]);
  assert.match(p.list[0].path, /Somewhere Else/);
  assert.equal(p.list[0].launch, '', 'a plain program path is started as a program');
  p.done();
});

test('the apps folder: a Store copy\u2019s Windows app ID is kept for starting it', () => {
  const id = 'EyalFilkovsky.EFImageTool_abcdefghjkmnp!EFImageTool';
  const p = pc([], {
    imagetool: (root) => {
      const exe = path.join(root, 'WindowsApps', 'EF Image Tool.exe');
      fs.mkdirSync(path.dirname(exe), { recursive: true });
      fs.writeFileSync(exe, '');
      return { version: 1, name: 'EF Image Tool', app_version: '1.1.0', program: exe, launch: id, updated: 'x' };
    },
  });
  assert.deepEqual(shown(p.list), [['EF Image Tool', true]]);
  assert.equal(p.list[0].launch, id);
  p.done();
});

test('the apps folder: a note whose program is gone, a half-written note and a wrong-shaped note count for nothing', () => {
  const gone = { version: 1, name: 'EF Opys', app_version: '0.3.2', program: 'C:\\Nowhere\\EF Opys.exe', launch: 'x', updated: 'x' };
  let p = pc([], { opys: gone, dubldit: '{ "version": 1, "prog', imagetool: { version: 2, program: 'C:\\x.exe' } });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]], 'none of the three notes makes an app installed');
  p.done();
  // A note that can't be used falls back to the usual folders, so an installed app still shows.
  p = pc([['ProgramFiles', 'EF Opys', 'EF Opys.exe']], { opys: gone });
  assert.deepEqual(shown(p.list), [
    ['EF Image Tool', false],
    ['EF Opys', true],
  ]);
  p.done();
  // A note may not point at anything but a program file with a full path.
  p = pc([], { dubldit: { version: 1, program: 'notepad.exe' }, opys: (root) => ({ version: 1, program: path.join(root, 'EF Tools') }) });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  p.done();
});

test('Komanda writes its own note safely: komanda.json through a .tmp file, in the spec\u2019s shape', () => {
  const p = pc([]);
  fs.rmSync(p.dir, { recursive: true, force: true }); // the folder is made if it is not there
  const exe = path.join(p.root, 'Program Files', 'EF Komanda', 'EF Komanda.exe');
  const r = p.A.writeOwn({ dir: p.dir, version: '1.8.0', program: exe, launch: exe, now: new Date('2026-12-19T15:00:00Z') });
  assert.equal(r.ok, true);
  assert.deepEqual(fs.readdirSync(p.dir), ['komanda.json'], 'no .tmp file is left');
  const text = fs.readFileSync(path.join(p.dir, 'komanda.json'), 'utf8');
  assert.deepEqual(JSON.parse(text), {
    version: 1,
    name: 'EF Komanda',
    app_version: '1.8.0',
    program: exe,
    launch: exe,
    updated: '2026-12-19T15:00:00.000Z',
  });
  assert.deepEqual(Object.keys(JSON.parse(text)), ['version', 'name', 'app_version', 'program', 'launch', 'updated']);
  // Another app's note is never touched, and a second start writes over Komanda's own.
  fs.writeFileSync(path.join(p.dir, 'opys.json'), 'theirs');
  p.A.writeOwn({ dir: p.dir, version: '1.8.1', program: exe });
  assert.equal(fs.readFileSync(path.join(p.dir, 'opys.json'), 'utf8'), 'theirs');
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.dir, 'komanda.json'), 'utf8')).app_version, '1.8.1');
  // A folder that can't be written stops nothing.
  const blocked = path.join(p.root, 'a file');
  fs.writeFileSync(blocked, '');
  assert.equal(p.A.writeOwn({ dir: path.join(blocked, 'apps'), version: '1.8.0', program: exe }).ok, false);
  p.done();
});

test('a Store copy puts its Windows app ID in the note', () => {
  const { storeAppId, isAppId } = require('../src/apps');
  const id = storeAppId('C:\\Program Files\\WindowsApps\\EyalFilkovsky.EFKomanda_1.8.0.0_x64__abcdefghjkmnp\\app\\EF Komanda.exe');
  assert.equal(id, 'EyalFilkovsky.EFKomanda_abcdefghjkmnp!EFKomanda');
  assert.equal(isAppId(id), true);
  assert.equal(storeAppId('C:\\Program Files\\EF Komanda\\EF Komanda.exe'), null, 'a direct-download copy has none');
  assert.equal(isAppId('C:\\Program Files\\EF Opys\\EF Opys.exe'), false);
  const m = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(m, /OtherApps\.writeOwn\(\{ version: app\.getVersion\(\), program: exe, launch: OtherApps\.storeAppId\(exe\) \|\| exe \}\)/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.appx.applicationId, 'EFKomanda');
});

test('no retired names and no "in development" notes anywhere in the list', () => {
  const p = pc([
    ['ProgramFiles', 'EF Opys', 'EF Opys.exe'],
    ['LOCALAPPDATA', 'EF Dubldit', 'EF Dubldit.exe'],
  ]);
  assert.doesNotMatch(JSON.stringify(p.list), /Wrangler|Data Wrangle|Kartka|Call Sheet Studio|In development/i);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'apps.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /Wrangler|In development/i);
  p.done();
});

// The round icons: Branding's hand-tuned 24 px files (outbox\branding\R002-artifacts, DEC-149) and
// Design's 36 and 48 px files (design-specs\other-apps-list\icons, DEC-126), byte for byte.
const ICONS = {
  'dubldit-24.png': '5df64c8b0f1bfcbfd31cc2f8b12b31013147e1542d13c3b399f802bf82aeb390',
  'dubldit-36.png': 'b616c3c57f4f94c6fc874ead45eb7a788f472d34c5f2d2ed3964c08cdb5e154f',
  'dubldit-48.png': '889f184fe110ad73d42edd99e611a2d18eb90768a064808867baafb29f1f97d2',
  'imagetool-24.png': 'e89f77b567ea98c66c1ada3fd1ca837dc69677f8e173ff51833ab719194204cf',
  'imagetool-36.png': '1fd39eca5dc147b10de3a568556e0215ab29e26d44ecc554c559d9fe66ad64d9',
  'imagetool-48.png': 'c55c75e751e80ac673a06299e824f82aac9c79f6e2b5ed6a4c774e3e16b47551',
  'opys-24.png': '595ad2ca93beb4c7f87797dacd3838ab5528dd3b885f1a0a984d51484bc5db7c',
  'opys-36.png': '1e1de5f0725649e5789585058a821d251a44fb10647f03299e643cd52227108c',
  'opys-48.png': '74ab536e3a4b6e8b330e0cde76fae60c33c30dcb940514834f4ca4f20b0ce80f',
};
test('every app in the list has its three round icons, the approved files byte for byte, and no old one is left', () => {
  const dir = path.join(__dirname, '..', 'renderer', 'appicons');
  assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(ICONS).sort());
  for (const [f, want] of Object.entries(ICONS)) {
    const b = fs.readFileSync(path.join(dir, f));
    assert.equal(crypto.createHash('sha256').update(b).digest('hex'), want, f);
    const px = Number(/-(\d+)\.png$/.exec(f)[1]);
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [px, px], f + ' is ' + px + ' px square');
  }
  const { APPS } = require('../src/apps');
  for (const a of APPS) for (const px of [24, 36, 48]) assert.ok(ICONS[`${a.id}-${px}.png`], a.name + ' at ' + px);
});
