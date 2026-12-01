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

// Brings one saved day from Call Sheet Studio into Komanda's call sheet shape. Read only.
function t24(t) { const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])?\.?m?\.?\s*$/i.exec(t || ''); if (!m) return ''; let h = +m[1]; const mi = +(m[2] || 0); if (m[3]) h = h % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0); return h > 24 || mi > 59 ? '' : String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0'); }
function callSheetDay(name, iso, splitName) {
  const want = String(name || '').trim().toLowerCase();
  for (const d of csDirs()) {
    const pd = path.join(d, 'productions'); let files = []; try { files = fs.readdirSync(pd); } catch (_) { continue; }
    for (const fn of files) { if (!fn.endsWith('.json') || fn.startsWith('.')) continue;
      try { const p = JSON.parse(fs.readFileSync(path.join(pd, fn), 'utf8')); if (String(p.name || '').trim().toLowerCase() !== want) continue;
        const day = (p.days || []).find((x) => String(x.date_iso || '').slice(0, 10) === iso); if (!day) continue;
        const w = day.weather || {}; const hs = day.hospital || {};
        return { ok: true, data: {
          times: { crew_call: t24(day.crew_call), shoot_call: t24(day.shooting_call), breakfast: t24(day.breakfast), lunch: t24(day.lunch), wrap: t24(day.est_wrap) },
          auto: { sunrise: t24(w.sunrise), sunset: t24(w.sunset), weather: [w.summary, w.high ? 'high ' + w.high : '', w.low ? 'low ' + w.low : ''].filter(Boolean).join(', '), er: [hs.name, hs.address].filter(Boolean).join(', ') },
          locations: (day.locations || []).map((l) => ({ name: l.name || '', address: l.address || '', parking: l.parking || '', notes: l.notes || '' })),
          scenes: (day.scenes || []).map((x) => ({ scene: x.scene || '', set: x.set || '', dn: x.dn || '', pages: x.pages || '', cast: x.cast || '', location: x.location || '' })),
          cast: (day.cast || []).map((c) => ({ ...splitName(c.name || ''), character: c.character || '', status: c.status || 'W', call: t24(c.call), phone: c.phone || '', email: c.email || '' })),
          crew: (day.crew || []).map((c) => ({ dept: c.department || 'Other', position: c.position || '', ...splitName(c.name || ''), call: t24(c.call), phone: c.phone || '', email: c.email || '' })),
          notes: day.notes || '', safety: day.safety || '' } };
      } catch (_) { /* skip a bad file */ }
    }
  }
  return { ok: false, error: 'No saved day for this date was found in Call Sheet Studio.' };
}
module.exports.callSheetDay = callSheetDay;
