// Finds the other EF apps on this PC. Honest: only reports what it can really see.
const fs = require('fs');
const path = require('path');
const APPS = [
  { id: 'callsheet', name: 'EF Call Sheet Studio', folders: ['EF Call Sheet Studio', 'EF CallSheet Studio', 'EF Call Sheet'], exes: ['EF Call Sheet Studio.exe', 'EF CallSheetStudio.exe'], page: 'https://www.eyalf.com/efcallsheet.html' },
  { id: 'imagetool', name: 'EF Image Tool', folders: ['EF Image Tool', 'EF ImageTool'], exes: ['EF Image Tool.exe', 'EF ImageTool.exe'], page: 'https://www.eyalf.com' },
  { id: 'wrangler', name: 'EF Wrangler', folders: ['EF Wrangler', 'EF Data Wrangle'], exes: ['EF Wrangler.exe', 'EF Data Wrangle.exe'], page: 'https://www.eyalf.com' },
];
function roots() { const e = process.env; return [e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Programs'), e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean); }
function detect() {
  return APPS.map((a) => {
    let found = null;
    for (const r of roots()) for (const f of a.folders) { const dir = path.join(r, f); if (!fs.existsSync(dir)) continue;
      for (const x of a.exes) { const p = path.join(dir, x); if (fs.existsSync(p)) { found = p; break; } }
      if (!found) { try { const e = fs.readdirSync(dir).find((n) => /\.exe$/i.test(n) && !/unins/i.test(n)); if (e) found = path.join(dir, e); } catch { /* skip */ } }
      if (found) break; }
    return { id: a.id, name: a.name, found: !!found, path: found, page: a.page };
  });
}
module.exports = { detect };
