// The splash page, opened for real at its true size (design-specs\splash.md, Piece 7): the sizes,
// the fonts, the colors of each look, the words, and that nothing on it moves.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { launch } = require('./harness');

const PAGE =
  'file://' +
  path
    .join(__dirname, '..', '..', 'renderer', 'splash.html')
    .replace(/\\/g, '/')
    .replace(/^([A-Za-z]:)/, '/$1');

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

async function splash(query, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 300, height: 190 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  await page.goto(PAGE + query);
  await page.evaluate(() => document.fonts.ready);
  return { page, errors, close: () => ctx.close() };
}
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
};
const measure = (page) =>
  page.evaluate(() => {
    const box = (sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, mid: r.x + r.width / 2 };
    };
    const cs = (sel) => getComputedStyle(document.querySelector(sel));
    return {
      w: box('.w'),
      top: box('.top'),
      icon: box('img'),
      block: box('.nb'),
      name: box('.n'),
      ver: box('.s'),
      bar: box('.bar'),
      fill: box('.bar i'),
      page: getComputedStyle(document.body).backgroundColor,
      edge: cs('.w').borderLeftColor,
      edgeWidth: cs('.w').borderLeftWidth,
      topColor: cs('.top').backgroundColor,
      nameFont: cs('.n').fontFamily.split(',')[0].trim(),
      nameSize: cs('.n').fontSize,
      nameWeight: cs('.n').fontWeight,
      nameColor: cs('.n').color,
      verFont: cs('.s').fontFamily.split(',')[0].trim(),
      verSize: cs('.s').fontSize,
      verColor: cs('.s').color,
      barColor: cs('.bar').backgroundColor,
      barRadius: cs('.bar').borderRadius,
      fillColor: cs('.bar i').backgroundColor,
      fillOpacity: cs('.bar i').opacity,
      words: [document.querySelector('.n').textContent, document.querySelector('.s').textContent],
      text: document.body.innerText.trim().split(/\n+/),
      moving: document.getAnimations().length,
      fontsLoaded: [document.fonts.check('600 17px Fraunces'), document.fonts.check('12px Inter')],
      focusable: document.querySelectorAll('a, button, input, [tabindex]').length,
    };
  });

const LOOKS = {
  eyal: { page: '#09090a', line: '#2e2e33', text: '#ece8e1', mute: '#8a857d' },
  light: { page: '#f4f1ec', line: '#d8d3ca', text: '#1d1b18', mute: '#6b665e' },
  dark: { page: '#1c1d21', line: '#3a3d44', text: '#e9ebef', mute: '#949aa4' },
};

for (const [look, c] of Object.entries(LOOKS))
  test(`the splash in ${look}: Piece 7's sizes, fonts, colors and words, and nothing moves`, { timeout: 60000 }, async (tc) => {
    if (!browser) return tc.skip(why);
    const s = await splash(`?look=${look}&v=1.8.0`);
    try {
      const m = await measure(s.page);
      assert.deepEqual(s.errors, []);
      // Sizes (section 3).
      assert.deepEqual([m.w.w, m.w.h], [300, 190], 'the window');
      assert.equal(m.edgeWidth, '1px', 'a 1 px line all round');
      assert.deepEqual([m.top.x, m.top.y, m.top.w, m.top.h], [0, 0, 300, 3], 'a 3 px line across the top');
      assert.deepEqual([m.icon.w, m.icon.h], [56, 56], 'the icon');
      assert.deepEqual([m.bar.w, m.bar.h], [168, 3], 'the bar');
      assert.equal(m.barRadius, '3px');
      assert.deepEqual([m.fill.w, m.fill.h], [168, 3], 'the bar is covered end to end');
      assert.equal(Math.round(m.block.y - m.icon.bottom), 10, '10 between the icon and the name block');
      assert.equal(Math.round(m.bar.y - m.block.bottom), 10, '10 between the name block and the bar');
      assert.equal(Math.round(m.ver.y - m.name.bottom), 3, 'the version is 3 below the name');
      for (const k of ['icon', 'name', 'ver', 'bar']) assert.equal(Math.round(m[k].mid), 150, k + ' is centered');
      // Colors and type, by token (section 4).
      assert.equal(m.page, rgb(c.page), 'page');
      assert.equal(m.edge, rgb(c.line), 'line');
      assert.equal(m.topColor, rgb('#c8412b'), 'the app color');
      assert.deepEqual([m.nameFont, m.nameSize, m.nameWeight, m.nameColor], ['Fraunces', '17px', '600', rgb(c.text)]);
      assert.deepEqual([m.verFont, m.verSize, m.verColor], ['Inter', '12px', rgb(c.mute)]);
      assert.deepEqual(m.fontsLoaded, [true, true], 'both fonts load from the app\u2019s own files');
      assert.equal(m.barColor, rgb(c.line));
      assert.deepEqual([m.fillColor, m.fillOpacity], [rgb('#c8412b'), '0.55'], 'accent at 55%');
      // Words, exactly (section 5).
      assert.deepEqual(m.words, ['EF Komanda', 'Version 1.8.0']);
      assert.deepEqual(m.text, ['EF Komanda', 'Version 1.8.0'], 'and nothing else');
      // Nothing moves, and nothing can take the keyboard.
      assert.equal(m.moving, 0);
      assert.equal(m.focusable, 0);
      const before = await s.page.screenshot();
      await s.page.waitForTimeout(400);
      assert.ok(before.equals(await s.page.screenshot()), 'two pictures 0.4 s apart are the same');
    } finally {
      await s.close();
    }
  });

test('the splash stays still whatever reduce motion says, and falls back to Eyal\u2019s Theme', { timeout: 60000 }, async (tc) => {
  if (!browser) return tc.skip(why);
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const s = await splash('?look=eyal&v=1.8.0', { reducedMotion });
    assert.equal((await measure(s.page)).moving, 0, reducedMotion);
    await s.close();
  }
  // A look it does not know, or none at all, is Eyal's Theme. A version that is not one shows no line.
  for (const q of ['?look=windows&v=1.8.0', '?v=1.8.0', '']) {
    const s = await splash(q);
    const m = await measure(s.page);
    assert.equal(m.page, rgb(LOOKS.eyal.page), q);
    assert.equal(m.words[1], q ? 'Version 1.8.0' : '', q);
    assert.deepEqual(s.errors, []);
    await s.close();
  }
  const s = await splash('?look=dark&v=<b>x</b>');
  assert.equal((await measure(s.page)).words[1], '', 'only a plain version number is shown');
  await s.close();
});

// R012: on a clean PC the splash window showed for about 2.4 s as an empty light box, before its
// page had painted. Now the window stays hidden until the page says "drawn", and the page says it
// only once both fonts are loaded and the icon is decoded.
test('the splash page says "drawn" only once its fonts and icon are in', { timeout: 60000 }, async (tc) => {
  if (!browser) {
    tc.skip(why);
    return;
  }
  const ctx = await browser.newContext({ viewport: { width: 300, height: 190 } });
  const page = await ctx.newPage();
  await page.goto(PAGE + '?look=eyal&v=1.8.0');
  await page.waitForFunction(() => document.title === 'drawn', null, { timeout: 5000 });
  const at = await page.evaluate(() => ({
    fonts: [document.fonts.check('600 17px Fraunces'), document.fonts.check('400 12px Inter')],
    icon: document.querySelector('img').complete && document.querySelector('img').naturalWidth > 0,
    words: document.body.innerText.trim().split(/\n+/),
  }));
  assert.deepEqual(at.fonts, [true, true], 'both fonts are loaded when it says drawn');
  assert.equal(at.icon, true, 'the icon is decoded when it says drawn');
  assert.deepEqual(at.words, ['EF Komanda', 'Version 1.8.0']);
  await ctx.close();
});

// R013: the splash shows the 256 px final icon, which the build copies in on the PC from the icons
// zip. Without it (the code alone, as here and on GitHub), it shows the 512 px file of the same icon.
test('the splash takes the 256 px icon when the build put it there, and the 512 px file when not', { timeout: 60000 }, async (tc) => {
  if (!browser) {
    tc.skip(why);
    return;
  }
  const fs = require('fs');
  const copy = path.join(__dirname, '..', '..', 'renderer', 'img', 'splash-icon-256.png');
  assert.ok(!fs.existsSync(copy), 'the 256 px file is never in the code');
  const shown = async () => {
    const ctx = await browser.newContext({ viewport: { width: 300, height: 190 } });
    const page = await ctx.newPage();
    await page.goto(PAGE + '?look=eyal&v=1.8.0');
    await page.waitForFunction(() => document.title === 'drawn', null, { timeout: 5000 });
    const r = await page.evaluate(() => {
      const i = document.querySelector('img');
      return { src: i.currentSrc.split('/').slice(-2).join('/'), w: i.naturalWidth, box: [i.width, i.height] };
    });
    await ctx.close();
    return r;
  };
  const without = await shown();
  assert.equal(without.src, 'assets/icon.png');
  assert.ok(without.w > 0);
  assert.deepEqual(without.box, [56, 56]);
  fs.copyFileSync(path.join(__dirname, '..', '..', 'assets', 'icon.png'), copy);
  try {
    const withIt = await shown();
    assert.equal(withIt.src, 'img/splash-icon-256.png');
    assert.deepEqual(withIt.box, [56, 56]);
  } finally {
    fs.rmSync(copy, { force: true });
  }
});
