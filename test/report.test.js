// One test for each fix that came out of the test report of 5 December 2026 and can be checked
// without Electron. Each test is named after its fix (C01, M03, ...), so a failure says which
// change came undone. The screens have their own tests in test/ui/report.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const H = require('./helpers');
// A stand-in for fetch answers with far less than the real thing; this is the same `global`,
// seen without the type checker's idea of what fetch must be.
const G = /** @type {any} */ (global);

// Runs a snippet in a fresh Node process with its own time zone.
const inZone = (tz, body) =>
  execFileSync(process.execPath, ['-e', body], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, TZ: tz },
    encoding: 'utf8',
  }).trim();
const tmpFile = (name, text) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-')), name);
  fs.writeFileSync(f, text);
  return f;
};

// An unlocked book with one person who has one job, and two projects of five days each.
async function twoProjects(rate) {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const p = await a.personSave({ first: 'Bo', last: 'Shah', jobs: [{ dept: 'Camera', position: 'Camera Operator' }] });
  const jobId = p.jobs[0];
  if (rate)
    await a.personSave({
      id: p.id,
      first: 'Bo',
      last: 'Shah',
      jobs: [{ id: jobId, dept: 'Camera', position: 'Camera Operator' }],
      profile: { rates: { [jobId]: rate } },
    });
  const mk = async (name, month) => {
    const id = (await a.projectSave({ name })).id;
    for (let d = 1; d <= 5; d++) await a.dayAdd(id, `2026-${month}-0${d}`);
    return id;
  };
  const A = await mk('The Coal Line', '04');
  const B = await mk('Library Short', '12');
  const row = async (prod) => (await a.projectCosts(prod)).depts[0].jobs[0].people[0];
  const add = (prod) => a.historyAdd({ personId: p.id, productionId: prod, jobId });
  return { t, a, personId: p.id, jobId, A, B, row, add };
}

test('C01 a rate typed on one project leaves the other project alone', async () => {
  const x = await twoProjects({ type: 'daily', amount: 300 });
  await x.add(x.A);
  assert.equal((await x.a.projectCosts(x.A)).total, 1500, 'the card rate fills a row nobody has set');
  const b = (await x.add(x.B)).id;
  assert.equal((await x.row(x.B)).rate, 300);
  await x.a.historyUpdate(b, { pay: { type: 'hourly', amount: 25.5 } });
  assert.equal((await x.a.projectCosts(x.B)).total, 5 * 10 * 25.5);
  const first = await x.row(x.A);
  assert.equal(first.rate, 300, 'The Coal Line still pays the card rate');
  assert.equal(first.payType, 'daily');
  assert.equal((await x.a.projectCosts(x.A)).total, 1500);
});

test('C01 a new row starts from the last project, and is its own figure from then on', async () => {
  const x = await twoProjects({ type: 'daily', amount: 300 });
  const a1 = (await x.add(x.A)).id;
  await x.a.historyUpdate(a1, { pay: { type: 'daily', amount: 350 } });
  await x.add(x.B);
  assert.equal((await x.row(x.B)).rate, 350, 'starts at what the job last paid');
  await x.a.historyUpdate(a1, { pay: { type: 'daily', amount: 999 } });
  assert.equal((await x.row(x.B)).rate, 350, 'and does not follow the other project afterwards');
});

test('C01 a book from before the rule keeps every figure it showed', async () => {
  const x = await twoProjects(null);
  const a1 = (await x.add(x.A)).id;
  await x.a.historyUpdate(a1, { pay: { type: 'daily', amount: 350 } });
  const b = (await x.add(x.B)).id;
  // Put the second row back the way an older version left it: no figure of its own, and the
  // book not yet marked as settled. Under the old rule it showed the other project's $350.
  x.t.core.delPriv(b, 'pay');
  x.t.core.state.db.prepare("DELETE FROM meta WHERE k='pay_settled'").run();
  x.t.core.bookSwapped();
  assert.equal((await x.row(x.B)).rate, 350, 'shown as before');
  assert.equal(x.t.core.getPriv(b, 'pay').amount, 350, 'and now written into the row');
  await x.a.historyUpdate(a1, { pay: { type: 'daily', amount: 999 } });
  assert.equal((await x.row(x.B)).rate, 350);
  assert.equal(x.t.DB.getMeta(x.t.core.state.db, 'pay_settled'), '1');
});

test('C01 the card still fills rows nobody has set, and the sums are written as money', async () => {
  const x = await twoProjects(null);
  await x.add(x.A);
  assert.equal((await x.row(x.A)).rate, 0);
  await x.a.personSave({
    id: x.personId,
    first: 'Bo',
    last: 'Shah',
    jobs: [{ id: x.jobId, dept: 'Camera', position: 'Camera Operator' }],
    profile: { rates: { [x.jobId]: { type: 'daily', amount: 1050 } } },
  });
  assert.equal((await x.row(x.A)).math, '5 days x $1,050 = $5,250');
  const a1 = (await x.a.projectGet(x.A)).lines[0].id;
  await x.a.historyUpdate(a1, { pay: { type: 'hourly', amount: 25.5 } });
  assert.equal((await x.row(x.A)).math, '5 days x 10 hours x $25.50 = $1,275');
  await x.a.historyUpdate(a1, { pay: { type: 'weekly', amount: 1200 } });
  assert.equal((await x.row(x.A)).math, '1 week x $1,200 = $1,200');
  await x.a.historyUpdate(a1, { pay: { type: 'flat', amount: 1000 } });
  assert.equal((await x.row(x.A)).math, 'flat fee $1,000');
});

test('C02 crew added before the days were picked get the days', async () => {
  const t = await H.seeded();
  const a = t.api;
  const id = (await a.projectSave({ name: 'Days After Crew' })).id;
  await a.historyAdd({ personId: t.personId, productionId: id, dept: 'Electric', position: 'Gaffer' });
  assert.equal((await a.projectGet(id)).lines[0].days, 0);
  await a.daysAddMany(id, ['2026-12-03', '2026-12-04', '2026-12-05']);
  assert.equal((await a.projectGet(id)).lines[0].days, 3, 'the days reached the person already on the project');
});

test('C02 a day taken off the project is not counted or paid, and comes back with its people', async () => {
  const x = await twoProjects({ type: 'daily', amount: 300 });
  await x.add(x.A);
  assert.equal((await x.a.projectCosts(x.A)).total, 1500);
  const day = (await x.a.projectGet(x.A)).dayRows.find((d) => d.date === '2026-04-03');
  await x.a.dayRemove(day.id);
  assert.equal((await x.a.projectGet(x.A)).lines[0].days, 4);
  assert.equal((await x.a.projectCosts(x.A)).total, 1200, 'four days are paid, not five');
  assert.deepEqual((await x.a.personGet(x.personId)).history[0].dates, ['2026-04-01', '2026-04-02', '2026-04-04', '2026-04-05']);
  await x.a.dayAdd(x.A, '2026-04-03');
  assert.equal((await x.a.projectCosts(x.A)).total, 1500, 'putting the day back puts the person back on it');
});

test('C02 a person on only some of the days does not get a new day', async () => {
  const x = await twoProjects({ type: 'daily', amount: 300 });
  const h = (await x.add(x.A)).id;
  await x.a.historyDays(h, ['2026-04-01', '2026-04-02']);
  await x.a.dayAdd(x.A, '2026-04-09');
  assert.equal((await x.a.projectGet(x.A)).lines[0].days, 2);
  // and a call sheet made for a day that was not a shoot day makes it one, for the full-timers
  const h2 = (await x.add(x.B)).id;
  await x.a.csSave(x.B, '2026-12-20', await x.a.csGet(x.B, '2026-12-20'));
  assert.equal((await x.a.projectGet(x.B)).lines.find((l) => l.id === h2).days, 6);
});

test('C03 a call sheet carries the street and the ZIP of each place', async () => {
  const t = await H.seeded();
  const a = t.api;
  const lid = (
    await a.locationSave({ name: 'Steamtown National Historic Site', address: '350 Cliff St', city: 'Scranton', state: 'PA', zip: '18503' })
  ).id;
  const pid = (await a.projectSave({ name: 'The Coal Line' })).id;
  await a.dayAdd(pid, '2026-04-02');
  await a.dayAdd(pid, '2026-04-03');
  await a.dayAdd(pid, '2026-04-04');
  await a.projectPlaceAdd(pid, lid, 1);
  const fresh = await a.csGet(pid, '2026-04-02');
  assert.equal(fresh.locations[0].address, '350 Cliff St, Scranton, PA 18503');
  assert.match(await a.csHtml(pid, '2026-04-02', fresh, {}), /350 Cliff St, Scranton, PA 18503/);
  // a sheet saved by an older version, with the town alone
  await a.csSave(pid, '2026-04-03', { ...fresh, locations: [{ name: 'Steamtown National Historic Site', address: 'Scranton, PA' }] });
  assert.equal((await a.csGet(pid, '2026-04-03')).locations[0].address, '350 Cliff St, Scranton, PA 18503');
  // and one where somebody typed their own directions
  await a.csSave(pid, '2026-04-04', {
    ...fresh,
    locations: [{ name: 'Steamtown National Historic Site', address: 'Gate B, by the roundhouse' }],
  });
  assert.equal((await a.csGet(pid, '2026-04-04')).locations[0].address, 'Gate B, by the roundhouse');
});

test('C04 a copied call sheet leaves the sun and the weather behind and keeps the hospital', async () => {
  const t = await H.seeded();
  const a = t.api;
  await a.dayAdd(t.projectId, '2026-10-10');
  const d = await a.csGet(t.projectId, '2026-10-09');
  await a.csSave(t.projectId, '2026-10-09', {
    ...d,
    auto: { sunrise: '07:15', sunset: '16:32', weather: 'Rain, high 57 low 37', er: 'Geisinger Community Medical Center (1.2 mi)' },
    notes: 'bring coats',
  });
  await a.csCopy(t.projectId, '2026-10-09', '2026-10-10');
  const c = await a.csGet(t.projectId, '2026-10-10');
  assert.deepEqual(c.auto, { sunrise: '', sunset: '', weather: '', er: 'Geisinger Community Medical Center (1.2 mi)' });
  assert.equal(c.notes, 'bring coats');
});

// Stand-ins for the three services the look-up asks. Returns the list of what was asked.
// The hospital service is asked with a plain request of its own (fix D06 of part 4), so its
// stand-in takes the place of that; the place search's second use, for hospitals, finds none.
function fakeLookups({ near = [], far = [], overpassFails = false } = {}) {
  const asked = [];
  const real = G.fetch;
  const CS = require('../src/callsheet');
  const realNet = { ...CS.net };
  const json = (o) => ({ ok: true, status: 200, json: async () => o });
  CS.net.wait = async () => {};
  CS.net.post = async (url, body) => {
    const metres = Number((/around%3A(\d+)/.exec(String(body)) || [])[1]);
    asked.push('hospital ' + metres);
    if (overpassFails) throw new Error('overpass-api.de answered 504');
    return { elements: metres < 20000 ? near : far };
  };
  G.fetch = async (url) => {
    const u = String(url);
    if (u.includes('nominatim') && u.includes('hospital')) {
      asked.push('search for a hospital');
      return json([]);
    }
    if (u.includes('nominatim')) {
      asked.push('where');
      return json([{ lat: '41.4090', lon: '-75.6624' }]);
    }
    if (u.includes('open-meteo')) {
      asked.push('weather');
      return json({
        utc_offset_seconds: -18000,
        timezone: 'America/New_York',
        daily: {
          sunrise: ['2026-12-07T07:15'],
          sunset: ['2026-12-07T16:32'],
          weather_code: [63],
          temperature_2m_max: [57.2],
          temperature_2m_min: [37.4],
          precipitation_probability_max: [99],
        },
      });
    }
    throw new Error('not expected: ' + u);
  };
  return {
    asked,
    restore: () => {
      G.fetch = real;
      Object.assign(CS.net, realNet);
    },
  };
}
const HOSPITAL = (name, lat, lon) => ({ lat, lon, tags: { name, 'addr:housenumber': '1800', 'addr:street': 'Mulberry St' } });

test('C05 the nearest hospital: the small circle first, the wide one only when it is empty', async () => {
  const t = await H.seeded();
  const data = { locations: [{ name: 'Lackawanna County Children\u2019s Library', address: '520 Vine St, Scranton, PA 18509' }] };
  let f = fakeLookups({ near: [HOSPITAL('Geisinger Community Medical Center', 41.4003, -75.6465)] });
  try {
    const r = await t.api.csLookup(t.projectId, '2026-12-07', data);
    assert.equal(r.ok, true);
    assert.match(r.auto.er, /^Geisinger Community Medical Center, 1800 Mulberry St \(\d\.\d mi\)$/);
    assert.equal(r.auto.sunrise, '07:15');
    assert.match(r.auto.weather, /^Rain, high 57\u00b0 low 37\u00b0F, 99% rain$/);
    assert.deepEqual(
      f.asked.filter((x) => x.startsWith('hospital')),
      ['hospital 12000']
    );
  } finally {
    f.restore();
  }
  f = fakeLookups({ near: [], far: [HOSPITAL('Wayne Memorial Hospital', 41.57, -75.25)] });
  try {
    const r = await t.api.csLookup(t.projectId, '2026-12-07', data);
    assert.match(r.auto.er, /^Wayne Memorial Hospital/);
    assert.deepEqual(
      f.asked.filter((x) => x.startsWith('hospital')),
      ['hospital 12000', 'hospital 40000']
    );
  } finally {
    f.restore();
  }
});

test('C05 a hospital service that does not answer still leaves the sun and the weather', async () => {
  const t = await H.seeded();
  const f = fakeLookups({ overpassFails: true });
  try {
    const r = await t.api.csLookup(t.projectId, '2026-12-07', {
      locations: [{ name: 'Nay Aug Park', address: '500 Arthur Ave, Scranton, PA 18510' }],
    });
    assert.equal(r.ok, true);
    assert.equal(r.auto.sunset, '16:32');
    assert.equal(r.auto.er, undefined);
    assert.deepEqual(
      f.asked.filter((x) => x.startsWith('hospital')),
      ['hospital 12000'],
      'not asked a second time straight away'
    );
  } finally {
    f.restore();
  }
});

const OUTLOOK = [
  'First Name,Middle Name,Last Name,Job Title,Business Phone,Home Phone,Business Fax,Mobile Phone,E-mail Address,E-mail 2 Address',
  'Xavi,J,Halloran,Gaffer,570-555-1023,,570-555-9000,,xavi@example.com,',
  'Arlo,,Rosales,Grip,570-555-1134,,,570-555-2134,,arlo.home@example.com',
  'Dahlia,,Quill,Editor,,570-555-1245,570-555-9001,,dahlia@example.com,',
  'Fax,,Only,Driver,,,570-555-9002,,,',
].join('\r\n');

test('C06 a row with no mobile takes the business or home phone, never the fax', async () => {
  const t = await H.seeded();
  const f = tmpFile('outlook.csv', OUTLOOK);
  t.ui.pickFile = async () => f;
  const r = /** @type {any} */ (await t.api.importPick());
  const by = Object.fromEntries(r.rows.map((x) => [x.first, x]));
  assert.equal(by.Xavi.phone, '570-555-1023', 'business phone, the mobile being empty');
  assert.equal(by.Arlo.phone, '570-555-2134', 'the mobile where there is one');
  assert.equal(by.Arlo.email, 'arlo.home@example.com', 'the second email column where the first is empty');
  assert.equal(by.Dahlia.phone, '570-555-1245', 'home phone');
  assert.equal(by.Fax.phone, '', 'a fax number is not a phone');
});

test('C06 "(none)" picked for the phone still means none', async () => {
  const t = await H.seeded();
  const f = tmpFile('outlook.csv', OUTLOOK);
  t.ui.pickFile = async () => f;
  const first = /** @type {any} */ (await t.api.importPick());
  const map = { ...first.table.mapping };
  delete map.phone;
  const r = /** @type {any} */ (await t.api.importPath(f, map));
  assert.ok(r.rows.every((x) => x.phone === ''));
});

test('C07 a quote mark in the middle of a field is kept', async () => {
  const { parseCSV } = require('../src/io');
  const rows = parseCSV(
    [
      'Name,Address',
      '=HYPERLINK("http://example.com"),104 Spruce St',
      '"Multi""quote"" Name","105 Spruce St, rear"',
      '6" pipe yard, "quoted, after a space"',
    ].join('\n')
  );
  assert.deepEqual(rows[1], ['=HYPERLINK("http://example.com")', '104 Spruce St']);
  assert.deepEqual(rows[2], ['Multi"quote" Name', '105 Spruce St, rear']);
  assert.deepEqual(rows[3], ['6" pipe yard', ' quoted, after a space']);
});

test('C08 locations and projects from a file: tags, state, capitals and kind', async () => {
  const t = await H.seeded();
  const lf = tmpFile(
    'locations.csv',
    [
      'Name,Address,City,State,ZIP,Kind,Tags,Notes',
      'Nay Aug Park,500 arthur ave,scranton,Pennsylvania,18510,Park,park;exterior; gorge|water,',
      'McDade Park,1 Bald Mountain Rd,Scranton,pa,18504,Park,,',
    ].join('\n')
  );
  t.ui.pickFile = async () => lf;
  const l = await t.api.csvPick('locations');
  assert.deepEqual(
    l.rows.map((r) => [r.address, r.city, r.state, r.tags]),
    [
      ['500 Arthur Ave', 'Scranton', 'PA', 'park, exterior, gorge, water'],
      ['1 Bald Mountain Rd', 'Scranton', 'PA', ''],
    ]
  );
  const pf = tmpFile(
    'projects.csv',
    ['Name,Type,Days,Locations', 'The Coal Line,Feature,2026-04-02,', 'Gorge,Documentary,,', 'Campus,short film,,'].join('\n')
  );
  t.ui.pickFile = async () => pf;
  const p = await t.api.csvPick('projects');
  assert.deepEqual(
    p.rows.map((r) => r.type),
    ['Feature film', 'Documentary', 'Short film']
  );
  const C = require('../renderer/caps');
  assert.equal(C.fixState('new  york'), 'NY');
  assert.equal(C.fixState('Ontario'), 'Ontario');
});

test('C10 "Save everything" is dated by the clock on the PC', () => {
  // 11:13 PM on 4 December in Pennsylvania is already 5 December in UTC.
  const out = inZone(
    'America/New_York',
    `
    const RealDate = Date;
    const at = new RealDate('2026-12-05T04:13:00Z').getTime();
    global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };
    const H = require('./test/helpers');
    (async () => {
      const t = await H.seeded();
      const fs = require('fs'), os = require('os'), path = require('path');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-'));
      t.ui.pickFolder = async () => dir;
      let name = '';
      t.ui.saveFile = async (o) => { name = o.defaultPath; return null; };
      const r = await t.api.saveEverything();
      await t.api.backupSaveCopy();
      console.log(JSON.stringify({ ok: r.ok, folders: fs.readdirSync(dir), name }));
    })();
  `
  );
  const j = JSON.parse(out.split('\n').pop());
  assert.equal(j.ok, true);
  assert.deepEqual(j.folders, ['EF Komanda 2026-12-04']);
  assert.equal(j.name, 'Komanda_Backup_2026-12-04.komanda');
});

test('C11 every file Komanda saves is on the Recent files list, and saving a call sheet keeps Undo', async () => {
  const t = await H.seeded();
  const a = t.api;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-'));
  t.ui.saveFile = async (o) => path.join(dir, o.defaultPath);
  t.ui.pickFolder = async () => dir;
  t.ui.pdf = /** @type {any} */ (async (_html, file) => fs.writeFileSync(file, '%PDF'));
  await a.personArchive(t.personId, true); // something to undo
  assert.equal((await a.undoInfo()).ok, true);
  const day = '2026-10-09';
  const sheet = await a.csGet(t.projectId, day);
  await a.csExport(t.projectId, day, sheet, {}, 'pdf');
  await a.csExport(t.projectId, day, sheet, {}, 'doc');
  assert.equal((await a.undoInfo()).ok, true, 'saving a file is not a change to the book');
  await a.projectIcs(t.projectId);
  await a.savePng('Night Train credits', 'data:image/png;base64,iVBORw0KGgo=');
  await a.creditsEditor(t.projectId, { fcp: true, otio: true, txt: true, fps: 24, size: '1920x1080' });
  await a.settingsExport({ app: 'komanda', v: 1 });
  const names = (await a.recentList()).map((x) => x.name);
  for (const want of [
    'Night Train call sheet 2026-10-09.pdf',
    'Night Train call sheet 2026-10-09.docx',
    'Night Train shoot days.ics',
    'Night Train credits.png',
    'Night Train credits.fcpxml',
    'Night Train credits.otio',
    'Night Train credits text.txt',
    'EF Komanda settings.json',
  ])
    assert.ok(names.includes(want), want + ' is listed');
  await a.saveEverything();
  assert.equal((await a.recentList())[0].name, 'Komanda backup.komanda');
});

test('C12 a credits group with nobody left in it has no heading', async () => {
  const t = await H.seeded();
  const a = t.api;
  const petra = (await a.personSave({ first: 'Petra', last: 'Shah', jobs: [{ dept: 'Sound', position: 'Boom Operator' }] })).id;
  await a.historyAddMany({ personId: petra, productionIds: [t.projectId], jobs: [{ dept: 'Sound', position: 'Boom Operator' }] });
  const line = (await a.projectGet(t.projectId)).lines.find((l) => l.person_id === petra);
  const all = async () => [
    await a.rollText(t.projectId),
    JSON.stringify(await a.creditsFlat(t.projectId)),
    require('../src/credits').creditsHtml(t.projectId, 'imdb'),
    require('../src/credits').creditsHtml(t.projectId, 'roll'),
    require('../src/credits').fcpxml(t.projectId, {}),
    require('../src/credits').otio(t.projectId, {}),
  ];
  for (const text of await all()) assert.match(text, /Sound Department/);
  await a.creditSet(line.id, { include: false });
  for (const text of await all()) assert.doesNotMatch(text, /Sound Department/);
  assert.match((await all())[0], /Camera and Electrical Department/, 'the group that still has someone is there');
});

test('C13 the files for an editor run as long as the roll on screen', async () => {
  const t = await H.seeded();
  const CR = require('../src/credits');
  const fcp = CR.fcpxml(t.projectId, { fps: 24, size: '1920x1080', secs: 21 });
  assert.match(fcp, /<sequence format="r1" duration="504\/24s"/);
  const o = JSON.parse(CR.otio(t.projectId, { fps: 24, secs: 21 }));
  const clips = o.tracks.children[0].children;
  const frames = clips.reduce((n, c) => n + c.source_range.duration.value, 0);
  assert.ok(Math.abs(frames - 21 * 24) <= clips.length, 'the clips add up to 21 seconds');
  assert.match(CR.fcpxml(t.projectId, { fps: 24 }), /duration="240\/24s"/, 'with no length given it is at least ten seconds, as before');
});

// The map service, stood in for: it answers for an address the way the real one did in the test.
function fakeMapService(answers) {
  H.freshBook();
  const MP = require('../src/mapsproxy');
  MP.init(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-')));
  MP.setProxy('https://maps.example.invalid');
  const asked = [];
  const real = G.fetch;
  G.fetch = async (url, init = {}) => {
    const address = JSON.parse(init.body).address;
    asked.push(address);
    return { ok: true, status: 200, json: async () => ({ result: answers[address] || null }) };
  };
  return { MP, asked, restore: () => (G.fetch = real) };
}

test('C14 an answer in another state is not used; the town is asked for instead', async () => {
  const f = fakeMapService({
    'US-6, Eynon, PA 18403': { placeId: 'P-road', formatted: 'US-6, Omaha, NE, USA', lat: 41.26, lon: -96.01, exact: false },
    'Eynon, PA 18403': { placeId: 'P-town', formatted: 'Eynon, PA 18403, USA', lat: 41.4937, lon: -75.5791, exact: true },
    '350 Cliff St, Scranton, PA 18503': {
      placeId: 'P-ok',
      formatted: '350 Cliff St, Scranton, PA 18503, USA',
      lat: 41.4081,
      lon: -75.6712,
      exact: true,
    },
  });
  try {
    const g = await f.MP.geocode('US-6, Eynon, PA 18403');
    assert.deepEqual(f.asked, ['US-6, Eynon, PA 18403', 'Eynon, PA 18403']);
    assert.equal(g.lat, 41.4937);
    assert.equal(g.exact, false, 'marked approximate, so the screen asks for the pin to be checked');
    assert.equal(g.placeId, '', 'the town is not the place');
    const ok = await f.MP.geocode('350 Cliff St, Scranton, PA 18503');
    assert.equal(ok.placeId, 'P-ok');
    assert.equal(ok.exact, true);
    assert.equal(f.asked.length, 3, 'a right answer is not asked for twice');
  } finally {
    f.restore();
  }
});

test('C14 wrong state twice over means no pin; the free map service is checked the same way', async () => {
  const f = fakeMapService({
    'US-6, Eynon, PA 18403': { formatted: 'US-6, Omaha, NE, USA', lat: 41.26, lon: -96.01 },
    'Eynon, PA 18403': { formatted: 'Eynon, NE, USA', lat: 41.0, lon: -97.0 },
  });
  try {
    assert.equal(await f.MP.geocode('US-6, Eynon, PA 18403'), null);
  } finally {
    f.restore();
  }
  H.freshBook();
  const MP = require('../src/mapsproxy');
  MP.init(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-')));
  MP.setProxy('off');
  const seen = [];
  const osm = async (text) => {
    seen.push(text);
    return text.startsWith('US-6')
      ? { lat: 41.26, lon: -96.01, exact: false, state: 'Nebraska' }
      : { lat: 41.49, lon: -75.58, exact: true, state: 'Pennsylvania' };
  };
  const g = await MP.geocode('US-6, Eynon, PA 18403', osm);
  assert.deepEqual(seen, ['US-6, Eynon, PA 18403', 'Eynon, PA 18403']);
  assert.equal(g.lat, 41.49);
  assert.equal(g.exact, false);
  // no state at the end of the address: nothing to check, the answer is taken as it comes
  assert.equal(
    (await MP.geocode('Piccadilly Circus, London', async () => ({ lat: 51.51, lon: -0.134, exact: true, state: 'England' }))).lat,
    51.51
  );
});

test('C15 a dropped spreadsheet is told apart by its first row', async () => {
  const t = await H.seeded();
  const kind = async (name, head) => {
    const f = tmpFile(name, head + '\nx,y\n');
    t.ui.grantPath(f);
    return (await t.api.importKind(f)).kind;
  };
  assert.equal(await kind('l.csv', 'Name,Address,City,State,ZIP,Kind,Tags,Notes'), 'locations');
  assert.equal(await kind('p.csv', 'Name,Type,Days,Locations'), 'projects');
  assert.equal(await kind('k.csv', 'First,Last,Phone,Email,Department,Position,Street,City,State,ZIP'), 'people');
  assert.equal(await kind('g.csv', 'Name,Given Name,Family Name,Phone 1 - Value,E-mail 1 - Value'), 'people');
  assert.equal(
    await kind('o.csv', 'First Name,Middle Name,Last Name,Job Title,Business Phone,Mobile Phone,E-mail Address,Business Street'),
    'people'
  );
  assert.equal(await kind('n.csv', 'Name,Notes'), 'people', 'what cannot be told goes to the people importer, which asks');
  const stray = tmpFile('stray.csv', 'Name,Address\n');
  const r = await require('../src/dispatch').makeDispatch(t.api)('importKind', [stray]);
  assert.equal(r.code, 'NOT_GRANTED', 'only a file the app was handed may be read');
});

test('C16 shoot days taken off, and a pay rate changed, can be undone', async () => {
  const t = await H.seeded(); // one project with one shoot day and one person on it
  const a = t.api;
  await a.daysAddMany(t.projectId, ['2026-10-10', '2026-10-11']);
  const days = async () => (await a.projectGet(t.projectId)).dayRows.map((d) => d.date);
  const two = (await a.projectGet(t.projectId)).dayRows.filter((d) => d.date > '2026-10-09').map((d) => d.id);
  await a.daysRemoveMany(two);
  assert.deepEqual(await days(), ['2026-10-09']);
  assert.equal((await a.undoInfo()).ok, true, 'Undo is on offer');
  await a.undoDo();
  assert.deepEqual(await days(), ['2026-10-09', '2026-10-10', '2026-10-11'], 'one Undo brings both days back');
  // a pay rate
  const row = (await a.projectCosts(t.projectId)).depts[0].jobs[0].people[0];
  await a.historyUpdate(row.historyId, { pay: { type: 'daily', amount: 450 } });
  assert.equal((await a.projectCosts(t.projectId)).total, 1350);
  assert.equal((await a.undoInfo()).ok, true);
  await a.undoDo();
  assert.equal((await a.projectCosts(t.projectId)).total, 0, 'the old rate is back');
  assert.equal((await a.redoInfo()).ok, true, 'and Redo is on offer');
});

test('M01 an update is offered only when the version on the server is newer', () => {
  const { newer } = require('../src/version');
  assert.equal(newer('1.7.0', '1.7.2'), false, 'the older release is not an update for a newer build');
  assert.equal(newer('1.7.2', '1.7.2'), false);
  assert.equal(newer('1.7.3', '1.7.2'), true);
  assert.equal(newer('1.10.0', '1.9.9'), true, 'numbers, not letters: 10 is more than 9');
  assert.equal(newer('2.0', '1.9.9'), true);
  assert.equal(newer('v1.8.0', '1.7.2'), true);
  assert.equal(newer('1.8.0-beta.1', '1.8.0'), false);
  assert.equal(newer('1.8.0', '1.8.0-beta.1'), true);
  assert.equal(newer('', '1.7.2'), false);
  assert.equal(newer('not a version', '1.7.2'), false);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /require\('\.\/src\/version'\)\.newer\(v, app\.getVersion\(\)\)/);
  assert.doesNotMatch(main, /v !== app\.getVersion\(\)/);
});

test('M04 a very long word in a list for PDF or print can break, and a phone number cannot', () => {
  const CSV = require('../src/csvio');
  const long = 'Averylongsurname'.repeat(10);
  const html = CSV.tableHtml({
    title: 'People',
    head: ['First name', 'Last name', 'Phone', 'Email'],
    rows: [
      ['Ulla', long, '570-555-0122', 'long@example.com'],
      ['Zoë', "O'Brien-Smith <b>", '+44 20 7946 0958', 'a.reasonably.long.address@example.com'],
    ],
  });
  assert.match(html, /<td><div class="w">Averylongs<wbr>urnameAver<wbr>/, 'the long word has places to break');
  assert.match(html, /\.w\{max-width:40ch;overflow-wrap:anywhere\}/);
  assert.match(html, /<td class="k">570-555-0122<\/td>/);
  assert.match(html, /<td class="k">\+44 20 7946 0958<\/td>/);
  assert.match(html, /<td>a\.reasonably\.long\.address@example\.com<\/td>/, 'an ordinary long email is written as before');
  assert.match(html, /<td>O'Brien-Smith &lt;b&gt;<\/td>/, 'and text is still escaped');
});

// ---- E: the findings Eyal asked to have changed after reading the list ----

// Rows of the tester's people-4-awkward.csv, with its own header.
const AWKWARD_HEAD = '"Full Name",First,Last,Phone,Email,"Job Title",Department,City,State,ZIP,Notes';
const AWKWARD = {
  ada: 'Ada Vance,Ada,Vance,570-555-0101,ada.vance@example.com,Director of Photography,Camera,Scranton,PA,18503,plain control row',
  bo: 'Bo Quill,Bo,Quill,(570) 555-0102,bo.quill@example.com,Gaffer,Electric,Scranton,PA,18503,phone written a different way',
  finn: 'Finn Lin,Finn,Lin,570-555-0106 ext 12,finn.lin@example.com,Editor,Post,Scranton,PA,18503,phone written a different way',
  vince: 'Vince Janssen,Vince,Janssen,not a phone,not-an-email,Stunt Coordinator,Stunts,Scranton,PA,ABCDE,"junk in phone, email and ZIP"',
  wren: 'Wren Kowalski,Wren,Kowalski,570-555-0123,wren@example.com,Editor,Post,Scranton,Pennsylvania,18503-1234,"state spelled out, nine digit ZIP"',
  adaAgain:
    'Ada Vance,Ada,Vance,570-555-0101,ada.vance@example.com,Director of Photography,Camera,Scranton,PA,18503,"EXACT duplicate, should match row 1"',
  boAgain: 'Bo Quill,Bo,Quill,570-555-9999,bo.quill@example.com,Gaffer,Electric,Dunmore,PA,18512,"same email, different phone"',
};
const awkwardFile = (...keys) => tmpFile('people-4-awkward.csv', [AWKWARD_HEAD, ...keys.map((k) => AWKWARD[k])].join('\n') + '\n');
// Brings a file in with the choices the preview proposes, the way Import does.
async function importAsProposed(t, f) {
  t.ui.pickFile = async () => f;
  const r = /** @type {any} */ (await t.api.importPick());
  const res = /** @type {any} */ (await t.api.importApply(r.rows, { file: r.file }));
  return { r, res };
}
const archiveOf = async (a, id) => ((await a.personGet(id)).archive || []).map((x) => [x.kind, x.value]);

test('E01 "Merge with match" keeps the phone number and email from the file in the card\'s archive', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const finn = (await a.personSave({ first: 'Finn', last: 'Lin', phone: '570-555-3035', email: 'finn.lin@example.com' })).id;
  const wren = (
    await a.personSave({
      first: 'Wren',
      last: 'Kowalski',
      phone: '570-555-1814',
      email: 'wren.kowalski@example.com',
      profile: { extra: { street: '474 Prescott Ave', city: 'Carbondale', state: 'PA', zip: '18407' } },
    })
  ).id;
  const f = awkwardFile('finn', 'wren');
  const { r } = await importAsProposed(t, f);
  assert.deepEqual(
    r.rows.map((x) => x.action),
    ['merge', 'merge'],
    'both rows are offered as "Merge with match"'
  );
  const F = await a.personGet(finn);
  assert.equal(F.phone, '570-555-3035', 'the card keeps its own phone');
  assert.deepEqual(await archiveOf(a, finn), [['phone', '570-555-0106 ext 12']], "and the file's is in the archive");
  assert.match(F.archive[0].note, /^From the import of people-4-awkward\.csv$/);
  assert.deepEqual(await archiveOf(a, wren), [
    ['phone', '570-555-0123'],
    ['email', 'wren@example.com'],
  ]);
  const W = await a.personGet(wren);
  assert.equal(W.profile.extra.city, 'Carbondale', 'the card keeps its own address');
  assert.match(
    W.profile.notes,
    /^Another address, from the import of people-4-awkward\.csv: Scranton, PA 18503-1234$/,
    "and the file's other address is in the private notes"
  );
  // the same file again: nothing goes in twice
  await importAsProposed(t, f);
  assert.equal((await a.personGet(wren)).archive.length, 2);
  assert.equal((await a.personGet(wren)).profile.notes.split('\n').length, 1);
});

test("E01 a merge of doubles keeps the number not kept, and brings the other card's archive along", async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const one = (await a.personSave({ first: 'Bo', last: 'Quill', phone: '570-555-0102', email: 'bo.quill@example.com' })).id;
  const two = (await a.personSave({ first: 'Bo', last: 'Quill', phone: '570-555-9999', email: 'bo@studio.example.com' })).id;
  // the second card has an archive of its own, from an import
  const f = tmpFile('crew.csv', 'First,Last,Phone,Email\nBo,Quill,570-555-7777,bo@studio.example.com\n');
  t.ui.pickFile = async () => f;
  const r = /** @type {any} */ (await a.importPick());
  await a.importApply(
    r.rows.map((x) => ({ ...x, action: 'merge', match: { id: two } })),
    { file: f }
  );
  assert.deepEqual(await archiveOf(a, two), [['phone', '570-555-7777']]);
  const m = /** @type {any} */ (await a.merge(one, two, { phone: 'keep', email: 'drop' }));
  assert.equal(m.ok, true);
  const B = await a.personGet(one);
  assert.equal(B.phone, '570-555-0102');
  assert.equal(B.email, 'bo@studio.example.com', 'the email of the other card was picked');
  assert.deepEqual(await archiveOf(a, one), [
    ['phone', '570-555-7777'],
    ['phone', '570-555-9999'],
    ['email', 'bo.quill@example.com'],
  ]);
  assert.match(B.archive.find((x) => x.value === '570-555-9999').note, /^From Bo Quill's other card, merged into this one$/);
  assert.match(B.archive.find((x) => x.value === 'bo.quill@example.com').note, /^Was this card's email before the merge/);
  const D = require('../src/data');
  assert.equal(D.q('SELECT COUNT(*) n FROM contact_archive WHERE person_id=?', two)[0].n, 0, 'nothing is left under the folded card');
  // a card deleted takes its archive with it
  await a.personDelete(one);
  assert.equal(D.q('SELECT COUNT(*) n FROM contact_archive')[0].n, 0);
});

test('E01 "Use" swaps an archived number with the card\'s and loses neither; Undo and Erase everything', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const finn = (await a.personSave({ first: 'Finn', last: 'Lin', phone: '570-555-3035', email: 'finn.lin@example.com' })).id;
  await importAsProposed(t, awkwardFile('finn'));
  const [x] = (await a.personGet(finn)).archive;
  const u = /** @type {any} */ (await a.contactArchiveUse(x.id));
  assert.equal(u.ok, true);
  assert.equal(u.before, '570-555-3035');
  const F = await a.personGet(finn);
  assert.equal(F.phone, '570-555-0106 ext 12', 'the archived number is the phone now');
  assert.deepEqual(await archiveOf(a, finn), [['phone', '570-555-3035']], 'and the one before it is in the archive');
  assert.match(F.archive[0].note, /^Was this card's phone$/);
  // taking it out of the archive can be undone
  await a.contactArchiveDrop(F.archive[0].id);
  assert.deepEqual(await archiveOf(a, finn), []);
  assert.equal((await a.undoInfo()).ok, true, 'Undo is on offer');
  await a.undoDo();
  assert.deepEqual(await archiveOf(a, finn), [['phone', '570-555-3035']], 'Undo puts it back');
  // a number typed back onto the card is not shown in its archive, and is there again once the
  // card has another number
  const save = (phone) => a.personSave({ id: finn, first: 'Finn', last: 'Lin', phone, email: 'finn.lin@example.com' });
  await save('570-555-3035');
  assert.deepEqual(await archiveOf(a, finn), []);
  await save('570-555-4040');
  assert.deepEqual(await archiveOf(a, finn), [['phone', '570-555-3035']]);
  // Erase everything empties it
  await a.eraseEverything();
  const D = require('../src/data');
  assert.equal(D.q('SELECT COUNT(*) n FROM contact_archive')[0].n, 0);
});

test("E02 the tester's junk row: nothing that cannot be read is filled in, and none of it is lost", async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const { r, res } = await importAsProposed(t, awkwardFile('ada', 'vince'));
  const v = r.rows.find((x) => x.first === 'Vince');
  assert.deepEqual([v.phone, v.email, v.zip], ['', '', ''], 'the preview fills in none of the three');
  assert.deepEqual(v.aside, [
    { kind: 'phone', value: 'not a phone', why: 'junk' },
    { kind: 'email', value: 'not-an-email', why: 'junk' },
    { kind: 'zip', value: 'ABCDE', why: 'junk' },
  ]);
  assert.deepEqual(r.rows.find((x) => x.first === 'Ada').aside, [], 'a clean row has nothing set aside');
  assert.deepEqual(res.aside, ['Vince Janssen'], 'the result names him');
  const id = (await a.peopleAll()).find((p) => p.name === 'Vince Janssen').id;
  const V = await a.personGet(id);
  assert.deepEqual([V.phone, V.email, V.profile.extra.zip], ['', '', '']);
  assert.deepEqual(
    V.archive.map((x) => [x.kind, x.value, x.usable]),
    [
      ['phone', 'not a phone', false],
      ['email', 'not-an-email', false],
    ],
    'the phone and the email are in the archive'
  );
  assert.match(V.archive[0].note, /^From the import of people-4-awkward\.csv: not read as a phone number$/);
  assert.match(V.profile.notes, /^ZIP in people-4-awkward\.csv that could not be read as one: ABCDE$/, 'the ZIP is in the private notes');
  const u = /** @type {any} */ (await a.contactArchiveUse(V.archive[0].id));
  assert.equal(u.ok, false, 'what is not a phone number cannot become the phone');
  assert.match(u.error, /^That is not a phone number, so it cannot be the card's phone\./);
  assert.equal((await a.personGet(id)).phone, '');
});

test('E02 what can be put right is put right, and a second phone number or email is kept', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const f = tmpFile(
    'contacts.csv',
    [
      'First,Last,Phone,Email,State,ZIP',
      'Ann,Lee,Tel: (570) 555-0101 (cell),Ann Lee <Ann.Lee@Example.com>,NJ,7030',
      'Ben,Ito,570-555-0102 x12,mailto:ben@example.com,PA,185031234',
      'Cy,Moss,570-555-0103; 570-555-0104,c@example.com; cy@studio.example.com,PA,n/a',
      'Di,Park,n/a,-,ON,m5v 2t6',
    ].join('\n')
  );
  const { r, res } = await importAsProposed(t, f);
  const by = Object.fromEntries(r.rows.map((x) => [x.first, x]));
  assert.deepEqual([by.Ann.phone, by.Ann.email, by.Ann.zip], ['570-555-0101', 'ann.lee@example.com', '07030']);
  assert.deepEqual([by.Ben.phone, by.Ben.email, by.Ben.zip], ['570-555-0102 ext 12', 'ben@example.com', '18503-1234']);
  assert.deepEqual([by.Cy.phone, by.Cy.email, by.Cy.zip], ['570-555-0103', 'c@example.com', '']);
  assert.deepEqual([by.Di.phone, by.Di.email, by.Di.zip], ['', '', 'M5V 2T6'], '"n/a" and "-" are an empty box');
  for (const k of ['Ann', 'Ben', 'Di']) assert.deepEqual(by[k].aside, [], k + ' has nothing set aside');
  assert.deepEqual(
    by.Cy.aside.map((x) => [x.kind, x.value, x.why]),
    [
      ['phone', '570-555-0104', 'extra'],
      ['email', 'cy@studio.example.com', 'extra'],
    ]
  );
  // Cy's second number and email could be read: the message says so in its own words (fix D02 of part 4).
  assert.deepEqual([res.aside, res.more], [[], ['Cy Moss']]);
  const cy = (await a.peopleAll()).find((p) => p.name === 'Cy Moss').id;
  const C = await a.personGet(cy);
  assert.deepEqual(
    C.archive.map((x) => [x.kind, x.value, x.usable]),
    [
      ['phone', '570-555-0104', true],
      ['email', 'cy@studio.example.com', true],
    ]
  );
  assert.match(C.archive[0].note, /: another phone number in the file$/);
  const u = /** @type {any} */ (await a.contactArchiveUse(C.archive[1].id));
  assert.equal(u.ok, true, 'a real email from the archive can be used');
  assert.equal((await a.personGet(cy)).email, 'cy@studio.example.com');
});

test("E03 the tester's two Bo Quill rows make one card, which keeps the second phone number", async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const { r, res } = await importAsProposed(t, awkwardFile('bo', 'ada', 'boAgain'));
  assert.deepEqual(
    r.rows.map((x) => [x.name, x.action, x.dupOf]),
    [
      ['Bo Quill', 'add', null],
      ['Ada Vance', 'add', null],
      ['Bo Quill', 'merge', 0],
    ],
    'the second Bo Quill is matched with the first'
  );
  assert.equal(r.twice, 1);
  assert.deepEqual([res.added, res.merged, res.skipped], [2, 1, 0]);
  const bos = (await a.peopleAll()).filter((p) => p.name === 'Bo Quill');
  assert.equal(bos.length, 1, 'one Bo Quill in the book');
  const B = await a.personGet(bos[0].id);
  assert.equal(B.phone, '570-555-0102', "the card has the first row's phone");
  assert.deepEqual(await archiveOf(a, B.id), [['phone', '570-555-9999']], "and the second row's is in its archive");
  assert.equal(B.profile.extra.city, 'Scranton');
  assert.match(B.profile.notes, /^Another address, from the import of people-4-awkward\.csv: Dunmore, PA 18512$/);
});

test('E03 a repeat goes where the row above it went, and comes in on its own if that row is skipped', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const ada = (await a.personSave({ first: 'Ada', last: 'Vance', email: 'ada.vance@example.com' })).id;
  const f = tmpFile(
    'crew.csv',
    ['First,Last,Phone,Email', 'Ada,Vance,570-555-0101,ada.vance@example.com', 'A.,Vance,(570) 555-0101,'].join('\n')
  );
  t.ui.pickFile = async () => f;
  const r = /** @type {any} */ (await a.importPick());
  assert.equal(r.rows[1].dupOf, 0, "the second row has the first row's phone number");
  assert.equal(r.rows[1].match.id, ada, 'and so goes to the card the first row is matched with');
  const count = async () => (await a.peopleAll()).length;
  // as proposed: both into Ada's card
  await a.importApply(r.rows, { file: f });
  assert.equal(await count(), 1);
  await a.undoDo();
  // the first row added as new: the repeat goes into that new card, not into Ada's
  await a.importApply([{ ...r.rows[0], action: 'add' }, r.rows[1]], { file: f });
  assert.equal(await count(), 2);
  const other = (await a.peopleAll()).find((p) => p.id !== ada).id;
  assert.equal((await a.personGet(other)).jobs.length, 0);
  assert.equal((await a.personGet(ada)).phone, '', "Ada's card is left alone");
  await a.undoDo();
  // the first of the tester's two Bo Quill rows skipped: the second comes in on its own
  const bf = awkwardFile('bo', 'boAgain');
  t.ui.pickFile = async () => bf;
  const b = /** @type {any} */ (await a.importPick());
  const res = /** @type {any} */ (await a.importApply([{ ...b.rows[0], action: 'skip' }, b.rows[1]], { file: b.file }));
  assert.deepEqual([res.added, res.merged, res.skipped], [1, 0, 1]);
  const bo = (await a.peopleAll()).find((p) => p.name === 'Bo Quill');
  assert.equal(bo.phone, '570-555-9999');
});

test("E04 the tester's Gorge: two shoot days at Nay Aug Park are two days, from the call sheets", async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const f = tmpFile('projects-1-normal.csv', 'Name,Type,Days,Locations\nGorge,Documentary,2026-05-18;2026-05-19,Nay Aug Park\n');
  t.ui.pickFile = async () => f;
  const pre = /** @type {any} */ (await a.csvPick('projects'));
  await a.csvApply('projects', pre.rows);
  const gorge = (await a.projectsAll()).find((p) => p.name === 'Gorge').id;
  const place = (await a.projectGet(gorge)).places[0];
  assert.equal(place.name, 'Nay Aug Park');
  assert.equal(place.days, 2, 'both days, though no call sheet is made yet');
  assert.deepEqual(place.dates, [
    { date: '2026-05-18', made: false },
    { date: '2026-05-19', made: false },
  ]);
  const used = (await a.locationGet(place.lid)).usedOn;
  assert.deepEqual(
    used.map((u) => [u.name, u.days]),
    [['Gorge', 2]],
    'the location page says the same'
  );
  // a call sheet made for the first day without the park: one day less
  const sheet = await a.csGet(gorge, '2026-05-18');
  assert.deepEqual(
    sheet.locations.map((x) => x.name),
    ['Nay Aug Park'],
    'a new sheet starts with it'
  );
  await a.csSave(gorge, '2026-05-18', { ...sheet, locations: [] });
  assert.equal((await a.projectGet(gorge)).places[0].days, 1);
  // put back on that sheet, by its name only, the address typed differently: two again
  await a.csSave(gorge, '2026-05-18', { ...sheet, locations: [{ name: 'nay aug park', address: 'by the pool', parking: '', notes: '' }] });
  assert.deepEqual((await a.projectGet(gorge)).places[0].dates, [
    { date: '2026-05-18', made: true },
    { date: '2026-05-19', made: false },
  ]);
  // a day taken off the project no longer counts
  const day = (await a.projectGet(gorge)).dayRows.find((d) => d.date === '2026-05-19').id;
  await a.dayRemove(day);
  assert.equal((await a.projectGet(gorge)).places[0].days, 1);
});

test('E04 days with no call sheet count the first three locations; the fee follows the count', async () => {
  const t = H.freshBook();
  const a = t.api;
  await a.setupPassword(H.PW);
  const pid = (await a.projectSave({ name: 'The Coal Line' })).id;
  for (const d of ['2026-04-02', '2026-04-03']) await a.dayAdd(pid, d);
  const names = ['Steamtown National Historic Site', 'Electric City Trolley Museum', 'Scranton Iron Furnaces', 'Nay Aug Park'];
  for (const n of names) await a.projectPlaceAdd(pid, (await a.locationSave({ name: n, city: 'Scranton', state: 'PA' })).id, 1);
  const days = async () => (await a.projectGet(pid)).places.map((x) => [x.name, x.days]);
  assert.deepEqual(await days(), [
    [names[0], 2],
    [names[1], 2],
    [names[2], 2],
    [names[3], 0],
  ]);
  // the fourth put on the call sheet of the second day
  const s = await a.csGet(pid, '2026-04-03');
  await a.csSave(pid, '2026-04-03', {
    ...s,
    locations: [...s.locations.slice(0, 1), { name: names[3], address: '', parking: '', notes: '' }],
  });
  assert.deepEqual(await days(), [
    [names[0], 2],
    [names[1], 1],
    [names[2], 1],
    [names[3], 1],
  ]);
  // a fee per day, and a flat fee
  const pl = (await a.projectGet(pid)).places;
  await a.placeCostSet(pl[0].id, { fee: 250, permit: 75 });
  await a.placeCostSet(pl[3].id, { fee: 300, perDay: false });
  const c = /** @type {any} */ (await a.projectCosts(pid));
  const row = (i) => c.places.find((x) => x.id === pl[i].id);
  assert.equal(row(0).total, 575, '2 days x $250 + $75');
  assert.match(row(0).math, /^Place fee 2 days x \$250/);
  assert.equal(row(3).total, 300, 'a flat fee once');
  assert.equal(c.locationTotal, 875);
});

// The parts of a zip file (a .docx is one), by name, as text.
function unzipText(buf) {
  const zlib = require('zlib');
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  assert.ok(e >= 0, 'a zip file');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10),
      size = buf.readUInt32LE(p + 20),
      nl = buf.readUInt16LE(p + 28),
      at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const raw = buf.subarray(start, start + size);
    out[name] = (method === 0 ? raw : zlib.inflateRawSync(raw)).toString('utf8');
  }
  return out;
}
// The words of a Word part in order, each paragraph on a line of its own.
const wordText = (xml) =>
  xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

test('E05 "Save Word" and "Attach Word" make a real Word document, laid out like the paper', async () => {
  const t = await H.seeded();
  const a = t.api;
  const out = path.join(t.dir, 'sheet.docx');
  let asked = null;
  t.ui.saveFile = async (o) => {
    asked = o;
    return out;
  };
  const s = await a.csGet(t.projectId, '2026-10-09');
  const data = {
    ...s,
    times: { crew_call: '06:30', wrap: '18:30' },
    auto: { ...s.auto, er: 'Regional Hospital of Scranton' },
    safety: 'Stay behind the rail <b>always</b> & wear boots',
    scenes: [{ scene: '12', set: 'EXT. GORGE - DAY', dn: 'D', pages: '2', cast: '1', location: 'Nay Aug Park' }],
    cast: [{ first: 'Zoë', last: "O'Brien", character: 'Mara', status: 'W', call: '07:00', phone: '570-555-0122' }],
    notes: 'Line one\nLine two',
  };
  const r = /** @type {any} */ (await a.csExport(t.projectId, '2026-10-09', data, { page: 'a4', layout: 'big' }, 'doc'));
  assert.equal(r.ok, true);
  assert.equal(asked.defaultPath, 'Night Train call sheet 2026-10-09.docx');
  assert.deepEqual(asked.filters, [{ name: 'Word document', extensions: ['docx'] }]);
  const buf = fs.readFileSync(out);
  assert.equal(buf.subarray(0, 4).toString('latin1'), 'PK\u0003\u0004', 'a zip, as every .docx is, not a web page');
  const z = unzipText(buf);
  for (const part of [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/styles.xml',
    'word/footer1.xml',
    'docProps/core.xml',
  ])
    assert.ok(z[part], part + ' is in it');
  const doc = z['word/document.xml'];
  assert.doesNotMatch(doc, /<html/i);
  const words = wordText(doc);
  let at = 0;
  for (const w of [
    'CALL SHEET',
    'Night Train',
    'Friday, October 9, 2026',
    'Day 1 of 1',
    'Crew call\n6:30 AM',
    'Estimated wrap\n6:30 PM',
    'Nearest hospital\nRegional Hospital of Scranton',
    'Locations',
    "Rosie's Diner",
    '412 Maple Ave',
    'Safety',
    'Stay behind the rail <b>always</b> & wear boots',
    'Scenes',
    'EXT. GORGE - DAY',
    'Cast',
    "Zoë O'Brien",
    'Mara',
    '7:00 AM',
    'Crew',
    'Electric',
    'Gaffer',
    'Ava Stone',
    'Notes',
    'Line one\nLine two',
  ]) {
    const i = words.indexOf(w, at);
    assert.ok(i >= 0, `"${w}" is on the sheet, in its place`);
    at = i + w.length;
  }
  assert.match(doc, /<w:pgSz w:w="11906" w:h="16838"\/>/, 'A4, as picked');
  assert.match(z['word/styles.xml'], /<w:sz w:val="26"\/>/, 'the Big text size: 13 points');
  assert.match(doc, /<w:tblHeader\/>/, 'a table that runs onto another page repeats its heading row');
  assert.match(wordText(z['word/footer1.xml']), /^Night Train · 2026-10-09\tMade with EF Komanda · eyalf\.com/);
  assert.match(z['docProps/core.xml'], /<dc:title>Night Train call sheet 2026-10-09<\/dc:title>/);
  // the 24-hour clock, and Letter when nothing is picked
  await a.csExport(t.projectId, '2026-10-09', data, { time24: true }, 'doc');
  const z2 = unzipText(fs.readFileSync(out));
  assert.match(wordText(z2['word/document.xml']), /Estimated wrap\n18:30\n/);
  assert.match(z2['word/document.xml'], /<w:pgSz w:w="12240" w:h="15840"\/>/);
  // "Attach Word" on the way to an email
  const m = /** @type {any} */ (await a.mailAttach(t.projectId, '2026-10-09', data, {}, { doc: true }));
  assert.equal(m.files.length, 1);
  assert.match(m.files[0], /Night Train call sheet 2026-10-09\.docx$/);
  assert.match(wordText(unzipText(fs.readFileSync(m.files[0]))['word/document.xml']), /^CALL SHEET\nNight Train\n/);
});

test('E05 "Save as Word file" makes a real Word document of the credits, the list and the roll', async () => {
  const t = await H.seeded();
  const a = t.api;
  const out = path.join(t.dir, 'credits.docx');
  let asked = null;
  t.ui.saveFile = async (o) => {
    asked = o;
    return out;
  };
  assert.equal((await a.saveCredits(t.projectId, 'imdb', 'doc')).ok, true);
  assert.equal(asked.defaultPath, 'Night Train full cast and crew.docx');
  assert.deepEqual(asked.filters, [{ name: 'Word document', extensions: ['docx'] }]);
  let z = unzipText(fs.readFileSync(out));
  assert.match(wordText(z['word/document.xml']), /^Night Train\nFull cast and crew \(draft\)\n.+\nAva Stone \.\.\. gaffer\n/);
  assert.equal((await a.saveCredits(t.projectId, 'roll', 'doc')).ok, true);
  assert.equal(asked.defaultPath, 'Night Train end credits.docx');
  z = unzipText(fs.readFileSync(out));
  assert.match(wordText(z['word/document.xml']), /Ava Stone/);
  assert.match(z['word/document.xml'], /<w:jc w:val="center"\/>/, 'the roll is centred');
  // text and PDF are as they were
  assert.equal((await a.saveCredits(t.projectId, 'imdb', 'txt')).ok, true);
  assert.equal(asked.defaultPath, 'Night Train full cast and crew.txt');
  assert.deepEqual(asked.filters, [{ name: 'TXT', extensions: ['txt'] }]);
});
