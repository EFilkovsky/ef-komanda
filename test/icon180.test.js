// 1.8.0: the final icon (DEC-144 item 7) and Komanda's own color in the window (brand sheet, "The
// app's own color").
//
// The icon files are the EF Komanda folder of "EF Tools final icons v2.zip" (SHA-256
// 9201ce3d6f0428c2d7e5cb8238d48913ececf83aeb6af4ba5dd5dc89ebaf4dc3), byte for byte. The badge files
// are Design's, from design-specs\app-badges\, byte for byte. A file that changes by one byte fails here.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const bytes = (f) => fs.readFileSync(path.join(ROOT, f));
const read = (f) => bytes(f).toString('utf8').replace(/\r\n/g, '\n');
const sha = (f) => crypto.createHash('sha256').update(bytes(f)).digest('hex');

const FINAL = {
  // "EF Komanda icon 512.png"
  'assets/icon.png': 'c00d136241ca41e03d9d8ec80b9fae20a37cf85629b2f20e62cf4ded8527bd7d',
  // "EF Komanda icon.ico"
  'assets/icon.ico': 'd49c60b256e82be11ae1ce563879e9a56f09c2fc3a2a94a8b1f970c634c4ad2e',
  // "EF Komanda badge 21.png", "... 42.png", "... 63.png"
  'renderer/img/komanda-badge-21.png': 'caa42dbb5ffeeeaa83fde08e5d279486b08548ef54f3eecfa274cf815707831a',
  'renderer/img/komanda-badge-42.png': '1b1aa4a4e8fbe4d602f0a0ec4435f13249e23a596f482143882e0c78bf60db00',
  'renderer/img/komanda-badge-63.png': '9634b6a37fd56cee9135610ccb175e0e448b181d147b4ab0c264ea8181d793dc',
};

// Width and height of a PNG, from its first chunk.
const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];

test('the icon and badge files are the approved ones, byte for byte', () => {
  for (const [f, want] of Object.entries(FINAL)) assert.equal(sha(f), want, f);
});

test('the icon is 512 by 512, and the Windows icon file holds all 15 sizes', () => {
  assert.deepEqual(pngSize(bytes('assets/icon.png')), [512, 512]);
  const ico = bytes('assets/icon.ico');
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2)], [0, 1], 'an .ico file');
  const sizes = [];
  for (let i = 0; i < ico.readUInt16LE(4); i++) sizes.push(ico[6 + i * 16] || 256);
  assert.deepEqual(
    sizes.sort((a, b) => a - b),
    [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256]
  );
  assert.deepEqual(pngSize(bytes('renderer/img/komanda-badge-21.png')), [21, 21]);
  assert.deepEqual(pngSize(bytes('renderer/img/komanda-badge-42.png')), [42, 42]);
  assert.deepEqual(pngSize(bytes('renderer/img/komanda-badge-63.png')), [63, 63]);
});

test('every place that shows the app icon uses those two files', () => {
  const b = JSON.parse(read('package.json')).build;
  assert.equal(b.win.icon, 'assets/icon.ico', 'the program');
  assert.equal(b.nsis.installerIcon, 'assets/icon.ico', 'the installer');
  assert.equal(b.nsis.uninstallerIcon, 'assets/icon.ico', 'the uninstaller');
  assert.equal(b.fileAssociations[0].icon, 'assets/icon.ico', 'a .komanda backup file');
  assert.ok(b.files.includes('assets/**'), 'both files ship inside the app');
  const m = read('main.js');
  // The window: the icon file's own sizes on Windows (title bar, taskbar, Alt+Tab).
  assert.match(m, /icon: path\.join\(__dirname, 'assets', process\.platform === 'win32' \? 'icon\.ico' : 'icon\.png'\),/);
  assert.match(m, /new Notification\(\{ title, body, icon: path\.join\(__dirname, 'assets', 'icon\.png'\) \}\)/);
  // The splash: the 256 px file the build copies in on the PC from the icons zip (splash.md 3b,
  // R013), and this 512 px file when it is not there.
  assert.match(read('renderer/splash.html'), /<img src="img\/splash-icon-256\.png" alt="" \/>/, 'the splash');
  assert.match(read('renderer/splash.html'), /var FALLBACK = '\.\.\/assets\/icon\.png';/, 'the splash, without the 256 px file');
  assert.match(read('.github/workflows/store-msix.yml'), /Make Store tile images from assets\/icon\.png/, 'the Store tiles');
  // No other app icon file hides in the code.
  const others = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const p = dir + '/' + e.name;
      if (e.isDirectory()) walk(p);
      else if (/\.(ico|icns)$/i.test(e.name) || /^icon[^/]*\.png$/i.test(e.name)) others.push(p);
    }
  };
  for (const d of ['assets', 'build', 'renderer']) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  assert.deepEqual(others.sort(), ['assets/icon.ico', 'assets/icon.png']);
});

test('the top line: 3 px in Komanda\u2019s own color, first in the window, in every look', () => {
  const html = read('renderer/index.html');
  assert.match(html, /<body>\s*(?:<!--[\s\S]*?-->\s*)?<div id="topline"><\/div>\s*<div id="app"><\/div>/);
  const css = read('renderer/styles.css');
  assert.match(css, /#topline \{\s*flex: none;\s*height: 3px;\s*background: var\(--app\);\s*\}/);
  assert.match(/:root \{([^}]*)\}/.exec(css)[1], /--app: #c8412b;/);
  // The looks change no part of it: neither Light nor Dark sets --app or touches #topline.
  for (const sel of ['body.light', 'body.dark'])
    assert.doesNotMatch(new RegExp(sel.replace('.', '\\.') + ' \\{([^}]*)\\}').exec(css)[1], /--app/);
  assert.equal(css.match(/#topline/g).length, 1);
});

test('the app\u2019s own color shows in its three places and nowhere else', () => {
  const css = read('renderer/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  // 1. the top line
  assert.equal(css.match(/var\(--app\)/g).length, 1, 'var(--app) is used once in the app: the top line');
  // 2. the corner glow, Eyal's Theme only, at Komanda's strength
  assert.match(
    /:root \{([^}]*)\}/.exec(css)[1],
    /radial-gradient\(760px 420px at 100% 100%, rgba\(200, 65, 43, 0\.34\), transparent 62%\)/
  );
  assert.doesNotMatch(/body\.light \{([^}]*)\}/.exec(css)[1], /radial-gradient/);
  assert.doesNotMatch(/body\.dark \{([^}]*)\}/.exec(css)[1], /radial-gradient/);
  // 3. the badge on the mask mark, with the gap cut from the mark and no ring painted
  assert.match(css, /\.brand \.mk \.bdg \{\s*position: absolute;\s*right: -9px;\s*bottom: -4px;\s*width: 21px;\s*height: 21px;\s*\}/);
  assert.match(
    css,
    /mask-image: radial-gradient\(circle at calc\(100% - 1\.5px\) calc\(100% - 6\.5px\), transparent 12\.5px, #000 12\.5px\);/
  );
  assert.doesNotMatch(/\.brand \.mk \.bdg \{([^}]*)\}/.exec(css)[1], /border|outline|box-shadow/);
  assert.match(read('renderer/main.js'), /img\/komanda-badge-21\.png 1x, img\/komanda-badge-42\.png 2x, img\/komanda-badge-63\.png 3x/);
  // The slim sidebar hides the words only, so the mark keeps its badge.
  assert.match(css, /\.side\.slim \.brand div,/);
  assert.match(read('renderer/main.js'), /h\('span', \{ class: 'mk' \}/, 'the mark and badge are not a div, so slim does not hide them');
});
