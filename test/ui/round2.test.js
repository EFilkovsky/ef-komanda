// The screens, opened for real, for the fixes of part 4 of the fix list (the second Windows test,
// 5 December 2026). Each test goes through the tester's own steps and is named after its fix (S01,
// D07, ...), so a failure says which change came undone. See harness.js for how the page is wired up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { launch, screenBook, open } = require('./harness');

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
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-round2-'));
const tmpFile = (name, text) => {
  const f = path.join(tmpDir(), name);
  fs.writeFileSync(f, text);
  return f;
};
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
const toastSaid = (s, text) =>
  until(`it says "${text}"`, async () => (await s.toasts()).some((x) => (text instanceof RegExp ? text.test(x) : x === text)));
// Opens the people import on file f, the way "Bring people in" does.
async function importOn(s, t, f) {
  t.ui.pickFile = async () => f;
  await s.page.evaluate(() => {
    importFlow(() => go('people'));
  });
  await s.page.waitForSelector('.modal h3');
}
const previewRows = (s) =>
  s.page.$$eval('.modal .r', (rs) =>
    rs.map((r) => ({
      name: r.children[0].textContent,
      text: r.children[2].textContent,
      pick: /** @type {HTMLSelectElement} */ (r.querySelector('select')).value,
    }))
  );
// The tester's put-right.csv, as Phase 3 of the round 2 instructions made it.
const PUT_RIGHT = [
  'First,Last,Phone,Email,State,ZIP',
  'Ann,Lee,Tel: (570) 555-0101 (cell),Ann Lee <Ann.Lee@Example.com>,NJ,7030',
  'Ben,Ito,570-555-0102 x12,mailto:ben@example.com,PA,185031234',
  'Cy,Moss,570-555-0103; 570-555-0104,c@example.com; cy@studio.example.com,PA,n/a',
  'Di,Park,n/a,-,ON,m5v 2t6',
].join('\n');
// The book with put-right.csv brought in, the way the tester had it.
async function withPutRight() {
  const t = await screenBook();
  t.ui.pickFile = async () => tmpFile('put-right.csv', PUT_RIGHT);
  const r = /** @type {any} */ (await t.api.importPick());
  await t.api.importApply(r.rows, { file: r.file });
  const id = async (name) => (await t.api.peopleAll()).find((p) => p.name === name).id;
  return { t, ben: await id('Ben Ito'), di: await id('Di Park') };
}

screen(
  'D01 Cy Moss, who only shares a phone number with Cleo Reed, is on "Add as new", and D02 the message says what was kept',
  async (show) => {
    const t = await screenBook();
    await t.api.personSave({ first: 'Cleo', last: 'Reed', phone: '570-555-0103', email: 'cleo.reed@example.com' });
    const s = await show(t);
    await s.go('people');
    await importOn(s, t, tmpFile('put-right.csv', PUT_RIGHT));
    const cy = (await previewRows(s)).find((x) => x.name === 'Cy Moss');
    assert.match(cy.text, /^Same phone number as Cleo Reed/);
    assert.equal(cy.pick, 'add');
    assert.equal(
      await s.page.$eval('.modal p.sub', (e) => e.textContent),
      'CSV. 0 may already be in your book. 1 row has the phone number or email of someone with another name. It comes in as new unless you pick "Merge with match". Nothing changes until you press Import.'
    );
    await s.page.click('.modal button.go');
    await toastSaid(
      s,
      'Added 4, merged 0, skipped 0. Cy Moss had more than one phone number or email. The first is filled in; the others are kept on the person\'s page, under "Archived phone numbers and emails".'
    );
    const people = await t.api.peopleAll();
    assert.ok(
      people.some((p) => p.name === 'Cy Moss'),
      'Cy Moss has a card of his own'
    );
    assert.deepEqual(await s.errors(), []);
  }
);

screen("D03 Komanda's own people file opens straight in the preview", async (show) => {
  const t = await screenBook();
  const out = path.join(tmpDir(), 'EF Komanda people ticked one.csv');
  t.ui.saveFile = async () => out;
  assert.equal((await t.api.exportFile('people', 'csv', [t.personId])).ok, true);
  const s = await show(t);
  await s.go('people');
  await importOn(s, t, out);
  assert.equal(await s.page.$eval('.modal h3', (e) => e.textContent), 'Bring in 1 person', 'not "Match your columns"');
  assert.deepEqual(
    (await previewRows(s)).map((x) => [x.name, x.text, x.pick]),
    [['Ava Stone', 'Looks like Ava Stone', 'merge']]
  );
});

screen('S01 Ben Ito and Di Park, as the import gave them, can be saved after a change', async (show) => {
  const { t, ben, di } = await withPutRight();
  const s = await show(t);
  await s.go('person', ben);
  assert.equal(await field(s, 'Phone').inputValue(), '570-555-0102 ext 12');
  assert.equal(await field(s, 'ZIP').inputValue(), '18503-1234');
  await field(s, 'Name for credits').fill('Benjamin Ito');
  await pressSave(s);
  await toastSaid(s, 'Saved.');
  const B = await t.api.personGet(ben);
  assert.deepEqual([B.phone, B.profile.extra.zip, B.credit_name], ['570-555-0102 ext 12', '18503-1234', 'Benjamin Ito']);
  // Di Park: Ontario and a Canadian postal code
  await s.go('person', di);
  assert.deepEqual([await field(s, 'State').inputValue(), await field(s, 'ZIP').inputValue()], ['ON', 'M5V 2T6']);
  await field(s, 'Name for credits').fill('Di Park');
  await pressSave(s);
  await toastSaid(s, 'Saved.');
  // a postal code typed with the letters it has
  await field(s, 'ZIP').fill('');
  await field(s, 'ZIP').click();
  await s.page.keyboard.type('m5v 2t7');
  assert.equal(await field(s, 'ZIP').inputValue(), 'M5V 2T7');
  await s.page.keyboard.press('Tab');
  assert.equal(await field(s, 'ZIP').evaluate((e) => e.classList.contains('bad')), false, 'not marked wrong');
  await pressSave(s);
  await becomes(async () => (await t.api.personGet(di)).profile.extra.zip, 'M5V 2T7', 'the new postal code is saved');
  assert.deepEqual(await s.errors(), []);
});

screen('S01 the phone box takes an extension, and Backspace takes one character of it', async (show) => {
  const { t, ben } = await withPutRight();
  const s = await show(t);
  await s.go('person', ben);
  const phone = field(s, 'Phone');
  await phone.click();
  await s.page.keyboard.press('End');
  await s.page.keyboard.press('Backspace');
  assert.equal(await phone.inputValue(), '570-555-0102 ext 1', 'R-15: one Backspace, one character');
  await s.page.keyboard.type('5');
  assert.equal(await phone.inputValue(), '570-555-0102 ext 15');
  // typed with "x": kept while typing, written "ext" when the box is left
  await phone.fill('');
  await s.page.keyboard.type('5705550198 x5');
  assert.equal(await phone.inputValue(), '570-555-0198 x5');
  await s.page.keyboard.press('Tab');
  assert.equal(await phone.inputValue(), '570-555-0198 ext 5');
  assert.equal(await phone.evaluate((e) => e.classList.contains('bad')), false, 'not marked wrong');
  await pressSave(s);
  await becomes(async () => (await t.api.personGet(ben)).phone, '570-555-0198 ext 5', 'saved as written');
  // "ext" typed out, and an extension in the emergency phone too
  await phone.fill('');
  await phone.click();
  await s.page.keyboard.type('570-555-0198 ext 44');
  assert.equal(await phone.inputValue(), '570-555-0198 ext 44');
  // a number that is not one is still refused
  await phone.fill('570-555');
  await pressSave(s);
  await becomes(
    () => s.page.$eval('.page .err', (e) => e.textContent),
    /^Phone: Phone must be 10 numbers, like 570-555-0100, with an extension after it if there is one/,
    'a half number is refused as before'
  );
  assert.deepEqual(await s.errors(), []);
});

screen('S01 a ZIP of 9 numbers can be typed, and a location with a postal code from another country can be saved', async (show) => {
  const t = await screenBook();
  const tower = (await t.api.locationSave({ name: 'CN Tower', address: '290 Bremner Blvd', city: 'Toronto', state: 'ON', zip: 'M5V 3L9' }))
    .id;
  const s = await show(t);
  await s.go('person', t.personId);
  await field(s, 'State').fill('PA');
  await field(s, 'ZIP').click();
  await s.page.keyboard.type('185031234');
  assert.equal(await field(s, 'ZIP').inputValue(), '18503-1234');
  await pressSave(s);
  await toastSaid(s, 'Saved.');
  assert.equal((await t.api.personGet(t.personId)).profile.extra.zip, '18503-1234', 'the ZIP is saved');
  await s.go('place', tower);
  await field(s, 'Name').fill('CN Tower, Toronto');
  await pressSave(s);
  await becomes(async () => (await t.api.locationGet(tower)).name, 'CN Tower, Toronto', 'the location is saved');
  const L = await t.api.locationGet(tower);
  assert.deepEqual([L.state, L.zip], ['ON', 'M5V 3L9']);
  assert.deepEqual(await s.errors(), []);
});

screen("S02 a long note under a row of the import preview wraps, and every row's choice box stays in line", async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  await importOn(
    s,
    t,
    tmpFile(
      'people-4-awkward.csv',
      [
        'First,Last,Phone,Email,State,ZIP',
        'Ada,Vance,570-555-0101,ada.vance@example.com,PA,18503',
        'Vince,Janssen,not a phone,not-an-email,PA,ABCDE',
        'Zane,Novak,570-555-0126,zane.novak@example.com,PA,18512',
      ].join('\n')
    )
  );
  const box = await s.page.$eval('.modal .r', (r) => {
    const t = /** @type {HTMLElement} */ (r.parentElement);
    return {
      over: t.scrollWidth - t.clientWidth,
      lefts: [...t.querySelectorAll('select')].map((x) => Math.round(x.getBoundingClientRect().left)),
    };
  });
  assert.ok(box.over <= 1, `no sideways scrolling (${box.over} px too wide)`);
  assert.equal(new Set(box.lefts).size, 1, 'the three choice boxes are in one column: ' + box.lefts.join(', '));
  const vince = (await previewRows(s)).find((x) => x.name === 'Vince Janssen');
  assert.match(vince.text, /ZIP "ABCDE"$/, 'the whole note is there');
});

screen('S03 Home says "1 call sheet", "1 location", "1 project" and "1 person"', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('home');
  await s.page.waitForSelector('.hstat');
  assert.deepEqual(await s.page.$$eval('.hcard .srow .hstat', (x) => x.map((e) => e.textContent)), [
    '1location',
    '1project',
    '1call sheet',
    '0shoot days',
    '1person added',
  ]);
  assert.equal(await s.page.$eval('.hcard .big', (e) => e.textContent), '1person');
  assert.match(await stats(s), /^1person1project/);
});

screen('S04 Create Credits: one press of Reset puts the look back after a slider was moved', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate((pid) => {
    localStorage.setItem('mk_proj_mkcr', String(pid));
    return go('mkcr');
  }, t.projectId);
  await s.page.waitForSelector('.crlook input[aria-label="Title"]');
  const title = () => s.page.$eval('.crlook input[aria-label="Title"]', (e) => /** @type {HTMLInputElement} */ (e).value);
  await s.page.$eval('.crlook input[aria-label="Title"]', (e) => {
    /** @type {HTMLInputElement} */ (e).value = '120';
    e.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await becomes(async () => ((await t.api.rollGet(t.projectId)).look || {}).title, 120, 'the slider is saved');
  await s.page.click('.crlook button:has-text("Reset")');
  await becomes(title, '64', 'R-08: the first press is enough');
  await becomes(async () => ((await t.api.rollGet(t.projectId)).look || {}).title, 64, 'and the look is saved');
  assert.deepEqual(await s.errors(), []);
});

screen('S05 Settings: a file saved from Import / Export is on "Recent files" when This computer is opened', async (show) => {
  const t = await screenBook();
  const out = path.join(tmpDir(), 'EF Komanda people.csv');
  t.ui.saveFile = async () => out;
  const s = await show(t);
  await s.page.evaluate(() => {
    K.stab = 'pc';
    return go('settings');
  });
  await s.page.waitForSelector('.tab.on:has-text("This computer")');
  await s.page.click('.tab:has-text("Import / Export")');
  assert.equal((await s.page.evaluate(() => api('exportFile', 'people', 'csv'))).ok, true);
  await s.page.click('.tab:has-text("This computer")');
  await becomes(
    () => s.page.$$eval('.sset .pl b', (b) => b.map((x) => x.textContent)),
    ['EF Komanda people.csv'],
    'R-09: the file is listed without opening Settings again'
  );
});

screen('S06 a search that finds nothing, and an Archived view with nothing in it, say so', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const empty = () => s.page.$eval('.page .empty', (e) => e.textContent);
  await s.go('places');
  await s.page.fill('.page .top input', 'zzzz');
  await becomes(empty, 'No location matches.', 'R-10 on Locations');
  await s.go('projects');
  await s.page.fill('.page .top input', 'zzzz');
  await becomes(empty, 'No project matches.', 'R-10 on Projects');
  await s.page.fill('.page .top input', '');
  await s.page.click('.chips button:has-text("Archived")');
  await becomes(empty, 'Press "Active" to see your projects.', 'the Archived view with nothing archived');
  await becomes(() => stats(s), /^0archived/, 'and its count says what it counts');
  await t.api.projectArchive(t.projectId, true);
  await s.go('projects');
  await becomes(empty, 'All your projects are archived. Press "Archived" to see them.', 'every project archived');
  await s.go('people');
  await s.page.click('.chips button:has-text("Archived")');
  await becomes(empty, 'Press "Everyone" to see your people.', 'T-37: not "No people yet"');
  await becomes(() => stats(s), '0archived', 'T-37: not "0 people | 0 crew | 0 cast"');
  assert.deepEqual(await s.errors(), []);
});

screen('S07 "Is this the same person?" opens the card already in the book', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const before = (await t.api.peopleAll()).length;
  await s.go('person', 'new');
  await field(s, 'First name').fill('Ava');
  await field(s, 'Last name').fill('Stone');
  await s.page.keyboard.press('Control+s');
  await s.page.waitForSelector('.modal');
  assert.deepEqual(await s.page.$$eval('.modal .btns > *', (b) => b.map((x) => x.textContent)), [
    'Add as new',
    "Open Ava Stone's card",
    'Cancel',
  ]);
  await s.page.click('.modal button:has-text("Open Ava Stone\'s card")');
  await becomes(() => s.page.evaluate(() => [K.page, K.param]), ['person', t.personId], 'R-11: the card in the book is open');
  assert.equal(await s.page.$$eval('.modal', (m) => m.length), 0, 'and nothing asks about leaving the new card');
  assert.equal((await t.api.peopleAll()).length, before, 'nobody was added');
});

screen('S08 Projects, Days: after Enter the "Or type them" box keeps the cursor for the next line', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('project', t.projectId);
  await s.page.click('.tabs >> text=Days');
  const days = async () => (await t.api.projectGet(t.projectId)).dayRows.length;
  const before = await days();
  // The box the first line is typed in is marked, to tell it from the box the tab is drawn with again.
  await s.page.$eval('.dtype input', (e) => e.setAttribute('data-first', '1'));
  await s.page.click('.dtype input');
  await s.page.keyboard.type('dec 3');
  await s.page.keyboard.press('Enter');
  await s.page.keyboard.type('dec 4'); // straight away, while the first day is being added
  await becomes(days, before + 1, 'the first day is added');
  await until('R-12: the cursor is in the new box, with what was typed in the meantime', () =>
    s.page.evaluate(() => {
      const a = /** @type {HTMLInputElement} */ (document.activeElement);
      return !!a && !!a.closest('.dtype') && !a.hasAttribute('data-first') && a.value === 'dec 4';
    })
  );
  await s.page.keyboard.press('Enter');
  await becomes(days, before + 2, 'the second line goes in without a click');
  await until('the cursor is in the box again, empty', () =>
    s.page.evaluate(() => {
      const a = /** @type {HTMLInputElement} */ (document.activeElement);
      return !!a && !!a.closest('.dtype') && a.value === '';
    })
  );
  assert.deepEqual(await s.errors(), []);
});

screen('S09 the keyboard shortcuts list describes Undo and lists Redo', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => shortcutsSheet());
  await s.page.waitForSelector('.modal');
  const text = await s.page.$eval('.modal', (e) => e.textContent);
  assert.match(text, /Ctrl\+ZUndo the last change, such as a delete, an archive or an import/);
  assert.match(text, /Ctrl\+Y or Ctrl\+Shift\+ZRedo: put back what Undo took back/);
  assert.doesNotMatch(text, /Undo the last archive/);
});

screen('S10 a saved view keeps the search words as they were typed', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  await s.page.fill('.page .top input', 'Stone');
  await s.page.waitForTimeout(400);
  await s.page.click('button:has-text("+ Save view")');
  await s.page.waitForSelector('.modal input');
  assert.equal(await s.page.$eval('.modal input', (e) => /** @type {HTMLInputElement} */ (e).value), 'Stone', 'R-16: the name offered');
  await s.page.fill('.modal input', 'Stone view');
  await s.page.keyboard.press('Enter');
  await toastSaid(s, 'View saved.');
  await s.page.fill('.page .top input', '');
  await s.page.click('button:has-text("Stone view")');
  await becomes(() => s.page.$eval('.page .top input', (e) => /** @type {HTMLInputElement} */ (e).value), 'Stone', 'R-16: the search box');
});

screen("D07 the tester's steps: a delete, a call sheet saved as PDF, then Edit, Undo brings the person back", async (show) => {
  const t = await screenBook();
  const extra = (await t.api.personSave({ first: 'Add', last: 'Capstest' })).id;
  const s = await show(t);
  await s.page.evaluate((id) => api('personDelete', id), extra);
  await becomes(async () => !!(await t.api.personGet(extra)), false, 'deleted');
  await s.page.evaluate((pid) => go('mkcs', pid), t.projectId);
  await s.page.waitForSelector('button:has-text("Save PDF")');
  await s.page.click('button:has-text("Save PDF")'); // the save box is closed without saving, as Cancel would
  await until('the sheet was saved first', () => s.calls.includes('csSave'));
  await s.page.evaluate(() => window.__ev('undo'));
  await becomes(async () => !!(await t.api.personGet(extra)), true, 'T-35: Undo still works after the call sheet was saved');
  await toastSaid(s, /^Undone\./);
});
