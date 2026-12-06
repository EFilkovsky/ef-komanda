// The whole app, started for real: Electron, the window, the bridge between page and app, the
// database module, every page, and the two things only Electron can do (writing a file the page
// asked for, and making a PDF in a hidden window). No other test starts Electron, so this is the
// one that says whether the app still runs after Electron or the database module is updated.
//
//   npm run test:app                       the app in this folder (Electron's own program is
//                                          fetched the first time)
//   xvfb-run -a npm run test:app           the same on Linux without a screen
//   KOMANDA_EXE=<path> npm run test:app    a packaged copy, for example
//                                          dist/win-unpacked/EF Komanda.exe
//
// The app runs on its own empty book and its own settings folder, both in a temporary place, so
// a real book is never touched and the installed app may be open at the same time. Nothing goes
// out to the internet: no page can find an address there, and whatever the app itself tries to
// fetch is refused and written down. That list is also how the test knows that the app asks
// for nothing but its map and weather services.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PACKAGED = process.env.KOMANDA_EXE ? path.resolve(process.env.KOMANDA_EXE) : '';
const DAY = '2026-12-14';

// Why the test cannot run here, or '' when it can.
function whyNot() {
  try {
    require.resolve('playwright');
  } catch {
    return 'Playwright is not installed (npm ci installs it).';
  }
  if (!PACKAGED) {
    let major = 0;
    try {
      major = Number(String(require('better-sqlite3/package.json').version).split('.')[0]);
    } catch {
      /* not installed, or a stand-in is in its place */
    }
    if (!(major >= 13))
      return 'It needs version 13 or later of the database module: an older one, as npm installs it for Node, does not load in Electron.';
  }
  if (process.platform === 'linux' && !process.env.DISPLAY) return 'There is no screen. Run it as: xvfb-run -a npm run test:app';
  return '';
}

// Windows may hand out the short form of a folder name (RUNNER~1) in one place and the long form
// in another, so two paths are compared by what they really are.
const real = (p) => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
};
const inside = (p, dir) => {
  const a = real(p).toLowerCase();
  const b = real(dir).toLowerCase();
  return a === b || a.startsWith(b + path.sep);
};

test('the app starts, every page opens, and files and PDFs are written', { timeout: 300000 }, async (t) => {
  const why = whyNot();
  if (why) {
    if (process.env.CI) throw new Error('The start-up test cannot run: ' + why);
    t.skip(why);
    return;
  }
  if (PACKAGED) assert.ok(fs.existsSync(PACKAGED), 'KOMANDA_EXE is not there: ' + PACKAGED);
  const { _electron: electron } = require('playwright');

  const tmp = fs.mkdtempSync(path.join(real(os.tmpdir()), 'komanda-start-'));
  const dirs = { book: path.join(tmp, 'book'), user: path.join(tmp, 'user'), saved: path.join(tmp, 'saved') };
  for (const d of Object.values(dirs)) fs.mkdirSync(d);
  const env = { ...process.env, EF_TOOLS_DIR: dirs.book, EF_TEST_SAVEDIR: dirs.saved, EF_NO_UPDATE: '1' };
  delete env.NODE_OPTIONS; // a shell may have set options here that Electron refuses
  const args = [
    ...(PACKAGED ? [] : [ROOT]),
    '--user-data-dir=' + dirs.user,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', // no page can find an address on the internet
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []), // Chromium's own sandbox needs rights a CI container does not give
  ];
  // In plain Node, require('electron') answers with the path of Electron's program, and fetches it first if it is missing.
  const app = await electron
    .launch({ executablePath: PACKAGED || require('electron'), args, cwd: ROOT, env, timeout: 90000 })
    .catch((e) => {
      // An app that cannot open its book, or whose database module is missing, stops at an error
      // box before it answers anyone. From here that looks like an app that never starts.
      throw new Error('The app did not start. If it stopped at an error box, this is what that looks like from here.\n' + e.message);
    });
  const problems = [];
  const asked = [];
  let log = '';
  try {
    let win = null;
    for (const t0 = Date.now(); !win && Date.now() - t0 < 60000;) {
      win = app.windows().find((w) => /renderer[\\/]index\.html/.test(w.url())) || null;
      if (!win) await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(win, 'the main window never appeared');
    win.on('pageerror', (e) => problems.push('page error: ' + e.message));
    win.on('console', (m) => {
      if (m.type() === 'error') problems.push('console: ' + m.text());
    });
    win.on('request', (r) => {
      if (/^https?:/i.test(r.url())) asked.push(r.url());
    });
    await win.waitForSelector('.side, .unlock, .center', { timeout: 30000 });

    // What Electron itself says about the window. From here on, nothing the app tries to fetch
    // leaves the machine, and every try is kept in a list.
    const facts = await app.evaluate(({ app: a, BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => /index\.html/.test(x.webContents.getURL()));
      const p = w.webContents.getLastWebPreferences();
      globalThis.__fetched = [];
      globalThis.fetch = (u) => {
        globalThis.__fetched.push(String((u && u.url) || u));
        return Promise.reject(new Error('The start-up test lets nothing out.'));
      };
      return {
        electron: process.versions.electron,
        packaged: a.isPackaged,
        version: a.getVersion(),
        userData: a.getPath('userData'),
        sandbox: p.sandbox,
        contextIsolation: p.contextIsolation,
        nodeIntegration: p.nodeIntegration,
      };
    });
    t.diagnostic('Electron ' + facts.electron + (facts.packaged ? ', the packaged app' : ', the app in this folder'));
    assert.strictEqual(facts.packaged, !!PACKAGED);
    // Undo and Redo in the Edit menu are the app's own items, sent to the page, not the built-in
    // ones that only undo typing.
    const edit = await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()
        .items.find((i) => /Edit/.test(i.label))
        .submenu.items.slice(0, 2)
        .map((i) => [i.label, i.role || '', i.accelerator || ''])
    );
    assert.deepStrictEqual(edit, [
      ['&Undo', '', 'CmdOrCtrl+Z'],
      ['&Redo', '', 'CmdOrCtrl+Y'],
    ]);
    assert.strictEqual(facts.version, require(path.join(ROOT, 'package.json')).version);
    assert.ok(inside(facts.userData, dirs.user), 'the settings folder is not the test one: ' + facts.userData);
    assert.deepStrictEqual(
      { sandbox: facts.sandbox, contextIsolation: facts.contextIsolation, nodeIntegration: facts.nodeIntegration },
      { sandbox: true, contextIsolation: true, nodeIntegration: false }
    );
    assert.strictEqual(await win.evaluate(() => typeof require + ' ' + typeof process), 'undefined undefined', 'the page can reach Node');
    assert.strictEqual(await win.evaluate(() => Object.keys(window.komanda).sort().join()), 'call,dragOut,on,pathFor');

    // Every call goes the real way: page, preload.js, main.js, src/dispatch.js, src/api.js, the database.
    const call = async (name, ...a) => {
      const r = await win.evaluate(([n, list]) => window.komanda.call(n, ...list), [name, a]);
      assert.ok(!(r && r.thrown), name + ' failed inside the app: ' + (r && r.error));
      return r;
    };
    const go = async (name, param) => {
      await win.evaluate(([n, p]) => go(n, p), [name, param]);
      await win.waitForTimeout(300);
      assert.strictEqual(await win.locator('.main .empty', { hasText: 'Something went wrong' }).count(), 0, name + ' drew an error');
    };

    // Before anything is written: this must be a new book, and it must be the one in the test folder.
    const before = await call('status');
    assert.ok(inside(before.file, dirs.book), 'the app opened a book outside the test folder: ' + before.file);
    assert.strictEqual(before.setupDone, false, 'the book in the test folder is not new');
    assert.deepStrictEqual(await call('skipPassword'), { ok: true });
    await win.reload();
    await win.waitForSelector('.side', { timeout: 30000 });

    // A small book. Its one place is a real public one, by name only.
    const projectId = (await call('projectSave', { name: 'Harbor Lights' })).id;
    await call('dayAdd', projectId, DAY, 'Typed');
    const jobs = [{ dept: 'Electric', position: 'Gaffer' }];
    const personId = (await call('personSave', { first: 'Sample', last: 'Gaffer', jobs })).id;
    await call('historyAddMany', { personId, productionIds: [projectId], jobs });
    const placeId = (await call('locationSave', { name: 'Grand Central Terminal' })).id;
    await call('projectPlaceAdd', projectId, placeId, 1);
    assert.ok(projectId && personId && placeId, 'saving did not give ids back');
    assert.strictEqual((await call('peopleAll')).length, 1);

    const pages = [
      ['home'],
      ['people'],
      ['crew'],
      ['cast'],
      ['person', personId],
      ['person', 'new'],
      ['places'],
      ['place', placeId],
      ['projects'],
    ];
    pages.push(['project', projectId], ['mkcs'], ['mkcr'], ['dupes'], ['backups'], ['settings', 'me'], ['settings', 'about']);
    for (const [name, param] of pages) await go(name, param);
    await go('people');
    assert.match(
      await win.evaluate(() => document.querySelector('.main').innerText),
      /Gaffer/,
      'the saved person is not on the People page'
    );
    await go('project', projectId);
    assert.match(await win.evaluate(() => document.querySelector('.main').innerText), /Harbor Lights/);

    // What the app is built to ask the internet for: its own map service, and the free map,
    // hospital and weather services behind the maps and the call sheet. Anything else that the
    // app or a page asked for on the way through the pages fails the test.
    const known = ['nominatim.openstreetmap.org', 'photon.komoot.io', 'tile.openstreetmap.org', 'overpass-api.de', 'api.open-meteo.com'];
    const own = (await call('mapStatus')).effective;
    if (own) known.push(new URL(own).hostname);
    await win.waitForTimeout(1000);
    const fetched = await app.evaluate(() => globalThis.__fetched);
    const strangers = [...fetched, ...asked].filter((u) => !known.includes(new URL(u).hostname));
    assert.deepStrictEqual(strangers, [], 'something other than the map and weather services was asked for');

    // Files written through the app, and PDFs made in a hidden window. A packaged app always
    // asks where to save, and a test cannot answer a Windows dialog, so this part needs the app from this folder.
    if (!PACKAGED) {
      const looks = { csv: /Gaffer/, xlsx: /^PK/, vcard: /^BEGIN:VCARD[\s\S]*Gaffer/, pdf: /^%PDF-/ };
      for (const fmt of Object.keys(looks)) {
        const r = await call('exportFile', 'people', fmt);
        assert.ok(r && r.ok && r.file && fs.existsSync(r.file), 'people as ' + fmt + ': ' + JSON.stringify(r));
        assert.ok(inside(r.file, dirs.saved), 'saved outside the test folder: ' + r.file);
        assert.match(fs.readFileSync(r.file).toString('latin1'), looks[fmt], 'the ' + fmt + ' file does not look like one');
      }
      const sheet = await call('csGet', projectId, DAY);
      const r = await call('csExport', projectId, DAY, sheet, {}, 'pdf');
      assert.ok(r && r.ok && r.file && fs.existsSync(r.file), 'the call sheet PDF: ' + JSON.stringify(r));
      assert.strictEqual(fs.readFileSync(r.file).subarray(0, 5).toString('latin1'), '%PDF-');
      // A PDF takes the paper size of the page it was made from, and the name it is saved under
      // as its title. Both are plain text inside the file.
      const inPdf = (file, re) => re.exec(fs.readFileSync(file).toString('latin1')) || [];
      const box = (file) =>
        inPdf(file, /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/)
          .slice(1)
          .map((n) => Math.round(Number(n)));
      assert.deepStrictEqual(box(r.file), [612, 792], 'a Letter call sheet is Letter');
      assert.strictEqual(inPdf(r.file, /\/Title\s*\(([^)]*)\)/)[1], path.basename(r.file, '.pdf'), 'the title of the PDF');
      const a4 = await call('csExport', projectId, DAY, sheet, { page: 'a4' }, 'pdf');
      assert.deepStrictEqual(box(a4.file), [595, 842], 'an A4 call sheet is A4');
    }
    assert.deepStrictEqual(problems, [], 'errors on a page');
  } finally {
    // A start-up error box holds the app open, so closing is given a moment and then forced.
    const child = app.process();
    let timer = null;
    const waited = new Promise((r) => {
      timer = setTimeout(r, 15000);
    });
    await Promise.race([app.close().catch(() => {}), waited]);
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    try {
      log = fs.readFileSync(path.join(dirs.user, 'komanda.log'), 'utf8');
    } catch {
      /* the app wrote no log, which is the good case */
    }
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows can hold a file for a moment after the app has gone; the folder is in the temp place anyway */
    }
  }
  // The two lines main.js writes when the book or the window could not be opened.
  assert.doesNotMatch(log, /^.*(start-up|window): /m, 'the app logged a start-up problem:\n' + log);
});
