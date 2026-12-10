// 1.7: the Create section (Create Call Sheet, Create Credits) and the shared pieces they use.
// Big project picker, a draggable divider, and the page frame.
const CREATES = [
  ['mkcs', 'Create Call Sheet'],
  ['mkcr', 'Create Credits'],
];
const NAV_ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 20v-6h5v6"/>',
  people:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14c2.2.6 3.5 2.6 3.5 6"/>',
  projects: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 5v5M16 5v5"/>',
  places: '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  backups: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  settings:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5v.2a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1A1.7 1.7 0 004.6 9a1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  medals: '<circle cx="12" cy="15" r="5.5"/><path d="M8.5 10.5 6 3h4l2 5 2-5h4l-2.5 7.5"/>',
  mkcs: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  mkcr: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 10h6M8 14h8"/>',
};
const navIcon = (k) => {
  const s = SV(NAV_ICONS[k] || '', 18);
  s.classList.add('ic');
  return s;
};

// A big, easy-to-spot box. Click it to choose.
function bigPicker({ label, value, sub, onClick, min = 220 }) {
  const chev = SV('<polyline points="6 9 12 15 18 9"/>', 20);
  return h(
    'button',
    { class: 'bigpick', style: { minWidth: min + 'px' }, onClick },
    h(
      'div',
      {},
      h('div', { class: 'bp-l' }, label),
      h('div', { class: 'bp-v' }, value || 'Choose...'),
      sub ? h('div', { class: 'bp-s' }, sub) : null
    ),
    chev
  );
}
// Drop-down list that sits under a button.
function dropList(anchor, rows, { footer } = {}) {
  document.querySelectorAll('.pdd').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'pdd', style: { left: Math.max(8, Math.min(r.left, innerWidth - 330)) + 'px', top: r.bottom + 6 + 'px' } });
  for (const it of rows)
    m.append(
      h(
        'div',
        {
          class: 'pi' + (it.on ? ' on' : ''),
          onClick: () => {
            m.remove();
            it.run();
          },
        },
        h('b', {}, it.title),
        it.sub ? h('div', { class: 'hint' }, it.sub) : null
      )
    );
  if (footer)
    m.append(
      h(
        'div',
        {
          class: 'pi add',
          onClick: () => {
            m.remove();
            footer.run();
          },
        },
        footer.label
      )
    );
  document.body.append(m);
  setTimeout(
    () =>
      document.addEventListener('mousedown', function f(e) {
        if (!m.contains(e.target)) {
          m.remove();
          document.removeEventListener('mousedown', f);
        }
      }),
    0
  );
  return m;
}
// Remember which project each Create page was last on.
const lastProject = (key, list) => {
  const id = String(localStorage.getItem('mk_proj_' + key) || '');
  const hit = list.find((p) => String(p.id) === id);
  return hit || list[0] || null;
};
const rememberProject = (key, id) => localStorage.setItem('mk_proj_' + key, String(id));
const projSub = (p) =>
  [p.days ? plural(p.days, 'day') : 'No days yet', p.people ? plural(p.people, 'person', 'people') : 'No crew yet'].join(' \u00b7 ');
// The header both Create pages share: title, project picker, Edit details, and a spot for the day picker and save buttons.
function createHeader({ title, key, list, proj, onPick, extra = [], right = [] }) {
  const pick = bigPicker({
    label: 'Project \u00b7 click to change',
    value: proj ? proj.name : 'No project yet',
    sub: null,
    min: 220,
    onClick: (e) => {
      if (!list.length) return go('projects');
      dropList(
        e.currentTarget,
        list.map((p) => ({
          title: p.name,
          sub: projSub(p),
          on: proj && p.id === proj.id,
          run: () => {
            rememberProject(key, p.id);
            onPick(p);
          },
        })),
        { footer: { label: '+ New project', run: () => go('projects') } }
      );
    },
  });
  const edit = h(
    'button',
    {
      class: 'ob2 editb',
      title: 'Open this project to change its details',
      disabled: proj ? null : true,
      onClick: () => proj && go('project', proj.id),
    },
    editSvg(),
    ' Edit details'
  );
  return h('div', { class: 'mkhead' }, h('h2', {}, title), pick, ...extra, edit, h('span', { class: 'sp' }), ...right);
}
// Two areas with a draggable bar between them. Double-click the bar to reset. The place is remembered.
function splitter({ left, right, key, def = 400, min = 300, minRight = 320, side = 'left' }) {
  const wrap = h('div', { class: 'split' });
  const fixed = side === 'left' ? left : right;
  const flex = side === 'left' ? right : left;
  const get = () => {
    const v = Number(localStorage.getItem('split_' + key));
    return v >= min ? v : def;
  };
  const apply = (w) => {
    const max = Math.max(min, wrap.clientWidth - minRight - 16);
    fixed.style.width = Math.max(min, Math.min(max, w)) + 'px';
  };
  // The width that was asked for: the one last dragged to, or the usual one. A small window may
  // not have room for it; when the window grows, this is the width to go back to.
  let wanted = get();
  fixed.classList.add('splitfix');
  flex.classList.add('splitflex');
  const bar = h(
    'div',
    { class: 'splitbar', title: 'Drag to resize. Double-click to reset.' },
    h('div', { class: 'grip' }, h('i'), h('i'), h('i'))
  );
  // The window listeners live only while the bar is actually being dragged. They used to be
  // added once per splitter and never removed, so every visit to Create Call Sheet or Create
  // Credits left two more behind, each holding on to a page that had already been replaced.
  // Pointer events with capture. With plain mouse events the bar lets go the moment the pointer
  // leaves the window - move fast and the drag is dropped, and because the mouseup is missed too
  // the bar stays stuck to the pointer until the next click. Capture keeps every move and the
  // release coming to this element whatever the pointer does.
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    // Measure once. Reading the element being resized on every move feeds its own change back
    // into the next calculation, which is what makes a bar drift or run backwards.
    const w0 = parseInt(fixed.style.width, 10) || get();
    const x0 = e.clientX;
    // Which side the resizable panel is actually on, measured rather than taken from the `side`
    // argument. Callers pass the two panels in whichever order suits them and CSS can reorder
    // them again, so trusting the argument got the credits bar moving the wrong way.
    const sign = fixed.getBoundingClientRect().left < bar.getBoundingClientRect().left ? 1 : -1;
    const mv = (m) => apply(w0 + sign * (m.clientX - x0));
    const up = () => {
      bar.removeEventListener('pointermove', mv);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      try {
        bar.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      document.body.classList.remove('resizing');
      wanted = parseInt(fixed.style.width, 10) || wanted;
      localStorage.setItem('split_' + key, String(wanted));
    };
    bar.addEventListener('pointermove', mv);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });
  bar.addEventListener('dblclick', () => {
    localStorage.removeItem('split_' + key);
    wanted = def;
    apply(def);
  });
  wrap.append(left, bar, right);
  // Stop watching once this page has been replaced, or the observer keeps the old page alive.
  // The wanted width, not the present one: the present one may have been squeezed by a small
  // window, and taking it as the width to keep left the panel narrow after the window grew.
  const ro = new ResizeObserver(() => {
    if (!wrap.isConnected) return ro.disconnect();
    if (!document.body.classList.contains('resizing')) apply(wanted);
  });
  ro.observe(wrap);
  setTimeout(() => apply(wanted), 0);
  return wrap;
}
