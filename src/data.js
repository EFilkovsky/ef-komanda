// People, projects, locations and history.
const C = require('./crypto');
const DBm = require('./db');
const core = require('./core');
const { state, DAY } = core;
const db = () => state.db;
const now = () => new Date().toISOString();
const uid = C.uuid;
// A statement is prepared once for the open book and reused. The cache belongs to one
// database handle: Undo and Restore open a new one, and the cache starts again with it.
let stmtDb = null,
  stmts = new Map();
const prep = (sql) => {
  if (stmtDb !== state.db) {
    stmtDb = state.db;
    stmts = new Map();
  }
  let s = stmts.get(sql);
  if (!s) {
    if (stmts.size > 500) stmts.clear();
    s = state.db.prepare(sql);
    stmts.set(sql, s);
  }
  return s;
};
const q = (sql, ...a) => prep(sql).all(...a);
const one = (sql, ...a) => prep(sql).get(...a);
const run = (sql, ...a) => prep(sql).run(...a);
const tx = (fn) => db().transaction(fn)();
// JSON that came out of the database. A row damaged by a half-finished write or a bad
// import used to throw here and take the whole screen with it, so a bad value now reads
// as an empty one rather than stopping the book from opening.
const jsonOr = (text, fallback) => {
  if (text == null || text === '') return fallback;
  try {
    const v = JSON.parse(text);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
};

const fmtPhone = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  const t = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  return t.length === 10 ? `${t.slice(0, 3)}-${t.slice(3, 6)}-${t.slice(6)}` : String(p || '');
};

const N = require('./names');
const CAST_DEPTS = ['cast'];
const isCast = (j) => CAST_DEPTS.includes(String(j.dept || '').toLowerCase());

// ---------- people ----------
function jobsOf(pid) {
  return q('SELECT id,dept,position FROM jobs WHERE person_id=? ORDER BY sort,rowid', pid);
}

// peopleAll is six queries plus five index maps built in JS, and opening the People page used
// to run it three times: once directly, once from reload(), once from listsGet(). Hold the
// result against the book's change counter, which a trigger moves on any write.
let peopleCache = null;
core.onSwap(() => {
  peopleCache = null;
});
function peopleAll(opts = {}) {
  const archived = !!opts.archived;
  const stamp = `${archived}|${!!state.dk}|${DBm.bookRev(state.db)}`;
  if (peopleCache && peopleCache.stamp === stamp) return peopleCache.rows;
  const rows = peopleAllFresh({ archived });
  peopleCache = { stamp, rows };
  return rows;
}
function peopleAllFresh({ archived = false } = {}) {
  const unlocked = !!state.dk;
  const people = q(
    'SELECT id,name,first,mi,last,credit_name,phone,email,archived,change_no,(photo IS NOT NULL) AS has_photo FROM people WHERE archived=?',
    archived ? 1 : 0
  );
  const jobs = {};
  for (const j of q('SELECT id,person_id,dept,position FROM jobs ORDER BY sort,rowid')) (jobs[j.person_id] ||= []).push(j);
  const hist = q(`SELECT h.person_id, h.production_id, p.name AS pname FROM history h JOIN productions p ON p.id=h.production_id`);
  const projOf = {};
  for (const h of hist) (projOf[h.person_id] ||= new Map()).set(h.production_id, h.pname);
  const dayRows = q(
    `SELECT h.person_id AS pid, h.production_id AS prod, d.date AS date FROM history_days d JOIN history h ON h.id=d.history_id ${ON_DAY}`
  );
  const daysOf = {},
    lastOf = {};
  for (const r of dayRows) {
    (daysOf[r.pid] ||= new Set()).add(r.prod + r.date);
    if (!lastOf[r.pid] || r.date > lastOf[r.pid].date) lastOf[r.pid] = { date: r.date, prod: r.prod };
  }
  const lcs = q(
    `SELECT lc.person_id AS pid, lc.label, l.name AS place, l.id AS lid FROM location_contacts lc JOIN locations l ON l.id=lc.location_id`
  );
  const lcOf = {};
  for (const r of lcs) (lcOf[r.pid] ||= []).push(r);
  const pnames = Object.fromEntries(q('SELECT id,name FROM productions').map((p) => [p.id, p.name]));
  return people.map((p) => {
    if (p.first == null) Object.assign(p, N.splitName(p.name));
    const js = jobs[p.id] || [];
    const pr = projOf[p.id] ? [...projOf[p.id].values()] : [];
    const row = {
      id: p.id,
      name: p.name,
      first: p.first || '',
      mi: p.mi || '',
      last: p.last || '',
      credit: p.credit_name || '',
      phone: fmtPhone(p.phone),
      email: p.email,
      jobs: js,
      jobsText: js.map((j) => j.position || j.dept).join(', '),
      projects: pr,
      lastProject: lastOf[p.id] ? pnames[lastOf[p.id].prod] : pr[pr.length - 1] || '',
      lastDate: lastOf[p.id] ? lastOf[p.id].date : '',
      days: daysOf[p.id] ? daysOf[p.id].size : 0,
      isCrew: js.some((j) => !isCast(j)),
      isCast: js.some(isCast),
      hasPhoto: !!p.has_photo,
      change_no: p.change_no,
      locRoles: (lcOf[p.id] || []).map((x) => ({ label: x.label, place: x.place, lid: x.lid })),
    };
    if (unlocked) {
      const pf = core.getProfile(p.id) || {};
      const ex = pf.extra || {};
      row.street = ex.street || '';
      if (!row.credit && (pf.credit || {}).name) row.credit = pf.credit.name;
      row.city = ex.city || '';
      row.state = ex.state || '';
      row.zip = ex.zip || '';
      row.tags = pf.tags || [];
      const un = pf.unions || {};
      row.union = [...new Set(js.map((j) => (un[j.id] || {}).status).filter(Boolean))].join(', ');
      const rt = pf.rates || {};
      const first = js.find((j) => rt[j.id] && rt[j.id].amount);
      row.dayRate = first ? (rt[first.id].type === 'hourly' ? rt[first.id].amount * (rt[first.id].dayLen || 10) : rt[first.id].amount) : '';
    }
    // The phone goes in twice: as it is written, and as bare digits, because people
    // type a number straight off a call sheet without its dashes.
    row.search = [
      row.name,
      row.phone,
      String(row.phone || '').replace(/\D/g, ''),
      row.email,
      row.jobsText,
      row.projects.join(' '),
      row.locRoles.map((x) => x.place + ' ' + x.label).join(' '),
      row.city,
      row.state,
      row.zip,
      (row.tags || []).join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return row;
  });
}

function personGet(id) {
  const p = one(
    'SELECT id,name,first,mi,last,credit_name,phone,email,archived,change_no,created,(photo IS NOT NULL) AS has_photo FROM people WHERE id=?',
    id
  );
  if (!p) return null;
  p.phoneFmt = fmtPhone(p.phone);
  if (p.first == null) Object.assign(p, N.splitName(p.name));
  p.jobs = jobsOf(id);
  p.locRoles = q(
    `SELECT lc.id, lc.label, lc.note, l.name AS place, l.id AS lid FROM location_contacts lc JOIN locations l ON l.id=lc.location_id WHERE lc.person_id=?`,
    id
  );
  p.unlocked = !!state.dk;
  p.profile = state.dk ? core.getProfile(id) || {} : null;
  if (!p.credit_name && p.profile && (p.profile.credit || {}).name) p.credit_name = p.profile.credit.name;
  // The card reads and saves "Name for credits" as `credit`, as the People list has it. Without
  // this the box opened empty, and the next save of the card wrote that empty box over the name.
  p.credit = p.credit_name || '';
  p.history = historyOfPerson(id);
  p.archive = archiveOf(id);
  return p;
}

// ---------- a phone number or an email from a file, read the way a person would ----------
// The boxes check what is typed into them. A file brings what other programs wrote, so it is
// read more kindly: "Tel: (570) 555-0101 (cell)" is the number 570-555-0101, "x12" at the end
// is an extension, and "Ann Lee <ann@site.com>" is ann@site.com. Each gives back every number
// or address it can read, in order, and the parts it cannot read at all.
const PHONE_WORDS = /\b(?:tel|telephone|phone|ph|cell|mobile|mob|home|work|office|main|direct|business)\b\.?\s*:?/gi;
function readPhones(v) {
  const out = { good: [], bad: [] };
  for (const part of String(v == null ? '' : v).split(/[;,/|]|\bor\b/i)) {
    const raw = part.trim();
    if (!raw) continue;
    let s = raw
      .replace(PHONE_WORDS, ' ')
      .replace(/\(\s*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    let ext = '';
    const m = s.match(/^(.*?)\s*(?:ext\.?|extension|x|#)\s*(\d{1,6})$/i);
    if (m) {
      s = m[1].trim();
      ext = ' ext ' + m[2];
    }
    const n = s.replace(/\D/g, '').length;
    if (/^[+(]?\d[\d\s().-]*$/.test(s) && n >= 7 && n <= 15) out.good.push(fmtPhone(s) + ext);
    else out.bad.push(raw);
  }
  return out;
}
const EMAIL_IN = /[^\s@<>()"',;:[\]]+@[^\s@<>()"',;:[\]]+\.[a-z]{2,}/gi;
function readEmails(v) {
  const s = String(v == null ? '' : v).trim();
  const good = [...new Set((s.match(EMAIL_IN) || []).map((x) => x.toLowerCase()))];
  return { good, bad: !good.length && s ? [s] : [] };
}
// Whether a value can be a card's phone number or email as it stands.
const contactReadable = (kind, v) => {
  const r = kind === 'phone' ? readPhones(v) : kind === 'email' ? readEmails(v) : { good: [], bad: [v] };
  return r.good.length === 1 && !r.bad.length;
};

// ---------- the archive: phone numbers and emails a card does not show ----------
// A card holds one phone number and one email. What a merge does not keep, and what an import
// could not read as a phone number or an email, is kept here with where it came from, so that it
// can be found and used again. Nothing goes in twice, and the card's own number never goes in.
const ARCHIVE_KINDS = ['phone', 'email'];
const archiveKey = (kind, v) => {
  const s = String(v == null ? '' : v).trim();
  if (kind !== 'phone') return s.toLowerCase();
  const d = s.replace(/\D/g, '');
  const t = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  return t || s.toLowerCase();
};
function archiveAdd(personId, kind, value, note, created) {
  const v = String(value == null ? '' : value).trim();
  if (!v || !ARCHIVE_KINDS.includes(kind)) return false;
  const p = one('SELECT phone, email FROM people WHERE id=?', personId);
  if (!p) return false;
  const k = archiveKey(kind, v);
  if (archiveKey(kind, p[kind]) === k) return false;
  if (q('SELECT value FROM contact_archive WHERE person_id=? AND kind=?', personId, kind).some((r) => archiveKey(kind, r.value) === k))
    return false;
  run(
    'INSERT INTO contact_archive(id,person_id,kind,value,note,created) VALUES(?,?,?,?,?,?)',
    uid(),
    personId,
    kind,
    v,
    String(note || ''),
    created || new Date().toISOString()
  );
  return true;
}
// What is on the card now is not shown again: a number typed back onto the card stays in the
// archive and comes back into view if the card changes again.
function archiveOf(personId) {
  const p = one('SELECT phone, email FROM people WHERE id=?', personId) || {};
  const rows = q('SELECT id, kind, value, note, created FROM contact_archive WHERE person_id=? ORDER BY created, rowid', personId);
  return rows
    .filter((r) => archiveKey(r.kind, r.value) !== archiveKey(r.kind, p[r.kind]))
    .map((r) => ({ ...r, shown: r.kind === 'phone' ? fmtPhone(r.value) : r.value, usable: contactReadable(r.kind, r.value) }));
}
// A card folded into another brings its archive along.
function archiveMove(fromId, toId) {
  for (const r of q('SELECT kind, value, note, created FROM contact_archive WHERE person_id=?', fromId))
    archiveAdd(toId, r.kind, r.value, r.note, r.created);
  run('DELETE FROM contact_archive WHERE person_id=?', fromId);
}
function archiveDrop(id) {
  run('DELETE FROM contact_archive WHERE id=?', id);
  return { ok: true };
}
// An archived number becomes the card's, and the card's number before it goes into the archive.
function archiveUse(id) {
  let out = /** @type {any} */ ({ ok: false, error: 'That number is no longer in the archive.' });
  tx(() => {
    const a = one('SELECT * FROM contact_archive WHERE id=?', id);
    const p = a && one('SELECT phone, email FROM people WHERE id=?', a.person_id);
    if (!p || !ARCHIVE_KINDS.includes(a.kind)) return;
    if (!contactReadable(a.kind, a.value)) {
      out = {
        ok: false,
        error: `That is not ${a.kind === 'phone' ? 'a phone number' : 'an email'}, so it cannot be the card's ${a.kind}. Copy it, put it right in the ${a.kind === 'phone' ? 'Phone' : 'Email'} box and press Save.`,
      };
      return;
    }
    run('DELETE FROM contact_archive WHERE id=?', id);
    run(`UPDATE people SET ${a.kind === 'phone' ? 'phone' : 'email'}=?, change_no=change_no+1 WHERE id=?`, a.value, a.person_id);
    const before = String(p[a.kind] || '').trim();
    archiveAdd(a.person_id, a.kind, before, `Was this card's ${a.kind}`);
    out = { ok: true, personId: a.person_id, kind: a.kind, value: a.value, before };
  });
  return out;
}

function photoGet(kind, id) {
  const r = one(`SELECT photo FROM ${kind === 'location' ? 'locations' : 'people'} WHERE id=?`, id);
  return r && r.photo ? 'data:image/jpeg;base64,' + Buffer.from(r.photo).toString('base64') : null;
}
const PHOTO_MAX = 1024 * 1024; // the screens shrink a picture to 256 pixels first; this is far above that
function photoSet(kind, id, dataUrl) {
  if (dataUrl && !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(String(dataUrl)))
    return { ok: false, error: 'That is not a picture Komanda can keep.' };
  const buf = dataUrl ? Buffer.from(String(dataUrl).split(',')[1], 'base64') : null;
  if (buf && buf.length > PHOTO_MAX) return { ok: false, error: 'That picture is too big to keep.' };
  run(`UPDATE ${kind === 'location' ? 'locations' : 'people'} SET photo=?, change_no=change_no+1 WHERE id=?`, buf, id);
  return { ok: true };
}

function personSave(p, baseChange) {
  const nm =
    p.first != null || p.last != null
      ? {
          first: String(p.first || '').trim(),
          mi: String(p.mi || '')
            .trim()
            .replace('.', '')
            .slice(0, 1)
            .toUpperCase(),
          last: String(p.last || '').trim(),
        }
      : N.splitName(p.name);
  p = {
    ...p,
    name: N.joinName(nm.first, nm.mi, nm.last) || String(p.name || '').trim(),
    creditName: p.creditName != null ? String(p.creditName).trim() : null,
  };
  // A record with no name, no phone and no email is nothing at all, and a blank row in the
  // crew book is worse than a missing one: it cannot be searched for or recognised. A name
  // is not demanded, because on set a number often arrives before the name does.
  if (!p.name && !String(p.phone || '').trim() && !String(p.email || '').trim()) {
    return { ok: false, error: 'A person needs at least a name, a phone number or an email address.' };
  }
  return tx(() => {
    let id = p.id;
    const isNew = !id;
    if (isNew) {
      id = uid();
      run(
        'INSERT INTO people(id,name,first,mi,last,credit_name,phone,email,created) VALUES(?,?,?,?,?,?,?,?,?)',
        id,
        p.name,
        nm.first,
        nm.mi,
        nm.last,
        p.creditName || '',
        p.phone || '',
        p.email || '',
        now()
      );
    } else {
      const cur = one('SELECT change_no FROM people WHERE id=?', id);
      if (baseChange != null && cur && cur.change_no > baseChange)
        return { ok: false, conflict: true, error: 'Someone changed this person while you were editing.', theirs: personGet(id) };
      run(
        'UPDATE people SET name=?, first=?, mi=?, last=?, credit_name=COALESCE(?, credit_name), phone=?, email=?, change_no=change_no+1 WHERE id=?',
        p.name,
        nm.first,
        nm.mi,
        nm.last,
        p.creditName,
        p.phone || '',
        p.email || '',
        id
      );
    }
    if (Array.isArray(p.jobs)) {
      const have = new Set(jobsOf(id).map((j) => j.id));
      const keep = new Set();
      p.jobs.forEach((j, i) => {
        if (!j.dept && !j.position) return;
        if (j.id && have.has(j.id)) {
          run('UPDATE jobs SET dept=?, position=?, sort=? WHERE id=?', j.dept || '', j.position || '', i, j.id);
          keep.add(j.id);
        } else {
          const jid = uid();
          run('INSERT INTO jobs(id,person_id,dept,position,sort) VALUES(?,?,?,?,?)', jid, id, j.dept || '', j.position || '', i);
          keep.add(jid);
          j.id = jid;
        }
      });
      for (const jid of have) if (!keep.has(jid)) run('DELETE FROM jobs WHERE id=?', jid);
    }
    if (p.profile && state.dk) {
      for (const j of p.jobs || [])
        if (j.tk && j.id)
          for (const m of ['unions', 'rates'])
            if (p.profile[m] && p.profile[m][j.tk]) {
              p.profile[m][j.id] = p.profile[m][j.tk];
              delete p.profile[m][j.tk];
            }
      core.setProfile(id, p.profile);
    }
    return {
      ok: true,
      id,
      jobs: (p.jobs || []).map((j) => j.id || null),
      change_no: one('SELECT change_no FROM people WHERE id=?', id).change_no,
    };
  });
}

// ---------- many at once ----------
function peopleBulk(ids, action, arg) {
  ids = [...new Set(ids || [])];
  let n = 0;
  tx(() => {
    for (const id of ids) {
      if (!one('SELECT 1 FROM people WHERE id=?', id)) continue;
      if (action === 'archive') personArchive(id, true);
      else if (action === 'restore') personArchive(id, false);
      else if (action === 'delete') personDelete(id);
      else if (action === 'tag' || action === 'set') {
        if (!state.dk) throw new Error('Open Komanda with your password to change tags and addresses.');
        const pf = core.getProfile(id) || {};
        pf.extra ||= {};
        pf.tags ||= [];
        if (action === 'tag') {
          if (!pf.tags.some((t) => t.toLowerCase() === String(arg).toLowerCase())) pf.tags.push(String(arg));
        } else for (const [k, v] of Object.entries(arg || {})) if (v !== '' && v != null) pf.extra[k] = v;
        core.setProfile(id, pf);
        run('UPDATE people SET change_no=change_no+1 WHERE id=?', id);
      } else if (action === 'job') {
        const have = jobsOf(id);
        const j = arg || {};
        if (j.position && !have.some((x) => String(x.position).toLowerCase() === String(j.position).toLowerCase()))
          run('INSERT INTO jobs(id,person_id,dept,position,sort) VALUES(?,?,?,?,?)', uid(), id, j.dept || '', j.position, have.length);
        run('UPDATE people SET change_no=change_no+1 WHERE id=?', id);
      } else if (action === 'project') {
        const a = arg || {};
        for (const prod of a.productionIds || []) for (const jb of a.jobs && a.jobs.length ? a.jobs : [null]) addRole(id, prod, jb);
      } else throw new Error('Unknown action');
      n++;
    }
  });
  return { ok: true, count: n };
}
// Put a person on a project with one job. Makes the job on the person if it is new. Skips if already there.
function addRole(personId, productionId, jb) {
  let jobId = null,
    dept = '',
    position = '';
  if (jb && (jb.id || jb.position)) {
    let j = jb.id
      ? one('SELECT * FROM jobs WHERE id=? AND person_id=?', jb.id, personId)
      : one('SELECT * FROM jobs WHERE person_id=? AND lower(position)=lower(?)', personId, jb.position);
    if (!j) {
      const jid = uid();
      run(
        'INSERT INTO jobs(id,person_id,dept,position,sort) VALUES(?,?,?,?,?)',
        jid,
        personId,
        jb.dept || '',
        jb.position,
        jobsOf(personId).length
      );
      j = one('SELECT * FROM jobs WHERE id=?', jid);
    }
    jobId = j.id;
    dept = j.dept;
    position = j.position;
  }
  const dup = jobId
    ? one('SELECT 1 FROM history WHERE person_id=? AND production_id=? AND job_id=?', personId, productionId, jobId)
    : one("SELECT 1 FROM history WHERE person_id=? AND production_id=? AND (job_id IS NULL OR job_id='')", personId, productionId);
  if (dup) return { ok: true, skipped: true };
  return historyAdd({ personId, productionId, jobId, dept, position });
}
function projectsBulk(ids, action) {
  let n = 0;
  tx(() => {
    for (const id of ids || []) {
      if (action === 'archive') projectArchive(id, true);
      else if (action === 'restore') projectArchive(id, false);
      else if (action === 'delete') projectDelete(id);
      else continue;
      n++;
    }
  });
  return { ok: true, count: n };
}
function locationsBulk(ids, action) {
  let n = 0;
  tx(() => {
    for (const id of ids || []) {
      if (action === 'archive') locationArchive(id, true);
      else if (action === 'restore') locationArchive(id, false);
      else if (action === 'delete') locationDelete(id);
      else continue;
      n++;
    }
  });
  return { ok: true, count: n };
}

function personArchive(id, on = true) {
  run('UPDATE people SET archived=?, change_no=change_no+1 WHERE id=?', on ? 1 : 0, id);
  return { ok: true };
}
function personDelete(id) {
  tx(() => {
    for (const h of q('SELECT id FROM history WHERE person_id=?', id)) {
      run('DELETE FROM history_days WHERE history_id=?', h.id);
      core.delPriv(h.id, 'pay');
    }
    run('DELETE FROM history WHERE person_id=?', id);
    run('DELETE FROM jobs WHERE person_id=?', id);
    run('DELETE FROM location_contacts WHERE person_id=?', id);
    run('DELETE FROM contact_archive WHERE person_id=?', id);
    run('DELETE FROM people WHERE id=?', id);
    core.delPriv(id, 'profile');
    run('DELETE FROM not_same WHERE a=? OR b=?', id, id);
  });
  return { ok: true };
}
function personUsage(id) {
  const roles = q(
    `SELECT p.name AS project, h.position, h.dept FROM history h JOIN productions p ON p.id=h.production_id WHERE h.person_id=? ORDER BY p.name`,
    id
  );
  const places = q(`SELECT l.name, lc.label FROM location_contacts lc JOIN locations l ON l.id=lc.location_id WHERE lc.person_id=?`, id);
  return { places: places.map((x) => x.name), placeRoles: places, projects: [...new Set(roles.map((x) => x.project))], roles };
}
function projectArchive(id, on = true) {
  run('UPDATE productions SET archived=?, change_no=change_no+1 WHERE id=?', on ? 1 : 0, id);
  return { ok: true };
}
function locationArchive(id, on = true) {
  run('UPDATE locations SET archived=?, change_no=change_no+1 WHERE id=?', on ? 1 : 0, id);
  return { ok: true };
}
function archiveCounts() {
  return {
    people: one('SELECT COUNT(*) c FROM people WHERE archived=1').c,
    projects: one('SELECT COUNT(*) c FROM productions WHERE archived=1').c,
    locations: one('SELECT COUNT(*) c FROM locations WHERE archived=1').c,
  };
}
function archivedCount() {
  return one('SELECT COUNT(*) c FROM people WHERE archived=1').c;
}
// lists the user can add to
function listsGet() {
  const custom = DBm.getJSON(state.db, 'user_lists', {});
  // Each list is read once. "used" is the distinct words; "counts" is how many things carry each
  // one, so My lists can say what a rename would touch. Tags live in the encrypted profiles.
  const all = {
    kinds: q("SELECT type FROM locations WHERE type<>''").map((r) => r.type),
    tagsPlaces: q("SELECT tags FROM locations WHERE tags<>''").flatMap((r) =>
      r.tags
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    ),
    jobs: q("SELECT dept, position FROM jobs WHERE position<>''").map((r) => (r.dept || '') + '|' + r.position),
    depts: q("SELECT dept FROM jobs WHERE dept<>''").map((r) => r.dept),
    tagsPeople: state.dk ? core.allPrivOf('profile').flatMap((x) => (x.v && x.v.tags) || []) : [],
  };
  const used = {},
    counts = {};
  for (const [k, rows] of Object.entries(all)) {
    used[k] = [...new Set(rows)];
    const m = (counts[k] = {});
    for (const v of rows) if (v) m[v] = (m[v] || 0) + 1;
  }
  return { custom, used, counts };
}
function listAdd(name, value) {
  const c = DBm.getJSON(state.db, 'user_lists', {});
  c[name] = [...new Set([...(c[name] || []), String(value).trim()])].filter(Boolean);
  DBm.setJSON(state.db, 'user_lists', c);
  return { ok: true };
}
function listRemove(name, value) {
  const c = DBm.getJSON(state.db, 'user_lists', {});
  c[name] = (c[name] || []).filter((x) => x !== value);
  DBm.setJSON(state.db, 'user_lists', c);
  return { ok: true };
}

// Rename a value, or fold several into one, everywhere it is actually used - not just in the
// list of suggestions. Renaming only the suggestion would leave the old word on every location
// and person still carrying it, which is worse than not offering a rename at all.
// Addresses are looked up on the internet, so each one is looked up once and kept. The
// cache is keyed on the address as typed, so correcting a typo looks the new one up.
const GEO_KEY = 'geo_cache';
// Where a point came from decides how long it may be kept. Google allows its coordinates to
// be kept for 30 days and no longer (the place id may be kept for good); points from
// OpenStreetMap have no such limit. A point saved by an older version has no src: it is
// Google's if it carries a place id, because only Google answers come with one.
const GOOGLE_KEEP = 29 * DAY;
const geoFromGoogle = (g) => !!g && (g.src === 'google' || (!g.src && !!g.placeId));
const geoFresh = (g, t) => !geoFromGoogle(g) || (Date.parse(g.at) || 0) > t - GOOGLE_KEEP;
const geoRaw = () => DBm.getJSON(state.db, GEO_KEY, {});
// What the screens get. Google points past their date are left out, so the next visit to the
// map looks them up again, and every point says where it came from.
function geoAll() {
  const t = Date.now();
  const out = {};
  for (const [k, g] of Object.entries(geoRaw())) {
    if (g && !geoFresh(g, t)) continue;
    out[k] = g ? { ...g, src: geoFromGoogle(g) ? 'google' : 'osm' } : g;
  }
  return out;
}
function geoSave(addr, pt) {
  const k = String(addr || '')
    .trim()
    .toLowerCase();
  if (!k) return { ok: false };
  const c = geoRaw();
  const t = Date.now();
  // Google points past their date are deleted here, not only hidden.
  for (const [old, g] of Object.entries(c)) if (g && !geoFresh(g, t)) delete c[old];
  // Keep it from growing without limit: oldest out first, and far more than any one book needs.
  const keys = Object.keys(c);
  if (keys.length > 2000 && !c[k]) for (const old of keys.slice(0, 200)) delete c[old];
  const google = !!pt && (pt.source === 'google' || pt.google === true || !!pt.placeId);
  c[k] =
    pt && pt.lat != null
      ? {
          lat: pt.lat,
          lon: pt.lon,
          exact: !!pt.exact,
          // A point found by the place's name is not the street an older answer's place id names.
          placeId: pt.byName ? '' : pt.placeId || (c[k] && c[k].placeId) || '',
          src: google ? 'google' : 'osm',
          // found by the place's name, as its street had no building number; and whether that was tried
          ...(pt.byName ? { byName: true } : {}),
          ...(pt.named ? { named: true } : {}),
          at: now(),
        }
      : null;
  DBm.setJSON(state.db, GEO_KEY, c);
  return { ok: true };
}

function listRetag(name, from, to) {
  const olds = (Array.isArray(from) ? from : [from]).map((x) => String(x).trim()).filter(Boolean);
  // An empty dest means remove the word rather than rename it.
  const dest = String(to == null ? '' : to).trim();
  if (!olds.length) return { ok: false, error: 'Nothing to change.' };
  const set = new Set(olds);
  let touched = 0;
  tx(() => {
    // the suggestion list itself
    const c = DBm.getJSON(state.db, 'user_lists', {});
    c[name] = [...new Set((c[name] || []).map((x) => (set.has(x) ? dest : x)))].filter(Boolean);
    DBm.setJSON(state.db, 'user_lists', c);

    if (name === 'kinds') {
      for (const o of olds) touched += run('UPDATE locations SET type=?, change_no=change_no+1 WHERE type=?', dest, o).changes;
    } else if (name === 'tagsPlaces') {
      for (const r of q("SELECT id, tags FROM locations WHERE tags<>''")) {
        const parts = r.tags
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        if (!parts.some((x) => set.has(x))) continue;
        const next = [...new Set(parts.map((x) => (set.has(x) ? dest : x)))].filter(Boolean).join(', ');
        run('UPDATE locations SET tags=?, change_no=change_no+1 WHERE id=?', next, r.id);
        touched++;
      }
    } else if (name === 'depts') {
      if (!dest) throw new Error('A job needs a department. Rename it instead of deleting it.');
      for (const o of olds) {
        touched += run('UPDATE jobs SET dept=? WHERE dept=?', dest, o).changes;
        run('UPDATE history SET dept=? WHERE dept=?', dest, o);
      }
    } else if (name === 'jobs') {
      if (!dest) throw new Error('A job needs a title. Rename it instead of deleting it.');
      // a job is stored as "dept|position"; only the position part is renamed
      const pos = (v) => String(v).split('|').slice(1).join('|') || String(v);
      const d = pos(dest);
      for (const o of olds) {
        touched += run('UPDATE jobs SET position=? WHERE position=?', d, pos(o)).changes;
        run('UPDATE history SET position=? WHERE position=?', d, pos(o));
      }
    } else if (name === 'tagsPeople') {
      if (!state.dk) throw new Error('Unlock the book first to rename people tags.');
      for (const row of core.allPrivOf('profile')) {
        const tags = (row.v && row.v.tags) || [];
        if (!tags.some((x) => set.has(x))) continue;
        core.setPriv(row.owner, 'profile', { ...row.v, tags: [...new Set(tags.map((x) => (set.has(x) ? dest : x)))].filter(Boolean) });
        touched++;
      }
    }
  });
  return { ok: true, touched };
}

// ---------- history (a person's roles on a project) ----------
function historyOfPerson(pid) {
  const rows = q(
    `SELECT h.*, p.name AS pname, p.type AS ptype, p.apps AS papps FROM history h JOIN productions p ON p.id=h.production_id WHERE h.person_id=?`,
    pid
  );
  return rows.map((h) => decorateHistory(h, true));
}
// A person's days on a project: their ticks that are still shoot days of that project. A day
// taken off the project is not counted or paid, but its ticks are kept, so putting the day back
// puts the same people back on it.
const ON_DAY = 'JOIN prod_days pd ON pd.production_id=h.production_id AND pd.date=d.date';
function daysOfHistory(hid) {
  return q(
    `SELECT d.id, d.date, d.hours FROM history_days d JOIN history h ON h.id=d.history_id ${ON_DAY} WHERE d.history_id=? ORDER BY d.date`,
    hid
  );
}
function pattern(dates) {
  if (!dates.length) return '';
  if (dates.length === 1) return '1 day';
  const ds = dates.map((d) => new Date(d + 'T12:00:00')).sort((a, b) => a - b);
  let run = true;
  for (let i = 1; i < ds.length; i++)
    if ((ds[i] - ds[i - 1]) / DAY !== 1) {
      run = false;
      break;
    }
  if (run) return `${ds.length} days in a row`;
  const dows = ds.map((d) => d.getDay());
  if (dows.every((d) => d === 0 || d === 6)) return 'Weekends';
  if (dows.every((d) => d >= 1 && d <= 5)) return ds.length > 3 ? 'Weekdays' : 'Weeknights';
  return 'Spread out';
}
function decorateHistory(h, withPay) {
  const days = daysOfHistory(h.id);
  const out = {
    id: h.id,
    personId: h.person_id,
    productionId: h.production_id,
    project: h.pname,
    type: h.ptype,
    jobId: h.job_id,
    dept: h.dept,
    position: h.position,
    source: h.source,
    creditTitle: h.credit_title,
    include: !!h.include_credit,
    character: h.character,
    billing: h.billing,
    days: days.length,
    dates: days.map((d) => d.date),
    pattern: pattern(days.map((d) => d.date)),
    apps: jsonOr(h.papps, []),
  };
  if (withPay && state.dk) {
    settleOldPay();
    out.pay = core.getPriv(h.id, 'pay');
    out.cost = costOf(out);
  }
  return out;
}

// What a row is paid before anyone sets it on the Pay tab.
//
// It follows another row for the same job on this same project, then the usual rate on the
// person's card. It does not follow what another project pays. It used to: every row with no
// figure of its own took the newest figure found anywhere, so a rate typed on one project
// moved the totals of every other project that person was on.
//
// What the job last paid the person elsewhere is still where a new row starts. It is written
// into the row once, when the person is added (historyAdd), and is that row's own figure from
// then on.
const sameJobAs = (h) => (r) => (h.jobId ? r.job_id === h.jobId : r.position === h.position && r.dept === h.dept);
const firstPaid = (h, rows) => {
  for (const r of rows) {
    if (r.id === h.id) continue;
    const pay = core.getPriv(r.id, 'pay');
    if (pay && Number(pay.amount)) return pay;
  }
  return null;
};
// The same job on this project.
function payHere(h) {
  if (!h.personId || !h.productionId) return null;
  const here = q(
    'SELECT id, job_id, dept, position FROM history WHERE person_id=? AND production_id=? ORDER BY rowid DESC',
    h.personId,
    h.productionId
  );
  return firstPaid(h, here.filter(sameJobAs(h)));
}
// The same job on the person's most recent other work.
function payElsewhere(h) {
  if (!h.personId) return null;
  const anywhere = q('SELECT id, job_id, dept, position FROM history WHERE person_id=? ORDER BY rowid DESC LIMIT 40', h.personId);
  return firstPaid(h, anywhere.filter(sameJobAs(h)));
}
function payFromRate(h) {
  if (!state.dk) return {};
  const hit = payHere(h);
  if (hit) return hit;
  if (!h.jobId) return {};
  const pf = core.getProfile(h.personId) || {};
  return (pf.rates || {})[h.jobId] || {};
}
// A book from before that rule has rows that show a figure borrowed from another project.
// Each of them gets that figure written into it, once, so that no total changes on the day
// the rule does. Pay is private, so this waits for the first look at pay with the book open.
let paySettledFor = null;
core.onSwap(() => {
  paySettledFor = null;
});
function settleOldPay() {
  if (!state.dk || paySettledFor === state.db) return;
  if (DBm.getMeta(state.db, 'pay_settled') !== '1') {
    // Worked out for every row first and written afterwards, so one row's new figure cannot
    // become the answer for the next.
    const keep = [];
    for (const r of q('SELECT id, person_id, production_id, job_id, dept, position FROM history')) {
      const own = core.getPriv(r.id, 'pay');
      if (own && Object.keys(own).length) continue;
      const h = { id: r.id, personId: r.person_id, productionId: r.production_id, jobId: r.job_id, dept: r.dept, position: r.position };
      if (payHere(h)) continue;
      const was = payElsewhere(h);
      if (was) keep.push([r.id, was]);
    }
    tx(() => {
      for (const [id, pay] of keep) core.setPriv(id, 'pay', pay);
      DBm.setMeta(state.db, 'pay_settled', '1');
    });
  }
  paySettledFor = state.db;
}
// Money inside a sentence: $1,050, and cents only when there are some ($25.50).
const usd = (n) => {
  n = Number(n) || 0;
  return '$' + n.toLocaleString('en-US', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function costOf(h) {
  const pay = (h.pay && Object.keys(h.pay).length ? h.pay : payFromRate(h)) || {};
  const days = h.days || 0;
  const amt = Number(pay.amount) || 0;
  const len = Number(pay.dayLen) || 10;
  let base = 0,
    mathBase = '';
  switch (pay.type) {
    case 'hourly':
      base = amt * len * days;
      mathBase = `${count(days, 'day', 'days')} x ${count(len, 'hour', 'hours')} x ${usd(amt)} = ${usd(base)}`;
      break;
    case 'weekly': {
      const w = Math.ceil(days / 5);
      base = amt * w;
      mathBase = `${count(w, 'week', 'weeks')} x ${usd(amt)} = ${usd(base)}`;
      break;
    }
    case 'flat':
      base = amt;
      mathBase = `flat fee ${usd(amt)}`;
      break;
    default:
      base = amt * days;
      mathBase = `${count(days, 'day', 'days')} x ${usd(amt)} = ${usd(base)}`;
  }
  const kit = Number(pay.kit) || 0,
    food = (Number(pay.food) || 0) * days;
  const parts = [mathBase];
  if (kit) parts.push(`gear ${usd(kit)}`);
  if (food) parts.push(`food ${days} x ${usd(pay.food)} = ${usd(food)}`);
  return { base, kit, food, total: base + kit + food, math: parts.join('  ·  '), rate: pay };
}

function historyAdd({ personId, productionId, jobId, dept, position, copyDays = true, source = 'Entered by hand' }) {
  return tx(() => {
    const id = uid();
    let j = jobId ? one('SELECT * FROM jobs WHERE id=?', jobId) : null;
    run(
      'INSERT INTO history(id,person_id,production_id,job_id,dept,position,source) VALUES(?,?,?,?,?,?,?)',
      id,
      personId,
      productionId,
      j ? j.id : null,
      j ? j.dept : dept || '',
      j ? j.position : position || '',
      source
    );
    if (copyDays)
      for (const d of q('SELECT date FROM prod_days WHERE production_id=?', productionId))
        run('INSERT INTO history_days(id,history_id,date) VALUES(?,?,?)', uid(), id, d.date);
    // Where the row starts: what this job last paid the person on another project, unless a
    // row on this project already says. Written into the row, so it is this row's own figure.
    if (state.dk) {
      settleOldPay();
      const h = {
        id,
        personId,
        productionId,
        jobId: j ? j.id : null,
        dept: j ? j.dept : dept || '',
        position: j ? j.position : position || '',
      };
      const was = payHere(h) ? null : payElsewhere(h);
      if (was) core.setPriv(id, 'pay', { ...was });
    }
    return { ok: true, id };
  });
}
function historyUpdate(id, patch) {
  const h = one('SELECT * FROM history WHERE id=?', id);
  if (!h) return { ok: false };
  const m = {
    creditTitle: 'credit_title',
    include: 'include_credit',
    character: 'character',
    billing: 'billing',
    creditGroup: 'credit_group',
    dept: 'dept',
    position: 'position',
  };
  patch = patch && typeof patch === 'object' ? patch : {};
  tx(() => {
    // Object.hasOwn, not m[k]: "constructor" is a key of every object and is not a column.
    for (const k of Object.keys(patch))
      if (Object.hasOwn(m, k))
        run(`UPDATE history SET ${m[k]}=? WHERE id=?`, typeof patch[k] === 'boolean' ? (patch[k] ? 1 : 0) : patch[k], id);
    if (patch.pay && state.dk) {
      settleOldPay();
      core.setPriv(id, 'pay', patch.pay);
    }
  });
  return { ok: true };
}
function historyRemove(id) {
  tx(() => {
    run('DELETE FROM history_days WHERE history_id=?', id);
    run('DELETE FROM history WHERE id=?', id);
    core.delPriv(id, 'pay');
  });
  return { ok: true };
}
function historyDays(id, dates) {
  tx(() => {
    run('DELETE FROM history_days WHERE history_id=?', id);
    for (const d of dates) run('INSERT INTO history_days(id,history_id,date) VALUES(?,?,?)', uid(), id, d);
  });
  return { ok: true };
}

// ---------- projects ----------
function projectsAll({ archived = false } = {}) {
  const ps = q('SELECT * FROM productions WHERE COALESCE(archived,0)=? ORDER BY name', archived ? 1 : 0);
  const days = {};
  for (const r of q('SELECT production_id, date FROM prod_days')) (days[r.production_id] ||= []).push(r.date);
  const ppl = {};
  for (const r of q('SELECT production_id, COUNT(DISTINCT person_id) AS n, COUNT(*) AS lines FROM history GROUP BY production_id'))
    ppl[r.production_id] = r;
  const locs = {};
  for (const r of q('SELECT pl.production_id, l.name, l.city, l.state FROM prod_locations pl JOIN locations l ON l.id=pl.location_id'))
    (locs[r.production_id] ||= []).push(r);
  const names = {};
  for (const r of q(`SELECT h.production_id, p.name FROM history h JOIN people p ON p.id=h.person_id`))
    (names[r.production_id] ||= []).push(r.name);
  return ps.map((p) => {
    const d = (days[p.id] || []).sort();
    return {
      id: p.id,
      name: p.name,
      type: p.type,
      apps: jsonOr(p.apps, []),
      wranglerLink: p.wrangler_link,
      days: d.length,
      dates: d,
      year: d[0] ? d[0].slice(0, 4) : '',
      people: (ppl[p.id] || {}).n || 0,
      lines: (ppl[p.id] || {}).lines || 0,
      places: (locs[p.id] || []).map((x) => x.name),
      cities: (locs[p.id] || []).map((x) => x.city),
      search: [p.name, p.type, d[0] ? d[0].slice(0, 4) : '', (locs[p.id] || []).map((x) => x.name).join(' '), (names[p.id] || []).join(' ')]
        .join(' ')
        .toLowerCase(),
    };
  });
}
// ---------- the days a location is used on a project: one for each call sheet it is on ----------
// Every shoot day has a call sheet. A day whose sheet has been made counts for each place on it,
// found by its name and address, its name, or else its address. A day whose sheet is not made
// yet counts for the places Komanda puts on a new sheet: the first three of the project, as
// Create Call Sheet shows them. A sheet that cannot be read opens as a new one, so it counts as
// one. The number once typed for each place (prod_locations.days) is no longer read.
// Answers, for each place of the project: { days, dates: [{ date, made }] }.
const looseKey = (s) =>
  String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
const addressLine = (x) => [x.address, x.city, [x.state, x.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
function sheetDays(productionId) {
  const places = q(
    'SELECT pl.id, l.name, l.address, l.city, l.state, l.zip FROM prod_locations pl JOIN locations l ON l.id=pl.location_id WHERE pl.production_id=? ORDER BY pl.rowid',
    productionId
  ).map((p) => ({ id: p.id, n: looseKey(p.name), a: looseKey(addressLine(p)) }));
  const out = new Map(places.map((p) => [p.id, { days: 0, dates: [] }]));
  const sheets = new Map(q('SELECT date, data FROM callsheets WHERE production_id=?', productionId).map((r) => [r.date, r.data]));
  for (const { date } of q('SELECT date FROM prod_days WHERE production_id=? ORDER BY date', productionId)) {
    let rows = null; // null: no sheet made for this day yet
    if (sheets.has(date)) {
      try {
        const d = JSON.parse(sheets.get(date));
        if (d && typeof d === 'object') rows = Array.isArray(d.locations) ? d.locations : [];
      } catch {
        rows = null;
      }
    }
    const on = new Set();
    if (rows === null) for (const p of places.slice(0, 3)) on.add(p.id);
    else
      for (const x of rows) {
        if (!x || typeof x !== 'object') continue;
        const n = looseKey(x.name),
          a = looseKey(x.address);
        let hit = n && a ? places.filter((p) => p.n === n && p.a === a) : [];
        if (!hit.length && n) hit = places.filter((p) => p.n === n);
        if (!hit.length && a) hit = places.filter((p) => p.a === a);
        for (const p of hit) on.add(p.id);
      }
    for (const pid of on) {
      const o = out.get(pid);
      o.days++;
      o.dates.push({ date, made: rows !== null });
    }
  }
  return out;
}
// The book's locations that a project's call sheets name and that are not among the project's own
// locations yet, found the way sheetDays finds them, with the dates of those sheets. A call sheet
// names its locations as text, picked from the Locations list or typed, so a location used only on
// a call sheet was missing from the project: "0 locations" on a project whose call sheet used
// Albright Memorial Library. Archived locations are left out.
function sheetPlaces(productionId) {
  const linked = new Set(q('SELECT location_id FROM prod_locations WHERE production_id=?', productionId).map((r) => r.location_id));
  const book = q('SELECT id, name, address, city, state, zip FROM locations WHERE archived=0')
    .filter((l) => !linked.has(l.id))
    .map((l) => ({ ...l, n: looseKey(l.name), a: looseKey(addressLine(l)) }));
  const out = new Map();
  if (!book.length) return [];
  for (const r of q('SELECT date, data FROM callsheets WHERE production_id=? ORDER BY date', productionId)) {
    let rows = [];
    try {
      const d = JSON.parse(r.data);
      rows = d && Array.isArray(d.locations) ? d.locations : [];
    } catch {
      rows = [];
    }
    for (const x of rows) {
      if (!x || typeof x !== 'object') continue;
      const n = looseKey(x.name),
        a = looseKey(x.address);
      let hit = n && a ? book.filter((l) => l.n === n && l.a === a) : [];
      if (!hit.length && n) hit = book.filter((l) => l.n === n);
      if (!hit.length && a) hit = book.filter((l) => l.a === a);
      for (const l of hit) {
        if (!out.has(l.id))
          out.set(l.id, { lid: l.id, name: l.name, address: l.address, city: l.city, state: l.state, zip: l.zip, dates: [] });
        const o = out.get(l.id);
        if (!o.dates.includes(r.date)) o.dates.push(r.date);
      }
    }
  }
  return [...out.values()];
}
function projectGet(id) {
  const p = one('SELECT * FROM productions WHERE id=?', id);
  if (!p) return null;
  p.apps = jsonOr(p.apps, []);
  p.dayRows = q('SELECT id,date,source FROM prod_days WHERE production_id=? ORDER BY date', id);
  // One query: the day count and the phone used to be two more queries for every line.
  p.lines = q(
    `SELECT h.id, h.person_id, pe.name, h.dept, h.position, h.include_credit, h.character, h.billing, h.credit_title, h.source,
      (SELECT COUNT(*) FROM history_days d ${ON_DAY} WHERE d.history_id=h.id) AS days, pe.phone AS phone_raw
    FROM history h JOIN people pe ON pe.id=h.person_id WHERE h.production_id=?`,
    id
  ).map(({ phone_raw, ...h }) => ({ ...h, phone: fmtPhone(phone_raw) }));
  // In the order they were added, which is the order a new call sheet takes the first three in.
  const sd = sheetDays(id);
  p.places = q(
    `SELECT pl.id, pl.days, l.id AS lid, l.name, l.address, l.city, l.state, l.zip FROM prod_locations pl JOIN locations l ON l.id=pl.location_id WHERE pl.production_id=? ORDER BY pl.rowid`,
    id
  ).map((x) => ({
    ...x,
    ...sd.get(x.id),
    contacts: q(
      `SELECT pe.name, lc.label FROM location_contacts lc JOIN people pe ON pe.id=lc.person_id WHERE lc.location_id=? ORDER BY lc.sort`,
      x.lid
    ),
  }));
  p.sheetPlaces = sheetPlaces(id);
  return p;
}
function projectSave(p) {
  if (!String(p.name || '').trim()) return { ok: false, error: 'A project needs a name.' };
  const id = p.id || uid();
  if (!p.id)
    run(
      'INSERT INTO productions(id,name,type,apps,created) VALUES(?,?,?,?,?)',
      id,
      p.name,
      p.type || '',
      JSON.stringify(p.apps || []),
      now()
    );
  else
    run(
      'UPDATE productions SET name=?, type=?, wrangler_link=COALESCE(?, wrangler_link), change_no=change_no+1 WHERE id=?',
      p.name,
      p.type || '',
      p.wranglerLink ?? null,
      id
    );
  return { ok: true, id };
}
function projectDelete(id) {
  tx(() => {
    for (const h of q('SELECT id FROM history WHERE production_id=?', id)) historyRemove(h.id);
    for (const pl of q('SELECT id FROM prod_locations WHERE production_id=?', id)) core.delPriv(pl.id, 'cost');
    run('DELETE FROM prod_days WHERE production_id=?', id);
    run('DELETE FROM prod_locations WHERE production_id=?', id);
    run('DELETE FROM callsheets WHERE production_id=?', id);
    run('DELETE FROM productions WHERE id=?', id);
    core.delPriv(id, 'credits');
  });
  return { ok: true };
}
function dayAdd(pid, date, source = 'By hand') {
  if (one('SELECT 1 FROM prod_days WHERE production_id=? AND date=?', pid, date)) return { ok: true };
  tx(() => {
    // Whoever is on every day the project has so far is on the new day too. Days used to reach
    // only the people added after them, so crew added before the days were picked stood at 0
    // days and cost nothing. Someone on only some of the days is left as they are.
    const total = one('SELECT COUNT(*) AS n FROM prod_days WHERE production_id=?', pid).n;
    const full = q(
      `SELECT h.id FROM history h WHERE h.production_id=? AND (SELECT COUNT(*) FROM history_days d ${ON_DAY} WHERE d.history_id=h.id)=?`,
      pid,
      total
    );
    run('INSERT INTO prod_days(id,production_id,date,source) VALUES(?,?,?,?)', uid(), pid, date, source);
    for (const h of full)
      if (!one('SELECT 1 FROM history_days WHERE history_id=? AND date=?', h.id, date))
        run('INSERT INTO history_days(id,history_id,date) VALUES(?,?,?)', uid(), h.id, date);
  });
  return { ok: true };
}
function dayRemove(id) {
  run('DELETE FROM prod_days WHERE id=?', id);
  return { ok: true };
}
function projectPlaceAdd(pid, lid, days = 1) {
  run('INSERT INTO prod_locations(id,production_id,location_id,days) VALUES(?,?,?,?)', uid(), pid, lid, days);
  return { ok: true };
}
function projectPlaceRemove(id) {
  tx(() => {
    run('DELETE FROM prod_locations WHERE id=?', id);
    core.delPriv(id, 'cost');
  });
  return { ok: true };
}
function projectPlaceDays(id, days) {
  run('UPDATE prod_locations SET days=? WHERE id=?', days, id);
  return { ok: true };
}

// Cost breakdown: department -> job -> person, plus locations. Private.
function projectCosts(id) {
  if (!state.dk) return { locked: true };
  settleOldPay();
  const lines = q(
    `SELECT h.*, pe.name AS pname, p.name AS prname FROM history h JOIN people pe ON pe.id=h.person_id JOIN productions p ON p.id=h.production_id WHERE h.production_id=?`,
    id
  );
  const depts = new Map();
  let people = 0;
  for (const r of lines) {
    const h = decorateHistory({ ...r, pname: r.prname }, true);
    const c = h.cost;
    people += c.total;
    const dn = r.dept || 'Other',
      jn = r.position || 'Other';
    const d = depts.get(dn) || { name: dn, total: 0, people: new Set(), jobs: new Map() };
    depts.set(dn, d);
    d.total += c.total;
    d.people.add(r.person_id);
    const j = d.jobs.get(jn) || { name: jn, total: 0, people: [] };
    d.jobs.set(jn, j);
    // The rate the figure came from, so the Pay tab can show it in a box and let it be
    // changed there rather than sending you to the person and back.
    const pay = (h.pay && Object.keys(h.pay).length ? h.pay : payFromRate(h)) || {};
    j.total += c.total;
    j.people.push({
      historyId: h.id,
      personId: r.person_id,
      name: r.pname,
      days: h.days,
      total: c.total,
      math: c.math,
      rate: Number(pay.amount) || 0,
      payType: pay.type || 'daily',
      kit: Number(pay.kit) || 0,
      food: Number(pay.food) || 0,
      dayLen: Number(pay.dayLen) || 0,
    });
  }
  const sd = sheetDays(id);
  const places = q(
    `SELECT pl.id, pl.days, l.id AS lid, l.name FROM prod_locations pl JOIN locations l ON l.id=pl.location_id WHERE pl.production_id=? ORDER BY pl.rowid`,
    id
  ).map((x) => ({ ...x, days: sd.get(x.id).days }));
  let loc = 0;
  const pl = [];
  for (const x of places) {
    const cost = core.getPriv(x.id, 'cost') || {};
    const fee = (Number(cost.fee) || 0) * (cost.perDay === false ? 1 : x.days);
    const permit = Number(cost.permit) || 0;
    const total = fee + permit;
    loc += total;
    const ct = q(
      `SELECT pe.id, pe.name, lc.label FROM location_contacts lc JOIN people pe ON pe.id=lc.person_id WHERE lc.location_id=? ORDER BY lc.sort LIMIT 1`,
      x.lid
    )[0];
    pl.push({
      id: x.id,
      lid: x.lid,
      name: x.name,
      days: x.days,
      total,
      payee: ct ? { id: ct.id, name: ct.name, label: ct.label } : null,
      math: `Place fee ${cost.perDay === false ? 'flat' : count(x.days, 'day', 'days') + ' x'} ${usd(cost.fee)}${cost.perDay === false ? '' : ' = ' + usd(fee)}${permit ? '  ·  permit ' + usd(permit) : ''}`,
      cost,
    });
  }
  const total = people + loc;
  const list = [...depts.values()]
    .map((d) => ({
      name: d.name,
      total: d.total,
      count: d.people.size,
      pct: total ? Math.round((d.total / total) * 100) : 0,
      jobs: [...d.jobs.values()].map((j) => ({ ...j, count: j.people.length })).sort((a, b) => b.total - a.total),
    }))
    .sort((a, b) => b.total - a.total);
  return { total, peopleTotal: people, locationTotal: loc, depts: list, places: pl, placePct: total ? Math.round((loc / total) * 100) : 0 };
}
function placeCostSet(prodPlaceId, cost) {
  core.setPriv(prodPlaceId, 'cost', cost);
  return { ok: true };
}

// ---------- locations ----------
function locationsAll({ archived = false } = {}) {
  const ls = q(
    'SELECT id,name,address,city,state,zip,type,tags,notes FROM locations WHERE COALESCE(archived,0)=? ORDER BY name',
    archived ? 1 : 0
  );
  const cs = {};
  for (const r of q(
    `SELECT lc.location_id, pe.name, pe.phone, pe.email, lc.label FROM location_contacts lc JOIN people pe ON pe.id=lc.person_id ORDER BY lc.sort`
  ))
    (cs[r.location_id] ||= []).push({ ...r, phone: fmtPhone(r.phone) });
  const last = {};
  for (const r of q(
    `SELECT pl.location_id, MAX(d.date) AS d FROM prod_locations pl JOIN prod_days d ON d.production_id=pl.production_id GROUP BY pl.location_id`
  ))
    last[r.location_id] = r.d;
  const pr = {};
  for (const r of q(`SELECT pl.location_id, p.name FROM prod_locations pl JOIN productions p ON p.id=pl.production_id`))
    (pr[r.location_id] ||= []).push(r.name);
  return ls.map((l) => ({
    ...l,
    contacts: cs[l.id] || [],
    contactText: (cs[l.id] || []).map((c) => c.name).join(', '),
    lastUsed: last[l.id] || '',
    projects: pr[l.id] || [],
    search: [
      l.name,
      l.address,
      l.city,
      l.state,
      l.zip,
      l.tags,
      l.type,
      (cs[l.id] || []).map((c) => c.name + ' ' + c.label).join(' '),
      (pr[l.id] || []).join(' '),
    ]
      .join(' ')
      .toLowerCase(),
  }));
}
function locationGet(id) {
  const l = one(
    'SELECT id,name,address,city,state,zip,type,tags,notes,archived,change_no,(photo IS NOT NULL) AS has_photo FROM locations WHERE id=?',
    id
  );
  if (!l) return null;
  l.contacts = q(
    `SELECT lc.id, lc.person_id, pe.name, pe.phone, lc.label, lc.note FROM location_contacts lc JOIN people pe ON pe.id=lc.person_id WHERE lc.location_id=? ORDER BY lc.sort, lc.rowid`,
    id
  ).map((c) => ({ ...c, phone: fmtPhone(c.phone) }));
  const byProject = new Map();
  l.usedOn = q(
    `SELECT pl.id, pl.days, p.id AS pid, p.name FROM prod_locations pl JOIN productions p ON p.id=pl.production_id WHERE pl.location_id=?`,
    id
  ).map((u) => {
    if (!byProject.has(u.pid)) byProject.set(u.pid, sheetDays(u.pid));
    return { ...u, ...byProject.get(u.pid).get(u.id) };
  });
  return l;
}
function locationSave(l) {
  if (!l || !String(l.name || '').trim()) return { ok: false, error: 'A location needs a name.' };
  const id = l.id || uid();
  if (!l.id)
    run(
      'INSERT INTO locations(id,name,address,city,state,zip,type,tags,notes,created) VALUES(?,?,?,?,?,?,?,?,?,?)',
      id,
      l.name,
      l.address || '',
      l.city || '',
      l.state || '',
      l.zip || '',
      l.type || '',
      l.tags || '',
      l.notes || '',
      now()
    );
  else
    run(
      'UPDATE locations SET name=?, address=?, city=?, state=?, zip=?, type=?, tags=?, notes=?, change_no=change_no+1 WHERE id=?',
      l.name,
      l.address || '',
      l.city || '',
      l.state || '',
      l.zip || '',
      l.type || '',
      l.tags || '',
      l.notes || '',
      id
    );
  return { ok: true, id };
}
function locationDelete(id) {
  tx(() => {
    run('DELETE FROM location_contacts WHERE location_id=?', id);
    for (const pl of q('SELECT id FROM prod_locations WHERE location_id=?', id)) core.delPriv(pl.id, 'cost');
    run('DELETE FROM prod_locations WHERE location_id=?', id);
    run('DELETE FROM locations WHERE id=?', id);
  });
  return { ok: true };
}
function contactAdd({ locationId, personId, newName, label, note }) {
  if (!personId && !String(newName || '').trim()) return { ok: false, error: 'Pick a person from the list, or type a name.' };
  return tx(() => {
    let pid = personId;
    if (!pid) {
      pid = uid();
      {
        const n = N.splitName(newName);
        run(
          'INSERT INTO people(id,name,first,mi,last,created) VALUES(?,?,?,?,?,?)',
          pid,
          N.joinName(n.first, n.mi, n.last) || newName,
          n.first,
          n.mi,
          n.last,
          now()
        );
      }
    }
    if (one('SELECT 1 FROM location_contacts WHERE location_id=? AND person_id=?', locationId, pid))
      return { ok: false, error: 'That person is already a contact here.' };
    const n = one('SELECT COUNT(*) c FROM location_contacts WHERE location_id=?', locationId).c;
    run(
      'INSERT INTO location_contacts(id,location_id,person_id,label,note,sort) VALUES(?,?,?,?,?,?)',
      uid(),
      locationId,
      pid,
      label || '',
      note || '',
      n
    );
    return { ok: true, personId: pid };
  });
}
function contactUpdate(id, label, note) {
  run('UPDATE location_contacts SET label=?, note=? WHERE id=?', label, note, id);
  return { ok: true };
}
function contactRemove(id) {
  run('DELETE FROM location_contacts WHERE id=?', id);
  return { ok: true };
}

// ---------- plain questions (all offline) ----------
function ask(text) {
  const t = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[?]/g, '');
  const P = peopleAll();
  let m;
  if ((m = t.match(/^(?:who|which people) worked (?:as an? )?(.+?) on (.+)$/))) {
    const proj = projectsAll().find((p) => t.includes(p.name.toLowerCase()));
    const role = m[1].replace(/\s+/g, ' ');
    if (proj) {
      const ids = new Set(
        q(
          'SELECT person_id FROM history WHERE production_id=? AND (lower(position) LIKE ? OR lower(dept) LIKE ?)',
          proj.id,
          '%' + role + '%',
          '%' + role + '%'
        ).map((r) => r.person_id)
      );
      return { kind: 'people', ids: [...ids], used: [`Job: ${role}`, `Project: ${proj.name}`] };
    }
  }
  if ((m = t.match(/^who worked on (.+)$/))) {
    const proj = projectsAll().find((p) => m[1].includes(p.name.toLowerCase()));
    if (proj)
      return {
        kind: 'people',
        ids: q('SELECT DISTINCT person_id FROM history WHERE production_id=?', proj.id).map((r) => r.person_id),
        used: [`Project: ${proj.name}`],
      };
  }
  if (
    (m = t.match(/^(.+?) (?:i'?ve|i have|we'?ve) (?:used|worked with|hired) (?:more than|over|at least) (\w+) times?$/)) ||
    (m = t.match(/^(.+?) (?:i'?ve|i have) used (?:more than|over) (\w+)$/))
  ) {
    const words = { once: 1, twice: 2, thrice: 3, one: 1, two: 2, three: 3, four: 4, five: 5 };
    const n = Number(m[2]) || words[m[2]] || 2;
    const role = m[1].replace(/s$/, '').trim();
    const rows = q(
      'SELECT person_id, COUNT(DISTINCT production_id) c FROM history WHERE lower(position) LIKE ? OR lower(dept) LIKE ? GROUP BY person_id',
      '%' + role + '%',
      '%' + role + '%'
    );
    return {
      kind: 'people',
      ids: rows.filter((r) => r.c > n).map((r) => r.person_id),
      used: [`Job: ${role}`, `Worked with me more than ${n} times`],
    };
  }
  if ((m = t.match(/^which projects did (.+?) work on$/))) {
    const p = P.find((x) => x.name.toLowerCase() === m[1].trim());
    if (p)
      return {
        kind: 'projects',
        ids: q('SELECT DISTINCT production_id FROM history WHERE person_id=?', p.id).map((r) => r.production_id),
        used: [`Person: ${p.name}`],
      };
  }
  if ((m = t.match(/^which (?:places|locations) did we use for (.+)$/))) {
    const proj = projectsAll().find((p) => m[1].includes(p.name.toLowerCase()));
    if (proj)
      return {
        kind: 'places',
        ids: q('SELECT location_id FROM prod_locations WHERE production_id=?', proj.id).map((r) => r.location_id),
        used: [`Project: ${proj.name}`],
      };
  }
  if ((m = t.match(/^who is the contact for (.+)$/))) {
    const l = locationsAll().find((x) => m[1].includes(x.name.toLowerCase()));
    if (l)
      return {
        kind: 'people',
        ids: q('SELECT person_id FROM location_contacts WHERE location_id=?', l.id).map((r) => r.person_id),
        used: [`Place: ${l.name}`],
      };
  }
  return {
    kind: 'none',
    used: [],
    tip: 'Try: "Who worked as a gaffer on Night Train?", "Gaffers I have used more than twice", "Which projects did Maria Alvarez work on?", "Which locations did we use for Night Train?", or "Who is the contact for Miller Farm?"',
  };
}

module.exports = {
  listRetag,
  geoAll,
  geoSave,
  peopleBulk,
  addRole,
  projectsBulk,
  locationsBulk,
  fmtPhone,
  peopleAll,
  personGet,
  personSave,
  personArchive,
  personDelete,
  readPhones,
  readEmails,
  contactReadable,
  archiveAdd,
  archiveOf,
  archiveMove,
  archiveDrop,
  archiveUse,
  personUsage,
  photoGet,
  photoSet,
  historyAdd,
  historyUpdate,
  historyRemove,
  historyDays,
  costOf,
  projectsAll,
  projectGet,
  projectSave,
  projectDelete,
  dayAdd,
  dayRemove,
  projectPlaceAdd,
  projectPlaceRemove,
  projectPlaceDays,
  projectCosts,
  sheetDays,
  placeCostSet,
  projectArchive,
  locationArchive,
  archiveCounts,
  archivedCount,
  listsGet,
  listAdd,
  listRemove,
  locationsAll,
  locationGet,
  locationSave,
  locationDelete,
  contactAdd,
  contactUpdate,
  contactRemove,
  ask,
  q,
  one,
  run,
  tx,
  uid,
  now,
  isCast,
  pattern,
};
