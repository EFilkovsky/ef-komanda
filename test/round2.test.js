// One test or more for each fix of part 4 of the fix list (the second Windows test, 5 December 2026,
// and the uninstall test made with Eyal the same day) that can be checked without Electron. Each
// test is named after its fix (D01, I01, ...), so a failure says which change came undone. The
// screens have their own tests in test/ui/round2.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const H = require('./helpers');
// A stand-in for fetch answers with far less than the real thing; this is the same `global`,
// seen without the type checker's idea of what fetch must be.
const G = /** @type {any} */ (global);

const tmpFile = (name, text) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-round2-')), name);
  fs.writeFileSync(f, text);
  return f;
};
// Brings a file in with the choices the preview proposes, the way Import does.
async function importAsProposed(t, f) {
  t.ui.pickFile = async () => f;
  const r = /** @type {any} */ (await t.api.importPick());
  const res = /** @type {any} */ (await t.api.importApply(r.rows, { file: r.file }));
  return { r, res };
}
async function preview(t, f) {
  t.ui.pickFile = async () => f;
  return /** @type {any} */ (await t.api.importPick());
}
const archiveOf = async (a, id) => ((await a.personGet(id)).archive || []).map((x) => [x.kind, x.value]);
const byName = async (a, name) => (await a.peopleAll()).filter((p) => p.name === name);
// An unlocked book with Cleo Reed in it, as people-4-awkward.csv brought her in.
async function withCleo() {
  const t = H.freshBook();
  await t.api.setupPassword(H.PW);
  const cleo = (await t.api.personSave({ first: 'Cleo', last: 'Reed', phone: '570-555-0103', email: 'cleo.reed@example.com' })).id;
  return { t, a: t.api, cleo };
}
// The tester's put-right.csv, as Phase 3 of the round 2 instructions made it.
const PUT_RIGHT = [
  'First,Last,Phone,Email,State,ZIP',
  'Ann,Lee,Tel: (570) 555-0101 (cell),Ann Lee <Ann.Lee@Example.com>,NJ,7030',
  'Ben,Ito,570-555-0102 x12,mailto:ben@example.com,PA,185031234',
  'Cy,Moss,570-555-0103; 570-555-0104,c@example.com; cy@studio.example.com,PA,n/a',
  'Di,Park,n/a,-,ON,m5v 2t6',
].join('\n');

// ---- D01: a merge is proposed only when the names agree ----

test("D01 the tester's Cy Moss shares only a phone number with Cleo Reed: he comes in as new, and the preview says what they share", async () => {
  const { t, a, cleo } = await withCleo();
  const { r, res } = await importAsProposed(t, tmpFile('put-right.csv', PUT_RIGHT));
  const cy = r.rows.find((x) => x.first === 'Cy');
  assert.equal(cy.action, 'add', 'not "Merge with match"');
  assert.equal(cy.match.name, 'Cleo Reed', 'the person he shares the number with is named');
  assert.equal(cy.shares, 'phone');
  assert.equal(r.same, 0, 'nobody "may already be in your book"');
  assert.equal(r.shared, 1);
  assert.deepEqual([res.added, res.merged, res.skipped], [4, 0, 0]);
  const C = await byName(a, 'Cy Moss');
  assert.equal(C.length, 1, 'Cy Moss has a card of his own');
  assert.equal(C[0].phone, '570-555-0103');
  assert.deepEqual(await archiveOf(a, cleo), [], "nothing of Cy's went into Cleo Reed's card");
});

test('D01 an email shared under another name is asked about too, and "A. Vance" with Ada Vance\'s number is still Ada Vance', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const ada = (await a.personSave({ first: 'Ada', last: 'Vance', phone: '570-555-0101', email: 'ada.vance@example.com' })).id;
  await a.personSave({ first: 'Office', last: 'Manager', phone: '570-555-0900', email: 'office@studio.example.com' });
  const r = await preview(
    t,
    tmpFile(
      'crew.csv',
      [
        'First,MI,Last,Phone,Email',
        'A.,,Vance,(570) 555-0101,',
        'Pia,,Esposito,,office@studio.example.com',
        'Ada,M,Vance,,ADA.VANCE@EXAMPLE.COM',
      ].join('\n')
    )
  );
  assert.deepEqual(
    r.rows.map((x) => [x.name, x.action, x.match && x.match.name, x.shares]),
    [
      ['A. Vance', 'merge', 'Ada Vance', ''],
      ['Pia Esposito', 'add', 'Office Manager', 'email'],
      ['Ada M Vance', 'merge', 'Ada Vance', ''],
    ]
  );
  assert.equal(r.rows[0].match.id, ada);
  assert.deepEqual([r.same, r.shared], [2, 1]);
});

test('D01 two people of different names with one phone number in one file are two cards; "Merge with match" picked by hand still merges', async () => {
  const { t, a, cleo } = await withCleo();
  const f = tmpFile('crew.csv', ['First,Last,Phone,Email', 'Rafe,Goddard,570-555-0777,', 'Yara,Marchetti,570-555-0777,'].join('\n'));
  const { r } = await importAsProposed(t, f);
  assert.deepEqual(
    r.rows.map((x) => [x.name, x.action, x.dupOf]),
    [
      ['Rafe Goddard', 'add', null],
      ['Yara Marchetti', 'add', null],
    ],
    'Yara is not "the same as Rafe Goddard, higher up in this file"'
  );
  assert.equal((await a.peopleAll()).length, 3);
  // Cy Moss again, and the person at the desk says he is Cleo Reed after all.
  const p = await preview(t, tmpFile('put-right.csv', PUT_RIGHT));
  const rows = p.rows.map((x) => (x.first === 'Cy' ? { ...x, action: 'merge' } : x));
  const res = /** @type {any} */ (await a.importApply(rows, { file: p.file }));
  assert.equal(res.merged, 1);
  assert.deepEqual(await archiveOf(a, cleo), [
    ['email', 'c@example.com'],
    ['phone', '570-555-0104'],
    ['email', 'cy@studio.example.com'],
  ]);
  // A row repeating one that only shares a number with someone does not hand that person on.
  const q = await preview(
    t,
    tmpFile('again.csv', ['First,Last,Phone,Email', 'Zed,Quinn,570-555-0103,', 'Zed,Quinn,570-555-0103,zed@example.com'].join('\n'))
  );
  assert.deepEqual(
    q.rows.map((x) => [x.action, x.match && x.match.name, x.shares, x.dupOf]),
    [
      ['add', 'Cleo Reed', 'phone', null],
      ['merge', null, '', 0],
    ]
  );
});

test('D01 the names that can be one person', () => {
  const N = require('../src/names');
  const yes = [
    ['Ada Vance', 'A. Vance'],
    ['Ada Vance', 'Ada M. Vance'],
    ['A Vance', 'Ada Vance'],
    ['Ng', 'Ng'],
  ];
  const no = [
    ['Cy Moss', 'Cleo Reed'],
    ['Ada Vance', 'Ada Moss'],
    ['Ada J. Vance', 'Ada M. Vance'],
    ['Bob Smith', 'Robert Smith'],
    ['J.R. Smith', 'John Smith'],
  ];
  for (const [x, y] of yes) assert.equal(N.namesAgree({ name: x }, { name: y }), true, `${x} / ${y}`);
  for (const [x, y] of no) assert.equal(N.namesAgree({ name: x }, { name: y }), false, `${x} / ${y}`);
});

// ---- D02: the message after an import ----

test('D02 a second number that could be read is reported apart from one that could not', async () => {
  const { t, a } = await withCleo();
  const f = tmpFile(
    'mixed.csv',
    [
      'First,Last,Phone,Email',
      'Cy,Moss,570-555-0110; 570-555-0104,c@example.com; cy@studio.example.com',
      'Vince,Janssen,not a phone,not-an-email',
      'Cleo,Reed,570-555-0103; 570-555-0199,',
    ].join('\n')
  );
  const { res } = await importAsProposed(t, f);
  assert.deepEqual([res.added, res.merged], [2, 1]);
  assert.deepEqual(res.aside, ['Vince Janssen'], 'could not be read');
  assert.deepEqual(res.more, ['Cy Moss'], 'a second number and email, kept');
  const cleo = (await byName(a, 'Cleo Reed'))[0].id;
  assert.deepEqual(await archiveOf(a, cleo), [['phone', '570-555-0199']], 'a merged row keeps its second number too, as before');
});

// ---- D03: Komanda's own people file ----

test("D03 Komanda's own people file opens straight in the preview: its Last project column is passed over", async () => {
  const t = await H.seeded();
  const a = t.api;
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-round2-')), 'EF Komanda people ticked one.csv');
  t.ui.saveFile = async () => out;
  const e = /** @type {any} */ (await a.exportFile('people', 'csv', [t.personId]));
  assert.equal(e.ok, true);
  assert.match(
    fs.readFileSync(out, 'utf8'),
    /^\uFEFF?First name,MI,Last name,Phone,Email,Department,Job,Street,City,State,ZIP,Last project/
  );
  const r = await preview(t, out);
  const used = new Set([...Object.values(r.table.mapping), ...r.table.skip]);
  assert.deepEqual(r.table.skip, [11], 'Last project is the column passed over');
  assert.ok(
    r.table.headers.every((x, i) => used.has(i) || !String(x).trim()),
    'every column is known, so the screen does not ask which is which'
  );
  assert.deepEqual(
    r.rows.map((x) => [x.name, x.action]),
    [['Ava Stone', 'merge']]
  );
});

// ---- D04: road numbers keep their capitals ----

test('D04 a street keeps its road numbers in capitals; names are tidied as before', () => {
  const C = require('../renderer/caps');
  const street = (s) => C.fixCase(s, { street: true });
  assert.equal(street('US-6'), 'US-6');
  assert.equal(street('695 SR 487'), '695 SR 487');
  assert.equal(street('695 PA-487'), '695 PA-487');
  assert.equal(street('us-6'), 'US-6');
  assert.equal(street('500 ARTHUR AVE'), '500 Arthur Ave');
  assert.equal(street('103 spruce st'), '103 Spruce St');
  assert.equal(street('PO BOX 12'), 'PO Box 12');
  assert.equal(street('100 NE MAIN ST'), '100 NE Main St');
  assert.equal(street('RR 2 BOX 40'), 'RR 2 Box 40');
  assert.equal(street('1 I-81 EXIT 180'), '1 I-81 Exit 180');
  assert.equal(street('UNIT 4 OR 5'), 'Unit 4 or 5', 'a state code that is also a word stays a word');
  assert.equal(street('Us-6, Eynon'), 'Us-6, Eynon', 'mixed capitals were typed on purpose and are left alone');
  assert.equal(C.fixCase('SANA HALLORAN'), 'Sana Halloran');
  assert.equal(C.fixCase('ng'), 'Ng');
});

test('D04 the tester\'s locations files keep "US-6" and "695 SR 487", and a people file keeps "NE"', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const f = tmpFile(
    'locations.csv',
    [
      'Name,Address,City,State,ZIP',
      'Archbald Pothole State Park,US-6,Eynon,PA,18403',
      'Ricketts Glen,695 SR 487,Benton,PA,17814',
      'Lowercase,103 spruce st,scranton,pa,18503',
    ].join('\n')
  );
  t.ui.pickFile = async () => f;
  const l = /** @type {any} */ (await a.csvPick('locations'));
  await a.csvApply('locations', l.rows);
  const got = Object.fromEntries((await a.locationsAll()).map((x) => [x.name, x.address]));
  assert.deepEqual(got, { 'Archbald Pothole State Park': 'US-6', 'Ricketts Glen': '695 SR 487', Lowercase: '103 Spruce St' });
  await importAsProposed(t, tmpFile('crew.csv', 'First,Last,Street,City,State,ZIP\nZane,Novak,100 NE MAIN ST,DUNMORE,PA,18512\n'));
  const z = await a.personGet((await byName(a, 'Zane Novak'))[0].id);
  assert.deepEqual([z.profile.extra.street, z.profile.extra.city], ['100 NE Main St', 'Dunmore']);
});

// ---- D05: who the call sheet offers as added to the project ----

// Library, with Petra Shah on it as Boom Operator, and a saved sheet for Fri Dec 11.
async function library() {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const pid = (await a.projectSave({ name: 'Library' })).id;
  await a.dayAdd(pid, '2026-12-11', 'Typed');
  const add = async (first, last, dept, position) => {
    const id = (await a.personSave({ first, last, jobs: [{ dept, position }] })).id;
    await a.historyAddMany({ personId: id, productionIds: [pid], jobs: [{ dept, position }] });
    return id;
  };
  await add('Petra', 'Shah', 'Sound', 'Boom Operator');
  await a.csSave(pid, '2026-12-11', await a.csGet(pid, '2026-12-11'));
  return { t, a, pid, add, day: '2026-12-11' };
}

test('D05 a job changed on the sheet does not offer the person again', async () => {
  const { a, pid, day } = await library();
  const s = await a.csGet(pid, day);
  assert.equal(s.crew.length, 1);
  s.crew[0].position = 'Landscape photographer';
  await a.csSave(pid, day, s);
  assert.deepEqual((await a.csGet(pid, day)).newPeople, [], 'Petra is on the sheet, with another job');
});

test('D05 someone added to the project since the sheet was saved is offered once, and not after the sheet is saved again', async () => {
  const { a, pid, day, add } = await library();
  await add('Kip', 'Capstest', 'Camera', 'Camera Operator');
  await add('Kip', 'Capstest', 'Camera', 'Steadicam Operator'); // a second job: still one person
  let s = await a.csGet(pid, day);
  assert.deepEqual(
    s.newPeople.map((x) => [x.first, x.last, x.position]),
    [
      ['Kip', 'Capstest', 'Camera Operator'],
      ['Kip', 'Capstest', 'Steadicam Operator'],
    ]
  );
  // "Not now", then a change to the sheet: it is saved, and Kip was on the project by then.
  await a.csSave(pid, day, { ...s, notes: 'bring coats' });
  s = await a.csGet(pid, day);
  assert.deepEqual(s.newPeople, []);
  // Petra taken off the sheet on purpose is not offered back either.
  await a.csSave(pid, day, { ...s, crew: [] });
  assert.deepEqual((await a.csGet(pid, day)).newPeople, []);
});

test('D05 a sheet saved before this fix offers only who it does not list, whatever job the sheet gives them', async () => {
  const { t, a, pid, day, add } = await library();
  await add('Zed', 'Ono', 'Grip', 'Key Grip');
  // As an older Komanda saved it: no list of who was on the project, Petra with a changed job.
  const old = JSON.parse(t.D.q('SELECT data FROM callsheets WHERE production_id=?', pid)[0].data);
  delete old.known;
  old.crew[0].position = 'Landscape photographer';
  t.D.run('UPDATE callsheets SET data=? WHERE production_id=?', JSON.stringify(old), pid);
  assert.deepEqual(
    (await a.csGet(pid, day)).newPeople.map((x) => [x.first, x.last]),
    [['Zed', 'Ono']]
  );
});

// ---- D06: the nearest hospital ----

// Stand-ins for the services the look-up asks: the place search (where the place is, and the
// hospitals near it), the weather, and the Overpass service through its plain request. overpass is
// what that service answers, or an Error for a request it turns away.
/** @param {{ overpass?: any, hospitals?: any[] }} [o] */
function fakeServices({ overpass = { elements: [] }, hospitals = [] } = {}) {
  const CS = require('../src/callsheet');
  const was = { fetch: G.fetch, net: { ...CS.net } };
  const asked = [];
  const json = (o) => ({ ok: true, status: 200, json: async () => o });
  CS.net.wait = async () => {};
  CS.net.post = async (url, body, headers) => {
    asked.push({ url, headers });
    if (overpass instanceof Error) throw overpass;
    return overpass;
  };
  G.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('nominatim') && u.includes('hospital')) {
      asked.push({ url: u, headers: init.headers });
      return json(hospitals);
    }
    if (u.includes('nominatim')) return json([{ lat: '41.4090', lon: '-75.6624' }]);
    if (u.includes('open-meteo')) return json({ daily: {} });
    throw new Error('not expected: ' + u);
  };
  return {
    asked,
    restore: () => {
      G.fetch = was.fetch;
      Object.assign(CS.net, was.net);
    },
  };
}
const HOSPITAL = (name, lat, lon, more = {}) => ({
  lat: String(lat),
  lon: String(lon),
  category: 'amenity',
  type: 'hospital',
  name,
  address: { house_number: '1800', road: 'Mulberry Street' },
  extratags: {},
  ...more,
});
const PLACE = { locations: [{ name: 'Albright Memorial Library', address: '500 Vine St, Scranton, PA 18509' }] };

test("D06 the hospital service is asked with the app's name and where it comes from", async () => {
  const t = await H.seeded();
  const f = fakeServices({
    overpass: { elements: [{ lat: 41.4003, lon: -75.6465, tags: { name: 'Geisinger Community Medical Center' } }] },
  });
  try {
    const r = await t.api.csLookup(t.projectId, '2026-12-07', PLACE);
    assert.match(r.auto.er, /^Geisinger Community Medical Center \(\d\.\d mi\)$/, 'no stray comma when there is no street');
    const h = f.asked[0].headers;
    assert.equal(f.asked[0].url, 'https://overpass-api.de/api/interpreter');
    assert.match(h['User-Agent'], /^EFKomanda\/\d+\.\d+\.\d+ \(\+https:\/\/www\.eyalf\.com\)$/);
    assert.equal(h.Referer, 'https://www.eyalf.com/');
    assert.equal(h['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(r.note, undefined);
  } finally {
    f.restore();
  }
});

test('D06 when the hospital service turns the request away, the place search finds the nearest hospital', async () => {
  const t = await H.seeded();
  const f = fakeServices({
    overpass: new Error('overpass-api.de answered 406'),
    hospitals: [
      HOSPITAL('Wayne Memorial Hospital', 41.57, -75.25),
      HOSPITAL('Regional Hospital of Scranton', 41.4064, -75.6576, { address: { house_number: '746', road: 'Jefferson Avenue' } }),
      HOSPITAL('A clinic with no emergency room', 41.409, -75.6624, { extratags: { emergency: 'no' } }),
      { lat: '41.4091', lon: '-75.6625', category: 'highway', type: 'residential', name: 'Hospital Road' },
    ],
  });
  try {
    const r = await t.api.csLookup(t.projectId, '2026-12-07', PLACE);
    assert.equal(r.ok, true);
    assert.match(r.auto.er, /^Regional Hospital of Scranton, 746 Jefferson Avenue \(0\.\d mi\)$/);
    const search = f.asked.find((x) => x.url.includes('nominatim'));
    assert.match(search.url, /q=%5Bhospital%5D/);
    assert.match(search.url, /bounded=1/);
    assert.equal(search.headers.Referer, 'https://www.eyalf.com/');
  } finally {
    f.restore();
  }
});

test('D06 when no hospital comes back, why is written in komanda.log', async () => {
  const t = await H.seeded();
  const lines = [];
  t.ui.log = (x) => lines.push(x);
  const f = fakeServices({ overpass: new Error('overpass-api.de answered 406') });
  try {
    const r = await t.api.csLookup(t.projectId, '2026-12-07', PLACE);
    assert.equal(r.auto.er, undefined);
    assert.deepEqual(lines, [
      'call sheet look-up: no hospital: overpass-api.de answered 406; nominatim.openstreetmap.org found no hospital near the place',
    ]);
    assert.equal(f.asked.filter((x) => x.url.includes('nominatim')).length, 2, 'the small box, then the wide one');
  } finally {
    f.restore();
  }
});

test('D06 the plain request carries only the headers it is given, and says why it failed', async () => {
  const CS = require('../src/callsheet');
  let seen = null;
  let mode = 'ok';
  const srv = http.createServer((req, res) => {
    seen = req.headers;
    if (mode === 'ok') res.end('{"elements":[]}');
    else if (mode === 'refused') {
      res.statusCode = 406;
      res.end('Not Acceptable');
    } else if (mode === 'page') res.end('<html>busy</html>');
    // 'quiet': no answer at all
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', () => r(null)));
  const url = `http://127.0.0.1:${/** @type {any} */ (srv.address()).port}/api/interpreter`;
  try {
    const got = await CS.net.post(url, 'data=x', { 'User-Agent': 'EFKomanda/test', Referer: 'https://www.eyalf.com/' }, 3000);
    assert.deepEqual(got, { elements: [] });
    assert.equal(seen['user-agent'], 'EFKomanda/test');
    assert.equal(seen.referer, 'https://www.eyalf.com/');
    assert.equal(seen['sec-fetch-mode'], undefined, 'nothing that only a web page sends');
    assert.equal(seen['accept-language'], undefined);
    mode = 'refused';
    await assert.rejects(CS.net.post(url, 'data=x', {}, 3000), /^Error: 127\.0\.0\.1 answered 406$/);
    mode = 'page';
    await assert.rejects(CS.net.post(url, 'data=x', {}, 3000), /did not answer with data/);
    mode = 'quiet';
    await assert.rejects(CS.net.post(url, 'data=x', {}, 300), /did not answer within 0 seconds/);
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});

// ---- D07: Undo through a call sheet save, and the credits list ----

test('D07 a call sheet saved after a delete leaves Undo on offer, and Undo keeps the sheet', async () => {
  const t = await H.seeded();
  const a = t.api;
  const kip = (await a.personSave({ first: 'Add', last: 'Capstest' })).id;
  await a.personDelete(kip);
  const s = await a.csGet(t.projectId, '2026-10-09');
  await a.csSave(t.projectId, '2026-10-09', { ...s, notes: 'saved after the delete' }); // what Save PDF does first
  assert.deepEqual(await a.undoInfo(), { ok: true, label: 'the delete' });
  assert.equal((await a.undoDo()).ok, true);
  assert.ok(await a.personGet(kip), 'the person is back');
  assert.equal((await a.csGet(t.projectId, '2026-10-09')).notes, 'saved after the delete', 'and the sheet keeps what was saved');
  await a.csSave(t.projectId, '2026-10-09', { ...(await a.csGet(t.projectId, '2026-10-09')), notes: 'saved after the undo' });
  assert.equal((await a.redoDo()).ok, true, 'Redo is still on offer');
  assert.equal(await a.personGet(kip), null);
  assert.equal((await a.csGet(t.projectId, '2026-10-09')).notes, 'saved after the undo');
});

test('D07 a sheet for a day the project did not have adds the day, and then Undo is not offered', async () => {
  const t = await H.seeded();
  const a = t.api;
  await a.personDelete(t.personId);
  const r = /** @type {any} */ (await a.csSave(t.projectId, '2026-11-01', await a.csGet(t.projectId, '2026-11-01')));
  assert.equal(r.dayAdded, true);
  assert.equal((await a.undoInfo()).ok, false);
});

test("D07 Undo takes back a sheet's project only with the sheet: a sheet of a project the undo removes stays out", async () => {
  const t = await H.seeded();
  const a = t.api;
  const f = tmpFile('projects.csv', 'Name,Type,Days\nGorge,Documentary,2026-05-18\n');
  t.ui.pickFile = async () => f;
  const pre = /** @type {any} */ (await a.csvPick('projects'));
  await a.csvApply('projects', pre.rows);
  const gorge = (await a.projectsAll()).find((p) => p.name === 'Gorge').id;
  await a.csSave(gorge, '2026-05-18', await a.csGet(gorge, '2026-05-18'));
  assert.equal((await a.undoDo()).ok, true, 'the import is undone');
  assert.equal(await a.projectGet(gorge), null);
  assert.equal(t.D.q('SELECT COUNT(*) n FROM callsheets WHERE production_id=?', gorge)[0].n, 0);
});

test('D07 a person dragged to another department of the credits list goes back with one Undo', async () => {
  const t = await H.seeded();
  const a = t.api;
  const p = t.projectId;
  const id = (await a.personSave({ first: 'Zed', last: 'Ono', jobs: [{ dept: 'Electric', position: 'Best Boy Electric' }] })).id;
  await a.historyAddMany({ personId: id, productionIds: [p], jobs: [{ dept: 'Electric', position: 'Best Boy Electric' }] });
  const groups = async () => Object.fromEntries((await a.imdbList(p)).groups.map((g) => [g.name, g.items.map((i) => i.name)]));
  const before = await groups();
  assert.deepEqual(before, { 'Camera and Electrical Department': ['Ava Stone', 'Zed Ono'] });
  const zed = (await a.imdbList(p)).groups.flatMap((g) => g.items).find((i) => i.name === 'Zed Ono');
  // Dragged into the sound department, as the screen sends it: the move and the order in one call.
  const r = await a.creditsReorder(p, [zed.historyId], { id: zed.historyId, group: 'Sound Department' });
  assert.equal(r.ok, true);
  assert.deepEqual(await groups(), { 'Sound Department': ['Zed Ono'], 'Camera and Electrical Department': ['Ava Stone'] });
  assert.deepEqual(await a.undoInfo(), { ok: true, label: 'that change' });
  await a.undoDo();
  assert.deepEqual(await groups(), before, 'one Undo puts the department and the order back');
});

// ---- D08: safety copies named by the PC's own clock ----

test("D08 a safety copy is named by this PC's clock", async () => {
  const t = await H.seeded();
  const f = path.basename(t.BK.snapshot());
  const m = /^before-(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)-(\d{3})\.db$/.exec(f);
  assert.ok(m, f);
  const now = new Date();
  assert.equal(Number(m[3]), now.getDate());
  assert.ok(Math.abs(Number(m[4]) - now.getHours()) <= 1, 'the hour of the clock on this PC');
});

// ---- I01: the uninstaller ----

// 1.8.0: Piece 8's question turned the answers round. Yes now deletes ("Also delete your EF Komanda
// book and settings?") and No keeps the book, so the deletes run on Yes.
test("I01 the delete answer in the uninstaller deletes from the user's own folders, also for an install for everyone", () => {
  const nsh = fs.readFileSync(path.join(__dirname, '..', 'build', 'installer.nsh'), 'utf8');
  const no = nsh.slice(nsh.indexOf('MessageBox MB_YESNO'), nsh.indexOf('keepbook:'));
  const at = (s) => no.indexOf(s);
  assert.ok(at('${if} $installMode == "all"') > 0);
  assert.ok(at('SetShellVarContext current') > 0, "the user's own AppData\\Roaming, not C:\\ProgramData");
  // 1.7.4: only Komanda's own files go from the shared EF Tools folder (test/uninstall.test.js).
  assert.ok(at('SetShellVarContext current') < at('!insertmacro komandaDeleteOwnFiles "$APPDATA\\EF Tools"'));
  assert.ok(at('!insertmacro komandaDeleteOwnFiles "$APPDATA\\EF Tools"') > 0);
  assert.ok(at('RMDir /r "$APPDATA\\ef-komanda"') > 0, "Komanda's own settings go too");
  assert.ok(at('SetShellVarContext all') > at('RMDir /r "$APPDATA\\ef-komanda"'), 'and the setting is put back afterwards');
  assert.match(nsh, /\/SD IDNO IDNO keepbook/, 'a silent uninstall still keeps the book');
});
