// The Microsoft Store manifest patch (build/appx-manifest.js). It is fed electron-builder's own
// manifest template, filled in the way electron-builder fills it, so an electron-builder update
// that changes the template is caught here rather than in Store certification.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const M = require('../build/appx-manifest');
const pkg = require('../package.json');

function sample() {
  const tpl = fs.readFileSync(
    path.join(__dirname, '..', 'node_modules', 'app-builder-lib', 'templates', 'appx', 'appxmanifest.xml'),
    'utf8'
  );
  const v = {
    identityName: 'EyalFilkovsky.EFKomanda',
    arch: 'x64',
    publisher: 'CN=42F8227F-22E7-4846-A1FC-18944E0CC0E3',
    version: pkg.version + '.0',
    displayName: 'EF Komanda',
    publisherDisplayName: 'Eyal Filkovsky',
    description: 'EF Komanda',
    logo: 'assets\\StoreLogo.png',
    resourceLanguages: '<Resource Language="en-US" />',
    minVersion: pkg.build.appx.minVersion,
    maxVersionTested: pkg.build.appx.maxVersionTested,
    capabilities: '<Capabilities>\n  <rescap:Capability Name="runFullTrust"/>\n</Capabilities>',
    applicationId: 'EFKomanda',
    executable: 'app\\EF Komanda.exe',
    backgroundColor: 'transparent',
    square150x150Logo: 'assets\\Square150x150Logo.png',
    square44x44Logo: 'assets\\Square44x44Logo.png',
    lockScreen: '',
    defaultTile: '<uap:DefaultTile Wide310x150Logo="assets\\Wide310x150Logo.png" />',
    splashScreen: '',
    extensions:
      '<Extensions>\n          <uap:Extension Category="windows.fileTypeAssociation">\n            <uap:FileTypeAssociation Name="komanda">\n              <uap:SupportedFileTypes>\n                <uap:FileType>.komanda</uap:FileType>\n              </uap:SupportedFileTypes>\n            </uap:FileTypeAssociation>\n          </uap:Extension></Extensions>',
  };
  return tpl.replace(/\$\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
}

test('Store manifest: no special file access, Windows 10 and 11', () => {
  const xml = M.patch(sample());
  assert.doesNotMatch(xml, /\$\{\w+\}/, 'every template field was filled');
  assert.doesNotMatch(xml, /unvirtualizedResources/);
  assert.doesNotMatch(xml, /virtualization/i, 'no file or registry virtualization settings at all');
  assert.deepStrictEqual(
    [...xml.matchAll(/Capability Name="([^"]+)"/g)].map((m) => m[1]),
    ['runFullTrust']
  );
  assert.match(xml, /<TargetDeviceFamily Name="Windows\.Desktop" MinVersion="10\.0\.18362\.0"/);
  assert.match(xml, /Alias="ef-komanda\.exe"/);
  assert.match(xml, /\.komanda<\/uap:FileType>/, 'the file association is kept');
  assert.strictEqual(M.patch(xml), xml, 'running it twice changes nothing');
});

test('Store manifest: the check refuses any special file access', () => {
  const good = M.patch(sample());
  const wider = [
    good.replace('</Capabilities>', '<rescap:Capability Name="unvirtualizedResources"/></Capabilities>'),
    good.replace('</Properties>', '<desktop6:FileSystemWriteVirtualization>disabled</desktop6:FileSystemWriteVirtualization></Properties>'),
    good.replace(
      '</Properties>',
      '<virtualization:FileSystemWriteVirtualization><virtualization:ExcludedDirectories><virtualization:ExcludedDirectory>$(KnownFolder:RoamingAppData)\\EF Tools</virtualization:ExcludedDirectory></virtualization:ExcludedDirectories></virtualization:FileSystemWriteVirtualization></Properties>'
    ),
    good.replace('</Capabilities>', '<rescap:Capability Name="broadFileSystemAccess"/></Capabilities>'),
  ];
  for (const xml of wider) assert.throws(() => M.check(xml), /appx-manifest:/);
});

test('the usual place for the book is outside AppData', () => {
  const save = { APPDATA: process.env.APPDATA, USERPROFILE: process.env.USERPROFILE };
  process.env.USERPROFILE = path.join('C:', 'Users', 'someone');
  process.env.APPDATA = path.join(process.env.USERPROFILE, 'AppData', 'Roaming');
  try {
    delete require.cache[require.resolve('../src/db')];
    const db = require('../src/db');
    assert.strictEqual(db.defaultDir(), path.join(process.env.USERPROFILE, 'EF Tools'));
    assert.ok(!db.defaultDir().toLowerCase().includes('appdata'));
    assert.strictEqual(db.oldDir(), path.join(process.env.APPDATA, 'EF Tools'));
  } finally {
    for (const k of Object.keys(save)) {
      if (save[k] === undefined) delete process.env[k];
      else process.env[k] = save[k];
    }
    delete require.cache[require.resolve('../src/db')];
  }
});
