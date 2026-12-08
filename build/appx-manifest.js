// Runs only for the Microsoft Store (MSIX/AppX) build. The normal installer never uses it.
// electron-builder calls this with the path of AppxManifest.xml just before the package is made.
//
// What it changes and why:
// 1. Lets exactly ONE folder escape AppData write virtualization: %APPDATA%\EF Tools, the shared
//    EF Tools book (ef-tools.db, its -wal and -shm files, and location.json). Without this, new
//    files the Store app creates there would go to a private copy that the other EF apps, and the
//    website (.exe) copy of Komanda, cannot see, and two apps writing one database through
//    different journal files can damage it. Everything else in AppData stays virtualized,
//    including Komanda's own settings folder (%APPDATA%\EF Komanda). The registry is untouched.
//    This uses the Windows 11 per-folder form (virtualization:ExcludedDirectories), which needs
//    the restricted capability unvirtualizedResources. The old all-of-AppData switch
//    (desktop6:FileSystemWriteVirtualization) is deliberately NOT used, so the package declares
//    Windows 11 (10.0.22000.0) as its minimum. Windows 10 users get the website installer.
// 2. Adds the command name "ef-komanda.exe", so Task Scheduler (scheduled backups) and the jump
//    list can start the app. The real .exe path inside WindowsApps changes with every update.
//
// The checks at the bottom stop the build if the result is not exactly that, so a later edit or
// an electron-builder update cannot quietly widen what the package asks Windows for.
const fs = require('fs');

// The one folder. RoamingAppData is %APPDATA%; db.js keeps the book in %APPDATA%\EF Tools.
const SHARED_DIR = '$(KnownFolder:RoamingAppData)\\EF Tools';
// Windows 11, the first release that understands virtualization:ExcludedDirectories.
const MIN_VERSION = '10.0.22000.0';
const NS = {
  virtualization: 'http://schemas.microsoft.com/appx/manifest/virtualization/windows10',
  uap5: 'http://schemas.microsoft.com/appx/manifest/uap/windows10/5',
  rescap: 'http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities',
};

function patch(xml) {
  if (xml.includes('virtualization:ExcludedDirectory')) return xml; // already patched

  const add = Object.entries(NS)
    .filter(([p]) => !xml.includes(`xmlns:${p}=`))
    .map(([p, u]) => ` xmlns:${p}="${u}"`)
    .join('');
  xml = xml.replace(/<Package\b/, (m) => m + add);
  // Listed as ignorable, as Microsoft's own example does.
  const want = ['rescap', 'virtualization', 'uap5'];
  if (/IgnorableNamespaces="/.test(xml))
    xml = xml.replace(/IgnorableNamespaces="([^"]*)"/, (m, v) => {
      const have = v.split(/\s+/).filter(Boolean);
      return `IgnorableNamespaces="${[...have, ...want.filter((w) => !have.includes(w))].join(' ')}"`;
    });
  else xml = xml.replace(/<Package\b/, `<Package IgnorableNamespaces="${want.join(' ')}"`);

  xml = xml.replace(
    '</Properties>',
    `    <virtualization:FileSystemWriteVirtualization>
      <virtualization:ExcludedDirectories>
        <virtualization:ExcludedDirectory>${SHARED_DIR}</virtualization:ExcludedDirectory>
      </virtualization:ExcludedDirectories>
    </virtualization:FileSystemWriteVirtualization>
  </Properties>`
  );

  if (!xml.includes('Name="unvirtualizedResources"')) {
    if (xml.includes('<rescap:Capability Name="runFullTrust"/>'))
      xml = xml.replace('<rescap:Capability Name="runFullTrust"/>', '<rescap:Capability Name="runFullTrust"/>\n    <rescap:Capability Name="unvirtualizedResources"/>');
    else xml = xml.replace('</Capabilities>', '  <rescap:Capability Name="unvirtualizedResources"/>\n  </Capabilities>');
  }

  // Windows 11 or later only, whatever the package.json setting says.
  xml = xml.replace(/(<TargetDeviceFamily\b[^>]*\bMinVersion=")[^"]*(")/g, `$1${MIN_VERSION}$2`);

  const exe = (xml.match(/<Application\b[^>]*\bExecutable="([^"]+)"/) || [])[1];
  if (!exe) throw new Error('appx-manifest: could not find the Application Executable');
  const alias = `
          <uap5:Extension Category="windows.appExecutionAlias" Executable="${exe}" EntryPoint="Windows.FullTrustApplication">
            <uap5:AppExecutionAlias>
              <uap5:ExecutionAlias Alias="ef-komanda.exe" />
            </uap5:AppExecutionAlias>
          </uap5:Extension>`;
  if (!xml.includes('Alias="ef-komanda.exe"')) {
    if (xml.includes('</Extensions>')) xml = xml.replace('</Extensions>', alias + '\n      </Extensions>');
    else xml = xml.replace('</Application>', `      <Extensions>${alias}\n      </Extensions>\n    </Application>`);
  }

  check(xml);
  return xml;
}

// What the finished manifest must, and must never, contain.
function check(xml) {
  const fail = (why) => {
    throw new Error('appx-manifest: ' + why);
  };
  const dirs = [...xml.matchAll(/<virtualization:ExcludedDirectory>([^<]*)<\/virtualization:ExcludedDirectory>/g)].map((m) => m[1]);
  if (dirs.length !== 1 || dirs[0] !== SHARED_DIR) fail('the only unvirtualized folder must be ' + SHARED_DIR + ', found: ' + JSON.stringify(dirs));
  if (/desktop6:FileSystemWriteVirtualization|desktop6:RegistryWriteVirtualization/.test(xml))
    fail('the all-of-AppData / all-of-HKCU switches must not be used');
  if (/RegistryWriteVirtualization|ExcludedKey/.test(xml)) fail('registry virtualization must stay on');
  if ((xml.match(/Name="unvirtualizedResources"/g) || []).length !== 1) fail('unvirtualizedResources must be declared exactly once');
  const mins = [...xml.matchAll(/<TargetDeviceFamily\b[^>]*\bMinVersion="([^"]*)"/g)].map((m) => m[1]);
  if (!mins.length || mins.some((v) => v !== MIN_VERSION)) fail('MinVersion must be ' + MIN_VERSION + ', found: ' + JSON.stringify(mins));
  if (!xml.includes('Alias="ef-komanda.exe"')) fail('failed to add the ef-komanda.exe command name');
}

module.exports = async function appxManifestCreated(file) {
  fs.writeFileSync(file, patch(fs.readFileSync(file, 'utf8')));
};
module.exports.patch = patch;
module.exports.check = check;
module.exports.SHARED_DIR = SHARED_DIR;
module.exports.MIN_VERSION = MIN_VERSION;
