// People list and profile.
const COLS = {
  name: { t: 'Name', w: 190, get: (p) => p.name, b: 1 }, phone: { t: 'Phone', w: 120, get: (p) => p.phone }, email: { t: 'Email', w: 190, get: (p) => p.email },
  jobs: { t: 'Jobs', w: 170, get: (p) => p.jobsText }, lastProject: { t: 'Last project', w: 150, get: (p) => p.lastProject }, lastDate: { t: 'Last worked', w: 110, get: (p) => fdate(p.lastDate), key: (p) => p.lastDate },
  days: { t: 'Days', w: 60, get: (p) => p.days, num: 1 }, projects: { t: 'Projects', w: 190, get: (p) => p.projects.join(', ') },
  city: { t: 'City', w: 110, get: (p) => p.city }, state: { t: 'State', w: 60, get: (p) => p.state }, zip: { t: 'ZIP', w: 70, get: (p) => p.zip },
  union: { t: 'Union', w: 90, get: (p) => p.union, priv: 1 }, dayRate: { t: 'Day rate', w: 90, get: (p) => (p.dayRate ? money(p.dayRate) : ''), key: (p) => Number(p.dayRate) || 0, num: 1, priv: 1 },
  tags: { t: 'Tags', w: 130, get: (p) => (p.tags || []).join(', '), priv: 1 },
};
const DEFAULT_COLS = ['name', 'phone', 'email', 'jobs', 'lastProject', 'days'];
function colPrefs(id, defs) { try { const v = JSON.parse(localStorage.getItem('cols_' + id)); if (v && v.order) return v; } catch { /* default */ } return { order: [...defs], widths: {}, sort: { k: id === 'people' ? 'name' : 'name', d: 1 } }; }
const saveCols = (id, p) => localStorage.setItem('cols_' + id, JSON.stringify(p));

// Reusable list with sortable, draggable, resizable columns, a Customise button, and side-to-side scrolling.
function listView({ id, cols, defs, rows, onDetails, empty, rowAction }) {
  let RA = rowAction;
  const P = colPrefs(id, defs); const unlocked = K.status.unlocked;
  const avail = Object.keys(cols).filter((k) => unlocked || !cols[k].priv);
  P.order = P.order.filter((k) => avail.includes(k)); if (!P.order.length) P.order = defs.filter((k) => avail.includes(k));
  const wrap = h('div', { class: 'tbl' }); const inner = h('div', { class: 'tin' }); const hd = h('div', { class: 'hd' }); const body = h('div', { class: 'body' });
  const w = (k) => P.widths[k] || cols[k].w; const actW = () => (RA ? 110 : 0);
  function draw() {
    hd.replaceChildren(...P.order.map((k) => {
      const c = cols[k]; const rs = h('span', { class: 'rs' }); const d = h('div', { draggable: 'true', style: { width: w(k) + 'px', flex: 'none' } }, c.t, P.sort.k === k ? h('span', { style: { color: 'var(--red)', marginLeft: 'auto' } }, P.sort.d > 0 ? '▲' : '▼') : null, rs);
      d.addEventListener('click', (e) => { if (e.target === rs) return; P.sort = { k, d: P.sort.k === k ? -P.sort.d : 1 }; saveCols(id, P); draw(); });
      d.addEventListener('dragstart', (e) => e.dataTransfer.setData('col', k)); d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('drop'); }); d.addEventListener('dragleave', () => d.classList.remove('drop'));
      d.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.getData('col'); if (!f || f === k) return; P.order.splice(P.order.indexOf(f), 1); P.order.splice(P.order.indexOf(k), 0, f); saveCols(id, P); draw(); });
      rs.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); const sx = e.clientX, sw = w(k); const mv = (m) => { P.widths[k] = Math.max(50, sw + m.clientX - sx); d.style.width = P.widths[k] + 'px'; body.querySelectorAll('.r').forEach((r) => { const cell = r.children[P.order.indexOf(k)]; if (cell) cell.style.width = P.widths[k] + 'px'; }); };
        const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); saveCols(id, P); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); });
      return d; }), ...(RA ? [h('div', { class: 'act', style: { width: actW() + 'px', flex: 'none', cursor: 'default' } }, '')] : []));
    const sc = cols[P.sort.k] || cols[P.order[0]]; const kf = sc.key || sc.get;
    const list = rows().slice().sort((a, b) => { const x = kf(a), y = kf(b); const r = sc.num ? (Number(x) || 0) - (Number(y) || 0) : String(x || '').localeCompare(String(y || ''), undefined, { numeric: true, sensitivity: 'base' }); return r * P.sort.d; });
    body.replaceChildren(...(list.length ? list.map((p) => h('div', { class: 'r', title: 'Double-click to open details', onDblclick: () => onDetails(p) }, ...P.order.map((k) => { const v = cols[k].get(p); return h('div', { style: { width: w(k) + 'px', flex: 'none' }, title: String(v) }, cols[k].b ? h('b', {}, v) : v); }),
      RA ? h('div', { class: 'act', style: { width: actW() + 'px', flex: 'none' } }, h('button', { class: 'ob2 sm', onClick: (e) => { e.stopPropagation(); RA.run(p); }, onDblclick: (e) => e.stopPropagation() }, RA.label)) : null)) : [h('div', { class: 'empty' }, empty || 'Nothing here yet.')]));
  }
  const custom = h('button', { class: 'ob2 sm', onClick: (e) => menu(e.currentTarget, [...avail.map((k) => ({ label: cols[k].t, check: P.order.includes(k), keep: true, run: () => { if (P.order.includes(k)) { if (P.order.length > 1) P.order = P.order.filter((x) => x !== k); } else P.order.push(k); saveCols(id, P); draw(); } })),
    { label: 'Reset columns', run: () => { P.order = defs.filter((k) => avail.includes(k)); P.widths = {}; saveCols(id, P); draw(); } }]) }, 'Customise columns');
  inner.append(hd, body); wrap.append(inner); draw(); const outer = h('div', { class: 'lvwrap' }, wrap, h('div', { class: 'tip' }, 'Tip: double-click a row to open its details.')); return { el: outer, redraw: draw, custom, setAction: (a) => { RA = a; draw(); } };
}

async function pagePeople() {
  let all = await api('peopleAll'); let q = '', chip = 'all', askIds = null; let nArch = await api('archivedCount');
  const search = h('input', { placeholder: 'Search names, phones, jobs, city, state, ZIP. Or ask a question and press Enter.' });
  const used = h('div', { class: 'ask' }); const count = h('span', { class: 'hint' }); const banner = h('div', {});
  const rows = () => all.filter((p) => (chip === 'all' || chip === 'archived' || (chip === 'crew' && p.isCrew) || (chip === 'cast' && p.isCast)) && (!askIds || askIds.has(p.id)) && (!q || q.split(/\s+/).every((t) => p.search.includes(t))));
  const lv = listView({ id: 'people', cols: COLS, defs: DEFAULT_COLS, rows, empty: all.length ? 'No one matches.' : 'No people yet. Add one, or bring a file in on the Backups page.', onDetails: (p) => go('person', p.id),
    rowAction: null });
  const upd = () => { lv.redraw(); count.textContent = plural(rows().length, 'person', 'people'); };
  search.addEventListener('input', debounce(() => { q = search.value.toLowerCase().trim(); askIds = null; used.replaceChildren(); upd(); }));
  search.addEventListener('keydown', async (e) => { if (e.key !== 'Enter' || search.value.trim().split(/\s+/).length < 3) return; const r = await api('ask', search.value);
    if (r.kind === 'people') { askIds = new Set(r.ids); q = ''; used.replaceChildren('I used: ', ...r.used.map((u) => h('b', {}, u + '  ')), h('a', { onClick: () => { askIds = null; search.value = ''; used.replaceChildren(); upd(); } }, 'Clear')); upd(); }
    else if (r.kind === 'none') used.textContent = r.tip; else toast('That answer is a list of ' + r.kind + '. Open that page and use the search there.'); });
  const chips = h('div', { class: 'chips' });
  const drawChips = () => chips.replaceChildren(...[['all', 'Everyone'], ['crew', 'Crew'], ['cast', 'Cast'], ['archived', 'Archived' + (nArch ? ` (${nArch})` : '')]].map(([k, t]) => h('button', { class: 'c' + (k === chip ? ' on' : '') + (k === 'archived' && nArch ? ' hot' : ''), onClick: async () => {
    chip = k; all = await api('peopleAll', { archived: k === 'archived' }); drawChips(); setBanner(); upd(); } }, t)));
  // rowAction is read by reference below so the Restore button only shows in the archive view
  const setBanner = () => { banner.replaceChildren(...(chip === 'archived' ? [h('div', { class: 'note' }, all.length ? 'These people are hidden from your book. Press Restore to bring one back. Nothing here is lost.' : 'Nobody is archived. When you archive a person, they wait here until you restore them.')] : []));
    lv.setAction(chip === 'archived' ? { label: 'Restore', run: async (p) => { await api('personArchive', p.id, false); toast(p.name + ' is back in your book.'); all = await api('peopleAll', { archived: true }); nArch = await api('archivedCount'); drawChips(); setBanner(); upd(); } } : null); };
  const page = h('div', { class: 'page' }, h('div', { class: 'top' }, search, h('button', { class: 'go sm', onClick: () => go('person', 'new') }, '+ Add person')), used,
    h('div', { class: 'top' }, chips, count, h('span', { style: { flex: 1 } }), h('button', { class: 'ob2 sm', onClick: () => go('dupes') }, 'Find doubles'), ...peopleCsvButtons(() => go('people')), lv.custom), banner, lv.el);
  drawChips(); setBanner(); upd(); return page;
}

const UNIONS = ['', 'Non-union', 'IATSE', 'SAG-AFTRA', 'DGA', 'WGA', 'Teamsters', 'Other'];
const norm = (v) => { if (Array.isArray(v)) return v.map(norm); if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) { const n = norm(v[k]); if (n === '' || n == null || (typeof n === 'object' && !Array.isArray(n) && !Object.keys(n).length)) continue; o[k] = n; } return o; } return v; };
async function pagePerson(id) {
  let isNew = id === 'new'; let pendingPhoto = null;
  const p = isNew ? { id: null, name: '', phone: '', email: '', jobs: [], history: [], profile: K.status.unlocked ? {} : null, change_no: null, unlocked: K.status.unlocked } : await api('personGet', id);
  if (!p) return h('div', { class: 'empty' }, 'That person was not found.');
  if (p.phoneFmt) p.phone = p.phoneFmt;
  const pf = p.profile || {}; pf.extra ||= {}; pf.safety ||= {}; pf.credit ||= {}; pf.business ||= {}; pf.unions ||= {}; pf.rates ||= {}; pf.tags ||= [];
  const jobs = p.jobs.map((j) => ({ ...j })); let tab = K.personTab || 'contact'; K.personTab = null; const box = h('div', { class: 'scroll' }); const reg = new Map();
  const dirtyNow = () => K.guard && K.guard.paint && K.guard.paint();
  const jkey = (j) => j.id || (j.tk ||= Math.random().toString(36).slice(2));
  const F = (label, obj, key, opts = {}) => { const inp = opts.area ? h('textarea', { value: obj[key] || '' }) : h('input', { value: obj[key] || '', placeholder: opts.ph || '' });
    if (opts.kind) { bindKind(inp, opts.kind); reg.set(tab + label, { label, kind: opts.kind, tab, get: () => obj[key] }); }
    inp.addEventListener('input', () => { obj[key] = inp.value; }); return h('div', { class: 'f' }, h('label', {}, label), inp); };
  const priv = (fn) => (p.unlocked ? fn() : h('div', { class: 'note' }, 'This part is locked. Open Komanda with your password to see and change it.'));
  function draw() {
    box.replaceChildren(...[tab === 'contact' ? contact() : tab === 'work' ? work() : tab === 'history' ? history() : privateTab()]);
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === tab));
  }
  function contact() {
    return h('div', {}, h('div', { class: 'row' }, F('Full name', p, 'name'), F('Phone', p, 'phone', { ph: '570-555-0100', kind: 'phone' }), F('Email', p, 'email', { ph: 'name@site.com', kind: 'email' })),
      p.unlocked ? h('div', {}, h('div', { class: 'row' }, F('City', pf.extra, 'city', { kind: 'city' }), F('State', pf.extra, 'state', { ph: 'PA', kind: 'state' }), F('ZIP', pf.extra, 'zip', { ph: '18503', kind: 'zip' })),
        h('div', { class: 'f' }, h('label', {}, 'Tags'), tagPicker({ tags: pf.tags, options: () => listOf('tagsPeople'), onChange: (t) => { pf.tags = t; dirtyNow(); }, onAddNew: (t) => listAdd('tagsPeople', t) }))) : h('div', { class: 'hint' }, 'City, state, ZIP and tags are private. They show when you open Komanda with your password.'),
      p.locRoles && p.locRoles.length ? h('div', {}, h('h3', { class: 'l' }, 'Location roles'), p.locRoles.map((x) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, x.label || 'Contact'), h('span', { class: 'p' }, x.place)), h('a', { onClick: () => go('place', x.lid) }, 'Open location')))) : null);
  }
  function work() {
    const rows = jobs.map((j, i) => {
      const k = jkey(j); const un = pf.unions[k] ||= {}; const rt = pf.rates[k] ||= {}; const jf = jobFields(j, dirtyNow);
      const num = (label, key, kind, ph) => { const inp = h('input', { value: rt[key] || '', placeholder: ph || '' }); bindKind(inp, kind); inp.dataset.kind = ''; inp.addEventListener('input', () => { rt[key] = inp.value; }); return h('div', { class: 'f' }, h('label', {}, label), inp); };
      return h('div', { class: 'card' }, h('div', { class: 'row', style: { alignItems: 'end' } }, h('div', { class: 'f', style: { flex: 2 } }, h('label', {}, 'Job'), jf.job), h('div', { class: 'f sm', style: { flex: 1 } }, h('label', {}, 'Department'), jf.dept),
        h('div', { style: { flex: '0 0 34px', paddingBottom: '10px' } }, iconBtn('trash', 'Remove job', () => { jobs.splice(i, 1); draw(); }))),
        p.unlocked ? h('div', { class: 'row' }, h('div', { class: 'f' }, h('label', {}, 'Union'), h('select', { onChange: (e) => (un.status = e.target.value) }, UNIONS.map((u) => h('option', { value: u, selected: un.status === u ? true : null }, u || 'None picked')))),
          h('div', { class: 'f' }, h('label', {}, 'Pay type'), h('select', { onChange: (e) => (rt.type = e.target.value) }, [['daily', 'Per day'], ['hourly', 'Per hour'], ['weekly', 'Per week'], ['flat', 'Flat fee']].map(([v, t]) => h('option', { value: v, selected: (rt.type || 'daily') === v ? true : null }, t)))),
          num('Rate ($)', 'amount', 'money', '0'), num('Hours a day', 'dayLen', 'hours', '10'), num('Gear per project ($)', 'kit', 'money', '0'), num('Food per day ($)', 'food', 'money', '0')) : null);
    });
    return h('div', {}, h('h3', { class: 'l' }, 'Jobs'), ...rows, h('button', { class: 'ob2', onClick: () => { jobs.push({ dept: '', position: '' }); draw(); } }, '+ Add a job'),
      !p.unlocked ? h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Union and pay are private. Open Komanda with your password to see them.') : null);
  }
  function history() {
    if (isNew) return h('div', { class: 'hint' }, 'Save this person first. Then you can add them to a project.');
    return h('div', {}, h('div', { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } }, h('button', { class: 'ob2', onClick: addToProject }, '+ Add to a project')),
      p.history.length ? p.history.map((x) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, x.project), h('span', { class: 'p' }, `${x.position || x.dept || 'No job'}  ·  ${plural(x.days, 'day')}${x.pattern ? '  ·  ' + x.pattern : ''}`, p.unlocked && x.cost && x.cost.total ? `  ·  ${money(x.cost.total)}` : '')),
        h('a', { onClick: () => go('project', x.productionId) }, 'Open project'), iconBtn('trash', 'Remove from project', async () => { if (await confirmBox('Remove from project?', `${p.name} will be taken off ${x.project}. The person stays in your book.`, 'Remove')) { await api('historyRemove', x.id); await reloadHist(); } })))
        : h('div', { class: 'empty' }, 'Not on any project yet.'));
  }
  async function reloadHist() { const d = await api('personGet', p.id); p.history = d.history; draw(); }
  async function addToProject() {
    const ps = await api('projectsAll'); const sel = h('select', {}, ps.map((x) => h('option', { value: x.id }, x.name))); const jb = h('select', {}, [h('option', { value: '' }, 'No job'), ...jobs.filter((j) => j.id).map((j) => h('option', { value: j.id }, j.position || j.dept))]);
    if (!ps.length) return toast('Make a project first.'); let close; close = modal('Add to a project', h('div', {}, h('div', { class: 'f' }, h('label', {}, 'Project'), sel), h('div', { class: 'f' }, h('label', {}, 'Job'), jb), h('div', { class: 'btns' }, h('button', { class: 'go', onClick: async () => { await api('historyAdd', { personId: p.id, productionId: sel.value, jobId: jb.value || null }); close(); await reloadHist(); } }, 'Add'), h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))));
  }
  function privateTab() {
    return priv(() => h('div', {}, h('h3', { class: 'l' }, 'Credit'), F('Name for credits (if different)', pf.credit, 'name'),
      h('h3', { class: 'l' }, 'Safety'), h('div', { class: 'row' }, F('Allergies or health notes', pf.safety, 'health'), F('Emergency contact', pf.safety, 'emName'), F('Emergency phone', pf.safety, 'emPhone', { ph: '570-555-0100', kind: 'phone' })),
      h('h3', { class: 'l' }, 'Business'), h('div', { class: 'row' }, F('Business name', pf.business, 'company')),
      h('h3', { class: 'l' }, 'Notes'), F('Private notes', pf, 'notes', { area: true })));
  }
  const tabs = h('div', { class: 'tabs' }, [['contact', 'Contact'], ['work', 'Jobs and pay'], ['history', 'Projects'], ['private', 'Private']].map(([k, t]) => h('button', { class: 'tab', 'data-k': k, onClick: () => { tab = k; draw(); } }, t)));
  const err = h('div', { class: 'err' });
  function problem() {
    if (!p.name.trim()) return { msg: 'Type a name first.', tab: 'contact' };
    for (const e of reg.values()) { let v = e.get() || ''; if (e.kind === 'state') v = stateAbbr(v); if (v && CHECK[e.kind]) { const m = CHECK[e.kind](v); if (m) return { msg: e.label + ': ' + m, tab: e.tab }; } }
    return null;
  }
  async function save(quiet) {
    err.textContent = ''; if (pf.extra.state) pf.extra.state = stateAbbr(pf.extra.state);
    const bad = problem(); if (bad) { err.textContent = bad.msg; if (!quiet) { tab = bad.tab; draw(); } return false; }
    const send = { id: p.id, name: p.name.trim(), phone: p.phone, email: p.email, jobs: jobs.map((j) => ({ id: j.id, tk: j.tk, dept: j.dept, position: j.position })), profile: p.unlocked ? pf : undefined };
    const r = await api('personSave', send, p.change_no);
    if (r.conflict) { err.textContent = 'Someone changed this person while you were editing. Go back and open them again.'; return false; }
    if (!r.ok) { err.textContent = r.error || 'Could not save.'; return false; }
    if (pendingPhoto) { await api('photoSet', 'person', r.id, pendingPhoto); pendingPhoto = null; }
    if (isNew) { K.guard = null; K.personTab = tab; toast('Saved.'); go('person', r.id); return true; }
    p.change_no = r.change_no;
    (r.jobs || []).forEach((jid, i) => { const j = jobs[i]; if (!j || !jid) return; if (!j.id && j.tk) for (const m of ['unions', 'rates']) if (pf[m][j.tk]) { pf[m][jid] = pf[m][j.tk]; delete pf[m][j.tk]; } j.id = jid; });
    if (!quiet) toast('Saved.'); loadLists(); return true;
  }
  const saveBtn = h('button', { class: 'go mute', disabled: true, onClick: () => K.guard.save() }, 'Save');
  const av = () => (isNew ? h('div', { class: 'avatar', title: 'Click to add a picture', onClick: async () => { const u = await pickImage(); if (u) { pendingPhoto = u; headEl.querySelector('.avatar').replaceChildren(h('img', { src: u })); dirtyNow(); } } }, '+')
    : avatar('person', id, p.name, async () => { const u = await pickImage(); if (u) { await api('photoSet', 'person', id, u); headEl.querySelector('.avatar').replaceChildren(h('img', { src: u })); toast('Picture saved.'); } }));
  async function deletePerson() {
    const u = await api('personUsage', id); const sec = (t, items) => (items.length ? [h('h3', { class: 'l' }, t), h('div', { class: 'ulist' }, items.map((x) => h('div', {}, x)))] : []); let close;
    const body = h('div', {}, h('p', { class: 'sub' }, `${p.name} will be taken out of everything listed here. This cannot be undone.`),
      ...sec(`Projects: cast and crew lists, pay and credits (${u.roles.length})`, u.roles.map((r) => `${r.project}  -  ${r.position || r.dept || 'no job'}`)),
      ...sec(`Places: listed as a contact (${u.placeRoles.length})`, u.placeRoles.map((x) => `${x.name}${x.label ? '  -  ' + x.label : ''}`)),
      !u.roles.length && !u.placeRoles.length ? h('p', { class: 'hint' }, 'They are not on any project or location yet.') : null,
      h('p', { class: 'hint' }, 'Their picture, jobs, and private notes and pay go too. Archive hides them and keeps all of it.'),
      h('div', { class: 'btns' }, h('button', { class: 'go', onClick: async () => { await api('personDelete', id); close(); K.guard = null; toast('Deleted.'); go('people'); } }, 'Delete for good'),
        h('button', { class: 'ob2', onClick: async () => { await api('personArchive', id, true); close(); K.guard = null; toast('Archived. Find them under Archived.'); go('people'); } }, 'Archive instead'), h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')));
    close = modal(`Delete ${p.name}?`, body, { wide: true });
  }
  const headEl = h('div', { class: 'head' }, av(),
    h('div', { style: { flex: 1 } }, h('div', { class: 'eye' }, isNew ? 'New person' : 'Person'), h('h2', {}, isNew ? 'Add a person' : p.name), h('div', { class: 'hint' }, 'Click the picture to ' + (isNew ? 'add one.' : 'change it.'))),
    isNew ? null : h('button', { class: 'ob2', onClick: async () => { await api('personArchive', id, !p.archived); K.guard = null; toast(p.archived ? 'Brought back.' : 'Archived. Find them under Archived.'); go('people'); } }, p.archived ? 'Bring back' : 'Archive'),
    isNew ? null : iconBtn('trash', 'Delete person', deletePerson));
  const page = h('div', { class: 'page' }, h('a', { class: 'back', onClick: () => go('people') }, '‹ People'), headEl, tabs, box, err, h('div', { class: 'btns' }, saveBtn, h('a', { class: 'lnk', onClick: () => go('people') }, 'Back to people')));
  page.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!saveBtn.disabled) K.guard.save(); } });
  draw();
  dirtyBar({ root: page, btn: saveBtn, save, snap: () => JSON.stringify(norm({ n: p.name, ph: p.phone, em: p.email, j: jobs.map((j) => ({ d: j.dept, p: j.position })), pf: p.unlocked ? pf : null, photo: !!pendingPhoto, ju: p.unlocked ? jobs.map((j) => [pf.unions[j.id || j.tk], pf.rates[j.id || j.tk]]) : null })) });
  return page;
}

async function pageDupes() {
  const d = await api('duplicates'); const page = h('div', { class: 'page' }, h('a', { class: 'back', onClick: () => go('people') }, '‹ People'), h('h2', {}, 'Possible doubles'), h('p', { class: 'sub' }, 'These people may be the same person. Merge keeps one card and moves everything over.'));
  const box = h('div', { class: 'scroll' });
  const desc = (x) => `${x.phoneFmt || ''}  ${x.email || ''}  ·  ${x.jobs.map((j) => j.position || j.dept).join(', ') || 'no job'}  ·  ${plural(x.history.length, 'project')}`;
  box.append(...(d.length ? d.map((x) => h('div', { class: 'card' }, h('div', { class: 'hint' }, 'Matched by: ' + x.why),
    h('div', { class: 'row' }, h('div', {}, h('b', {}, x.a.name), h('div', { class: 'hint' }, desc(x.a))), h('div', {}, h('b', {}, x.b.name), h('div', { class: 'hint' }, desc(x.b)))),
    h('div', { class: 'btns' }, h('button', { class: 'go sm', onClick: async () => { await api('merge', x.a.id, x.b.id); toast('Merged.'); go('dupes'); } }, `Keep ${x.a.name}`), h('button', { class: 'ob2 sm', onClick: async () => { await api('merge', x.b.id, x.a.id); toast('Merged.'); go('dupes'); } }, `Keep ${x.b.name}`),
      h('a', { class: 'lnk', onClick: async () => { await api('notSame', x.a.id, x.b.id); go('dupes'); } }, 'They are different people')))) : [h('div', { class: 'empty' }, 'No doubles found.')]));
  page.append(box); return page;
}
