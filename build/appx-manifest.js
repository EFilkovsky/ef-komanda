// Runs only for the Microsoft Store (MSIX/AppX) build. The normal installer never uses it.
// electron-builder calls this with the path of AppxManifest.xml just before the package is made.
//
// It adds the command name "ef-komanda.exe", so Task Scheduler (scheduled backups) and the jump
// list can start the app. The real .exe path inside WindowsApps changes with every update.
//
// It deliberately asks Windows for nothing special about files. The shared EF Tools book lives
// in C:\Users\<name>\EF Tools (src/db.js), outside AppData, where a Store app reads and writes
// the real files like any other program. Only AppData gets a private per-app copy, and only
// Komanda's own settings live there. So the package needs no unvirtualizedResources capability
// and no virtualization settings, and it runs on Windows 10 and 11. The check at the bottom
// stops the build if either ever comes back, by an edit here or an electron-builder update.
const fs = require('fs');

const NS_UAP5 = 'http://schemas.microsoft.com/appx/manifest/uap/windows10/5';

function patch(xml) {
  const exe = (xml.match(/<Application\b[^>]*\bExecutable="([^"]+)"/) || [])[1];
  if (!exe) throw new Error('appx-manifest: could not find the Application Executable');
  if (!xml.includes('xmlns:uap5=')) xml = xml.replace(/<Package\b/, `<Package xmlns:uap5="${NS_UAP5}"`);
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
  if (/unvirtualizedResources/.test(xml)) fail('the package must not ask for unvirtualizedResources');
  if (/FileSystemWriteVirtualization|RegistryWriteVirtualization|ExcludedDirector|ExcludedKey/.test(xml))
    fail('the package must not change file or registry virtualization');
  const caps = [...xml.matchAll(/<(?:\w+:)?Capability Name="([^"]+)"/g)].map((m) => m[1]);
  if (caps.join(',') !== 'runFullTrust') fail('the only capability must be runFullTrust, found: ' + JSON.stringify(caps));
  if (!xml.includes('Alias="ef-komanda.exe"')) fail('failed to add the ef-komanda.exe command name');
}

module.exports = async function appxManifestCreated(file) {
  fs.writeFileSync(file, patch(fs.readFileSync(file, 'utf8')));
};
module.exports.patch = patch;
module.exports.check = check;
