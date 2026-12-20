// Report a problem (design-specs\report-a-problem.md, Piece 4): the report log is clean by the way
// it is written, the zip holds about.txt and that log and nothing else, and the words are the spec's.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const R = require('../src/report');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'report '));

// Reads a zip back: [{ name, text }], from its central list.
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end >= 0, 'a zip ends with its end record');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50);
    const packed = buf.readUInt32LE(at + 20),
      size = buf.readUInt32LE(at + 24),
      nameLen = buf.readUInt16LE(at + 28),
      local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString('utf8');
    const dataAt = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = zlib.inflateRawSync(buf.subarray(dataAt, dataAt + packed));
    assert.equal(raw.length, size, name + ' has the size the zip says');
    assert.equal(R.crc32(raw), buf.readUInt32LE(at + 16), name + ' has the check sum the zip says');
    out.push({ name, text: raw.toString('utf8') });
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}

// An error carrying everything that must never reach a report.
function nasty() {
  const e = new Error(
    "ENOENT: no such file or directory, open 'C:\\Users\\Dana Reyes\\EF Tools\\ef-tools.db' for Milo Brandt on Night Shoot"
  );
  e.stack = e.message + '\n    at open (C:\\Users\\Dana Reyes\\AppData\\Local\\Programs\\EF Komanda\\resources\\app.asar\\src\\db.js:41:9)';
  e.path = 'C:\\Users\\Dana Reyes\\EF Tools\\ef-tools.db';
  return e;
}
const PRIVATE = /Dana|Reyes|Milo|Brandt|Night Shoot|Users|EF Tools|ef-tools\.db|app\.asar|[A-Za-z]:\\|\//;

test('the kind of an error is its code or its class name, from a closed set, and never its words', () => {
  assert.equal(R.kindOf(Object.assign(nasty(), { code: 'ENOENT' })), 'ENOENT');
  assert.equal(R.kindOf(Object.assign(new Error('x'), { code: 'SQLITE_CONSTRAINT_UNIQUE' })), 'SQLITE_CONSTRAINT_UNIQUE');
  assert.equal(R.kindOf(new TypeError("Cannot read properties of undefined (reading 'Dana Reyes')")), 'TypeError');
  assert.equal(R.kindOf(nasty()), 'Error');
  assert.equal(R.kindOf('EPERM'), 'EPERM');
  assert.equal(R.kindOf(null), '');
  // Anything that is not one of those shapes says nothing about itself.
  assert.equal(R.kindOf('C:\\Users\\Dana Reyes\\book.db'), 'unknown');
  assert.equal(R.kindOf({ code: 'Dana Reyes', name: 'Milo Brandt' }), 'unknown');
  assert.equal(R.kindOf({ code: 'has space', name: 'DanaReyesError but longer than a class name ever is' }), 'unknown');
  assert.equal(R.kindOf(Object.assign(new Error('x'), { code: 42, name: 'C:\\x' })), 'unknown');
});

test('a line is a time, a fixed label and at most a count and a kind; nothing else has a way in', () => {
  const now = new Date('2026-12-19T15:00:00.000Z');
  assert.equal(R.line('started', { version: '1.8.0', now }), '2026-12-19T15:00:00.000Z Komanda started (version 1.8.0)');
  assert.equal(
    R.line('backup_failed', { err: Object.assign(nasty(), { code: 'ENOSPC' }), now }),
    '2026-12-19T15:00:00.000Z a backup could not be made: ENOSPC'
  );
  assert.equal(R.line('backup_made', { count: 3, now }), '2026-12-19T15:00:00.000Z a backup was made (3)');
  // A label that is not on the list writes nothing, so free text can't be passed as a label.
  assert.equal(R.line('C:\\Users\\Dana Reyes', { now }), '');
  assert.equal(R.line('a new label ' + nasty().message, { now }), '');
  // Whatever is handed over, the private words never show.
  for (const label of Object.keys(R.LABELS)) {
    const s = R.line(label, { err: nasty(), count: 'Dana Reyes', version: 'C:\\Users\\Dana Reyes', extra: nasty().message, now });
    assert.doesNotMatch(s, PRIVATE, label);
    assert.ok(R.cleanLine(s), label + ' reads back as a clean line');
  }
  // No label names a person, a file or a project.
  // One label is a sentence of its own (R015): it may also have a colon and a full stop.
  for (const w of Object.values(R.LABELS)) assert.match(w, /^[A-Za-z][A-Za-z :.-]+$/);
});

test('main.js writes the report log only through fixed labels, with an error, a count or a version', () => {
  const m = read('main.js');
  const calls = [...m.matchAll(/(?<![.\w])note\((.*)\);/g)].map((x) => x[1]);
  assert.ok(calls.length >= 15, 'the notes are there: ' + calls.length);
  for (const a of calls) {
    // The one note that is not a fixed word: what an api call did, through Report.activity, which
    // gives only a label from LABELS, a number and an error's kind (tested below, R011).
    if (a === 'a.label, { count: a.count, err: a.err }') {
      assert.match(m, /const a = Report\.activity\(name, args, r\);\s*if \(a\) note\(a\.label, \{ count: a\.count, err: a\.err \}\);/);
      continue;
    }
    const mm = /^'([a-z_]+)'(?:, \{ (err|count|version): [^{}]+ \})?$/.exec(a);
    assert.ok(mm, 'note(' + a + ') passes a fixed label and at most one plain fact');
    assert.ok(R.LABELS[mm[1]], mm[1] + ' is on the list');
  }
  // The zip is made from the report log, never from komanda.log.
  assert.match(m, /Report\.save\(\{ folder: app\.getPath\('downloads'\), logFile: reportLogFile\(\), version: app\.getVersion\(\) \}\)/);
  assert.match(m, /const reportLogFile = \(\) => path\.join\(app\.getPath\('userData'\), 'komanda-report\.log'\);/);
  assert.doesNotMatch(read('src/report.js').replace(/\/\/.*$/gm, ''), /komanda\.log/);
  // The order of steps: save, show the file, then the email.
  const save = m.slice(m.indexOf('reportSave: async'), m.indexOf('reportShow:'));
  assert.ok(save.indexOf('Report.save(') < save.indexOf('shell.showItemInFolder(r.file)'));
  assert.ok(save.indexOf('shell.showItemInFolder(r.file)') < save.indexOf('shell.openExternal(r.mail.url)'));
});

test('the log in a report: the last 14 days only, and only lines in the clean shape', () => {
  const dir = tmp();
  const file = path.join(dir, 'komanda-report.log');
  const now = new Date('2026-12-19T15:00:00.000Z');
  const days = (n) => new Date(now.getTime() - n * 24 * 3600 * 1000);
  assert.equal(R.recent(file, now), '', 'no log yet');
  R.note(file, 'started', { version: '1.8.0', now: days(20) });
  R.note(file, 'backup_failed', { err: 'ENOSPC', now: days(15) });
  R.note(file, 'started', { version: '1.8.0', now: days(13) });
  R.note(file, 'crash', { err: new TypeError('x'), now: days(1) });
  assert.equal(R.note(file, 'not a label', { now }), false);
  // Lines someone, or something else, put in the file by hand.
  fs.appendFileSync(file, '2026-12-18T10:00:00.000Z start-up: Error: ENOENT, open C:\\Users\\Dana Reyes\\EF Tools\\ef-tools.db\n');
  fs.appendFileSync(file, '2026-12-18T10:00:01.000Z a backup could not be made: C:\\Users\\Dana Reyes\n');
  fs.appendFileSync(file, '2026-12-18T10:00:02.000Z a backup could not be made: ENOSPC and Dana Reyes\n');
  fs.appendFileSync(file, 'Dana Reyes, Grip, 570-555-0101\n');
  const got = R.recent(file, now);
  assert.deepEqual(got.trim().split('\r\n'), [
    days(13).toISOString() + ' Komanda started (version 1.8.0)',
    days(1).toISOString() + ' an error Komanda did not expect: TypeError',
  ]);
  assert.doesNotMatch(got, PRIVATE);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the report log does not grow for ever', () => {
  const dir = tmp();
  const file = path.join(dir, 'komanda-report.log');
  fs.writeFileSync(file, '2026-12-01T00:00:00.000Z Komanda closed\n'.repeat(8000));
  R.note(file, 'started', { version: '1.8.0' });
  const size = fs.statSync(file).size;
  assert.ok(size <= 256 * 1024, 'at most 256 KB, was ' + size);
  assert.match(fs.readFileSync(file, 'utf8'), /Komanda started \(version 1\.8\.0\)\n$/, 'the newest line is kept');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the zip: about.txt and the log, nothing else, under the spec\u2019s file name', () => {
  const dir = tmp();
  const logFile = path.join(dir, 'komanda-report.log');
  const now = new Date(2026, 11, 13, 11, 42, 7);
  R.note(logFile, 'started', { version: '1.8.0', now: new Date(now.getTime() - 3600000) });
  R.note(logFile, 'backup_failed', { err: Object.assign(nasty(), { code: 'ENOSPC' }), now: new Date(now.getTime() - 60000) });
  // The full log sits beside it, with everything in it. It must not get in.
  fs.writeFileSync(path.join(dir, 'komanda.log'), nasty().stack);
  const out = path.join(dir, 'Downloads');
  const r = R.save({ folder: out, logFile, version: '1.8.0', now, windows: 'Windows 11 24H2' });
  assert.equal(r.ok, true);
  assert.equal(r.name, 'EF Komanda - Problem report - 2026-12-13 11-42.zip');
  assert.deepEqual(fs.readdirSync(out), [r.name], 'one file, and no .part left');
  const files = unzip(fs.readFileSync(r.file));
  assert.deepEqual(
    files.map((f) => f.name),
    ['about.txt', 'komanda-report-log.txt']
  );
  assert.equal(files[0].text, 'EF Komanda\r\nVersion 1.8.0\r\nWindows version: Windows 11 24H2\r\nMade 2026-12-13 11:42\r\n');
  assert.match(files[1].text, /Komanda started \(version 1\.8\.0\)\r\n.* a backup could not be made: ENOSPC\r\n$/);
  for (const f of files) assert.doesNotMatch(f.text, PRIVATE, f.name);
  assert.doesNotMatch(fs.readFileSync(r.file).toString('latin1'), /Dana|Reyes|Milo|Night Shoot/, 'not even in the zip\u2019s own bytes');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an empty log: the file is still made, with about.txt alone', () => {
  const dir = tmp();
  const r = R.save({ folder: dir, logFile: path.join(dir, 'none.log'), version: '1.8.0', windows: 'Windows 11 24H2' });
  assert.equal(r.ok, true);
  assert.deepEqual(
    unzip(fs.readFileSync(r.file)).map((f) => f.name),
    ['about.txt']
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a folder that can\u2019t be written: no half file is left, and the answer says why in one word', () => {
  const dir = tmp();
  const blocked = path.join(dir, 'a file');
  fs.writeFileSync(blocked, '');
  const r = R.save({ folder: path.join(blocked, 'Downloads'), logFile: path.join(dir, 'x.log'), version: '1.8.0', windows: 'W' });
  assert.equal(r.ok, false);
  assert.ok(['full', 'locked', 'other'].includes(r.why));
  assert.deepEqual(Object.keys(r).sort(), ['ok', 'why'], 'no path and no Windows error text comes back');
  assert.deepEqual(fs.readdirSync(dir), ['a file']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the email that opens, word for word', () => {
  const name = 'EF Komanda - Problem report - 2026-12-13 11-42.zip';
  const m = R.email({ version: '1.8.0', windows: 'Windows 11 24H2', name });
  assert.equal(m.to, 'eftoolssupport@eyalfilkovsky.com');
  assert.equal(m.subject, 'EF Komanda 1.8.0 problem report');
  assert.deepEqual(m.body.split('\r\n'), [
    'Hi Eyal,',
    '',
    'What happened:',
    '',
    'What I was doing just before:',
    '',
    'The file EF Komanda - Problem report - 2026-12-13 11-42.zip is in my Downloads folder. I attached it to this email.',
    '',
    'EF Komanda 1.8.0 on Windows 11 24H2',
  ]);
  const u = new URL(m.url);
  assert.equal(u.protocol, 'mailto:');
  assert.equal(decodeURIComponent(u.pathname), m.to);
  assert.equal(u.searchParams.get('subject'), m.subject);
  assert.equal(u.searchParams.get('body'), m.body);
});

test('the Windows version is said the way people know it', () => {
  assert.equal(R.windowsVersion('10.0.26100', 'win32'), 'Windows 11 24H2');
  assert.equal(R.windowsVersion('10.0.26200', 'win32'), 'Windows 11 25H2');
  assert.equal(R.windowsVersion('10.0.22631', 'win32'), 'Windows 11 23H2');
  assert.equal(R.windowsVersion('10.0.19045', 'win32'), 'Windows 10 22H2');
  assert.equal(R.windowsVersion('10.0.27000', 'win32'), 'Windows 11 (build 27000)');
  assert.equal(R.windowsVersion('10.0.18363', 'win32'), 'Windows 10 (build 18363)');
  assert.equal(R.windowsVersion('nonsense', 'win32'), 'Windows');
});

test('the box\u2019s words are the spec\u2019s, and the old box that copied text for the contact page is gone', () => {
  const x = read('renderer/extras.js');
  const box = x.slice(x.indexOf('async function reportProblem()'), x.indexOf('// ---- side bar ----'));
  for (const words of [
    "'Report a problem'",
    "'EF Komanda saves one file for you to attach to an email to EF Tools support.'",
    "'IN THE FILE'",
    '`EF Komanda version ${info.version}`',
    '`Windows version: ${info.windows}`',
    'Komanda\\u2019s own log of the last 14 days: what it did, and any errors. The log holds counts and kinds of errors only, such as',
    'No file names, paths, people\\u2019s names or project names',
    "'The file holds none of your book, contacts, file names or project names.'",
    "'Next, Komanda shows the file in its folder and opens a new email. Attach the file, say what happened, and send it.'",
    "'Save file and write email'",
    "'Cancel'",
    "'Saving...'",
    "'The file could not be saved, because the Downloads folder is full. Free some space, then try again.'",
    "'Try again'",
    "'No email program opened'",
    '`The file is saved in your Downloads folder as ${name}.`',
    '`Send it from any email you use, to ${REPORT_TO}. Say what happened in the email.`',
    "'Copy the address'",
    "'Show the file'",
    "'Close'",
  ])
    assert.ok(box.includes(words), words);
  assert.match(x, /const REPORT_TO = 'eftoolssupport@eyalfilkovsky\.com';/);
  assert.doesNotMatch(box, /textarea|#contact|Copy report|Copy only|navigator\.userAgent|K\.page/);
  // The example in the box is a line the log can really hold.
  const ex = /such as "([^"]+)"/.exec(box)[1];
  assert.ok(R.cleanLine('2026-12-19T15:00:00.000Z ' + ex), ex);
});
