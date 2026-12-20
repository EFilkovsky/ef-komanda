// R015: the top-bar Make a password button opens Settings, Password, from every page.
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

// A book with no password yet: the one the button is for.
async function noPasswordBook() {
  const t = H.freshBook();
  await t.api.skipPassword();
  await t.api.personSave({ first: 'Dana', last: 'Reyes', jobs: [{ dept: 'Grip', position: 'Grip' }] });
  t.ui.suggest = async () => [];
  t.ui.updateCheck = async () => ({ ok: true, found: false });
  t.ui.mapStatus = () => ({ configured: false, usingFallback: true, off: true, mapUrl: '' });
  t.ui.openUrl = () => ({ ok: true });
  const { build } = require('../../src/api');
  t.api = build(t.ui);
  t.api.csLookup = async () => ({ ok: false, error: 'off' });
  return t;
}

const PAGES = ['home', 'people', 'locations', 'projects', 'settings'];
const SETTINGS_TABS = ['me', 'look', 'pc', 'backups', 'io', 'maps', 'lists', 'apps', 'about'];

test('Make a password opens Settings, Password, from every page and every Settings tab', { timeout: 180000 }, async (tc) => {
  if (!browser) {
    tc.skip(why);
    return;
  }
  const t = await noPasswordBook();
  const s = await open(browser, t);
  try {
    const where = () =>
      s.page.evaluate(() => ({
        page: K.page,
        tab: (document.querySelector('.tabs .tab.on') || {}).dataset?.k || null,
        box: !!document.querySelector('.main input[placeholder="New password"]'),
      }));
    const press = async () => {
      const b = s.page.locator('.topbar button', { hasText: 'Make a password' });
      assert.equal(await b.count(), 1, 'the button is in the top bar');
      await b.click();
      await s.page.waitForFunction(() => K.page === 'settings' && !!document.querySelector('.main input[placeholder="New password"]'), null, { timeout: 5000 });
    };
    for (const p of PAGES) {
      await s.page.evaluate((x) => go(x), p);
      await s.page.waitForTimeout(150);
      await press();
      assert.deepEqual(await where(), { page: 'settings', tab: 'pass', box: true }, 'from ' + p);
    }
    for (const k of SETTINGS_TABS) {
      await s.page.evaluate((x) => {
        K.stab = x;
        return go('settings');
      }, k);
      await s.page.waitForTimeout(150);
      assert.equal((await where()).tab, k);
      await press();
      assert.deepEqual(await where(), { page: 'settings', tab: 'pass', box: true }, 'from Settings, ' + k);
    }
  } finally {
    await s.close();
  }
});
