// 1.8: the Medals page, the Medals part of Home, the switch in Settings, the medal notice and the
// share card, opened for real.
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
  test(name, async (tc) => {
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

screen('M01 the Medals page shows the rank, the ladder and all 20 medals', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('medals');
  assert.equal(await s.page.locator('.medalsp .mcard').count(), 20);
  assert.equal(await s.page.locator('.mladder > div').count(), 10);
  assert.ok((await s.page.locator('.mrank b').textContent()).length > 0);
  assert.equal(await s.page.locator('.mcard.on', { hasText: 'Rolling!' }).count(), 1, 'the seeded sheet counts as sent');
  assert.equal(await s.page.locator('.n[data-k="medals"].on').count(), 1, 'the side bar marks Medals');
  assert.deepEqual(await s.errors(), []);
});

screen('M02 Home carries a Medals part that opens the Medals page', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('home');
  assert.equal(await s.page.locator('.home .hmedals').count(), 1);
  await s.page.locator('.hmedals .more', { hasText: 'All medals' }).click();
  await s.page.waitForTimeout(300);
  assert.equal(await s.page.locator('.medalsp').count(), 1);
  assert.deepEqual(await s.errors(), []);
});

screen('M03 switched off in Settings: gone from the side bar and Home, back when switched on', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    K.stab = 'look';
    return go('settings');
  });
  await s.page.waitForTimeout(300);
  const box = s.page.locator('.sset', { hasText: 'Medals and rank' }).locator('input[type=checkbox]');
  assert.equal(await box.isChecked(), true);
  await box.uncheck();
  await s.page.waitForTimeout(200);
  assert.equal(await s.page.locator('.n[data-k="medals"]').isVisible(), false);
  await s.go('home');
  assert.equal(await s.page.locator('.home .hmedals').count(), 0);
  await s.go('medals');
  assert.equal(await s.page.locator('.medalsp h2', { hasText: 'switched off' }).count(), 1);
  await s.page.evaluate(() => {
    K.stab = 'look';
    return go('settings');
  });
  await s.page.waitForTimeout(300);
  await s.page.locator('.sset', { hasText: 'Medals and rank' }).locator('input[type=checkbox]').check();
  await s.page.waitForTimeout(200);
  assert.equal(await s.page.locator('.n[data-k="medals"]').isVisible(), true);
  assert.deepEqual(await s.errors(), []);
});

screen('M04 a new medal shows a notice bottom right that opens Medals', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('home');
  await s.page.waitForTimeout(300);
  await s.page.evaluate(() => document.querySelectorAll('.mtoast').forEach((x) => x.remove()));
  for (let i = 0; i < 5; i++) await t.api.locationSave({ name: 'Test Spot ' + i });
  await s.go('people');
  await s.page.waitForTimeout(300);
  const note = s.page.locator('.mtoast', { hasText: 'Location Scout' });
  assert.equal(await note.count(), 1);
  const box = await note.boundingBox();
  assert.ok(box && box.x > 900, 'on the right');
  assert.notEqual(
    await s.page.evaluate(() => document.activeElement && document.activeElement.className),
    'mtoast',
    'it does not take the keyboard'
  );
  await note.click();
  await s.page.waitForTimeout(300);
  assert.equal(await s.page.locator('.medalsp').count(), 1);
  assert.deepEqual(await s.errors(), []);
});

screen('M05 Share my card makes the picture and offers save, copy and caption', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('medals');
  await s.page.locator('.medalsp button', { hasText: 'Share my card' }).click();
  await s.page.waitForSelector('.modal img.mshare');
  const size = await s.page.evaluate(() => {
    const i = document.querySelector('img.mshare');
    return [i.naturalWidth, i.naturalHeight];
  });
  assert.deepEqual(size, [1080, 1080]);
  const cap = await s.page.locator('.modal textarea.mcap').inputValue();
  assert.match(cap, /EF Komanda/);
  assert.match(cap, /#EFTools/);
  await s.page.locator('.modal button', { hasText: 'Save picture' }).click();
  await s.page.waitForTimeout(300);
  assert.ok(s.calls.includes('savePng'));
  await s.page.locator('.modal button', { hasText: 'Copy caption' }).click();
  await s.page.waitForTimeout(200);
  assert.match(await s.page.locator('.modal [role=status]').textContent(), /copied|Ctrl\+C/);
  assert.deepEqual(await s.errors(), []);
});
