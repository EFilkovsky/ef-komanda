// The screens, opened for real, for 1.8.0's last code round: the Donate page (donate.md, Piece 3),
// the other-apps list (other-apps-list.md, Piece 5) and Report a problem (report-a-problem.md,
// Piece 4). See harness.js for how the page is wired up.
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
const boxText = (s) => s.page.$eval('.modal', (e) => e.textContent.replace(/\s+/g, ' '));
const settle = (s) => s.page.waitForTimeout(120);
const look = (s, l) =>
  s.page.evaluate((v) => {
    K.theme = v;
    document.body.classList.toggle('light', v === 'light');
    document.body.classList.toggle('dark', v === 'dark');
  }, l);
const LOOKS = ['eyal', 'light', 'dark'];

// ---- Donate ----

screen('Donate: the page\u2019s words, word for word, and the top bar button', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const btn = await s.page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Donate');
    return b ? { title: b.title, h: Math.round(b.getBoundingClientRect().height) } : null;
  });
  assert.ok(btn, 'a Donate button is in the top bar');
  assert.equal(btn.title, 'Ways to give');
  await s.page.evaluate(() => donateBox());
  await s.page.waitForSelector('.modal');
  const text = await boxText(s);
  for (const words of [
    'Donate to EF Komanda',
    'EF Komanda is free. If it has saved you time on a shoot, you can give something back here. A donation unlocks nothing.',
    'Amount',
    'PayPal',
    'Venmo',
    'Cash App',
    'Give with PayPal',
    'Give with Venmo',
    'Give with Cash App',
    'PayPal, Venmo and Cash App handle the payment, so your card details do not pass through EF Komanda.',
    'Close',
  ])
    assert.ok(text.includes(words), words);
  assert.doesNotMatch(text, /No advert|never touch this app|nothing counting what you do|stays free|paid tier|subscription|always/i);
  assert.deepEqual(await s.page.$$eval('.donate .chips .c', (c) => c.map((x) => x.textContent)), ['$3', '$5', '$10', 'Other']);
  assert.deepEqual(await s.page.$$eval('.dway img', (i) => i.map((x) => x.alt)), [
    'QR code for PayPal',
    'QR code for Venmo',
    'QR code for Cash App',
  ]);
  assert.deepEqual(await s.errors(), []);
});

screen(
  'Donate: the keyboard starts on $5, the picked amount changes the line and the address, and Enter never closes the page',
  async (show) => {
    const t = await screenBook();
    const s = await show(t);
    await s.page.evaluate(() => donateBox());
    await s.page.waitForSelector('.modal');
    await settle(s);
    assert.match(await focused(s), /^BUTTON\|c on\|\$5$/);
    const pressed = () => s.page.$$eval('.donate .chips .c', (c) => c.map((x) => x.getAttribute('aria-pressed')).join(' '));
    assert.equal(await pressed(), 'false true false false');
    const line5 = await s.page.$eval('.donate .dline', (e) => e.textContent);
    assert.ok(line5.length > 0);

    // Enter on the chip it starts on presses that chip. The page stays.
    await s.page.keyboard.press('Enter');
    await settle(s);
    assert.equal(await boxOpen(s), true, 'Enter does not close the page');

    // $10, by keyboard: Tab to it, Space to press. The keyboard stays on it.
    await s.page.keyboard.press('Tab');
    await s.page.keyboard.press('Space');
    assert.equal(await pressed(), 'false false true false');
    assert.match(await focused(s), /^BUTTON\|c on\|\$10$/);
    const line10 = await s.page.$eval('.donate .dline', (e) => e.textContent);
    assert.notEqual(line10, line5, 'the line under the amounts follows the amount');

    await s.page.locator('.dway button', { hasText: 'Give with Venmo' }).click();
    await until('the web browser is asked for Venmo', async () => t.opened.length === 1);
    assert.equal(t.opened[0], 'https://venmo.com/?txn=pay&recipients=EyalF&amount=10&note=EF%20Komanda');
    assert.equal(await boxOpen(s), true, 'the page stays open after a press');

    // Other: no amount goes in the address.
    await s.page.locator('.donate .chips .c', { hasText: 'Other' }).click();
    assert.equal(await pressed(), 'false false false true');
    for (const name of ['PayPal', 'Venmo', 'Cash App']) await s.page.locator('.dway button', { hasText: 'Give with ' + name }).click();
    await until('three more addresses', async () => t.opened.length === 4);
    for (const u of t.opened.slice(1)) {
      assert.match(u, /^https:\/\/(www\.)?(paypal\.me|paypal\.com|venmo\.com|cash\.app)\//, u);
      assert.doesNotMatch(u, /amount=|\/\d+(\.\d+)?$/, u + ' carries no amount');
    }
    // Esc closes.
    await s.page.keyboard.press('Escape');
    await until('the Donate page closes', async () => !(await boxOpen(s)));
    assert.deepEqual(await s.errors(), []);
  }
);

screen('Donate: when the web browser does not open, a message gives the address and a way to copy it', async (show) => {
  const t = await screenBook({ openUrl: () => ({ ok: false, failed: true }) });
  const s = await show(t);
  await s.page.evaluate(() => donateBox());
  await s.page.waitForSelector('.modal');
  await s.page.locator('.dway button', { hasText: 'Give with Cash App' }).click();
  await until('the message shows', async () => (await s.toasts()).some((x) => /could not open your web browser/.test(x)));
  const msg = (await s.toasts()).find((x) => /could not open/.test(x));
  assert.match(msg, /^Komanda could not open your web browser\. The address is cash\.app\/\$EyalF\./);
  assert.match(msg, /Copy address/);
  assert.equal(await boxOpen(s), true);
  assert.deepEqual(await s.errors(), []);
});

screen('Donate: the measured sizes, in every look (760 wide, cards 8 round, QR picture 128 with 7 around it)', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  for (const l of LOOKS) {
    await look(s, l);
    await s.page.evaluate(() => donateBox());
    await s.page.waitForSelector('.modal');
    await settle(s);
    const m = await s.page.evaluate(() => {
      const box = document.querySelector('.modal').getBoundingClientRect();
      const cards = [...document.querySelectorAll('.dway')];
      const cs = getComputedStyle(cards[0]);
      const img = document.querySelector('.dway img');
      const is = getComputedStyle(img);
      const r = cards.map((c) => c.getBoundingClientRect());
      return {
        w: Math.round(box.width),
        radius: cs.borderTopLeftRadius,
        imgBox: Math.round(img.getBoundingClientRect().width),
        imgPad: is.paddingTop,
        imgRadius: is.borderTopLeftRadius,
        sameTop: r.every((x) => Math.abs(x.top - r[0].top) < 1),
        sameSize: r.every((x) => Math.abs(x.width - r[0].width) < 1 && Math.abs(x.height - r[0].height) < 1),
        inside: r.every((x) => x.left >= box.left && x.right <= box.right),
        btnW: cards.map((c) => Math.round(c.querySelector('button').getBoundingClientRect().width / c.clientWidth)),
      };
    });
    assert.equal(m.w, 760, l + ': the page is 760 wide');
    assert.equal(m.radius, '8px', l);
    assert.equal(m.imgPad, '7px', l);
    assert.equal(m.imgRadius, '7px', l);
    assert.equal(m.imgBox, 142, l + ': the QR picture is 128 across, on a tile with 7 around it');
    assert.ok(m.sameTop && m.sameSize && m.inside, l + ': three cards, level, the same size, inside the page');
    await s.page.keyboard.press('Escape');
    await until('the Donate page closes', async () => !(await boxOpen(s)));
  }
  assert.deepEqual(await s.errors(), []);
});

// ---- the other-apps list ----

const APPS_BOTH = [
  {
    id: 'dubldit',
    name: 'EF Dubldit',
    found: true,
    path: 'C:\\Program Files\\EF Dubldit\\EF Dubldit.exe',
    launch: '',
    page: '',
    released: false,
  },
  {
    id: 'imagetool',
    name: 'EF Image Tool',
    found: false,
    path: null,
    launch: '',
    page: 'https://www.eyalf.com/efimagetool.html',
    released: true,
  },
];
const tiles = (s) =>
  s.page.$$eval('.side .ob.oapp', (els) =>
    els.map((b) => {
      const img = b.querySelector('img');
      const r = b.getBoundingClientRect();
      const ir = img.getBoundingClientRect();
      const arrow = b.querySelector('.oarrow');
      return {
        name: b.querySelector('.onm').textContent,
        sub: b.querySelector('.osub') ? b.querySelector('.osub').textContent : '',
        subShown: b.querySelector('.osub') ? b.querySelector('.osub').getBoundingClientRect().width > 0 : false,
        title: b.title,
        label: b.getAttribute('aria-label'),
        off: b.classList.contains('off'),
        src: img.getAttribute('src'),
        srcset: img.srcset,
        alt: img.alt,
        loaded: img.complete && img.naturalWidth > 0,
        iw: Math.round(ir.width),
        ih: Math.round(ir.height),
        iradius: getComputedStyle(img).borderTopLeftRadius,
        iopacity: getComputedStyle(img).opacity,
        opacity: getComputedStyle(b).opacity,
        w: Math.round(r.width),
        h: Math.round(r.height),
        top: r.top,
        bottom: r.bottom,
        arrow: !!arrow && arrow.getBoundingClientRect().width > 0,
        arrowW: arrow ? Math.round(arrow.getBoundingClientRect().width) : 0,
      };
    })
  );

screen('Other apps: heading, order, second line, tooltips, names for a screen reader and the round icons, in every look', async (show) => {
  const t = await screenBook();
  t.api.otherApps = t.api.otherAppsFresh = () => APPS_BOTH;
  const s = await show(t);
  for (const l of LOOKS) {
    await look(s, l);
    await s.page.evaluate(() => refreshSide());
    await s.page.waitForTimeout(200);
    assert.ok(
      await s.page.evaluate(() =>
        [...document.querySelectorAll('.side *')].some((e) => e.children.length === 0 && e.textContent.trim() === 'OTHER APPS')
      ),
      l + ': the heading is OTHER APPS'
    );
    const got = await tiles(s);
    assert.deepEqual(
      got.map((x) => x.name),
      ['Dubldit', 'Image Tool'],
      l + ': the family\u2019s order'
    );
    const [on, off] = got;
    assert.equal(on.sub, '', l + ': an installed app has no second line');
    assert.equal(on.title, 'Open EF Dubldit');
    assert.equal(on.label, 'Open EF Dubldit');
    assert.equal(on.off, false);
    assert.equal(on.iopacity, '1');
    assert.equal(off.sub, 'Not installed', l);
    assert.equal(off.subShown, true, l);
    assert.equal(off.title, 'EF Image Tool is not on this PC. Opens its page on eyalf.com.');
    assert.equal(off.label, 'EF Image Tool, not installed');
    assert.equal(off.iopacity, '0.55', l + ': the icon alone is faded');
    assert.equal(off.opacity, '1', l + ': the words are not faded with it');
    for (const x of got) {
      const id = x === on ? 'dubldit' : 'imagetool';
      assert.equal(x.src, `appicons/${id}-24.png`);
      assert.equal(x.srcset, `appicons/${id}-24.png 1x, appicons/${id}-36.png 1.5x, appicons/${id}-48.png 2x`);
      assert.equal(x.alt, '', 'the button carries the name');
      assert.equal(x.loaded, true, l + ': ' + id + ' icon file is there');
      assert.equal(x.iw, 24);
      assert.equal(x.ih, 24);
      assert.equal(x.iradius, '0px', 'the file is round already, so it is not clipped again');
      assert.equal(x.arrow, false, l + ': no arrow on the full sidebar');
    }
    assert.ok(Math.abs(off.top - on.bottom - 6) < 1, l + ': tiles are 6 apart, was ' + (off.top - on.bottom));
  }
  assert.deepEqual(await s.errors(), []);
});

screen('Other apps: every icon file loads at its own size (24, 36 and 48)', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const sizes = await s.page.evaluate(async () => {
    const out = {};
    for (const id of ['dubldit', 'imagetool', 'opys'])
      for (const n of [24, 36, 48]) {
        const i = new Image();
        i.src = `appicons/${id}-${n}.png`;
        await i.decode().catch(() => {});
        out[`${id}-${n}`] = i.naturalWidth + 'x' + i.naturalHeight;
      }
    return out;
  });
  for (const id of ['dubldit', 'imagetool', 'opys'])
    for (const n of [24, 36, 48]) assert.equal(sizes[`${id}-${n}`], `${n}x${n}`, `${id}-${n}.png`);
});

screen('Other apps: the slim sidebar shows the icon alone, 42 by 38, with a down arrow when not installed', async (show) => {
  const t = await screenBook();
  t.api.otherApps = t.api.otherAppsFresh = () => APPS_BOTH;
  const s = await show(t);
  await s.page.evaluate(() => {
    if (!document.querySelector('.side').classList.contains('slim')) toggleSide();
  });
  await s.page.waitForTimeout(200);
  const [on, off] = await tiles(s);
  for (const x of [on, off]) {
    assert.equal(x.w, 42);
    assert.equal(x.h, 38);
    assert.equal(x.iw, 24);
    assert.equal(x.subShown, false, 'no words on the slim sidebar');
  }
  assert.equal(on.arrow, false);
  assert.equal(off.arrow, true);
  assert.equal(off.arrowW, 14);
  // The tooltip and the screen reader name still say which app, and whether it is installed.
  assert.equal(off.title, 'EF Image Tool is not on this PC. Opens its page on eyalf.com.');
  assert.equal(off.label, 'EF Image Tool, not installed');
  await s.page.evaluate(() => toggleSide());
  assert.deepEqual(await s.errors(), []);
});

screen('Other apps: an installed app opens, one that is not opens its own page, and a failed start says what to do', async (show) => {
  const t = await screenBook();
  t.api.otherApps = t.api.otherAppsFresh = () => APPS_BOTH;
  let asked = [];
  let answer = { ok: true };
  t.api.openApp = (id) => {
    asked.push(id);
    return answer;
  };
  const s = await show(t);
  await s.page.evaluate(() => refreshSide());
  await s.page.waitForTimeout(200);
  await s.page.locator('.side .ob.oapp', { hasText: 'Dubldit' }).click();
  await until('the app is asked to open', async () => asked.length === 1);
  assert.deepEqual(asked, ['dubldit']);
  assert.deepEqual(t.opened, [], 'no web page for an installed app');
  assert.equal(
    (await s.toasts()).some((x) => /could not open/.test(x)),
    false
  );

  await s.page.locator('.side .ob.oapp', { hasText: 'Image Tool' }).click();
  await until('its page is opened', async () => t.opened.length === 1);
  assert.deepEqual(t.opened, ['https://www.eyalf.com/efimagetool.html']);
  assert.equal(asked.length, 1);

  // Windows' own error text never reaches the screen.
  answer = { ok: false, error: 'The system cannot find the file C:\\Program Files\\EF Dubldit\\EF Dubldit.exe' };
  await s.page.locator('.side .ob.oapp', { hasText: 'Dubldit' }).click();
  await until('the message shows', async () => (await s.toasts()).some((x) => /could not open/.test(x)));
  const msg = (await s.toasts()).find((x) => /could not open/.test(x));
  assert.equal(msg, 'EF Dubldit could not open. Try opening it from the Start menu.');
  assert.deepEqual(await s.errors(), []);
});

screen(
  'Other apps: an app that is not released shows only when it is installed, and the list follows the PC when the window comes back',
  async (show) => {
    const t = await screenBook();
    let list = [APPS_BOTH[1]]; // what detect() gives when Dubldit is not on the PC: it is left out
    t.api.otherApps = t.api.otherAppsFresh = () => list;
    const s = await show(t);
    await s.page.evaluate(() => refreshSide());
    await s.page.waitForTimeout(200);
    assert.deepEqual(
      (await tiles(s)).map((x) => x.name),
      ['Image Tool']
    );
    const side = await s.page.$eval('.side', (e) => e.textContent);
    assert.doesNotMatch(side, /Dubldit|Opys/, 'an app that is not out yet is not named (DEC-020)');
    // It is installed while Komanda is open. Coming back to the window shows it.
    list = [APPS_BOTH[0], { ...APPS_BOTH[1], found: true, path: 'C:\\x\\EF Image Tool.exe' }];
    await s.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await until('the list follows', async () => (await tiles(s)).length === 2);
    const got = await tiles(s);
    assert.deepEqual(
      got.map((x) => x.name + ':' + x.sub),
      ['Dubldit:', 'Image Tool:']
    );
    assert.deepEqual(await s.errors(), []);
  }
);

// ---- Report a problem ----

const REPORT_NAME = 'EF Komanda - Problem report - 2026-12-13 11-42.zip';
const reportUi = (over = {}) => ({
  reportInfo: () => ({ version: '1.8.0', windows: 'Windows 11 24H2' }),
  reportSave: () => ({ ok: true, name: REPORT_NAME, mailed: true }),
  reportShow: () => ({ ok: true }),
  ...over,
});

screen('Report a problem: the box\u2019s words, what is in the file, and the keyboard starts on Cancel', async (show) => {
  const t = await screenBook(reportUi());
  const s = await show(t);
  await s.page.evaluate(() => reportProblem());
  await s.page.waitForSelector('.modal');
  await settle(s);
  const text = await boxText(s);
  for (const words of [
    'Report a problem',
    'EF Komanda saves one file for you to attach to an email to EF Tools support.',
    'IN THE FILE',
    'EF Komanda version 1.8.0',
    'Windows version: Windows 11 24H2',
    'Komanda\u2019s own log of the last 14 days: what it did, and any errors.',
    'No file names, paths, people\u2019s names or project names',
    'The file holds none of your book, contacts, file names or project names.',
    'Next, Komanda shows the file in its folder and opens a new email. Attach the file, say what happened, and send it.',
    'Save file and write email',
    'Cancel',
  ])
    assert.ok(text.includes(words), words);
  assert.match(await focused(s), /^A\|lnk\|Cancel$/, 'the safe choice has the keyboard');
  assert.equal(await s.page.$$eval('.rp .rpbox li', (l) => l.length), 3);
  assert.equal(await s.page.$eval('.rp .rperr', (e) => e.hidden), true);
  // Enter on Cancel closes and saves nothing.
  await s.page.keyboard.press('Enter');
  await until('the box closes', async () => !(await boxOpen(s)));
  assert.ok(!s.calls.includes('reportSave'), 'nothing was saved');
  assert.deepEqual(await s.errors(), []);
});

screen('Report a problem: Save shows Saving..., then the box closes; the old box that copied text is gone', async (show) => {
  let let_go;
  const gate = new Promise((r) => (let_go = r));
  const t = await screenBook(
    reportUi({
      reportSave: async () => {
        await gate;
        return { ok: true, name: REPORT_NAME, mailed: true };
      },
    })
  );
  const s = await show(t);
  await s.page.evaluate(() => reportProblem());
  await s.page.waitForSelector('.modal');
  assert.equal(await s.page.$$eval('.modal textarea', (x) => x.length), 0);
  await s.page.locator('.modal button', { hasText: 'Save file and write email' }).click();
  await until('the button says Saving...', async () =>
    s.page.evaluate(() => [...document.querySelectorAll('.modal button')].some((b) => b.textContent === 'Saving...' && b.disabled))
  );
  let_go();
  // From R011 the report box closes and the box that says where to send the file takes its place.
  await until('the report box gives way to "Your report is saved"', async () => /Your report is saved/.test(await boxText(s)));
  assert.equal(await s.page.$$eval('.modal', (m) => m.length), 1, 'one box at a time');
  assert.equal(s.calls.filter((c) => c === 'reportSave').length, 1);
  assert.deepEqual(await s.errors(), []);
});

screen('Report a problem: a save that fails says why and what to do, the button tries again, in every look', async (show) => {
  let why = 'full';
  let ok = false;
  const t = await screenBook(reportUi({ reportSave: () => (ok ? { ok: true, name: REPORT_NAME, mailed: true } : { ok: false, why }) }));
  const s = await show(t);
  const WORDS = {
    full: 'The file could not be saved, because the Downloads folder is full. Free some space, then try again.',
    // The approved words for the other causes (report-a-problem.md section 5, DEC-160), from R011.
    locked:
      'The file could not be saved, because Windows did not let EF Komanda save in the Downloads folder. Check that the folder is not read-only, then try again.',
    other: 'The file could not be saved in the Downloads folder. Try again in a moment.',
  };
  for (const [l, w] of [
    ['eyal', 'full'],
    ['light', 'locked'],
    ['dark', 'other'],
  ]) {
    await look(s, l);
    why = w;
    ok = false;
    await s.page.evaluate(() => reportProblem());
    await s.page.waitForSelector('.modal');
    await s.page.locator('.modal button', { hasText: 'Save file and write email' }).click();
    await until(l + ': the error line shows', async () => s.page.$eval('.rp .rperr', (e) => !e.hidden));
    const m = await s.page.evaluate(() => {
      const e = document.querySelector('.rp .rperr');
      const dot = e.querySelector('.rpdot');
      const cs = getComputedStyle(document.body);
      return {
        text: e.textContent,
        role: e.getAttribute('role'),
        color: getComputedStyle(e).color,
        dot: getComputedStyle(dot).backgroundColor,
        dotW: Math.round(dot.getBoundingClientRect().width),
        probe: (() => {
          const p = document.createElement('span');
          document.body.append(p);
          p.style.color = cs.getPropertyValue('--err');
          const err = getComputedStyle(p).color;
          p.style.color = cs.getPropertyValue('--txt');
          const txt = getComputedStyle(p).color;
          p.remove();
          return { err, txt };
        })(),
        nextHidden: [...document.querySelectorAll('.rp .rpline')].some((p) => /^Next, Komanda/.test(p.textContent) && p.hidden),
        btn: [...document.querySelectorAll('.modal button')].map((b) => b.textContent + (b.disabled ? ' (off)' : '')),
        focus: document.activeElement.textContent,
      };
    });
    assert.equal(m.text, WORDS[w], l);
    assert.equal(m.role, 'alert');
    assert.equal(m.dotW, 8);
    assert.equal(m.dot, m.probe.err, l + ': the dot is the error color');
    // The words are in error in Eyal's Theme only; in Light and Dark they are in text.
    assert.equal(m.color, l === 'eyal' ? m.probe.err : m.probe.txt, l);
    assert.equal(m.nextHidden, true, l + ': the error line takes the place of the Next line');
    assert.deepEqual(m.btn, ['Try again'], l);
    assert.equal(m.focus, 'Try again', l);
    assert.doesNotMatch(m.text, /ENOSPC|EPERM|EACCES|[A-Za-z]:\\/, 'no error code and no path on the screen');
    // Try again works.
    ok = true;
    await s.page.locator('.modal button', { hasText: 'Try again' }).click();
    await until(l + ': the saved box shows', async () => /Your report is saved/.test(await boxText(s)));
    await s.page.keyboard.press('Escape');
    await until(l + ': the box closes', async () => !(await boxOpen(s)));
  }
  assert.deepEqual(await s.errors(), []);
});

screen('Report a problem: when no email program opens, a box says where the file is and who to send it to', async (show) => {
  const shown = [];
  const t = await screenBook(
    reportUi({
      reportSave: () => ({ ok: true, name: REPORT_NAME, mailed: false }),
      reportShow: (name) => {
        shown.push(name);
        return { ok: true };
      },
    })
  );
  const s = await show(t);
  await s.page.evaluate(() => reportProblem());
  await s.page.waitForSelector('.modal');
  await s.page.locator('.modal button', { hasText: 'Save file and write email' }).click();
  await until('the second box shows', async () => (await boxOpen(s)) && /No email program opened/.test(await boxText(s)));
  await settle(s);
  assert.equal(await s.page.$$eval('.modal', (m) => m.length), 1, 'one box at a time');
  const text = await boxText(s);
  assert.ok(text.includes(`The file is saved in your Downloads folder as ${REPORT_NAME}.`));
  assert.ok(text.includes('Send it from any email you use, to eftoolssupport@eyalfilkovsky.com. Say what happened in the email.'));
  assert.deepEqual(await s.page.$$eval('.modal .btns > *', (b) => b.map((x) => x.textContent)), [
    'Copy the address',
    'Show the file',
    'Close',
  ]);
  assert.match(await focused(s), /^BUTTON\|ob2\|Copy the address$/);
  await s.page.locator('.modal button', { hasText: 'Copy the address' }).click();
  await until(
    'the address is copied',
    async () => (await s.page.evaluate(() => navigator.clipboard.readText().catch(() => ''))) === 'eftoolssupport@eyalfilkovsky.com'
  );
  await s.page.locator('.modal button', { hasText: 'Show the file' }).click();
  await until('the file is shown', async () => shown.length === 1);
  assert.deepEqual(shown, [REPORT_NAME]);
  await s.page.keyboard.press('Escape');
  await until('the box closes', async () => !(await boxOpen(s)));
  assert.deepEqual(await s.errors(), []);
});

// ---- measured against the specs (Job 3) ----

screen(
  'The delete box, measured: 520 wide, 18 and 20 of padding, 10 round, text 13, buttons 11 above and 9 apart, in every look',
  async (show) => {
    const t = await screenBook();
    const s = await show(t);
    for (const l of LOOKS) {
      await look(s, l);
      await s.page.evaluate(() => {
        confirmBox(
          'Delete 2 people for good?',
          'They are taken off every project and location, with their pictures, jobs, notes and pay. Right after, you can press Undo.',
          'Delete for good',
          'Cancel',
          { danger: true }
        );
      });
      await s.page.waitForSelector('.modal');
      await settle(s);
      const m = await s.page.evaluate(() => {
        const box = document.querySelector('.modal');
        const cs = getComputedStyle(box);
        const btns = box.querySelector('.btns');
        const go = box.querySelector('.go'),
          lnk = box.querySelector('.lnk'),
          sub = box.querySelector('p.sub'),
          h3 = box.querySelector('h3');
        const probe = (v) => {
          const p = document.createElement('span');
          document.body.append(p);
          p.style.color = getComputedStyle(document.body).getPropertyValue(v);
          const c = getComputedStyle(p).color;
          p.remove();
          return c;
        };
        return {
          w: box.getBoundingClientRect().width,
          pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '),
          radius: cs.borderTopLeftRadius,
          title:
            getComputedStyle(h3).fontSize + ' ' + getComputedStyle(h3).fontWeight + ' ' + getComputedStyle(h3).fontFamily.split(',')[0],
          text: getComputedStyle(sub).fontSize,
          textColor: getComputedStyle(sub).color === probe('--soft'),
          above: getComputedStyle(btns).marginTop,
          apart: lnk.getBoundingClientRect().left - go.getBoundingClientRect().right,
          order: [...btns.children].map((x) => x.tagName + ':' + x.textContent),
          focus: document.activeElement === lnk,
          ring: getComputedStyle(lnk).outlineStyle + ' ' + getComputedStyle(lnk).outlineWidth + ' ' + getComputedStyle(lnk).outlineOffset,
        };
      });
      assert.equal(m.w, 520, l);
      assert.equal(m.pad, '18px 20px 18px 20px', l);
      assert.equal(m.radius, '10px', l);
      assert.equal(m.title, '20px 600 Fraunces', l);
      assert.equal(m.text, '13px', l + ': dialog text is 13');
      assert.equal(m.textColor, true, l + ': dialog text is text-soft');
      assert.equal(m.above, '11px', l);
      assert.equal(m.apart, 9, l);
      assert.deepEqual(m.order, ['BUTTON:Delete for good', 'A:Cancel'], l + ': the primary button first, then Cancel as a link');
      assert.equal(m.focus, true, l + ': the keyboard starts on Cancel');
      assert.equal(m.ring, 'solid 2px 2px', l + ': a 2 px ring, 2 outside Cancel');
      await s.page.keyboard.press('Escape');
      await until('the box closes', async () => !(await boxOpen(s)));
    }
    assert.deepEqual(await s.errors(), []);
  }
);

screen(
  'The delete box while it works: the button reads Deleting... and can\u2019t be pressed, and the box closes when the work comes back',
  async (show) => {
    const t = await screenBook();
    let let_go;
    const gate = new Promise((r) => (let_go = r));
    let deletes = 0;
    const real = t.api.locationDelete;
    t.api.locationDelete = async (id) => {
      deletes++;
      await gate;
      return real(id);
    };
    const s = await show(t);
    await s.go('place', t.locationId);
    await s.page.click('button[title="Delete location"]');
    await s.page.waitForSelector('.modal');
    await settle(s);
    assert.match(await focused(s), /^A\|lnk\|Cancel$/);
    await s.page.click('.modal button.go');
    await until('the button says Deleting...', async () =>
      s.page.evaluate(() => {
        const b = document.querySelector('.modal button.go');
        return !!b && b.textContent === 'Deleting...' && b.disabled && b.getAttribute('aria-label') === 'Deleting...';
      })
    );
    assert.equal(await boxOpen(s), true, 'the box stays while the work runs');
    // A second press does nothing.
    await s.page.evaluate(() => document.querySelector('.modal button.go').click());
    await s.page.waitForTimeout(100);
    assert.equal(deletes, 1, 'the delete ran once');
    let_go();
    await until('the box closes when the work is done', async () => !(await boxOpen(s)));
    assert.equal(deletes, 1);
    assert.deepEqual(await s.errors(), []);
  }
);

screen('The delete box when the work fails: the box closes and a message says what went wrong', async (show) => {
  const t = await screenBook();
  t.api.locationDelete = async () => {
    throw new Error('disk gone');
  };
  const s = await show(t);
  await s.go('place', t.locationId);
  await s.page.click('button[title="Delete location"]');
  await s.page.waitForSelector('.modal');
  await s.page.click('.modal button.go');
  await until('the box closes', async () => !(await boxOpen(s)));
  await until('a message shows', async () => (await s.toasts()).length > 0);
  assert.ok(await t.api.locationGet(t.locationId), 'nothing is half deleted: the location is still there');
});

screen('A delete box whose work asks nothing of Komanda closes at once, and a box that is not a delete box is as before', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    window.__ans = 'waiting';
    confirmBox('Remove this role?', 'It comes off the card.', 'Remove', 'Cancel', { danger: true }).then((r) => (window.__ans = r));
  });
  await s.page.waitForSelector('.modal');
  await s.page.click('.modal button.go');
  await until('the box closes by itself', async () => !(await boxOpen(s)));
  assert.equal(await s.page.evaluate(() => window.__ans), true);
  // The next call to Komanda is not tied to a box that has gone.
  await s.page.evaluate(() => api('navCounts'));
  await s.page.evaluate(() => {
    window.__ans = 'waiting';
    confirmBox('Use a book from a folder?', 'Komanda restarts.', 'Pick a folder', 'Cancel').then((r) => (window.__ans = r));
  });
  await s.page.waitForSelector('.modal');
  await s.page.click('.modal button.go');
  assert.equal(await boxOpen(s), false, 'closes on the click, as before');
  assert.equal(await s.page.evaluate(() => window.__ans), true);
  assert.deepEqual(await s.errors(), []);
});

screen('The window frame, measured: the top bar is 41 high and Donate is 24 high, 18 from the edge, last on the right', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  for (const l of LOOKS) {
    await look(s, l);
    const m = await s.page.evaluate(() => {
      const bar = document.querySelector('.topbar');
      const d = [...bar.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Donate');
      const cs = getComputedStyle(bar),
        ds = getComputedStyle(d);
      const probe = (v) => {
        const p = document.createElement('span');
        document.body.append(p);
        p.style.color = getComputedStyle(document.body).getPropertyValue(v);
        const c = getComputedStyle(p).color;
        p.remove();
        return c;
      };
      return {
        barH: bar.getBoundingClientRect().height,
        barPad: cs.paddingTop + ' ' + cs.paddingRight,
        gap: cs.gap,
        line: cs.borderBottomWidth,
        left: bar.getBoundingClientRect().left === document.querySelector('.side').getBoundingClientRect().right,
        h: d.getBoundingClientRect().height,
        pad: ds.paddingTop + ' ' + ds.paddingRight,
        radius: ds.borderTopLeftRadius,
        font: ds.fontSize + ' ' + ds.fontWeight + ' ' + ds.fontFamily.split(',')[0],
        right: innerWidth - d.getBoundingClientRect().right,
        last: [...bar.querySelectorAll('button')].pop() === d,
        fill: ds.backgroundColor === probe('--accent'),
        others: [...bar.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height),
        title: document.title,
      };
    });
    assert.equal(m.barH, 41, l + ': the top bar is 41 high');
    assert.equal(m.barPad, '8px 18px', l);
    assert.equal(m.gap, '8px', l);
    assert.equal(m.line, '1px', l);
    assert.equal(m.left, true, l + ': the bar starts at the sidebar\u2019s right edge');
    assert.equal(m.h, 24, l + ': Donate is 24 high');
    assert.equal(m.pad, '4px 9px', l);
    assert.equal(m.radius, '6px', l);
    assert.equal(m.font, '11.5px 600 Inter', l);
    assert.equal(m.right, 18, l);
    assert.equal(m.last, true, l);
    assert.equal(m.fill, true, l + ': Donate is the accent color');
    assert.ok(
      m.others.every((x) => x === 24),
      l + ': every top bar button is 24 high: ' + m.others
    );
    // Komanda has one book and no documents, so the Windows title bar reads the app's name.
    assert.equal(m.title, 'EF Komanda');
  }
});

screen('Report a problem opens from the Help menu event and from Settings, About', async (show) => {
  const t = await screenBook(reportUi());
  const s = await show(t);
  await s.go('settings', 'about');
  const link = s.page.locator('.page a', { hasText: /^Report a problem$/ }).first();
  assert.equal(await link.count(), 1, 'Settings, About has the link');
  await link.click();
  await s.page.waitForSelector('.modal');
  assert.match(await boxText(s), /EF Komanda saves one file for you to attach/);
  await s.page.keyboard.press('Escape');
  await until('the box closes', async () => !(await boxOpen(s)));
  assert.deepEqual(await s.errors(), []);
});
