// Backups skip when nothing changed. These tests pin down what "changed" has to mean:
// an edit that leaves every row count alone still has to be noticed, or the backup
// silently does nothing. Run with: node --test
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PW = 'night train demo pass 2026';

function freshBook() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-test-'));
  process.env.APPDATA = dir;
  process.env.USERPROFILE = dir;
  for (const m of Object.keys(require.cache)) if (m.includes('/src/')) delete require.cache[m];
  const core = require('../src/core');
  const { build } = require('../src/api');
  core.init(dir, { exePath: 'test', safe: null });
  const noop = async () => null;
  const api = build({
    pickFile: noop,
    pickFolder: noop,
    saveFile: noop,
    pdf: async () => {},
    printHtml: async () => {},
    openPath() {},
    openUrl() {},
    openMail() {},
    showItem() {},
    suggest: noop,
    quit() {},
    relaunch() {},
    recent() {},
    zoomGet: () => 1,
    zoomSet() {},
    fullscreen() {},
    loginGet: () => ({}),
    loginSet() {},
    updateInfo: () => ({}),
    updateNow() {},
    openApp() {},
  });
  return { api, dir, core, D: require('../src/data'), B: require('../src/backup') };
}

async function seeded() {
  const t = freshBook();
  await t.api.setupPassword(PW);
  t.projectId = (await t.api.projectSave({ name: 'Night Train' })).id;
  await t.api.dayAdd(t.projectId, '2026-10-09', 'Typed');
  t.personId = (await t.api.personSave({ first: 'Ava', last: 'Stone', jobs: [{ dept: 'Electric', position: 'Gaffer' }] })).id;
  await t.api.historyAddMany({ personId: t.personId, productionIds: [t.projectId], jobs: [{ dept: 'Electric', position: 'Gaffer' }] });
  t.locationId = (await t.api.locationSave({ name: "Rosie's Diner", address: '412 Maple Ave' })).id;
  await t.api.contactAdd({ locationId: t.locationId, personId: t.personId, label: 'Owner' });
  await t.api.projectPlaceAdd(t.projectId, t.locationId, 1);
  await t.api.csSave(t.projectId, '2026-10-09', { ...(await t.api.csGet(t.projectId, '2026-10-09')), notes: 'v1' });
  return t;
}

// Each of these changes the book without changing a single row count.
const EDITS = {
  'a reworded call sheet': async (t) =>
    t.api.csSave(t.projectId, '2026-10-09', { ...(await t.api.csGet(t.projectId, '2026-10-09')), notes: 'rewritten' }),
  'a credit title': async (t) => t.api.creditSet(t.D.projectGet(t.projectId).lines[0].id, { creditTitle: 'Chief Lighting Technician' }),
  'a billing order': async (t) => t.api.creditSet(t.D.projectGet(t.projectId).lines[0].id, { billing: 7 }),
  'someone dropped from the credits': async (t) => t.api.creditSet(t.D.projectGet(t.projectId).lines[0].id, { include: false }),
  'hours on a shoot day': async (t) =>
    t.D.run('UPDATE history_days SET hours=11 WHERE id=?', t.D.q('SELECT id FROM history_days LIMIT 1')[0].id),
  'a location contact label': async (t) => t.api.contactUpdate(t.D.q('SELECT id FROM location_contacts LIMIT 1')[0].id, 'Site manager', ''),
  'days booked at a location': async (t) => t.api.projectPlaceDays(t.D.q('SELECT id FROM prod_locations LIMIT 1')[0].id, 4),
  'a job remapped to an IMDb category': async (t) => t.api.jobMapSet('Electric', 'Gaffer', 'Camera and Electrical Department'),
  'a custom list value': async (t) => t.api.listAdd('depts', 'Drone Unit'),
};

for (const [what, edit] of Object.entries(EDITS)) {
  test(`the fingerprint notices ${what}`, async () => {
    const t = await seeded();
    const before = t.B.fingerprint();
    await edit(t);
    assert.notStrictEqual(t.B.fingerprint(), before, `${what} left the fingerprint unchanged, so the backup would be skipped`);
  });
}

test('the fingerprint is stable when nothing happens', async () => {
  const t = await seeded();
  const before = t.B.fingerprint();
  await t.api.peopleAll({});
  await t.api.projectsAll({});
  await t.api.csGet(t.projectId, '2026-10-09');
  assert.strictEqual(t.B.fingerprint(), before, 'reads must not look like changes, or every launch takes a backup');
});

test('an unchanged book still skips the automatic backup', async () => {
  const t = await seeded();
  const bdir = path.join(t.dir, 'backups');
  fs.mkdirSync(bdir, { recursive: true });
  t.B.placeAdd('Test', bdir);
  await t.B.runNow({ force: true });
  const r = await t.B.runNow({ force: false, reason: 'close' });
  assert.strictEqual(r.skipped, true);
});

test('an edited call sheet makes the automatic backup run', async () => {
  const t = await seeded();
  const bdir = path.join(t.dir, 'backups');
  fs.mkdirSync(bdir, { recursive: true });
  t.B.placeAdd('Test', bdir);
  await t.B.runNow({ force: true });
  await t.api.csSave(t.projectId, '2026-10-09', { ...(await t.api.csGet(t.projectId, '2026-10-09')), notes: 'changed' });
  const r = await t.B.runNow({ force: false, reason: 'close' });
  assert.ok(!r.skipped, 'the backup was skipped after a real edit');
  assert.ok(fs.readdirSync(bdir).filter((f) => f.endsWith('.komanda')).length >= 1);
});
