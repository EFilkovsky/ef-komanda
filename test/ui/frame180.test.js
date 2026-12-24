// The window frame's three places for Komanda's own color (brand sheet, "The app's own color";
// design-specs\window-frame.md), opened for real: the 3 px top line in every look, the badge on the
// mask mark with its 2 px clear gap, and the corner glow in Eyal's Theme only. Then the Look picker
// against look-picker.md (Piece 2), word for word and size for size.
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
const settle = (s) => s.page.waitForTimeout(200);
const APP = 'rgb(200, 65, 43)';
const pick = async (s, look) => {
  await s.go('settings', 'look');
  await s.page.click(`.chips[aria-label="Look"] .c:has-text("${look}")`);
  await settle(s);
};

const frame = (page) =>
  page.evaluate(() => {
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const top = document.getElementById('topline');
    const app = document.getElementById('app');
    const mark = document.querySelector('.brand .mk .mark');
    const bdg = document.querySelector('.brand .mk .bdg');
    const name = document.querySelector('.brand b');
    const side = document.querySelector('.side');
    const cs = (e) => getComputedStyle(e);
    return {
      win: [innerWidth, innerHeight],
      top: box(top),
      topColor: cs(top).backgroundColor,
      first: document.body.firstElementChild.id,
      app: box(app),
      scrolls: document.documentElement.scrollHeight > innerHeight || document.body.scrollHeight > innerHeight,
      mark: box(mark),
      markMask: cs(mark).maskImage || cs(mark).webkitMaskImage,
      markFilter: cs(mark).filter,
      bdg: box(bdg),
      bdgFilter: cs(bdg).filter,
      bdgLoaded: bdg.complete && bdg.naturalWidth > 0,
      bdgFile: bdg.currentSrc.split('/').pop(),
      bdgSet: bdg.srcset,
      name: name && name.offsetParent ? box(name) : null,
      nameWords: [...document.querySelectorAll('.brand b, .brand small')].map((e) => e.textContent),
      slim: side.classList.contains('slim'),
      side: box(side),
      bg: cs(document.body).backgroundImage,
    };
  });

for (const look of ["Eyal's Theme", 'Light', 'Dark'])
  screen(`the top line and the badge on the mask mark, in ${look}`, async (show) => {
    const t = await screenBook();
    const s = await show(t);
    await pick(s, look);
    await s.go('people');
    const f = await frame(s.page);
    // The top line: 3 px, full width, Komanda's color, the first thing in the window.
    assert.equal(f.first, 'topline');
    assert.deepEqual([f.top.x, f.top.y, f.top.w, f.top.h], [0, 0, f.win[0], 3]);
    assert.equal(f.topColor, APP);
    assert.deepEqual([f.app.y, f.app.h], [3, f.win[1] - 3], 'everything else starts under it and still fits the window');
    assert.equal(f.scrolls, false, 'the window does not scroll as a whole');
    // The mask mark, 40 high, and the badge: 21 across, 9 past the mark's right edge, 4 below its bottom.
    assert.equal(f.mark.h, 40);
    assert.deepEqual([f.bdg.w, f.bdg.h], [21, 21]);
    assert.equal(Math.round((f.bdg.right - f.mark.right) * 10) / 10, 9, 'right edge 9 past the mark');
    assert.equal(Math.round((f.bdg.bottom - f.mark.bottom) * 10) / 10, 4, 'bottom edge 4 below the mark');
    assert.equal(f.bdgLoaded, true, 'the badge picture loads');
    assert.equal(f.bdgFile, 'komanda-badge-21.png', 'the 21 px file at 100%');
    assert.match(f.bdgSet, /komanda-badge-42\.png 2x, img\/komanda-badge-63\.png 3x/);
    // The 2 px gap: a clear circle 25 across on the badge's center, cut from the mark. No ring is painted.
    assert.match(
      f.markMask,
      /radial-gradient\(circle at calc\(100% - 1\.5px\) calc\(100% - 6\.5px\), rgba\(0, 0, 0, 0\) 12\.5px, rgb\(0, 0, 0\) 12\.5px\)/
    );
    const center = [f.bdg.x + 10.5, f.bdg.y + 10.5];
    assert.deepEqual(
      center.map((n) => Math.round(n * 10) / 10),
      [Math.round((f.mark.right - 1.5) * 10) / 10, Math.round((f.mark.bottom - 6.5) * 10) / 10],
      'the gap is centered on the badge'
    );
    // The mark is inverted in Light; the badge never is.
    assert.equal(f.markFilter, look === 'Light' ? 'invert(1)' : 'none');
    assert.equal(f.bdgFilter, 'none');
    // The name starts 15 right of the mark.
    assert.deepEqual(f.nameWords, ['EF Komanda', 'Your crew book']);
    assert.equal(Math.round((f.name.x - f.mark.right) * 10) / 10, 15);
    // The corner glow: Komanda's color at 0.34, in Eyal's Theme only.
    const glow = /radial-gradient\(760px 420px at 100% 100%, rgba\(200, 65, 43, 0\.34\), rgba\(0, 0, 0, 0\) 62%\)/;
    if (look === "Eyal's Theme") assert.match(f.bg, glow);
    else assert.doesNotMatch(f.bg, /200, 65, 43/, 'no glow in ' + look);
    assert.deepEqual(await s.errors(), []);
  });

screen('the gap round the badge is really clear, and the badge sits in it', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  // Paint the name block's background a loud color and look at the pixels: inside the 25 px circle
  // but outside the badge, only that color may show (the mark is cut away, and nothing is painted).
  const f = await frame(s.page);
  await s.page.addStyleTag({ content: '.side{background:rgb(0,255,0)!important}.brand .mk .bdg{visibility:hidden}' });
  const cx = f.mark.right - 1.5,
    cy = f.mark.bottom - 6.5;
  const shot = await s.page.screenshot({ clip: { x: Math.floor(cx) - 14, y: Math.floor(cy) - 14, width: 28, height: 28 } });
  const colors = await s.page.evaluate(
    async ([b64, ox, oy]) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 28;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, 28, 28).data;
      let inside = 0,
        notGreen = 0,
        markOutside = 0;
      for (let y = 0; y < 28; y++)
        for (let x = 0; x < 28; x++) {
          const r = Math.hypot(x + 0.5 - ox, y + 0.5 - oy);
          const i = (y * 28 + x) * 4;
          const green = d[i] < 12 && d[i + 1] > 243 && d[i + 2] < 12;
          if (r < 11.5) {
            inside++;
            if (!green) notGreen++;
          } else if (r > 13.5 && !green) markOutside++;
        }
      return { inside, notGreen, markOutside };
    },
    [shot.toString('base64'), cx - (Math.floor(cx) - 14), cy - (Math.floor(cy) - 14)]
  );
  assert.ok(colors.inside > 350);
  assert.equal(colors.notGreen, 0, 'nothing of the mark, and no ring, inside the gap');
  assert.ok(colors.markOutside > 20, 'the mark is still drawn outside the gap');
});

screen('the slim sidebar keeps the mark with its badge, and the top line stays', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.setViewportSize({ width: 1000, height: 700 });
  await settle(s);
  const f = await frame(s.page);
  assert.equal(f.slim, true, 'below about 1100 px the sidebar turns slim by itself');
  assert.equal(f.side.w, 64);
  assert.equal(f.name, null, 'the name and tagline are hidden');
  assert.equal(f.mark.h, 40);
  assert.deepEqual([f.bdg.w, f.bdg.h], [21, 21]);
  assert.equal(Math.round((f.bdg.right - f.mark.right) * 10) / 10, 9);
  assert.equal(Math.round((f.bdg.bottom - f.mark.bottom) * 10) / 10, 4);
  assert.ok(f.bdg.right <= f.side.right, 'the badge stays inside the slim sidebar');
  assert.deepEqual([f.top.w, f.top.h, f.topColor], [1000, 3, APP]);
});

screen('the top line is there before the book is open too (the first-start screen)', async (show) => {
  const { H } = require('./harness');
  const t = H.freshBook(); // no password and no setup yet
  const s = await show(t);
  const top = await s.page.$eval('#topline', (e) => {
    const r = e.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height, getComputedStyle(e).backgroundColor];
  });
  assert.deepEqual(top, [0, 0, 1400, 3, APP]);
  assert.equal(await s.page.$('.side'), null, 'no sidebar yet: this is the first-start screen');
});

screen('the Look picker is Piece 2, word for word: first card, heading, line, four chips, sizes and colors', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('settings', 'look');
  const p = await s.page.evaluate(() => {
    const cards = [...document.querySelectorAll('.page .card.sset')];
    const card = cards[0];
    const cs = (e) => getComputedStyle(e);
    const h3 = card.querySelector('h3');
    const hint = card.querySelector('.hint');
    const chips = [...card.querySelectorAll('.chips .c')];
    const on = card.querySelector('.chips .c.on');
    const off = card.querySelector('.chips .c:not(.on)');
    return {
      titles: cards.map((c) => c.querySelector('h3').textContent),
      heading: [h3.textContent, cs(h3).fontFamily.split(',')[0], cs(h3).fontSize, cs(h3).fontWeight, cs(h3).marginBottom],
      line: [hint.textContent, cs(hint).fontSize, cs(hint).marginBottom, cs(hint).color],
      mute: cs(document.documentElement).getPropertyValue('--mute').trim(),
      card: [cs(card).borderTopWidth, cs(card).borderRadius, cs(card).padding],
      group: [card.querySelector('.chips').getAttribute('role'), card.querySelector('.chips').getAttribute('aria-label')],
      chips: chips.map((c) => [c.textContent, c.tagName, c.getAttribute('aria-pressed'), c.tabIndex]),
      chip: [
        cs(off).padding,
        cs(off).borderRadius,
        cs(off).fontSize,
        cs(card.querySelector('.chips')).gap,
        cs(card.querySelector('.chips')).flexWrap,
      ],
      offColors: [cs(off).borderTopColor, cs(off).color],
      onColors: [cs(on).borderTopColor, cs(on).backgroundColor, cs(on).color],
      winLineShown: !card.querySelector('.lookwin').hidden,
      errShown: !card.querySelector('.lookerr').hidden,
    };
  });
  assert.equal(p.titles[0], 'Look', 'the first card on the Look and saving tab');
  assert.deepEqual(p.heading, ['Look', 'Fraunces', '16px', '600', '4px']);
  // R019 (DEC-183): no "every EF app" while EF Image Tool 1.0.4 keeps its own look.
  assert.equal(p.line[0], 'Choose your look. It changes right away.');
  assert.deepEqual(p.line.slice(1, 3), ['12px', '8px']);
  assert.equal(p.line[3], 'rgb(138, 133, 125)', 'text-mute');
  assert.deepEqual(p.card, ['1px', '8px', '11px 13px'], 'a card: 1 line, radius 8, pad-card at Comfortable');
  assert.deepEqual(p.group, ['group', 'Look']);
  assert.deepEqual(p.chips, [
    ["Eyal's Theme", 'BUTTON', 'true', 0],
    ['Light', 'BUTTON', 'false', 0],
    ['Dark', 'BUTTON', 'false', 0],
    ['Match Windows', 'BUTTON', 'false', 0],
  ]);
  assert.deepEqual(p.chip, ['3px 9px', '14px', '11.5px', '5px', 'wrap']);
  assert.deepEqual(p.offColors, ['rgb(46, 46, 51)', 'rgb(207, 202, 194)'], 'at rest: line border, text-soft words');
  assert.deepEqual(p.onColors, ['rgb(200, 65, 43)', 'rgba(200, 65, 43, 0.14)', 'rgb(236, 232, 225)'], 'chosen: accent, accent-tint, text');
  assert.equal(p.winLineShown, false, 'the Following Windows line shows only with Match Windows');
  assert.equal(p.errShown, false);
  // Keyboard: Tab goes chip to chip in order, Enter and Space pick, and the look changes at once.
  await s.page.focus('.chips[aria-label="Look"] .c');
  await s.page.keyboard.press('Tab');
  assert.equal(await s.page.evaluate(() => document.activeElement.textContent), 'Light');
  const ring = await s.page.evaluate(() => {
    const c = getComputedStyle(document.activeElement);
    return [c.outlineStyle, c.outlineWidth, c.outlineOffset, c.outlineColor];
  });
  assert.deepEqual(ring, ['solid', '2px', '2px', 'rgb(238, 106, 82)'], 'a 2 px accent-text outline, 2 outside');
  await s.page.keyboard.press('Enter');
  await settle(s);
  assert.equal(await s.page.evaluate(() => document.body.classList.contains('light')), true);
  assert.equal(await s.page.evaluate(() => document.activeElement.textContent), 'Light', 'the keyboard stays on the chip');
  await s.page.keyboard.press('Tab');
  await s.page.keyboard.press(' ');
  await settle(s);
  assert.equal(await s.page.evaluate(() => document.body.classList.contains('dark')), true);
  await s.page.keyboard.press('Escape');
  await settle(s);
  assert.equal(await s.page.textContent('.page .card.sset h3'), 'Look', 'Esc does nothing on the Settings page');
  // The Match Windows line, word for word, both ways.
  await s.page.emulateMedia({ colorScheme: 'dark' });
  await s.page.keyboard.press('Tab');
  await s.page.keyboard.press('Enter');
  await settle(s);
  const win = await s.page.$eval('.lookwin', (e) => [e.textContent, getComputedStyle(e).fontSize, getComputedStyle(e).marginTop]);
  assert.deepEqual(win, ['Following Windows, which is set to Dark right now.', '12px', '8px']);
  await s.page.emulateMedia({ colorScheme: 'light' });
  await settle(s);
  assert.equal(await s.page.textContent('.lookwin'), 'Following Windows, which is set to Light right now.');
  assert.deepEqual(await s.errors(), []);
});
