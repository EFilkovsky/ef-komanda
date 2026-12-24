// R020, EF Komanda 1.8.1: the old icon after an update, two word fixes, and the Store tiles.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const macro = (src, name) => {
  const at = src.indexOf('!macro ' + name);
  assert.ok(at >= 0, name + ' is in the installer script');
  return src.slice(at, src.indexOf('!macroend', at));
};

test('Job 1: the installer writes the shortcuts again and tells Windows the icons changed (Branding R006, finding 2)', () => {
  const m = macro(read('build/installer.nsh'), 'customInstall');
  // Both shortcuts, only when they are there: a shortcut the person deleted is not made again.
  for (const link of ['$newStartMenuLink', '$newDesktopLink']) {
    const guard = m.indexOf('${If} ${FileExists} "' + link + '"');
    assert.ok(guard >= 0, link + ' is checked first');
    const body = m.slice(guard, m.indexOf('${EndIf}', guard));
    assert.ok(body.includes('CreateShortCut "' + link + '" "$appExe" "" "$appExe" 0'), link + ' is written again, with the program as its icon');
    assert.ok(body.includes('WinShell::SetLnkAUMI "' + link + '" "${APP_ID}"'), link + ' keeps the app id, so the taskbar groups it');
  }
  // SHCNE_ASSOCCHANGED, SHCNF_IDLIST: Windows reads the icons again.
  assert.match(m, /System::Call 'shell32::SHChangeNotify\(i 0x08000000, i 0, p 0, p 0\)'/);
  // After the shortcuts, so Windows reads the new ones.
  assert.ok(m.indexOf('SHChangeNotify') > m.lastIndexOf('CreateShortCut'));
  // customInstall runs on an install and on an update alike (electron-builder's installSection.nsh).
  const sec = fs.readFileSync(require.resolve('app-builder-lib/templates/nsis/installSection.nsh'), 'utf8');
  assert.ok(sec.indexOf('!insertmacro customInstall') > sec.indexOf('addDesktopLink'), 'customInstall comes after electron-builder makes or keeps the shortcuts');
});

test('Job 2: "the EF mark", and no "every EF app" in the check-box line (Branding R006, smaller finding 3)', () => {
  const notes = read('renderer/extras.js');
  const log = read('CHANGELOG.md').replace(/\s+/g, ' ');
  for (const t of [notes, log]) {
    assert.doesNotMatch(t, /mask mark/);
    assert.match(t, /badge on the EF mark show which EF app you are in\./);
    assert.doesNotMatch(t, /"selected", the same in every EF app/);
  }
  assert.ok(notes.includes('one word for check boxes, "selected". Text links are no longer red.'));
  assert.ok(log.includes('**One word for check boxes:** "selected".'));
});

test('Job 3: the Store\u2019s taskbar and Start icons are the final .ico\u2019s own images, not the 512 scaled down', () => {
  const s = read('build/make-store-tiles.ps1');
  // The targetsize files come from IcoPng, and no longer from Tile.
  assert.doesNotMatch(s, /Tile "Square44x44Logo\.targetsize/);
  assert.match(s, /\$png = IcoPng \$t/);
  assert.match(s, /foreach \(\$t in 16, 24, 32, 48, 256\)/);
  assert.match(s, /ReadAllBytes\(\(Resolve-Path 'assets\\icon\.ico'\)\)/);
  // The .ico holds each of the five as a PNG of that size, as the script expects.
  const ico = fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.ico'));
  const n = ico.readUInt16LE(4);
  const sizes = {};
  for (let i = 0; i < n; i++) {
    const e = 6 + 16 * i;
    const w = ico[e] || 256;
    const len = ico.readUInt32LE(e + 8);
    const off = ico.readUInt32LE(e + 12);
    const png = ico.subarray(off, off + len);
    sizes[w] = png.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) && png.readUInt32BE(16) === w;
  }
  for (const t of [16, 24, 32, 48, 256]) assert.equal(sizes[t], true, `assets\\icon.ico has a ${t} px PNG`);
});
