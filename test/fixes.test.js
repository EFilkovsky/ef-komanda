// One test for each fix in the audit's fix list that can be checked without Electron. Each
// test is named after its fix (A01, B07, ...), so a failure says which change came undone.
// The screens have their own tests in test/ui/screens.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const H = require('./helpers');

// Runs a snippet in a fresh Node process with its own time zone. A time zone cannot be
// changed reliably once a process has started.
const inZone = (tz, body) =>
  execFileSync(process.execPath, ['-e', body], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  }).trim();

test('A01 the call handler refuses what it does not know, and tells a slip from a breakage', async () => {
  const { makeDispatch } = require('../src/dispatch');
  const log = [];
  const call = makeDispatch(
    {
      add: (a, b) => ({ ok: true, sum: a + b }),
      taken: () => {
        throw new Error('That name is taken.');
      },
      locked: () => {
        throw Object.assign(new Error('locked'), { code: 'LOCKED' });
      },
      bug: () => undefined.x,
      disk: () => {
        throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
      },
      notAFunction: 5,
    },
    (line) => log.push(line)
  );

  assert.deepEqual(await call('add', [2, 3]), { ok: true, sum: 5 });
  for (const [name, args] of [
    ['nope', []],
    ['constructor', []],
    ['toString', []],
    ['notAFunction', []],
    [5, []],
    ['add', 'ab'],
    ['add', undefined],
  ]) {
    const r = await call(name, args);
    assert.equal(r.ok, false, String(name));
    assert.equal(r.code, 'UNKNOWN_ACTION', String(name));
    assert.ok(!r.thrown);
  }
  const taken = await call('taken', []);
  assert.equal(taken.error, 'That name is taken.');
  assert.ok(!taken.thrown, 'a sentence meant for the screen is not a breakage');
  assert.equal((await call('locked', [])).error, 'Unlock first.');
  assert.equal(log.length, 0, 'none of that is worth a line in the log');

  const bug = await call('bug', []);
  assert.equal(bug.ok, false);
  assert.equal(bug.thrown, true);
  assert.doesNotMatch(bug.error, /undefined|Cannot read/, 'the raw JavaScript message stays out of the screen');
  assert.equal(log.length, 1);
  assert.match(log[0], /^api bug: TypeError/);
  const disk = await call('disk', []);
  assert.equal(disk.thrown, true);
  assert.equal(disk.error, 'The disk is full, so that could not be saved.');
});

test('A04 openApp starts only an app Komanda itself found', async () => {
  const t = await H.seeded();
  let started = 0;
  t.ui.openApp = () => {
    started++;
    return { ok: true };
  };
  const r = await t.api.openApp('C:\\Windows\\System32\\calc.exe');
  assert.deepEqual(r, { ok: false, error: 'That app is not on this PC.' });
  assert.equal(started, 0);
});

test('A05 a file path is used only if Komanda handed it out', async () => {
  const t = await H.seeded();
  const f = path.join(t.dir, 'people.csv');
  fs.writeFileSync(f, 'First Name,Last Name\r\nMira,Kowalski\r\n');
  const lost = /lost track of that file/;

  const a = await t.api.importPath(f);
  assert.equal(a.ok, false);
  assert.match(a.error, lost);
  const b = await t.api.restorePreview(f, H.PW);
  assert.equal(b.ok, false);
  assert.match(b.error, lost);
  await assert.rejects(() => t.api.mailSend({ me: 'me@example.com', to: ['x@example.com'], subject: 's', html: '<p>h</p>', files: [f] }), {
    code: 'NOT_GRANTED',
  });
  await assert.rejects(() => t.api.csvPick('locations', f), { code: 'NOT_GRANTED' });

  t.ui.grantPath(f); // what a file dialog, a drop on the window or the Recent list does
  const ok = await t.api.importPath(f);
  assert.equal(ok.ok, true);
  assert.equal(ok.total, 1);

  assert.equal((await t.api.prefSet('recent', [f])).ok, false, 'the page cannot write the Recent list itself');
  assert.equal(typeof t.api.recentAdd, 'undefined');
});

test('A07 three calls that took whatever they were given', async () => {
  const t = await H.seeded();
  const bdir = H.withBackupDir(t);
  const before = t.B.places()[0];
  await t.api.backupPlaceChange(before.id, { id: 'x', path: 'C:\\', name: 'Renamed' });
  assert.deepEqual(t.B.places()[0], { ...before, name: 'Renamed' });
  assert.equal(t.B.places()[0].path, bdir);

  assert.equal((await t.api.photoSet('person', t.personId, 'data:text/html;base64,AAAA')).ok, false);
  const big = 'data:image/png;base64,' + Buffer.alloc(1024 * 1024 + 10).toString('base64');
  assert.equal((await t.api.photoSet('person', t.personId, big)).ok, false);
  const tiny = 'data:image/png;base64,' + Buffer.from([137, 80, 78, 71]).toString('base64');
  assert.equal((await t.api.photoSet('person', t.personId, tiny)).ok, true);

  assert.equal((await t.api.savePng('x', 123)).ok, false);
  const s = await t.api.backupSchedule({ freq: 'hourly; rm -rf', time: '25:99', onClose: 'yes' });
  assert.ok(s, 'a schedule made of nonsense is tidied or refused, never thrown');
});

test('A08 the map service address must be https, or this PC', async () => {
  const t = await H.seeded();
  const MP = require('../src/mapsproxy');
  MP.init(path.join(t.dir, 'maps'));
  const builtIn = MP.status().effective;
  for (const bad of [
    'http://example.com',
    'http://localhost.evil.example',
    'https://user:pw@example.com',
    'javascript:alert(1)',
    'ftp://example.com',
  ]) {
    assert.equal(MP.setProxy(bad).ok, false, bad);
    assert.equal(MP.status().effective, builtIn, bad);
  }
  assert.equal(MP.setProxy('http://127.0.0.1:8787').ok, true);
  assert.equal(MP.status().effective, 'http://127.0.0.1:8787');
  assert.equal(MP.setProxy('https://maps.example.org/').ok, true);
  assert.equal(MP.setProxy('off').ok, true);
  assert.equal(MP.setProxy('').ok, true);
  assert.equal(MP.status().effective, builtIn);
});

test('A10 the saved mail password stays with its own server, and encryption is required', async () => {
  const t = await H.seeded();
  const nm = require('nodemailer');
  const made = [];
  const real = nm.createTransport;
  nm.createTransport = (o) => {
    made.push(o);
    return { sendMail: async () => ({ accepted: ['x'] }), verify: async () => true, close() {} };
  };
  try {
    t.core.state.platform.safe = { encrypt: (s) => Buffer.from('enc:' + s), decrypt: (b) => String(b).slice(4) };
    await t.api.profileSave({ email: 'me@gmail.com', smtp: { provider: 'gmail', user: 'me@gmail.com', pass: 'gmail-app-password' } });

    const other = await t.api.mailTest({ provider: 'custom', host: 'smtp.somewhere-else.example', port: 587 }, 'me@gmail.com');
    assert.equal(other.ok, false);
    assert.match(other.error, /Add your email app password/);
    assert.equal(made.length, 0, 'nothing was sent anywhere');

    const typed = await t.api.mailTest(
      { provider: 'custom', host: 'smtp.somewhere-else.example', port: 587, pass: 'typed-for-this-server' },
      'me@gmail.com'
    );
    assert.equal(typed.ok, true);
    const own = await t.api.mailSend({ me: 'me@gmail.com', to: ['x@example.com'], subject: 's', html: '<p>h</p>' });
    assert.equal(own.ok, true);

    assert.ok(
      !made.some((o) => o.host !== 'smtp.gmail.com' && o.auth.pass === 'gmail-app-password'),
      'the Gmail password never goes to another server'
    );
    const elsewhere = made.find((o) => o.host === 'smtp.somewhere-else.example');
    assert.equal(elsewhere.requireTLS, true);
    assert.equal(elsewhere.tls.minVersion, 'TLSv1.2');
  } finally {
    nm.createTransport = real;
  }
});

test('A11 call sheet values are escaped', async () => {
  const t = await H.seeded();
  const evil = '<img src=x onerror=alert(1)>';
  const a = await t.api.csHtml(t.projectId, '2026-10-09', { times: { crew_call: evil } }, {});
  assert.ok(!a.includes(evil));
  assert.ok(a.includes('&lt;img'));
  const b = await t.api.csHtml(t.projectId, '</span><b id=inj>x</b>', {}, {});
  assert.ok(!b.includes('<b id=inj>'));
  const ok = await t.api.csHtml(t.projectId, '2026-10-09', { times: { crew_call: '06:30' } }, {});
  assert.ok(ok.includes('6:30 AM'), 'an ordinary time still prints');
});

test('B01 deleting a project takes everything of it along, and can be undone', async () => {
  const t = await H.seeded();
  const plId = t.D.q('SELECT id FROM prod_locations')[0].id;
  await t.api.placeCostSet(plId, { fee: 500 });
  const count = (sql) => t.D.q(sql)[0].n;

  await t.api.projectDelete(t.projectId);
  assert.equal(count('SELECT COUNT(*) n FROM callsheets'), 0);
  assert.equal(count("SELECT COUNT(*) n FROM priv WHERE kind='cost'"), 0);
  const u = await t.api.undoInfo();
  assert.equal(u.ok, true);
  assert.equal(u.label, 'the delete');
  await t.api.undoDo();
  assert.equal(count('SELECT COUNT(*) n FROM productions'), 1);
  assert.equal(count('SELECT COUNT(*) n FROM callsheets'), 1);
  assert.equal(count("SELECT COUNT(*) n FROM priv WHERE kind='cost'"), 1);

  // An import and a rename across a list can be undone too.
  const f = path.join(t.dir, 'in.csv');
  fs.writeFileSync(f, 'First Name,Last Name\r\nMira,Kowalski\r\n');
  t.ui.grantPath(f);
  const pre = await t.api.importPath(f);
  await t.api.importApply(pre.rows);
  assert.equal((await t.api.undoInfo()).label, 'the import');
  await t.api.listAdd('depts', 'Electric');
  await t.api.listRetag('depts', 'Electric', 'Lighting');
  assert.equal((await t.api.undoInfo()).label, 'the rename');

  // Merging two people who are both a contact of the same place leaves one contact row.
  const twin = (await t.api.personSave({ first: 'Ava', mi: 'M', last: 'Stone' })).id;
  await t.api.contactAdd({ locationId: t.locationId, personId: twin, label: 'Manager' });
  await t.api.merge(t.personId, twin);
  assert.equal(count('SELECT COUNT(*) n FROM location_contacts'), 1);
});

test('B02 imports are all-or-nothing, and nameless rows are refused', async () => {
  const t = await H.seeded();
  const names = (table) => t.D.q(`SELECT name FROM ${table} ORDER BY name`).map((x) => x.name);

  // The second row cannot be stored (notes is not text), so the first must not stay either.
  await assert.rejects(async () =>
    t.api.csvApply('locations', [{ name: 'Nay Aug Park' }, { name: 'Steamtown National Historic Site', notes: { not: 'text' } }])
  );
  assert.deepEqual(names('locations'), ["Rosie's Diner"]);
  const projBefore = names('productions');
  await assert.rejects(async () =>
    t.api.csvApply('projects', [
      { name: 'Second Film', days: ['2026-11-01'], locations: [] },
      { name: 'Third Film', days: [{ not: 'a date' }], locations: [] },
    ])
  );
  assert.deepEqual(names('productions'), projBefore, 'the first project did not stay behind');
  const fine = await t.api.csvApply('projects', [{ name: 'Second Film', days: ['2026-11-01'], locations: ['Nay Aug Park'] }]);
  assert.equal(fine.added, 1);

  assert.equal((await t.api.locationSave({ name: '  ' })).ok, false);
  assert.equal((await t.api.contactAdd({ locationId: t.locationId, name: '  ' })).ok, false);

  // A key that is not a column is ignored, however it is spelled.
  const hid = t.D.q('SELECT id FROM history')[0].id;
  const r = await t.api.historyUpdate(hid, { constructor: 1, __proto__: { x: 1 }, character: 'Engineer' });
  assert.equal(r.ok, true);
  assert.equal(t.D.q('SELECT character FROM history WHERE id=?', hid)[0].character, 'Engineer');
});

test('B03 the import preview picks the same person the slow scan picked', async () => {
  const t = await H.seeded();
  const N = require('../src/names');
  let seed = 7;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const F = ['Ava', 'Luis', 'Mira', 'Jon', 'Sam', 'Dee', 'Ana Maria', 'J.'],
    L = ['Stone', 'Ortega', 'Kowalski', 'Lee', "O'Brien", 'van Dyk'],
    MI = ['', '', 'M', 'J'];
  const person = (i) => ({
    first: F[rnd(F.length)],
    mi: MI[rnd(MI.length)],
    last: L[rnd(L.length)],
    phone: rnd(3) ? `570-55${rnd(10)}-0${rnd(10)}${rnd(10)}${rnd(10)}` : '',
    email: rnd(3) ? `p${rnd(150)}@example.com` : '',
    i,
  });
  const csv = (list) =>
    ['First Name,MI,Last Name,Phone,Email', ...list.map((p) => [p.first, p.mi, p.last, p.phone, p.email].join(','))].join('\r\n');

  // 400 people into the book, duplicates and all.
  const first = path.join(t.dir, 'first.csv');
  fs.writeFileSync(first, csv(Array.from({ length: 400 }, (_, i) => person(i))));
  t.IO.importApply(t.IO.importPreview(first).rows.map((r) => ({ ...r, action: 'add' })));

  // 400 more rows, some of them the same people again.
  const second = path.join(t.dir, 'second.csv');
  fs.writeFileSync(
    second,
    csv(
      Array.from({ length: 400 }, (_, i) =>
        rnd(3) === 0 ? { first: 'Uniq' + i, mi: '', last: 'Person', phone: '', email: '' } : person(i)
      )
    )
  );
  const got = t.IO.importPreview(second).rows;

  // The rule, by a plain scan (fix D01 of part 4 added the names): the first person in book order
  // with the same email or phone and a name that agrees, otherwise the first with the same name.
  // Without either, a row higher up in the file that is the same person by the same two tests
  // hands on its match. Without that too, the first person with the same email or phone is shown,
  // as a question only.
  const digits = (s) => {
    const d = String(s || '').replace(/\D/g, '');
    return d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  };
  const people = t.D.q('SELECT id,name,first,mi,last,phone,email FROM people');
  const direct = (p, r) =>
    (r.email && p.email && p.email.toLowerCase() === r.email.toLowerCase()) ||
    (digits(r.phone).length >= 10 && digits(p.phone) === digits(r.phone));
  const done = [];
  const slow = (r) => {
    const m = people.find((p) => direct(p, r) && N.namesAgree(p, r)) || people.find((p) => N.sameName(p, r));
    if (m) {
      done.push({ r, match: m, shares: false, dupOf: null });
      return m;
    }
    const up = done.find((x) => direct(x.r, r) && N.namesAgree(x.r, r)) || done.find((x) => N.sameName(x.r, r));
    if (up) {
      const root = up.dupOf != null ? done[up.dupOf] : up;
      const match = root.shares ? null : root.match;
      done.push({ r, match, shares: false, dupOf: done.indexOf(root) });
      return match;
    }
    const other = people.find((p) => direct(p, r)) || null;
    done.push({ r, match: other, shares: !!other, dupOf: null });
    return other;
  };
  assert.equal(got.length, 400);
  let matched = 0;
  for (const r of got) {
    const want = slow(r);
    assert.equal(r.match ? r.match.id : null, want ? want.id : null, `row ${r.i}: ${r.name}`);
    assert.equal(!!r.shares, done[done.length - 1].shares, `row ${r.i}: ${r.name}, offered as a question or not`);
    if (want) matched++;
  }
  assert.ok(matched > 100 && matched < 400, 'the sample has both kinds of row');
});

test('B04 a failed backup clears up after itself, and old mail folders are swept', async () => {
  const t = await H.seeded();
  const bdir = H.withBackupDir(t);
  const real = fs.renameSync;
  let failed = 0;
  fs.renameSync = (a, b) => {
    if (String(a).endsWith('.part') && !failed) {
      failed++;
      throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    }
    return real(a, b);
  };
  const putBack = () => {
    fs.renameSync = real;
  };
  try {
    await t.B.runNow({ force: true });
  } catch {
    /* the failure itself is not the point */
  } finally {
    putBack();
  }
  assert.equal(failed, 1, 'the failure was really injected');
  assert.deepEqual(
    fs.readdirSync(bdir).filter((f) => f.endsWith('.part')),
    []
  );
  const again = await t.B.runNow({ force: true });
  assert.equal(again.ok, true);
  assert.equal(H.komandaFiles(bdir).length, 1);

  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-mail-'));
  fs.writeFileSync(path.join(old, 'Call Sheet.pdf'), 'x');
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  fs.utimesSync(old, twoHoursAgo, twoHoursAgo);
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-mail-'));
  t.B.sweepTemp();
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(fresh), true, 'one still in use is left alone');
  fs.rmSync(fresh, { recursive: true, force: true });
});

test('B05 a file is looked at before the book is swapped for it', async () => {
  const t = await H.seeded();
  const db = () => t.core.state.db;

  // Restore: a backup that needs a newer layout is refused with the book still open.
  t.DB.setMeta(db(), 'needs_layout', '2');
  const future = path.join(t.dir, 'future.komanda');
  await t.B.saveCopy(future);
  t.DB.setMeta(db(), 'needs_layout', '1');
  assert.throws(() => t.B.restoreApply(future, H.PW, false), /newer EF Komanda/);
  assert.equal(t.D.peopleAll().length, 1, 'the book in use is untouched and still open');
  const good = path.join(t.dir, 'good.komanda');
  await t.B.saveCopy(good);
  assert.equal(t.B.restoreApply(good, H.PW, false).ok, true);

  // Use a book from a folder: a file that is not a book is refused.
  const bad = path.join(t.dir, 'bad');
  fs.mkdirSync(bad);
  fs.writeFileSync(path.join(bad, 'ef-tools.db'), 'not a database');
  const folderBefore = t.DB.dataDir(null);
  assert.equal(t.BK.useFolder(bad).ok, false);
  assert.equal(t.DB.dataDir(null), folderBefore, 'the note of where the book is kept did not change');

  // A network share is refused for both.
  assert.equal(t.BK.moveTo('\\\\server\\share\\x').ok, false);
  assert.equal(t.BK.useFolder('\\\\server\\share\\x').ok, false);
});

test('B06 "today" is the day on the wall, not the day in Greenwich', () => {
  // 5:30 pm in Los Angeles on 3 December is already 4 December in UTC.
  const out = inZone(
    'America/Los_Angeles',
    `
    const RealDate = Date; const at = new RealDate('2026-12-04T01:30:00Z').getTime();
    global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } };
    const H = require('./test/helpers');
    (async () => {
      const t = await H.seeded();
      await t.api.dayAdd(t.projectId, '2026-12-03', 'Typed');
      const h = await t.api.home();
      console.log(JSON.stringify({ today: h.today, next: h.next && h.next.date, inDays: h.next && h.next.inDays }));
    })();`
  );
  assert.deepEqual(JSON.parse(out.split('\n').pop()), { today: '2026-12-03', next: '2026-12-03', inDays: 0 });
});

test('B07 settings and map lookups neither cancel Undo nor get rolled back by it', async () => {
  const t = await H.seeded();
  await t.api.locationDelete(t.locationId);
  assert.equal((await t.api.undoInfo()).ok, true);

  // What happens by itself right after: a column width is remembered, the map finds an address.
  await t.api.prefSet('cols_people', { order: ['name'] });
  await t.api.geoSave('340 N Washington Ave, Scranton, PA 18503', { lat: 41.4086, lon: -75.6621, exact: true });
  await t.api.setTheme('dark');
  assert.equal((await t.api.undoInfo()).ok, true, 'Undo is still on offer');

  await t.api.undoDo();
  assert.equal(t.D.q('SELECT COUNT(*) n FROM locations')[0].n, 1, 'the location is back');
  assert.deepEqual(await t.api.prefGet('cols_people'), { order: ['name'] }, 'the setting saved after the delete is still there');
  assert.ok((await t.api.geoAll())['340 n washington ave, scranton, pa 18503'], 'and so is the map lookup');
  assert.equal((await t.api.status()).theme, 'dark');
  // The people list is read fresh after the swap, not from before it.
  assert.equal((await t.api.peopleAll()).length, 1);
});

test('B08 two indexes, and name parts are filled in for any row that lacks them', async () => {
  const t = await H.seeded();
  const idx = t.D.q("SELECT name FROM sqlite_master WHERE type='index' AND name IN ('pl_p','pl_l') ORDER BY name").map((x) => x.name);
  assert.deepEqual(idx, ['pl_l', 'pl_p']);

  // A row another EF app added, or one left by an upgrade that was cut short.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-test-'));
  let o = t.DB.open(dir);
  o.db.prepare("INSERT INTO people(id,name,first,last) VALUES('p1','Mira J Kowalski',NULL,NULL)").run();
  o.db.close();
  o = t.DB.open(dir);
  const row = o.db.prepare("SELECT first,mi,last FROM people WHERE id='p1'").get();
  o.db.close();
  assert.equal(row.first, 'Mira');
  assert.equal(row.last, 'Kowalski');
});

test('B09 one query where there were hundreds, with the same answers', async () => {
  const t = await H.seeded();
  await t.api.personSave({ ...(await t.api.personGet(t.personId)), phone: '5705550142' });
  const p = await t.api.projectGet(t.projectId);
  assert.deepEqual(Object.keys(p.lines[0]).sort(), [
    'billing',
    'character',
    'credit_title',
    'days',
    'dept',
    'id',
    'include_credit',
    'name',
    'person_id',
    'phone',
    'position',
    'source',
  ]);
  assert.equal(p.lines[0].days, 1);
  assert.match(p.lines[0].phone, /570/);
  const l = await t.api.listsGet();
  assert.deepEqual(Object.keys(l.used).sort(), ['depts', 'jobs', 'kinds', 'tagsPeople', 'tagsPlaces']);
  assert.deepEqual(l.counts.depts, { Electric: 1 });
  // The call sheet still draws from the same project.
  assert.match(await t.api.csHtml(t.projectId, '2026-10-09', await t.api.csGet(t.projectId, '2026-10-09'), {}), /Night Train/);
});

test('B10 the calendar file is the same in every time zone', () => {
  const out = inZone(
    'Pacific/Auckland',
    `
    const fs = require('fs'); const path = require('path');
    const H = require('./test/helpers');
    (async () => {
      const t = await H.seeded();
      await t.api.dayAdd(t.projectId, '2026-10-10', 'Typed');
      const f = path.join(t.dir, 'days.ics');
      t.ui.saveFile = async () => f;
      const r = await t.api.projectIcs(t.projectId);
      const text = fs.readFileSync(f, 'utf8');
      console.log(JSON.stringify({ events: r.events, start: (text.match(/DTSTART;VALUE=DATE:(\\d+)/) || [])[1], end: (text.match(/DTEND;VALUE=DATE:(\\d+)/) || [])[1] }));
    })();`
  );
  assert.deepEqual(JSON.parse(out.split('\n').pop()), { events: 1, start: '20261009', end: '20261011' });
});

// A zip with nothing compressed, enough to hand the spreadsheet reader a sheet written by hand.
function storedZip(files) {
  const table = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const parts = [],
    central = [];
  let off = 0,
    n = 0;
  for (const [name, text] of Object.entries(files)) {
    const nm = Buffer.from(name),
      data = Buffer.from(text),
      sum = crc(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(sum, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(sum, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nm.length, 28);
    ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, data);
    central.push(ch, nm);
    off += 30 + nm.length + data.length;
    n++;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(n, 8);
  end.writeUInt16LE(n, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

test('B11 files from other programs: accents, size, emoji, and the apostrophe guard', async () => {
  const t = await H.seeded();
  // A CSV saved by Excel on Windows is Windows-1252, not UTF-8.
  const win = path.join(t.dir, 'win1252.csv');
  fs.writeFileSync(win, Buffer.from('First Name,Last Name\r\nZo\xeb,M\xfcller\r\n', 'latin1'));
  t.ui.grantPath(win);
  assert.equal((await t.api.importPath(win)).rows[0].name, 'Zoë Müller');

  const huge = path.join(t.dir, 'huge.csv');
  fs.writeFileSync(huge, Buffer.alloc(21 * 1024 * 1024, 'a'));
  t.ui.grantPath(huge);
  const r = await t.api.importPath(huge);
  assert.equal(r.ok, false);
  assert.match(r.error, /too big to bring in/);

  // Excel writes characters outside the basic plane as &#128512; and the reader must give them back.
  const X = require('../src/xlsx');
  const cell = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  const sheet = `<worksheet><sheetData><row r="1">${cell('A1', 'First Name')}${cell('B1', 'Last Name')}</row><row r="2">${cell('A2', 'Joy &#128512;')}${cell('B2', 'Lee &#x1F3AC;')}</row></sheetData></worksheet>`;
  const xf = path.join(t.dir, 'emoji.xlsx');
  fs.writeFileSync(xf, storedZip({ 'xl/worksheets/sheet1.xml': sheet, 'docProps/app.xml': '<x/>' }));
  assert.deepEqual(X.read(xf)[1], ['Joy \u{1F600}', 'Lee \u{1F3AC}']);

  // A phone number that starts with + is guarded with an apostrophe on the way out, so a
  // spreadsheet does not run it as a formula. It has to come back without it.
  const uk = (await t.api.personSave({ first: 'Emma', last: 'Hughes', phone: '+44 20 7946 0958' })).id;
  const out = path.join(t.dir, 'out.csv');
  t.ui.saveFile = async () => out;
  await t.api.exportFile('people', 'csv', [uk]);
  assert.match(fs.readFileSync(out, 'utf8'), /'\+44/, 'the guard is in the file');
  t.ui.grantPath(out);
  const back = (await t.api.importPath(out)).rows.find((x) => /Hughes/.test(x.name));
  assert.ok(back);
  assert.ok(!String(back.phone).includes("'"), 'and gone again after the import');
  assert.equal(String(back.phone).replace(/\D/g, ''), '442079460958');
});

test('B12 dates and postcodes in a list import', async () => {
  const t = await H.seeded();
  const pf = path.join(t.dir, 'projects.csv');
  fs.writeFileSync(pf, 'Name,Days\r\nSecond Film,2026-10-09; 46305; 10/11/2026; next friday; 02/30/2026\r\n');
  t.ui.grantPath(pf);
  const p = await t.api.csvPick('projects', pf);
  assert.equal(p.badDates, 2, 'two cells are not dates, and the screen is told');
  assert.deepEqual(p.rows[0].days, ['2026-10-09', '2026-10-10', '2026-10-11']);

  const lf = path.join(t.dir, 'locations.csv');
  fs.writeFileSync(
    lf,
    'Name,Address,City,ZIP\r\nBuckingham Palace,Buckingham Palace,London,SW1A 1AA\r\nScranton City Hall,340 N Washington Ave,Scranton,18503-1234\r\n'
  );
  t.ui.grantPath(lf);
  const l = await t.api.csvPick('locations', lf);
  assert.equal(l.rows[0].zip, 'SW1A 1AA', 'a postcode that is not a US ZIP is kept as typed');
  assert.match(l.rows[1].zip, /^18503/);
});

test('B13 a contact card survives commas and semicolons', async () => {
  const t = await H.seeded();
  const id = (await t.api.personSave({ first: 'Dana', last: 'Smith, Jr.', email: 'dana@example.com' })).id;
  const cur = await t.api.personGet(id);
  await t.api.personSave({
    ...cur,
    profile: { ...(cur.profile || {}), extra: { street: '2800 E Observatory Rd; Gate 2', city: 'Los Angeles', state: 'CA', zip: '90027' } },
  });
  const out = path.join(t.dir, 'cards.vcf');
  t.ui.saveFile = async () => out;
  await t.api.exportFile('people', 'vcard', [id]);
  const text = fs.readFileSync(out, 'utf8');
  assert.ok(text.includes('N:Smith\\, Jr.;Dana;'), 'the comma in the name is escaped');
  assert.ok(text.includes('2800 E Observatory Rd\\; Gate 2;Los Angeles;CA;90027'), 'the semicolon in the street is escaped');

  t.ui.grantPath(out);
  const row = (await t.api.importPath(out)).rows[0];
  assert.equal(row.last, 'Smith, Jr.');
  assert.equal(row.first, 'Dana');
  assert.equal(row.street, '2800 E Observatory Rd; Gate 2');
  assert.equal(row.city, 'Los Angeles');
});

test('B14 credit groups are matched on whole words', () => {
  const { mapJob } = require('../src/credits');
  const group = (pos) => mapJob('', pos);
  assert.equal(group('Additional Music').cat, 'Music Department', 'not Camera, because of the "dit" inside Additional');
  assert.notEqual(group('Editing Assistant').cat, group('DIT').cat, 'not Camera, because of the "dit" inside Editing');
  assert.notEqual(group('Auditor').cat, group('DIT').cat);
  for (const pos of ['Chairperson', 'Aircraft Pilot', 'Start Coordinator']) {
    const g = group(pos);
    assert.equal(g.check, true, pos + ' is a guess and says so');
  }
  assert.equal(group('DIT').cat, group('Digital Imaging Technician').cat);
  assert.notEqual(group('Hair Stylist').check, true);
  assert.notEqual(group('Craft Services').check, true);
  assert.notEqual(group('Art PA').check, true);
});

test('B16 a bulk delete says whether its safety backup was made', async () => {
  const t = H.freshBook(); // no password: a book that cannot be backed up at all
  const id = (await t.api.personSave({ first: 'Ava', last: 'Stone' })).id;
  const r = await t.api.peopleBulk([id], 'delete');
  assert.equal(r.backup, false);
  assert.ok(r.backupWhy, 'and why not');
  assert.equal((await t.api.undoInfo()).ok, true, 'Undo is what protects this delete');
});

test('B18 a refused save and an impossible merge say so', async () => {
  const t = await H.seeded();
  const cur = await t.api.personGet(t.personId);
  t.D.personSave({ ...cur, credit: 'A. Stone' }); // another window saves first
  const stale = t.D.personSave({ ...cur, credit: 'Ava S.' }, cur.change_no); // then the copy that started from the old version
  // ok: false is what stops the Undo wrapper in src/api.js offering to undo a save that never happened.
  assert.equal(stale.ok, false);
  assert.equal(stale.conflict, true);
  assert.ok(stale.error);
  assert.equal(stale.theirs.id, t.personId);

  const same = await t.api.merge(t.personId, t.personId);
  assert.equal(same.ok, false);
  assert.equal((await t.api.peopleAll()).length, 1, 'merging someone into themselves does not delete them');
  assert.equal((await t.api.merge(t.personId, 'no-such-person')).ok, false);
});

test('B19 a map point from Google is kept for 29 days; one from OpenStreetMap has no limit', async () => {
  const t = await H.seeded();
  const hall = '340 N Washington Ave, Scranton, PA 18503';
  const park = '500 Arthur Ave, Scranton, PA 18510';
  await t.api.geoSave(hall, { lat: 41.4086, lon: -75.6621, exact: true, source: 'google', placeId: 'PID-hall' });
  await t.api.geoSave(park, { lat: 41.4022, lon: -75.6397, exact: false });
  let all = await t.api.geoAll();
  assert.equal(all[hall.toLowerCase()].src, 'google');
  assert.equal(all[park.toLowerCase()].src, 'osm');

  // Thirty days later.
  const raw = t.DB.getJSON(t.core.state.db, 'geo_cache', {});
  for (const k of Object.keys(raw)) raw[k].at = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  t.DB.setJSON(t.core.state.db, 'geo_cache', raw);
  all = await t.api.geoAll();
  assert.equal(all[hall.toLowerCase()], undefined, 'the Google point is no longer handed out');
  assert.ok(all[park.toLowerCase()], 'the OpenStreetMap point is');
  await t.api.geoSave('200 N Washington Ave, Scranton, PA 18503', { lat: 41.4081, lon: -75.6623, exact: true });
  assert.equal(t.DB.getJSON(t.core.state.db, 'geo_cache', {})[hall.toLowerCase()], undefined, 'and the next save removes it from the book');

  // A point saved by an older version has no source: a place id marks it as Google's.
  t.DB.setJSON(t.core.state.db, 'geo_cache', {
    old: { lat: 1, lon: 2, exact: true, placeId: 'PID-x', at: new Date().toISOString() },
    older: { lat: 1, lon: 2, exact: true, placeId: '' },
  });
  all = await t.api.geoAll();
  assert.equal(all.old.src, 'google');
  assert.equal(all.older.src, 'osm');
});

test('R08 capitals: name parts that are also abbreviations are left as names', () => {
  const { fixCase } = require('../renderer/caps');
  assert.equal(fixCase('maria de la cruz'), 'Maria de la Cruz');
  assert.equal(fixCase('co-producer'), 'Co-Producer');
  assert.equal(fixCase('vi nguyen'), 'Vi Nguyen');
  assert.equal(fixCase('xi chen'), 'Xi Chen');
  assert.equal(fixCase('1st ad'), '1st AD', 'real abbreviations still get their capitals');
  assert.equal(fixCase('dp'), 'DP');
});
