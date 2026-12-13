// Finds the other EF apps on this PC. Honest: only reports what it can really see.
const fs = require('fs');
const path = require('path');
// EF Call Sheet Studio is retired - its work lives inside Komanda now - so it is not listed.
// released: shown whether installed or not. Not released: shown only when found on this PC, and
// otherwise left out completely, so an app that is not out yet is never named.
const APPS = [
  {
    id: 'imagetool',
    name: 'EF Image Tool',
    released: true,
    folders: ['EF Image Tool', 'EF ImageTool'],
    exes: ['EF Image Tool.exe', 'EF ImageTool.exe'],
    page: 'https://www.eyalf.com',
  },
  {
    id: 'dubldit',
    name: 'EF Dubldit',
    released: false,
    folders: ['EF Dubldit'],
    exes: ['EF Dubldit.exe'],
    page: 'https://www.eyalf.com',
  },
  {
    id: 'opys',
    name: 'EF Opys',
    released: false,
    folders: ['EF Opys'],
    exes: ['EF Opys.exe'],
    page: 'https://www.eyalf.com',
  },
];
function roots() {
  const e = process.env;
  return [e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Programs'), e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean);
}
function detect() {
  return APPS.map((a) => {
    let found = null;
    for (const r of roots())
      for (const f of a.folders) {
        const dir = path.join(r, f);
        if (!fs.existsSync(dir)) continue;
        for (const x of a.exes) {
          const p = path.join(dir, x);
          if (fs.existsSync(p)) {
            found = p;
            break;
          }
        }
        if (found) break;
      }
    return { id: a.id, name: a.name, found: !!found, path: found, page: a.page, released: a.released };
  }).filter((a) => a.released || a.found);
}
module.exports = { detect };
