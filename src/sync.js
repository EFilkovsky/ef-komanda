// Pulls shoot days from EF Call Sheet Studio's production files into a Komanda project.
// Matching is by project name. Komanda only reads that app's files, it never changes them.
const fs = require('fs');
const path = require('path');
function csDirs() {
  const e = process.env; const base = path.join(e.APPDATA || path.join(require('os').homedir(), 'AppData', 'Roaming'), 'EF Call Sheet Studio');
  const out = [];
  try { const s = JSON.parse(fs.readFileSync(path.join(base, 'settings.json'), 'utf8')); if (s.data_folder) out.push(s.data_folder); } catch (_) { /* no settings yet */ }
  out.push(path.join(base, 'data')); return out;
}
function callSheetDays(name) {
  const want = String(name || '').trim().toLowerCase(); const dates = new Set(); let found = false;
  for (const d of csDirs()) {
    const pd = path.join(d, 'productions'); let files = []; try { files = fs.readdirSync(pd); } catch (_) { continue; }
    for (const fn of files) { if (!fn.endsWith('.json') || fn.startsWith('.')) continue;
      try { const p = JSON.parse(fs.readFileSync(path.join(pd, fn), 'utf8')); if (String(p.name || '').trim().toLowerCase() !== want) continue; found = true;
        for (const day of p.days || []) { const iso = String(day.date_iso || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) dates.add(iso); } } catch (_) { /* skip a bad file */ }
    }
  }
  return { found, dates: [...dates].sort() };
}
module.exports = { callSheetDays };
