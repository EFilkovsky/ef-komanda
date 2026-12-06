// One test or more for each fix of part 5 of the fix list (the third Windows test, 5 December 2026)
// that can be checked without Electron. Each test is named after its fix (G01, G02, ...), so a failure
// says which change came undone. The screens have their own tests in test/ui/round3.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./helpers');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-round3-'));

// ---- G01: Undo after a delete says "the delete", however the delete was started ----

test('G01 a delete made through the bulk calls is offered back as "the delete"', async () => {
  const t = await H.seeded();
  const a = t.api;
  const nell = (await a.personSave({ first: 'Nell', last: 'Archer' })).id;
  // The right-click "Delete..." and the card's "Delete for good" both send this.
  await a.peopleBulk([nell], 'delete');
  assert.deepEqual(await a.undoInfo(), { ok: true, label: 'the delete' });
  assert.equal((await a.undoDo()).ok, true);
  assert.deepEqual(await a.redoInfo(), { ok: true, label: 'the delete' }, '"Undone. You can put the delete back."');
  await a.redoDo();
  await a.locationsBulk([t.locationId], 'delete');
  assert.deepEqual(await a.undoInfo(), { ok: true, label: 'the delete' });
  await a.undoDo();
  await a.projectsBulk([t.projectId], 'archive');
  assert.deepEqual(await a.undoInfo(), { ok: true, label: 'the archive' });
  await a.undoDo();
  await a.peopleBulk([t.personId], 'tag', 'Night crew');
  assert.deepEqual(await a.undoInfo(), { ok: true, label: 'that change' }, 'anything else is still "that change"');
});

// ---- G02: "Name for credits" is there when the card is opened again ----

test('G02 the card gets the name for credits back, and saving the card again keeps it', async () => {
  const a = await H.book();
  const ben = (await a.personSave({ first: 'Ben', last: 'Ito', phone: '570-555-0102' })).id;
  let p = await a.personGet(ben);
  await a.personSave({ id: ben, first: 'Ben', last: 'Ito', phone: p.phone, creditName: 'Benjamin Ito', change_no: p.change_no });
  p = await a.personGet(ben);
  assert.equal(p.credit, 'Benjamin Ito', 'what the "Name for credits" box shows');
  // The card sends back what its box holds when anything else on it is saved.
  await a.personSave({ id: ben, first: 'Ben', last: 'Ito', phone: '570-555-0109', creditName: p.credit, change_no: p.change_no });
  p = await a.personGet(ben);
  assert.deepEqual([p.phone, p.credit_name, p.credit], ['570-555-0109', 'Benjamin Ito', 'Benjamin Ito']);
});

// ---- G03: File, Import / Export opens the Import / Export tab ----

test('G03 the File menu item asks for the Import / Export tab, and the screens know that name', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const item = main.slice(main.indexOf('Import and export people, projects and locations'));
  assert.match(item.slice(0, 200), /send\('goto', 'io'\)/);
  const extras = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'extras.js'), 'utf8');
  assert.match(extras, /\{ myprofile: 'me', io: 'io' \}\[a\]/);
});

// ---- G04: tidying old backups only deletes this book's own copies ----

// The name a backup made on a given day carries, as stamp() in src/backup.js writes it.
const backupName = (d) => `Komanda_Backup_${d.toISOString().slice(0, 10)}_0900.komanda`;
const monthsAgo = (n, day) => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() - n, day, 12));
};
// One real backup of book t, read back as bytes.
async function oneCopy(t) {
  const dir = path.join(t.dir, 'one');
  fs.mkdirSync(dir);
  t.B.placeAdd('One', dir);
  await t.B.runNow({ force: true });
  const bytes = fs.readFileSync(path.join(dir, H.komandaFiles(dir)[0]));
  t.B.placeRemove(t.B.overview({ fresh: true }).places[0].id);
  return bytes;
}

test("G04 another book's copies and a file that is not a backup stay, and this book still tidies its own", async () => {
  const shared = tmpDir();
  // Another book (a test book, say) left 12 copies, all from two months ago.
  const other = await H.seeded();
  const theirs = await oneCopy(other);
  const theirNames = [];
  for (let d = 1; d <= 12; d++) {
    const n = backupName(monthsAgo(2, d));
    fs.writeFileSync(path.join(shared, n), theirs);
    theirNames.push(n);
  }
  const junk = backupName(monthsAgo(3, 1));
  fs.writeFileSync(path.join(shared, junk), 'not a backup');
  // This book has 12 copies of its own from last month, and now backs up into the same folder.
  const t = await H.seeded();
  const mine = await oneCopy(t);
  const myNames = [];
  for (let d = 1; d <= 12; d++) {
    const n = backupName(monthsAgo(1, d));
    fs.writeFileSync(path.join(shared, n), mine);
    myNames.push(n);
  }
  t.B.placeAdd('Shared', shared);
  assert.equal((await t.B.runNow({ force: true })).ok, true);
  const left = new Set(H.komandaFiles(shared));
  assert.deepEqual(
    theirNames.filter((n) => !left.has(n)),
    [],
    "none of the other book's copies is deleted"
  );
  assert.ok(left.has(junk), 'a file Komanda cannot read is not deleted');
  // Its own: the newest 10 (the new one and the 9 newest of last month) and the first of each month.
  assert.deepEqual(
    myNames.filter((n) => !left.has(n)),
    [myNames[1], myNames[2]],
    'this book still tidies its own copies'
  );
});

// ---- G05: Undo and Redo keep the record of the backups ----

test('G05 "Last backup" after Undo is the backup made just before the delete', async () => {
  const t = await H.seeded();
  H.withBackupDir(t);
  await t.B.runNow({ force: true });
  const before = t.B.overview({ fresh: true }).lastAny;
  await new Promise((r) => setTimeout(r, 20));
  const nell = (await t.api.personSave({ first: 'Nell', last: 'Archer' })).id;
  const r = /** @type {any} */ (await t.api.peopleBulk([nell], 'delete'));
  assert.equal(r.backup, true, 'a backup was saved first');
  const atDelete = t.B.overview({ fresh: true }).lastAny;
  assert.ok(atDelete > before);
  assert.equal((await t.api.undoDo()).ok, true);
  assert.ok(await t.api.personGet(nell), 'Nell is back');
  assert.equal(t.B.overview({ fresh: true }).lastAny, atDelete, 'and Backups still knows about the backup made before the delete');
  assert.equal((await t.api.redoDo()).ok, true);
  assert.equal(t.B.overview({ fresh: true }).lastAny, atDelete);
});

// ---- G07: a street with no building number is looked for by the place's name ----

const MP = require('../src/mapsproxy');
const asked = [];
// OpenStreetMap, stood in for: each pattern gives its answer.
const osm =
  (...answers) =>
  async (text, near) => {
    asked.push([text, near || null]);
    for (const [re, a] of answers) if (re.test(text)) return a;
    return null;
  };
const STREET = { lat: 41.5155, lon: -75.5785, exact: false, state: 'Pennsylvania', name: 'US 6', label: 'US 6' };
const PARK = { lat: 41.5117, lon: -75.5742, exact: false, state: 'Pennsylvania', name: 'Archbald Pothole State Park' };
const ADDRESS = 'US-6, Eynon, PA 18403';
const NAME = 'Archbald Pothole State Park';

test('G07 Archbald Pothole State Park is found by its name, near where its street was', async () => {
  MP.init(tmpDir());
  MP.setProxy('off');
  asked.length = 0;
  const g = await MP.geocode(ADDRESS, osm([/^US-6/, STREET], [/^Archbald/, PARK]), NAME);
  assert.deepEqual([g.lat, g.lon, g.exact, g.byName, g.named], [PARK.lat, PARK.lon, false, true, true]);
  assert.deepEqual(asked, [
    [ADDRESS, null],
    [NAME, { lat: STREET.lat, lon: STREET.lon }],
  ]);
  // An address with a building number, or a look-up without a name, is not asked again.
  asked.length = 0;
  const door = { ...PARK, exact: true, name: '' };
  assert.deepEqual(await MP.geocode('100 Main St, Archbald, PA 18403', osm([/^100/, door]), NAME), door);
  assert.deepEqual(await MP.geocode(ADDRESS, osm([/^US-6/, STREET])), STREET);
  assert.equal(asked.length, 2, 'one look-up each');
});

test('G07 an answer that is not the place itself is not taken: the town, another state, too far, no name', async () => {
  MP.init(tmpDir());
  MP.setProxy('off');
  for (const wrong of [
    { ...PARK, name: 'Eynon' },
    { ...PARK, state: 'New York' },
    { ...PARK, lat: 41.9 },
    { ...PARK, name: '' },
  ]) {
    const g = await MP.geocode(ADDRESS, osm([/^US-6/, STREET], [/^Archbald/, wrong]), NAME);
    assert.deepEqual([g.lat, g.lon, g.byName, g.named], [STREET.lat, STREET.lon, undefined, true], JSON.stringify(wrong));
  }
});

test('G07 the pin found by name is saved as such, and without the place id of the street', async () => {
  const t = H.freshBook();
  await t.api.setupPassword(H.PW);
  await t.api.geoSave(ADDRESS, { lat: STREET.lat, lon: STREET.lon, exact: false, placeId: 'street-id', source: 'google' });
  await t.api.geoSave(ADDRESS, { ...PARK, byName: true, named: true });
  const g = (await t.api.geoAll())[ADDRESS.toLowerCase()];
  assert.deepEqual([g.lat, g.exact, g.byName, g.named, g.placeId, g.src], [PARK.lat, false, true, true, '', 'osm']);
});

// ---- G08: a project counts the locations its call sheets use ----

test('G08 a location a call sheet uses is listed with the project, until it is added to it', async () => {
  const t = await H.seeded();
  const a = t.api;
  const lib = (
    await a.locationSave({ name: 'Albright Memorial Library', address: '500 Vine St', city: 'Scranton', state: 'PA', zip: '18509' })
  ).id;
  const lib2 = (await a.projectSave({ name: 'Library' })).id;
  const day = '2026-12-11';
  const s = await a.csGet(lib2, day);
  // Picked from the Locations list on the sheet: the name, and the address the sheet filled in.
  s.locations = [{ name: 'Albright Memorial Library', address: '500 Vine St, Scranton, PA 18509', parking: '', notes: '' }];
  await a.csSave(lib2, day, s);
  let P = await a.projectGet(lib2);
  assert.equal(P.places.length, 0);
  assert.deepEqual(
    P.sheetPlaces.map((x) => [x.lid, x.name, x.dates]),
    [[lib, 'Albright Memorial Library', [day]]]
  );
  await a.projectPlaceAdd(lib2, lib, 1);
  P = await a.projectGet(lib2);
  assert.deepEqual(P.sheetPlaces, [], "once added, it is one of the project's own");
  assert.deepEqual(
    P.places.map((x) => [x.name, x.days]),
    [['Albright Memorial Library', 1]],
    'with its day from the call sheet'
  );
  // A location the project already has, an archived one, and a typed one that is not in the book are not listed.
  const other = await a.csGet(t.projectId, '2026-10-09');
  other.locations = [{ name: "Rosie's Diner" }, { name: 'A barn I typed' }];
  await a.csSave(t.projectId, '2026-10-09', other);
  assert.deepEqual((await a.projectGet(t.projectId)).sheetPlaces, []);
});
