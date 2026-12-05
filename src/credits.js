// Credits: IMDb-style list and end-credits roll.
const core = require('./core');
const D = require('./data');
const { state } = core;

const ORDER = [
  'Directors',
  'Writers',
  'Cast',
  'Self',
  'Producers',
  'Composers',
  'Cinematographers',
  'Editors',
  'Casting Directors',
  'Production Designers',
  'Art Directors',
  'Set Decorators',
  'Costume Designers',
  'Makeup Department',
  'Production Managers',
  'Assistant Directors',
  'Art Department',
  'Sound Department',
  'Special Effects',
  'Visual Effects Department',
  'Stunts',
  'Camera and Electrical Department',
  'Casting Department',
  'Costume and Wardrobe Department',
  'Editorial Department',
  'Location Managers',
  'Music Department',
  'Script and Continuity Department',
  'Transportation Department',
  'Accessibility',
  'Animation Department',
  'Choreography',
  'Color Department',
  'Craft Services',
  'Dancers',
  'Health and Safety Department',
  'Intimacy Coordination',
  'Legal Department',
  'Performance and Motion Capture',
  'Production Department',
  'Production Finance and Accounting',
  'Property Department',
  'Publicity',
  'Puppetry',
  'Additional Crew',
  'Thanks',
];
const RULES = [
  // Every job with the word "director" in it has to be settled before the bare rule below, or a
  // 1st assistant director ends up credited as the director of the film.
  [/director of photography|cinematograph|\bdp\b|\bdop\b/, 'Cinematographers'],
  [/art director/, 'Art Directors'],
  [/casting director/, 'Casting Directors'],
  [/assistant director|\b[12]st ad\b|\b2nd ad\b|\bad\b|second unit/, 'Assistant Directors'],
  [/music director|musical director/, 'Music Department'],
  [/stunt/, 'Stunts'],
  [/\bdirector\b/, 'Directors'],
  [/writer|screenplay/, 'Writers'],
  [/producer/, 'Producers'],
  [/composer/, 'Composers'],
  [/editor/, 'Editors'],
  [/production designer/, 'Production Designers'],
  [/set decorator/, 'Set Decorators'],
  [/casting/, 'Casting Department'],
  [
    /camera|\bac\b|1st ac|2nd ac|\bdit\b|digital imaging|gaffer|electric|grip|best boy|steadicam|lighting|dolly/,
    'Camera and Electrical Department',
  ],
  [/costume designer/, 'Costume Designers'],
  [/costume|wardrobe/, 'Costume and Wardrobe Department'],
  [/\bcraft|catering/, 'Craft Services'],
  [/makeup|\bhair/, 'Makeup Department'],
  [/sound|boom|mixer|foley/, 'Sound Department'],
  [/script|continuity/, 'Script and Continuity Department'],
  [/prop/, 'Property Department'],
  [/art department|\bart\b|set dress|scenic/, 'Art Department'],
  [/special effects|sfx|pyro/, 'Special Effects'],
  [/visual effects|vfx/, 'Visual Effects Department'],
  [/location manager/, 'Location Managers'],
  [/production manager|line producer|upm/, 'Production Managers'],
  [/accountant|finance/, 'Production Finance and Accounting'],
  [/driver|transport|teamster/, 'Transportation Department'],
  [/production assistant|\bpa\b|production coordinator|production secretary|production$/, 'Production Department'],
  [/publicity|\bunit publicist|still/, 'Publicity'],
  [/colorist|color/, 'Color Department'],
  [/safety|medic/, 'Health and Safety Department'],
  [/music/, 'Music Department'],
  [/legal|clearance/, 'Legal Department'],
];
// The whole job_map table, read once. mapJob used to issue a query per credit line, so a
// 200-person roll was 200 round trips. Call mapReload() after any change to the table.
let mapCache = null;
const mapAll = () =>
  (mapCache ||= new Map(D.q('SELECT dept, position, imdb FROM job_map').map((r) => [`${r.dept}\u0000${r.position}`, r.imdb])));
const mapReload = () => {
  mapCache = null;
};
core.onSwap(mapReload);
function mapJob(dept, position) {
  const user = mapAll().get(`${dept || ''}\u0000${position || ''}`);
  if (user) return { cat: user, check: false };
  if (D.isCast({ dept })) return { cat: 'Cast', check: false };
  const s = `${position || ''} ${dept || ''}`.toLowerCase();
  for (const [re, cat] of RULES) if (re.test(s)) return { cat, check: false };
  return { cat: 'Additional Crew', check: true };
}
function mapSet(dept, position, imdb) {
  D.run('INSERT OR REPLACE INTO job_map(dept,position,imdb) VALUES(?,?,?)', dept || '', position || '', imdb);
  mapReload();
  return { ok: true };
}

// IMDb writes job titles in lowercase with words spelled out.
function imdbTitle(t) {
  let s = String(t || '')
    .trim()
    .toLowerCase();
  const map = [
    [/\b1st ac\b/g, '1st assistant camera'],
    [/\b2nd ac\b/g, '2nd assistant camera'],
    [/\b1st ad\b/g, 'first assistant director'],
    [/\b2nd ad\b/g, 'second assistant director'],
    [/\bdit\b/g, 'd.i.t (digital imaging technician)'],
    [/\bdp\b|\bdop\b/g, 'director of photography'],
    [/\basst\.?/g, 'assistant'],
    [/\bco producer\b/g, 'co-producer'],
    [/\bpa\b/g, 'production assistant'],
    [/\bsfx\b/g, 'special effects'],
    [/\bvfx\b/g, 'visual effects'],
  ];
  for (const [a, b] of map) s = s.replace(a, b);
  return s;
}

function lines(prodId) {
  const rows = D.q(
    `SELECT h.*, pe.name AS pname, pe.credit_name AS cname FROM history h JOIN people pe ON pe.id=h.person_id WHERE h.production_id=? AND pe.archived=0`,
    prodId
  );
  return rows.map((h) => {
    const pf = state.dk ? core.getProfile(h.person_id) || {} : {};
    const credit = h.cname || (pf.credit || {}).name || h.pname;
    const m = mapJob(h.dept, h.position);
    const grp = h.credit_group || m.cat;
    const title = h.credit_title || (grp === 'Cast' ? '' : imdbTitle(h.position));
    return {
      historyId: h.id,
      personId: h.person_id,
      name: credit,
      role: h.position,
      dept: h.dept,
      group: grp,
      title,
      include: !!h.include_credit,
      check: m.check && !h.credit_group,
      character: h.character || '',
      billing: h.billing || 0,
      uncredited: false,
    };
  });
}

// Everything the project remembers about its credits lives in one private record.
function prefs(prodId) {
  return (state.dk ? core.getPriv(prodId, 'credits') : null) || {};
}
function prefsSet(prodId, patch) {
  if (!state.dk) return { ok: false, error: 'Sign in to keep this order.' };
  core.setPriv(prodId, 'credits', { ...prefs(prodId), ...patch });
  return { ok: true };
}

// The house order, with any department the user has dragged sitting where they put it. Groups they
// have never touched keep their usual place at the back.
function groupOrder(prodId) {
  const mine = (prefs(prodId).groupOrder || []).filter((c) => ORDER.includes(c));
  return [...mine, ...ORDER.filter((c) => !mine.includes(c))];
}

// Drag order is kept in the billing number, which cast credits already used. A group nobody has
// dragged has nothing but zeros in it, so it still comes out A to Z. moved: a person dragged into
// this department from another, { id, group }. Moving and ordering are one change, so one Undo
// takes back the whole drag.
function creditsReorder(prodId, ids, moved) {
  if (!Array.isArray(ids) || !ids.length) return { ok: true }; // nothing dragged, nothing to write
  D.tx(() => {
    if (moved && moved.id && moved.group) D.historyUpdate(moved.id, { creditGroup: moved.group });
    ids.forEach((id, i) => D.historyUpdate(id, { billing: i + 1 }));
  });
  return { ok: true };
}
function creditsGroupOrder(prodId, names) {
  return prefsSet(prodId, { groupOrder: Array.isArray(names) ? names : [] });
}

function imdbList(prodId) {
  const L = lines(prodId);
  const groups = [];
  for (const cat of groupOrder(prodId)) {
    let items = L.filter((x) => x.group === cat);
    if (!items.length) continue;
    items = items.sort((a, b) => (a.billing || 999) - (b.billing || 999) || a.name.localeCompare(b.name) || a.title.localeCompare(b.title));
    groups.push({
      name: cat,
      ordered: cat === 'Cast' || cat === 'Self' || cat === 'Writers',
      manual: items.some((i) => i.billing > 0),
      items,
    });
  }
  const left = L.filter((x) => !x.include).length;
  const check = L.filter((x) => x.check && x.include).length;
  const people = new Set(L.filter((x) => x.include).map((x) => x.personId)).size;
  return { groups, people, left, check, categories: ORDER };
}
function imdbText(prodId) {
  const proj = D.projectGet(prodId);
  const g = imdbList(prodId);
  let out = `${proj.name}\nFull cast and crew (draft)\n\n`;
  for (const grp of g.groups) {
    const items = grp.items.filter((i) => i.include);
    if (!items.length) continue;
    out += grp.name + '\n';
    for (const i of items)
      out +=
        grp.name === 'Cast' || grp.name === 'Self'
          ? `${i.name}${i.character ? ' ... ' + i.character : ''}\n`
          : `${i.name}${i.title ? ' ... ' + i.title : ''}\n`;
    out += '\n';
  }
  return out.trim() + '\n';
}

// ---- end-credits roll ----
const uidc = () => Math.random().toString(36).slice(2, 9);
// The roll runs in the same order as the cast and crew list, which is the order the
// industry reads credits in. It used to pull Cast up to second and the camera team up to
// fourth, so the roll and the list disagreed with each other about the same production.
// Cards can still be dragged into any order afterwards; this is only where they start.
const CARD_TITLE = {
  Directors: 'Directed by',
  Writers: 'Written by',
  Cast: 'Cast',
  Producers: 'Produced by',
  Composers: 'Music by',
  Cinematographers: 'Director of Photography',
  Editors: 'Edited by',
  'Casting Directors': 'Casting by',
  'Production Designers': 'Production Design by',
};

function defaultCards(prodId) {
  const proj = D.projectGet(prodId);
  const g = imdbList(prodId);
  const cards = [{ id: uidc(), type: 'title', title: 'Title card', text: proj.name, include: true }];
  for (const grp of g.groups) {
    if (grp.name === 'Cast') cards.push({ id: uidc(), type: 'cast', title: 'Cast', include: true });
    else cards.push({ id: uidc(), type: 'group', group: grp.name, title: CARD_TITLE[grp.name] || grp.name, include: true });
  }
  const places = proj.places;
  if (places.length) cards.push({ id: uidc(), type: 'places', title: 'Location thanks', include: true });
  return cards;
}
// The roll and the cast-and-crew list are the same credits seen two ways, so the roll follows the
// list: departments appear in the order the list has them, a department that gains its first person
// gets a card, and one that loses its last person loses its card. Anything the user set on a card -
// its wording, whether it is in - is kept and reused.
function syncCards(prodId, saved, g) {
  const live = g.groups.map((x) => x.name);
  const isGrp = (c) => c.type === 'group' || c.type === 'cast';
  const before = [];
  const after = [];
  let seen = false;
  for (const c of saved) {
    if (isGrp(c)) {
      seen = true;
      continue;
    }
    (seen ? after : before).push(c);
  }
  const old = new Map(saved.filter(isGrp).map((c) => [c.type === 'cast' ? 'Cast' : c.group, c]));
  const mid = live.map(
    (name) =>
      old.get(name) ||
      (name === 'Cast'
        ? { id: uidc(), type: 'cast', title: 'Cast', include: true }
        : { id: uidc(), type: 'group', group: name, title: CARD_TITLE[name] || name, include: true })
  );
  return [...before, ...mid, ...after];
}

function rollGet(prodId) {
  const saved = state.dk ? core.getPriv(prodId, 'credits') : {};
  const g = imdbList(prodId);
  const cards = saved.cards && saved.cards.length ? syncCards(prodId, saved.cards, g) : defaultCards(prodId);
  const proj = D.projectGet(prodId);
  const full = cards.map((c) => {
    let sub = '';
    if (c.type === 'title') sub = c.text || proj.name;
    else if (c.type === 'cast') {
      const it = (g.groups.find((x) => x.name === 'Cast') || { items: [] }).items.filter((i) => i.include);
      sub =
        it
          .slice(0, 3)
          .map((i) => i.name)
          .join(', ') + (it.length > 3 ? ` and ${it.length - 3} more` : '');
    } else if (c.type === 'group') {
      const it = (g.groups.find((x) => x.name === c.group) || { items: [] }).items.filter((i) => i.include);
      sub = it.length + (it.length === 1 ? ' person' : ' people');
    } else if (c.type === 'places') sub = proj.places.map((p) => p.name).join(', ');
    else if (c.type === 'custom') sub = c.text || '';
    return { ...c, sub };
  });
  return {
    cards: full,
    shape: saved.shape || '16:9',
    style: saved.style || 'cards',
    roles: saved.roles !== false,
    safe: saved.safe !== false,
    project: proj.name,
    look: saved.look || null,
    layout: saved.layout || 'center',
    colors: saved.colors || [],
  };
}
function rollSave(prodId, data) {
  core.setPriv(prodId, 'credits', {
    ...prefs(prodId),
    cards: data.cards.map(({ sub, ...c }) => c),
    shape: data.shape,
    style: data.style,
    roles: data.roles,
    safe: data.safe,
    look: data.look,
    layout: data.layout,
    colors: data.colors,
  });
  return { ok: true };
}
function rollCardText(prodId, card, roles = true) {
  const g = imdbList(prodId);
  const proj = D.projectGet(prodId);
  if (card.type === 'title') return [{ big: card.text || proj.name }];
  if (card.type === 'custom') return [{ line: card.text || '' }];
  if (card.type === 'places') return proj.places.map((p) => ({ line: p.name }));
  const name = card.type === 'cast' ? 'Cast' : card.group;
  const it = (g.groups.find((x) => x.name === name) || { items: [] }).items.filter((i) => i.include);
  return it.map((i) => (name === 'Cast' ? { role: i.character, name: i.name } : { role: roles ? i.title : '', name: i.name }));
}
function rollText(prodId) {
  const r = rollGet(prodId);
  let out = '';
  for (const c of r.cards) {
    if (!c.include) continue;
    const rows = rollCardText(prodId, c, r.roles);
    if (!rows.length) continue; // a group with nobody left in it has no heading
    out += `[${c.title}]\n`;
    for (const l of rows) out += (l.big || l.line || (l.role ? l.role + '  ' : '') + l.name) + '\n';
    out += '\n';
  }
  return out.trim() + '\n';
}
function creditsHtml(prodId, kind) {
  const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const proj = D.projectGet(prodId);
  if (kind === 'imdb') {
    const g = imdbList(prodId);
    return `<html><head><meta charset="utf-8"><style>body{font:12pt Georgia,serif;padding:24px}h1{font-size:20pt}h2{font-size:13pt;margin:16px 0 4px;border-bottom:1px solid #999}p{margin:2px 0}</style></head><body><h1>${esc(proj.name)}</h1><p>Full cast and crew (draft)</p>${g.groups
      .filter((grp) => grp.items.some((i) => i.include))
      .map(
        (grp) =>
          `<h2>${esc(grp.name)}</h2>` +
          grp.items
            .filter((i) => i.include)
            .map(
              (i) =>
                `<p>${esc(i.name)}${(grp.name === 'Cast' ? i.character : i.title) ? ' ... ' + esc(grp.name === 'Cast' ? i.character : i.title) : ''}</p>`
            )
            .join('')
      )
      .join('')}</body></html>`;
  }
  const r = rollGet(prodId);
  return `<html><head><meta charset="utf-8"><style>body{background:#000;color:#fff;font:14pt Georgia,serif;text-align:center;padding:30px}.c{page-break-inside:avoid;margin:28px 0}h2{font-size:12pt;letter-spacing:.2em;text-transform:uppercase;color:#bbb}h1{font-size:30pt}p{margin:3px 0}</style></head><body>${r.cards
    .filter((c) => c.include)
    .map((c) => [c, rollCardText(prodId, c, r.roles)])
    .filter(([, rows]) => rows.length)
    .map(
      ([c, rows]) =>
        `<div class="c">${c.type === 'title' ? '' : `<h2>${esc(c.title)}</h2>`}${rows
          .map((l) => (l.big ? `<h1>${esc(l.big)}</h1>` : `<p>${esc(l.line || (l.role ? l.role + '  ' : '') + l.name)}</p>`))
          .join('')}</div>`
    )
    .join('')}</body></html>`;
}
// The credits as a Word document (.docx): the list with a heading for each group, or the roll,
// each card centred, black on white so that it prints. "Save as Word file" used to save the web
// page above under a .doc name.
function creditsDocx(prodId, kind) {
  const DX = require('./docx');
  const proj = D.projectGet(prodId) || { name: '' };
  const out = [];
  const line = (t, r, p) => DX.para([DX.run(t, { font: 'Georgia', ...r })], p);
  if (kind === 'imdb') {
    const g = imdbList(prodId);
    out.push(line(proj.name, { b: true, size: 20 }, { after: 80 }), line('Full cast and crew (draft)', { size: 12 }, { after: 120 }));
    for (const grp of g.groups.filter((x) => x.items.some((i) => i.include))) {
      out.push(
        line(grp.name, { b: true, size: 13 }, { before: 240, after: 60, keepNext: true, border: { bottom: { sz: 4, color: '999999' } } })
      );
      for (const i of grp.items.filter((x) => x.include)) {
        const more = grp.name === 'Cast' ? i.character : i.title;
        out.push(line(i.name + (more ? ' ... ' + more : ''), { size: 12 }, { after: 40 }));
      }
    }
    return DX.doc({ title: `${proj.name} full cast and crew`, body: out.join(''), font: 'Georgia', size: 12, margin: 1080 });
  }
  const r = rollGet(prodId);
  for (const c of r.cards.filter((x) => x.include)) {
    const rows = rollCardText(prodId, c, r.roles);
    if (!rows.length) continue;
    const parts = [
      ...(c.type === 'title' ? [] : [[c.title, { caps: true, spacing: 2.4, size: 12, color: '666666' }]]),
      ...rows.map((l) => (l.big ? [l.big, { b: true, size: 30 }] : [l.line || (l.role ? l.role + '  ' : '') + l.name, { size: 14 }])),
    ];
    parts.forEach(([t, o], i) => out.push(line(t, o, { align: 'center', before: i ? 0 : 420, after: 60, keepNext: i < parts.length - 1 })));
  }
  return DX.doc({ title: `${proj.name} end credits`, body: out.join(''), font: 'Georgia', size: 14, margin: 1080 });
}

// Flat list of credit lines for the picture, the player and editor files.
function flat(prodId) {
  const r = rollGet(prodId);
  const out = [];
  for (const c of r.cards) {
    if (!c.include) continue;
    if (c.type === 'title') {
      out.push({ k: 'title', t: c.text || r.project });
      continue;
    }
    const rows = rollCardText(prodId, c, r.roles);
    if (!rows.length) continue; // a group with nobody left in it has no heading
    out.push({ k: 'head', t: c.title });
    for (const l of rows)
      out.push(l.big ? { k: 'title', t: l.big } : l.line ? { k: 'line', t: l.line } : { k: 'row', role: l.role || '', name: l.name });
    out.push({ k: 'gap' });
  }
  return out;
}
const xe = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const lineText = (l) => (l.k === 'row' ? (l.role ? l.role + '   ' : '') + l.name : l.t || '');
function fcpxml(prodId, o) {
  const proj = D.projectGet(prodId);
  const fps = Number(o.fps) || 24;
  const [w, h] = String(o.size || '1920x1080')
    .split('x')
    .map(Number);
  const fd = fps === 23.976 ? '1001/24000s' : fps === 29.97 ? '1001/30000s' : `1/${fps}s`;
  const dur = (sec) => {
    const f = Math.round(sec * fps);
    return fps === 23.976 ? `${f * 1001}/24000s` : fps === 29.97 ? `${f * 1001}/30000s` : `${f}/${fps}s`;
  };
  const L = flat(prodId);
  // As long as the roll runs on screen, when the screen says how long that is.
  const secs = Number(o.secs) > 0 ? Number(o.secs) : Math.max(10, L.length * 0.9);
  const text = L.map((l) => lineText(l)).join('\n');
  const look = o.look || {};
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.9">\n <resources>\n  <format id="r1" name="FFVideoFormat${h}p${fps}" frameDuration="${fd}" width="${w}" height="${h}"/>\n  <effect id="r2" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>\n </resources>\n <library>\n  <event name="${xe(proj.name)}">\n   <project name="${xe(proj.name)} end credits">\n    <sequence format="r1" duration="${dur(secs)}" tcStart="0s" tcFormat="NDF">\n     <spine>\n      <title ref="r2" name="End credits" offset="0s" duration="${dur(secs)}" start="3600s">\n       <text><text-style ref="ts1">${xe(text)}</text-style></text>\n       <text-style-def id="ts1"><text-style font="${xe(look.font || 'Helvetica')}" fontSize="${Math.round((look.names || 30) * 1.4)}" fontColor="1 1 1 1" alignment="center"/></text-style-def>\n      </title>\n     </spine>\n    </sequence>\n   </project>\n  </event>\n </library>\n</fcpxml>\n`;
}
function otio(prodId, o) {
  const proj = D.projectGet(prodId);
  const fps = Number(o.fps) || 24;
  const L = flat(prodId).filter((l) => l.k !== 'gap');
  const per = Number(o.secs) > 0 && L.length ? Number(o.secs) / L.length : 1;
  const clips = L.map((l) => ({
    OTIO_SCHEMA: 'Clip.2',
    name: lineText(l).slice(0, 60),
    source_range: {
      OTIO_SCHEMA: 'TimeRange.1',
      duration: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: Math.max(1, Math.round(fps * per)) },
      start_time: { OTIO_SCHEMA: 'RationalTime.1', rate: fps, value: 0 },
    },
    media_reference: {
      OTIO_SCHEMA: 'GeneratorReference.1',
      name: 'Text',
      generator_kind: 'text',
      parameters: { text: lineText(l), kind: l.k },
      metadata: {},
    },
    metadata: { komanda: { kind: l.k } },
  }));
  return JSON.stringify(
    {
      OTIO_SCHEMA: 'Timeline.1',
      name: proj.name + ' end credits',
      global_start_time: null,
      metadata: {},
      tracks: {
        OTIO_SCHEMA: 'Stack.1',
        name: 'tracks',
        metadata: {},
        children: [{ OTIO_SCHEMA: 'Track.1', name: 'Credits', kind: 'Video', metadata: {}, children: clips }],
      },
    },
    null,
    2
  );
}
module.exports = {
  flat,
  fcpxml,
  otio,
  ORDER,
  mapJob,
  mapSet,
  imdbTitle,
  imdbList,
  imdbText,
  rollGet,
  rollSave,
  rollText,
  rollCardText,
  creditsHtml,
  creditsDocx,
  defaultCards,
  creditsReorder,
  creditsGroupOrder,
};
