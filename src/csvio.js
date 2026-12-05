// CSV in and out for locations and projects. People use the contacts importer in io.js.
const D = require('./data');
const { parseCSV, readText, unguard } = require('./io');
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
const { key } = require('./names');
const writeCsv = (file, head, rows) =>
  SW.writeAtomic(file, '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n');
function table(file) {
  const t = /\.xlsx$/i.test(file) ? XL.read(file) : parseCSV(readText(file));
  if (t.length < 2) return [];
  const h = t[0].map(key);
  return t.slice(1).map((r) => {
    const o = {};
    h.forEach((k, i) => {
      o[k] = unguard((r[i] || '').trim());
    });
    return o;
  });
}
const g = (o, ...ks) => {
  for (const k of ks) if (o[k]) return o[k];
  return '';
};
const C = require('../renderer/caps');
// "park;exterior; water" in a Tags cell is three tags.
const tagList = (s) =>
  [
    ...new Set(
      String(s || '')
        .split(/[;|,]/)
        .map((x) => x.trim())
        .filter(Boolean)
    ),
  ].join(', ');
// A project's kind, in the app's own words where it has one. Anything else is kept as written.
const KIND_WORD = {
  feature: 'Feature film',
  'feature film': 'Feature film',
  short: 'Short film',
  'short film': 'Short film',
  commercial: 'Commercial',
  'music video': 'Music video',
  event: 'Event',
  other: 'Other',
};
const kindWord = (s) => {
  const t = String(s || '').trim();
  return KIND_WORD[t.toLowerCase()] || t;
};

function locationsTable(ids) {
  const ls = D.locationsAll()
    .concat(D.locationsAll({ archived: true }))
    .filter((l) => !ids || !ids.length || ids.includes(l.id))
    .filter((l, i, a) => a.findIndex((x) => x.id === l.id) === i);
  return {
    title: 'Locations',
    head: ['Name', 'Address', 'City', 'State', 'ZIP', 'Kind', 'Tags', 'Notes'],
    rows: ls.map((l) => [l.name, l.address, l.city, l.state, l.zip, l.type, Array.isArray(l.tags) ? l.tags.join(', ') : l.tags, l.notes]),
  };
}
function locationRows(file) {
  const have = new Set(D.locationsAll().map((l) => key(l.name) + '|' + key(l.address)));
  return table(file)
    .filter((o) => g(o, 'name', 'location'))
    .map((o) => {
      const r = {
        name: g(o, 'name', 'location'),
        address: C.fixCase(g(o, 'address', 'street', 'streetaddress'), { street: true }),
        city: C.fixCase(g(o, 'city')),
        state: C.fixState(g(o, 'state')),
        zip: ((z) => (/^\d{5}(-\d{4})?$/.test(z) ? z.slice(0, 5) : z))(g(o, 'zip', 'zipcode', 'postalcode', 'postcode').trim()),
        type: g(o, 'kind', 'type'),
        tags: tagList(g(o, 'tags')),
        notes: g(o, 'notes'),
      };
      r.same = have.has(key(r.name) + '|' + key(r.address));
      return r;
    });
}
function locationsApply(rows) {
  let added = 0,
    skipped = 0;
  D.tx(() => {
    for (const r of rows || []) {
      if (r.same) {
        skipped++;
        continue;
      }
      const s = D.locationSave({
        name: r.name,
        address: r.address,
        city: r.city,
        state: r.state,
        zip: r.zip,
        type: r.type,
        tags: r.tags,
        notes: r.notes,
      });
      if (s.ok) added++;
      else skipped++;
    }
  });
  return { ok: true, added, skipped };
}

function projectsTable(ids) {
  const ps = D.projectsAll()
    .concat(D.projectsAll({ archived: true }))
    .filter((p) => !ids || !ids.length || ids.includes(p.id));
  return {
    title: 'Projects',
    head: ['Name', 'Type', 'Days', 'Locations'],
    rows: ps.map((p) => {
      const f = D.projectGet(p.id);
      return [p.name, p.type, f.dayRows.map((d) => d.date).join('; '), f.places.map((x) => x.name).join('; ')];
    }),
  };
}
// A date cell: 2026-10-09 as typed, month/day/year, or the day number a real Excel date cell
// holds. Anything else comes back empty and is counted, so the screen can say dates were left out.
// Only a day that exists: 2026-02-30 and 13/45/2026 are shaped like dates and are not dates.
const realDay = (iso) => {
  const d = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : '';
};
function dateCell(x) {
  const t = String(x || '').trim();
  let m;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return realDay(t);
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return realDay(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`);
  if (/^\d{5}(\.\d+)?$/.test(t) && +t > 20000 && +t < 80000)
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 86400000).toISOString().slice(0, 10);
  return '';
}
function projectRows(file) {
  const have = new Set(D.projectsAll().map((p) => key(p.name)));
  return table(file)
    .filter((o) => g(o, 'name', 'project'))
    .map((o) => ({
      name: g(o, 'name', 'project'),
      type: kindWord(g(o, 'type', 'kind')),
      ...(() => {
        const cells = g(o, 'days', 'dates')
          .split(/[;|]/)
          .map((x) => x.trim())
          .filter(Boolean);
        const ok = cells.map(dateCell);
        return { days: [...new Set(ok.filter(Boolean))], badDates: ok.filter((d) => !d).length };
      })(),
      locations: g(o, 'locations', 'location')
        .split(/[;|]/)
        .map((x) => x.trim())
        .filter(Boolean),
      same: have.has(key(g(o, 'name', 'project'))),
    }));
}
function projectsApply(rows) {
  let added = 0,
    skipped = 0;
  const locs = D.locationsAll();
  D.tx(() => {
    for (const r of rows || []) {
      if (r.same) {
        skipped++;
        continue;
      }
      const p = D.projectSave({ name: r.name, type: r.type });
      if (!p.ok) {
        skipped++;
        continue;
      }
      for (const d of r.days) D.dayAdd(p.id, d, 'CSV file');
      for (const n of r.locations) {
        let l = locs.find((x) => key(x.name) === key(n));
        if (!l) {
          const s = D.locationSave({ name: n });
          l = { id: s.id, name: n };
          locs.push(l);
        }
        D.projectPlaceAdd(p.id, l.id, 1);
      }
      added++;
    }
  });
  return { ok: true, added, skipped };
}
// What a spreadsheet file holds, read from its first row: people, locations or projects. Used
// for a file dropped on the window, where nobody has said which importer it is for. Anything
// with a column that belongs to a person is people; so is anything that cannot be told.
const PERSON_COLS = [
  'first',
  'firstname',
  'givenname',
  'last',
  'lastname',
  'familyname',
  'surname',
  'phone',
  'mobile',
  'mobilephone',
  'cell',
  'phone1value',
  'email',
  'emailaddress',
  'email1value',
  'job',
  'jobtitle',
  'position',
  'department',
  'organization1title',
];
function tableKind(file) {
  if (!/\.(csv|xlsx)$/i.test(file)) return 'people';
  const t = /\.xlsx$/i.test(file) ? XL.read(file) : parseCSV(readText(file));
  const h = new Set((t[0] || []).map(key));
  const any = (...ks) => ks.some((k) => h.has(k));
  if (any(...PERSON_COLS)) return 'people';
  if (any('days', 'dates') && any('name', 'project')) return 'projects';
  if (any('name', 'location') && any('address', 'street', 'streetaddress', 'city', 'kind', 'tags')) return 'locations';
  return 'people';
}
// One writer for every list: csv, xlsx or the HTML used for PDF.
const htmlEsc = (v) =>
  String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
function writeTable(file, fmt, t) {
  if (fmt === 'xlsx') XL.write(file, t.title, [t.head, ...t.rows]);
  else writeCsv(file, t.head, t.rows);
  return { ok: true, count: t.rows.length };
}
// One cell of the table for PDF and print.
//
// A table gives each column the room its widest cell asks for, and a word with nowhere to break
// asks for its whole length. One 160-letter surname took most of the page, broke every phone
// number over three lines and pushed the last four columns off the paper. So a cell holding a
// word longer than LONG characters gets places inside that word where it may break, and is kept
// from asking for more than LONG characters of width. A cell that is only a phone number stays
// on one line. Any other cell is written as it always was.
const LONG = 40;
const tableCell = (c) => {
  const s = String(c == null ? '' : c);
  if (/^[\d() +.-]{7,22}$/.test(s)) return `<td class="k">${htmlEsc(s)}</td>`;
  if (!s.split(/\s+/).some((w) => w.length > LONG)) return `<td>${htmlEsc(s)}</td>`;
  const soft = s
    .split(/(\s+)/)
    .map((w) => (w.length > LONG ? (w.match(/.{1,10}/gu) || [w]).map(htmlEsc).join('<wbr>') : htmlEsc(w)))
    .join('');
  return `<td><div class="w">${soft}</div></td>`;
};
function tableHtml(t) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:landscape;margin:12mm}body{font:11px Arial,sans-serif;color:#111}h1{font:20px Georgia,serif;margin:0 0 2px}p{margin:0 0 8px;color:#666}table{border-collapse:collapse;width:100%}th{text-align:left;background:#c8412b;color:#fff;padding:4px 6px}td{padding:4px 6px;border-bottom:1px solid #ddd}tr:nth-child(even) td{background:#f6f3ef}.k{white-space:nowrap}.w{max-width:${LONG}ch;overflow-wrap:anywhere}.f{margin-top:10px;color:#888;font-size:10px}</style></head><body><h1>EF Komanda: ${htmlEsc(t.title)}</h1><p>${t.rows.length} ${t.rows.length === 1 ? 'row' : 'rows'}  ·  ${new Date().toLocaleDateString('en-US')}</p><table><thead><tr>${t.head.map((x) => `<th>${htmlEsc(x)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map(tableCell).join('')}</tr>`).join('')}</tbody></table><div class="f">Made with EF Komanda, free from eyalf.com</div></body></html>`;
}
module.exports = {
  locationsTable,
  locationRows,
  locationsApply,
  projectsTable,
  projectRows,
  projectsApply,
  writeTable,
  tableHtml,
  tableKind,
  dateCell,
};
