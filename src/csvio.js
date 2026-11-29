// CSV in and out for locations and projects. People use the contacts importer in io.js.
const fs = require('fs');
const D = require('./data');
const { parseCSV } = require('./io');
const cell = (v) => { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const write = (file, head, rows) => fs.writeFileSync(file, '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
function table(file) { const t = parseCSV(fs.readFileSync(file, 'utf8')); if (t.length < 2) return []; const h = t[0].map(key);
  return t.slice(1).map((r) => { const o = {}; h.forEach((k, i) => { o[k] = (r[i] || '').trim(); }); return o; }); }
const g = (o, ...ks) => { for (const k of ks) if (o[k]) return o[k]; return ''; };
const abbr = (s) => (s.length === 2 ? s.toUpperCase() : s);

function locationsExport(file) {
  const ls = D.locationsAll(); write(file, ['Name', 'Address', 'City', 'State', 'ZIP', 'Kind', 'Tags', 'Notes'], ls.map((l) => [l.name, l.address, l.city, l.state, l.zip, l.type, Array.isArray(l.tags) ? l.tags.join(', ') : l.tags, l.notes])); return { ok: true, count: ls.length };
}
function locationRows(file) {
  const have = new Set(D.locationsAll().map((l) => key(l.name) + '|' + key(l.address)));
  return table(file).filter((o) => g(o, 'name', 'location')).map((o) => { const r = { name: g(o, 'name', 'location'), address: g(o, 'address', 'street', 'streetaddress'), city: g(o, 'city'), state: abbr(g(o, 'state')), zip: g(o, 'zip', 'zipcode', 'postalcode').replace(/\D/g, '').slice(0, 5), type: g(o, 'kind', 'type'), tags: g(o, 'tags'), notes: g(o, 'notes') }; r.same = have.has(key(r.name) + '|' + key(r.address)); return r; });
}
function locationsApply(rows) { let added = 0, skipped = 0; for (const r of rows) { if (r.same) { skipped++; continue; } D.locationSave({ name: r.name, address: r.address, city: r.city, state: r.state, zip: r.zip, type: r.type, tags: r.tags, notes: r.notes }); added++; } return { ok: true, added, skipped }; }

function projectsExport(file) {
  const ps = D.projectsAll(); write(file, ['Name', 'Type', 'Days', 'Locations'], ps.map((p) => { const f = D.projectGet(p.id); return [p.name, p.type, f.dayRows.map((d) => d.date).join('; '), f.places.map((x) => x.name).join('; ')]; })); return { ok: true, count: ps.length };
}
function projectRows(file) {
  const have = new Set(D.projectsAll().map((p) => key(p.name)));
  return table(file).filter((o) => g(o, 'name', 'project')).map((o) => ({ name: g(o, 'name', 'project'), type: g(o, 'type'), days: g(o, 'days', 'dates').split(/[;|]/).map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)), locations: g(o, 'locations', 'location').split(/[;|]/).map((x) => x.trim()).filter(Boolean), same: have.has(key(g(o, 'name', 'project'))) }));
}
function projectsApply(rows) {
  let added = 0, skipped = 0; const locs = D.locationsAll();
  for (const r of rows) { if (r.same) { skipped++; continue; } const p = D.projectSave({ name: r.name, type: r.type }); if (!p.ok) { skipped++; continue; }
    for (const d of r.days) D.dayAdd(p.id, d, 'CSV file');
    for (const n of r.locations) { let l = locs.find((x) => key(x.name) === key(n)); if (!l) { const s = D.locationSave({ name: n }); l = { id: s.id, name: n }; locs.push(l); } D.projectPlaceAdd(p.id, l.id, 1); }
    added++; }
  return { ok: true, added, skipped };
}
module.exports = { locationsExport, locationRows, locationsApply, projectsExport, projectRows, projectsApply };
