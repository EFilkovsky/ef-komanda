// The screens, opened for real, for 1.8.0, the family update (R004): the sort mark by mouse and by
// keyboard, the shade that does nothing, Calm animations and Windows' reduce motion, the Look picker
// with Match Windows, and the word "selected". See harness.js for how the page is wired up.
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
const settle = (s) => s.page.waitForTimeout(150);
async function crew(t) {
  for (const [first, last, phone, city] of [
    ['Cleo', 'Reed', '570-555-0103', 'Scranton'],
    ['Bo', 'Quill', '570-555-0101', 'Dunmore'],
    ['Ada', 'Vance', '570-555-0102', 'Pittston'],
  ])
    await t.api.personSave({ first, last, phone, city, jobs: [{ dept: 'Camera', position: 'Camera Operator' }] });
}
// The people list's names, top to bottom.
const names = (s) => s.page.$$eval('.lvwrap .body .r', (rs) => rs.map((r) => r.querySelector('[data-c="name"]').textContent.trim()));
// What one heading shows: its mark, its place number, aria-sort, tooltip and screen-reader words.
const heading = (s, k) =>
  s.page.$eval(`.lvwrap .hd [data-sort="${k}"]`, (e) => ({
    mark: e.querySelector('.smark path') ? e.querySelector('.smark path').getAttribute('d') : null,
    place: e.querySelector('.splace') ? e.querySelector('.splace').textContent : null,
    sort: e.getAttribute('aria-sort'),
    tip: e.title,
    said: e.getAttribute('aria-label') + '. ' + e.getAttribute('aria-description'),
    sorted: e.classList.contains('sorted'),
    tab: e.tabIndex,
  }));
const UP = 'M6 15l6-6 6 6',
  DOWN = 'M6 9l6 6 6-6';

screen('sort mark by mouse: the list starts A to Z by name, then A to Z, Z to A and back on another column', async (show) => {
  const t = await screenBook();
  await crew(t);
  const s = await show(t);
  await s.go('people');
  assert.deepEqual(await names(s), ['Ada Vance', 'Ava Stone', 'Bo Quill', 'Cleo Reed']);
  let n = await heading(s, 'name');
  assert.equal(n.mark, UP, 'the list\u2019s own order shows its mark from the start');
  assert.equal(n.sort, 'ascending');
  assert.equal(n.tip, 'Sort Z to A');
  assert.equal(n.said, 'Name. Sorted A to Z. Press to sort Z to A.');
  const c0 = await heading(s, 'city');
  assert.equal(c0.mark, null);
  assert.equal(c0.sort, null);
  assert.equal(c0.tip, 'Sort by City');

  await s.page.click('.lvwrap .hd [data-sort="phone"]');
  await settle(s);
  assert.deepEqual(await names(s), ['Ava Stone', 'Bo Quill', 'Ada Vance', 'Cleo Reed'], 'no phone, then 0101, 0102, 0103');
  await s.page.click('.lvwrap .hd [data-sort="city"]');
  await settle(s);
  const c1 = await heading(s, 'city');
  assert.equal(c1.mark, UP);
  assert.equal(c1.sort, 'ascending');
  assert.equal(c1.tip, 'Sort Z to A');
  assert.equal((await heading(s, 'name')).mark, null, 'a plain press sorts by that column alone');
  // The sorted heading and its mark are text, never red; an unsorted heading stays mute.
  const colors = await s.page.evaluate(() => {
    const css = (sel, p) => getComputedStyle(document.querySelector(sel))[p];
    return {
      sorted: css('.lvwrap .hd [data-sort="city"]', 'color'),
      mark: css('.lvwrap .hd [data-sort="city"] .smark', 'stroke'),
      quiet: css('.lvwrap .hd [data-sort="phone"]', 'color'),
      text: getComputedStyle(document.body).color,
    };
  });
  assert.equal(colors.sorted, colors.text);
  assert.equal(colors.mark, colors.text);
  assert.notEqual(colors.quiet, colors.text);

  await s.page.click('.lvwrap .hd [data-sort="city"]');
  await settle(s);
  const c2 = await heading(s, 'city');
  assert.equal(c2.mark, DOWN);
  assert.equal(c2.sort, 'descending');
  assert.equal(c2.tip, "Back to the list's own order");
  await s.page.click('.lvwrap .hd [data-sort="phone"]');
  await s.page.click('.lvwrap .hd [data-sort="phone"]');
  await settle(s);
  assert.deepEqual(await names(s), ['Cleo Reed', 'Ada Vance', 'Bo Quill', 'Ava Stone'], 'Z to A turns the order round');
  await s.page.click('.lvwrap .hd [data-sort="city"]');
  await s.page.click('.lvwrap .hd [data-sort="city"]');
  await settle(s);
  assert.equal((await heading(s, 'city')).mark, DOWN);

  await s.page.click('.lvwrap .hd [data-sort="city"]');
  await settle(s);
  assert.equal((await heading(s, 'city')).mark, null, 'the third press is off');
  assert.equal((await heading(s, 'name')).mark, UP, 'and the list is back in its own order');
  assert.deepEqual(await names(s), ['Ada Vance', 'Ava Stone', 'Bo Quill', 'Cleo Reed']);

  // Shift and press adds a column, with place numbers.
  await s.page.click('.lvwrap .hd [data-sort="jobs"]');
  await s.page.click('.lvwrap .hd [data-sort="city"]', { modifiers: ['Shift'] });
  await settle(s);
  const j = await heading(s, 'jobs'),
    c = await heading(s, 'city');
  assert.equal(j.place, '1');
  assert.equal(c.place, '2');
  assert.equal(c.said, 'City. Sorted A to Z, second. Press to sort by City alone.');
  assert.equal(j.tip, 'Sort by Job alone');
  // Remembered when the list is opened again.
  await s.go('home');
  await s.go('people');
  assert.equal((await heading(s, 'city')).place, '2');
  assert.deepEqual(await s.errors(), []);
});

screen('sort mark by keyboard: one Tab stop, arrows move, Enter sorts, Shift adds, the ring sits inside', async (show) => {
  const t = await screenBook();
  await crew(t);
  const s = await show(t);
  await s.go('people');
  const stops = await s.page.$$eval('.lvwrap .hd [data-sort]', (hs) => hs.filter((h) => h.tabIndex === 0).map((h) => h.dataset.sort));
  assert.deepEqual(stops, ['name'], 'the header row is one Tab stop, on the sorted heading');
  await s.page.focus('.lvwrap .hd [data-sort="name"]');
  await s.page.keyboard.press('ArrowRight');
  assert.equal(await s.page.evaluate(() => document.activeElement.dataset.sort), 'phone');
  await s.page.keyboard.press('ArrowRight');
  await s.page.keyboard.press('ArrowRight');
  await s.page.keyboard.press('ArrowRight');
  assert.equal(await s.page.evaluate(() => document.activeElement.dataset.sort), 'city');
  await s.page.keyboard.press('Enter');
  await settle(s);
  assert.equal((await heading(s, 'city')).mark, UP, 'Enter sorts');
  assert.equal(await s.page.evaluate(() => document.activeElement.dataset.sort), 'city', 'the keyboard stays on the heading');
  await s.page.keyboard.press(' ');
  await settle(s);
  assert.equal((await heading(s, 'city')).mark, DOWN, 'Space sorts too');
  await s.page.keyboard.press('ArrowLeft');
  await s.page.keyboard.press('Shift+Enter');
  await settle(s);
  assert.equal((await heading(s, 'jobs')).place, '2', 'Shift and Enter adds a column');
  // The focus ring: 2 px, accent-text, drawn 2 px inside the heading.
  const ring = await s.page.evaluate(() => {
    const e = document.activeElement,
      c = getComputedStyle(e);
    return { style: c.outlineStyle, width: c.outlineWidth, offset: c.outlineOffset };
  });
  assert.deepEqual(ring, { style: 'solid', width: '2px', offset: '-2px' });
  // Tab goes on past the header row, into the rows.
  await s.page.keyboard.press('Tab');
  assert.notEqual(await s.page.evaluate(() => (document.activeElement.dataset || {}).sort || ''), 'jobs');
  assert.deepEqual(await s.errors(), []);
});

screen('number columns are right-aligned, heading included, with figures that line up', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('projects');
  const r = await s.page.evaluate(() => {
    const h = document.querySelector('.lvwrap .hd [data-sort="days"]');
    const w = h.querySelector('.sh').getBoundingClientRect(),
      b = h.getBoundingClientRect(),
      pad = parseFloat(getComputedStyle(h).paddingRight);
    const c = document.querySelector('.lvwrap .body .r [data-c="days"]');
    return {
      head: Math.abs(b.right - pad - w.right) < 1.5,
      cell: getComputedStyle(c).textAlign,
      figures: getComputedStyle(c).fontVariantNumeric,
      words: getComputedStyle(document.querySelector('.lvwrap .body .r [data-c="type"]')).textAlign,
    };
  });
  assert.deepEqual(
    r,
    { head: true, cell: 'right', figures: 'tabular-nums', words: 'start' },
    'the Days heading and its figures sit at the right'
  );
  const y = await heading(s, 'year');
  assert.equal(y.tip, 'Sort by Year');
  await s.page.click('.lvwrap .hd [data-sort="year"]');
  await settle(s);
  assert.equal((await heading(s, 'year')).mark, DOWN, 'a date column starts newest first');
});

screen('a click on the shade does nothing; Esc and Cancel close the box', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('people');
  await s.page.evaluate(() => {
    window.__ans = 'waiting';
    confirmBox('Delete it?', 'It goes for good.', 'Delete', 'Cancel', { danger: true }).then((r) => (window.__ans = r));
  });
  await settle(s);
  await s.page.mouse.click(8, 8);
  await s.page.mouse.click(1390, 890);
  await settle(s);
  assert.equal(await s.page.$$eval('.modal', (m) => m.length), 1, 'the box is still open');
  assert.equal(await s.page.evaluate(() => window.__ans), 'waiting');
  await s.page.keyboard.press('Escape');
  await settle(s);
  assert.equal(await s.page.$$eval('.modal', (m) => m.length), 0, 'Esc closes it');
  // A menu still closes on a click outside it.
  await s.page.click('.lvwrap .body .r', { button: 'right' });
  await settle(s);
  assert.equal(await s.page.$$eval('.menu', (m) => m.length), 1);
  await s.page.mouse.click(700, 120);
  await settle(s);
  assert.equal(await s.page.$$eval('.menu', (m) => m.length), 0, 'the menu closed on a click outside it');
});

screen('the word is "selected": the bar, and the row menu says Select and Clear', async (show) => {
  const t = await screenBook();
  await crew(t);
  const s = await show(t);
  await s.go('people');
  await s.page.click('.lvwrap .body .r >> nth=1 >> .tk');
  await settle(s);
  assert.equal(await s.page.$eval('.bulkbar b', (e) => e.textContent), '1 selected');
  assert.match(await s.page.$eval('.bulkbar', (e) => e.textContent), /Select all 4/);
  await s.page.click('.lvwrap .body .r >> nth=1', { button: 'right' });
  await settle(s);
  const items = await s.page.$$eval('.menu .cb', (xs) => xs.map((x) => x.textContent.trim()));
  assert.ok(items.includes('Clear'), 'a selected row offers Clear: ' + items.join(' | '));
  assert.ok(!items.some((x) => /tick/i.test(x)));
  await s.page.keyboard.press('Escape');
  await s.page.click('.lvwrap .body .r >> nth=2', { button: 'right' });
  await settle(s);
  assert.ok((await s.page.$$eval('.menu .cb', (xs) => xs.map((x) => x.textContent.trim()))).includes('Select'));
  assert.equal(await s.page.$eval('.lvwrap .hd .tkall', (e) => e.title), 'Select everyone in this list');
});

screen('Calm animations is off at first start; Windows\u2019 reduce motion locks it on with the family line', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.emulateMedia({ reducedMotion: 'no-preference' });
  await s.go('settings', 'look');
  const box = () =>
    s.page.$eval('.calmbox', (l) => ({
      checked: l.querySelector('input').checked,
      disabled: l.querySelector('input').disabled,
      hint: l.querySelector('.rmhint').hidden ? '' : l.querySelector('.rmhint').textContent,
      calm: document.body.classList.contains('calm'),
      dim: getComputedStyle(l.querySelector('input')).opacity,
      hintDim: getComputedStyle(l.querySelector('.rmhint')).opacity,
      words: l.querySelector('.calmw').textContent,
      name: l.querySelector('input').getAttribute('aria-label'),
    }));
  // The label is the brand sheet's, and it is the box's name too (DEC-140 item 8).
  const WORDS = 'Calm animations (turn off movement)';
  assert.deepEqual(await box(), {
    checked: false,
    disabled: false,
    hint: '',
    calm: false,
    dim: '1',
    hintDim: '1',
    words: WORDS,
    name: null,
  });
  await s.page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(s);
  assert.deepEqual(await box(), {
    checked: true,
    disabled: true,
    hint: 'On, because Windows is set to reduce motion. You can change that in Windows Settings.',
    calm: true,
    dim: '0.45',
    hintDim: '1',
    // Locked, a screen reader says "Calm animations, checked, unavailable", then the hint.
    words: WORDS,
    name: 'Calm animations',
  });
  assert.equal(await s.page.$eval('.calmbox input', (i) => i.getAttribute('aria-describedby')), 'calm-hint');
  await s.page.emulateMedia({ reducedMotion: 'no-preference' });
  await settle(s);
  assert.equal((await box()).checked, false, 'back to the person\u2019s own choice');
  assert.equal((await box()).name, null, 'unlocked, the name is the label again');
  await s.page.click('.calmbox input');
  await settle(s);
  assert.equal((await box()).calm, true, 'the person can turn it on');
});

screen('the Look picker: four chips, one for every EF app; Match Windows follows Windows', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('settings', 'look');
  const chips = await s.page.$$eval('.chips[aria-label="Look"] .c', (cs) => cs.map((c) => c.textContent));
  assert.deepEqual(chips, ["Eyal's Theme", 'Light', 'Dark', 'Match Windows']);
  assert.match(await s.page.textContent('.page'), /Pick the colors for every EF app on this computer\. It changes right away\./);
  await s.page.emulateMedia({ colorScheme: 'dark' });
  await s.page.click('.chips[aria-label="Look"] .c:has-text("Match Windows")');
  await settle(s);
  assert.equal(await s.page.evaluate(() => document.body.className.includes('dark')), true);
  assert.equal(await s.page.textContent('.lookwin'), 'Following Windows, which is set to Dark right now.');
  await s.page.emulateMedia({ colorScheme: 'light' });
  await settle(s);
  assert.equal(await s.page.evaluate(() => document.body.classList.contains('light')), true, 'it switches when Windows does');
  assert.equal(await s.page.textContent('.lookwin'), 'Following Windows, which is set to Light right now.');
  assert.equal((await t.api.status()).theme, 'windows', 'the pick is kept');
  await s.page.click('.chips[aria-label="Look"] .c:has-text("Dark")');
  await settle(s);
  assert.equal(await s.page.$eval('.lookwin', (e) => e.hidden), true, 'the Match Windows line shows only while it is chosen');
  assert.deepEqual(await s.errors(), []);
});
