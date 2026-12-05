// Loads the real screens (renderer/index.html) in headless Chromium, with window.komanda wired
// to the real src/ code through the real call handler (src/dispatch.js). Nothing is mocked
// between a button and the database, so a screen test fails for the reasons the app would.
//
// What is not here is Electron itself: the window, the menus, the preload script and the
// checks main.js makes on who is calling. Those still need a look on Windows.
//
// Needs Playwright (npm install -D playwright, then npx playwright install chromium). Without
// it the screen tests are skipped, except under CI, where a missing browser is a failure.
const path = require('path');
const H = require('../helpers');

const ROOT = path.join(__dirname, '..', '..');
const PAGE =
  'file://' +
  path
    .join(ROOT, 'renderer', 'index.html')
    .replace(/\\/g, '/')
    .replace(/^([A-Za-z]:)/, '/$1');

// Runs before any of the app's own scripts. It stands in for preload.js, counts listeners left
// on document and window, and keeps any error the page throws.
const INIT = `
(() => {
  window.__ev = null;
  window.komanda = {
    call: (name, ...args) => window.__kcall(name, args),
    pathFor: () => '',
    dragOut: () => {},
    on: (cb) => { window.__ev = cb; return () => { window.__ev = null; }; },
  };
  const counts = {}; window.__listeners = counts;
  for (const [target, tag] of [[document, 'doc'], [window, 'win']]) {
    const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target);
    const seen = new Map();
    target.addEventListener = (type, fn, opt) => { const k = tag + ':' + type; if (!seen.has(k)) seen.set(k, new Set()); seen.get(k).add(fn); counts[k] = seen.get(k).size; return add(type, fn, opt); };
    target.removeEventListener = (type, fn, opt) => { const k = tag + ':' + type; if (seen.has(k)) { seen.get(k).delete(fn); counts[k] = seen.get(k).size; } return remove(type, fn, opt); };
  }
  window.__errors = [];
  window.addEventListener('error', (e) => window.__errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => window.__errors.push('unhandled: ' + String((e.reason && e.reason.message) || e.reason)));
})();
`;

// One browser for the whole file. Returns { browser } or { why } when there is none to use.
async function launch() {
  let pw = null;
  for (const name of ['playwright', 'playwright-core']) {
    try {
      pw = require(name);
      break;
    } catch {
      /* try the next */
    }
  }
  if (!pw) return { why: 'Playwright is not installed (npm install -D playwright, then npx playwright install chromium)' };
  try {
    const browser = await pw.chromium.launch({
      headless: true,
      executablePath: process.env.KOMANDA_CHROMIUM || undefined,
      args: ['--no-sandbox', '--allow-file-access-from-files'],
    });
    return { browser };
  } catch (e) {
    return { why: 'Chromium could not be started: ' + String(e.message).split('\n')[0] };
  }
}

// A seeded book whose ui stub also answers what the screens ask of maps and updates.
async function screenBook(extraUi = {}) {
  const t = await H.seeded();
  const { build } = require('../../src/api');
  t.opened = [];
  t.ui = {
    ...H.stubUi(),
    openUrl(u) {
      t.opened.push(u);
      return { ok: true };
    },
    openMail() {
      return { ok: true };
    },
    suggest: async () => [],
    updateCheck: async () => ({ ok: true, found: false }),
    mapStatus: () => ({ configured: false, usingFallback: true, off: true, mapUrl: '' }),
    mapSetProxy: () => ({ ok: true }),
    mapTestProxy: async () => ({ ok: false, error: 'off' }),
    geocode: async () => null,
    placePick: async () => null,
    mapRoute: async () => null,
    ...extraUi,
  };
  t.api = build(t.ui);
  return t;
}

// Opens the app on book t. calls is every api name the page asked for, in order.
async function open(browser, t, { route } = {}) {
  const { makeDispatch } = require('../../src/dispatch');
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  // Nothing in a test goes out to the internet: map pictures, a picture in a signature and the
  // rest are refused. A test that needs a stand-in for a web page adds its own route, and a
  // route added later is asked first.
  await ctx.route(/^https?:\/\//, (r) => r.abort());
  if (route) await route(ctx);
  const page = await ctx.newPage();
  const calls = [],
    requests = [],
    log = [];
  page.on('request', (r) => requests.push(r.url()));
  const dispatch = makeDispatch(t.api, (line) => log.push(line));
  await page.exposeFunction('__kcall', async (name, args) => {
    calls.push(name);
    const r = await dispatch(name, args);
    return r === undefined ? null : JSON.parse(JSON.stringify(r)); // what crosses the real bridge is a copy, too
  });
  await page.addInitScript(INIT);
  await page.goto(PAGE);
  await page.waitForSelector('.side, .unlock, .center', { timeout: 15000 });
  await page.waitForTimeout(300);
  return {
    page,
    ctx,
    calls,
    requests,
    log,
    errors: () => page.evaluate(() => window.__errors),
    listeners: (k) => page.evaluate((key) => window.__listeners[key] || 0, k),
    // A key press as the page-wide shortcut handler sees it.
    key: (k, mods = {}) =>
      page.evaluate(
        ([key, m]) => {
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...m }));
        },
        [k, mods]
      ),
    go: async (name, param) => {
      await page.evaluate(([n, p]) => go(n, p), [name, param]);
      await page.waitForTimeout(300);
    },
    toasts: () => page.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent)),
    close: () => ctx.close(),
  };
}

module.exports = { launch, screenBook, open, H };
