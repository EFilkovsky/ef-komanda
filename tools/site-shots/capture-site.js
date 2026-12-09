// Website screenshots of EF Komanda on the demo book. ONLY=w09,w10 to pick; TILES=1 lets map tiles load.
const fs = require('fs');
const path = require('path');
const { launch, book, open } = require('./lib');
const OUT = process.env.OUT || '/home/claude/site-shots';
fs.mkdirSync(OUT, { recursive: true });
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const tiles = !!process.env.TILES;
(async () => {
  const { browser, why } = await launch();
  if (!browser) throw new Error(why);
  const t = await book();
  const a = t.api;
  const bf = (await a.projectsAll({})).find((p) => p.name === 'Black Friday');
  const people = await a.peopleAll({});
  const leo = people.find((p) => p.first === 'Leo' || (p.name || '').startsWith('Leo'));
  const steam = (await a.locationsAll({})).find((l) => l.name.startsWith('Steamtown'));
  // Map positions saved the way a lookup would save them.
  if (tiles || process.env.GEO) {
    const { GEO } = require('./lib');
    for (const l of await a.locationsAll({})) {
      const g = GEO[l.name];
      if (g) await a.geoSave([l.address, l.city, l.state, l.zip].filter(Boolean).join(', '), { lat: g[0], lon: g[1], exact: true });
    }
  }
  const clickText = async (p, txt) => { await p.getByText(txt, { exact: false }).first().click(); await p.waitForTimeout(700); };
  const S = [
    ['w01 Home', async (s) => s.go('home')],
    ['w02 Project days', async (s) => s.go('project', bf.id, () => { K.ptab = 'days'; })],
    ['w03 Project people', async (s) => s.go('project', bf.id, () => { K.ptab = 'people'; })],
    ['w04 Project locations', async (s) => s.go('project', bf.id, () => { K.ptab = 'places'; })],
    ['w05 Project pay', async (s) => s.go('project', bf.id, () => { K.ptab = 'pay'; })],
    ['w06 Credits list', async (s) => { await s.go('mkcr', bf.id); await clickText(s.page, 'Cast and crew list'); }],
    ['w07 People', async (s) => s.go('people')],
    ['w08 Person', async (s) => s.go('person', leo.id)],
    ['w09 Locations map', async (s) => { await s.go('places'); await s.page.waitForTimeout(tiles ? 4000 : 500); }],
    ['w10 Location map', async (s) => { await s.go('place', steam.id); await s.page.waitForTimeout(tiles ? 4000 : 500); }],
    ['w11 Doubles', async (s) => s.go('dupes')],
    ['w12 Archived', async (s) => { await s.go('people'); await s.page.locator('.main button', { hasText: /^Archived/ }).first().click(); await s.page.waitForTimeout(1200); }],
    ['w13 Call sheet', async (s) => s.go('mkcs', bf.id)],
    ['w14 Send call sheet', async (s) => { await s.go('mkcs', bf.id); await s.page.locator('.main button', { hasText: /^Send$/ }).first().click(); await s.page.waitForTimeout(900); }],
    ['w15 Credits roll', async (s) => s.go('mkcr', bf.id)],
    ['w16 Color wheel', async (s) => { await s.go('mkcr', bf.id); await s.page.evaluate(() => { const c = [...document.querySelectorAll('.main [class*=wheel], .main [title*=olor], .main [aria-label*=olor]')]; (c.find((x) => /wheel|more/i.test(x.className + x.title + (x.getAttribute('aria-label') || ''))) || c.pop()).click(); }); await s.page.waitForTimeout(900); }],
    ['w17 Send to editor', async (s) => { await s.go('mkcr', bf.id); await clickText(s.page, 'Send to an editor'); }],
    ['w18 Signature', async (s) => { await s.go('settings'); await clickText(s.page, 'My signature'); }],
    ['w19 Backups', async (s) => s.go('backups')],
    ['w20 Settings light', async (s) => { await s.go('settings'); await clickText(s.page, 'Look and saving'); }, 'light'],
    ['w21 Settings dark', async (s) => { await s.go('settings'); await clickText(s.page, 'Look and saving'); }, 'dark'],
    ['w22 Projects', async (s) => s.go('projects')],
    ['w23 Find anything', async (s) => { await s.go('home'); await s.page.keyboard.press('Control+k'); await s.page.waitForTimeout(400); await s.page.keyboard.type('ma', { delay: 60 }); await s.page.waitForTimeout(900); }],
  ];
  for (const [name, fn, theme] of S) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    if (theme) await a.setTheme(theme);
    const s = await open(browser, t, { tiles, w: +process.env.W || 1360, h: +process.env.H || 848 });
    try {
      await fn(s);
      await s.page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/\/tmp\//.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/\/tmp\/\S*?backups/, 'D:\\EF Tools Backups'); });
      await s.page.evaluate(() => document.querySelectorAll('.toast').forEach((x) => x.remove()));
      await s.page.screenshot({ path: path.join(OUT, name + '.png') });
      console.log('saved', name);
    } catch (e) { console.log('FAILED', name, e.message.split('\n')[0]); }
    await s.ctx.close();
    if (theme) await a.setTheme('eyal');
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
