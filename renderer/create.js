// 1.7: the Create section (Create Call Sheet, Create Credits) and the shared pieces they use.
// Big project picker, a draggable divider, and the page frame.
const CREATES = [['mkcs', 'Create Call Sheet'], ['mkcr', 'Create Credits']];
const NAV_ICONS = {
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14c2.2.6 3.5 2.6 3.5 6"/>',
  projects: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 5v5M16 5v5"/>',
  places: '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  backups: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  mkcs: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  mkcr: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 10h6M8 14h8"/>',
};
const navIcon = (k) => { const s = SV(NAV_ICONS[k] || '', 18); s.classList.add('ic'); return s; };

// A big, easy-to-spot box. Click it to choose.
function bigPicker({ label, value, sub, onClick, min = 220 }) {
  const chev = SV('<polyline points="6 9 12 15 18 9"/>', 20);
  return h('button', { class: 'bigpick', style: { minWidth: min + 'px' }, onClick }, h('div', {}, h('div', { class: 'bp-l' }, label), h('div', { class: 'bp-v' }, value || 'Choose...'), sub ? h('div', { class: 'bp-s' }, sub) : null), chev);
}
// Drop-down list that sits under a button.
function dropList(anchor, rows, { footer } = {}) {
  document.querySelectorAll('.pdd').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect(); const m = h('div', { class: 'pdd', style: { left: Math.max(8, Math.min(r.left, innerWidth - 330)) + 'px', top: r.bottom + 6 + 'px' } });
  for (const it of rows) m.append(h('div', { class: 'pi' + (it.on ? ' on' : ''), onClick: () => { m.remove(); it.run(); } }, h('b', {}, it.title), it.sub ? h('div', { class: 'hint' }, it.sub) : null));
  if (footer) m.append(h('div', { class: 'pi add', onClick: () => { m.remove(); footer.run(); } }, footer.label));
  document.body.append(m); setTimeout(() => document.addEventListener('mousedown', function f(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', f); } }), 0); return m;
}
// Remember which project each Create page was last on.
const lastProject = (key, list) => { const id = String(localStorage.getItem('mk_proj_' + key) || ''); const hit = list.find((p) => String(p.id) === id); return hit || list[0] || null; };
const rememberProject = (key, id) => localStorage.setItem('mk_proj_' + key, String(id));
const projSub = (p) => [p.days ? plural(p.days, 'day') : 'No days yet', p.people ? plural(p.people, 'person', 'people') : 'No crew yet'].join(' \u00b7 ');
// The header both Create pages share: title, project picker, Edit details, and a spot for the day picker and save buttons.
function createHeader({ title, key, list, proj, onPick, extra = [], right = [] }) {
  const pick = bigPicker({ label: 'Project \u00b7 click to change', value: proj ? proj.name : 'No project yet', sub: null, min: 220, onClick: (e) => {
    if (!list.length) return go('projects');
    dropList(e.currentTarget, list.map((p) => ({ title: p.name, sub: projSub(p), on: proj && p.id === proj.id, run: () => { rememberProject(key, p.id); onPick(p); } })), { footer: { label: '+ New project', run: () => go('projects') } }); } });
  const edit = h('button', { class: 'ob2 editb', title: 'Open this project to change its details', disabled: proj ? null : true, onClick: () => proj && go('project', proj.id) }, editSvg(), ' Edit details');
  return h('div', { class: 'mkhead' }, h('h2', {}, title), pick, ...extra, edit, h('span', { class: 'sp' }), ...right);
}
// Two areas with a draggable bar between them. Double-click the bar to reset. The place is remembered.
function splitter({ left, right, key, def = 400, min = 300, minRight = 320, side = 'left' }) {
  const wrap = h('div', { class: 'split' }); const fixed = side === 'left' ? left : right; const flex = side === 'left' ? right : left;
  const get = () => { const v = Number(localStorage.getItem('split_' + key)); return v >= min ? v : def; };
  const apply = (w) => { const max = Math.max(min, wrap.clientWidth - minRight - 16); fixed.style.width = Math.max(min, Math.min(max, w)) + 'px'; };
  fixed.classList.add('splitfix'); flex.classList.add('splitflex');
  const bar = h('div', { class: 'splitbar', title: 'Drag to resize. Double-click to reset.' }, h('div', { class: 'grip' }, h('i'), h('i'), h('i')));
  // The window listeners live only while the bar is actually being dragged. They used to be
  // added once per splitter and never removed, so every visit to Create Call Sheet or Create
  // Credits left two more behind, each holding on to a page that had already been replaced.
  bar.addEventListener('mousedown', (e) => {
    e.preventDefault(); document.body.classList.add('resizing');
    const mv = (m) => { const r = wrap.getBoundingClientRect(); apply(side === 'left' ? m.clientX - r.left : r.right - m.clientX); };
    const up = () => {
      window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up);
      document.body.classList.remove('resizing');
      localStorage.setItem('split_' + key, String(parseInt(fixed.style.width, 10)));
    };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  });
  bar.addEventListener('dblclick', () => { localStorage.removeItem('split_' + key); apply(def); });
  if (side === 'left') wrap.append(left, bar, right); else wrap.append(left, bar, right);
  // Stop watching once this page has been replaced, or the observer keeps the old page alive.
  const ro = new ResizeObserver(() => { if (!wrap.isConnected) return ro.disconnect(); apply(parseInt(fixed.style.width, 10) || get()); });
  ro.observe(wrap); setTimeout(() => apply(get()), 0);
  return wrap;
}
async function makeFrame(key, title, word) {
  const list = await api('projectsAll', {}); const proj = lastProject(key, list); const page = h('div', { class: 'page' });
  const redraw = () => go(key);
  page.append(h('div', { class: 'hint', style: { marginBottom: '6px' } }, key === 'mkcr' ? 'Create Credits' : 'Create Call Sheet'), createHeader({ title, key, list, proj, onPick: redraw }),
    proj ? h('div', { class: 'note', style: { marginTop: '14px' } }, `The ${word} screen for ${proj.name} is built in the next step.`) : h('div', { class: 'empty big' }, h('h3', {}, 'No projects yet'), h('p', {}, 'Make a project first. Then come back here.'), h('button', { class: 'go', onClick: () => go('projects') }, 'Go to Projects')));
  return page;
}
