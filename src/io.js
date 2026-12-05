// Import, export, duplicates and merge.
const fs = require('fs');
const path = require('path');
const D = require('./data');
const core = require('./core');
const N = require('./names');
const XL = require('./xlsx');
const C = require('../renderer/caps');
const SW = require('./safewrite');
const { state } = core;

const IMPORT_MAX = 20 * 1024 * 1024;
const TOO_BIG = 'That file is too big to bring in (over 20 MB). Split it into smaller files and try again.';
// A text file as UTF-8, or as Windows-1252 when its bytes are not valid UTF-8, which is what
// Outlook and older Excel write. Read as UTF-8, every accented letter in those came in broken.
function readText(file) {
  if (fs.statSync(file).size > IMPORT_MAX) throw new Error(TOO_BIG);
  const buf = fs.readFileSync(file);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}
// Our own CSV export puts an apostrophe in front of a cell that starts with = + - or @, so a
// spreadsheet will not run it as a formula. Coming back in, that apostrophe is not part of the value.
const unguard = (v) => (/^'[=+\-@]/.test(v) ? v.slice(1) : v);

function parseCSV(text) {
  const rows = [];
  let row = [],
    cur = '',
    inq = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inq) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') inq = false;
      else cur += c;
    }
    // A quote mark opens a quoted field only at the start of one. In the middle of a field it
    // is a character like any other: 6" pipe, =HYPERLINK("...").
    else if (c === '"' && !cur.trim()) inq = true;
    else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}
const pick = (o, names) => {
  for (const k of Object.keys(o)) if (names.includes(k.toLowerCase().replace(/[^a-z]/g, ''))) return unguard(String(o[k] || '').trim());
  return '';
};

function fromObj(o) {
  if (Array.isArray(o.jobs))
    o = {
      ...o,
      position: o.jobs.map((j) => j.position || '').join('; '),
      department: o.jobs.map((j) => j.department || j.dept || '').join('; '),
    };
  let first = pick(o, ['firstname', 'first', 'givenname']),
    mi = pick(o, ['mi', 'middleinitial', 'middlename', 'middle']),
    last = pick(o, ['lastname', 'last', 'surname', 'familyname']);
  let name = pick(o, ['name', 'fullname', 'displayname']);
  if (!name) name = N.joinName(first, mi.slice(0, 1), last);
  if (first || last) {
    mi = mi.replace('.', '').slice(0, 1).toUpperCase();
  } else {
    const n = N.splitName(name);
    first = n.first;
    mi = n.mi;
    last = n.last;
  }
  const position = pick(o, ['position', 'job', 'jobs', 'role', 'title', 'jobtitle']),
    dept = pick(o, ['department', 'dept']);
  return {
    name,
    first,
    mi,
    last,
    phone: pick(o, ['phone', 'mobile', 'cell', 'phonenumber', 'tel']),
    email: pick(o, ['email', 'emailaddress', 'mail']),
    dept,
    position,
    street: pick(o, ['street', 'streetaddress', 'address', 'address1']),
    city: pick(o, ['city']),
    state: pick(o, ['state']),
    zip: pick(o, ['zip', 'zipcode', 'postalcode']),
  };
}
// Reading a card back: split on a ; that has no backslash in front of it, then undo the escapes.
const vUn = (s) => String(s || '').replace(/\\([\\,;nN])/g, (_, c) => (c === 'n' || c === 'N' ? ' ' : c));
const vSplit = (v) => {
  const out = [''];
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '\\' && i + 1 < v.length) {
      out[out.length - 1] += v[i] + v[i + 1];
      i++;
    } else if (v[i] === ';') out.push('');
    else out[out.length - 1] += v[i];
  }
  return out.map(vUn);
};
function parseVCard(text) {
  const out = [];
  for (const block of text.split(/BEGIN:VCARD/i).slice(1)) {
    const o = {};
    const unfold = block.replace(/\r?\n[ \t]/g, '');
    for (const line of unfold.split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z]+)[^:]*:(.*)$/);
      if (!m) continue;
      const k = m[1].toUpperCase(),
        v = m[2].trim();
      if (k === 'FN') o.name = vUn(v);
      else if (k === 'N') {
        const p = vSplit(v);
        o.last = p[0] || '';
        o.first = p[1] || '';
        o.mi = (p[2] || '').slice(0, 1);
      } else if (k === 'TEL' && !o.phone) o.phone = v;
      else if (k === 'EMAIL' && !o.email) o.email = v;
      else if (k === 'TITLE') o.position = vUn(v);
      else if (k === 'ORG') o.dept = vSplit(v).filter(Boolean).join(' ');
      else if (k === 'ADR') {
        const p = vSplit(v);
        o.street = p[2] || '';
        o.city = p[3] || '';
        o.state = p[4] || '';
        o.zip = p[5] || '';
      }
    }
    if (o.name) out.push(fromObj(o));
  }
  return out;
}
function parseFile(file, mapping) {
  const ext = file.toLowerCase().split('.').pop();
  if (ext === 'xlsx') return tableRows('Excel sheet', XL.read(file), mapping);
  const text = readText(file);
  if (ext === 'vcf') return { kind: 'vCard', rows: parseVCard(text) };
  if (ext === 'efcontacts' || ext === 'json') {
    let j;
    try {
      j = JSON.parse(text);
    } catch {
      throw new Error('This file is damaged or is not a contacts file.');
    }
    const arr = Array.isArray(j) ? j : j.contacts || j.people || j.crew || [];
    return { kind: 'Contacts file', rows: arr.map((x) => fromObj(x)) };
  }
  return tableRows('CSV', parseCSV(text), mapping);
}
// Words people use for each column, including Google Contacts and Outlook exports. Best guess first.
const ALIASES = {
  first: ['firstname', 'first', 'givenname'],
  mi: ['mi', 'middleinitial', 'middlename', 'middle'],
  last: ['lastname', 'last', 'surname', 'familyname'],
  name: ['name', 'fullname', 'displayname'],
  phone: ['phone', 'mobile', 'cell', 'phonenumber', 'tel', 'mobilephone', 'phone1value', 'primaryphone', 'homephone', 'businessphone'],
  email: ['email', 'emailaddress', 'mail', 'email1value', 'email1', 'emailvalue'],
  position: ['position', 'job', 'jobs', 'role', 'title', 'jobtitle', 'organization1title', 'organizationtitle'],
  dept: ['department', 'dept', 'organization1department'],
  street: ['street', 'streetaddress', 'address', 'address1', 'address1street', 'homestreet', 'businessstreet'],
  city: ['city', 'address1city', 'homecity', 'businesscity'],
  state: ['state', 'address1region', 'homestate', 'businessstate', 'region'],
  zip: ['zip', 'zipcode', 'postalcode', 'address1postalcode', 'homepostalcode', 'businesspostalcode'],
};
const FIELD_KEY = { dept: 'department' };
// Columns of Komanda's own people file that are worked out from the book, not read back from a file:
// its "Last project". An import passes over them, so Komanda's own file opens straight in the preview
// instead of asking which column is which.
const OWN_ONLY = new Set(['lastproject']);
const headKeys = (head) =>
  head.map((h) =>
    String(h || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  );
// Where else to look when a row has nothing in its phone or email column. An Outlook export has
// "Mobile Phone", "Business Phone" and "Home Phone"; the one picked is the phone, and a row
// without it takes the first of the others that has something. Fax, pager, assistant and
// switchboard columns are left alone: they are not the person's number.
const ALSO = {
  phone: /^((mobile|cell|cellular|primary|home|business|work|other)phone\d*|phone\d*(value)?|mobile|cell|tel)$/,
  email: /^e?mail\d*(address|value)?$/,
};
function alternates(head, map) {
  const keys = headKeys(head);
  const out = {};
  for (const [f, re] of Object.entries(ALSO)) {
    if (map[f] == null || map[f] < 0) continue; // "(none)" was picked for it: none it is
    const order = (k) => {
      const i = ALIASES[f].indexOf(k);
      return i < 0 ? ALIASES[f].length : i;
    };
    out[f] = keys
      .map((k, i) => ({ k, i }))
      .filter((x) => x.i !== map[f] && re.test(x.k))
      .sort((a, b) => order(a.k) - order(b.k) || a.i - b.i)
      .map((x) => x.i);
  }
  return out;
}
function guessMapping(head) {
  const keys = headKeys(head);
  const out = {};
  for (const [f, al] of Object.entries(ALIASES)) {
    for (const a of al) {
      const i = keys.indexOf(a);
      if (i >= 0) {
        out[f] = i;
        break;
      }
    }
  }
  return out;
}
function tableRows(kind, t, mapping) {
  if (!t.length) return { kind, rows: [] };
  const head = t[0].map((x) => String(x == null ? '' : x));
  const map = mapping || guessMapping(head);
  const alt = alternates(head, map);
  const has = (v) => String(v == null ? '' : v).trim() !== '';
  const rows = t.slice(1).map((r) => {
    const o = {};
    for (const [f, i] of Object.entries(map)) if (i != null && i >= 0) o[FIELD_KEY[f] || f] = r[i];
    for (const [f, cols] of Object.entries(alt))
      if (!has(o[f])) {
        const i = cols.find((c) => has(r[c]));
        if (i != null) o[f] = r[i];
      }
    return fromObj(o);
  });
  const skip = headKeys(head)
    .map((k, i) => (OWN_ONLY.has(k) ? i : -1))
    .filter((i) => i >= 0);
  return { kind, rows, table: { headers: head, mapping: map, sample: t.slice(1, 4), skip } };
}
const norm = N.key;
const digits = (s) => {
  const d = String(s || '').replace(/\D/g, '');
  return d.length === 11 && d[0] === '1' ? d.slice(1) : d;
};

const sameJob = (x, j) => norm(x.position) === norm(j.position) && (!norm(x.dept) || !norm(j.dept) || norm(x.dept) === norm(j.dept));
const jobsFromRow = (r) => {
  const ps = String(r.position || '')
      .split(';')
      .map((x) => x.trim()),
    ds = String(r.dept || '')
      .split(';')
      .map((x) => x.trim());
  const n = Math.max(ps.length, ds.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = ds.length === 1 ? ds[0] : ds[i] || '';
    if (ps[i] || d) out.push({ dept: d, position: ps[i] || '' });
  }
  return out;
};
// ---- phone, email and ZIP from a file ----
// What can be put right is put right on the way in. What cannot be read as a phone number, an
// email or a ZIP is not filled in: it is set aside, and the preview says so. A phone number or
// an email goes to the card's archive, a ZIP to its private notes (fix E01 and setAside below).
// "n/a", "none", "-" and the like are an empty box. Running it twice changes nothing more.
const BLANKISH = /^(?:n\.?\/?a\.?|none|no|nil|null|tbd|unknown|-+|\?+|\.+|0+)$/i;
const US = new Set(Object.values(C.STATE_CODE));
const blankish = (v) => !String(v == null ? '' : v).trim() || BLANKISH.test(String(v).trim());
function readZip(z, st) {
  const s = String(z == null ? '' : z)
    .trim()
    .replace(/\s+/g, ' ');
  if (blankish(s)) return { zip: '', bad: '' };
  if (US.has(C.fixState(String(st || '')))) {
    // Excel drops the 0 in front: 07030 comes back as 7030.
    if (/^\d{3,5}$/.test(s)) return { zip: s.padStart(5, '0'), bad: '' };
    const m = s.match(/^(\d{5})[ -]?(\d{4})$/);
    return m ? { zip: m[1] + '-' + m[2], bad: '' } : { zip: '', bad: s };
  }
  return /\d/.test(s) && /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(s) ? { zip: s.toUpperCase(), bad: '' } : { zip: '', bad: s };
}
function checkRow(raw) {
  const r = { ...raw };
  const aside = (Array.isArray(raw.aside) ? raw.aside : [])
    .filter((a) => a && ['phone', 'email', 'zip'].includes(a.kind) && String(a.value || '').trim())
    .map((a) => ({ kind: a.kind, value: String(a.value).trim(), why: a.why === 'extra' ? 'extra' : 'junk' }));
  const put = (kind, value, why) => {
    if (!aside.some((a) => a.kind === kind && a.value === value)) aside.push({ kind, value, why });
  };
  const take = (k, read) => {
    if (blankish(r[k])) {
      r[k] = '';
      return;
    }
    const got = read(r[k]);
    r[k] = got.good[0] || '';
    for (const x of got.good.slice(1)) put(k, x, 'extra');
    for (const x of got.bad) put(k, x, 'junk');
  };
  take('phone', D.readPhones);
  take('email', D.readEmails);
  const z = readZip(r.zip, r.state);
  r.zip = z.zip;
  // A ZIP is kept in the private notes, which need Komanda open with the password; without it
  // no address is brought in at all.
  if (z.bad && state.dk) put('zip', z.bad, 'junk');
  r.aside = aside;
  return r;
}
// What a row could not fill in goes where it can be found again. names gets the rows with something
// that could not be read; more, when given, the rows whose only extra was a second phone number or
// email, which the message after the import words differently. A row merged into a card passes no
// set for those: the card keeps its own number, and the file's go to its archive as for any merge.
function setAside(id, r, src, names, more) {
  for (const a of r.aside || []) {
    if (a.kind === 'zip') addPrivateNote(id, `ZIP in ${src} that could not be read as one: ${a.value}`);
    else
      D.archiveAdd(
        id,
        a.kind,
        a.value,
        `From the import of ${src}: ` +
          (a.why === 'extra'
            ? `another ${a.kind === 'phone' ? 'phone number' : 'email'} in the file`
            : `not read as ${a.kind === 'phone' ? 'a phone number' : 'an email'}`)
      );
  }
  const list = r.aside || [];
  if (list.some((a) => a.why !== 'extra')) names.add(r.name);
  else if (list.length && more) more.add(r.name);
}
function addPrivateNote(id, line) {
  if (!state.dk) return;
  const pf = core.getProfile(id) || {};
  const notes = addNoteLine(pf.notes, line);
  if (notes !== pf.notes) core.setProfile(id, { ...pf, notes });
}
function importPreview(file, mapping) {
  const { kind, rows, table } = parseFile(file, mapping);
  const people = D.q('SELECT id,name,first,mi,last,phone,email FROM people');
  // Four look-ups built once. "earliest" keeps the old rule's answer: the first person in book order.
  const order = new Map(people.map((p, i) => [p, i]));
  const byEmail = new Map(),
    byPhone = new Map(),
    byFirstLast = new Map(),
    byName = new Map();
  const put = (m, k, p) => {
    if (!k) return;
    const l = m.get(k);
    if (l) l.push(p);
    else m.set(k, [p]);
  };
  for (const p of people) {
    if (p.email) put(byEmail, p.email.toLowerCase(), p);
    const d = digits(p.phone);
    if (d.length >= 10) put(byPhone, d, p);
    const n = p.first != null ? p : N.splitName(p.name);
    if (N.key(n.first)) put(byFirstLast, N.key(n.first) + '|' + N.key(n.last), p);
    put(byName, N.key(p.name), p);
  }
  const earliest = (list) => list.reduce((best, p) => (best === null || order.get(p) < order.get(best) ? p : best), null);
  // The rows of the file are compared with the rows above them as well, by the same rules: the
  // tester's file had Bo Quill twice, with the same email, and both came in as new cards.
  const seen = { email: new Map(), phone: new Map(), fl: new Map(), name: new Map() };
  const done = [];
  const topmost = (list) => list.reduce((best, x) => (best === null || x.i < best.i ? x : best), null);
  const sameAbove = (r, d) => {
    const direct = [...((r.email && seen.email.get(r.email.toLowerCase())) || []), ...((d.length >= 10 && seen.phone.get(d)) || [])].filter(
      (x) => N.namesAgree(x, r)
    );
    const fl = N.key(r.first) ? seen.fl.get(N.key(r.first) + '|' + N.key(r.last)) : null;
    const named = [...(fl || []), ...(seen.name.get(N.key(r.name)) || [])].filter((x) => N.sameName(x, r));
    const e = topmost(direct) || topmost(named);
    return e && e.dupOf != null ? done[e.dupOf] : e;
  };
  const remember = (x, d) => {
    if (x.email) put(seen.email, x.email.toLowerCase(), x);
    if (d.length >= 10) put(seen.phone, d, x);
    const n = x.first != null ? x : N.splitName(x.name);
    if (N.key(n.first)) put(seen.fl, N.key(n.first) + '|' + N.key(n.last), x);
    put(seen.name, N.key(x.name), x);
  };
  const ans = rows
    .filter((r) => r.name)
    .map((raw, i) => {
      const r = checkRow(raw);
      const d = digits(r.phone);
      const direct = [...((r.email && byEmail.get(r.email.toLowerCase())) || []), ...((d.length >= 10 && byPhone.get(d)) || [])];
      // The same phone number or email makes someone the same person only when the names agree
      // too: a production office number or a shared email belongs to several people. Someone with
      // the same name comes next. A shared number under another name is still shown, as a
      // question: that row comes in as new unless "Merge with match" is picked.
      const m =
        earliest(direct.filter((p) => N.namesAgree(p, r))) ||
        earliest(
          [
            ...((N.key(r.first) && byFirstLast.get(N.key(r.first) + '|' + N.key(r.last))) || []),
            ...(byName.get(N.key(r.name)) || []),
          ].filter((p) => N.sameName(p, r))
        );
      // Someone in the book comes first. Otherwise a row higher up in the file that is the same
      // person: this row goes wherever that one goes.
      const e = m ? null : sameAbove(r, d);
      const other = m || e ? null : earliest(direct);
      const card = (p) => ({ id: p.id, name: p.name, phone: D.fmtPhone(p.phone), email: p.email });
      const row = {
        i,
        ...r,
        phone: r.phone ? D.fmtPhone(r.phone) : '',
        // A row above that only shares a number with someone does not hand that person on.
        match: m ? card(m) : e ? (e.shares ? null : e.match) : other ? card(other) : null,
        shares: other ? (r.email && other.email && r.email.toLowerCase() === other.email.toLowerCase() ? 'email' : 'phone') : '',
        dupOf: e ? e.i : null,
        action: m || e ? 'merge' : 'add',
      };
      remember(row, d);
      done.push(row);
      return row;
    });
  return {
    kind,
    rows: ans,
    total: ans.length,
    same: ans.filter((x) => x.match && !x.shares).length,
    shared: ans.filter((x) => x.shares).length,
    twice: ans.filter((x) => x.dupOf != null).length,
    table,
    file,
  };
}
// A contacts export is where SHOUTING comes from: Google and Outlook hand back
// "JOHN SMITH" and "SCRANTON". Tidy each row on the way in, so it is not left to
// whoever notices it later. Only casing changes; nothing is added or dropped, and
// matching has already happened by now, so it cannot change who merges with whom.
const CAPS_FIELDS = ['first', 'last', 'name', 'credit', 'street', 'city', 'position', 'dept', 'title'];
function tidyCase(r) {
  const out = { ...r };
  for (const k of CAPS_FIELDS) if (typeof out[k] === 'string' && out[k]) out[k] = C.fixCase(out[k], { street: k === 'street' });
  if (typeof out.mi === 'string' && out.mi) out.mi = out.mi.trim().toUpperCase();
  if (typeof out.state === 'string' && out.state) out.state = C.fixState(out.state);
  if (typeof out.email === 'string' && out.email) out.email = C.fixEmail(out.email);
  return out;
}

// o.file: the file the rows came from. It is named beside whatever a merge does not keep.
function importApply(rows, o = {}) {
  const src = o.file ? path.basename(String(o.file)) : 'a file';
  let added = 0,
    merged = 0,
    skipped = 0;
  const aside = new Set(),
    more = new Set();
  const made = new Map(); // a row of the file, and the card it went into
  D.tx(() => {
    for (const raw of rows) {
      if (raw.action === 'skip') {
        skipped++;
        continue;
      }
      const r = tidyCase(checkRow(raw));
      const jobs = jobsFromRow(r);
      const extra = { street: r.street || '', city: r.city || '', state: r.state || '', zip: r.zip || '' };
      const has = extra.street || extra.city || extra.state || extra.zip;
      // A row that repeats one higher up in the file goes into the card that row went into. If
      // that row was skipped, it comes in on its own.
      const into = r.action !== 'merge' ? null : r.dupOf != null && made.has(r.dupOf) ? made.get(r.dupOf) : r.match ? r.match.id : null;
      if (into && D.one('SELECT 1 FROM people WHERE id=?', into)) {
        mergeInto(into, r, jobs, extra, src);
        merged++;
        setAside(into, r, src, aside);
        made.set(r.i, into);
      } else {
        const res = D.personSave({
          first: r.first,
          mi: r.mi,
          last: r.last,
          name: r.name,
          phone: r.phone,
          email: r.email,
          jobs,
          profile: state.dk && has ? { extra } : undefined,
        });
        if (res.ok) {
          added++;
          setAside(res.id, r, src, aside, more);
          made.set(r.i, res.id);
        }
      }
    }
  });
  return { ok: true, added, merged, skipped, aside: [...aside], more: [...more] };
}
function mergeInto(id, r, jobs, extra, src) {
  const cur = D.personGet(id);
  const patch = {
    id,
    first: cur.first,
    mi: cur.mi || r.mi,
    last: cur.last,
    phone: cur.phone || r.phone || '',
    email: cur.email || r.email || '',
    jobs: cur.jobs.slice(),
  };
  for (const j of jobs) if (!patch.jobs.some((x) => sameJob(x, j))) patch.jobs.push(j);
  if (state.dk && (extra.street || extra.city || extra.state || extra.zip)) {
    const pf = cur.profile || {};
    const ex = pf.extra || {};
    pf.extra = {
      ...ex,
      street: ex.street || extra.street,
      city: ex.city || extra.city,
      state: ex.state || extra.state,
      zip: ex.zip || extra.zip,
    };
    // The card keeps its own address. The file's, when it is another one, goes into the
    // private notes, so that it is not lost either.
    const differs = ['street', 'city', 'state', 'zip'].some(
      (k) => ex[k] && extra[k] && String(ex[k]).trim().toLowerCase() !== String(extra[k]).trim().toLowerCase()
    );
    const line = [extra.street, extra.city, [extra.state, extra.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    if (differs) pf.notes = addNoteLine(pf.notes, `Another address, from the import of ${src}: ${line}`);
    patch.profile = pf;
  }
  D.personSave(patch);
  // The card keeps its own phone and email. The file's, when they are others, go to its archive.
  D.archiveAdd(id, 'phone', r.phone, 'From the import of ' + src);
  D.archiveAdd(id, 'email', r.email, 'From the import of ' + src);
}
// A line added to the private notes once: the same import twice does not write it twice.
function addNoteLine(notes, line) {
  const t = String(notes || '');
  if (t.split('\n').some((l) => l.trim() === line)) return t;
  return t.trim() ? t.replace(/\s+$/, '') + '\n' + line : line;
}

// ---- export ----
function exportRows(ids) {
  if (!ids || !ids.length) return D.peopleAll({ archived: false });
  const want = new Set(ids);
  return [...D.peopleAll({ archived: false }), ...D.peopleAll({ archived: true })].filter((p) => want.has(p.id));
}
function peopleTable(ids) {
  const rows = exportRows(ids);
  const head = ['First name', 'MI', 'Last name', 'Phone', 'Email', 'Department', 'Job', 'Street', 'City', 'State', 'ZIP', 'Last project'];
  return {
    title: 'People',
    head,
    rows: rows.map((p) => [
      p.first,
      p.mi,
      p.last,
      p.phone,
      p.email,
      [...new Set(p.jobs.map((j) => j.dept).filter(Boolean))].join('; '),
      p.jobs
        .map((j) => j.position)
        .filter(Boolean)
        .join('; '),
      p.street || '',
      p.city || '',
      p.state || '',
      p.zip || '',
      p.lastProject,
    ]),
  };
}
// vCard text: a backslash before \ , and ; and a line break written as \n (RFC 2426).
const vEsc = (s) =>
  String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');
function exportVCard(file, ids) {
  const rows = exportRows(ids);
  const out = rows.map((p) => {
    const j = p.jobs[0] || {};
    return [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${vEsc(p.name)}`,
      `N:${vEsc(p.last)};${vEsc(p.first)};${vEsc(p.mi)};;`,
      p.phone && `TEL;TYPE=CELL:${p.phone}`,
      p.email && `EMAIL:${p.email}`,
      j.position && `TITLE:${vEsc(j.position)}`,
      j.dept && `ORG:${vEsc(j.dept)}`,
      (p.street || p.city || p.state || p.zip) && `ADR;TYPE=HOME:;;${vEsc(p.street)};${vEsc(p.city)};${vEsc(p.state)};${vEsc(p.zip)};`,
      'END:VCARD',
    ]
      .filter(Boolean)
      .join('\r\n');
  });
  SW.writeAtomic(file, out.join('\r\n') + '\r\n');
  return { ok: true, count: rows.length };
}
// Shared contacts file for the other EF apps. Holds no private details.
function exportContacts(file, ids) {
  const rows = exportRows(ids);
  const contacts = rows.map((p) => ({
    name: p.name,
    first: p.first,
    mi: p.mi,
    last: p.last,
    phone: p.phone,
    email: p.email,
    jobs: p.jobs.map((j) => ({ department: j.dept, position: j.position })),
  }));
  SW.writeAtomic(file, JSON.stringify({ format: 'efcontacts', version: 1, exported: new Date().toISOString(), contacts }, null, 2));
  return { ok: true, count: contacts.length };
}

// ---- duplicates ----
function findDuplicates() {
  const people = D.q('SELECT id,name,first,mi,last,phone,email FROM people WHERE archived=0');
  const not = new Set(D.q('SELECT a,b FROM not_same').map((r) => r.a + '|' + r.b));
  const pairs = [];
  const seen = new Set();
  const buckets = new Map();
  // A key like 'a:' with nothing after the prefix is still truthy, so every person whose name
  // reduces to nothing (punctuation, a stray symbol, a bad CSV column) used to land in one
  // bucket and get compared against all the others: 1,200 such rows is 720,000 pointless pairs.
  const add = (k, i) => {
    if (!k || /^[a-z]:$/.test(k)) return;
    const l = buckets.get(k);
    if (l) l.push(i);
    else buckets.set(k, [i]);
  };
  people.forEach((p, i) => {
    const kf = N.key(p.first),
      kl = N.key(p.last);
    if (kf) add('n:' + kf + '|' + kl, i);
    add('a:' + N.key(p.name), i);
    if (p.email) add('e:' + p.email.toLowerCase(), i);
    if (digits(p.phone).length >= 10) add('p:' + digits(p.phone), i);
  });
  const cand = new Set();
  for (const l of buckets.values()) for (let x = 0; x < l.length; x++) for (let y = x + 1; y < l.length; y++) cand.add(l[x] * 1e6 + l[y]);
  for (const c of [...cand].sort((m, n) => m - n)) {
    const i = Math.floor(c / 1e6),
      j = c % 1e6;
    const a = people[i],
      b = people[j];
    const key = [a.id, b.id].sort().join('|');
    if (not.has(key) || seen.has(key)) continue;
    const why = [];
    const sn = N.sameName(a, b);
    if (sn === 'exact') why.push('same name');
    else if (sn === 'initial') why.push('same first and last name, one has a middle initial');
    if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) why.push('same email');
    if (digits(a.phone).length >= 10 && digits(a.phone) === digits(b.phone)) why.push('same phone');
    if (why.length) {
      seen.add(key);
      pairs.push({ a: D.personGet(a.id), b: D.personGet(b.id), why: why.join(', ') });
    }
  }
  // the card with more filled in goes first
  for (const p of pairs) {
    const sc = (x) => (x.mi ? 1 : 0) + (x.email ? 1 : 0) + (x.phone ? 1 : 0) + x.jobs.length + x.history.length;
    if (sc(p.b) > sc(p.a)) [p.a, p.b] = [p.b, p.a];
  }
  return pairs;
}
function notSame(a, b) {
  const [x, y] = [a, b].sort();
  D.run('INSERT OR IGNORE INTO not_same(a,b) VALUES(?,?)', x, y);
  return { ok: true };
}
// pick: { mi, email, phone, street, city, state, zip, first, last } each 'keep' or 'drop' (which card's value wins)
function merge(keepId, dropId, pick = {}) {
  let done = false;
  D.tx(() => {
    // The same card twice would end with that card deleted.
    const keep = D.personGet(keepId),
      drop = D.personGet(dropId);
    if (!keep || !drop || keepId === dropId) return;
    const jobs = keep.jobs.slice();
    const jobIdMap = {};
    for (const j of drop.jobs) {
      const ex = jobs.find((x) => sameJob(x, j));
      if (ex) jobIdMap[j.id] = ex.id;
      else jobs.push({ dept: j.dept, position: j.position, _from: j.id });
    }
    const w = (f, a, b) => (pick[f] === 'drop' ? b || a : a || b);
    const patch = {
      id: keepId,
      first: w('first', keep.first, drop.first),
      mi: w('mi', keep.mi, drop.mi),
      last: w('last', keep.last, drop.last),
      phone: w('phone', keep.phone, drop.phone),
      email: w('email', keep.email, drop.email),
      jobs: jobs.map(({ _from, ...j }) => j),
    };
    D.personSave(patch);
    // The phone and email the card does not keep, of either card, go to its archive, and the
    // other card's archive comes along.
    for (const k of ['phone', 'email']) {
      D.archiveAdd(keepId, k, drop[k], `From ${drop.name}'s other card, merged into this one`);
      D.archiveAdd(keepId, k, keep[k], `Was this card's ${k} before the merge with ${drop.name}'s other card`);
    }
    D.archiveMove(dropId, keepId);
    const after = D.personGet(keepId).jobs;
    for (const j of jobs)
      if (j._from) {
        const nj = after.find((x) => sameJob(x, j));
        if (nj) jobIdMap[j._from] = nj.id;
      }
    if (state.dk) {
      const a = core.getProfile(keepId) || {},
        b = core.getProfile(dropId) || {};
      const ex = { ...(b.extra || {}), ...(a.extra || {}) };
      for (const f of ['street', 'city', 'state', 'zip']) if (pick[f] === 'drop' && (b.extra || {})[f]) ex[f] = b.extra[f];
      const m = {
        ...b,
        ...a,
        extra: ex,
        tags: [...new Set([...(a.tags || []), ...(b.tags || [])])],
        unions: { ...remap(b.unions, jobIdMap), ...(a.unions || {}) },
        rates: { ...remap(b.rates, jobIdMap), ...(a.rates || {}) },
      };
      core.setProfile(keepId, m);
    }
    if (!keep.credit_name && drop.credit_name) D.run('UPDATE people SET credit_name=? WHERE id=?', drop.credit_name, keepId);
    D.run('UPDATE history SET person_id=? WHERE person_id=?', keepId, dropId);
    for (const [from, to] of Object.entries(jobIdMap)) D.run('UPDATE history SET job_id=? WHERE job_id=?', to, from);
    D.run('UPDATE location_contacts SET person_id=? WHERE person_id=?', keepId, dropId);
    // Both cards may have been a contact at the same location: keep one row for each location.
    D.run(
      'DELETE FROM location_contacts WHERE person_id=? AND rowid NOT IN (SELECT MIN(rowid) FROM location_contacts WHERE person_id=? GROUP BY location_id)',
      keepId,
      keepId
    );
    D.run('DELETE FROM not_same WHERE a=? OR b=?', dropId, dropId);
    if (!keep.has_photo && drop.has_photo)
      D.run('UPDATE people SET photo=(SELECT photo FROM people WHERE id=?) WHERE id=?', dropId, keepId);
    D.run('DELETE FROM jobs WHERE person_id=?', dropId);
    D.run('DELETE FROM people WHERE id=?', dropId);
    D.run('DELETE FROM priv WHERE owner=? AND kind=?', dropId, 'profile');
    done = true;
  });
  return done
    ? { ok: true }
    : { ok: false, error: 'Those two cards cannot be merged: one of them is no longer in the book, or they are the same card.' };
}
function remap(o, map) {
  const r = {};
  for (const [k, v] of Object.entries(o || {})) r[map[k] || k] = v;
  return r;
}

module.exports = {
  importPreview,
  importApply,
  peopleTable,
  exportVCard,
  exportContacts,
  findDuplicates,
  notSame,
  merge,
  parseCSV,
  readText,
  unguard,
  TOO_BIG,
  IMPORT_MAX,
};
