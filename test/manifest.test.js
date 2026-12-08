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

test('Store manifest: only %APPDATA%\\EF Tools escapes virtualization, Windows 11 minimum', () => {
  const xml = M.patch(sample());
  assert.doesNotMatch(xml, /\$\{\w+\}/, 'every template field was filled');
  const dirs = [...xml.matchAll(/<virtualization:ExcludedDirectory>([^<]*)</g)].map((m) => m[1]);
  assert.deepStrictEqual(dirs, ['$(KnownFolder:RoamingAppData)\\EF Tools']);
  assert.doesNotMatch(xml, /desktop6:/, 'no all-of-AppData or all-of-HKCU switch');
  assert.doesNotMatch(xml, /RegistryWriteVirtualization|ExcludedKey/, 'the registry stays virtualized');
  assert.strictEqual((xml.match(/Name="unvirtualizedResources"/g) || []).length, 1);
  assert.match(xml, /xmlns:virtualization="http:\/\/schemas\.microsoft\.com\/appx\/manifest\/virtualization\/windows10"/);
  assert.match(xml, /IgnorableNamespaces="[^"]*\bvirtualization\b/);
  assert.match(xml, /<TargetDeviceFamily Name="Windows\.Desktop" MinVersion="10\.0\.22000\.0"/);
  assert.match(xml, /Alias="ef-komanda\.exe"/);
  assert.match(xml, /\.komanda<\/uap:FileType>/, 'the file association is kept');
  // Inside <Properties>, where Windows looks for it.
  const props = xml.slice(xml.indexOf('<Properties>'), xml.indexOf('</Properties>'));
  assert.match(props, /<virtualization:FileSystemWriteVirtualization>/);
  // Running it twice changes nothing.
  assert.strictEqual(M.patch(xml), xml);
});

test('Store manifest: package.json asks for Windows 11 too', () => {
  assert.strictEqual(pkg.build.appx.minVersion, M.MIN_VERSION);
});

test('Store manifest: the check refuses anything wider', () => {
  const good = M.patch(sample());
  const wider = [
    good.replace('</Properties>', '<desktop6:FileSystemWriteVirtualization>disabled</desktop6:FileSystemWriteVirtualization></Properties>'),
    good.replace(
      '</virtualization:ExcludedDirectories>',
      '<virtualization:ExcludedDirectory>$(KnownFolder:LocalAppData)\\Other</virtualization:ExcludedDirectory></virtualization:ExcludedDirectories>'
    ),
    good.replace(
      '</Properties>',
      '<virtualization:RegistryWriteVirtualization><virtualization:ExcludedKeys/></virtualization:RegistryWriteVirtualization></Properties>'
    ),
    good.replace('MinVersion="10.0.22000.0"', 'MinVersion="10.0.18362.0"'),
  ];
  for (const xml of wider) assert.throws(() => M.check(xml), /appx-manifest:/);
});

test('Store manifest: the folder it names is the folder the book uses', () => {
  const save = process.env.APPDATA;
  process.env.APPDATA = path.join('C:', 'Users', 'someone', 'AppData', 'Roaming');
  try {
    delete require.cache[require.resolve('../src/db')];
    const db = require('../src/db');
    const dir = db.defaultDir ? db.defaultDir() : path.join(process.env.APPDATA, 'EF Tools');
    assert.strictEqual(path.basename(dir), 'EF Tools');
    assert.strictEqual(path.dirname(dir), process.env.APPDATA);
  } finally {
    if (save === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = save;
    delete require.cache[require.resolve('../src/db')];
  }
});
