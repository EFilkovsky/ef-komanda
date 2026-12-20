// The screens, opened for real, for the fixes of part 5 of the fix list (the third Windows test,
// 5 December 2026). Each test goes through the tester's own steps and is named after its fix (G01,
// G02, ...), so a failure says which change came undone. See harness.js for how the page is wired up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { launch, screenBook, open, H } = require('./harness');

let browser = null,
  why = '';
test.before(async () => {
  const r = await launch();
  browser = r.browser || null;
  why = r.why || '';
  if (!browser && process.env.CI) throw new Error('The screen tests cannot run: ' + why);
});
test.after(async () => {
  if (browser) await browser.close();
});

// A screen test: skipped when there is no browser, and the page is always closed afterwards.
const screen = (name, fn) =>
  test(name, { timeout: 120000 }, async (tc) => {
    if (!browser) {
      tc.skip(why);
      return;
    }
    const opened = [];
    const show = async (t, o) => {
      // Nothing here goes out to the internet: the look-ups of a call sheet are stood in for.
      t.api.csLookup = async () => ({ ok: false, error: 'off' });
      const s = await open(browser, t, o);
      opened.push(s);
      return s;
    };
    try {
      await fn(show);
    } finally {
      for (const s of opened) await s.close();
    }
  });
// Screens answer in their own time: these look again every 50 ms until the answer is the expected
// one, and after 8 seconds fail, saying what was seen last. `want` is a value, or a pattern.
async function becomes(get, want, what) {
  const end = Date.now() + 8000;
  for (;;) {
    let got;
    try {
      got = await get();
    } catch (e) {
      got = 'could not be read: ' + e.message;
    }
    if (want instanceof RegExp ? typeof got === 'string' && want.test(got) : isDeepStrictEqual(got, want)) return got;
    if (Date.now() > end) {
      if (want instanceof RegExp) assert.match(String(got), want, what);
      else assert.deepStrictEqual(got, want, what);
      assert.fail(what);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}
const until = (what, check) => becomes(async () => !!(await check()), true, what);
const stats = (s) => s.page.$eval('.tstats', (e) => e.textContent.replace(/\s+/g, ' ').trim());
const field = (s, label) => s.page.locator(`.f:has(> label:text-is("${label}")) input`);
// Ctrl+S, once the page's Save button has taken the change in: a page saves with Ctrl+S only then.
async function pressSave(s) {
  await until('Save is ready', () =>
    s.page.$eval('.page button:has-text("Save")', (b) => !(/** @type {HTMLButtonElement} */ (b).disabled))
  );
  await s.page.keyboard.press('Control+s');
}
// The save has gone through and the page holds nothing unsaved: its Save button is greyed out again.
const saved = (s) =>
  until('the page is saved', () => s.page.$eval('.page button:has-text("Save")', (b) => /** @type {HTMLButtonElement} */ (b).disabled));
const toastSaid = (s, text) =>
  until(`it says "${text}"`, async () => (await s.toasts()).some((x) => (text instanceof RegExp ? text.test(x) : x === text)));
// What a menu item of Electron's sends to the page: Edit, Undo is ('undo'); File, Import / Export is ('goto', 'io').
const menuSends = (s, ...msg) => s.page.evaluate((m) => window['__ev'](...m), msg);

screen('G01 a right-click delete is undone as "the delete", and G05 Backups still shows the backup made before it', async (show) => {
  const t = await screenBook();
  H.withBackupDir(t);
  await t.B.runNow({ force: true });
  const nell = (await t.api.personSave({ first: 'Nell', last: 'Archer' })).id;
  const s = await show(t);
  await s.go('people');
  await s.page.locator('.r', { hasText: 'Nell Archer' }).click({ button: 'right' });
  await s.page.locator('.menu .cb', { hasText: 'Delete...' }).click();
  await s.page.locator('.modal button.go', { hasText: 'Delete for good' }).click();
  // One message that says what happened, with the family's second sentence (R011 finding 8).
  await toastSaid(s, 'Deleted 1 person. You can undo the delete.Undo');
  assert.equal(await t.api.personGet(nell), null);
  const atDelete = t.B.overview({ fresh: true }).lastAny;
  await menuSends(s, 'undo');
  await toastSaid(s, 'Undone. You can put the delete back.Redo');
  assert.ok(await t.api.personGet(nell), 'Nell is back');
  // The Backups tab: the backup Komanda made just before the delete is the last one.
  await s.go('backups');
  // The date in the family's form (dates.md, from R011).
  const want = await s.page.evaluate((iso) => 'Last backup: ' + fdateTime(iso), atDelete);
  await becomes(() => s.page.$eval('.page p.sub', (e) => e.textContent), want, 'G05');
  assert.deepEqual(await s.errors(), []);
});

screen('G02 "Name for credits" is in its box when the card is opened again, and stays after another save', async (show) => {
  const t = await screenBook();
  const ben = (await t.api.personSave({ first: 'Ben', last: 'Ito', phone: '570-555-0102' })).id;
  const s = await show(t);
  await s.go('person', ben);
  await field(s, 'Name for credits').fill('Benjamin Ito');
  await pressSave(s);
  await toastSaid(s, 'Saved.');
  await saved(s);
  await s.go('people');
  await s.go('person', ben);
  await becomes(() => field(s, 'Name for credits').inputValue(), 'Benjamin Ito', 'the card opened again');
  await field(s, 'Phone').fill('570-555-0109');
  await pressSave(s);
  await saved(s);
  assert.equal((await t.api.personGet(ben)).phone, '570-555-0109', 'the phone change is saved');
  await s.go('people');
  await s.go('person', ben);
  await becomes(() => field(s, 'Name for credits').inputValue(), 'Benjamin Ito', 'after a save of something else');
  assert.equal((await t.api.personGet(ben)).credit_name, 'Benjamin Ito');
  assert.deepEqual(await s.errors(), []);
});

screen('G03 File, Import / Export opens Settings on the Import / Export tab', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  for (const from of ['home', 'people', 'settings']) {
    await s.go(from);
    await menuSends(s, 'goto', 'io');
    await becomes(() => s.page.$eval('.tabs .tab.on', (e) => e.textContent), 'Import / Export', 'from ' + from);
  }
  assert.deepEqual(await s.errors(), []);
});

screen('G06 Home: "1 person has no call time yet", and with 1 crew and 0 cast the bar is all crew', async (show) => {
  const t = await screenBook();
  const day = H.iso(3);
  await t.api.dayAdd(t.projectId, day, 'Typed');
  const sh = await t.api.csGet(t.projectId, day);
  sh.crew = [{ ...(sh.crew[0] || {}), name: 'Ava Stone', call: '' }];
  sh.cast = [];
  await t.api.csSave(t.projectId, day, sh);
  const s = await show(t);
  await s.go('home');
  await becomes(() => s.page.$eval('.nwho .warn', (e) => e.textContent), '● 1 person has no call time yet', 'the next shoot card');
  const widths = await s.page.$eval('.home .split', (e) => [...e.children].map((c) => Math.round(c.getBoundingClientRect().width)));
  assert.equal(widths[1], 0, 'no cast, so no blue');
  assert.ok(widths[0] > 50, 'all of it is crew: ' + widths);
  assert.equal(await s.page.$eval('.home .legend', (e) => e.textContent), '1 crew0 cast');
  assert.deepEqual(await s.errors(), []);
});

screen('G07 a street found without its building number is looked for once more, by the place name', async (show) => {
  const asked = [];
  const t = await screenBook({
    geocode: async (text, name) => {
      asked.push([text, name]);
      return name
        ? { lat: 41.5117, lon: -75.5742, exact: false, byName: true, named: true, state: 'Pennsylvania' }
        : { lat: 41.5155, lon: -75.5785, exact: false };
    },
  });
  await t.api.locationSave({ name: 'Archbald Pothole State Park', address: 'US-6', city: 'Eynon', state: 'PA', zip: '18403' });
  // Looked up before this fix: the street only, and never by name.
  await t.api.geoSave('US-6, Eynon, PA 18403', { lat: 41.5155, lon: -75.5785, exact: false });
  const s = await show(t);
  await s.go('places');
  await until('looked up again', () => asked.length > 0);
  assert.deepEqual(asked, [['US-6, Eynon, PA 18403', 'Archbald Pothole State Park']]);
  await s.page.locator('.plist .r', { hasText: 'Archbald Pothole State Park' }).click();
  await becomes(
    () => s.page.$eval('.mdet', (e) => e.textContent),
    /The address has no building number, so the map found this place by its name\. Check the pin before you send anyone here\.$/,
    'the note under the details'
  );
  assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.mappin')].map((p) => p.title)), [
    'Archbald Pothole State Park',
  ]);
  // Asked once: the answer is kept, with a mark that the name was tried. (The book's other location,
  // Rosie's Diner, is looked up for the first time on the first visit.)
  await s.go('home');
  await s.go('places');
  await s.page.waitForTimeout(2500);
  assert.equal(asked.filter(([text]) => text === 'US-6, Eynon, PA 18403').length, 1);
  const g = (await t.api.geoAll())['us-6, eynon, pa 18403'];
  assert.deepEqual([g.lat, g.byName, g.named], [41.5117, true, true]);
  assert.deepEqual(await s.errors(), []);
});

screen('G08 the Library project counts the library its call sheet uses, and adds it with one press', async (show) => {
  const t = await screenBook();
  const a = t.api;
  const lib = (
    await a.locationSave({ name: 'Albright Memorial Library', address: '500 Vine St', city: 'Scranton', state: 'PA', zip: '18509' })
  ).id;
  const pid = (await a.projectSave({ name: 'Library' })).id;
  const sh = await a.csGet(pid, '2026-12-11');
  sh.locations = [{ name: 'Albright Memorial Library', address: '500 Vine St, Scranton, PA 18509', parking: '', notes: '' }];
  await a.csSave(pid, '2026-12-11', sh);
  const s = await show(t);
  await s.go('project', pid);
  await becomes(() => stats(s), /1location$/, 'R-8: not "0 locations"');
  await s.page.click('.tabs .tab[data-k="places"]');
  const card = s.page.locator('.card.sheetonly');
  await becomes(() => card.innerText(), /Albright Memorial Library[\s\S]*Call sheets: Fri, Dec 11\./, 'listed as used on a call sheet');
  await card.locator('button', { hasText: 'Add to this project' }).click();
  await becomes(
    () => s.page.locator('.card').first().innerText(),
    /Albright Memorial Library[\s\S]*Days used here\s*1/,
    'now one of its own'
  );
  assert.equal(await s.page.locator('.card.sheetonly').count(), 0);
  await becomes(() => stats(s), /1location$/, 'still one location');
  assert.deepEqual(
    (await a.projectGet(pid)).places.map((x) => x.lid),
    [lib]
  );
  assert.deepEqual(await s.errors(), []);
});

screen('G09 the shortcuts list has one line for Ctrl+S and gives "?" with the Help menu\'s Shift+/', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('home');
  await s.key('?');
  await s.page.waitForSelector('.modal .krow');
  const rows = await s.page.$$eval('.modal .krow', (rs) =>
    rs.map((r) => [r.querySelector('kbd').textContent, r.querySelector('span').textContent])
  );
  assert.deepEqual(
    rows.filter(([k]) => k === 'Ctrl+S'),
    [['Ctrl+S', 'Save the person or the location you are editing. On Create Call Sheet: save PDF. On Create Credits: save picture']]
  );
  assert.deepEqual(
    rows.find(([, w]) => w === 'Show this list'),
    ['? (Shift+/)', 'Show this list']
  );
  const main = fs.readFileSync(path.join(__dirname, '..', '..', 'main.js'), 'utf8');
  assert.match(main, /label: '&Keyboard shortcuts', accelerator: 'Shift\+\/'/, 'the Help menu says Shift+/');
  assert.deepEqual(await s.errors(), []);
});
