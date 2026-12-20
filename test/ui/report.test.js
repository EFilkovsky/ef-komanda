// The screens, opened for real, for the fixes that came out of the test report of 5 December
// 2026. Each test goes through the tester's own steps and is named after its fix (U01, M05,
// ...), so a failure says which change came undone. See harness.js for how the page is wired up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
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
// Two minutes is far more than any of them needs; a test that waits for something that never
// comes then fails by name, and the run goes on.
const screen = (name, fn) =>
  test(name, { timeout: 120000 }, async (tc) => {
    if (!browser) {
      tc.skip(why);
      return;
    }
    const opened = [];
    const show = async (t, o) => {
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
const tmpFile = (name, text) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-')), name);
  fs.writeFileSync(f, text);
  return f;
};
// Screens answer in their own time. Rather than wait a fixed while and hope, these look again
// every 50 ms until the answer is the expected one. After 8 seconds they fail, saying what was
// seen last. `want` is a value, or a pattern for a piece of text.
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
// Where an element sits on the page, top edge, in whole pixels.
const topOf = (s, sel) => s.page.$eval(sel, (e) => Math.round(e.getBoundingClientRect().top));
// A few more people, so that lists have rows to tick.
async function morePeople(t, n = 6) {
  const ids = [];
  for (let i = 0; i < n; i++)
    ids.push(
      (
        await t.api.personSave({
          first: ['Bo', 'Cleo', 'Dev', 'Elena', 'Finn', 'Greta'][i % 6],
          last: ['Shah', 'Hart', 'Whitaker', 'Rivera', 'Okafor', 'Moss'][i % 6] + (i >= 6 ? i : ''),
          phone: '570-555-01' + String(10 + i),
          jobs: [{ dept: 'Camera', position: 'Camera Operator' }],
        })
      ).id
    );
  return ids;
}

screen('U01 renaming a project keeps the kind just picked, and a kind from a file is shown', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('project', t.projectId);
  await s.page.selectOption('.head select', 'Short film');
  await becomes(async () => (await t.api.projectGet(t.projectId)).type, 'Short film', 'the kind is saved');
  await s.page.click('.head button:has-text("Rename")');
  await s.page.fill('.modal input', 'Night Train Two');
  await s.page.keyboard.press('Enter');
  await becomes(async () => (await t.api.projectGet(t.projectId)).name, 'Night Train Two', 'the new name is saved');
  const P = await t.api.projectGet(t.projectId);
  assert.equal(P.type, 'Short film', 'the kind picked before the rename is still there');
  await t.api.projectSave({ id: t.projectId, name: 'Night Train Two', type: 'Documentary' });
  await s.go('project', t.projectId);
  assert.equal(await s.page.$eval('.head select', (e) => e.value), 'Documentary');
  assert.equal(await s.page.$eval('.head select', (e) => e.selectedOptions[0].textContent), 'Documentary');
  assert.deepEqual(await s.errors(), []);
});

screen('U02 ticking a row does not move the rows', async (show) => {
  const t = await screenBook();
  await morePeople(t);
  const s = await show(t);
  await s.go('people');
  const before = await topOf(s, '.r');
  await s.page.click('.r >> nth=1 >> .tk');
  await s.page.waitForTimeout(150);
  assert.equal(await s.page.$eval('.bulkbar', (e) => getComputedStyle(e).display), 'flex', 'the bar for ticked rows is showing');
  assert.equal(await topOf(s, '.r'), before, 'the first row is where it was');
  // five quick ticks, one under the other, leave five rows ticked
  for (let i = 2; i <= 5; i++) await s.page.click(`.r >> nth=${i} >> .tk`, { delay: 0 });
  assert.match(await s.page.$eval('.bulkbar b', (e) => e.textContent), /^5 selected$/);
  // and the box for adding people to a project
  await s.go('project', t.projectId);
  await s.page.click('.tabs >> text=People');
  await s.page.waitForTimeout(200);
  await s.page.click('button:has-text("Add person")');
  await s.page.waitForSelector('.modal .tbl .r');
  const row = '.modal .tbl .r';
  const y0 = await topOf(s, row);
  await s.page.click(`${row} >> nth=0`);
  await s.page.click(`${row} >> nth=1`);
  await s.page.waitForTimeout(100);
  assert.match(await s.page.$eval('.modal', (e) => e.textContent), /Each person keeps their own job/);
  assert.equal(await topOf(s, row), y0, 'the list in the box is where it was');
  assert.deepEqual(await s.errors(), []);
});

screen('U03 a date that does not exist is not offered as another one', async (show) => {
  const s = await show(await screenBook());
  const read = (text) =>
    s.page.evaluate((x) => {
      const r = parseDates(x, new Date(2026, 11, 5, 12));
      return [r.dates, r.bad];
    }, text);
  assert.deepEqual(await read('feb 30'), [[], ['feb 30']]);
  assert.deepEqual(await read('2/30'), [[], ['2/30']]);
  assert.deepEqual(await read('2026-02-30'), [[], ['2026-02-30']]);
  assert.deepEqual(await read('feb 28'), [['2027-02-28'], []]);
  assert.deepEqual(await read('dec 30 to 31'), [['2026-12-30', '2026-12-31'], []]);
  assert.deepEqual(await read('12/31'), [['2026-12-31'], []]);
});

screen('M05 the Edit menu undoes a delete long after the message has gone, and undoes typing in a box', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  const people = async () => (await t.api.peopleAll()).length;
  await s.page.evaluate((id) => api('personDelete', id), t.personId);
  await becomes(people, 0, 'the person is deleted');
  await until('the offer to undo is on screen', async () => (await s.toasts()).some((x) => /You can undo/.test(x)));
  // as if a minute and more had passed: the page has forgotten its own offer
  await s.page.evaluate(() => {
    K.undo = null;
    document.querySelectorAll('.toast').forEach((x) => x.remove());
  });
  await s.page.evaluate(() => window.__ev('undo'));
  await becomes(people, 1, 'the person is back');
  await until('Redo is on offer', async () => (await s.toasts()).some((x) => /^Undone\./.test(x)));
  await s.page.evaluate(() => window.__ev('redo'));
  await becomes(people, 0, 'and Redo takes them away again');
  await until('Undo is on offer again', async () => (await s.toasts()).some((x) => /^Put back\./.test(x)));
  await s.page.evaluate(() => window.__ev('undo'));
  await becomes(people, 1, 'and Undo brings them back once more');
  // with the cursor in a text box it is the typing that is undone
  await s.go('people');
  await s.page.click('.page .top input');
  await s.page.keyboard.type('zoe');
  await s.page.evaluate(() => window.__ev('undo'));
  await until('the typing is undone', async () => (await s.page.$eval('.page .top input', (e) => e.value)) !== 'zoe');
  assert.equal(await people(), 1, 'the book was left alone');
  // and with nothing to undo it says so
  await s.page.evaluate(() => document.activeElement.blur());
  await t.api.locationSave({ name: 'Nay Aug Park' }); // any other change ends the offer
  await s.page.evaluate(() => window.__ev('undo'));
  await until('it says "Nothing to undo."', async () => (await s.toasts()).includes('Nothing to undo.'));
});

screen('C15 a file of locations dropped on the window opens the locations box', async (show) => {
  const t = await screenBook();
  const f = tmpFile(
    'places.csv',
    'Name,Address,City,State,ZIP,Kind,Tags,Notes\nNay Aug Park,500 Arthur Ave,Scranton,PA,18510,Park,park;water,\n'
  );
  t.ui.grantPath(f);
  const s = await show(t);
  await s.page.evaluate((file) => {
    window.komanda.pathFor = () => file;
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'places.csv', { type: 'text/csv' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, f);
  await s.page.waitForSelector('.modal');
  assert.match(await s.page.$eval('.modal', (e) => e.textContent), /Bring in 1 location\?1 is new\./);
  assert.doesNotMatch(await s.page.$eval('.modal', (e) => e.textContent), /Match your columns/);
});

screen('C16 Ctrl+Z takes back a shoot day that was taken off and a pay rate that was changed', async (show) => {
  const t = await screenBook();
  await t.api.dayAdd(t.projectId, '2026-10-10', 'Typed');
  const s = await show(t);
  const days = async () => (await t.api.projectGet(t.projectId)).dayRows.length;
  const total = async () => (await t.api.projectCosts(t.projectId)).total;
  await s.page.evaluate((id) => go('project', id, 'days'), t.projectId);
  await s.page.waitForSelector('.tag .x');
  await s.page.click('.tag .x >> nth=1'); // the small x beside a day takes it off, with no question
  await becomes(days, 1, 'the day is taken off');
  const ready = () => until('the page has heard that this can be undone', () => s.page.evaluate(() => !!K.undo));
  await ready();
  await s.key('z', { ctrlKey: true });
  await becomes(days, 2, 'Ctrl+Z brings the day back');
  await until('and Redo is offered', async () => (await s.toasts()).some((x) => /^Undone\./.test(x)));
  // a pay rate
  await s.page.waitForSelector('.tabs');
  await s.page.click('.tabs >> text=Pay');
  await s.page.click('.tree .l1 >> text=Electric');
  await s.page.click('.tree .l2 >> text=Gaffer');
  await s.page.click('.tree .payin');
  await s.page.keyboard.type('450');
  await s.page.click('.hint >> nth=-1');
  await becomes(total, 900, 'two days at $450 are saved');
  await ready();
  await s.key('z', { ctrlKey: true });
  await becomes(total, 0, 'Ctrl+Z puts the old rate back');
  await becomes(() => s.page.$eval('.sum .box b', (e) => e.textContent), '$0', 'and the page shows it');
  assert.deepEqual(await s.errors(), []);
});

screen('U04 two messages at once do not cover each other, and an import result stays beside the Undo offer', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  await s.page.evaluate(() => {
    toast('Everything is erased. A safety copy was saved first if you had a backup location.', 6000);
    toast('Changed. You can undo erasing your book.', 9000, { label: 'Undo', run: () => {} });
    toast('Changed. You can undo erasing your book.', 9000, { label: 'Undo', run: () => {} });
  });
  const boxes = await s.page.$$eval('.toast', (els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, text: e.textContent };
    })
  );
  assert.equal(boxes.length, 2, 'the same words are shown once');
  assert.ok(boxes[0].bottom <= boxes[1].top, 'the first message ends above the second');
  // an import: the result is still there when the Undo offer arrives
  const f = tmpFile('two.csv', 'First,Last,Phone\nZoe,Abbott,570-555-0190\nArlo,Rosales,570-555-0191\n');
  t.ui.pickFile = async () => f;
  await s.page.evaluate(() => importFlow(() => go('people')));
  await s.page.waitForSelector('.modal');
  await s.page.click('.modal button.go');
  await until('the Undo offer arrives', async () => (await s.toasts()).some((x) => /You can undo the import/.test(x)));
  const after = await s.toasts();
  assert.ok(
    after.some((x) => /^Added 2, merged 0, skipped 0\.$/.test(x)),
    'the result is still on screen beside it: ' + JSON.stringify(after)
  );
});

screen('U05 counts follow the book: locations on the map, starred, one person, projects after Restore, the side bar', async (show) => {
  const t = await screenBook({ geocode: async () => null });
  // an address looked up long ago for a place that is no longer in the book
  await t.api.geoSave('1 gone st, nowhere, pa 00000', { lat: 41.4, lon: -75.6, exact: true, source: 'osm' });
  const s = await show(t);
  const stats = () => s.page.$eval('.tstats', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  await s.go('places');
  await s.page.waitForTimeout(400); // time for a wrong "on the map" to show, if there were one
  assert.equal(await stats(), '1location', 'T-01: a saved point with no location behind it is not "on the map"');
  // T-38 and T-39 on People
  const ids = await morePeople(t, 3);
  await s.go('people');
  assert.match(await stats(), /^4people/);
  await s.page.click('.r >> nth=0 >> .tk');
  await s.page.click('.bulkbar button:has-text("Star")');
  await becomes(stats, /1starred/, 'T-38: the starred count follows');
  // T-66: the side bar after a delete on the page
  const side = () => s.page.$eval('[data-ct="people"]', (e) => e.textContent);
  await s.page.evaluate(() => navCountsNow()); // the people above were added behind the page's back
  await becomes(side, '4', 'the side bar count to begin with');
  await s.page.evaluate((id) => api('personDelete', id), ids[0]);
  await becomes(side, '3', 'T-66: the side bar count follows a delete');
  // T-37 and T-39: archive all but one, look at Archived, clear the filters
  await t.api.peopleBulk([ids[1], ids[2]], 'archive');
  await s.go('people');
  assert.match(await stats(), /^1person/, 'T-39: one is a person');
  const rows = () => s.page.$$eval('.r', (r) => r.length);
  await s.page.click('.chips button:has-text("Archived")');
  await becomes(rows, 2, 'the two archived people are listed');
  await s.page.click('button:has-text("Clear filters")');
  await becomes(rows, 1, 'T-37: back on the people who are not archived');
  assert.match(await stats(), /^1person/);
  // T-45: projects after Restore
  await s.go('projects');
  assert.match(await stats(), /^1project1shoot day/);
  await t.api.projectArchive(t.projectId, true);
  await s.go('projects');
  assert.match(await stats(), /^0projects/);
  await s.page.click('.chips button:has-text("Archived")');
  await s.page.click('.r button:has-text("Restore")');
  await becomes(rows, 0, 'the project has left the Archived list');
  await s.page.click('.chips button:has-text("Active")');
  await becomes(stats, /^1project1shoot day/, 'T-45: the top line follows a Restore');
  assert.deepEqual(await s.errors(), []);
});

screen('U06 a pay box keeps the cursor, Escape takes the typing back, and the sums follow after Tab', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate((id) => go('project', id), t.projectId);
  await s.page.click('.tabs >> text=Pay');
  await s.page.click('.tree .l1 >> text=Electric');
  await s.page.click('.tree .l2 >> text=Gaffer');
  const box = '.tree .payin';
  const val = () => s.page.$eval(box, (e) => e.value);
  const text = (sel) => s.page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
  // T-18: type a rate and press Tab. The cursor is now in the "/day" box of the same row.
  await s.page.click(box);
  await s.page.keyboard.type('450');
  await s.page.keyboard.press('Tab');
  assert.equal(await s.page.evaluate(() => document.activeElement.className), 'paysel');
  await becomes(() => text('.tree .l3 .mth'), '1 day x $450 = $450', 'the small line follows while the cursor is still in the row');
  assert.equal(await text('.sum .box b'), '$450', 'and so does the total at the top');
  assert.equal(await text('.tree .l1 .amt'), '$450');
  assert.equal(await text('.tree .l2 .amt'), '$450');
  assert.equal(await s.page.evaluate(() => document.activeElement.className), 'paysel', 'the cursor was left where it was');
  // T-17: Escape puts the old amount back and nothing is saved
  await s.page.click(box);
  await s.page.keyboard.type('9');
  assert.equal(await val(), '$9');
  await s.page.keyboard.press('Escape');
  assert.equal(await val(), '$450');
  await s.page.click('.hint >> nth=-1');
  await s.page.waitForTimeout(500); // time for a wrong save to happen, if there were one
  assert.equal(await val(), '$450.00');
  assert.equal((await t.api.projectCosts(t.projectId)).total, 450);
  // T-16: a digit typed in the middle is followed by the next one in the same place
  await s.page.click(box);
  await s.page.keyboard.type('12345');
  await s.page.click('.hint >> nth=-1');
  await becomes(async () => (await t.api.projectCosts(t.projectId)).total, 12345, 'the new rate is saved');
  await s.page.click(box);
  await s.page.$eval(box, (e) => e.setSelectionRange(3, 3)); // "$12|345"
  await s.page.keyboard.type('98');
  assert.equal(await val(), '$1298345');
  await s.page.keyboard.press('Enter'); // Enter saves without leaving the box
  await becomes(() => text('.sum .box b'), '$1,298,345', 'the total follows Enter');
  // T-19: the largest amount fits in the box
  await s.page.click('.hint >> nth=-1');
  await s.page.click(box);
  await s.page.keyboard.type('999999999.99');
  await s.page.click('.hint >> nth=-1');
  assert.equal(await val(), '$999,999,999.99');
  assert.ok(await s.page.$eval(box, (e) => e.scrollWidth <= e.clientWidth), 'the whole amount shows');
  assert.deepEqual(await s.errors(), []);
});

screen('U07 a person filled in by Quick add can be saved at once, and leaving asks first', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const line = 'Rosalind Quickadd, Key Grip, 570-555-0177, rosalind.q@example.com, 500 Vine St, Scranton PA 18503';
  const quick = async () => {
    await s.go('people');
    await s.page.click('button:has-text("Quick add")');
    await s.page.fill('.modal textarea', line);
    await s.page.click('.modal button:has-text("Fill in the form")');
    await s.page.waitForSelector('.page button:has-text("Save")');
    await s.page.waitForTimeout(200); // the button is painted a moment after the form
  };
  await quick();
  assert.equal(await s.page.$eval('.page button:has-text("Save")', (b) => b.disabled), false, 'Save is ready');
  await s.page.click('.page button:has-text("Save")');
  const rosalind = async () => (await t.api.peopleAll()).find((p) => p.name === 'Rosalind Quickadd');
  await until('it says "Saved."', async () => (await s.toasts()).includes('Saved.'));
  await until('the page has moved on to the saved person', () => s.page.evaluate(() => K.page === 'person' && K.param !== 'new'));
  const saved = await rosalind();
  assert.ok(saved, 'the person is in the book');
  assert.equal(saved.phone, '570-555-0177');
  // once more, and leave without saving: the page asks
  await t.api.personDelete(saved.id);
  await quick();
  await s.page.click('.nav .n >> text=Projects');
  await s.page.waitForSelector('.modal');
  assert.match(await s.page.$eval('.modal', (e) => e.textContent), /Save your changes\?/);
  await s.page.click('.modal button:has-text("Yes, save")');
  await until('the person is saved on the way out', rosalind);
  await until('and the page went where it was sent', () => s.page.evaluate(() => K.page === 'projects'));
  assert.deepEqual(await s.errors(), []);
});

screen('U08 a menu opens under its button, closes with Escape, and stays on screen', async (show) => {
  const t = await screenBook();
  await morePeople(t, 30);
  const s = await show(t);
  await s.go('people');
  const box = (sel) =>
    s.page.$eval(sel, (e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
  await s.page.click('.r >> nth=1 >> .tk');
  await s.page.click('.bulkbar button:has-text("Export")');
  await s.page.waitForSelector('.menu');
  const btn = await box('.bulkbar button:has-text("Export")');
  const m = await box('.menu');
  assert.ok(Math.abs(m.left - btn.left) < 2, `the menu starts under the button (menu ${m.left}, button ${btn.left})`);
  assert.ok(m.top >= btn.bottom, 'and below it');
  await s.page.keyboard.press('Escape');
  assert.equal(await s.page.locator('.menu').count(), 0, 'Escape closes the menu');
  assert.equal(await s.page.$eval('.bulkbar', (e) => getComputedStyle(e).display), 'flex', 'and nothing else: the row is still ticked');
  // the list of columns
  await s.page.click('button:has-text("Customize columns")');
  await s.page.waitForSelector('.menu');
  await s.page.keyboard.press('Escape');
  assert.equal(await s.page.locator('.menu').count(), 0, 'Escape closes the list of columns');
  // a right-click on the last row in view: the whole menu is on screen
  const rows = await s.page.$$('.r');
  let low = null;
  for (const r of rows) {
    const b = await r.boundingBox();
    if (b && b.y + b.height < 900 - 30) low = r;
  }
  await low.click({ button: 'right' });
  await s.page.waitForSelector('.menu');
  assert.ok((await box('.menu')).bottom <= 900, 'the menu ends inside the window');
  await s.page.keyboard.press('Escape');
  assert.deepEqual(await s.errors(), []);
});

screen('U09 a very long name wraps in the heading, and the picture letters are first name and surname', async (show) => {
  const t = await screenBook();
  const long = 'Averylongsurname'.repeat(10);
  const id = (await t.api.personSave({ first: 'Ulla', last: long })).id;
  const s = await show(t);
  await s.go('person', id);
  const right = await s.page.$eval('.head button:has-text("Archive")', (e) => e.getBoundingClientRect().right);
  assert.ok(right <= 1400, `"Archive" is on screen (its right edge is at ${Math.round(right)})`);
  const bin = await s.page.$eval('.head > :last-child', (e) => e.getBoundingClientRect().right);
  assert.ok(bin <= 1400, 'and so is the bin');
  assert.ok(await s.page.$eval('.head h2', (e) => e.getBoundingClientRect().height > 50), 'the name takes more than one line');
  assert.equal(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing runs past the window');
  // the letters
  const letters = (name) => s.page.evaluate((n) => initials(n), name);
  assert.equal(await letters('Petra X Fairbanks'), 'PF');
  assert.equal(await letters('Petra Fairbanks'), 'PF');
  assert.equal(await letters('Zed "Zee" <b>Bold</b> \u{1F600}'), 'ZB');
  assert.equal(await letters('Sam Lee Jr.'), 'SL');
  assert.equal(await letters('Cher'), 'C');
  assert.equal(await letters('\u{1F600}'), '?');
  assert.equal(await letters(''), '?');
  // and they follow the name while it is typed
  await s.go('person', t.personId);
  const pic = () => s.page.$eval('.head .avatar', (e) => e.textContent);
  assert.equal(await pic(), 'AS');
  const field = (label) => s.page.locator(`.f:has(> label:text-is("${label}")) input`);
  await field('MI').fill('X');
  assert.equal(await pic(), 'AS', 'a middle initial does not take the place of the surname');
  await field('Last name').fill('Quill');
  assert.equal(await pic(), 'AQ');
  assert.deepEqual(await s.errors(), []);
});

screen('U10 "Work so far" shows the new pay as soon as the rate is saved', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('person', t.personId);
  await s.page.click('.tabs >> text=Jobs');
  const soFar = () => s.page.$eval('.jh:not(.jhead) .jt', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  assert.match(await soFar(), /^\$0/);
  const rate = s.page.locator('.f:has(> label:text-is("Rate ($)")) input');
  await rate.click();
  await s.page.keyboard.type('200');
  await until('Save is ready', () => s.page.$eval('.page button:has-text("Save")', (b) => !b.disabled));
  await s.page.keyboard.press('Control+s');
  await until('it says "Saved."', async () => (await s.toasts()).includes('Saved.'));
  await becomes(soFar, '$200$200 a day', 'one day on Night Train at $200');
  assert.equal(await s.page.evaluate(() => document.activeElement.tagName), 'INPUT', 'the cursor is still in the box');
  assert.deepEqual(await s.errors(), []);
});

screen('U11 Komanda opens where it was closed, and a search is kept as typed but not across a restart', async (show) => {
  const t = await screenBook();
  await t.api.personSave({ first: 'Bo', last: 'Shah' });
  const s = await show(t);
  // As good as closing Komanda and starting it again: what is kept for one sitting is gone, what
  // is kept on the PC stays.
  const restart = async () => {
    await s.page.evaluate(() => sessionStorage.clear());
    await s.page.reload();
    await s.page.waitForSelector('.side');
    await until('the first page is up', () => s.page.evaluate(() => !!document.querySelector('.main > *') && !!K.page));
  };
  const rows = () => s.page.$$eval('.r', (r) => r.length);
  const kept = (list) => s.page.evaluate((n) => sessionStorage.getItem('last_q_' + n), list);
  assert.equal(await s.page.evaluate(() => K.page), 'home', 'the very first start is on Home');
  // T-24: the words come back as typed
  await s.go('people');
  await s.page.fill('.page .top input', 'Bo Shah');
  await becomes(rows, 1, 'the search finds Bo Shah');
  await s.page.dblclick('.r');
  await s.page.waitForSelector('.head h2');
  await s.go('people');
  assert.equal(await s.page.$eval('.page .top input', (e) => e.value), 'Bo Shah');
  assert.equal(await rows(), 1, 'and the list is as it was left');
  // Projects and Locations keep theirs the same way
  for (const [name, words] of [
    ['projects', 'Night'],
    ['places', 'Rosie'],
  ]) {
    await s.go(name);
    await s.page.fill('.page .top input', words);
    await becomes(() => kept(name), words, 'the page has taken the search in');
    await s.go('home');
    await s.go(name);
    assert.equal(await s.page.$eval('.page .top input', (e) => e.value), words, name + ' keeps its search');
    assert.equal(await rows(), 1);
  }
  // T-71: closed on People with a search in the box
  await s.go('people');
  await restart();
  assert.equal(await s.page.evaluate(() => K.page), 'people', 'it opens on the page it was closed on');
  assert.equal(await s.page.$eval('.page .top input', (e) => e.value), '', 'with nothing in the search box');
  await becomes(rows, 2, 'and the whole list');
  await s.go('home');
  await restart();
  assert.equal(await s.page.evaluate(() => K.page), 'home', 'closed on Home, it opens on Home');
  assert.deepEqual(await s.errors(), []);
});

screen('U12 two doubles with the same name get buttons that tell them apart', async (show) => {
  const t = await screenBook();
  await t.api.personSave({ first: 'Bo', last: 'Quill', phone: '570-555-0102', email: 'bo.quill@example.com' });
  await t.api.personSave({ first: 'Bo', last: 'Quill', phone: '570-555-9999', email: 'bo.quill@example.com' });
  const s = await show(t);
  await s.go('dupes');
  const words = await s.page.$$eval('.dupecard .btns button', (b) => b.map((x) => x.textContent));
  assert.deepEqual(words, ['Keep Bo Quill (570-555-0102)', 'Keep Bo Quill (570-555-9999)']);
  assert.deepEqual(await s.errors(), []);
});

// Create Call Sheet for the test book's project, on the Call Times tab.
async function callSheet(s, t) {
  await s.page.evaluate((id) => go('mkcs', id), t.projectId);
  await s.page.waitForSelector('.csleft .tab');
  await s.page.waitForTimeout(500);
}
const timeBoxOf = (s, label) => s.page.locator(`label.fld:has(> span:text-is("${label}")) input`);

screen('U13 a time that cannot exist is not kept or printed, the box says why, and "noon" is a time', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await callSheet(s, t);
  const day = await s.page.evaluate(() => localStorage.getItem('cs_date_' + K.param) || '2026-10-09');
  const type = async (label, words) => {
    await timeBoxOf(s, label).click();
    await s.page.keyboard.type(words);
    await s.page.keyboard.press('Tab');
  };
  await type('Second meal', '25:99');
  await type('First shot', 'noon');
  await type('Out of location', 'half past nine');
  // the page saves half a second after the last key
  await becomes(async () => (await t.api.csGet(t.projectId, day)).times.first_shot, '12:00', '"noon" is saved as 12:00');
  assert.equal(await timeBoxOf(s, 'Second meal').inputValue(), '25:99', 'the words stay in the box');
  assert.equal(await timeBoxOf(s, 'First shot').inputValue(), '12:00 PM');
  assert.equal(await timeBoxOf(s, 'Out of location').inputValue(), 'half past nine');
  const whys = await s.page.$$eval('.fld .twhy', (e) => e.map((x) => x.textContent));
  assert.deepEqual(whys, ['Not a time Komanda can read. Type it like 6:30 pm.', 'Not a time Komanda can read. Type it like 6:30 pm.']);
  const saved = (await t.api.csGet(t.projectId, day)).times;
  assert.equal(saved.second_meal || '', '', 'nothing is kept for 25:99');
  assert.equal(saved.first_shot, '12:00');
  assert.equal(saved.out || '', '');
  const paper = await becomes(
    () => s.page.$eval('.sheetframe', (f) => f.contentDocument.body.textContent),
    /12:00 PM/,
    'the paper shows noon'
  );
  assert.doesNotMatch(paper, /2:00 AM/, 'and nothing of 25:99 is printed');
  // putting it right takes the line away
  await timeBoxOf(s, 'Second meal').fill('6:30 pm');
  assert.equal((await s.page.$$('.fld .twhy')).length, 1);
  assert.deepEqual(await s.errors(), []);
});

screen('U14 a day only looked at has no call sheet, every day is looked up, and a missing hospital is said', async (show) => {
  const t = await screenBook();
  await t.api.dayAdd(t.projectId, '2026-10-10', 'Typed');
  await t.api.dayAdd(t.projectId, '2026-10-11', 'Typed');
  await t.api.dayAdd(t.projectId, '2026-10-12', 'Typed');
  // A stand-in for the look-up: what it answers is set by the test, and it can be held back.
  const asked = [];
  let answer = () => ({ ok: true, auto: { sunrise: '07:10', sunset: '18:20', weather: 'Clear, high 60° low 41°F' } });
  let hold = null;
  t.api.csLookup = async (pid, date) => {
    asked.push(date);
    const r = answer(date);
    if (hold) await hold;
    return r;
  };
  const made = async () => (await t.api.csDays(t.projectId)).filter((d) => d.made).map((d) => d.date);
  const s = await show(t);
  await callSheet(s, t); // opens on the first day without a sheet: 10 October
  const sunrise = () => timeBoxOf(s, 'Sunrise').inputValue();
  const onPaper = () => s.page.$eval('.sheetframe', (f) => f.contentDocument.body.textContent);
  await becomes(sunrise, '7:10 AM', 'the day was looked up by itself and the answer is in the boxes');
  assert.deepEqual(asked, ['2026-10-10']);
  await becomes(onPaper, /7:10 AM/, 'and on the paper');
  await s.page.waitForTimeout(1200); // more than the half second the page waits before it saves
  assert.deepEqual(await made(), ['2026-10-09'], 'T-68: looking at the day did not make a call sheet of it');
  assert.match(
    await s.page.$eval('.erwhy', (e) => e.textContent),
    /nearest hospital did not come back/,
    'T-32: it says the hospital is missing'
  );
  // the first real change saves the sheet, with the looked-up times in it
  await s.page.locator('label.fld:has(> span:text-is("Nearest hospital")) input').fill('Regional Hospital of Scranton, 746 Jefferson Ave');
  assert.equal(await s.page.locator('.erwhy').count(), 0, 'typing a hospital takes the line away');
  await becomes(made, ['2026-10-09', '2026-10-10'], 'the first real change saves the sheet');
  assert.equal((await t.api.csGet(t.projectId, '2026-10-10')).auto.sunrise, '07:10', 'with the looked-up times in it');
  // T-48: a copy gets its own sun and weather by itself, and keeps the hospital
  answer = () => ({
    ok: true,
    auto: { sunrise: '07:11', sunset: '18:19', weather: 'Rain, high 55° low 40°F', er: 'Another hospital (9.0 mi)' },
  });
  await s.page.click('button:has-text("Copy to a new day")');
  await s.page.click('text=Sun, Oct 11');
  await becomes(sunrise, '7:11 AM', 'the new day was looked up without a press of the button');
  assert.equal(asked[asked.length - 1], '2026-10-11');
  await becomes(
    async () => (await t.api.csGet(t.projectId, '2026-10-11')).auto.sunrise,
    '07:11',
    'saved, because the copy is a sheet already'
  );
  const copy = (await t.api.csGet(t.projectId, '2026-10-11')).auto;
  assert.equal(copy.er, 'Regional Hospital of Scranton, 746 Jefferson Ave', 'the hospital that came with the copy was not replaced');
  // the button, with no hospital in the answer and none in the box
  await s.page.locator('label.fld:has(> span:text-is("Nearest hospital")) input').fill('');
  answer = () => ({ ok: true, auto: { sunrise: '07:12', sunset: '18:18' } });
  await s.page.click('button:has-text("Fill these in for me")');
  await until('it says the hospital did not come back', async () =>
    (await s.toasts()).some((x) => /^Filled in from the location\. The nearest hospital did not come back\./.test(x))
  );
  // an answer that arrives after the day was changed is dropped
  let release;
  hold = new Promise((r) => (release = r));
  answer = () => ({ ok: true, auto: { sunrise: '03:33', sunset: '03:34', weather: 'for another day' } });
  const before = asked.length;
  await s.page.click('button:has-text("Fill these in for me")'); // asks for 11 October, and waits
  await until('the look-up for 11 October is on its way', () => asked.length > before);
  await s.page.click('.bigpick >> nth=1'); // the day picker
  await s.page.click('.cal >> text="12"');
  await becomes(
    () => s.page.evaluate((id) => localStorage.getItem('cs_date_' + id), t.projectId),
    '2026-10-12',
    'the page is on 12 October'
  );
  await becomes(sunrise, '', '12 October has no sunrise yet');
  hold = null;
  answer = () => ({ ok: true, auto: { sunrise: '07:13', sunset: '18:17', weather: 'Clear' } });
  release();
  await becomes(sunrise, '7:13 AM', '12 October got its own look-up, and the answer for 11 October was not written into it');
  assert.deepEqual(asked.slice(-2), ['2026-10-11', '2026-10-12']);
  assert.deepEqual(await s.errors(), []);
});

screen('U15 Create Call Sheet follows the window: the panel goes back to its width and the paper is fitted again', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await callSheet(s, t);
  const panel = () => s.page.$eval('.csleft', (e) => Math.round(e.getBoundingClientRect().width));
  // How much of its frame the paper fills, side to side.
  const paper = () =>
    s.page.$eval('.sheetframe', (f) => {
      const p = f.contentDocument.querySelector('.paper');
      const z = parseFloat(f.contentDocument.body.style.zoom) || 1;
      return Math.round(((p.offsetWidth * z) / f.clientWidth) * 100);
    });
  await until('the paper is drawn and fitted', async () => (await paper()) > 80);
  const wide = await panel();
  const filled = await paper();
  assert.ok(filled <= 100, `the paper fills its frame to begin with (${filled}%)`);
  await s.page.setViewportSize({ width: 760, height: 900 });
  await until('a narrow window squeezes the panel', async () => (await panel()) < wide);
  await until('and the paper is made to fit: none of it is out of sight', async () => (await paper()) <= 100);
  await s.page.setViewportSize({ width: 1400, height: 900 });
  await becomes(panel, wide, 'back at full size the panel has its width again');
  await becomes(paper, filled, 'and the paper fills its frame as before');
  assert.equal(await s.page.locator('.csleft .tab >> text=Notes').isVisible(), true);
  assert.deepEqual(await s.errors(), []);
});

screen('U16 scenes: a tick box is a tick box, and the hint words fit their boxes', async (show) => {
  const t = await screenBook();
  const sheet = await t.api.csGet(t.projectId, '2026-10-09');
  await t.api.csSave(t.projectId, '2026-10-09', { ...sheet, cast: [{ first: 'Cleo', last: 'Varga', character: 'Mara', call: '' }] });
  const s = await show(t);
  await s.page.evaluate((id) => localStorage.setItem('cs_date_' + id, '2026-10-09'), t.projectId);
  await callSheet(s, t);
  await s.page.click('.csleft .tab >> text=Scenes');
  await s.page.click('button:has-text("Add a scene")');
  const cut = await s.page.$$eval('.rrow input', (els) =>
    els
      .map((e) => {
        const cs = getComputedStyle(e);
        const c = document.createElement('canvas').getContext('2d');
        c.font = cs.font;
        const edges = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((n, k) => n + parseFloat(cs[k]), 0);
        const room = e.getBoundingClientRect().width - edges;
        return c.measureText(e.placeholder).width > room ? e.placeholder : null;
      })
      .filter(Boolean)
  );
  assert.deepEqual(cut, [], 'no hint word is wider than its box');
  const tops = await s.page.$$eval('.rrow input', (els) => els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().top)));
  assert.equal(new Set(tops).size, 1, 'Scene, Set, D/N and Pages are still on one line');
  await s.page.click('.rrow .pickbtn');
  await s.page.waitForSelector('.mrow');
  const box = await s.page.$eval('.mrow input[type=checkbox]', (e) => e.getBoundingClientRect().width);
  assert.ok(box < 30, `the tick box is the size of a tick box (${box} wide)`);
  assert.ok(await s.page.$eval('.mrow b', (e) => e.getBoundingClientRect().height < 30), 'and the name is on one line');
  assert.deepEqual(await s.errors(), []);
});

screen('U17 credits: the preview keeps its shape, long lines stay in the frame, and Play runs after Restart', async (show) => {
  const t = await screenBook();
  // the project name from the report: 37 characters
  const id = (await t.api.projectSave({ name: 'Library "Test" <b>Short</b> \u{1F3AC} & Co 23' })).id;
  await t.api.dayAdd(id, '2026-12-07', 'Typed');
  await t.api.historyAddMany({ personId: t.personId, productionIds: [id], jobs: [{ dept: 'Electric', position: 'Gaffer' }] });
  const s = await show(t);
  await s.page.evaluate((pid) => {
    localStorage.setItem('mk_proj_mkcr', String(pid)); // Create Credits opens on the project used last
    return go('mkcr');
  }, id);
  await s.page.waitForSelector('.crcv');
  assert.match(await s.page.$eval('.mkhead', (e) => e.textContent), /Library "Test"/);
  await s.page.waitForTimeout(600); // the fonts and the first drawing
  // How much is drawn in the strip at each side of the frame, where nothing should be.
  const ink = () =>
    s.page.evaluate(() => {
      const cv = document.querySelector('.crcv');
      const g = cv.getContext('2d');
      const count = (x0) => {
        const d = g.getImageData(x0, 0, 24, cv.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40) n++;
        return n;
      };
      return [count(0), count(cv.width - 24)];
    });
  const scrubTo = (v) =>
    s.page.$eval(
      '.crscrub',
      (e, val) => {
        e.value = val;
        e.dispatchEvent(new Event('input', { bubbles: true }));
      },
      v
    );
  for (const shape of ['16:9', '9:16']) {
    await s.page.click(`.seg button:text-is("${shape}")`);
    await s.page.waitForTimeout(300);
    for (const at of [60, 120, 200]) {
      await scrubTo(at);
      assert.deepEqual(await ink(), [0, 0], `${shape}, at ${at} of 1000: nothing is drawn at the edges of the frame`);
    }
  }
  // T-53: the 9:16 preview is tall, in proportion
  const box = await s.page.$eval('.crcv', (e) => [e.clientWidth, e.clientHeight]);
  assert.ok(Math.abs(box[0] / box[1] - 720 / 1280) < 0.02, `the 9:16 preview is ${box[0]} by ${box[1]}`);
  // T-55: Restart, then Play
  const counter = () => s.page.$eval('.crbar .hint', (e) => e.textContent);
  for (let i = 0; i < 5; i++) {
    await s.page.click('.crbar button:text-is("Restart")');
    assert.match(await counter(), /^0:00 \//);
    await s.page.click('.crbar button:text-is("Play")');
    await until(`try ${i + 1}: the roll is running`, async () => !/^0:00 \//.test(await counter()));
    await s.page.click('.crbar button:text-is("Pause")');
  }
  assert.deepEqual(await s.errors(), []);
});

screen('U18 Home writes times in the clock chosen in Settings', async (show) => {
  const t = await screenBook();
  const day = H.iso(3); // a shoot day a few days from now, with a call sheet
  await t.api.dayAdd(t.projectId, day, 'Typed');
  const sheet = await t.api.csGet(t.projectId, day);
  await t.api.csSave(t.projectId, day, {
    ...sheet,
    times: { ...sheet.times, crew_call: '07:00', shoot_call: '08:30' },
    auto: { ...sheet.auto, sunrise: '07:20', sunset: '16:35' },
  });
  const s = await show(t);
  const home = async () => {
    await s.go('home');
    return becomes(() => s.page.$eval('.home', (e) => e.textContent), /Crew call/, 'Home shows the next shoot day');
  };
  let text = await home();
  for (const want of ['7:00 AM', '8:30 AM', '7:20 AM', '4:35 PM']) assert.ok(text.includes(want), `Home shows ${want}`);
  assert.doesNotMatch(text, /07:00|16:35/, 'and not the stored form');
  await s.page.evaluate(() => localStorage.setItem('time_fmt', '24'));
  text = await home();
  for (const want of ['07:00', '08:30', '16:35']) assert.ok(text.includes(want), `with the 24-hour clock Home shows ${want}`);
  assert.deepEqual(await s.errors(), []);
});

screen('U19 settings: a file puts every choice back, the reset includes the text size, and the erase button says so', async (show) => {
  const t = await screenBook();
  const zooms = [];
  t.ui.zoomSet = (f) => zooms.push(f);
  // what Komanda writes when every choice is at its starting value
  const atStart = tmpFile('EF Komanda settings.json', JSON.stringify({ app: 'komanda', v: 1, local: {}, theme: 'eyal', zoom: 1 }));
  t.ui.pickFile = async () => atStart;
  t.ui.grantPath(atStart);
  const s = await show(t);
  const look = async () => {
    await s.page.evaluate(() => {
      K.stab = 'look';
      return go('settings');
    });
    await s.page.waitForSelector('button:has-text("Load settings from a file")');
  };
  const changeAll = () =>
    s.page.evaluate(async () => {
      localStorage.setItem('time_fmt', '24');
      localStorage.setItem('density', 'snug');
      localStorage.setItem('calm', '0');
      localStorage.setItem('always_save', '1');
      K.theme = 'dark';
      await api('setTheme', 'dark');
    });
  const choices = () =>
    s.page.evaluate(() => ['time_fmt', 'density', 'calm', 'always_save'].map((k) => localStorage.getItem(k)).concat(K.theme));
  // T-58
  await look();
  await changeAll();
  await s.page.click('button:has-text("Load settings from a file")');
  await until('it says "Settings loaded."', async () => (await s.toasts()).includes('Settings loaded.'));
  assert.deepEqual(await choices(), [null, null, null, null, 'eyal'], 'every choice is as it was when the file was saved');
  assert.equal(zooms[zooms.length - 1], 1, 'and so is the text size');
  // T-57
  zooms.length = 0;
  await changeAll();
  await look();
  await s.page.click('button:has-text("Reset all settings")');
  await s.page.click('.modal button:has-text("Reset settings")');
  await until('it says the settings are back', async () => (await s.toasts()).includes('Settings are back to the start.'));
  assert.deepEqual(zooms, [1], 'the reset sets the text size back to Normal');
  assert.deepEqual(await choices(), [null, null, null, null, 'eyal']);
  // T-70
  await look();
  await s.page.click('button:has-text("Erase everything...")');
  await s.page.waitForSelector('.modal');
  assert.equal(await s.page.$eval('.modal button.go', (b) => b.textContent), 'Erase everything');
  await s.page.keyboard.press('Escape');
  assert.equal((await t.api.peopleAll()).length, 1, 'nothing was erased');
  assert.deepEqual(await s.errors(), []);
});

screen('U20 "Find anything" finds a setting and opens its tab', async (show) => {
  const s = await show(await screenBook());
  const find = async (words) => {
    await s.page.evaluate(() => palette());
    await s.page.waitForSelector('.palette input');
    await s.page.fill('.palette input', words);
    return s.page.$$eval('.palette .di', (e) => e.map((x) => x.textContent.trim()));
  };
  assert.ok((await find('time')).includes('Setting: Time, 12-hour or 24-hour'));
  await s.page.keyboard.press('Escape');
  assert.ok((await find('zoom')).includes('Setting: Text size'));
  await s.page.keyboard.press('Escape');
  assert.deepEqual(await find('autosave'), ['Setting: Always save my changes']);
  await s.page.keyboard.press('Enter');
  await becomes(() => s.page.evaluate(() => [K.page, K.stab]), ['settings', 'look'], 'the Look tab of Settings opens');
  await becomes(() => s.page.$eval('.page', (e) => e.textContent), /Always save my changes when I leave a page/, 'with the setting on it');
  // with nothing typed the list is the one it always was
  await s.page.evaluate(() => palette());
  await s.page.waitForSelector('.palette input');
  assert.equal((await s.page.$$eval('.palette .di', (e) => e.map((x) => x.textContent.trim())))[0], 'Go to People');
  assert.deepEqual(await s.errors(), []);
});

screen('U21 the tick on the Maps tab sits beside its words, and Save on Backups shows that it is working', async (show) => {
  const t = await screenBook({
    mapStatus: () => ({ configured: true, usingFallback: false, off: false, mapUrl: 'https://maps.komanda.test/map.html' }),
  });
  H.withBackupDir(t);
  let release;
  const held = new Promise((r) => (release = r));
  t.api.backupSchedule = async () => {
    await held;
    return { ok: true };
  };
  const s = await show(t);
  const tab = async (k) => {
    await s.page.evaluate((key) => {
      K.stab = key;
      return go('settings');
    }, k);
  };
  await tab('maps');
  await s.page.waitForSelector('.safe');
  const line = await s.page.$eval('.safe', (e) => {
    const mark = e.querySelector('span').getBoundingClientRect();
    const words = e.querySelector('.st').getBoundingClientRect();
    return { text: e.textContent, beside: mark.right <= words.left && Math.abs(mark.top - words.top) < 8 };
  });
  assert.match(line.text, /Google maps are on/);
  assert.ok(line.beside, 'the tick is on the same line as the words, to their left');
  await tab('backups');
  const save = s.page.locator('.card:has(#freq) button:text-is("Save")');
  await save.click();
  const busy = s.page.locator('.card:has(#freq) button');
  assert.equal(await busy.textContent(), 'Saving...');
  assert.equal(await busy.isDisabled(), true, 'it cannot be pressed a second time');
  release();
  await becomes(() => busy.textContent(), 'Save', 'the button is back when the answer is there');
  assert.equal(await busy.isDisabled(), false);
  await until('it says "Saved."', async () => (await s.toasts()).includes('Saved.'));
  assert.deepEqual(await s.errors(), []);
});

screen('U22 on Locations the keys stay with Komanda when the map shows the picked place', async (show) => {
  const MAP = 'https://maps.komanda.test';
  const t = await screenBook({ mapStatus: () => ({ configured: true, usingFallback: false, off: false, mapUrl: MAP + '/map.html' }) });
  await t.api.locationSave({ name: 'Nay Aug Park', address: '500 Arthur Ave', city: 'Scranton', state: 'PA', zip: '18510' });
  await t.api.geoSave('412 Maple Ave', { lat: 41.41, lon: -75.66, exact: true, source: 'google' });
  await t.api.geoSave('500 Arthur Ave, Scranton, PA 18510', { lat: 41.402, lon: -75.642, exact: true, source: 'google' });
  // A stand-in for the map page that does what a bubble on Google's map can do: when it is told
  // to show a picked place, it puts the keyboard on its own button. The browser lets a page in a
  // frame do that only for a few seconds after the user has clicked or dragged inside it.
  const standIn = `<!doctype html><body style="margin:0"><button id="bubble" style="margin:40px">bubble</button><script>
    window.took = 0;
    addEventListener('message', (e) => {
      const d = e.data || {};
      if (d.type === 'pins' && (d.pins || []).some((p) => p.selected))
        setTimeout(() => { document.getElementById('bubble').focus(); if (document.hasFocus()) window.took++; }, 60);
    });
    parent.postMessage({ source: 'komanda-map', type: 'ready' }, '*');
  </script>`;
  // From R011 the address carries the look (?scheme=dark), so the stand-in answers for any query.
  const s = await show(t, {
    route: (ctx) => ctx.route(/^https:\/\/maps\.komanda\.test\/map\.html(\?.*)?$/, (r) => r.fulfill({ contentType: 'text/html', body: standIn })),
  });
  await s.go('places');
  await until('the map page is loaded', () => s.page.frames().some((f) => f.url().startsWith(MAP)));
  await s.page.waitForTimeout(900);
  const touchMap = () => s.page.click('.mapwrap iframe', { position: { x: 300, y: 200 } });
  const search = () => s.page.$eval('.page .top input', (e) => e.value);
  const took = () =>
    s.page
      .frames()
      .find((f) => f.url().startsWith(MAP))
      .evaluate(() => window.took);
  const inKomanda = async () => (await s.page.evaluate(() => document.activeElement.tagName)) !== 'IFRAME';
  // The tester's steps, after a look at the map: click a row, press "/", type.
  await touchMap();
  const before = await took();
  await s.page.click('.r >> nth=1');
  // Komanda tells the map which place was picked, and the map takes the keyboard...
  await until('the map page took the keyboard', async () => (await took()) > before);
  // ...and Komanda takes it back.
  await until('the keyboard is not left with the map', inKomanda);
  await s.page.keyboard.press('/');
  await s.page.keyboard.type('nay');
  await becomes(search, 'nay', '"/" went to the search box, and the letters after it');
  // Typing in the search box: each pause redraws the map, which takes the keyboard again. Every
  // letter still arrives in the box, and the cursor stays in it.
  await s.page.fill('.page .top input', '');
  await touchMap();
  await s.page.click('.page .top input');
  for (const letter of 'park') {
    await until('the keyboard is back in the search box', () => s.page.evaluate(() => document.activeElement.tagName === 'INPUT'));
    await s.page.keyboard.type(letter);
    await s.page.waitForTimeout(450); // the list is filtered, the map redrawn, and the map takes the keyboard again
  }
  await becomes(search, 'park', 'every letter arrived');
  assert.equal(await s.page.evaluate(() => document.activeElement.tagName), 'INPUT', 'the cursor is still in the search box');
  // Two seconds after Komanda last told the map anything, a click on the map is the user asking
  // for the map: the keyboard stays there.
  await s.page.waitForTimeout(2200);
  await touchMap();
  await s.page.waitForTimeout(300); // time for the keyboard to be taken back, if it were
  assert.equal(await s.page.evaluate(() => document.activeElement.tagName), 'IFRAME', 'a click on the map keeps the keyboard in the map');
  // The stand-in did take the keyboard along the way, or this test would have shown nothing.
  const times = await took();
  assert.ok(times >= 2, `the map page took the keyboard ${times} times`);
  assert.deepEqual(await s.errors(), []);
});

// ---- E: the findings Eyal asked to have changed after reading the list ----

screen("E01 the archive on a person's page: Copy, Use as the phone, and the bin with Undo", async (show) => {
  const t = await screenBook();
  const finn = (await t.api.personSave({ first: 'Finn', last: 'Lin', phone: '570-555-3035', email: 'finn.lin@example.com' })).id;
  const f = tmpFile('people-4-awkward.csv', 'First,Last,Phone,Email\nFinn,Lin,570-555-0106 ext 12,finn@studio.example.com\n');
  t.ui.pickFile = async () => f;
  const r = /** @type {any} */ (await t.api.importPick());
  await t.api.importApply(r.rows, { file: r.file });
  const s = await show(t);
  await s.go('person', finn);
  await s.page.waitForSelector('.archive');
  const rows = () => s.page.$$eval('.archive .pl b', (b) => b.map((x) => x.textContent));
  assert.equal(await s.page.$eval('.archive label', (e) => e.textContent), 'Archived phone numbers and emails');
  assert.deepEqual(await rows(), ['570-555-0106 ext 12', 'finn@studio.example.com']);
  assert.match(await s.page.$eval('.archive .pl .p', (e) => e.textContent), /^From the import of people-4-awkward\.csv · /);
  await s.page.click('.archive .pl >> nth=0 >> text=Copy');
  await until('it says "Copied."', async () => (await s.toasts()).includes('Copied.'));
  // with a change not saved yet, Use asks for the save first and changes nothing
  await s.page.fill('input[placeholder="Only if different"]', 'Finnegan Lin');
  await s.page.click('.archive .pl >> nth=0 >> text=Use as the phone');
  await until('it asks for a save first', async () => (await s.toasts()).some((x) => /^Save your changes first/.test(x)));
  assert.equal((await t.api.personGet(finn)).phone, '570-555-3035');
  await s.page.click('.page button:has-text("Save")');
  await until('it is saved', async () => (await s.toasts()).includes('Saved.'));
  await s.page.click('.archive .pl >> nth=0 >> text=Use as the phone');
  await becomes(async () => (await t.api.personGet(finn)).phone, '570-555-0106 ext 12', 'the number from the archive is the phone now');
  await becomes(rows, ['finn@studio.example.com', '570-555-3035'], 'and the one before it is in the archive');
  await becomes(() => s.page.$eval('input[placeholder="570-555-0100"]', (e) => e.value), '570-555-0106 ext 12', 'the Phone box shows it');
  // the bin, then Undo in the message
  await s.page.click('.archive .pl >> nth=1 >> button.trash');
  await becomes(rows, ['finn@studio.example.com'], 'it is taken out');
  await s.page.click('.toast a:text-is("Undo")');
  await becomes(rows, ['finn@studio.example.com', '570-555-3035'], 'Undo puts it back');
  assert.deepEqual(await s.errors(), []);
});

// The preview of a people file, as Settings, Import / Export, "Bring people in" opens it.
// importFlow is not waited for: it ends only when the preview is closed.
async function previewOf(s, t, name, text) {
  const f = tmpFile(name, text);
  t.ui.pickFile = async () => f;
  await s.page.evaluate(() => {
    importFlow(() => go('people'));
  });
  await s.page.waitForSelector('.modal .r');
  return s.page.$$eval('.modal .r', (rs) =>
    rs.map((r) => ({ text: r.children[2].textContent, pick: /** @type {HTMLSelectElement} */ (r.querySelector('select')).value }))
  );
}
// The tester's people-4-awkward.csv, without its Notes column, which would open the box that
// matches columns first.
const AWKWARD_HEAD = '"Full Name",First,Last,Phone,Email,"Job Title",Department,City,State,ZIP';

screen('E02 the preview says what a row cannot fill in, and the message after Import names the person', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  const rows = await previewOf(
    s,
    t,
    'people-4-awkward.csv',
    [
      AWKWARD_HEAD,
      'Ada Vance,Ada,Vance,570-555-0101,ada.vance@example.com,Director of Photography,Camera,Scranton,PA,18503',
      'Vince Janssen,Vince,Janssen,not a phone,not-an-email,Stunt Coordinator,Stunts,Scranton,PA,ABCDE',
    ].join('\n')
  );
  assert.equal(rows[0].text, 'New');
  assert.equal(rows[1].text, 'New' + 'Not filled in, kept on the person\'s page: phone "not a phone", email "not-an-email", ZIP "ABCDE"');
  await s.page.click('.modal button.go');
  await until('the message names Vince Janssen', async () =>
    (await s.toasts()).some(
      (x) =>
        x ===
        "Added 2, merged 0, skipped 0. Vince Janssen had a phone number, email or ZIP that could not be read. It is not filled in; it is kept on the person's page."
    )
  );
  const vince = (await t.api.peopleAll()).find((p) => p.name === 'Vince Janssen');
  assert.equal(vince.phone, '');
  await s.go('person', vince.id);
  await s.page.waitForSelector('.archive');
  assert.deepEqual(
    await s.page.$$eval('.archive .pl', (ps) =>
      ps.map((p) => [p.querySelector('b').textContent, [...p.querySelectorAll('a')].map((a) => a.textContent)])
    ),
    [
      ['not a phone', ['Copy']],
      ['not-an-email', ['Copy']],
    ],
    'kept in the archive, with no "Use" for what is not a phone number or an email'
  );
  assert.deepEqual(await s.errors(), []);
});

screen('E03 the preview matches a row with one higher up in the same file', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  const rows = await previewOf(
    s,
    t,
    'people-4-awkward.csv',
    [
      AWKWARD_HEAD,
      'Bo Quill,Bo,Quill,(570) 555-0102,bo.quill@example.com,Gaffer,Electric,Scranton,PA,18503',
      'Bo Quill,Bo,Quill,570-555-9999,bo.quill@example.com,Gaffer,Electric,Dunmore,PA,18512',
    ].join('\n')
  );
  assert.deepEqual(rows, [
    { text: 'New', pick: 'add' },
    { text: 'Same as Bo Quill, higher up in this file', pick: 'merge' },
  ]);
  assert.match(await s.page.$eval('.modal .sub', (e) => e.textContent), / 1 row repeats someone higher up in this file\. /);
  await s.page.click('.modal button.go');
  await until('it is brought in', async () => (await s.toasts()).some((x) => /^Added 1, merged 1, skipped 0\./.test(x)));
  assert.equal((await t.api.peopleAll()).filter((p) => p.name === 'Bo Quill').length, 1, 'one Bo Quill');
  assert.deepEqual(await s.errors(), []);
});

screen('E04 "Days used here" is the number of call sheets the location is on, with the days under it', async (show) => {
  const t = await screenBook(); // one shoot day, Oct 9, whose call sheet has Rosie's Diner on it
  await t.api.dayAdd(t.projectId, '2026-10-10', 'Typed');
  const s = await show(t);
  await s.go('project', t.projectId);
  await s.page.click('.tabs >> text=Locations');
  await s.page.waitForSelector('.sheetdays');
  assert.equal(await s.page.$eval('.sheetdays label', (e) => e.textContent), 'Days used here');
  assert.equal(await s.page.$eval('.sheetdays b', (e) => e.textContent), '2');
  assert.equal(
    await s.page.$eval('.sheetdays .hint', (e) => e.textContent),
    'Call sheets: Fri, Oct 9. Call sheets not made yet: Sat, Oct 10. A new call sheet starts with the first three locations.'
  );
  assert.equal(
    await s.page.$$eval('.card input[type=number]', (l) => l.length),
    2,
    'no box for the days: the two left are the fee and the permit'
  );
  // taken off the call sheet of Oct 9
  const sheet = await t.api.csGet(t.projectId, '2026-10-09');
  await t.api.csSave(t.projectId, '2026-10-09', { ...sheet, locations: [] });
  await s.go('project', t.projectId); // it opens on the Locations tab again
  await becomes(() => s.page.$eval('.sheetdays b', (e) => e.textContent), '1', 'one day less');
  assert.deepEqual(await s.errors(), []);
});

screen('E05 "Save Word" on Create Call Sheet saves a Word document and says "Saved."', async (show) => {
  const t = await screenBook();
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-report-')), 'sheet.docx');
  let asked = null;
  t.ui.saveFile = async (o) => {
    asked = o;
    return out;
  };
  const s = await show(t);
  await callSheet(s, t);
  await s.page.click('button:has-text("Save Word")');
  await until('it says "Saved."', async () => (await s.toasts()).includes('Saved.'));
  assert.equal(asked.defaultPath, 'Night Train call sheet 2026-10-09.docx');
  assert.deepEqual(asked.filters, [{ name: 'Word document', extensions: ['docx'] }]);
  assert.equal(fs.readFileSync(out).subarray(0, 4).toString('latin1'), 'PK\u0003\u0004', 'a Word document, not a web page');
  assert.deepEqual(await s.errors(), []);
});
