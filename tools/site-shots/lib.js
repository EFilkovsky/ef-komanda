// Shared: demo book + open a page of the real app in headless Chrome.
if (!process.env.CI) process.env.KOMANDA_CHROMIUM = '/usr/bin/google-chrome';
const path = require('path');
const REPO = (process.env.KOMANDA_REPO || '/home/claude/ef-komanda');
const { launch, screenBook } = require(path.join(REPO, 'test/ui/harness'));
const PAGE = 'file://' + path.join(REPO, 'renderer', 'index.html');
const INIT = `window.komanda={call:(n,...a)=>window.__kcall(n,a),pathFor:()=> '',dragOut:()=>{},on:()=>()=>{}};`;
// Approximate public coordinates for the demo's real public places.
const GEO = {
  'Steamtown National Historic Site': [41.4084, -75.6712],
  'Electric City Trolley Museum': [41.4076, -75.6696],
  'Lackawanna Coal Mine Tour': [41.4386, -75.7146],
  'Nay Aug Park': [41.4069, -75.6437],
};
async function book(extraUi = {}) {
  const geocode = async (addr, name) => {
    const k = Object.keys(GEO).find((n) => (name || '').includes(n) || (addr || '').includes(n));
    return k ? { lat: GEO[k][0], lon: GEO[k][1], exact: true } : null;
  };
  const t = await screenBook({ geocode, ...extraUi });
  await require('./seed')(t);
  return t;
}
async function open(browser, t, { w = 1360, h = 848, tiles = false } = {}) {
  const { makeDispatch } = require(path.join(REPO, 'src/dispatch'));
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await ctx.route(/^https?:\/\//, (r) => (tiles && /tile\.openstreetmap\.org/.test(r.request().url()) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const dispatch = makeDispatch(t.api, () => {});
  await page.exposeFunction('__kcall', async (n, args) => { const r = await dispatch(n, args); return r === undefined ? null : JSON.parse(JSON.stringify(r)); });
  await page.addInitScript(INIT);
  await page.goto(PAGE);
  await page.waitForSelector('.side', { timeout: 15000 });
  await page.waitForTimeout(400);
  const go = async (n, p, before) => { if (before) await page.evaluate(before); await page.evaluate(([a, b]) => go(a, b), [n, p]); await page.waitForTimeout(800); };
  return { ctx, page, go };
}
module.exports = { launch, book, open, GEO };
