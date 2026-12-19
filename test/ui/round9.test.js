// R009, against the masters of Dec 19, 6:45 PM: a message while a box is open, the column's limits
// (brand sheet, Message and Messages rows; tour-stops.md, last section; DEC-156), and Report a
// problem's text at 13. See harness.js for how the page is wired up.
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
const shown = (s) => s.page.$$eval('.toasts .toast', (t) => t.map((x) => x.dataset.msg));
const boxOpen = (s) => s.page.evaluate(() => !!document.querySelector('.modal'));
// The column, and every button or link of the top box (or of the page) it covers.
const column = (s) =>
  s.page.evaluate(() => {
    const box = document.querySelector('.toasts');
    const b = box.getBoundingClientRect();
    const scope = [...document.querySelectorAll('.shade')].pop() || document.body;
    const under = [...scope.querySelectorAll('button, a, [role="button"], [role="link"]')]
      .filter((e) => !box.contains(e) && e.getClientRects().length)
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
      })
      .map((e) => e.id || e.textContent.trim().slice(0, 30) || e.tagName);
    return {
      fromBottom: Math.round(window.innerHeight - b.bottom),
      centered: Math.abs((b.left + b.right) / 2 - window.innerWidth / 2) < 1,
      top: b.top,
      half: window.innerHeight / 2,
      under,
    };
  });
// A small box with one button and one link, opened the way the app opens any box.
const openBox = (s, title = 'A box') =>
  s.page.evaluate((t) => {
    const body = h(
      'div',
      {},
      h('p', { class: 'sub' }, 'Words.'),
      h('div', { class: 'btns' }, h('button', { class: 'go', id: 'box-go' }, 'Copy'), h('a', { class: 'lnk', onClick() {} }, 'Cancel'))
    );
    modal(t, body);
  }, title);

screen('A message while a box is open waits, and shows when the last box closes, in the order it came', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await openBox(s);
  // From the page under the box or from work in the background: no press in the box came before it.
  await s.page.evaluate(() => {
    toast('Backup saved.');
    toast('Changed. You can undo the delete.', 9000, { label: 'Undo', run() {} });
  });
  assert.deepEqual(await shown(s), [], 'nothing shows over the box');
  // A box opened from the box: still waiting.
  await openBox(s, 'A second box');
  await s.page.evaluate(() => toast('Saved.'));
  assert.deepEqual(await shown(s), []);
  await s.page.keyboard.press('Escape');
  await until('the second box closes', async () => (await s.page.$$eval('.modal', (m) => m.length)) === 1);
  assert.deepEqual(await shown(s), [], 'one box is still open, so they still wait');
  await s.page.keyboard.press('Escape');
  await until('the last box closes', async () => !(await boxOpen(s)));
  assert.deepEqual(
    await shown(s),
    ['Backup saved.', 'Changed. You can undo the delete.', 'Saved.'],
    'in the order they came, newest lowest'
  );
  // Each has its full time from now: the short ones are still there a second later.
  await s.page.waitForTimeout(1200);
  assert.deepEqual(await shown(s), ['Backup saved.', 'Changed. You can undo the delete.', 'Saved.']);
  await until('the short ones go', async () => (await shown(s)).length === 1);
  assert.deepEqual(await shown(s), ['Changed. You can undo the delete.']);
  assert.deepEqual(await s.errors(), []);
});

screen(
  'A message that answers a press inside the open box shows at once, above the shade and clear of the box\u2019s buttons',
  async (show) => {
    const t = await screenBook();
    const s = await show(t);
    await openBox(s);
    await s.page.evaluate(() =>
      document.getElementById('box-go').addEventListener('click', () => setTimeout(() => toast('Copied.', 60000), 30))
    );
    await s.page.click('#box-go');
    await until('the answer shows', async () => (await shown(s)).length === 1);
    assert.deepEqual(await shown(s), ['Copied.']);
    let c = await column(s);
    assert.equal(c.fromBottom, 18, 'below the box, in the usual place');
    assert.equal(c.centered, true);
    assert.deepEqual(c.under, []);
    const above = await s.page.evaluate(() => {
      const col = document.querySelector('.toasts').getBoundingClientRect();
      const el = document.elementFromPoint((col.left + col.right) / 2, (col.top + col.bottom) / 2);
      return !!el && !!el.closest('.toasts');
    });
    assert.equal(above, true, 'the message is drawn above the shade');
    // A key in the box counts as a press in it too.
    await s.page.evaluate(() => document.addEventListener('keydown', (e) => e.key === 'F9' && toast('Saved.', 60000), { once: true }));
    await s.page.focus('#box-go');
    await s.page.keyboard.press('F9');
    assert.deepEqual(await shown(s), ['Copied.', 'Saved.']);
    // A message that answers nothing in the box still waits, even now.
    await s.page.evaluate(() => {
      lastPress = null; // as if the person had pressed nothing for a while
      toast('Backup saved.', 60000);
    });
    assert.deepEqual(await shown(s), ['Copied.', 'Saved.']);
    // When the box closes, the answers stay for the rest of their time and the waiting one joins, lowest.
    await s.page.keyboard.press('Escape');
    await until('the box closes', async () => !(await boxOpen(s)));
    assert.deepEqual(await shown(s), ['Copied.', 'Saved.', 'Backup saved.']);
    c = await column(s);
    assert.deepEqual(c.under, [], 'placed again for the page');
    assert.deepEqual(await s.errors(), []);
  }
);

screen('A box whose buttons reach the bottom: the answer moves up, clear of them', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    const body = h(
      'div',
      {},
      h('div', { style: { height: '82vh' } }, ''),
      h(
        'div',
        { class: 'btns', style: { justifyContent: 'center' } },
        h('button', { class: 'go', id: 'low-go', onClick: () => toast('Copied.', 60000) }, 'Copy'),
        h('a', { class: 'lnk', onClick() {} }, 'Cancel')
      )
    );
    modal('A tall box', body);
  });
  await s.page.click('#low-go');
  assert.deepEqual(await shown(s), ['Copied.']);
  const c = await column(s);
  assert.deepEqual(c.under, []);
  assert.equal(c.centered, true);
  assert.ok(c.top >= c.half, 'still in the lower half of the window');
  assert.deepEqual(await s.errors(), []);
});

screen('Donate: the browser message shows at once on the open page, and "Copied." shows under it', async (show) => {
  const t = await screenBook({ openUrl: () => ({ ok: false, failed: true }) });
  const s = await show(t);
  await s.page.evaluate(() => donateBox());
  await s.page.waitForSelector('.modal');
  await s.page.locator('.dway button', { hasText: 'Give with PayPal' }).click();
  await until('the message shows at once', async () => (await shown(s)).length === 1);
  assert.deepEqual(await shown(s), ['Komanda could not open your web browser. The address is paypal.me/filkove.']);
  assert.equal(await boxOpen(s), true, 'the page is still open');
  assert.deepEqual((await column(s)).under, [], 'clear of the page\u2019s buttons and links');
  await s.page.locator('.toast a', { hasText: 'Copy address' }).click();
  await until('"Copied." shows', async () => (await shown(s)).length === 2);
  assert.deepEqual(
    await shown(s),
    ['Komanda could not open your web browser. The address is paypal.me/filkove.', 'Copied.'],
    'under the first, which stays'
  );
  assert.equal(await s.page.evaluate(() => navigator.clipboard.readText().catch(() => '')), 'paypal.me/filkove');
  assert.deepEqual((await column(s)).under, []);
  assert.deepEqual(await s.errors(), []);
});

screen('A message with something to press stays 9 seconds, whatever time it was given; a plain one keeps its own', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const times = await s.page.evaluate(() => {
    const got = [];
    const real = window.setTimeout;
    window.setTimeout = (fn, ms, ...a) => {
      got.push(ms);
      return real(fn, ms, ...a);
    };
    toast('Saved.');
    toast('Taken out of the archive.', 6000, { label: 'Undo', run() {} });
    toast('Could not open it.', 12000, { label: 'Show', run() {} });
    toast('A long line that says what went wrong and what to do about it.', 7000);
    window.setTimeout = real;
    return got;
  });
  assert.deepEqual(times, [2600, 9000, 9000, 7000]);
  assert.deepEqual(await s.errors(), []);
});

const pile = (s, css) =>
  s.page.evaluate((list) => {
    document.querySelectorAll('.in-the-way').forEach((x) => x.remove());
    document.querySelector('.main').replaceChildren();
    for (const [id, bottom, height, width] of list) {
      const b = document.createElement('button');
      b.id = id;
      b.className = 'in-the-way';
      b.textContent = id;
      b.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);bottom:${bottom}px;height:${height}px;width:${width || 220}px;padding:0;margin:0`;
      document.body.append(b);
    }
  }, css);

screen('The column moves no higher than the lower half of the window', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const H = await s.page.evaluate(() => window.innerHeight);
  // One clear place exists, but it is in the upper half: a button from the bottom to 60% up.
  await pile(s, [['wall', 0, Math.round(H * 0.6)]]);
  await s.page.evaluate(() => toast('Saved.', 60000));
  let c = await column(s);
  assert.ok(c.top >= c.half, 'the column stays in the lower half: top ' + c.top + ', half ' + c.half);
  // A clear place just inside the lower half is taken.
  await pile(s, [['low', 0, Math.round(H * 0.3)]]);
  await s.page.evaluate(() => window.dispatchEvent(new Event('resize')));
  c = await column(s);
  assert.deepEqual(c.under, []);
  assert.equal(c.fromBottom, Math.round(H * 0.3) + 8, '8 above the button in its way');
  assert.ok(c.top >= c.half);
  assert.deepEqual(await s.errors(), []);
});

screen(
  'With no clear place, the column takes the lowest place that covers the fewest, and never the bottom row of buttons',
  async (show) => {
    const t = await screenBook();
    const s = await show(t);
    const H = await s.page.evaluate(() => window.innerHeight);
    // The lower half is full: a bottom row of two buttons, then single buttons 4 apart up past the
    // half line. No gap is tall enough for a message.
    const rows = [
      ['row-save', 10, 34, 100],
      ['row-wide', 10, 34, 220],
    ];
    for (let y = 48, i = 0; y < H * 0.62; y += 30, i++) rows.push(['b' + i, y, 26]);
    await pile(s, rows);
    await s.page.evaluate(() => toast('Saved.', 60000));
    const c = await column(s);
    assert.ok(c.under.length >= 1, 'nothing is clear here');
    assert.ok(!c.under.includes('row-save') && !c.under.includes('row-wide'), 'the bottom row is not covered: ' + c.under);
    assert.ok(c.top >= c.half, 'and it is still in the lower half');
    assert.equal(c.centered, true);
    // The fewest any place covers here is two, and it is the lowest such place.
    assert.equal(c.under.length, 2, String(c.under));
    assert.deepEqual(c.under, ['b0', 'b1'], 'the lowest place that covers the fewest');
    assert.deepEqual(await s.errors(), []);
  }
);

screen('Other apps: the sidebar never waits for Windows\u2019 list; the tiles change when the answer comes', async (show) => {
  const t = await screenBook();
  const none = [
    {
      id: 'imagetool',
      name: 'EF Image Tool',
      found: false,
      path: null,
      launch: '',
      exe: 'EF Image Tool.exe',
      page: 'https://www.eyalf.com/efimagetool.html',
      released: true,
    },
  ];
  const both = [
    { id: 'dubldit', name: 'EF Dubldit', found: true, path: null, launch: 'dubldit.id', exe: 'EF Dubldit.exe', page: '', released: false },
    { ...none[0], found: true, launch: 'imagetool.id' },
  ];
  let answer;
  const windows = new Promise((r) => (answer = r));
  let asked = 0;
  let known = none; // what is known at once: the list has not been read yet
  t.api.otherApps = () => known;
  t.api.otherAppsFresh = async () => {
    asked++;
    await windows;
    known = both;
    return both;
  };
  const opened = [];
  t.api.openApp = (id) => {
    opened.push(id);
    return { ok: true };
  };
  const s = await show(t);
  const names = () =>
    s.page.$$eval('.side .ob.oapp', (els) =>
      els.map((b) => b.querySelector('.onm').textContent + (b.classList.contains('off') ? ' (not installed)' : ''))
    );
  // The app is up and usable while Windows has not answered.
  assert.deepEqual(await names(), ['Image Tool (not installed)']);
  assert.ok(asked >= 1, 'the list is asked for at start, in the background');
  answer();
  await until('the tiles follow the answer', async () => (await names()).length === 2);
  assert.deepEqual(await names(), ['Dubldit', 'Image Tool']);
  await s.page.locator('.side .ob.oapp', { hasText: 'Image Tool' }).click();
  await until('it is opened', async () => opened.length === 1);
  assert.deepEqual(opened, ['imagetool']);
  assert.deepEqual(await s.errors(), []);
});

screen('Report a problem: every line of text is 13', async (show) => {
  let ok = false;
  const t = await screenBook({
    reportInfo: () => ({ version: '1.8.0', windows: 'Windows 11 24H2' }),
    reportSave: () =>
      ok ? { ok: true, name: 'EF Komanda - Problem report - 2026-12-19 18-40.zip', mailed: false } : { ok: false, why: 'full' },
    reportShow: () => ({ ok: true }),
  });
  const s = await show(t);
  const sizes = () =>
    s.page.evaluate(() => {
      const out = {};
      for (const e of document.querySelectorAll('.modal p, .modal li, .modal .rperr')) {
        if (!e.getClientRects().length || !e.textContent.trim()) continue;
        out[e.textContent.trim().slice(0, 40)] = getComputedStyle(e).fontSize;
      }
      return out;
    });
  for (const look of ['eyal', 'light', 'dark']) {
    await s.page.evaluate((v) => {
      K.theme = v;
      document.body.classList.toggle('light', v === 'light');
      document.body.classList.toggle('dark', v === 'dark');
    }, look);
    ok = false;
    await s.page.evaluate(() => reportProblem());
    await s.page.waitForSelector('.modal');
    let got = await sizes();
    assert.ok(Object.keys(got).length >= 6, look + ': the lines were found: ' + Object.keys(got).length);
    for (const [line, size] of Object.entries(got)) assert.equal(size, '13px', look + ': "' + line + '"');
    // The error line too.
    await s.page.locator('.modal button', { hasText: 'Save file and write email' }).click();
    await until('the error line shows', async () => s.page.$eval('.rp .rperr', (e) => !e.hidden));
    got = await sizes();
    assert.ok(Object.keys(got).some((k) => /could not be saved/.test(k)));
    for (const [line, size] of Object.entries(got)) assert.equal(size, '13px', look + ': "' + line + '"');
    // And the box that shows when no email program opens.
    ok = true;
    await s.page.locator('.modal button', { hasText: 'Try again' }).click();
    await until('the second box shows', async () =>
      /No email program opened/.test(await s.page.$eval('.modal', (e) => e.textContent).catch(() => ''))
    );
    got = await sizes();
    assert.ok(Object.keys(got).length >= 2, look + ': two lines');
    for (const [line, size] of Object.entries(got)) assert.equal(size, '13px', look + ': "' + line + '"');
    await s.page.keyboard.press('Escape');
    await until('the box closes', async () => !(await boxOpen(s)));
  }
  // The label over the list is a label, not text: it keeps the family's section-label size.
  await s.page.evaluate(() => reportProblem());
  await s.page.waitForSelector('.modal');
  assert.equal(await s.page.$eval('.rp .rplab', (e) => getComputedStyle(e).fontSize), '11px');
  assert.deepEqual(await s.errors(), []);
});
