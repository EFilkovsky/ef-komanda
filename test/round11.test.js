// R011: the fixes from the R010 screen round. Unit tests; the screens are in test/ui/round11.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const R = require('../src/report');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

// ---- Finding 2: the report log hears what was done, in counts and kinds only ----

test('R011 finding 2: what an api call did becomes a fixed label and a count, never a name', () => {
  const cases = [
    [['personSave', [{ first: 'Dana', last: 'Reyes' }], { ok: true, id: 'p1' }], { label: 'person_added' }],
    [['personSave', [{ id: 'p1', first: 'Dana' }], { ok: true, id: 'p1' }], null], // an edit is not an add
    [['peopleBulk', [['a', 'b'], 'delete'], { ok: true, count: 2 }], { label: 'people_deleted', count: 2 }],
    [['peopleBulk', [['a'], 'archive'], { ok: true, count: 1 }], { label: 'people_archived', count: 1 }],
    [['peopleBulk', [['a'], 'restore'], { ok: true, count: 1 }], { label: 'people_restored', count: 1 }],
    [['peopleBulk', [['a'], 'tag', 'gaffer'], { ok: true, count: 1 }], null],
    [['personArchive', ['p1', true], { ok: true }], { label: 'people_archived', count: 1 }],
    [['personArchive', ['p1', false], { ok: true }], { label: 'people_restored', count: 1 }],
    [['personDelete', ['p1'], { ok: true }], { label: 'people_deleted', count: 1 }],
    [['projectsBulk', [['x'], 'delete'], { ok: true, count: 1 }], { label: 'projects_deleted', count: 1 }],
    [['locationDelete', ['l1'], { ok: true }], { label: 'locations_deleted', count: 1 }],
    [['projectSave', [{ name: 'Public Square' }], { ok: true, id: 'x' }], { label: 'project_added' }],
    [['locationSave', [{ name: 'F.M. Kirby Center' }], { ok: true, id: 'l' }], { label: 'location_added' }],
    [['backupNow', [], { ok: true, results: [{ ok: true }] }], { label: 'backup_made' }],
    [['backupNow', [], { ok: true, skipped: true }], null],
    [['backupNow', [], { ok: false, error: 'Add a backup location first.' }], { label: 'backup_failed' }],
    [['undoDo', [], { ok: true }], { label: 'undone' }],
    [['peopleAll', [{}], { ok: false, error: 'boom', code: 'SQLITE_BUSY', thrown: true }], { label: 'action_failed', err: 'SQLITE_BUSY' }],
    [['personSave', [{ first: 'Dana' }], { ok: false, error: 'A person needs at least a name.' }], null],
    [['peopleAll', [{}], [{ first: 'Dana' }]], null], // a read says nothing
  ];
  for (const [[name, args, r], want] of cases) assert.deepEqual(R.activity(name, args, r), want, name + ' ' + JSON.stringify(args));
  // Every label activity can give is a fixed word on the list.
  for (const [[name, args, r]] of cases) {
    const a = R.activity(name, args, r);
    if (a) assert.ok(R.LABELS[a.label], a.label + ' is on the list');
  }
});

test('R011 finding 2: a busy book leaves a log a person could learn from, and the zip still holds no name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r11 '));
  const log = path.join(dir, 'komanda-report.log');
  R.note(log, 'started', { version: '1.8.0' });
  const did = [
    ['personSave', [{ first: 'Dana', last: 'Reyes', phone: '570-555-0142' }], { ok: true, id: 'p1' }],
    ['personSave', [{ first: 'Milo', last: 'Brandt' }], { ok: true, id: 'p2' }],
    ['peopleBulk', [['p1'], 'archive'], { ok: true, count: 1 }],
    ['personArchive', ['p1', false], { ok: true }],
    ['peopleBulk', [['p1', 'p2'], 'delete'], { ok: true, count: 2 }],
    ['locationSave', [{ name: 'F.M. Kirby Center', address: '71 Public Square' }], { ok: true, id: 'l1' }],
    ['backupNow', [], { ok: true, results: [{ ok: true }] }],
    ['backupNow', [], { ok: false, error: 'The folder C:\\Users\\eyal\\Backups is not reachable.' }],
  ];
  for (const [n, a, r] of did) {
    const x = R.activity(n, a, r);
    if (x) R.note(log, x.label, { count: x.count, err: x.err });
  }
  R.note(log, 'backup_failed', { err: Object.assign(new Error('no space on C:\\Users\\eyal'), { code: 'ENOSPC' }) });
  const r = R.save({ folder: dir, logFile: log, version: '1.8.0', windows: 'Windows 11 24H2' });
  assert.ok(r.ok, JSON.stringify(r));
  // Read the zip back: two files, and the log names what happened.
  const buf = fs.readFileSync(r.file);
  const files = {};
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const method = buf.readUInt16LE(at + 8);
    const size = buf.readUInt32LE(at + 18);
    const nlen = buf.readUInt16LE(at + 26);
    const xlen = buf.readUInt16LE(at + 28);
    const name = buf.toString('utf8', at + 30, at + 30 + nlen);
    const data = buf.subarray(at + 30 + nlen + xlen, at + 30 + nlen + xlen + size);
    files[name] = (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
    at += 30 + nlen + xlen + size;
  }
  assert.deepEqual(Object.keys(files).sort(), ['about.txt', 'komanda-report-log.txt']);
  const text = files['komanda-report-log.txt'];
  for (const w of [
    'Komanda started (version 1.8.0)',
    'a person was added',
    'people were archived (1)',
    'people were taken out of the archive (1)',
    'people were deleted (2)',
    'a location was added',
    'a backup was made',
    'a backup could not be made',
    'a backup could not be made: ENOSPC',
  ])
    assert.ok(text.includes(w), w);
  assert.doesNotMatch(text, /Dana|Reyes|Milo|Brandt|Kirby|Public Square|570-555|Users|eyal|C:\\/);
});

test('R011 finding 2: main.js notes every api call through Report.activity, and backups made on close and by the timer', () => {
  const m = read('main.js');
  assert.match(m, /const r = await dispatch\(name, args\);[\s\S]{0,300}Report\.activity\(name, args, r\)/);
  assert.match(m, /else if \(r && r\.ok && !r\.skipped\) note\('backup_made'\);/);
  assert.match(m, /if \(r && r\.ok && !r\.skipped\) note\('backup_made'\);/);
});

// ---- Finding 1 and DEC-171 item 5: Report a problem ----

test('R011 finding 1: after the file is saved, Komanda always shows where to send it', () => {
  const x = read('renderer/extras.js');
  const box = x.slice(x.indexOf('async function reportProblem()'), x.indexOf('// ---- side bar ----'));
  assert.match(box, /close\(\);\s*\/\/[^\n]*\n(\s*\/\/[^\n]*\n)*\s*reportSent\(r\.name, !r\.mailed\);/);
  assert.doesNotMatch(box, /if \(!r\.mailed\)/, 'the box no longer waits for Windows to say no email opened');
  for (const w of [
    "'No email program opened'",
    "'Your report is saved'",
    '`Attach it to the email that opened. If no email opened, send it from any email you use, to ${REPORT_TO}. Say what happened in the email.`',
    "'Copy the address'",
  ])
    assert.ok(box.includes(w), w);
});

test('DEC-171 item 5: Komanda\u2019s own "holds none of" line, and the approved words for a save that fails', () => {
  const x = read('renderer/extras.js');
  assert.ok(x.includes("'The file holds none of your book, contacts, file names or project names.'"));
  assert.ok(!x.includes('footage'));
  assert.ok(x.includes('The file could not be saved, because Windows did not let EF Komanda save in the Downloads folder. Check that the folder is not read-only, then try again.'));
  assert.ok(x.includes('The file could not be saved, because the Downloads folder could not be found. Check that the folder is there, then try again.'));
  assert.ok(x.includes("'The file could not be saved in the Downloads folder. Try again in a moment.'"));
  assert.match(read('src/report.js'), /code === 'ENOENT' \? 'nofolder'/);
});

// ---- Finding 7: Quick add's example is a real public place ----

test('R011 finding 7: Quick add\u2019s example is a real public place, and the private-looking one is gone everywhere', () => {
  const p = read('renderer/people.js');
  assert.ok(p.includes("'Example: Ava Stone, Gaffer, 570-555-0142, ava@site.com, 71 Public Square, Wilkes-Barre PA 18701'"));
  const walk = (d) =>
    fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
      if (['node_modules', '.git', 'dist'].includes(e.name)) return [];
      const f = path.join(d, e.name);
      return e.isDirectory() ? walk(f) : [f];
    });
  for (const f of walk('.')) {
    if (!/\.(js|html|css|md|json|txt|nsh|yml)$/.test(f) || f.endsWith('round11.test.js')) continue;
    const t = read(f);
    assert.ok(!/Maggies|18411/.test(t), f);
  }
});

// ---- Finding 14: the backups line counts only this book's copies ----

test('R011 finding 14: "copies kept" counts this book\u2019s own copies, the ones the newest-10 rule keeps', () => {
  const b = read('src/backup.js');
  assert.match(b, /const count = mine \? files\.filter\(\(f\) => bookOf\(f\.full\) === mine\)\.length : files\.length;/);
});

// ---- Finding 10: the map service draws a light map for Light ----

test('R011 finding 10: the map asks for its look, and both map pages read it', () => {
  assert.match(read('renderer/map.js'), /'scheme=' \+ scheme/);
  for (const f of ['server/public/map.html', 'worker/worker.js'])
    assert.match(read(f), /colorScheme: new URLSearchParams\(location\.search\)\.get\('scheme'\) === 'light' \? 'LIGHT' : 'DARK'/, f);
});

// ---- Finding 9: scrollbars follow the look ----

test('R011 finding 9: Windows\u2019 scrollbars follow the look', () => {
  const css = read('renderer/styles.css');
  assert.match(css, /html,\nbody \{\n {2}color-scheme: dark;\n\}/);
  assert.match(css, /html:has\(body\.light\),\nbody\.light \{\n {2}color-scheme: light;\n\}/);
});
