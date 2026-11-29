// Import, export, duplicates and merge.
const fs = require('fs');
const D = require('./data');
const core = require('./core');
const { state } = core;

function parseCSV(text) {
  const rows = []; let row = [], cur = '', inq = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (inq) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') inq = false; else cur += c; }
    else if (c === '"') inq = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cur += c; }
  row.push(cur); if (row.some((x) => x !== '')) rows.push(row); return rows;
}
const csvCell = (v) => { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const pick = (o, names) => { for (const k of Object.keys(o)) if (names.includes(k.toLowerCase().replace(/[^a-z]/g, ''))) return String(o[k] || '').trim(); return ''; };

function fromObj(o) {
  let name = pick(o, ['name', 'fullname', 'displayname']);
  if (!name) name = [pick(o, ['firstname', 'first', 'givenname']), pick(o, ['lastname', 'last', 'surname', 'familyname'])].filter(Boolean).join(' ');
  return { name, phone: pick(o, ['phone', 'mobile', 'cell', 'phonenumber', 'tel']), email: pick(o, ['email', 'emailaddress', 'mail']),
    dept: pick(o, ['department', 'dept']), position: pick(o, ['position', 'job', 'role', 'title', 'jobtitle']),
    city: pick(o, ['city']), state: pick(o, ['state']), zip: pick(o, ['zip', 'zipcode', 'postalcode']) };
}
function parseVCard(text) {
  const out = []; for (const block of text.split(/BEGIN:VCARD/i).slice(1)) {
    const o = {}; const unfold = block.replace(/\r?\n[ \t]/g, '');
    for (const line of unfold.split(/\r?\n/)) { const m = line.match(/^([A-Za-z]+)[^:]*:(.*)$/); if (!m) continue; const k = m[1].toUpperCase(), v = m[2].trim();
      if (k === 'FN') o.name = v; else if (k === 'TEL' && !o.phone) o.phone = v; else if (k === 'EMAIL' && !o.email) o.email = v; else if (k === 'TITLE') o.position = v; else if (k === 'ORG') o.dept = v.replace(/;/g, ' ');
      else if (k === 'ADR') { const p = v.split(';'); o.city = p[3] || ''; o.state = p[4] || ''; o.zip = p[5] || ''; } }
    if (o.name) out.push(fromObj(o)); }
  return out;
}
function parseFile(file) {
  const ext = file.toLowerCase().split('.').pop(); const text = fs.readFileSync(file, 'utf8');
  if (ext === 'vcf') return { kind: 'vCard', rows: parseVCard(text) };
  if (ext === 'efcontacts' || ext === 'json') { let j; try { j = JSON.parse(text); } catch { throw new Error('This file is damaged or is not a contacts file.'); }
    const arr = Array.isArray(j) ? j : (j.contacts || j.people || j.crew || []); return { kind: 'Contacts file', rows: arr.map((x) => fromObj(x)) }; }
  const t = parseCSV(text); if (!t.length) return { kind: 'CSV', rows: [] };
  const head = t[0]; return { kind: 'CSV', rows: t.slice(1).map((r) => fromObj(Object.fromEntries(head.map((h, i) => [h, r[i]])))) };
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const digits = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : d; };

const sameJob = (x, j) => norm(x.position) === norm(j.position) && (!norm(x.dept) || !norm(j.dept) || norm(x.dept) === norm(j.dept));
function importPreview(file) {
  const { kind, rows } = parseFile(file); const people = D.q('SELECT id,name,phone,email FROM people');
  const ans = rows.filter((r) => r.name).map((r, i) => {
    const m = people.find((p) => (r.email && p.email && p.email.toLowerCase() === r.email.toLowerCase()) || (digits(r.phone).length >= 10 && digits(p.phone) === digits(r.phone)))
      || people.find((p) => norm(p.name) === norm(r.name));
    return { i, ...r, phone: r.phone ? D.fmtPhone(r.phone) : '', match: m ? { id: m.id, name: m.name, phone: D.fmtPhone(m.phone), email: m.email } : null, action: m ? 'merge' : 'add' };
  });
  return { kind, rows: ans, total: ans.length, same: ans.filter((x) => x.match).length };
}
function importApply(rows) {
  let added = 0, merged = 0, skipped = 0;
  D.tx(() => { for (const r of rows) {
    if (r.action === 'skip') { skipped++; continue; }
    const jobs = (r.position || r.dept) ? [{ dept: r.dept || '', position: r.position || '' }] : [];
    const extra = { city: r.city || '', state: r.state || '', zip: r.zip || '' };
    if (r.action === 'merge' && r.match) { mergeInto(r.match.id, r, jobs, extra); merged++; }
    else { const res = D.personSave({ name: r.name, phone: r.phone, email: r.email, jobs, profile: state.dk && (extra.city || extra.state || extra.zip) ? { extra } : undefined }); if (res.ok) added++; }
  } });
  return { ok: true, added, merged, skipped };
}
function mergeInto(id, r, jobs, extra) {
  const cur = D.personGet(id); const patch = { id, name: cur.name, phone: cur.phone || r.phone || '', email: cur.email || r.email || '',
    jobs: cur.jobs.slice() };
  for (const j of jobs) if (!patch.jobs.some((x) => sameJob(x, j))) patch.jobs.push(j);
  if (state.dk && (extra.city || extra.state || extra.zip)) { const pf = cur.profile || {}; const ex = pf.extra || {}; pf.extra = { ...ex, city: ex.city || extra.city, state: ex.state || extra.state, zip: ex.zip || extra.zip }; patch.profile = pf; }
  D.personSave(patch);
}

// ---- export ----
function exportRows() { return D.peopleAll({ archived: false }); }
function exportCSV(file) {
  const rows = exportRows(); const head = ['Name', 'Phone', 'Email', 'Department', 'Position', 'City', 'State', 'ZIP', 'Last project'];
  const lines = [head.join(',')];
  for (const p of rows) { const j = p.jobs[0] || {}; lines.push([p.name, p.phone, p.email, j.dept, j.position, p.city, p.state, p.zip, p.lastProject].map(csvCell).join(',')); }
  fs.writeFileSync(file, '\uFEFF' + lines.join('\r\n') + '\r\n'); return { ok: true, count: rows.length };
}
function exportVCard(file) {
  const rows = exportRows(); const out = rows.map((p) => { const j = p.jobs[0] || {}; const parts = p.name.split(' '); const last = parts.length > 1 ? parts.pop() : '';
    return ['BEGIN:VCARD', 'VERSION:3.0', `FN:${p.name}`, `N:${last};${parts.join(' ')};;;`, p.phone && `TEL;TYPE=CELL:${p.phone}`, p.email && `EMAIL:${p.email}`, j.position && `TITLE:${j.position}`, j.dept && `ORG:${j.dept}`, 'END:VCARD'].filter(Boolean).join('\r\n'); });
  fs.writeFileSync(file, out.join('\r\n') + '\r\n'); return { ok: true, count: rows.length };
}
// Shared contacts file for the other EF apps. Holds no private details.
function exportContacts(file) {
  const rows = exportRows(); const contacts = rows.map((p) => ({ name: p.name, phone: p.phone, email: p.email, jobs: p.jobs.map((j) => ({ department: j.dept, position: j.position })) }));
  fs.writeFileSync(file, JSON.stringify({ format: 'efcontacts', version: 1, exported: new Date().toISOString(), contacts }, null, 2)); return { ok: true, count: contacts.length };
}

// ---- duplicates ----
function findDuplicates() {
  const people = D.q('SELECT id,name,phone,email FROM people WHERE archived=0'); const not = new Set(D.q('SELECT a,b FROM not_same').map((r) => r.a + '|' + r.b));
  const pairs = []; const seen = new Set();
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const a = people[i], b = people[j]; const key = [a.id, b.id].sort().join('|'); if (not.has(key) || seen.has(key)) continue;
    const why = []; if (norm(a.name) === norm(b.name)) why.push('same name');
    if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) why.push('same email');
    if (digits(a.phone).length >= 10 && digits(a.phone) === digits(b.phone)) why.push('same phone');
    if (why.length) { seen.add(key); pairs.push({ a: D.personGet(a.id), b: D.personGet(b.id), why: why.join(', ') }); }
  }
  return pairs;
}
function notSame(a, b) { const [x, y] = [a, b].sort(); D.run('INSERT OR IGNORE INTO not_same(a,b) VALUES(?,?)', x, y); return { ok: true }; }
function merge(keepId, dropId) {
  D.tx(() => {
    const keep = D.personGet(keepId), drop = D.personGet(dropId);
    const jobs = keep.jobs.slice(); const jobIdMap = {};
    for (const j of drop.jobs) { const ex = jobs.find((x) => sameJob(x, j)); if (ex) jobIdMap[j.id] = ex.id; else jobs.push({ dept: j.dept, position: j.position, _from: j.id }); }
    const patch = { id: keepId, name: keep.name, phone: keep.phone || drop.phone, email: keep.email || drop.email, jobs: jobs.map(({ _from, ...j }) => j) };
    D.personSave(patch);
    const after = D.personGet(keepId).jobs;
    for (const j of jobs) if (j._from) { const nj = after.find((x) => sameJob(x, j)); if (nj) jobIdMap[j._from] = nj.id; }
    if (state.dk) {
      const a = core.getProfile(keepId) || {}, b = core.getProfile(dropId) || {};
      const m = { ...b, ...a, extra: { ...(b.extra || {}), ...(a.extra || {}) }, tags: [...new Set([...(a.tags || []), ...(b.tags || [])])],
        unions: { ...remap(b.unions, jobIdMap), ...(a.unions || {}) }, rates: { ...remap(b.rates, jobIdMap), ...(a.rates || {}) } };
      core.setProfile(keepId, m);
      for (const h of D.q('SELECT id FROM history WHERE person_id=?', dropId)) { const pay = core.getPriv(h.id, 'pay'); if (pay && Object.keys(pay).length) core.setPriv(h.id, 'pay', pay); }
    }
    D.run('UPDATE history SET person_id=?, job_id=COALESCE((SELECT 1 WHERE 0), job_id) WHERE person_id=?', keepId, dropId);
    for (const [from, to] of Object.entries(jobIdMap)) D.run('UPDATE history SET job_id=? WHERE job_id=?', to, from);
    D.run('UPDATE location_contacts SET person_id=? WHERE person_id=?', keepId, dropId);
    if (!keep.has_photo && drop.has_photo) D.run('UPDATE people SET photo=(SELECT photo FROM people WHERE id=?) WHERE id=?', dropId, keepId);
    D.run('DELETE FROM jobs WHERE person_id=?', dropId); D.run('DELETE FROM people WHERE id=?', dropId);
    D.run('DELETE FROM priv WHERE owner=? AND kind=?', dropId, 'profile');
  });
  return { ok: true };
}
function remap(o, map) { const r = {}; for (const [k, v] of Object.entries(o || {})) r[map[k] || k] = v; return r; }

module.exports = { importPreview, importApply, exportCSV, exportVCard, exportContacts, findDuplicates, notSame, merge, parseCSV, parseVCard };
