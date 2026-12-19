// The screens, opened for real, for the 1.7.4 hotfix: delete boxes start on Cancel (part D) and the
// text cuts in About and on the Donate page (part C). See harness.js for how the page is wired up.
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
const focused = (s) =>
  s.page.evaluate(() => {
    const a = document.activeElement;
    return a ? a.tagName + '|' + a.className + '|' + a.textContent.trim() : '';
  });
const boxOpen = (s) => s.page.evaluate(() => !!document.querySelector('.modal'));
const settle = (s) => s.page.waitForTimeout(120); // past the box's own 30 ms focus step

screen('D: a danger confirm box starts on Cancel; Enter and Esc cancel; a click still does it', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const ask = (danger) =>
    s.page.evaluate((d) => {
      window.__ans = 'waiting';
      confirmBox('Delete it?', 'It goes for good.', 'Delete', 'Cancel', d ? { danger: true } : undefined).then((r) => (window.__ans = r));
    }, danger);
  const ans = () => s.page.evaluate(() => window.__ans);

  await ask(true);
  await settle(s);
  assert.equal(await focused(s), 'A|lnk|Cancel', 'focus starts on Cancel');
  await s.page.keyboard.press('Enter');
  await until('Enter closes the box', async () => !(await boxOpen(s)));
  assert.equal(await ans(), false, 'Enter cancels');

  await ask(true);
  await settle(s);
  await s.page.keyboard.press('Escape');
  await until('Esc closes the box', async () => !(await boxOpen(s)));
  assert.equal(await ans(), false, 'Esc cancels');

  // Focus moved off Cancel (a click on the text): Enter still cancels, it never presses Delete.
  await ask(true);
  await settle(s);
  await s.page.click('.modal p.sub');
  await s.page.keyboard.press('Enter');
  await until('Enter closes the box', async () => !(await boxOpen(s)));
  assert.equal(await ans(), false, 'Enter cancels even with focus off Cancel');

  await ask(true);
  await settle(s);
  const order = await s.page.$$eval('.modal .btns > *', (xs) => xs.map((x) => x.textContent.trim()));
  assert.deepEqual(order, ['Delete', 'Cancel'], 'the button order is unchanged');
  await s.page.click('.modal button.go');
  await until('the click closes the box', async () => !(await boxOpen(s)));
  assert.equal(await ans(), true, 'clicking the action still does it');
  assert.deepEqual(await s.errors(), []);
});

screen('D: every other box keeps 1.7.3 behaviour: focus on the main button, Enter presses it', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    window.__ans = 'waiting';
    confirmBox('Use a book from a folder?', 'Komanda restarts.', 'Pick a folder', 'Cancel').then((r) => (window.__ans = r));
  });
  await settle(s);
  assert.equal(await focused(s), 'BUTTON|go|Pick a folder');
  await s.page.keyboard.press('Enter');
  await until('Enter closes the box', async () => !(await boxOpen(s)));
  assert.equal(await s.page.evaluate(() => window.__ans), true);
});

screen('D: the real Delete boxes for a person start on Cancel, and Enter keeps the person', async (show) => {
  const t = await screenBook();
  const nell = (await t.api.personSave({ first: 'Nell', last: 'Archer' })).id;
  const s = await show(t);
  // From the list: right-click, Delete...
  await s.go('people');
  await s.page.locator('.r', { hasText: 'Nell Archer' }).click({ button: 'right' });
  await s.page.locator('.menu .cb', { hasText: 'Delete...' }).click();
  await s.page.waitForSelector('.modal');
  await settle(s);
  assert.equal(await focused(s), 'A|lnk|Cancel', 'the list Delete box starts on Cancel');
  await s.page.keyboard.press('Enter');
  await until('the box closes', async () => !(await boxOpen(s)));
  assert.ok(await t.api.personGet(nell), 'Enter kept Nell');
  // From the person's own page: the trash button opens the wide Delete box.
  await s.go('person', nell);
  await s.page.click('button[title="Delete person"]');
  await s.page.waitForSelector('.modal');
  await settle(s);
  assert.equal(await focused(s), 'A|lnk|Cancel', 'the person page Delete box starts on Cancel');
  await s.page.keyboard.press('Enter');
  await until('the box closes', async () => !(await boxOpen(s)));
  assert.ok(await t.api.personGet(nell), 'Enter kept Nell');
  const order = await (async () => {
    await s.page.click('button[title="Delete person"]');
    await s.page.waitForSelector('.modal');
    return s.page.$$eval('.modal .btns > *', (xs) => xs.map((x) => x.textContent.trim()));
  })();
  assert.deepEqual(order, ['Delete for good', 'Archive instead', 'Cancel'], 'the button order is unchanged');
  await s.page.click('.modal button.go');
  await until('Nell is deleted by the click', async () => (await t.api.personGet(nell)) == null);
  assert.deepEqual(await s.errors(), []);
});

screen('C: the text cuts in About and on the Donate page, in every look', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  for (const look of ['eyal', 'light', 'dark']) {
    await s.page.evaluate((l) => {
      K.theme = l;
      document.body.classList.toggle('light', l === 'light');
      document.body.classList.toggle('dark', l === 'dark');
    }, look);
    assert.equal(await s.page.evaluate(() => document.body.className.match(/\b(light|dark)\b/)?.[1] || 'eyal'), look);
    await s.go('settings', 'about');
    const about = await s.page.$eval('.page', (e) => e.textContent.replace(/\s+/g, ' '));
    // 1.8.0: "and no subscription" went, since the brand check fails any "subscription" (DEC-036).
    // R008 (DEC-152 item 6): "Your book lives", and "There is no account." is said once on the page.
    assert.match(about, /Your book lives on your own computer\. There is no account\./, look);
    assert.doesNotMatch(about, /Everything lives on your own computer/, look);
    assert.equal(about.split('There is no account.').length - 1, 1, look + ': "There is no account." once');
    assert.match(about, /Your book stays on your computer, and EF Komanda never uploads it\./, look);
    assert.doesNotMatch(about, /subscription/i, look);
    assert.doesNotMatch(about, /no server, no account|never will be/, look);
    assert.doesNotMatch(about, /In the works|EF Wrangler|pro option|phone app/i, look);
    assert.doesNotMatch(about, /Where this is going|middle of a set of tools|Suggestions are welcome/, look);
    await s.page.evaluate(() => donateBox());
    await s.page.waitForSelector('.modal');
    const donate = await s.page.$eval('.modal', (e) => e.textContent.replace(/\s+/g, ' '));
    // 1.8.0: the Donate page is the family's (donate.md, Piece 3). "No advert" went with it.
    assert.match(
      donate,
      /EF Komanda is free\. If it has saved you time on a shoot, you can give something back here\. A donation unlocks nothing\./,
      look
    );
    assert.doesNotMatch(donate, /No advert|never touch this app|nothing counting what you do/, look);
    assert.doesNotMatch(donate, /stays free/, look);
    assert.doesNotMatch(donate, /paid tier/i, look);
    await s.page.keyboard.press('Escape');
    await until('the Donate box closes', async () => !(await boxOpen(s)));
  }
  assert.deepEqual(await s.errors(), []);
});

screen('C: the Move your book box no longer names another app', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('settings', 'pc');
  await s.page
    .locator('.page button', { hasText: /^Move my book/ })
    .first()
    .click();
  await s.page.waitForSelector('.modal');
  const text = await s.page.$eval('.modal', (e) => e.textContent.replace(/\s+/g, ' '));
  assert.match(text, /The old file stays put until you delete it\./);
  assert.doesNotMatch(text, /Wrangler|old place/);
  await s.page.keyboard.press('Escape');
});
