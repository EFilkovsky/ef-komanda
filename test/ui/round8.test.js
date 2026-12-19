// Messages, against the brand sheet's two Messages rows (R008 Job 3; DEC-152 item 4): at most
// three at once, no close button, never over a button or a link, placed again when the page, a
// box or the window's size changes. See harness.js for how the page is wired up.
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
// The column, and every button or link it covers (none, when the rule holds).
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
      .map((e) => e.textContent.trim().slice(0, 30) || e.tagName);
    return {
      fromBottom: Math.round(window.innerHeight - b.bottom),
      centered: Math.abs((b.left + b.right) / 2 - window.innerWidth / 2) < 1,
      top: b.top,
      under,
    };
  });

screen('Messages: at most three show; a fourth sends the oldest one away, and one that offers Undo is kept', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    toast('One.', 60000);
    toast('Two.', 60000);
    toast('Three.', 60000);
  });
  assert.deepEqual(await shown(s), ['One.', 'Two.', 'Three.']);
  await s.page.evaluate(() => toast('Four.', 60000));
  assert.deepEqual(await shown(s), ['Two.', 'Three.', 'Four.'], 'the oldest goes, the newest is lowest');

  // An Undo is not pushed out by plain messages.
  await s.page.evaluate(() => {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    toast('Changed. You can undo the delete.', 60000, { label: 'Undo', run() {} });
    toast('Saved.', 60000);
    toast('Copied.', 60000);
    toast('Backup saved.', 60000);
  });
  assert.deepEqual(await shown(s), ['Changed. You can undo the delete.', 'Copied.', 'Backup saved.']);
  // When all three offer something, the oldest goes.
  await s.page.evaluate(() => {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    for (const n of ['A.', 'B.', 'C.', 'D.']) toast(n, 60000, { label: 'Undo', run() {} });
  });
  assert.deepEqual(await shown(s), ['B.', 'C.', 'D.']);
  // The same words twice are one message, not two.
  await s.page.evaluate(() => toast('D.', 60000));
  assert.deepEqual(await shown(s), ['B.', 'C.', 'D.']);
  assert.deepEqual(await s.errors(), []);
});

screen('Messages: no close button, the look of the brand sheet, and gone after their time', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    toast('Saved.', 400);
    toast('Changed. You can undo the delete.', 60000, { label: 'Undo', run() {} });
  });
  const m = await s.page.evaluate(() => {
    const box = document.querySelector('.toasts');
    const [a, b] = box.children;
    const cs = getComputedStyle(b);
    const link = b.querySelector('a');
    return {
      // Nothing to press but the action: no x, no Close, no Dismiss.
      pressable: [...box.querySelectorAll('button, a, [role="button"]')].map((x) => x.textContent),
      gap: Math.round(b.getBoundingClientRect().top - a.getBoundingClientRect().bottom),
      radius: cs.borderTopLeftRadius,
      pad: cs.paddingTop + ' ' + cs.paddingRight,
      size: cs.fontSize,
      border: cs.borderTopWidth + ' ' + cs.borderTopStyle,
      linkWeight: getComputedStyle(link).fontWeight,
      linkAfter: getComputedStyle(link).marginLeft,
    };
  });
  assert.deepEqual(m.pressable, ['Undo']);
  assert.equal(m.gap, 8);
  assert.equal(m.radius, '8px');
  assert.equal(m.pad, '9px 16px');
  assert.equal(m.size, '13px');
  assert.equal(m.border, '1px solid');
  assert.equal(m.linkWeight, '600');
  assert.equal(m.linkAfter, '12px');
  await until('the short message goes by itself', async () => (await shown(s)).length === 1);
  assert.deepEqual(await s.errors(), []);
});

screen('Messages: 18 up and centered when nothing is under them; above a button or a link when one is', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  // A page with nothing pressable at the bottom center.
  await s.page.evaluate(() => {
    document.querySelector('.main').replaceChildren();
    toast('Saved.', 60000);
  });
  let c = await column(s);
  assert.equal(c.fromBottom, 18);
  assert.equal(c.centered, true);
  assert.deepEqual(c.under, []);

  // A button right where the column sits: the column moves up, still centered, and clears it.
  await s.page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'in-the-way';
    b.textContent = 'Save changes';
    b.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);height:40px;width:200px';
    document.body.append(b);
    toast('Copied.', 60000); // a message coming places the column again
  });
  c = await column(s);
  assert.deepEqual(c.under, [], 'no button is under the column');
  assert.equal(c.centered, true);
  assert.equal(c.fromBottom, 58, 'the lowest clear place: 8 above the button, whose top is 50 up');

  // A link higher up, in the way of the new place: the column clears both.
  await s.page.evaluate(() => {
    const a = document.createElement('a');
    a.id = 'link-in-the-way';
    a.textContent = 'Open the backups folder';
    a.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);height:20px;width:220px;display:block';
    document.body.append(a);
    window.dispatchEvent(new Event('resize'));
  });
  c = await column(s);
  assert.deepEqual(c.under, []);
  assert.equal(c.fromBottom, 98);

  // The button and the link go: the column comes back down when the window changes.
  await s.page.evaluate(() => {
    document.getElementById('in-the-way').remove();
    document.getElementById('link-in-the-way').remove();
    window.dispatchEvent(new Event('resize'));
  });
  c = await column(s);
  assert.equal(c.fromBottom, 18);
  assert.deepEqual(await s.errors(), []);
});

screen('Messages are placed again when the page changes, and when a box opens and closes', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  for (const page of ['people', 'projects', 'places', 'backups', 'settings', 'home']) {
    await s.go(page);
    await s.page.evaluate(() => {
      toast('Saved.', 60000);
      toast('Changed. You can undo the delete.', 60000, { label: 'Undo', run() {} });
    });
    const c = await column(s);
    assert.deepEqual(c.under, [], page + ': nothing pressable under the messages');
    assert.equal(c.centered, true, page);
    assert.ok(c.top >= 0 && c.fromBottom >= 18, page);
  }
  // Going to another page with the messages still up: placed for the new page.
  await s.go('settings', 'about');
  assert.deepEqual((await column(s)).under, [], 'after the page changed');
  await s.go('people');
  assert.deepEqual((await column(s)).under, [], 'and back');

  // A tall box whose buttons sit at the bottom center.
  const before = (await column(s)).fromBottom;
  await s.page.evaluate(() => {
    const body = h(
      'div',
      {},
      h('div', { style: { height: '82vh' } }, ''),
      h(
        'div',
        { class: 'btns', style: { justifyContent: 'center' } },
        h('button', { class: 'go' }, 'Save'),
        h('a', { class: 'lnk', onClick() {} }, 'Cancel')
      )
    );
    window.__close = modal('A tall box', body);
  });
  const inBox = await column(s);
  assert.deepEqual(inBox.under, [], 'the box\u2019s buttons are clear');
  await s.page.keyboard.press('Escape');
  await until('the box closes', async () => !(await s.page.evaluate(() => !!document.querySelector('.modal'))));
  const after = await column(s);
  assert.equal(after.fromBottom, before, 'back to where the page puts it');
  assert.deepEqual(after.under, []);
  assert.deepEqual(await s.errors(), []);
});

screen('Messages: when the last one goes, the column is back at its usual place for the next', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    document.querySelector('.main').replaceChildren();
    const b = document.createElement('button');
    b.id = 'in-the-way';
    b.textContent = 'Save changes';
    b.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);height:40px;width:200px';
    document.body.append(b);
    toast('Saved.', 300);
  });
  assert.equal((await column(s)).fromBottom, 58);
  await until('it goes', async () => (await shown(s)).length === 0);
  await s.page.evaluate(() => {
    document.getElementById('in-the-way').remove();
    toast('Copied.', 60000);
  });
  assert.equal((await column(s)).fromBottom, 18);
  // Pressing the action takes the message away and runs it once.
  await s.page.evaluate(() => {
    window.__ran = 0;
    toast('Changed. You can undo the delete.', 60000, { label: 'Undo', run: () => window.__ran++ });
  });
  await s.page.locator('.toast a', { hasText: 'Undo' }).click();
  assert.equal(await s.page.evaluate(() => window.__ran), 1);
  assert.deepEqual(await shown(s), ['Copied.']);
  assert.deepEqual(await s.errors(), []);
});
