// The other-apps list (design-specs\other-apps-list.md, Piece 5). Image Tool is released and always
// shows. Dubldit and Opys are not released and show only when found on this PC (DEC-020). The order
// is the family's. Apps find each other through %USERPROFILE%\EF Tools\apps\<app>.json (section 7b).
// An app with no file is looked for in Windows' Start menu list, by its full name, and a Store
// copy is checked against that list by its app ID (section 7c). No folder is ever searched.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STORE_KOMANDA = 'EyalFilkovsky.EFKomanda_5pafnz24pgr2t!EFKomanda';
const STORE_IMAGETOOL = 'EyalFilkovsky.EFImageTool_abcdefghjkmnp!EFImageTool';
const row = (name, id) => ({ name, id });

// A pretend PC: an apps folder with the given notes, and Windows' Start menu list as last read
// (null: not read yet). installs: program folders that exist on the disk, which must count for
// nothing by themselves.
function pc({ notes = {}, list = null, installs = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc '));
  const env = { LOCALAPPDATA: path.join(root, 'Local'), ProgramFiles: path.join(root, 'Program Files') };
  env['ProgramFiles(x86)'] = path.join(root, 'Program Files (x86)');
  for (const [where, folder, exe] of installs) {
    const d = path.join(env[where], ...(where === 'LOCALAPPDATA' ? ['Programs', folder] : [folder]));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, exe), '');
  }
  const dir = path.join(root, 'EF Tools', 'apps');
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, body] of Object.entries(notes)) {
    const text = typeof body === 'function' ? body(root) : body;
    fs.writeFileSync(path.join(dir, id + '.json'), typeof text === 'string' ? text : JSON.stringify(text));
  }
  const keep = {};
  for (const k of Object.keys(env)) {
    keep[k] = process.env[k];
    process.env[k] = env[k];
  }
  delete require.cache[require.resolve('../src/apps')];
  const A = require('../src/apps');
  const found = A.detect({ dir, list });
  for (const k of Object.keys(env)) process.env[k] = keep[k];
  return { list: found, root, dir, A, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const shown = (l) => l.map((a) => [a.name, a.found]);
// A whole note for a direct-download copy whose program is really there.
const direct =
  (name, exeName, where = 'Somewhere Else') =>
  (root) => {
    const exe = path.join(root, where, exeName);
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '');
    return { version: 1, name, app_version: '1.0.0', program: exe, launch: exe, updated: '2026-12-19T15:40:12-05:00' };
  };

test('nothing installed: only EF Image Tool shows, marked not installed, with its own page', () => {
  const p = pc();
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  assert.equal(p.list[0].page, 'https://www.eyalf.com/efimagetool.html', 'its own page, not the front page (DEC-110 item 3)');
  p.done();
});

test('the order is the family\u2019s: Dubldit, Image Tool, Opys (Komanda leaves itself out)', () => {
  const p = pc({
    list: [
      row('EF Opys', 'opys.id'),
      row('EF Komanda', STORE_KOMANDA),
      row('EF Image Tool', 'imagetool.id'),
      row('EF Dubldit', 'dubldit.id'),
    ],
  });
  assert.deepEqual(shown(p.list), [
    ['EF Dubldit', true],
    ['EF Image Tool', true],
    ['EF Opys', true],
  ]);
  assert.ok(!p.list.some((a) => /Komanda/.test(a.name)));
  p.done();
});

test('an app that is not released shows only when it is on this PC, and is never shown as not installed', () => {
  const p = pc({ list: [row('EF Opys', 'opys.id')] });
  assert.deepEqual(shown(p.list), [
    ['EF Image Tool', false],
    ['EF Opys', true],
  ]);
  for (const a of p.A.APPS) if (!a.released) assert.equal(a.page, '', a.name + ' has no page to open until it is released');
  p.done();
});

test('step 1, a direct-download copy: its file names a program; installed when the program is there, and nothing else is looked at', () => {
  let p = pc({ notes: { dubldit: direct('EF Dubldit', 'EF Dubldit.exe') } });
  assert.deepEqual(shown(p.list), [
    ['EF Dubldit', true],
    ['EF Image Tool', false],
  ]);
  assert.match(p.list[0].path, /Somewhere Else/);
  assert.equal(p.list[0].launch, '', 'a plain program path is started as a program');
  p.done();
  // The program is gone: not installed, even though Windows' list still names the app. The file
  // has the last word for a direct-download copy.
  const gone = (root) => {
    const exe = path.join(root, 'Nowhere', 'EF Opys.exe');
    return { version: 1, name: 'EF Opys', app_version: '0.3.2', program: exe, launch: exe, updated: 'x' };
  };
  p = pc({ notes: { opys: gone }, list: [row('EF Opys', 'opys.id')] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  p.done();
});

test('step 1, a Store copy: its file names an app ID; installed while Windows\u2019 list holds that ID, whatever became of the program path', () => {
  // The path in the file is from an older Store version and is gone: a Store update moves the package.
  const note = {
    version: 1,
    name: 'EF Image Tool',
    app_version: '1.1.0',
    program: 'C:\\Program Files\\WindowsApps\\EyalFilkovsky.EFImageTool_1.1.0.0_x64__abcdefghjkmnp\\app\\EF Image Tool.exe',
    launch: STORE_IMAGETOOL,
    updated: '2026-12-19T15:40:12-05:00',
  };
  let p = pc({ notes: { imagetool: note }, list: [row('EF Image Tool', STORE_IMAGETOOL)] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', true]]);
  assert.equal(p.list[0].launch, STORE_IMAGETOOL, 'the app ID is kept for starting it');
  assert.equal(p.list[0].path, null, 'its program is never run directly');
  p.done();
  // Windows removed the Store copy without an uninstaller, so the file stays. The ID is no longer
  // in the list: not installed. The file is left alone.
  p = pc({ notes: { imagetool: note }, list: [row('EF Komanda', STORE_KOMANDA)] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  assert.ok(fs.existsSync(path.join(p.dir, 'imagetool.json')), 'the reader never removes the file');
  p.done();
  // The list has not been read yet: not installed until the next read.
  p = pc({ notes: { imagetool: note } });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  p.done();
  // The ID is matched whole, ignoring capitals.
  p = pc({ notes: { imagetool: note }, list: [row('EF Image Tool', STORE_IMAGETOOL.toUpperCase())] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', true]]);
  p.done();
});

test('step 2, no file: Windows\u2019 Start menu list, by the app\u2019s full name exactly, ignoring capitals', () => {
  let p = pc({ list: [row('EF Image Tool', 'C:\\Users\\dana\\AppData\\Local\\Programs\\EF Image Tool\\EF Image Tool.exe')] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', true]]);
  assert.equal(
    p.list[0].launch,
    'C:\\Users\\dana\\AppData\\Local\\Programs\\EF Image Tool\\EF Image Tool.exe',
    'the entry\u2019s app ID is kept to open it'
  );
  assert.equal(p.list[0].path, null);
  assert.equal(p.list[0].exe, 'EF Image Tool.exe');
  p.done();
  p = pc({ list: [row('ef image tool', 'x.id')] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', true]]);
  p.done();
  // Only the whole name: "EF Image Tool Help" and "EF Opys Uninstall" are not the apps.
  p = pc({ list: [row('EF Image Tool Help', 'a'), row('EF Opys Uninstall', 'b'), row('EF Dubldit (old)', 'c'), row('EF', 'd')] });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]]);
  p.done();
});

test('a broken file counts as no file at all: the list decides, and the file is never changed', () => {
  // Half-written, the wrong version, and one that names something that is not a program file.
  const rest = { name: 'EF Dubldit', app_version: '0.2.0', launch: 'x', updated: 'x' };
  const broken = {
    dubldit: '{ "version": 1, "prog',
    imagetool: { version: 2, name: 'EF Image Tool', app_version: '1', program: 'C:\\x.exe', launch: 'C:\\x.exe', updated: 'x' },
    opys: { version: 1, ...rest, program: 'notepad.exe' },
  };
  let p = pc({ notes: broken });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]], 'none of the three makes an app installed');
  p.done();
  p = pc({ notes: broken, list: [row('EF Dubldit', 'd.id'), row('EF Image Tool', 'i.id'), row('EF Opys', 'o.id')] });
  assert.deepEqual(shown(p.list), [
    ['EF Dubldit', true],
    ['EF Image Tool', true],
    ['EF Opys', true],
  ]);
  assert.equal(fs.readFileSync(path.join(p.dir, 'dubldit.json'), 'utf8'), '{ "version": 1, "prog', 'left as it was');
  p.done();
  // A file that lacks any one key counts as no file, even when its program is there (section 7b).
  for (const missing of ['name', 'app_version', 'program', 'launch', 'updated']) {
    p = pc({
      notes: {
        opys: (root) => {
          const whole = direct('EF Opys', 'EF Opys.exe')(root);
          delete whole[missing];
          return whole;
        },
      },
    });
    assert.deepEqual(shown(p.list), [['EF Image Tool', false]], 'without "' + missing + '"');
    p.done();
  }
});

test('a folder alone never makes an app installed: no folder is searched', () => {
  const p = pc({
    installs: [
      ['ProgramFiles', 'EF Opys', 'EF Opys.exe'],
      ['LOCALAPPDATA', 'EF Image Tool', 'EF Image Tool.exe'],
      ['LOCALAPPDATA', 'EF Dubldit', 'EF Dubldit.exe'],
    ],
  });
  assert.deepEqual(shown(p.list), [['EF Image Tool', false]], 'a folder left behind by an uninstall is not an install');
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'apps.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /ProgramFiles|LOCALAPPDATA|readdirSync|HKCU|HKLM|reg(\.exe)? query/i, 'no folder and no registry is read');
  p.done();
});

test('Windows\u2019 Start menu list: the one command, read only when needed and at most once a minute', async () => {
  const p = pc();
  const A = p.A;
  assert.equal(
    A.LIST_COMMAND,
    "Get-StartApps | Where-Object { $_.Name -like 'EF *' } | Select-Object Name,AppID | ConvertTo-Json -Compress"
  );
  // What the command prints: nothing, one entry, or several.
  assert.equal(A.parseList(''), null);
  assert.equal(A.parseList('not json'), null);
  assert.deepEqual(A.parseList('{"Name":"EF Komanda","AppID":"' + STORE_KOMANDA + '"}'), [row('EF Komanda', STORE_KOMANDA)]);
  assert.deepEqual(
    A.parseList(
      '\uFEFF[{"Name":"EF Komanda","AppID":"a"},{"Name":"EF Image Tool","AppID":"b"},{"Name":5,"AppID":"c"},{"Name":"EF Opys"}]\r\n'
    ),
    [row('EF Komanda', 'a'), row('EF Image Tool', 'b')]
  );

  let runs = 0;
  let out = '[{"Name":"EF Image Tool","AppID":"i.id"}]';
  const run = async () => {
    runs++;
    return out;
  };
  const t0 = 1000000;
  A.forgetList();
  // Needed: three apps have no file.
  assert.equal(A.needsList({ dir: p.dir }), true);
  assert.deepEqual(await A.refresh({ dir: p.dir, run, now: t0 }), { read: true, ok: true });
  assert.deepEqual(shown(A.detect({ dir: p.dir })), [['EF Image Tool', true]], 'detect uses the list that was read');
  // Again within the minute: not read, the last list is used.
  out = '[{"Name":"EF Opys","AppID":"o.id"}]';
  assert.equal((await A.refresh({ dir: p.dir, run, now: t0 + 59000 })).read, false);
  assert.equal(runs, 1);
  assert.deepEqual(shown(A.detect({ dir: p.dir })), [['EF Image Tool', true]]);
  // A minute on: read again.
  assert.equal((await A.refresh({ dir: p.dir, run, now: t0 + 60000 })).read, true);
  assert.equal(runs, 2);
  assert.deepEqual(shown(A.detect({ dir: p.dir })), [
    ['EF Image Tool', false],
    ['EF Opys', true],
  ]);
  // The command fails, or gives nothing: the last list read stays.
  out = '';
  assert.deepEqual(await A.refresh({ dir: p.dir, run, now: t0 + 200000 }), { read: true, ok: false });
  assert.deepEqual(shown(A.detect({ dir: p.dir })), [
    ['EF Image Tool', false],
    ['EF Opys', true],
  ]);
  const boom = async () => {
    throw new Error('no PowerShell');
  };
  assert.deepEqual(await A.refresh({ dir: p.dir, run: boom, now: t0 + 400000 }), { read: true, ok: false });
  // Two asks at once are one read.
  runs = 0;
  out = '[{"Name":"EF Opys","AppID":"o.id"}]';
  await Promise.all([A.refresh({ dir: p.dir, run, now: t0 + 600000 }), A.refresh({ dir: p.dir, run, now: t0 + 600000 })]);
  assert.equal(runs, 1);

  // Not needed: every other app has a file that names a program. The command is not run at all.
  for (const [id, name, exe] of [
    ['dubldit', 'EF Dubldit', 'EF Dubldit.exe'],
    ['imagetool', 'EF Image Tool', 'EF Image Tool.exe'],
    ['opys', 'EF Opys', 'EF Opys.exe'],
  ])
    fs.writeFileSync(path.join(p.dir, id + '.json'), JSON.stringify(direct(name, exe)(p.root)));
  assert.equal(A.needsList({ dir: p.dir }), false);
  runs = 0;
  assert.deepEqual(await A.refresh({ dir: p.dir, run, now: t0 + 900000 }), { read: false, why: 'not needed' });
  assert.equal(runs, 0);
  // One of them names a Store copy: needed again.
  const store = { ...direct('EF Image Tool', 'EF Image Tool.exe')(p.root), launch: STORE_IMAGETOOL };
  fs.writeFileSync(path.join(p.dir, 'imagetool.json'), JSON.stringify(store));
  assert.equal(A.needsList({ dir: p.dir }), true);
  A.forgetList();
  p.done();
});

test('the screens ask for the list without waiting for Windows, and only two things are ever started', () => {
  const root = path.join(__dirname, '..');
  const api = fs.readFileSync(path.join(root, 'src', 'api.js'), 'utf8');
  // otherApps answers at once; otherAppsFresh reads the list first, through the main program.
  assert.match(api, /otherApps: \(\) => A\.detect\(\),/);
  assert.match(
    api,
    /otherAppsFresh: async \(\) => \{[^}]*if \(ui\.startList\) await A\.refresh\(\{ run: ui\.startList \}\);\s*return A\.detect\(\);/
  );
  assert.match(api, /ui\.openApp\(a\.path \|\| a\.exe, a\.launch\)/);
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(main, /startList: \(\) => OtherApps\.runList\(\),/);
  // A program path, or Explorer with an app ID. Never a command, a script or a web address.
  assert.match(main, /execFile\('explorer\.exe', \['shell:AppsFolder\\\\' \+ appId\], \{ windowsHide: true \}/);
  const page = fs.readFileSync(path.join(root, 'renderer', 'main.js'), 'utf8');
  assert.match(page, /const apps = await api\('otherApps'\);\s*const bo = /, 'the sidebar is drawn from what is known at once');
  assert.match(page, /window\.addEventListener\('focus', followOtherApps\);/);
  assert.match(page, /api\('otherAppsFresh'\)/);
  // The list is read with the hidden, no-window form of Windows PowerShell.
  const apps = fs.readFileSync(path.join(root, 'src', 'apps.js'), 'utf8');
  assert.match(apps, /\['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', LIST_COMMAND\]/);
  assert.match(apps, /windowsHide: true/);
});

test('Komanda writes its own note safely: komanda.json through a .tmp file, in the spec\u2019s shape', () => {
  const p = pc();
  fs.rmSync(p.dir, { recursive: true, force: true }); // the folder is made if it is not there
  const exe = path.join(p.root, 'Program Files', 'EF Komanda', 'EF Komanda.exe');
  const r = p.A.writeOwn({ dir: p.dir, version: '1.8.0', program: exe, launch: exe, now: new Date('2026-12-19T15:00:00Z') });
  assert.equal(r.ok, true);
  assert.deepEqual(fs.readdirSync(p.dir), ['komanda.json'], 'no .tmp file is left');
  const text = fs.readFileSync(path.join(p.dir, 'komanda.json'), 'utf8');
  const body = JSON.parse(text);
  // "updated" is ISO 8601 in the PC's own time with its offset (section 7b), whatever the zone.
  assert.match(body.updated, /^2026-12-(19|20)T\d\d:\d\d:00[+-]\d\d:\d\d$/);
  assert.equal(new Date(body.updated).getTime(), new Date('2026-12-19T15:00:00Z').getTime(), 'the same moment');
  assert.deepEqual(
    { ...body, updated: '' },
    {
      version: 1,
      name: 'EF Komanda',
      app_version: '1.8.0',
      program: exe,
      launch: exe,
      updated: '',
    }
  );
  // The offset is written for zones behind and ahead of UTC, and for half hours.
  const at = (offsetMinutes) => {
    const d = new Date(2026, 11, 19, 15, 40, 12);
    d.getTimezoneOffset = () => offsetMinutes;
    return p.A.stamp(d);
  };
  assert.equal(at(300), '2026-12-19T15:40:12-05:00');
  assert.equal(at(0), '2026-12-19T15:40:12+00:00');
  assert.equal(at(-330), '2026-12-19T15:40:12+05:30');
  assert.equal(at(210), '2026-12-19T15:40:12-03:30');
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

test('a Store copy puts its program\u2019s path and its Windows app ID in the note', () => {
  const { storeAppId, isAppId } = require('../src/apps');
  const exe = 'C:\\Program Files\\WindowsApps\\EyalFilkovsky.EFKomanda_1.8.0.0_x64__5pafnz24pgr2t\\app\\EF Komanda.exe';
  const id = storeAppId(exe);
  // The ID Windows' own list shows for Eyal's Store copy (other-apps-list.md, section 7c).
  assert.equal(id, STORE_KOMANDA);
  assert.equal(isAppId(id), true);
  assert.equal(storeAppId('C:\\Program Files\\EF Komanda\\EF Komanda.exe'), null, 'a direct-download copy has none');
  assert.equal(isAppId('C:\\Program Files\\EF Opys\\EF Opys.exe'), false);
  const m = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  // program is the running program's own path (never empty); launch is the app ID, or that path.
  assert.match(m, /OtherApps\.writeOwn\(\{ version: app\.getVersion\(\), program: exe, launch: OtherApps\.storeAppId\(exe\) \|\| exe \}\)/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.appx.applicationId, 'EFKomanda');
  // What another app reads from that note: a Store copy, found by its ID in Windows' list.
  const p = pc();
  p.A.writeOwn({ dir: p.dir, version: '1.8.0', program: exe, launch: id });
  const note = JSON.parse(fs.readFileSync(path.join(p.dir, 'komanda.json'), 'utf8'));
  assert.equal(note.program, exe);
  assert.equal(note.launch, STORE_KOMANDA);
  p.done();
});

test('no retired names and no "in development" notes anywhere in the list', () => {
  const p = pc({ list: [row('EF Opys', 'o.id'), row('EF Dubldit', 'd.id')] });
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
