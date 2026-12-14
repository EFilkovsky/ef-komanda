// 1.7.4: the other-apps list. Image Tool is released and always shows. Dubldit and Opys are not
// released and show only when found on this PC. The old EF Wrangler entry is gone.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

function pc(installs) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc '));
  const env = { LOCALAPPDATA: path.join(root, 'Local'), ProgramFiles: path.join(root, 'Program Files') };
  env['ProgramFiles(x86)'] = path.join(root, 'Program Files (x86)');
  for (const [where, folder, exe] of installs) {
    const d = path.join(env[where], ...(where === 'LOCALAPPDATA' ? ['Programs', folder] : [folder]));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, exe), '');
  }
  const keep = {};
  for (const k of Object.keys(env)) {
    keep[k] = process.env[k];
    process.env[k] = env[k];
  }
  delete require.cache[require.resolve('../src/apps')];
  const list = require('../src/apps').detect();
  for (const k of Object.keys(env)) process.env[k] = keep[k];
  fs.rmSync(root, { recursive: true, force: true });
  return list;
}

test('nothing installed: only EF Image Tool shows, marked not installed', () => {
  const l = pc([]);
  assert.deepEqual(
    l.map((a) => [a.name, a.found]),
    [['EF Image Tool', false]]
  );
});

test('EF Opys installed for everyone (Program Files) shows; Dubldit, not installed, leaves no trace', () => {
  const l = pc([['ProgramFiles', 'EF Opys', 'EF Opys.exe']]);
  assert.deepEqual(
    l.map((a) => [a.name, a.found]),
    [
      ['EF Image Tool', false],
      ['EF Opys', true],
    ]
  );
});

test('EF Dubldit installed for one user (AppData Local Programs) shows', () => {
  const l = pc([
    ['LOCALAPPDATA', 'EF Dubldit', 'EF Dubldit.exe'],
    ['LOCALAPPDATA', 'EF Image Tool', 'EF Image Tool.exe'],
  ]);
  assert.deepEqual(
    l.map((a) => [a.name, a.found]),
    [
      ['EF Image Tool', true],
      ['EF Dubldit', true],
    ]
  );
});

test('no retired names and no "in development" notes anywhere in the list', () => {
  const l = pc([
    ['ProgramFiles', 'EF Opys', 'EF Opys.exe'],
    ['LOCALAPPDATA', 'EF Dubldit', 'EF Dubldit.exe'],
  ]);
  const text = JSON.stringify(l);
  assert.doesNotMatch(text, /Wrangler|Data Wrangle|Kartka|Call Sheet Studio|In development/i);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'apps.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /Wrangler|In development/i);
  const ico = fs.readdirSync(path.join(__dirname, '..', 'renderer', 'appicons'));
  for (const a of l)
    assert.ok(
      ico.length &&
        fs.existsSync(path.join(__dirname, '..', 'renderer', 'appicons', 'EF_' + a.name.slice(3).replace(/ /g, '_') + '_512.png')),
      a.name + ' has its icon'
    );
});
