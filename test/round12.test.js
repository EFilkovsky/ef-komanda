// R012: the splash is drawn before it shows, and Windows lists the app as "EF Komanda".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('main.js: the splash window shows only once its page says "drawn", and the app page loads after it', () => {
  const m = read('main.js');
  const open = m.slice(m.indexOf('function openSplash('), m.indexOf('function closeSplash('));
  assert.match(open, /show: false,/, 'hidden until drawn: no empty box on screen');
  assert.doesNotMatch(open, /show: true/);
  assert.match(open, /'page-title-updated'/);
  assert.match(open, /title !== 'drawn'/);
  assert.match(open, /s\.showInactive\(\);\s*shown\(\);/, 'shown without taking the keyboard');
  assert.match(open, /win\.isVisible\(\)\) closeSplash\(\);\s*else \{/, 'drawn too late: it never shows over the app');
  assert.match(m, /const SPLASH_WAIT_MS = 600;/, 'the app waits at most 0.6 s for it');
  assert.match(open, /setTimeout\(go, SPLASH_WAIT_MS\)/);
  assert.match(open, /setTimeout\(closeSplash, 30000\)/, 'the safety net stays');
  // The order in createWindow: the splash is asked for, then the app page waits for it.
  const make = m.slice(m.indexOf('async function createWindow()'), m.indexOf('// Windows matches a notification'));
  const a = make.indexOf('const splashUp = openSplash(pl);');
  const b = make.indexOf('await splashUp;');
  const c = make.indexOf("await win.loadFile(path.join(__dirname, 'renderer', 'index.html'));");
  assert.ok(a > 0 && b > a && c > b, 'openSplash, then await it, then load the app page');
});

test('splash.html: it says "drawn" after the fonts and the icon, and nothing else reaches out', () => {
  const h = read('renderer/splash.html');
  assert.match(h, /document\.fonts\.load\('600 17px Fraunces'\)/);
  assert.match(h, /document\.fonts\.load\('400 12px Inter'\)/);
  assert.match(h, /img\.decode/);
  assert.match(h, /document\.title = 'drawn'/);
  assert.doesNotMatch(h, /fetch\(|XMLHttpRequest|require\(/);
});

test('Windows lists the app as "EF Komanda", under the same entry 1.7.4 wrote', () => {
  const p = JSON.parse(read('package.json')).build;
  assert.equal(p.nsis.uninstallDisplayName, 'EF Komanda', 'not "EF Komanda 1.8.0": the version is already its own column');
  // The entry is found by its key, not its name. The key comes from the app id, so it must stay
  // what 1.7.4 had, and no guid of its own may be set.
  assert.equal(p.appId, 'com.eyalf.komanda');
  assert.equal(p.nsis.guid, undefined);
  const { UUID } = require('builder-util-runtime');
  const key = UUID.v5('com.eyalf.komanda', UUID.parse('50e065bc-3134-11e6-9bab-38c9862bdaf3'));
  assert.equal(key, KEY_174, 'the same Windows entry key as 1.7.4');
  const nb = read('node_modules/app-builder-lib/out/targets/nsis/NsisTarget.js');
  assert.match(nb, /UUID\.parse\("50e065bc-3134-11e6-9bab-38c9862bdaf3"\)/, 'electron-builder still makes the key this way');
});
// 1.7.4 (main, b9e875c) has the same app id, no guid, and the same electron-builder 26.18, so its
// installer wrote this key: Software\Microsoft\Windows\CurrentVersion\Uninstall\<key>.
const KEY_174 = 'a5aea63c-254e-582e-ba59-167da2465684';
