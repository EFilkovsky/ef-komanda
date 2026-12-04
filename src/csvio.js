// CSV in and out for locations and projects. People use the contacts importer in io.js.
const fs = require('fs');
const D = require('./data');
const { parseCSV } = require('./io');
const XL = require('./xlsx');
const SW = require('./safewrite');
// Excel and Sheets treat a cell starting with = + - @ (or a tab or return) as a formula, so a
// crew member entered as "=cmd|..." would run when someone opens the sheet we emailed them.
// A leading apostrophe is the usual cure: the spreadsheet shows the text and runs nothing.
const RISKY = /^[=+\-@\t\r]/;
const cell = (v) => {
  v = String(v == null ? '' : v);
  if (RISKY.test(v)) v = "'" + v;
  return /["\,\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
};
const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const writeCsv = (file, head, rows) => SW.writeAtomic(file, '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
function table(file) { const t = /\.xlsx$/i.test(file) ? XL.read(file) : parseCSV(fs.readFileSync(file, 'utf8')); if (t.length < 2) return []; const h = t[0].map(key);
  return t.slice(1).map((r) => { const o = {}; h.forEach((k, i) => { o[k] = (r[i] || '').trim(); }); return o; }); }
const g = (o, ...ks) => { for (const k of ks) if (o[k]) return o[k]; return ''; };
const abbr = (s) => (s.length === 2 ? s.toUpperCase() : s);

function locationsTable(ids) {
  const ls = D.locationsAll().concat(D.locationsAll({ archived: true })).filter((l) => !ids || !ids.length || ids.includes(l.id)).filter((l, i, a) => a.findIndex((x) => x.id === l.id) === i);
  return { title: 'Locations', head: ['Name', 'Address', 'City', 'State', 'ZIP', 'Kind', 'Tags', 'Notes'], rows: ls.map((l) => [l.name, l.address, l.city, l.state, l.zip, l.type, Array.isArray(l.tags) ? l.tags.join(', ') : l.tags, l.notes]) };
}
function locationRows(file) {
  const have = new Set(D.locationsAll().map((l) => key(l.name) + '|' + key(l.address)));
  return table(file).filter((o) => g(o, 'name', 'location')).map((o) => { const r = { name: g(o, 'name', 'location'), address: g(o, 'address', 'street', 'streetaddress'), city: g(o, 'city'), state: abbr(g(o, 'state')), zip: g(o, 'zip', 'zipcode', 'postalcode').replace(/\D/g, '').slice(0, 5), type: g(o, 'kind', 'type'), tags: g(o, 'tags'), notes: g(o, 'notes') }; r.same = have.has(key(r.name) + '|' + key(r.address)); return r; });
}
function locationsApply(rows) { let added = 0, skipped = 0; D.tx(() => { for (const r of rows || []) { if (r.same) { skipped++; continue; } const s = D.locationSave({ name: r.name, address: r.address, city: r.city, state: r.state, zip: r.zip, type: r.type, tags: r.tags, notes: r.notes }); if (s.ok) added++; else skipped++; } }); return { ok: true, added, skipped }; }

function projectsTable(ids) {
  const ps = D.projectsAll().concat(D.projectsAll({ archived: true })).filter((p) => !ids || !ids.length || ids.includes(p.id));
  return { title: 'Projects', head: ['Name', 'Type', 'Days', 'Locations'], rows: ps.map((p) => { const f = D.projectGet(p.id); return [p.name, p.type, f.dayRows.map((d) => d.date).join('; '), f.places.map((x) => x.name).join('; ')]; }) };
}
function projectRows(file) {
  const have = new Set(D.projectsAll().map((p) => key(p.name)));
  return table(file).filter((o) => g(o, 'name', 'project')).map((o) => ({ name: g(o, 'name', 'project'), type: g(o, 'type'), days: g(o, 'days', 'dates').split(/[;|]/).map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)), locations: g(o, 'locations', 'location').split(/[;|]/).map((x) => x.trim()).filter(Boolean), same: have.has(key(g(o, 'name', 'project'))) }));
}
function projectsApply(rows) {
  let added = 0, skipped = 0; const locs = D.locationsAll();
  D.tx(() => { for (const r of rows || []) { if (r.same) { skipped++; continue; } const p = D.projectSave({ name: r.name, type: r.type }); if (!p.ok) { skipped++; continue; }
    for (const d of r.days) D.dayAdd(p.id, d, 'CSV file');
    for (const n of r.locations) { let l = locs.find((x) => key(x.name) === key(n)); if (!l) { const s = D.locationSave({ name: n }); l = { id: s.id, name: n }; locs.push(l); } D.projectPlaceAdd(p.id, l.id, 1); }
    added++; } });
  return { ok: true, added, skipped };
}
module.exports = { locationsTable, locationRows, locationsApply, projectsTable, projectRows, projectsApply };

// One writer for every list: csv, xlsx or the HTML used for PDF.
const htmlEsc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function writeTable(file, fmt, t) {
  if (fmt === 'xlsx') XL.write(file, t.title, [t.head, ...t.rows]); else writeCsv(file, t.head, t.rows); return { ok: true, count: t.rows.length };
}
function tableHtml(t) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:landscape;margin:12mm}body{font:11px Arial,sans-serif;color:#111}h1{font:20px Georgia,serif;margin:0 0 2px}p{margin:0 0 8px;color:#666}table{border-collapse:collapse;width:100%}th{text-align:left;background:#c8412b;color:#fff;padding:4px 6px}td{padding:4px 6px;border-bottom:1px solid #ddd}tr:nth-child(even) td{background:#f6f3ef}.f{margin-top:10px;color:#888;font-size:10px}</style></head><body><h1>EF Komanda: ${htmlEsc(t.title)}</h1><p>${t.rows.length} ${t.rows.length === 1 ? 'row' : 'rows'}  ·  ${new Date().toLocaleDateString('en-US')}</p><table><thead><tr>${t.head.map((x) => `<th>${htmlEsc(x)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${htmlEsc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><div class="f">Made with EF Komanda, free from eyalf.com</div></body></html>`;
}
module.exports.writeTable = writeTable; module.exports.tableHtml = tableHtml;
