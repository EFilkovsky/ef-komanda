// R011: the fixes from the R010 screen round, on the real screens. See harness.js for how the
// page is wired up.
const test = require('node:test');
const assert = require('node:assert');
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
const screen = (name, fn) =>
  test(name, { timeout: 120000 }, async (tc) => {
    if (!browser) {
      tc.skip(why);
      return;
    }
    const opened = [];
    const show = async (t, o) => {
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
const until = async (what, check) => {
  const end = Date.now() + 8000;
  while (!(await check())) {
    if (Date.now() > end) assert.fail(what);
    await new Promise((r) => setTimeout(r, 50));
  }
};
const boxOpen = (s) => s.page.evaluate(() => !!document.querySelector('.modal'));
const boxText = (s) => s.page.$eval('.modal', (e) => e.textContent.replace(/\s+/g, ' '));
// The messages on screen: their words and their link, if any.
const messages = (s) =>
  s.page.$$eval('.toasts .toast', (t) =>
    t.map((x) => ({ msg: x.dataset.msg, link: (x.querySelector('a, button') || {}).textContent || '' }))
  );
const look = (s, l) =>
  s.page.evaluate((v) => {
    K.theme = v;
    document.body.classList.toggle('light', v === 'light');
    document.body.classList.toggle('dark', v === 'dark');
  }, l);

const REPORT_NAME = 'EF Komanda - Problem report - 2026-12-19 22-40.zip';
const reportUi = (mailed) => ({
  reportInfo: () => ({ version: '1.8.0', windows: 'Windows 11 24H2' }),
  reportSave: () => ({ ok: true, name: REPORT_NAME, mailed }),
  reportShow: () => ({ ok: true }),
});

// ---- Finding 1 ----

screen('R011 finding 1: when Windows says an email opened, Komanda still shows where to send the file', async (show) => {
  const s = await show(await screenBook(reportUi(true)));
  await s.page.evaluate(() => reportProblem());
  await s.page.waitForSelector('.modal');
  await s.page.locator('.modal button', { hasText: 'Save file and write email' }).click();
  await until('the saved box shows', async () => (await boxOpen(s)) && /Your report is saved/.test(await boxText(s)));
  const text = await boxText(s);
  for (const w of [
    'Your report is saved',
    `The file is saved in your Downloads folder as ${REPORT_NAME}.`,
    'Attach it to the email that opened. If no email opened, send it from any email you use, to eftoolssupport@eyalfilkovsky.com. Say what happened in the email.',
    'Copy the address',
    'Show the file',
    'Close',
  ])
    assert.ok(text.includes(w), w);
  assert.equal(await s.page.evaluate(() => document.activeElement.textContent), 'Copy the address', 'the keyboard is on Copy the address');
  await s.page.keyboard.press('Enter');
  await until('Copied. shows', async () => (await messages(s)).some((m) => m.msg === 'Copied.'));
  assert.equal(await s.page.evaluate(() => navigator.clipboard.readText()), 'eftoolssupport@eyalfilkovsky.com');
  assert.deepEqual(await s.errors(), []);
});

screen('R011 finding 1: with no email program, the box keeps the spec\u2019s title and words', async (show) => {
  const s = await show(await screenBook(reportUi(false)));
  await s.page.evaluate(() => reportProblem());
  await s.page.waitForSelector('.modal');
  await s.page.locator('.modal button', { hasText: 'Save file and write email' }).click();
  await until('the box shows', async () => (await boxOpen(s)) && /No email program opened/.test(await boxText(s)));
  assert.ok((await boxText(s)).includes('Send it from any email you use, to eftoolssupport@eyalfilkovsky.com. Say what happened in the email.'));
  assert.deepEqual(await s.errors(), []);
});

// ---- Finding 3 and finding 8 ----

screen('R011 finding 3: Restore from the archive says "Taken out of the archive." with Undo, one message, timed by length', async (show) => {
  const t = await screenBook();
  await t.api.personArchive(t.personId, true);
  const s = await show(t);
  await s.go('people');
  await s.page.locator('.chips .c', { hasText: /^Archived/ }).first().click();
  await s.page.waitForTimeout(300);
  await s.page.locator('button', { hasText: /^Restore$/ }).first().click();
  await until('the message shows', async () => (await messages(s)).length > 0);
  await s.page.waitForTimeout(400);
  const m = await messages(s);
  assert.deepEqual(m, [{ msg: 'Taken out of the archive.', link: 'Undo' }], 'one message, with Undo');
  assert.equal(!!(await t.api.personGet(t.personId)).archived, false);
  // Undo puts the person back in the archive.
  await s.page.locator('.toasts .toast a, .toasts .toast button', { hasText: 'Undo' }).click();
  await until('the person is archived again', async () => !!(await t.api.personGet(t.personId)).archived);
  assert.deepEqual(await s.errors(), []);
});

screen('R011 finding 8: deleting a person shows one message that names them, with Undo', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('person', t.personId);
  await s.page.locator('[title="Delete person"]').click();
  await s.page.waitForSelector('.modal');
  await s.page.locator('.modal button', { hasText: 'Delete for good' }).click();
  await until('a message shows', async () => (await messages(s)).length > 0);
  await s.page.waitForTimeout(500);
  assert.deepEqual(await messages(s), [{ msg: 'Ava Stone is deleted. You can undo the delete.', link: 'Undo' }]);
  assert.deepEqual(await s.errors(), []);
});

screen('R011 finding 8: archiving from the list\u2019s bar shows one message, with Undo', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  await s.page.click('.lvwrap .body .r >> nth=0 >> .tk');
  await s.page.waitForTimeout(200);
  await s.page.locator('.bulkbar button', { hasText: /^Archive$/ }).click();
  await until('a message shows', async () => (await messages(s)).length > 0);
  await s.page.waitForTimeout(500);
  assert.deepEqual(await messages(s), [{ msg: 'Archived 1 person. You can undo the archive.', link: 'Undo' }]);
  assert.deepEqual(await s.errors(), []);
});

screen('R011: a message\u2019s time grows with its length (tour-stops.md section 4)', async (show) => {
  const s = await show(await screenBook());
  const r = await s.page.evaluate(() => [
    msgTime('Copied.'),
    msgTime('Tour closed. You can take it again from Settings.'),
    msgTime('Taken out of the archive.', { label: 'Undo' }),
    msgTime('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen', { label: 'Undo' }),
    msgTime('word '.repeat(60)),
    msgTime('word '.repeat(60), { label: 'Undo' }),
  ]);
  assert.deepEqual(r, [2600, 3800, 9000, 9800, 8000, 12000]);
});

// ---- Findings 9, 10, 12, 13 ----

screen('R011 finding 9: Windows\u2019 scrollbars follow the look', async (show) => {
  const s = await show(await screenBook());
  for (const [l, want] of [
    ['eyal', 'dark'],
    ['dark', 'dark'],
    ['light', 'light'],
  ]) {
    await look(s, l);
    const got = await s.page.evaluate(() => [getComputedStyle(document.documentElement).colorScheme, getComputedStyle(document.body).colorScheme]);
    assert.deepEqual(got, [want, want], l);
  }
});

screen('R011 finding 10: the Google map is asked for its light colors in Light, and dark ones otherwise', async (show) => {
  const t = await screenBook({ mapStatus: () => ({ configured: true, usingFallback: false, off: false, mapUrl: 'https://maps.example.test/map.html' }) });
  const s = await show(t);
  for (const [l, want] of [
    ['light', 'scheme=light'],
    ['eyal', 'scheme=dark'],
  ]) {
    await look(s, l);
    await s.go('places');
    await until(l + ': the map is on the page', async () => !!(await s.page.$('.mapwrap.gmap iframe')));
    const src = await s.page.$eval('.mapwrap.gmap iframe', (f) => f.getAttribute('src'));
    assert.ok(src.endsWith('/map.html?' + want), l + ': ' + src);
  }
});

screen('R011 finding 12: back from the web browser, the Donate page\u2019s keyboard is on the picked amount', async (show) => {
  const s = await show(await screenBook());
  await s.page.evaluate(() => donateBox());
  await s.page.waitForSelector('.modal');
  await s.page.locator('.modal .chips .c', { hasText: '$10' }).click();
  await s.page.locator('.modal button', { hasText: 'Give with PayPal' }).click();
  // Windows takes the keyboard away to the browser, then gives the window back with nothing in it.
  await s.page.evaluate(() => {
    document.activeElement.blur();
    window.dispatchEvent(new Event('focus'));
  });
  assert.equal(await s.page.evaluate(() => document.activeElement.textContent), '$10');
  // With the keyboard in the page already, the window coming back moves nothing.
  await s.page.locator('.modal button', { hasText: 'Give with Venmo' }).focus();
  await s.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  assert.equal(await s.page.evaluate(() => document.activeElement.textContent), 'Give with Venmo');
  assert.deepEqual(await s.errors(), []);
});

screen('R011 finding 13: address suggestions show the city, so five "71 Public Square" lines can be told apart', async (show) => {
  const t = await screenBook({
    suggest: async () => [
      { placeId: 'a', name: '71 Public Square', line: '71 Public Square, Wilkes-Barre, PA, USA', secondary: 'Wilkes-Barre, PA, USA', google: true },
      { placeId: 'b', name: '71 Public Square', line: '71 Public Square, Cleveland, OH, USA', secondary: 'Cleveland, OH, USA', google: true },
    ],
  });
  const s = await show(t);
  await s.go('place', t.locationId);
  const box = s.page.locator('input[placeholder="Start typing and pick from the list"]');
  await box.click();
  await box.fill('71 Public Sq');
  await until('the list shows', async () => (await s.page.$$('.dd .di')).length === 2);
  assert.deepEqual(await s.page.$$eval('.dd .di', (d) => d.map((x) => x.textContent)), [
    '71 Public Square, Wilkes-Barre, PA, USA',
    '71 Public Square, Cleveland, OH, USA',
  ]);
});

// ---- Dates (dates.md, DEC-171 item 5) ----

screen('dates.md: this year\u2019s dates drop the year, other years keep it, and times follow the setting', async (show) => {
  const s = await show(await screenBook());
  const r = await s.page.evaluate(() => {
    const now = new Date('2026-06-01T12:00:00');
    const out = [fdate('2026-12-11', now), fdate('2025-12-11', now), fdate('2027-01-03', now)];
    localStorage.setItem('time_fmt', '12');
    out.push(fdateTime(new Date('2026-12-11T18:30:00'), now));
    localStorage.setItem('time_fmt', '24');
    out.push(fdateTime(new Date('2025-12-11T18:30:00'), now));
    out.push(fdateTime(new Date('2025-12-11T00:05:00'), now));
    localStorage.removeItem('time_fmt');
    return out;
  });
  assert.deepEqual(r, ['Fri, Dec 11', 'Thu, Dec 11, 2025', 'Sun, Jan 3, 2027', 'Fri, Dec 11, 6:30 PM', 'Thu, Dec 11, 2025, 18:30', 'Thu, Dec 11, 2025, 00:05']);
});
