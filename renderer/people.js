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

// Reusable list with sortable, draggable, resizable columns and a Customise button.
function listView({ id, cols, defs, rows, onDetails, empty, extraTop }) {
  const P = colPrefs(id, defs); const unlocked = K.status.unlocked;
  const avail = Object.keys(cols).filter((k) => unlocked || !cols[k].priv);
  P.order = P.order.filter((k) => avail.includes(k)); if (!P.order.length) P.order = defs.filter((k) => avail.includes(k));
  const wrap = h('div', { class: 'tbl' }); const hd = h('div', { class: 'hd' }); const body = h('div', { class: 'body' });
  const w = (k) => P.widths[k] || cols[k].w;
  function draw() {
    hd.replaceChildren(...P.order.map((k) => {
      const c = cols[k]; const rs = h('span', { class: 'rs' }); const d = h('div', { draggable: 'true', style: { width: w(k) + 'px', flex: 'none' } }, c.t, P.sort.k === k ? h('span', { style: { color: 'var(--red)', marginLeft: 'auto' } }, P.sort.d > 0 ? '▲' : '▼') : null, rs);
      d.addEventListener('click', (e) => { if (e.target === rs) return; P.sort = { k, d: P.sort.k === k ? -P.sort.d : 1 }; saveCols(id, P); draw(); });
      d.addEventListener('dragstart', (e) => e.dataTransfer.setData('col', k)); d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('drop'); }); d.addEventListener('dragleave', () => d.classList.remove('drop'));
      d.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.getData('col'); if (!f || f === k) return; P.order.splice(P.order.indexOf(f), 1); P.order.splice(P.order.indexOf(k), 0, f); saveCols(id, P); draw(); });
      rs.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); const sx = e.clientX, sw = w(k); const mv = (m) => { P.widths[k] = Math.max(50, sw + m.clientX - sx); d.style.width = P.widths[k] + 'px'; body.querySelectorAll('.r').forEach((r) => { const cell = r.children[P.order.indexOf(k)]; if (cell) cell.style.width = P.widths[k] + 'px'; }); };
        const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); saveCols(id, P); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); });
      return d; }), h('div', { style: { width: '70px', flex: 'none', cursor: 'default' } }, ''));
    const sc = cols[P.sort.k] || cols[P.order[0]]; const kf = sc.key || sc.get;
    const list = rows().slice().sort((a, b) => { const x = kf(a), y = kf(b); const r = sc.num ? (Number(x) || 0) - (Number(y) || 0) : String(x || '').localeCompare(String(y || ''), undefined, { numeric: true, sensitivity: 'base' }); return r * P.sort.d; });
    body.replaceChildren(...(list.length ? list.map((p) => h('div', { class: 'r' }, ...P.order.map((k) => { const v = cols[k].get(p); return h('div', { style: { width: w(k) + 'px', flex: 'none' }, title: String(v) }, cols[k].b ? h('b', {}, v) : v); }),
      h('div', { style: { width: '70px', flex: 'none' } }, h('span', { class: 'det', onClick: () => onDetails(p) }, 'Details')))) : [h('div', { class: 'empty' }, empty || 'Nothing here yet.')]));
  }
  const custom = h('button', { class: 'ob2 sm', onClick: (e) => menu(e.currentTarget, [...avail.map((k) => ({ label: cols[k].t, check: P.order.includes(k), keep: true, run: () => { if (P.order.includes(k)) { if (P.order.length > 1) P.order = P.order.filter((x) => x !== k); } else P.order.push(k); saveCols(id, P); draw(); } })),
    { label: 'Reset columns', run: () => { P.order = defs.filter((k) => avail.includes(k)); P.widths = {}; saveCols(id, P); draw(); } }]) }, 'Customise columns');
  wrap.append(hd, body); draw(); return { el: wrap, redraw: draw, custom };
}

async function pagePeople() {
  let all = await api('peopleAll'); let q = '', chip = 'all', askIds = null, askUsed = null;
  const search = h('input', { placeholder: 'Search names, phones, jobs, city, state, ZIP. Or ask a question and press Enter.' });
  const used = h('div', { class: 'ask' }); const count = h('span', { class: 'hint' });
  const rows = () => all.filter((p) => (chip === 'all' || chip === 'archived' || (chip === 'crew' && p.isCrew) || (chip === 'cast' && p.isCast) || (chip === 'tag' && 0)) && (!askIds || askIds.has(p.id)) && (!q || q.split(/\s+/).every((t) => p.search.includes(t))));
  const lv = listView({ id: 'people', cols: COLS, defs: DEFAULT_COLS, rows, empty: all.length ? 'No one matches.' : 'No people yet. Add one, or bring a file in on the Backups page.', onDetails: (p) => go('person', p.id) });
  const upd = () => { lv.redraw(); count.textContent = plural(rows().length, 'person', 'people'); };
  search.addEventListener('input', debounce(() => { q = search.value.toLowerCase().trim(); askIds = null; used.replaceChildren(); upd(); }));
  search.addEventListener('keydown', async (e) => { if (e.key !== 'Enter' || search.value.trim().split(/\s+/).length < 3) return; const r = await api('ask', search.value);
    if (r.kind === 'people') { askIds = new Set(r.ids); q = ''; used.replaceChildren('I used: ', ...r.used.map((u) => h('b', {}, u + '  ')), h('a', { onClick: () => { askIds = null; search.value = ''; used.replaceChildren(); upd(); } }, 'Clear')); upd(); }
    else if (r.kind === 'none') used.textContent = r.tip; else toast('That answer is a list of ' + r.kind + '. Open that page and use the search there.'); });
  const chips = h('div', { class: 'chips' }, [['all', 'Everyone'], ['crew', 'Crew'], ['cast', 'Cast'], ['archived', 'Archived']].map(([k, t]) => h('button', { class: 'c' + (k === chip ? ' on' : ''), onClick: async (e) => { chip = k; all = await api('peopleAll', { archived: k === 'archived' }); chips.querySelectorAll('.c').forEach((c) => c.classList.remove('on')); e.currentTarget.classList.add('on'); upd(); } }, t)));
  const page = h('div', { class: 'page' }, h('div', { class: 'top' }, search, h('button', { class: 'go sm', onClick: () => go('person', 'new') }, '+ Add person')), used,
    h('div', { class: 'top' }, chips, count, h('span', { style: { flex: 1 } }), h('button', { class: 'ob2 sm', onClick: () => go('dupes') }, 'Find doubles'), lv.custom), lv.el);
  upd(); return page;
}

const UNIONS = ['', 'Non-union', 'IATSE', 'SAG-AFTRA', 'DGA', 'WGA', 'Teamsters', 'Other'];
async function pagePerson(id) {
  const isNew = id === 'new'; const p = isNew ? { id: null, name: '', phone: '', email: '', jobs: [], history: [], profile: K.status.unlocked ? {} : null, change_no: null, unlocked: K.status.unlocked } : await api('personGet', id);
  if (!p) return h('div', { class: 'empty' }, 'That person was not found.');
  if (p.phoneFmt) p.phone = p.phoneFmt;
  const pf = p.profile || {}; pf.extra ||= {}; pf.safety ||= {}; pf.credit ||= {}; pf.business ||= {}; pf.unions ||= {}; pf.rates ||= {}; pf.tags ||= [];
  const jobs = p.jobs.map((j) => ({ ...j })); let tab = 'contact'; const box = h('div', { class: 'scroll' });
  const F = (label, obj, key, opts = {}) => h('div', { class: 'f' }, h('label', {}, label), opts.area ? h('textarea', { value: obj[key] || '', onInput: (e) => (obj[key] = e.target.value) }) : h('input', { value: obj[key] || '', placeholder: opts.ph || '', onInput: (e) => { obj[key] = e.target.value; } }));
  const priv = (fn) => (p.unlocked ? fn() : h('div', { class: 'note' }, 'This part is locked. Open Komanda with your password to see and change it.'));
  function draw() {
    box.replaceChildren(...[tab === 'contact' ? contact() : tab === 'work' ? work() : tab === 'history' ? history() : privateTab()]);
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === tab));
  }
  function contact() {
    return h('div', {}, h('div', { class: 'row' }, F('Full name', p, 'name'), F('Phone', p, 'phone', { ph: '570-555-0100' }), F('Email', p, 'email')),
      p.unlocked ? h('div', {}, h('div', { class: 'row' }, F('City', pf.extra, 'city'), F('State', pf.extra, 'state'), F('ZIP', pf.extra, 'zip')),
        h('div', { class: 'f' }, h('label', {}, 'Tags (separate with commas)'), h('input', { value: pf.tags.join(', '), onInput: (e) => (pf.tags = e.target.value.split(',').map((x) => x.trim()).filter(Boolean)) }))) : h('div', { class: 'hint' }, 'City, state, ZIP and tags are private. They show when you open Komanda with your password.'),
      p.locRoles && p.locRoles.length ? h('div', {}, h('h3', { class: 'l' }, 'Place roles'), p.locRoles.map((x) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, x.label || 'Contact'), h('span', { class: 'p' }, x.place)), h('a', { onClick: () => go('place', x.lid) }, 'Open place')))) : null);
  }
  function work() {
    const rows = jobs.map((j, i) => {
      const un = pf.unions[j.id] ||= {}; const rt = pf.rates[j.id] ||= {};
      return h('div', { class: 'card' }, h('div', { class: 'row' }, F('Department', j, 'dept', { ph: 'Camera' }), F('Job', j, 'position', { ph: '1st AC' }), h('div', { style: { flex: '0 0 40px', paddingTop: '18px' } }, h('button', { class: 'trash', title: 'Remove job', onClick: () => { jobs.splice(i, 1); draw(); } }, '🗑'))),
        p.unlocked && j.id ? h('div', { class: 'row' }, h('div', { class: 'f' }, h('label', {}, 'Union'), h('select', { onChange: (e) => (un.status = e.target.value) }, UNIONS.map((u) => h('option', { value: u, selected: un.status === u ? true : null }, u || 'None picked')))),
          h('div', { class: 'f' }, h('label', {}, 'Pay type'), h('select', { onChange: (e) => (rt.type = e.target.value) }, [['daily', 'Per day'], ['hourly', 'Per hour'], ['weekly', 'Per week'], ['flat', 'Flat fee']].map(([v, t]) => h('option', { value: v, selected: (rt.type || 'daily') === v ? true : null }, t)))),
          F('Rate ($)', rt, 'amount'), F('Hours a day', rt, 'dayLen', { ph: '10' }), F('Gear per project ($)', rt, 'kit'), F('Food per day ($)', rt, 'food')) : null);
    });
    return h('div', {}, h('h3', { class: 'l' }, 'Jobs'), ...rows, h('button', { class: 'ob2', onClick: () => { jobs.push({ dept: '', position: '' }); draw(); } }, '+ Add a job'),
      !p.unlocked ? h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Unions and pay are private. Open Komanda with your password to see them.') : (jobs.some((j) => !j.id) ? h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Save first, then union and pay boxes show for new jobs.') : null));
  }
  function history() {
    if (isNew) return h('div', { class: 'hint' }, 'Save this person first.');
    return h('div', {}, h('div', { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } }, h('button', { class: 'ob2', onClick: addToProject }, '+ Add to a project')),
      p.history.length ? p.history.map((x) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, x.project), h('span', { class: 'p' }, `${x.position || x.dept || 'No job'}  ·  ${plural(x.days, 'day')}${x.pattern ? '  ·  ' + x.pattern : ''}`, p.unlocked && x.cost && x.cost.total ? `  ·  ${money(x.cost.total)}` : '')),
        h('a', { onClick: () => go('project', x.productionId) }, 'Open project'), h('button', { class: 'trash', title: 'Remove from project', onClick: async () => { if (await confirmBox('Remove from project?', `${p.name} will be taken off ${x.project}. The person stays in your book.`, 'Remove')) { await api('historyRemove', x.id); go('person', id); } } }, '🗑')))
        : h('div', { class: 'empty' }, 'Not on any project yet.'));
  }
  async function addToProject() {
    const ps = await api('projectsAll'); const sel = h('select', {}, ps.map((x) => h('option', { value: x.id }, x.name))); const jb = h('select', {}, [h('option', { value: '' }, 'No job'), ...jobs.filter((j) => j.id).map((j) => h('option', { value: j.id }, j.position || j.dept))]);
    if (!ps.length) return toast('Make a project first.'); let close; close = modal('Add to a project', h('div', {}, h('div', { class: 'f' }, h('label', {}, 'Project'), sel), h('div', { class: 'f' }, h('label', {}, 'Job'), jb), h('div', { class: 'btns' }, h('button', { class: 'go', onClick: async () => { await api('historyAdd', { personId: id, productionId: sel.value, jobId: jb.value || null }); close(); go('person', id); } }, 'Add'), h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))));
  }
  function privateTab() {
    return priv(() => h('div', {}, h('h3', { class: 'l' }, 'Credit'), F('Name for credits (if different)', pf.credit, 'name'),
      h('h3', { class: 'l' }, 'Safety'), h('div', { class: 'row' }, F('Allergies or health notes', pf.safety, 'health'), F('Emergency contact', pf.safety, 'emName'), F('Emergency phone', pf.safety, 'emPhone')),
      h('h3', { class: 'l' }, 'Business'), h('div', { class: 'row' }, F('Business name', pf.business, 'company'), F('Days not free (YYYY-MM-DD, commas)', pf.business, 'blockedText')),
      h('h3', { class: 'l' }, 'Notes'), F('Private notes', pf, 'notes', { area: true })));
  }
  const tabs = h('div', { class: 'tabs' }, [['contact', 'Contact'], ['work', 'Jobs and pay'], ['history', 'Projects'], ['private', 'Private']].map(([k, t]) => h('button', { class: 'tab', 'data-k': k, onClick: () => { tab = k; draw(); } }, t)));
  pf.business.blockedText ??= (pf.business.blocked || []).join(', ');
  const err = h('div', { class: 'err' });
  async function save() {
    err.textContent = ''; if (!p.name.trim()) { err.textContent = 'Type a name first.'; tab = 'contact'; draw(); return; }
    if (p.unlocked) pf.business.blocked = String(pf.business.blockedText || '').split(',').map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x));
    const r = await api('personSave', { id: p.id, name: p.name, phone: p.phone, email: p.email, jobs, profile: p.unlocked ? pf : undefined }, p.change_no);
    if (r.conflict) { err.textContent = 'Someone changed this person while you were editing. Close this and open them again.'; return; }
    if (!r.ok) { err.textContent = r.error || 'Could not save.'; return; } toast('Saved.'); go('person', r.id);
  }
  const head = h('div', { class: 'head' }, isNew ? h('div', { class: 'avatar' }, '+') : avatar('person', id, p.name, async () => { const u = await pickImage(); if (u) { await api('photoSet', 'person', id, u); go('person', id); } }),
    h('div', { style: { flex: 1 } }, h('div', { class: 'eye' }, isNew ? 'New person' : 'Person'), h('h2', {}, isNew ? 'Add a person' : p.name), isNew ? null : h('div', { class: 'hint' }, 'Click the picture to change it.')),
    isNew ? null : h('button', { class: 'ob2', onClick: async () => { await api('personArchive', id, !p.archived); toast(p.archived ? 'Brought back.' : 'Archived. Find them under Archived.'); go('people'); } }, p.archived ? 'Bring back' : 'Archive'),
    isNew ? null : h('button', { class: 'trash', title: 'Delete person', onClick: async () => { const u = await api('personUsage', id);       if (await confirmBox('Delete this person?', `${p.name} will be removed for good, with their project history${u && u.projects.length ? ` (${plural(u.projects.length, 'project')})` : ''}${u && u.places.length ? ` and ${plural(u.places.length, 'place role')}` : ''}. Archive keeps everything and hides them.`, 'Delete for good')) { await api('personDelete', id); toast('Deleted.'); go('people'); } } }, '🗑'));
  const page = h('div', { class: 'page' }, h('a', { class: 'back', onClick: () => go('people') }, '‹ People'), head, tabs, box, err, h('div', { class: 'btns' }, h('button', { class: 'go', onClick: save }, 'Save'), h('a', { class: 'lnk', onClick: () => go('people') }, 'Cancel')));
  draw(); return page;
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
