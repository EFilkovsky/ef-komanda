// R019, EF Komanda 1.8.1: the queued fixes from Eyal's 10-minute sheet and the Lilith PC (DEC-184).
// 1. Narrator reads the lists as tables: each heading is a column header in a row of a table.
// 2. The message area is on the page, empty, from the start, so the first message is read, and its
//    Undo is a Tab stop that Enter presses.
// 3. A suggestion list from the page closes when a box opens: it covered "Save your changes?".
// 5. After Finish on setup, the main area is never on screen empty.
// 6. Make a password, before any password exists, opens Settings, Password from every page.
// (4, setup step 3's approved line, is in round16.test.js.)
const test = require('node:test');
const assert = require('node:assert');
const { launch, open, screenBook, H } = require('./harness');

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
// A book as on a clean PC: setup left with "Do this later", no password yet.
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
const screen = (name, make, fn) =>
  test(name, { timeout: 120000 }, async (tc) => {
    if (!browser) {
      tc.skip(why);
      return;
    }
    const t = await make();
    const s = await open(browser, t);
    try {
      await fn(s, t);
    } finally {
      await s.close();
    }
  });

// Chromium's own accessibility tree, the one Narrator reads through UI Automation.
async function axTree(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const role = (n) => (n.role && n.role.value) || '';
  const name = (n) => (n.name && n.name.value) || '';
  const up = (n) => {
    const out = [];
    for (let p = n.parentId && byId.get(n.parentId); p; p = p.parentId && byId.get(p.parentId)) if (!p.ignored) out.push(p);
    return out;
  };
  return { nodes: nodes.filter((n) => !n.ignored), role, name, up };
}
async function readsAsTable(page, tableName, heading, rowText) {
  const ax = await axTree(page);
  const head = ax.nodes.find((n) => ax.role(n) === 'columnheader' && ax.name(n) === heading);
  assert.ok(head, `Narrator finds a column header "${heading}"`);
  const above = ax.up(head);
  assert.equal(ax.role(above[0]), 'row', `"${heading}" is in a row`);
  const table = above.find((n) => ax.role(n) === 'table');
  assert.ok(table, `"${heading}" is in a table`);
  assert.equal(ax.name(table), tableName);
  const row = ax.nodes.find((n) => ax.role(n) === 'row' && ax.up(n).includes(table) && ax.name(n).includes(rowText));
  assert.ok(row, `a row of the ${tableName} table reads "${rowText}"`);
  const cells = ax.nodes.filter((n) => ax.role(n) === 'cell' && ax.up(n)[0] === row);
  assert.ok(cells.length >= 2, 'the row has its cells');
}

screen('1. People, Projects, Locations and the crew list read as tables, heading and rows', screenBook, async (s, t) => {
  await s.go('people');
  await readsAsTable(s.page, 'People', 'Name', 'Ava Stone');
  await s.go('projects');
  await readsAsTable(s.page, 'Projects', 'Project', 'Night Train');
  await s.go('places');
  await readsAsTable(s.page, 'Locations', 'Location', "Rosie's Diner");
  await s.page.evaluate((id) => {
    K.ptab = 'people';
    return go('project', id);
  }, t.projectId);
  await s.page.waitForTimeout(400);
  const tab = s.page.locator('.tab', { hasText: /^(People|Cast & crew|Crew)/ }).first();
  if (await tab.count()) await tab.click();
  await s.page.waitForTimeout(400);
  await readsAsTable(s.page, 'Crew on this project', 'Name', 'Ava Stone');
});

screen(
  '2. the message area is there, empty, from the start; the delete message and its Undo work by keyboard',
  screenBook,
  async (s, t) => {
    const area = await s.page.evaluate(() => {
      const a = document.querySelector('.toasts');
      window.__area = a;
      return (
        a && {
          role: a.getAttribute('role'),
          live: a.getAttribute('aria-live'),
          kids: a.children.length,
          inBody: a.parentElement === document.body,
        }
      );
    });
    assert.deepEqual(area, { role: 'status', live: 'polite', kids: 0, inBody: true }, 'an empty polite live region, before any message');
    await s.go('person', t.personId);
    await s.page.click('.main button[title="Delete person"]');
    await s.page.click('.modal button:has-text("Delete for good")');
    await s.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => /deleted/i.test(x.textContent)), null, {
      timeout: 5000,
    });
    const msg = await s.page.evaluate(() => {
      const t = [...document.querySelectorAll('.toast')].find((x) => /deleted/i.test(x.textContent));
      const a = t.querySelector('a');
      return {
        same: t.parentElement === window.__area,
        text: t.textContent,
        undo: a && [a.textContent, a.tabIndex, a.getAttribute('role')],
      };
    });
    assert.ok(msg.same, 'the message came into the area that was there from the start: ' + msg.text);
    assert.deepEqual(msg.undo, ['Undo', 0, 'button'], 'its Undo is a Tab stop and a button');
    await s.page.focus('.toast a');
    await s.page.keyboard.press('Enter');
    await s.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((x) => /^Undone\./.test(x.textContent)), null, {
      timeout: 5000,
    });
    const back = await t.api.personGet(t.personId);
    assert.ok(back && back.id === t.personId && !back.archived, 'Enter on Undo brought the person back');
  }
);

screen('3. a job suggestion list closes when "Save your changes?" opens, and stays closed', skippedBook, async (s) => {
  await s.page.evaluate(() => {
    K.guard = null;
    return go('people');
  });
  await s.page.click('.main button:has-text("+ Add person")');
  await s.page.fill('.main input[placeholder="First"]', 'Rae').catch(() => {});
  await s.page.click('.main button:has-text("Jobs")');
  await s.page.click('.main button:has-text("+ Add a job")');
  const job = s.page.locator('.main input[placeholder^="Type a job"]').first();
  await job.click();
  await job.type('Gri');
  await s.page.waitForFunction(() => [...document.querySelectorAll('body > .dd')].some((e) => e.textContent.includes('Grip')), null, {
    timeout: 5000,
  });
  // As on the Lilith PC: the window was not in front, so the field had no blur when the box came.
  await s.page.evaluate(() => {
    window.__noBlur = (e) => e.stopPropagation();
    window.addEventListener('blur', window.__noBlur, true);
  });
  const dirty = await s.page.evaluate(() => !!(K.guard && K.guard.dirty()));
  assert.ok(dirty, 'the new person is not saved, so leaving asks first');
  s.page.evaluate(() => go('settings')).catch(() => {}); // it waits on the box
  await s.page.waitForSelector('.modal h3:has-text("Save your changes?")');
  await s.page.waitForTimeout(300);
  // A late answer from the field, as when its suggestions come in after the box opened.
  await job.evaluate((el) => el.dispatchEvent(new Event('input', { bubbles: true })));
  await s.page.waitForTimeout(400);
  const lists = await s.page.evaluate(
    () => [...document.querySelectorAll('body > .dd')].filter((e) => e.textContent.trim() && e.getClientRects().length).length
  );
  assert.equal(lists, 0, 'no suggestion list over the box');
  const save = await s.page.evaluate(() => {
    const b = [...document.querySelectorAll('.modal button')].find((x) => x.textContent === 'Yes, save');
    const r = b.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && b.contains(top);
  });
  assert.ok(save, 'Yes, save is on top and can be pressed');
});

screen('5. after Finish on setup, the main area is never on screen empty', skippedBook, async (s) => {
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
  await s.page.click('.setup button.go:has-text("Next")');
  await s.page.waitForSelector('.setup .eye:has-text("Step 4 of 4")');
  // Every change to the page from here, and every frame: is an empty main area showing?
  await s.page.evaluate(() => {
    window.__empty = [];
    const look = (when) => {
      const main = document.querySelector('.main');
      if (!main || main.children.length) return;
      const r = main.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(40, r.height / 2));
      if (top && main.contains(top)) window.__empty.push(when);
      else if (top === main) window.__empty.push(when);
    };
    new MutationObserver(() => look('change')).observe(document.body, { childList: true, subtree: true });
    const frame = () => {
      look('frame');
      if (!window.__stopLook) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await s.page.click('.setup button.go:has-text("Finish")');
  await s.page.waitForFunction(
    () => !document.querySelector('.setup') && document.querySelector('.main') && document.querySelector('.main').children.length > 0,
    null,
    { timeout: 8000 }
  );
  await s.page.waitForTimeout(400);
  const seen = await s.page.evaluate(() => {
    window.__stopLook = true;
    return window.__empty;
  });
  assert.deepEqual(seen, [], 'the main area was on screen empty');
  const at = await s.page.evaluate(() => ({
    page: K.page,
    cover: !!document.querySelector('.cover'),
    focusInMain: !!document.activeElement.closest('.main'),
  }));
  assert.deepEqual(at, { page: 'home', cover: false, focusInMain: true });
});

screen('6. before any password exists, Make a password opens Settings, Password from every page', skippedBook, async (s) => {
  const pages = await s.page.evaluate(() => Object.keys(PAGES));
  assert.ok(pages.length >= 6);
  for (const p of pages) {
    await s.page.evaluate((x) => {
      K.guard = null;
      K.stab = 'look';
      return go(x);
    }, p);
    await s.page.waitForTimeout(150);
    const btn = s.page.locator('.topbar button', { hasText: 'Make a password' });
    assert.equal(await btn.count(), 1, `the top bar has Make a password on ${p}`);
    await btn.click();
    await s.page.waitForSelector('.main input[placeholder="New password"]', { timeout: 4000 });
    const at = await s.page.evaluate(() => ({ page: K.page, tab: K.stab }));
    assert.deepEqual(at, { page: 'settings', tab: 'pass' }, `from ${p}`);
  }
  const st = await s.page.evaluate(() => api('status'));
  assert.equal(st.hasPassword, false, 'still no password: nothing was made by looking');
});
