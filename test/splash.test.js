// 1.8.0: the splash is Piece 7's (design-specs\splash.md, DEC-140 item 11). Nothing on it moves, its
// fonts are the brand's, and it says the app's name and version and nothing else.
//
// stillAndBranded() is the check. It is run on the 1.7.4 splash, kept in test/fixtures, which it
// must fail, and on today's, which it must pass.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../src/look');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

const BRAND = ['fraunces', 'inter'];
const FALLBACK = ['georgia', 'times new roman', 'serif', 'system-ui', 'sans-serif', 'inherit'];

// Everything wrong with a splash page, as a list of plain sentences. Empty means it passes.
function stillAndBranded(html) {
  const wrong = [];
  const css = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || []).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  // Nothing moves and nothing changes gradually.
  if (/@keyframes/i.test(css)) wrong.push('it has @keyframes: something is animated');
  for (const m of css.matchAll(/(?:^|[;{\s])(animation(?:-name)?|transition|transform|translate)\s*:\s*([^;}]+)/gi))
    if (m[2].trim() !== 'none') wrong.push(m[1] + ': ' + m[2].trim() + ' moves or fades something');
  // The bar is covered end to end, never part-filled (DEC-088, DEC-104).
  const fill = /\.bar i\s*\{([^}]*)\}/.exec(css);
  if (!fill) wrong.push('the bar has no cover');
  else {
    const w = /(?:^|[;\s])width\s*:\s*([^;]+)/.exec(fill[1]);
    if (!w || w[1].trim() !== '100%') wrong.push('the bar is part-filled (' + (w ? w[1].trim() : 'no width') + ')');
    if (!/opacity\s*:\s*0?\.55\b/.test(fill[1])) wrong.push('the bar cover is not at 55%');
  }
  // Fonts: Fraunces or Inter first, then only the brand's fallbacks.
  const families = [];
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) families.push(m[1]);
  for (const m of css.matchAll(/(?:^|[;{\s])font\s*:\s*([^;}]+)/gi))
    families.push(m[1].replace(/^[\s\S]*?\d[\w.%/]*\s+(?=['"A-Za-z])/, ''));
  if (!families.length) wrong.push('no font is named');
  for (const f of families) {
    const names = f.split(',').map((n) =>
      n
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .toLowerCase()
    );
    if (!BRAND.includes(names[0])) wrong.push('font ' + names[0] + ' is not Fraunces or Inter');
    for (const n of names.slice(1))
      if (!BRAND.includes(n) && !FALLBACK.includes(n)) wrong.push('font fallback ' + n + ' is not the brand\u2019s');
  }
  if (!/font-family\s*:\s*Fraunces\b/i.test(css)) wrong.push('the name is not in Fraunces');
  // The words: the app's name and "Version x.y.z", nothing else (section 5).
  const body = (/<body[^>]*>([\s\S]*)<\/body>/i.exec(html) || [, ''])[1].replace(/<script[\s\S]*?<\/script>/gi, '');
  const words = body
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (words.join('|') !== 'EF Komanda|Version') wrong.push('the words are "' + words.join('", "') + '", not the name and the version');
  return wrong;
}

test('the splash check fails the 1.7.4 splash: a moving bar, a part-filled bar, Segoe and other words', () => {
  const wrong = stillAndBranded(read('test/fixtures/splash-1.7.4.html'));
  assert.ok(
    wrong.some((w) => /@keyframes/.test(w)),
    wrong.join('\n')
  );
  assert.ok(
    wrong.some((w) => /^animation: slide/.test(w)),
    wrong.join('\n')
  );
  assert.ok(
    wrong.some((w) => /part-filled \(40%\)/.test(w)),
    wrong.join('\n')
  );
  assert.ok(
    wrong.some((w) => /font segoe ui variable text is not Fraunces or Inter/.test(w)),
    wrong.join('\n')
  );
  assert.ok(
    wrong.some((w) => /Opening your crew book/.test(w)),
    wrong.join('\n')
  );
});

test('the splash check fails on each thing alone: a moving bar, a fade, a non-brand font', () => {
  const now = read('renderer/splash.html');
  assert.deepEqual(stillAndBranded(now), []);
  const withCss = (extra) => now.replace('</style>', extra + '</style>');
  assert.match(stillAndBranded(withCss('.bar i { animation: slide 1s infinite; }')).join('\n'), /animation: slide 1s infinite/);
  assert.match(stillAndBranded(withCss('@keyframes slide { to { opacity: 0; } }')).join('\n'), /@keyframes/);
  assert.match(stillAndBranded(withCss('.w { transition: opacity 0.12s; }')).join('\n'), /transition: opacity/);
  assert.match(stillAndBranded(withCss('.bar i { transform: translateX(10px); }')).join('\n'), /transform:/);
  assert.match(
    stillAndBranded(withCss(".s { font-family: 'Segoe UI', sans-serif; }")).join('\n'),
    /font segoe ui is not Fraunces or Inter/
  );
  assert.match(stillAndBranded(withCss('.s { font: 12px/1.4 Arial, sans-serif; }')).join('\n'), /font arial is not Fraunces or Inter/);
  assert.match(stillAndBranded(withCss('.s { font-family: Inter, Arial; }')).join('\n'), /font fallback arial/);
  const FILL = '%;\n        height: 100%;\n        background: var(--accent)';
  assert.match(stillAndBranded(now.replace('width: 100' + FILL, 'width: 40' + FILL)).join('\n'), /part-filled \(40%\)/);
  assert.match(stillAndBranded(now.replace('id="v">Version', 'id="v">Opening your crew book\u2026')).join('\n'), /the words are/);
});

test('the splash passes: still, Fraunces and Inter from the app\u2019s own files, Piece 7\u2019s sizes and words', () => {
  const html = read('renderer/splash.html');
  assert.deepEqual(stillAndBranded(html), []);
  // The fonts ship with the app; nothing is fetched.
  assert.match(html, /font-family: Fraunces;\s*src: url\(fonts\/Fraunces-Variable\.ttf\);/);
  assert.match(html, /font-family: Inter;\s*src: url\(fonts\/Inter-Variable\.ttf\);/);
  assert.doesNotMatch(html, /https?:\/\//);
  for (const f of ['renderer/fonts/Fraunces-Variable.ttf', 'renderer/fonts/Inter-Variable.ttf', 'assets/icon.png'])
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  // Colors are the tokens', by variable, for each look.
  const brand = path.join(ROOT, 'docs', 'brand');
  const copy = fs.readdirSync(brand).find((f) => /^ef-tools-tokens.*\.json$/.test(f));
  const tokens = JSON.parse(fs.readFileSync(path.join(brand, copy), 'utf8').replace(/^\uFEFF/, ''));
  const block = (sel) => new RegExp(sel.replace('.', '\\.') + ' \\{([^}]*)\\}').exec(html)[1];
  const NAMES = { page: '--page', line: '--line', text: '--txt', 'text-mute': '--mute' };
  for (const [look, sel] of [
    ['eyal', ':root'],
    ['light', 'body.light'],
    ['dark', 'body.dark'],
  ])
    for (const [tok, name] of Object.entries(NAMES))
      assert.match(block(sel), new RegExp(name + ': ' + tokens.looks[look].color[tok] + ';', 'i'), look + ' ' + tok);
  assert.match(block(':root'), new RegExp('--accent: ' + tokens.looks.eyal.color.accent + ';', 'i'));
  assert.match(block(':root'), new RegExp('--app: ' + tokens.app_color.apps.komanda.color + ';', 'i'));
  assert.equal(L.SPLASH_PAGE.eyal, tokens.looks.eyal.color.page);
  assert.equal(L.SPLASH_PAGE.light, tokens.looks.light.color.page);
  assert.equal(L.SPLASH_PAGE.dark, tokens.looks.dark.color.page);
});

test('the splash reads the shared look file itself: Match Windows is Light or Dark, no file is Eyal\u2019s Theme', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'splash look '));
  const file = path.join(dir, 'ef-tools-settings.json');
  assert.equal(L.splashLook(file, true), 'eyal', 'no file');
  const put = (text) => fs.writeFileSync(file, text);
  put(JSON.stringify({ version: 1, look: 'light' }));
  assert.equal(L.splashLook(file, true), 'light');
  put(JSON.stringify({ version: 1, look: 'dark' }));
  assert.equal(L.splashLook(file, false), 'dark');
  put(JSON.stringify({ version: 1, look: 'eyal' }));
  assert.equal(L.splashLook(file, true), 'eyal');
  put(JSON.stringify({ version: 1, look: 'windows' }));
  assert.equal(L.splashLook(file, true), 'dark');
  assert.equal(L.splashLook(file, false), 'light');
  put('{ "version": 1, "lo');
  assert.equal(L.splashLook(file, true), 'eyal', 'a file that can\u2019t be read as JSON');
  put(JSON.stringify({ version: 1, look: 'purple' }));
  assert.equal(L.splashLook(file, true), 'eyal', 'a look Komanda does not know');
  fs.rmSync(file);
  fs.mkdirSync(file);
  assert.equal(L.splashLook(file, false), 'eyal', 'a file that can\u2019t be read at all');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('main.js: the splash is 300 by 190, on the main window\u2019s screen, unfocusable, with no wait and no minimum time', () => {
  const m = read('main.js');
  const open = m.slice(m.indexOf('function openSplash('), m.indexOf('function closeSplash('));
  assert.match(open, /const W = 300,\s*H = 190;/);
  assert.match(open, /screen\.getDisplayMatching\(place\)/, 'centered on the screen the app window opens on');
  assert.match(open, /frame: false/);
  assert.match(open, /focusable: false/, 'it takes no keyboard input');
  assert.match(open, /zoomFactor: 1/, 'it does not change with the app\u2019s text size');
  assert.match(open, /splashLook\(defaultLookFile\(\), nativeTheme\.shouldUseDarkColors\)/);
  assert.match(open, /query: \{ look, v: app\.getVersion\(\) \}/);
  // Up once drawn, down the moment the window is ready: no minimum time. The timers are the app
  // page's longest wait for the splash (R012) and the 30-second safety net.
  assert.deepEqual(open.match(/setTimeout\([^)]*\)/g), ['setTimeout(go, SPLASH_WAIT_MS)', 'setTimeout(closeSplash, 30000)']);
  assert.match(m, /openSplash\(pl\);\s*(\/\/[^\n]*\n\s*)*win\.once\('ready-to-show', \(\) => \{\s*closeSplash\(\);\s*if \(st\.max\) win\.maximize\(\);/);
  // Nothing shows the main window before the splash has had its chance: on Windows, maximize()
  // shows a hidden window, and openSplash steps aside for a window already on screen (R011).
  const make = m.slice(m.indexOf('async function createWindow()'), m.indexOf('openSplash(pl);'));
  assert.doesNotMatch(make, /\.maximize\(\)|\.show\(\)|\.showInactive\(\)/);
  assert.match(m, /win\.once\('closed', closeSplash\);/);
  assert.match(m, /win\.webContents\.once\('did-fail-load', closeSplash\);/);
});

module.exports = { stillAndBranded };
