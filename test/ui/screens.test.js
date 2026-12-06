// The screens, opened for real. Each test is named after the fix it guards (R01, A12, ...), so a
// failure says which change came undone. See harness.js for how the page is wired up.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { launch, screenBook, open, H } = require('./harness');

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

// A screen test: skipped when there is no browser, and the page is always closed afterwards.
const screen = (name, fn) =>
  test(name, async (tc) => {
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
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const daysFromNow = (n) => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

screen('every page opens, and nothing is thrown', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  for (const [name, param] of [
    ['home'],
    ['people'],
    ['crew'],
    ['cast'],
    ['person', t.personId],
    ['person', 'new'],
    ['places'],
    ['place', t.locationId],
    ['projects'],
    ['project', t.projectId],
    ['mkcs'],
    ['mkcr'],
    ['dupes'],
    ['backups'],
    ['settings', 'me'],
    ['settings', 'about'],
  ]) {
    await s.go(name, param);
    assert.equal(await s.page.locator('.main .empty', { hasText: 'Something went wrong' }).count(), 0, name + ' drew an error');
  }
  for (const tab of ['look', 'pc', 'io', 'maps', 'pass', 'lists', 'apps']) {
    await s.page.evaluate((k) => {
      K.stab = k;
      return go('settings');
    }, tab);
    await s.page.waitForTimeout(150);
    assert.equal(
      await s.page.locator('.main .empty', { hasText: 'Something went wrong' }).count(),
      0,
      'settings ' + tab + ' drew an error'
    );
  }
  assert.deepEqual(await s.errors(), []);
});

screen('R01 call sheet rows offer the People list again, with no stray picker', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('mkcs');
  await s.page.locator('.csleft .tab', { hasText: 'Crew' }).click();
  await s.page.waitForTimeout(300);
  const row = await s.page.evaluate(() => {
    const first = document.querySelector('.csbody .rrow');
    return {
      lists: [...first.querySelectorAll('input')].map((i) => i.getAttribute('list')),
      pickers: first.querySelectorAll('.pickbtn').length,
      options: document.querySelectorAll('#dlpeople option').length,
    };
  });
  assert.equal(row.lists[0], 'dlpeople', 'the Pick from People box is tied to the list of people');
  assert.equal(row.pickers, 0);
  assert.ok(row.options >= 1);
  await s.page.locator('.csleft .tab', { hasText: 'Scenes' }).click();
  await s.page.waitForTimeout(300);
  await s.page
    .locator('.csbody a, .csbody button', { hasText: /Add a scene/i })
    .first()
    .click();
  await s.page.waitForTimeout(200);
  assert.ok((await s.page.locator('.csbody .rrow .pickbtn').count()) >= 1, 'the Scenes tab keeps its real pickers');
  assert.deepEqual(await s.errors(), []);
});

// Opens the Pay tab of the seeded project with every group unfolded, so the pay boxes are on screen.
async function payTab(s, t) {
  await s.go('project', t.projectId);
  await s.page.locator('.tabs .tab', { hasText: 'Pay' }).click();
  await s.page.waitForTimeout(400);
  for (let pass = 0; pass < 3; pass++) {
    for (const sel of ['.tree .l1', '.tree .l2']) {
      const n = await s.page.locator(sel).count();
      for (let i = 0; i < n; i++) {
        if ((await s.page.locator(sel).nth(i).innerText()).startsWith('▸')) {
          await s.page.locator(sel).nth(i).click();
          await s.page.waitForTimeout(250);
        }
      }
    }
  }
}
const rates = async (t) =>
  (await t.api.projectCosts(t.projectId)).depts.flatMap((d) => d.jobs.flatMap((j) => j.people.map((x) => x.rate))).sort((a, b) => b - a);

screen('R02a looking at a pay box changes nothing', async (show) => {
  const t = await screenBook();
  const hid = t.D.q('SELECT id FROM history')[0].id;
  await t.api.historyUpdate(hid, { pay: { type: 'daily', amount: 650 } });
  const s = await show(t);
  await payTab(s, t);
  assert.equal(await s.page.locator('.payin').first().inputValue(), '$650.00');
  await s.page.locator('.payin').first().click();
  assert.equal(await s.page.locator('.payin').first().inputValue(), '$650', 'clicking in shows the number, ready to be typed over');
  await s.page.locator('.ptitle, h2').first().click(); // click out, nothing typed
  await s.page.waitForTimeout(1300);
  assert.equal(await s.page.locator('.payin').first().inputValue(), '$650.00');
  assert.deepEqual(await rates(t), [650]);
  assert.ok(!s.calls.slice(-6).includes('historyUpdate'), 'and nothing was saved');
});

screen('R02b typing in the next pay box is not cut off', async (show) => {
  const t = await screenBook();
  const id = (await t.api.personSave({ first: 'Ben', last: 'Ortiz', jobs: [{ dept: 'Electric', position: 'Gaffer' }] })).id;
  await t.api.historyAddMany({ personId: id, productionIds: [t.projectId], jobs: [{ dept: 'Electric', position: 'Gaffer' }] });
  const s = await show(t);
  await payTab(s, t);
  assert.equal(await s.page.locator('.payin').count(), 2);
  await s.page.locator('.payin').nth(0).click();
  await s.page.keyboard.type('500');
  await s.page.locator('.payin').nth(1).click(); // leaving the first box queues its save
  await s.page.keyboard.type('7');
  await s.page.waitForTimeout(1100); // the first save lands while the second box is in use
  await s.page.keyboard.type('5');
  assert.equal(await s.page.locator('.payin').nth(1).inputValue(), '$75');
  await s.page.locator('.ptitle, h2').first().click();
  await s.page.waitForTimeout(1600);
  assert.deepEqual(await rates(t), [500, 75]);
});

screen('R02c a pay box keeps what is typed when the PC is busy', async (show) => {
  const t = await screenBook();
  const hid = t.D.q('SELECT id FROM history')[0].id;
  await t.api.historyUpdate(hid, { pay: { type: 'daily', amount: 650 } });
  const id = (await t.api.personSave({ first: 'Ben', last: 'Ortiz', jobs: [{ dept: 'Electric', position: 'Gaffer' }] })).id;
  await t.api.historyAddMany({ personId: id, productionIds: [t.projectId], jobs: [{ dept: 'Electric', position: 'Gaffer' }] });
  const s = await show(t);
  await payTab(s, t);
  const shown = await s.page.evaluate(() => [...document.querySelectorAll('.payin')].map((e) => e.value));
  const full = shown.indexOf('$650.00'),
    empty = shown.indexOf('$0.00');
  assert.ok(full >= 0 && empty >= 0, 'one box holds a rate and one is empty: ' + shown);

  // A busy PC, imitated: a timer that should run at once runs late, while keys keep arriving
  // 100 ms apart. The first such timer runs 50 ms late and the rest 300 ms late, which is the
  // order that once made a late "select the number" land between two keys and swallow one.
  await s.page.evaluate(() => {
    const real = window.setTimeout;
    let n = 0;
    window.setTimeout = (fn, ms, ...a) => real(fn, ms || (n++ ? 300 : 50), ...a);
  });
  await s.page.locator('.payin').nth(empty).click();
  await s.page.keyboard.type('500', { delay: 100 });
  assert.equal(await s.page.locator('.payin').nth(empty).inputValue(), '$500', 'every key that was typed is there');

  // Typing straight after the click replaces the old number, late timers or not.
  await s.page.evaluate(() => {
    const slow = window.setTimeout;
    window.setTimeout = (fn, ms, ...a) => slow(fn, ms || 150, ...a);
  });
  await s.page.locator('.payin').nth(full).click();
  await s.page.keyboard.type('42', { delay: 100 });
  assert.equal(await s.page.locator('.payin').nth(full).inputValue(), '$42', 'the old 650 is replaced, not mixed in');

  // A second click in a box that is already in use puts the caret down as usual.
  await s.page.locator('.payin').nth(full).click();
  const sel = await s.page.evaluate((k) => {
    const e = document.querySelectorAll('.payin')[k];
    return [e.selectionStart, e.selectionEnd];
  }, full);
  assert.equal(sel[0], sel[1], 'no selection: the click placed the caret');

  await s.page.locator('.ptitle, h2').first().click();
  await s.page.waitForFunction(() => !document.activeElement || !document.activeElement.matches('.payin'));
  await s.page.waitForTimeout(2200);
  assert.deepEqual(await rates(t), [500, 42]);
});

screen('R03 Ctrl+Z only ever undoes', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  const people = async () => (await t.api.peopleAll()).length;
  await s.page.evaluate((id) => api('peopleBulk', [id], 'delete'), t.personId);
  await s.page.waitForTimeout(500);
  assert.equal(await people(), 0);
  await s.key('z', { ctrlKey: true });
  await s.page.waitForTimeout(700);
  assert.equal(await people(), 1, 'Ctrl+Z brought the person back');
  s.calls.length = 0;
  await s.key('z', { ctrlKey: true });
  await s.page.waitForTimeout(700);
  assert.equal(await people(), 1, 'a second Ctrl+Z does not put the delete back');
  assert.ok(!s.calls.includes('redoDo'));
  await s.key('z', { ctrlKey: true, shiftKey: true });
  await s.page.waitForTimeout(700);
  assert.equal(await people(), 0, 'Ctrl+Shift+Z is the one that redoes');

  await s.go('people');
  await s.page.evaluate(() => toast('It has been a week since your last backup.', 10000, { label: 'Back up', run: () => go('backups') }));
  await s.key('z', { ctrlKey: true });
  await s.page.waitForTimeout(400);
  assert.equal(await s.page.evaluate(() => K.page), 'people', 'a toast button that is not Undo is not what Ctrl+Z presses');
});

screen('R04 a page gets the argument it was opened with', async (show) => {
  const t = await screenBook();
  const other = (await t.api.projectSave({ name: 'Second Film' })).id;
  await t.api.dayAdd(t.projectId, daysFromNow(2), 'Typed');
  const s = await show(t);
  await s.page.evaluate(() => {
    K.stab = 'look';
  });
  await s.go('settings', 'about');
  assert.equal(await s.page.locator('.tabs .tab.on').innerText(), 'About');
  await s.page.evaluate(() => {
    K.stab = 'look';
    window.__ev('about');
  }); // Help > About, as main.js sends it
  await s.page.waitForTimeout(400);
  assert.equal(await s.page.locator('.tabs .tab.on').innerText(), 'About');

  // Another project was used last on Create Call Sheet. Home's card must still open its own.
  await s.page.evaluate((p) => localStorage.setItem('mk_proj_mkcs', p), other);
  await s.go('home');
  assert.equal(await s.page.locator('.hcard.next .nproj').innerText(), 'Night Train');
  await s.page.locator('.hcard.next a.more').click();
  await s.page.waitForSelector('.mkhead');
  await s.page.waitForTimeout(300);
  assert.equal(await s.page.locator('.mkhead .bigpick .bp-v').first().innerText(), 'Night Train');
  assert.equal(
    await s.page.evaluate((p) => localStorage.getItem('cs_date_' + p), t.projectId),
    daysFromNow(2),
    'and on the day the card showed'
  );
});

screen('R05 Home tells the truth about backups, and greets the owner of the book', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('home');
  const card = () => s.page.locator('.hcard', { hasText: /safe and sound/i }).innerText();
  assert.match(await card(), /No backup yet/);
  assert.match(await s.page.locator('.hhead h1').innerText(), /^Good (morning|afternoon|evening)$/, 'no name on file, so none is used');

  H.withBackupDir(t);
  assert.equal((await t.api.backupNow()).ok, true);
  await t.api.profileSave({ first: 'Sam', last: 'Lee' });
  await s.go('home');
  assert.match(await card(), /Your book is backed up/);
  assert.match(await s.page.locator('.hhead h1').innerText(), /, Sam$/);
});

screen('R06 no email goes out without its call sheet, and profile changes are not dropped', async (show) => {
  const nm = require('nodemailer');
  const real = nm.createTransport;
  const sent = [];
  nm.createTransport = () => ({
    sendMail: async (m) => {
      sent.push(m);
      return { accepted: m.to };
    },
    verify: async () => true,
    close() {},
  });
  try {
    const t = await screenBook({
      pdf: async () => {
        throw new Error('printToPDF failed');
      },
    });
    const person = await t.api.personGet(t.personId);
    await t.api.personSave({ ...person, email: 'ava@example.com' }, person.change_no);
    t.core.state.platform.safe = { encrypt: (x) => Buffer.from('enc:' + x), decrypt: (b) => String(b).slice(4) };
    await t.api.profileSave({
      email: 'me@example.com',
      first: 'Sam',
      last: 'Lee',
      smtp: { provider: 'gmail', user: 'me@example.com', pass: 'app-pass-1234' },
    });
    const s = await show(t);
    await s.go('mkcs');
    await s.page.locator('.mkhead button', { hasText: 'Send' }).click();
    await s.page.waitForSelector('.sdwrap');
    await s.page.waitForTimeout(400);
    await s.page.locator('input[name=sdhow]').nth(1).check(); // send it now, from my own email
    await s.page.locator('.sd-foot button.go', { hasText: 'Send' }).click();
    await s.page.waitForTimeout(1500);
    assert.match(await s.page.locator('.sd-msg').innerText(), /could not be made, so nothing was sent/);
    assert.equal(sent.length, 0);
    assert.ok(!(await s.toasts()).some((x) => /^Sent to/.test(x)));
    await s.page.keyboard.press('Escape');

    // Two changes to the mail server inside the 300 ms the save waits: both must be kept.
    await s.page.evaluate(() => {
      K.stab = 'me';
      K.pfsub = 3;
      return go('settings');
    });
    await s.page.waitForSelector('.pfpane select');
    await s.page.locator('.pfpane select').selectOption('other');
    await s.page.locator('input[placeholder^="Mail server"]').fill('smtp.example.org');
    await s.page.waitForTimeout(800);
    const smtp = (await t.api.profileGet()).smtp;
    assert.equal(smtp.provider, 'other');
    assert.equal(smtp.host, 'smtp.example.org');
  } finally {
    nm.createTransport = real;
  }
});

screen('R07 starred export, the people count, and one eye per password box', async (show) => {
  const t = await screenBook();
  for (const [f, l] of [
    ['Ben', 'Ortiz'],
    ['Cara', 'Lind'],
    ['Dev', 'Shah'],
  ]) {
    const id = (await t.api.personSave({ first: f, last: l, jobs: [{ dept: 'Camera', position: 'Camera operator' }] })).id;
    await t.api.historyAddMany({ personId: id, productionIds: [t.projectId], jobs: [{ dept: 'Camera', position: 'Camera operator' }] });
  }
  const s = await show(t);
  await s.go('people');
  await s.page.locator('.stc').first().click();
  await s.page.waitForTimeout(300);
  assert.equal((await t.api.prefGet('stars')).length, 1);
  await s.page.evaluate(() => {
    K.stab = 'io';
    return go('settings');
  });
  await s.page.waitForTimeout(300);
  await s.page.locator('.chips .c', { hasText: 'Starred only' }).click();
  await s.page.waitForTimeout(400);
  assert.match(await s.page.locator('.btns .hint').first().innerText(), /^1 row will go out/);

  await s.go('project', t.projectId);
  assert.match((await s.page.locator('.tstats').innerText()).replace(/\s+/g, ' '), /4 people/);

  await t.api.lockNow(true);
  const locked = await show(t);
  await locked.page.waitForSelector('.unlock input');
  assert.equal(await locked.page.locator('.unlock .pweye, .unlock .eyeb').count(), 1);
});

screen('R09 listeners are taken off again', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('project', t.projectId);
  await s.page.waitForSelector('.cal .cd[data-d]');
  for (let i = 0; i < 5; i++) {
    await s.page.locator('.tabs .tab', { hasText: 'People' }).click();
    await s.page.waitForTimeout(120);
    await s.page.locator('.tabs .tab', { hasText: 'Days' }).click();
    await s.page.waitForTimeout(160);
  }
  for (let i = 0; i < 3; i++) {
    await s.page.locator('input[aria-label="Type a date"]').fill('2027-03-0' + (i + 1));
    await s.page.keyboard.press('Enter');
    await s.page.waitForTimeout(300);
  }
  assert.equal((await t.api.projectGet(t.projectId)).dayRows.length, 4, 'the three days were added');
  assert.equal(await s.listeners('doc:mouseup'), 0, 'no mouse-up listener waits when nothing is being dragged');
  // A drag still works: press on one day, let go, and the day is added or removed.
  await s.page.locator('.cal .cd[data-d]').nth(14).dispatchEvent('mousedown');
  assert.equal(await s.listeners('doc:mouseup'), 1, 'one while a drag is in progress');
  await s.page.evaluate(() => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
  await s.page.waitForTimeout(400);
  assert.equal(await s.listeners('doc:mouseup'), 0);
  await s.go('people');
  assert.equal(await s.listeners('doc:mouseup'), 0);

  const before = await s.listeners('doc:keydown');
  for (let i = 0; i < 5; i++) {
    await s.page.evaluate(() => shortcutsSheet());
    await s.page.waitForTimeout(60);
    await s.page.locator('.shade a.lnk', { hasText: 'Close' }).click();
    await s.page.waitForTimeout(60);
  }
  assert.equal(await s.page.locator('.shade').count(), 0);
  assert.equal(await s.listeners('doc:keydown'), before, 'a dialog closed by its Close link takes its key listener with it');
});

screen('R10 Enter cannot submit twice, and keys do not act underneath a dialog', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => shortcutsSheet());
  await s.page.waitForSelector('.shade');
  await s.key('?');
  await s.page.waitForTimeout(200);
  assert.equal(await s.page.locator('.shade').count(), 1, '"?" does not stack a second dialog');
  const under = await s.page.evaluate(() => K.page); // the page showing under the dialog
  await s.key('n', { ctrlKey: true });
  await s.page.waitForTimeout(200);
  assert.equal(await s.page.evaluate(() => K.page), under, 'Ctrl+N does not navigate the page under the dialog');

  await t.api.lockNow(true);
  const locked = await show(t);
  await locked.page.waitForSelector('.unlock input[type=password]');
  await locked.page.locator('.unlock input[type=password]').fill('not the password');
  locked.calls.length = 0;
  await locked.page.evaluate(() => {
    const i = document.querySelector('.unlock input');
    for (let n = 0; n < 8; n++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await locked.page.waitForFunction(() => document.querySelector('.err') && document.querySelector('.err').textContent, null, {
    timeout: 60000,
  });
  await locked.page.waitForTimeout(500);
  assert.equal(locked.calls.filter((n) => n === 'unlock').length, 1);
});

screen('R11 three places that asked for far more than they needed', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  // The side bar asks for three numbers, not for everyone in the book.
  assert.ok(s.calls.includes('navCounts'), 'the side bar got its numbers when the app opened');
  s.calls.length = 0;
  await t.api.personSave({ first: 'Ben', last: 'Ortiz' }); // the numbers are now out of date
  for (const name of ['home', 'projects']) await s.go(name);
  await s.page.evaluate(() => {
    K.stab = 'look';
    return go('settings');
  });
  await s.page.waitForTimeout(400);
  assert.ok(!s.calls.includes('peopleAll'), 'no page here needs the whole people list, and the side bar no longer asks for it');

  s.calls.length = 0;
  await s.page.locator('input[placeholder="Search settings"]').click();
  await s.page.keyboard.type('backup', { delay: 30 });
  await s.page.waitForTimeout(700);
  assert.ok(s.calls.filter((n) => n === 'peopleAll').length <= 1, 'the tabs are built once, not once per letter');
  assert.ok((await s.page.locator('.page .scroll button', { hasText: 'Open Backups' }).count()) >= 1);
  await s.page.locator('.page .scroll button', { hasText: 'Open Backups' }).first().click();
  await s.page.waitForTimeout(400);
  assert.equal(await s.page.locator('.tabs .tab.on').innerText(), 'Backups');

  await s.go('mkcs');
  await s.page.locator('.csleft .tab', { hasText: 'Notes' }).click();
  await s.page.waitForTimeout(600);
  s.calls.length = 0;
  await s.page.locator('.csbody textarea').click();
  await s.page.keyboard.type('Lunch at one', { delay: 25 });
  await s.page.waitForTimeout(900);
  const draws = s.calls.filter((n) => n === 'csHtml').length;
  assert.ok(draws >= 1 && draws <= 3, 'the paper is redrawn after typing stops, not on each of 12 letters (it was ' + draws + ')');
  assert.match(await s.page.evaluate(() => document.querySelector('.sheetframe').contentDocument.body.innerText), /Lunch at one/);
});

screen('R13 a failure is never reported as a success', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('project', t.projectId);
  await s.page.locator('.tabs .tab', { hasText: 'People' }).click();
  await s.page.waitForSelector('.cellin');
  t.api.historyUpdate = async () => {
    throw new TypeError("Cannot read properties of undefined (reading 'x')");
  };
  await s.page.locator('.cellin').first().fill('Engineer');
  await s.page.keyboard.press('Tab');
  await s.page.waitForTimeout(600);
  const said = await s.toasts();
  assert.ok(!said.includes('Saved.'), 'it does not claim to have saved');
  assert.equal(said.filter((x) => /Something went wrong inside Komanda/.test(x)).length, 1, 'it says so once, in plain words');
  assert.ok(!said.some((x) => /Cannot read properties/.test(x)), 'and not in JavaScript');
  assert.ok(
    s.log.some((line) => /^api historyUpdate: TypeError/.test(line)),
    'the real error is in the log'
  );
});

screen('R14 what can be clicked can be reached and pressed from the keyboard', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => shortcutsSheet());
  const close = s.page.locator('.shade a.lnk', { hasText: 'Close' });
  assert.equal(await close.getAttribute('tabindex'), '0');
  assert.equal(await close.getAttribute('role'), 'button');
  await close.focus();
  await s.page.keyboard.press('Enter');
  await s.page.waitForTimeout(150);
  assert.equal(await s.page.locator('.shade').count(), 0, 'Enter on a focused link-button presses it');

  await s.go('people');
  const row = s.page.locator('.r[data-id="' + t.personId + '"]');
  assert.equal(await row.getAttribute('tabindex'), '0');
  await row.focus();
  await s.page.keyboard.press('Enter');
  await s.page.waitForTimeout(500);
  assert.equal(await s.page.evaluate(() => K.page), 'person', 'Enter on a focused row opens it');
});

screen("R15 small things kept in the browser's storage", async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    for (const k of ['draft_person_new', 'recent_q_people', 'last_people_people', 'mk_proj_mkcs', 'cs_date_abc'])
      localStorage.setItem(k, 'x');
    localStorage.setItem('density', 'compact');
    localStorage.setItem('cs_opts', '[1,2]');
  });
  await s.go('mkcs');
  assert.equal(
    await s.page.locator('.main .empty', { hasText: 'Something went wrong' }).count(),
    0,
    'a damaged cs_opts does not break the page'
  );

  let found = false;
  for (const tab of ['look', 'pc', 'io', 'pass', 'lists', 'apps', 'about', 'me', 'maps']) {
    await s.page.evaluate((k) => {
      K.stab = k;
      return go('settings');
    }, tab);
    await s.page.waitForTimeout(200);
    if (await s.page.locator('button', { hasText: 'Erase everything' }).count()) {
      found = true;
      break;
    }
  }
  assert.ok(found, 'the Erase everything button is on one of the Settings tabs');
  await s.page.locator('button', { hasText: 'Erase everything' }).click();
  await s.page.locator('.shade input').fill('ERASE');
  await s.page.keyboard.press('Enter');
  await s.page.waitForTimeout(1200);
  assert.equal((await t.api.peopleAll()).length, 0);
  const left = await s.page.evaluate(() => Object.keys(localStorage));
  for (const k of ['draft_person_new', 'recent_q_people', 'mk_proj_mkcs', 'cs_date_abc']) assert.ok(!left.includes(k), k + ' is gone');
  // The People page opens straight after and remembers its own (now empty) filter again.
  assert.notEqual(await s.page.evaluate(() => localStorage.getItem('last_people_people')), 'x');
  assert.ok(left.includes('density'), 'a look-and-layout setting is not part of the book and stays');
});

screen('R16 Google points are drawn only on the Google map, and About says what goes out', async (show) => {
  const hall = { lat: 41.4086, lon: -75.6621, exact: true, source: 'google', placeId: 'PID-hall' };
  // The map service is unreachable (the built-in OpenStreetMap map is in use) but still answers lookups with Google points.
  const t = await screenBook({ geocode: async () => hall });
  await t.api.locationSave({ name: 'Scranton City Hall', address: '340 N Washington Ave', city: 'Scranton', state: 'PA', zip: '18503' });
  await t.api.locationSave({ name: 'Nay Aug Park', address: '500 Arthur Ave', city: 'Scranton', state: 'PA', zip: '18510' });
  await t.api.geoSave('340 N Washington Ave, Scranton, PA 18503', hall);
  await t.api.geoSave('500 Arthur Ave, Scranton, PA 18510', { lat: 41.4022, lon: -75.6397, exact: true });
  const s = await show(t);
  await s.go('places');
  await s.page.waitForTimeout(3600); // the background look-ups have run
  assert.deepEqual(await s.page.evaluate(() => [...document.querySelectorAll('.mappin')].map((p) => p.title)), ['Nay Aug Park']);

  await s.page.locator('.plist .r', { hasText: 'Scranton City Hall' }).click();
  await s.page.locator('.mdet button', { hasText: 'Directions' }).click();
  await s.page.waitForTimeout(200);
  assert.equal(t.opened.at(-1), 'https://www.google.com/maps/search/?api=1&query=41.4086,-75.6621');
  await s.page.locator('.plist .r', { hasText: 'Nay Aug Park' }).click();
  await s.page.locator('.mdet button', { hasText: 'Directions' }).click();
  await s.page.waitForTimeout(200);
  assert.match(t.opened.at(-1), /^https:\/\/www\.openstreetmap\.org\//);

  await s.go('settings', 'about');
  const about = await s.page.locator('.page .scroll').innerText();
  assert.ok(!/Each is a button you press/.test(about));
  assert.match(about, /looked up on the internet for you/);
});

screen('A12 a stored signature cannot re-point the page, and keeps its formatting', async (show) => {
  const t = await screenBook();
  await t.api.profileSave({
    sigs: [
      {
        id: 's1',
        name: 'Mine',
        html: 'Thanks<base href="https://example.invalid/x/"><img src=x onerror="window.__ran=1"><script>window.__ran=2</script>',
      },
    ],
    sigId: 's1',
  });
  const s = await show(t);
  const own = await s.page.evaluate(() => document.baseURI);
  await s.page.evaluate(() => {
    K.stab = 'me';
    K.pfsub = 2;
    return go('settings');
  });
  await s.page.waitForSelector('.rt-area');
  await s.page.waitForTimeout(400);
  assert.equal(await s.page.evaluate(() => document.baseURI), own);
  assert.equal(await s.page.evaluate(() => window.__ran || 0), 0);
  await s.page.evaluate(() => donateBox());
  await s.page.waitForTimeout(300);
  for (const src of await s.page.evaluate(() => [...document.querySelectorAll('.dway img')].map((i) => i.src)))
    assert.match(src, /^file:.*\/renderer\/img\//);

  const kept = await s.page.evaluate(() =>
    cleanHtml(
      '<b>bold</b><font color="#ff0000">red</font><div style="text-align:center;position:fixed">mid</div><ul><li>one</li></ul><a href="https://example.com/x" onclick="x()">link</a><a href="javascript:alert(1)">bad</a><img class="sigpic" src="data:image/png;base64,AAAA"><img class="evil" src="data:image/png;base64,BBBB"><iframe src="https://example.com"></iframe><!-- note -->'
    )
  );
  for (const piece of [
    '<b>bold</b>',
    'color="#ff0000"',
    'text-align: center',
    '<li>one</li>',
    'href="https://example.com/x"',
    'class="sigpic"',
    'src="data:image/png;base64,AAAA"',
  ])
    assert.ok(kept.includes(piece), piece + ' is kept: ' + kept);
  for (const piece of ['onclick', 'javascript:', 'position', 'iframe', 'evil', 'note'])
    assert.ok(!kept.includes(piece), piece + ' is removed: ' + kept);
});

screen('A13 the Google map frame: one listener, and messages only to and from its own page', async (show) => {
  const t = await screenBook();
  const MAP = 'https://maps.komanda.test';
  const standIn = `<!doctype html><script>
    window.got = [];
    addEventListener('message', (e) => { window.got.push({ origin: e.origin, type: e.data && e.data.type, pins: e.data && e.data.pins }); });
    parent.postMessage({ source: 'komanda-map', type: 'ready' }, '*');
  </script>`;
  const s = await show(t, { route: (ctx) => ctx.route(MAP + '/map.html', (r) => r.fulfill({ contentType: 'text/html', body: standIn })) });
  const before = await s.listeners('win:message');
  await s.page.evaluate(() => {
    for (let i = 0; i < 3; i++) googleMap({ mapUrl: 'about:blank', origin: 'null' });
  });
  assert.equal(await s.listeners('win:message'), before, 'a map that is made adds no listener of its own');
  assert.equal(before, 1);

  await s.page.evaluate((origin) => {
    window.__picked = [];
    const m = googleMap({
      pins: [{ id: 'hall', lat: 41.4086, lon: -75.6621, label: 'Scranton City Hall' }],
      mapUrl: origin + '/map.html',
      origin,
      onPick: (id) => window.__picked.push(id),
    });
    m.style.height = '200px';
    document.body.append(m);
  }, MAP);
  const frame = await (async () => {
    for (let i = 0; i < 40; i++) {
      const f = s.page.frames().find((x) => x.url().startsWith(MAP));
      if (f) return f;
      await s.page.waitForTimeout(100);
    }
    return null;
  })();
  assert.ok(frame, 'the stand-in map page loaded in the frame');
  await s.page.waitForTimeout(400);
  const got = await frame.evaluate(() => window.got);
  assert.ok(
    got.some((m) => m.type === 'pins' && m.pins[0].id === 'hall'),
    'the pins reached the map page'
  );

  await frame.evaluate(() => parent.postMessage({ source: 'komanda-map', type: 'pick', id: 'hall' }, '*'));
  await s.page.evaluate(() => window.postMessage({ source: 'komanda-map', type: 'pick', id: 'forged' }, '*'));
  await s.page.waitForTimeout(300);
  assert.deepEqual(await s.page.evaluate(() => window.__picked), ['hall'], 'a pick is taken from the map page and from nobody else');
});

screen('A14 a settings file can only set settings', async (show) => {
  const t = await screenBook();
  const file = path.join(t.dir, 'settings.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      app: 'komanda',
      v: 1,
      theme: 'dark',
      zoom: 9,
      local: { draft_person_new: 'x', density: 'compact', cols2_people: '{"order":"not a list"}', time_fmt: { not: 'text' } },
    })
  );
  let zoomed = 0;
  t.ui.pickFile = async () => file;
  t.ui.zoomSet = () => {
    zoomed++;
  };
  const s = await show(t);
  let found = false;
  for (const tab of ['look', 'pc', 'io', 'about']) {
    await s.page.evaluate((k) => {
      K.stab = k;
      return go('settings');
    }, tab);
    await s.page.waitForTimeout(200);
    if (await s.page.locator('button', { hasText: 'Load settings from a file' }).count()) {
      found = true;
      break;
    }
  }
  assert.ok(found);
  await s.page.locator('button', { hasText: 'Load settings from a file' }).click();
  await s.page.waitForTimeout(600);
  const ls = await s.page.evaluate(() => ({
    draft: localStorage.getItem('draft_person_new'),
    density: localStorage.getItem('density'),
    fmt: localStorage.getItem('time_fmt'),
  }));
  assert.deepEqual(ls, { draft: null, density: 'compact', fmt: null });
  assert.equal((await t.api.status()).theme, 'dark');
  assert.equal(zoomed, 0, 'a zoom of 9 is not a zoom');
  await s.go('people');
  assert.equal(
    await s.page.locator('.r[data-id="' + t.personId + '"]').count(),
    1,
    'a damaged column setting does not break the People page'
  );
  assert.deepEqual(await s.errors(), []);
});

screen('R17 Create Credits lets go of what it was holding', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.page.evaluate(() => {
    window.__watch = { started: 0, stopped: 0 };
    const observe = ResizeObserver.prototype.observe,
      disconnect = ResizeObserver.prototype.disconnect;
    ResizeObserver.prototype.observe = function (...a) {
      window.__watch.started++;
      return observe.apply(this, a);
    };
    ResizeObserver.prototype.disconnect = function () {
      window.__watch.stopped++;
      return disconnect.call(this);
    };
  });
  await s.go('mkcr');
  await s.page.waitForTimeout(300);
  const started = await s.page.evaluate(() => window.__watch.started);
  assert.ok(started >= 2, 'the page watches the size of its splitter and of its stage');

  // A second colour popup closes the first properly, listeners and all.
  await s.page.evaluate(() => document.querySelector('.cpbtn').click());
  await s.page.waitForTimeout(100);
  const withOne = await s.listeners('win:mousemove');
  await s.page.evaluate(() => document.querySelector('.cpbtn').click());
  await s.page.waitForTimeout(100);
  assert.equal(await s.page.locator('.cpop').count(), 1);
  assert.equal(await s.listeners('win:mousemove'), withOne);
  await s.page.keyboard.press('Escape');
  assert.equal(await s.page.locator('.cpop').count(), 0);

  await s.go('people');
  await s.page.waitForTimeout(500);
  assert.equal(await s.page.evaluate(() => window.__watch.stopped), started, 'every size watcher stopped once its page was gone');
});

screen('R08 a city keeps its accent as it is typed', async (show) => {
  const t = await screenBook();
  const s = await show(t);
  await s.go('place', 'new');
  const city = s.page.locator('.f:has(label:text-is("City")) input');
  await city.click();
  await s.page.keyboard.type('Montréal');
  assert.equal(await city.inputValue(), 'Montréal');
  await city.fill('');
  await s.page.keyboard.type('São Paulo 29!');
  assert.equal(
    await city.inputValue(),
    'São Paulo 29',
    'letters of any alphabet and digits stay, punctuation that is not part of a name goes'
  );
});
