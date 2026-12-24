// R016: three things seen on the password screens on the PC (R015).
// 1. Setup step 3 says it picked a folder in Documents: the folder it picked is on the page.
// 2. A suggestion list under a field closes when the field loses focus, on Esc and on a change of page.
// 3. After Finish on setup the person is on a drawn Home page, with the keyboard focus in it.
const test = require('node:test');
const assert = require('node:assert');
const { launch, open, H } = require('./harness');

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

const PW = 'Test-1234_efk';
// A book as it was on the PC: started without a password, with a person, no backup location.
async function skippedBook() {
  const t = H.freshBook();
  await t.api.skipPassword();
  await t.api.personSave({ first: 'Dana', last: 'Reyes', jobs: [{ dept: 'Grip', position: 'Grip' }] });
  t.ui.suggest = async () => [];
  t.ui.updateCheck = async () => ({ ok: true, found: false });
  t.ui.mapStatus = () => ({ configured: false, usingFallback: true, off: true, mapUrl: '' });
  t.ui.openUrl = () => ({ ok: true });
  t.ui.printHtml = () => ({ ok: true });
  const { build } = require('../../src/api');
  t.api = build(t.ui);
  t.api.csLookup = async () => ({ ok: false, error: 'off' });
  return t;
}
const screen = (name, fn) =>
  test(name, { timeout: 120000 }, async (tc) => {
    if (!browser) {
      tc.skip(why);
      return;
    }
    const t = await skippedBook();
    const s = await open(browser, t);
    try {
      await fn(s, t);
    } finally {
      await s.close();
    }
  });

// Settings, Password, Make password, as on the PC; then the recovery key step.
async function toStep3(s) {
  await s.page.evaluate(() => {
    K.stab = 'pass';
    return go('settings');
  });
  await s.page.fill('.main input[placeholder="New password"]', PW);
  await s.page.fill('.main input[placeholder="Again"]', PW);
  await s.page.click('.main button.go:has-text("Make password")');
  await s.page.waitForSelector('.setup .eye:has-text("Step 2 of 4")');
  await s.page.check('.setup label.cb input');
  await s.page.click('.setup button.go:has-text("Next")');
  await s.page.waitForSelector('.setup .eye:has-text("Step 3 of 4")');
}

screen('setup step 3 never says it picked a folder before the folder is on the page', async (s, t) => {
  // On the PC the folder took a moment (a OneDrive Documents folder with many files). Here the
  // overview is made slow, so the moment can be seen.
  const real = t.api.backupOverview;
  t.slowOverview = true;
  t.api.backupOverview = async (f) => {
    if (t.slowOverview) await new Promise((r) => setTimeout(r, 1500));
    return real(f);
  };
  await toStep3(s);
  const want = t.B.defaultDir();
  const pane = () => s.page.$eval('.setup .pane', (e) => e.textContent.replace(/\s+/g, ' '));
  // Every look while it works: a claim to have picked a folder comes only with the folder.
  const end = Date.now() + 6000;
  let sawWaiting = false;
  for (;;) {
    const text = await pane();
    if (/We picked a folder|Your backups go to the folder below/.test(text)) {
      assert.ok(text.includes('EF Tools Backups'), 'it says it picked a folder, and the folder is not there: ' + text);
      break;
    }
    if (/Picking a folder in your Documents/.test(text)) sawWaiting = true;
    if (Date.now() > end) assert.fail('the page never said which folder it picked: ' + text);
    await s.page.waitForTimeout(100);
  }
  assert.ok(sawWaiting, 'while it works, the page says it is picking a folder');
  const text = await pane();
  assert.doesNotMatch(text, /No backup location yet/);
  // R019 (DEC-179 item 1, DEC-184): the approved line, and no other.
  assert.match(text, /Backups are locked files\. Your backups go to the folder below\./);
  assert.equal(await s.page.$eval('.setup .pane p.sub', (e) => e.textContent), 'Backups are locked files. Your backups go to the folder below.');
  assert.doesNotMatch(text, /We picked a folder|You can change it, remove it/);
  // And what the page says is what the book holds.
  assert.deepEqual(
    t.B.places().map((p) => p.path),
    [want]
  );
});

screen('a job suggestion closes on a change of page, on Esc, and when the field loses focus', async (s) => {
  const shown = () => s.page.evaluate(() => [...document.querySelectorAll('body > .dd')].filter((e) => e.textContent.trim()).length);
  const openSuggestions = async () => {
    // As on the PC, the person was saved before the next page: no 'Save your changes?' box.
    await s.page.evaluate(() => {
      K.guard = null;
      return go('people');
    });
    await s.page.click('.main button:has-text("+ Add person")');
    await s.page.click('.main button:has-text("Jobs")');
    await s.page.click('.main button:has-text("+ Add a job")');
    const job = s.page.locator('.main input[placeholder^="Type a job"]').first();
    await job.click();
    await job.type('Gri');
    await s.page.waitForFunction(() => [...document.querySelectorAll('body > .dd')].some((e) => e.textContent.includes('Grip')), null, { timeout: 5000 });
    return job;
  };
  // A change of page, as on the PC: from the Jobs field to Settings, Backups. On the PC the window
  // was not the one in front, so the field got no blur when its page went. Here the blur is held
  // back the same way, so only the change of page can close the list.
  await openSuggestions();
  await s.page.evaluate(() => {
    window.__noBlur = (e) => e.stopPropagation();
    window.addEventListener('blur', window.__noBlur, true);
  });
  await s.page.evaluate(() => {
    K.guard = null;
    K.stab = 'backups';
    return go('settings');
  });
  await s.page.waitForTimeout(400);
  assert.equal(await shown(), 0, 'nothing of the Jobs field is left over Settings');
  await s.page.evaluate(() => window.removeEventListener('blur', window.__noBlur, true));
  // Esc.
  let job = await openSuggestions();
  await job.press('Escape');
  await s.page.waitForTimeout(150);
  assert.equal(await shown(), 0, 'Esc closes it');
  // Losing focus: the keyboard goes to the next control.
  await job.type('p');
  await s.page.waitForFunction(() => [...document.querySelectorAll('body > .dd')].some((e) => e.textContent.trim()), null, { timeout: 5000 });
  await s.page.evaluate(() => [...document.querySelectorAll('.main button')].find((b) => b.textContent.includes('Add a job')).focus());
  await s.page.waitForTimeout(400);
  assert.equal(await shown(), 0, 'it closes when the field loses focus');
  // And a list still works after a change of page closed one: a new one opens.
  job = await openSuggestions();
  assert.ok((await shown()) >= 1);
});

screen('after Finish on setup the person is on Home, drawn, with the keyboard in it', async (s) => {
  await toStep3(s);
  await s.page.click('.setup button.go:has-text("Next")');
  await s.page.waitForSelector('.setup .eye:has-text("Step 4 of 4")');
  await s.page.click('.setup button.go:has-text("Finish")');
  await s.page.waitForFunction(() => !document.querySelector('.setup') && document.querySelector('.main') && document.querySelector('.main').children.length > 0, null, { timeout: 8000 });
  await s.page.waitForTimeout(500);
  const at = await s.page.evaluate(() => ({
    page: K.page,
    drawn: document.querySelector('.main').textContent.trim().length > 0,
    focusInMain: !!document.activeElement && !!document.activeElement.closest('.main'),
    unlocked: K.status.unlocked && K.status.hasPassword,
  }));
  assert.deepEqual(at, { page: 'home', drawn: true, focusInMain: true, unlocked: true });
});
