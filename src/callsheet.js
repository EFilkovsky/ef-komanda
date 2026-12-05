// Call sheets: one per project per day. Saved in the book. The page you see on screen and the PDF come from the same html().
const D = require('./data');
const q = (...a) => D.q(...a);
const one = (...a) => D.one(...a);
const run = (...a) => D.run(...a);

const N = require('./names');
const fullName = (x) => N.joinName(x.first, x.mi, x.last) || x.name || '';
// A place on one line, the way it goes on an envelope: 350 Cliff St, Scranton, PA 18503.
const placeLine = (x) => [x.address, x.city, [x.state, x.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
// What a sheet held for a place before the street was carried over: the town alone.
const townOnly = (x) => [x.city, x.state].filter(Boolean).join(', ');
const TIMES = [
  ['crew_call', 'Crew call'],
  ['shoot_call', 'Shooting call'],
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['second_meal', 'Second meal'],
  ['first_shot', 'First shot'],
  ['wrap', 'Estimated wrap'],
  ['out', 'Out of location'],
];
const blank = () => ({
  times: {},
  auto: { sunrise: '', sunset: '', weather: '', er: '' },
  locations: [],
  scenes: [],
  cast: [],
  crew: [],
  notes: '',
  safety: '',
  seeded: false,
});

function seed(pid, date) {
  const P = D.projectGet(pid);
  const d = blank();
  if (!P) return d;
  const onDay = new Set(
    q('SELECT h.id FROM history h JOIN history_days hd ON hd.history_id=h.id WHERE h.production_id=? AND hd.date=?', pid, date).map(
      (r) => r.id
    )
  );
  const lines = P.lines.filter((l) => l.include_credit !== 0);
  const pick = onDay.size ? lines.filter((l) => onDay.has(l.id)) : lines;
  for (const l of pick) {
    if (/^cast$/i.test(l.dept))
      d.cast.push({ ...N.splitName(l.name), character: l.character || '', call: '', status: 'W', phone: l.phone || '' });
    else d.crew.push({ dept: l.dept || 'Other', position: l.position || '', ...N.splitName(l.name), call: '', phone: l.phone || '' });
  }
  d.locations = P.places.slice(0, 3).map((x) => ({ name: x.name, address: placeLine(x), parking: '', notes: '' }));
  return d;
}
// People put on the project after this sheet was saved. The sheet keeps whatever was typed into
// it, so they are reported rather than merged in, and the screen offers to add them.
// Who is on the project but not on this sheet, and was not on the project when the sheet was last
// saved: the people added to the project since. Someone on the sheet counts as on it whatever job
// the sheet gives them, so a job changed on the sheet does not offer them again. A sheet saved before
// it kept the list of who was on the project offers everyone on the project it does not list.
function missing(pid, d) {
  const have = new Set([...(d.cast || []), ...(d.crew || [])].map((x) => N.key(fullName(x))));
  const known = new Set(Array.isArray(d.known) ? d.known : []);
  const out = [];
  for (const l of (D.projectGet(pid) || { lines: [] }).lines) {
    if (l.include_credit === 0) continue;
    if (known.has(l.person_id) || have.has(N.key(l.name))) continue;
    out.push({
      cast: /^cast$/i.test(l.dept || ''),
      ...N.splitName(l.name),
      dept: l.dept || 'Other',
      position: l.position || '',
      phone: l.phone || '',
      character: l.character || '',
      status: 'W',
      call: '',
    });
  }
  return out;
}
function get(pid, date) {
  const r = one('SELECT data FROM callsheets WHERE production_id=? AND date=?', pid, date);
  // A damaged row must not stop the call sheet opening; an empty one can be filled in again.
  let saved = null;
  if (r) {
    try {
      saved = JSON.parse(r.data);
    } catch {
      saved = null;
    }
  }
  if (r && saved && typeof saved === 'object') {
    const d = { ...blank(), ...saved, saved: true };
    for (const k of ['cast', 'crew'])
      d[k] = d[k].map((x) => (x.first || x.last || !x.name ? x : { ...N.splitName(x.name), ...x, name: undefined }));
    // A sheet saved before the street was carried over holds the town alone for a place of the
    // project. Where it still says exactly that, show the whole address. Anything typed is kept.
    const places = (D.projectGet(pid) || { places: [] }).places;
    d.locations = (d.locations || []).map((x) => {
      const pl = places.find((y) => y.name === x.name);
      return pl && x.address && x.address === townOnly(pl) && placeLine(pl) !== x.address ? { ...x, address: placeLine(pl) } : x;
    });
    d.newPeople = missing(pid, d);
    return d;
  }
  const fresh = { ...seed(pid, date), saved: false };
  return { ...fresh, newPeople: [] };
}
function save(pid, date, data) {
  const rest = { ...data };
  delete rest.saved;
  delete rest.newPeople; // both are worked out on reading, never stored
  for (const k of ['cast', 'crew']) rest[k] = (rest[k] || []).map(({ pick, ...x }) => x);
  // Who is on the project as the sheet is saved, so that it can tell later who was added since.
  const known = [...new Set((D.projectGet(pid) || { lines: [] }).lines.map((l) => l.person_id))];
  run(
    'INSERT INTO callsheets(production_id,date,data,updated) VALUES(?,?,?,?) ON CONFLICT(production_id,date) DO UPDATE SET data=excluded.data, updated=excluded.updated',
    pid,
    date,
    JSON.stringify({ ...rest, seeded: true, known }),
    new Date().toISOString()
  );
  // dayAdded: the sheet was for a day the project did not have, which is added now. Undo cannot
  // carry that over, so the api ends Undo then (see KEPT in book.js).
  const had = one('SELECT 1 FROM prod_days WHERE production_id=? AND date=?', pid, date);
  D.dayAdd(pid, date, 'Call sheet');
  return had ? { ok: true } : { ok: true, dayAdded: true };
}
function days(pid, known) {
  const P = known || D.projectGet(pid);
  if (!P) return [];
  const made = new Set(q('SELECT date FROM callsheets WHERE production_id=?', pid).map((r) => r.date));
  return P.dayRows.map((r, i) => ({ date: r.date, n: i + 1, made: made.has(r.date) }));
}
function copy(pid, from, to) {
  // The sun and the weather belong to the day they were looked up for. The hospital belongs to
  // the place, so it goes along.
  const d = get(pid, from);
  return save(pid, to, { ...d, auto: { ...(d.auto || {}), sunrise: '', sunset: '', weather: '' } });
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const nice = (iso) => {
  const [y, m, dd] = iso.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
};
const t12 = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
  if (!m) return v || '';
  let h = +m[1];
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return h + ':' + m[2] + ' ' + ap;
};
const PAGES = { letter: ['8.5in', '11in'], a4: ['210mm', '297mm'], legal: ['8.5in', '14in'] };
const LAYOUT = { classic: { fs: 10.5, pad: 7, gap: 14 }, compact: { fs: 9, pad: 4, gap: 8 }, big: { fs: 13, pad: 9, gap: 18 } };

function html(pid, date, data, o = {}) {
  // The project is read once and handed to days(); this runs on every keystroke in the editor.
  const real = D.projectGet(pid);
  const P = real || { name: '' };
  const d = { ...blank(), ...data };
  const pg = PAGES[o.page] || PAGES.letter;
  const L = LAYOUT[o.layout] || LAYOUT.classic;
  const dayList = real ? days(pid, real) : [];
  const dayNo = (dayList.find((x) => x.date === date) || {}).n;
  const total = dayList.length;
  const tf = (v) => (o.time24 ? (/^\d{1,2}:\d{2}$/.test(v || '') ? v.padStart(5, '0') : v || '') : t12(v));
  const tbl = (head, rows) =>
    rows.length
      ? `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`
      : '';
  const sec = (title, body) => (body ? `<h3>${title}</h3>${body}` : '');
  const times = TIMES.filter(([k]) => d.times[k])
    .map(([k, l]) => `<div class="t"><small>${l}</small><b>${esc(tf(d.times[k]))}</b></div>`)
    .join('');
  const a = d.auto;
  const fill = [
    ['Sunrise', tf(a.sunrise)],
    ['Sunset', tf(a.sunset)],
    ['Weather', a.weather],
    ['Nearest hospital', a.er],
  ]
    .filter((x) => x[1])
    .map(([l, v]) => `<div class="t w"><small>${l}</small><b>${esc(v)}</b></div>`)
    .join('');
  const crewBy = {};
  for (const c of d.crew) (crewBy[c.dept || 'Other'] ||= []).push(c);
  const css = `@page{size:${pg[0]} ${pg[1]};margin:0}*{box-sizing:border-box}body{margin:0;background:${o.print ? '#fff' : '#d8d6d2'};font:${L.fs}pt Inter,Helvetica,Arial,sans-serif;color:#111}
.paper{width:${pg[0]};min-height:${pg[1]};background:#fff;margin:${o.print ? 0 : '0 auto'};padding:0.5in;position:relative}
.head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #c8412b;padding-bottom:${L.pad}px}.head h1{margin:0;font:700 ${L.fs * 2.1}pt Georgia,serif}.head div{text-align:right;font-size:${L.fs}pt}
h3{margin:${L.gap}px 0 4px;font:700 ${L.fs * 0.85}pt Inter,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#c8412b;border-bottom:1px solid #ddd}
.times{display:flex;flex-wrap:wrap;gap:6px;margin-top:${L.gap}px}.t{border:1px solid #ccc;padding:${L.pad - 2}px ${L.pad + 2}px;min-width:1.15in}.t small{display:block;font-size:${L.fs * 0.75}pt;color:#666;text-transform:uppercase}.t b{font-size:${L.fs * 1.25}pt}.t.w{background:#faf6f2}
table{width:100%;border-collapse:collapse;margin:2px 0}th{background:#f1eeea;text-align:left;font-size:${L.fs * 0.8}pt;text-transform:uppercase;letter-spacing:.05em}th,td{border:1px solid #ccc;padding:${L.pad / 2}px ${L.pad}px;vertical-align:top}
.note{white-space:pre-wrap}.foot{position:absolute;left:0.5in;right:0.5in;bottom:0.25in;font-size:7pt;color:#888;display:flex;justify-content:space-between}.safe{border:2px solid #c8412b;padding:6px 8px;margin-top:${L.gap}px}`;
  const body = `<div class="paper"><div class="head"><div><div style="font-size:${L.fs * 0.9}pt;letter-spacing:.12em;color:#c8412b;font-weight:700">CALL SHEET</div><h1>${esc(P.name)}</h1></div><div><b>${date ? nice(date) : ''}</b><br>${dayNo ? `Day ${dayNo} of ${total}` : ''}</div></div>
${times || fill ? `<div class="times">${times}${fill}</div>` : ''}
${sec(
  'Locations',
  tbl(
    ['Location', 'Address', 'Parking', 'Notes'],
    d.locations.filter((x) => x.name || x.address).map((x) => [x.name, x.address, x.parking, x.notes])
  )
)}
${d.safety ? `<div class="safe"><b>Safety</b><div class="note">${esc(d.safety)}</div></div>` : ''}
${sec(
  'Scenes',
  tbl(
    ['Scene', 'Set', 'D/N', 'Pages', 'Cast', 'Location'],
    d.scenes.filter((x) => x.scene || x.set).map((x) => [x.scene, x.set, x.dn, x.pages, x.cast, x.location])
  )
)}
${sec(
  'Cast',
  tbl(
    ['Name', 'Character', 'Status', 'Call', 'Phone'],
    d.cast.filter((x) => fullName(x)).map((x) => [fullName(x), x.character, x.status, tf(x.call), x.phone])
  )
)}
${
  Object.keys(crewBy).length
    ? '<h3>Crew</h3>' +
      Object.entries(crewBy)
        .map(([k, v]) =>
          tbl(
            [esc(k), 'Name', 'Call', 'Phone'],
            v.map((x) => [x.position, fullName(x), tf(x.call), x.phone])
          )
        )
        .join('')
    : ''
}
${sec('Notes', d.notes ? `<div class="note">${esc(d.notes)}</div>` : '')}
<div class="foot"><span>${esc(P.name)} \u00b7 ${esc(date)}</span><span>Made with EF Komanda \u00b7 eyalf.com</span></div></div>`;
  return `<html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
}
// The same call sheet as a Word document (.docx), laid out like the paper: the same parts in the
// same order, the same words and the same page and text size. "Save Word" and "Attach Word" used
// to save the web page above under a .doc name, which is not a Word file.
const DX = require('./docx');
const PAGE_TWIPS = { letter: [12240, 15840], a4: [11906, 16838], legal: [12240, 20160] };
function docx(pid, date, data, o = {}) {
  const real = D.projectGet(pid);
  const P = real || { name: '' };
  const d = { ...blank(), ...data };
  const list = (k) => (Array.isArray(d[k]) ? d[k].filter((x) => x && typeof x === 'object') : []);
  const [pw, ph] = PAGE_TWIPS[o.page] || PAGE_TWIPS.letter;
  const L = LAYOUT[o.layout] || LAYOUT.classic;
  const dayList = real ? days(pid, real) : [];
  const dayNo = (dayList.find((x) => x.date === date) || {}).n;
  const total = dayList.length;
  // the same as html() writes them
  const tf = (v) => (o.time24 ? (/^\d{1,2}:\d{2}$/.test(v || '') ? v.padStart(5, '0') : v || '') : t12(v));
  const RED = 'C8412B';
  const fs = L.fs;
  const width = pw - 2 * 720;
  const px = (n) => Math.round(n * 15); // a pixel of the paper on screen, in twips
  const room = { top: px(L.pad / 2), bottom: px(L.pad / 2), left: px(L.pad), right: px(L.pad) };
  const text = (t, r = {}, p = {}) => DX.para([DX.run(t, { size: fs, ...r })], p);
  const heading = (t) =>
    text(
      t,
      { b: true, caps: true, color: RED, size: fs * 0.85, spacing: fs * 0.1 },
      { before: px(L.gap), after: 60, keepNext: true, border: { bottom: { sz: 4, color: 'DDDDDD' } } }
    );
  const grid = (head, rows, weights) =>
    DX.table(
      DX.widths(width, weights),
      [
        {
          head: true,
          cells: head.map((x) => ({ fill: 'F1EEEA', body: text(x, { b: true, caps: true, size: fs * 0.8, spacing: fs * 0.04 }) })),
        },
        ...rows.map((r) => ({ cells: r.map((c) => ({ body: text(c) })) })),
      ],
      { border: 'CCCCCC', margin: room }
    );
  const out = [];
  // CALL SHEET and the project on the left, the day on the right, a red line under both
  const under = { bottom: { sz: 24, color: RED } };
  out.push(
    DX.table(
      DX.widths(width, [62, 38]),
      [
        {
          cells: [
            {
              valign: 'bottom',
              borders: under,
              body:
                text('CALL SHEET', { b: true, color: RED, size: fs * 0.9, spacing: fs * 0.11 }) +
                text(P.name, { b: true, font: 'Georgia', size: fs * 2.1 }),
            },
            {
              valign: 'bottom',
              borders: under,
              body:
                text(date ? nice(date) : '', { b: true }, { align: 'right' }) +
                text(dayNo ? `Day ${dayNo} of ${total}` : '', {}, { align: 'right' }),
            },
          ],
        },
      ],
      { margin: { bottom: px(L.pad) } }
    )
  );
  // the call times, then what was looked up, in boxes four to a row
  const times = d.times && typeof d.times === 'object' ? d.times : {};
  const a = d.auto && typeof d.auto === 'object' ? d.auto : {};
  const boxes = [
    ...TIMES.filter(([k]) => times[k]).map(([k, l]) => [l, tf(times[k]), '']),
    ...[
      ['Sunrise', tf(a.sunrise)],
      ['Sunset', tf(a.sunset)],
      ['Weather', a.weather],
      ['Nearest hospital', a.er],
    ]
      .filter((x) => x[1])
      .map(([l, v]) => [l, v, 'FAF6F2']),
  ];
  if (boxes.length) {
    const rows = [];
    for (let i = 0; i < boxes.length; i += 4) {
      const row = boxes.slice(i, i + 4);
      rows.push({
        // the last box of a short row takes the rest of it: a hospital's name and address is long
        cells: row.map((b, j) => ({
          fill: b[2],
          span: j === row.length - 1 ? 5 - row.length : 1,
          body: text(b[0], { caps: true, color: '666666', size: fs * 0.75 }) + text(b[1], { b: true, size: fs * 1.25 }),
        })),
      });
    }
    out.push(DX.spacer(px(L.gap)), DX.table(DX.widths(width, [1, 1, 1, 1]), rows, { border: 'CCCCCC', margin: room }));
  }
  const places = list('locations').filter((x) => x.name || x.address);
  if (places.length)
    out.push(
      heading('Locations'),
      grid(
        ['Location', 'Address', 'Parking', 'Notes'],
        places.map((x) => [x.name, x.address, x.parking, x.notes]),
        [24, 36, 20, 20]
      )
    );
  if (d.safety)
    out.push(
      DX.spacer(px(L.gap)),
      DX.table([width], [{ cells: [{ body: text('Safety', { b: true }) + text(d.safety) }] }], {
        border: RED,
        sz: 16,
        margin: { top: px(6), bottom: px(6), left: px(8), right: px(8) },
      })
    );
  const scenes = list('scenes').filter((x) => x.scene || x.set);
  if (scenes.length)
    out.push(
      heading('Scenes'),
      grid(
        ['Scene', 'Set', 'D/N', 'Pages', 'Cast', 'Location'],
        scenes.map((x) => [x.scene, x.set, x.dn, x.pages, x.cast, x.location]),
        [10, 30, 8, 10, 20, 22]
      )
    );
  const cast = list('cast').filter((x) => fullName(x));
  if (cast.length)
    out.push(
      heading('Cast'),
      grid(
        ['Name', 'Character', 'Status', 'Call', 'Phone'],
        cast.map((x) => [fullName(x), x.character, x.status, tf(x.call), x.phone]),
        [28, 26, 12, 12, 22]
      )
    );
  const crewBy = {};
  for (const c of list('crew')) (crewBy[c.dept || 'Other'] ||= []).push(c);
  const depts = Object.entries(crewBy);
  if (depts.length) {
    out.push(heading('Crew'));
    depts.forEach(([k, v], i) => {
      if (i) out.push(DX.spacer(px(4)));
      out.push(
        grid(
          [k, 'Name', 'Call', 'Phone'],
          v.map((x) => [x.position, fullName(x), tf(x.call), x.phone]),
          [32, 30, 14, 24]
        )
      );
    });
  }
  if (d.notes) out.push(heading('Notes'), text(d.notes));
  return DX.doc({
    title: `${P.name} call sheet ${date}`,
    page: { w: pw, h: ph },
    margin: 720,
    font: 'Arial',
    size: fs,
    footer: [`${P.name} · ${date}`, 'Made with EF Komanda · eyalf.com'],
    body: out.join(''),
  });
}
// Filled in for you: sunrise, sunset, weather and the closest ER. Needs the internet.
const UA = { 'User-Agent': 'EFKomanda/' + require('../package.json').version + ' (+https://www.eyalf.com)' };
const jget = async (u, init = {}) => {
  const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(12000), ...init });
  if (!r.ok) throw new Error(new URL(u).hostname + ' answered ' + r.status);
  return r.json();
};
// The nearest hospital is asked of OpenStreetMap's Overpass service with a plain request, the way
// curl or wget asks: only the headers given here. fetch() adds headers that only a web page sends
// (Sec-Fetch-Mode, Accept-Language: *), and since April 2026 the Overpass servers turn away requests
// that look like a web page and do not say where they come from. The service's rules ask for a
// User-Agent that names the app and a Referer. Kept on an object so that tests can stand in for it.
const net = {
  post(url, body, headers, ms) {
    const u = new URL(url);
    const web = require(u.protocol === 'http:' ? 'http' : 'https'); // http only for a test's own server
    return new Promise((resolve, reject) => {
      let done = false;
      const end = (fn, v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        fn(v);
      };
      const req = web.request(
        {
          method: 'POST',
          hostname: u.hostname,
          port: u.port || undefined,
          path: u.pathname + u.search,
          headers: { ...headers, 'Content-Length': Buffer.byteLength(body) },
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (text += c));
          res.on('end', () => {
            if (res.statusCode !== 200) end(reject, new Error(u.hostname + ' answered ' + res.statusCode));
            else
              try {
                end(resolve, JSON.parse(text));
              } catch {
                end(reject, new Error(u.hostname + ' did not answer with data'));
              }
          });
          res.on('error', (e) => end(reject, e));
        }
      );
      const timer = setTimeout(() => {
        req.destroy();
        end(reject, new Error(u.hostname + ' did not answer within ' + Math.round(ms / 1000) + ' seconds'));
      }, ms);
      req.on('error', (e) => end(reject, new Error(u.hostname + ': ' + e.message)));
      req.end(body);
    });
  },
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};
const FROM = { ...UA, Referer: 'https://www.eyalf.com/', Accept: 'application/json' };
const WX = {
  0: 'Clear',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Cloudy',
  45: 'Fog',
  48: 'Fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  80: 'Showers',
  81: 'Showers',
  82: 'Heavy showers',
  95: 'Thunderstorms',
  96: 'Thunderstorms',
  99: 'Thunderstorms',
};
const hav = (a, b, c, d) => {
  const r = Math.PI / 180,
    x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(x));
};
async function lookup(pid, date, data) {
  const loc = (data.locations || []).find((l) => l.address || l.name);
  if (!loc) return { ok: false, error: 'Add a location with an address first (Locations tab).' };
  try {
    let g = [];
    for (const q of [loc.address, loc.name, (loc.address || '').split(',').slice(-2).join(',')].filter(Boolean)) {
      g = await jget('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'json', limit: '1' }));
      if (g[0]) break;
    }
    if (!g[0]) return { ok: false, error: 'Could not find that address.' };
    const lat = +g[0].lat,
      lon = +g[0].lon;
    const auto = {};
    // The archive service runs several days behind, so yesterday is in neither place if we pick
    // by "is it in the past". The forecast service serves the last 90 days as well as ahead, so
    // only genuinely old shoots go to the archive.
    const cut = new Date();
    cut.setDate(cut.getDate() - 80);
    const old = date < cut.toISOString().slice(0, 10);
    const base = old ? 'https://archive-api.open-meteo.com/v1/archive?' : 'https://api.open-meteo.com/v1/forecast?';
    const weather = async () => {
      try {
        const w = await jget(
          base +
            new URLSearchParams({
              latitude: lat,
              longitude: lon,
              start_date: date,
              end_date: date,
              daily: 'sunrise,sunset,weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
              temperature_unit: 'fahrenheit',
              timezone: 'auto',
            })
        );
        const dd = w.daily || {};
        const off = w.utc_offset_seconds,
          zone = w.timezone;
        const tm = (s) => {
          if (!s) return '';
          const raw = String(s).slice(11, 16);
          try {
            if (zone && typeof off === 'number') {
              const inst = Date.parse(String(s).slice(0, 16) + ':00Z') - off * 1000;
              const p = new Intl.DateTimeFormat('en-GB', {
                timeZone: zone,
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23',
              }).format(new Date(inst));
              if (/^\d\d:\d\d$/.test(p)) return p;
            }
          } catch (_) {
            /* use the raw time */
          }
          return raw;
        };
        auto.sunrise = tm((dd.sunrise || [])[0]);
        auto.sunset = tm((dd.sunset || [])[0]);
        if ((dd.weather_code || [])[0] != null)
          auto.weather =
            `${WX[dd.weather_code[0]] || 'Weather'}, high ${Math.round(dd.temperature_2m_max[0])}\u00b0 low ${Math.round(dd.temperature_2m_min[0])}\u00b0F` +
            (dd.precipitation_probability_max && dd.precipitation_probability_max[0] != null
              ? `, ${dd.precipitation_probability_max[0]}% rain`
              : '');
      } catch (_) {
        /* weather is optional */
      }
    };
    // The nearest hospital, from OpenStreetMap. A small circle is asked first: it answers
    // quickly, and anything inside it is nearer than anything outside it. Only when that circle
    // is empty is the wide one asked. A service that does not answer is not asked again straight
    // away. When the Overpass service gives nothing, OpenStreetMap's place search (the one that
    // found the address a moment ago) is asked for hospitals in a box around the place. Why no
    // hospital came back is written in komanda.log; the screen says the hospital is missing.
    const nearest = (list) => {
      let best = null;
      for (const x of list) {
        if (x.lat == null || x.lon == null || !x.name) continue;
        const d = hav(lat, lon, +x.lat, +x.lon);
        if (!best || d < best.d) best = { ...x, d };
      }
      return best;
    };
    const overpass = async () => {
      for (const metres of [12000, 40000]) {
        const o = await net.post(
          'https://overpass-api.de/api/interpreter',
          'data=' +
            encodeURIComponent(
              `[out:json][timeout:20];nwr["amenity"="hospital"]["emergency"!="no"](around:${metres},${lat},${lon});out center 60;`
            ),
          { ...FROM, 'Content-Type': 'application/x-www-form-urlencoded' },
          25000
        );
        const best = nearest(
          (o.elements || []).map((e) => {
            const t = e.tags || {};
            return {
              lat: e.lat != null ? e.lat : (e.center || {}).lat,
              lon: e.lon != null ? e.lon : (e.center || {}).lon,
              name: t.name,
              street: [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '),
            };
          })
        );
        if (best) return best;
      }
      return null;
    };
    const search = async () => {
      // About 17 km, then about 45 km, each way. The search allows a search by kind of place only
      // inside a box, and asks for no more than one request a second.
      for (const deg of [0.15, 0.4]) {
        await net.wait(1100);
        const w = deg / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
        const found = await jget(
          'https://nominatim.openstreetmap.org/search?' +
            new URLSearchParams({
              q: '[hospital]',
              format: 'jsonv2',
              viewbox: [lon - w, lat + deg, lon + w, lat - deg].map((n) => n.toFixed(5)).join(','),
              bounded: '1',
              limit: '40',
              addressdetails: '1',
              extratags: '1',
            }),
          { headers: FROM }
        );
        const best = nearest(
          (Array.isArray(found) ? found : [])
            .filter((x) => (x.category || x.class) === 'amenity' && x.type === 'hospital' && (x.extratags || {}).emergency !== 'no')
            .map((x) => {
              const a = x.address || {};
              return {
                lat: x.lat,
                lon: x.lon,
                name: x.name || String(x.display_name || '').split(',')[0],
                street: [a.house_number, a.road].filter(Boolean).join(' '),
              };
            })
        );
        if (best) return best;
      }
      return null;
    };
    const why = [];
    const hospital = async () => {
      let best = null;
      for (const way of [
        { name: 'overpass-api.de', ask: overpass },
        { name: 'nominatim.openstreetmap.org', ask: search },
      ]) {
        try {
          best = await way.ask();
          if (best) break;
          why.push(way.name + ' found no hospital near the place');
        } catch (e) {
          why.push(String((e && e.message) || e));
        }
      }
      if (best) auto.er = `${best.name}${best.street ? ', ' + best.street : ''} (${best.d.toFixed(1)} mi)`;
    };
    // Side by side. One after the other, a slow answer from either made the whole look-up take
    // most of half a minute.
    await Promise.all([weather(), hospital()]);
    const note = auto.er ? undefined : 'no hospital: ' + why.join('; ');
    return Object.keys(auto).length ? { ok: true, auto, note } : { ok: false, error: 'Nothing came back. Try again in a minute.', note };
  } catch (e) {
    return { ok: false, error: 'Could not look that up. Check your internet.' };
  }
}
module.exports = { get, save, days, copy, html, docx, lookup, missing, net };
