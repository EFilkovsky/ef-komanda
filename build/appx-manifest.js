// Runs only for the Microsoft Store (MSIX/AppX) build. The normal installer never uses it.
// electron-builder calls this with the path of AppxManifest.xml just before the package is made.
//
// What it changes and why:
// 1. Turns off AppData write virtualization. Without this, new files the Store app writes under
//    %APPDATA% (the shared "EF Tools" book, location.json, SQLite's -wal and -shm files) would go
//    to a private copy that the other EF apps cannot see. Two apps writing one database through
//    different journal files can damage it. Needs the restricted capability unvirtualizedResources.
// 2. Adds the command name "ef-komanda.exe", so Task Scheduler (scheduled backups) and the jump
//    list can start the app. The real .exe path inside WindowsApps changes with every update.
const fs = require('fs');

module.exports = async function appxManifestCreated(file) {
  let xml = fs.readFileSync(file, 'utf8');
  if (xml.includes('unvirtualizedResources')) return; // already patched

  const ns = {
    desktop6: 'http://schemas.microsoft.com/appx/manifest/desktop/windows10/6',
    uap5: 'http://schemas.microsoft.com/appx/manifest/uap/windows10/5',
  };
  const add = Object.entries(ns).filter(([p]) => !xml.includes(`xmlns:${p}=`))
    .map(([p, u]) => ` xmlns:${p}="${u}"`).join('');
  xml = xml.replace(/<Package\b/, (m) => m + add);
  // Ignorable so older Windows versions skip what they do not know.
  if (/IgnorableNamespaces="/.test(xml)) xml = xml.replace(/IgnorableNamespaces="([^"]*)"/, (m, v) => `IgnorableNamespaces="${v} desktop6 uap5"`);
  else xml = xml.replace(/<Package\b/, '<Package IgnorableNamespaces="desktop6 uap5"');

  xml = xml.replace('</Properties>', '    <desktop6:FileSystemWriteVirtualization>disabled</desktop6:FileSystemWriteVirtualization>\n  </Properties>');
  xml = xml.replace('<rescap:Capability Name="runFullTrust"/>', '<rescap:Capability Name="runFullTrust"/>\n    <rescap:Capability Name="unvirtualizedResources"/>');

  const exe = (xml.match(/<Application\b[^>]*\bExecutable="([^"]+)"/) || [])[1];
  if (!exe) throw new Error('appx-manifest: could not find the Application Executable');
  const alias = `
          <uap5:Extension Category="windows.appExecutionAlias" Executable="${exe}" EntryPoint="Windows.FullTrustApplication">
            <uap5:AppExecutionAlias>
              <uap5:ExecutionAlias Alias="ef-komanda.exe" />
            </uap5:AppExecutionAlias>
          </uap5:Extension>`;
  if (xml.includes('</Extensions>')) xml = xml.replace('</Extensions>', alias + '\n      </Extensions>');
  else xml = xml.replace('</Application>', `      <Extensions>${alias}\n      </Extensions>\n    </Application>`);

  for (const need of ['FileSystemWriteVirtualization', 'unvirtualizedResources', 'ef-komanda.exe']) {
    if (!xml.includes(need)) throw new Error('appx-manifest: failed to add ' + need);
  }
  fs.writeFileSync(file, xml);
};
