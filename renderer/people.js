// People list and profile.
const COLS = {
  name: { t: 'Name', w: 190, get: (p) => p.name, b: 1 },
  phone: { t: 'Phone', w: 120, get: (p) => p.phone },
  email: { t: 'Email', w: 190, get: (p) => p.email },
  jobs: { t: 'Job', w: 170, get: (p) => p.jobsText },
  city: { t: 'City', w: 110, get: (p) => p.city },
  state: { t: 'State', w: 60, get: (p) => p.state },
  lastProject: { t: 'Last project', w: 150, get: (p) => p.lastProject },
  lastDate: { t: 'Last worked', w: 110, get: (p) => fdate(p.lastDate), key: (p) => p.lastDate, date: 1 },
  days: { t: 'Days', w: 60, get: (p) => p.days, num: 1 },
  projects: { t: 'Projects', w: 190, get: (p) => p.projects.join(', ') },
  zip: { t: 'ZIP', w: 70, get: (p) => p.zip },
  street: { t: 'Street', w: 160, get: (p) => p.street || '', priv: 1 },
  union: { t: 'Union', w: 90, get: (p) => p.union, priv: 1 },
  dayRate: { t: 'Day rate', w: 90, get: (p) => (p.dayRate ? money(p.dayRate) : ''), key: (p) => Number(p.dayRate) || 0, num: 1, priv: 1 },
  tags: { t: 'Tags', w: 130, get: (p) => (p.tags || []).join(', '), priv: 1 },
};
const DEFAULT_COLS = ['name', 'phone', 'email', 'jobs', 'city', 'state'];
function colPrefs(id, defs, cols) {
  // A saved layout is only used if it has the shape this file writes; anything else is the default.
  // `sorts` is the sort mark's list of up to three columns (renderer/sortmark.js). A layout saved by
  // 1.7.4 or older has one `sort` instead, which is read as a list of one. The star column's old
  // sort ran the other way, so it is left out and the list starts in its own order.
  try {
    const v = JSON.parse(localStorage.getItem('cols2_' + id));
    if (v && Array.isArray(v.order)) {
      let sorts = [];
      if (Array.isArray(v.sorts)) sorts = SortMark.read(v.sorts, cols || {}) || [];
      else if (v.sort && typeof v.sort.k === 'string' && v.sort.k !== '__star' && (!cols || cols[v.sort.k]))
        sorts = [{ k: v.sort.k, d: v.sort.d < 0 ? -1 : 1 }];
      return {
        order: v.order.filter((x) => typeof x === 'string'),
        widths: v.widths && typeof v.widths === 'object' ? v.widths : {},
        sorts,
      };
    }
  } catch {
    /* default */
  }
  return { order: [...defs], widths: {}, sorts: [] };
}
// What kind of column each one is, for the sort mark's words and its first press.
const colKind = (c) => (c.kind ? c.kind : c.date ? 'date' : c.num ? 'num' : 'words');
const saveCols = (id, p) => localStorage.setItem('cols2_' + id, JSON.stringify(p));
const PAGE_ROWS = 300;

// Reusable list: sortable, draggable and resizable columns, tick boxes with a bulk bar, and Customize columns.
// bulk: { word, actions: [{ label, cls, run(ids, done) }] }. star: { has(id), toggle(id) }. rowMenu(row) returns menu items.
function listView({ id, cols, defs, rows, onDetails, empty, rowAction, bulk, star, rowMenu, onSelect, onRow, label }) {
  let curId = null; // the row the pointer last landed on, for anything showing it alongside
  let RA = rowAction;
  let shown = PAGE_ROWS;
  const sel = new Set();
  let list = [];
  // The sort mark's view of the columns: the real ones, plus the star as a column of its own.
  const scols = Object.assign({}, cols, star ? { __star: { t: 'Starred', kind: 'star', rank: (r) => (star.has(r.id) ? 0 : 1) } } : {});
  const kinds = Object.fromEntries(Object.entries(scols).map(([k, c]) => [k, colKind(c)]));
  // Each of these lists keeps itself A to Z by its first column, so that is its own order, and the
  // mark shows on that column from the start (sort-mark.md, section 2).
  const own = cols.name ? { k: 'name', d: 1 } : null;
  const P = colPrefs(id, defs, scols);
  const unlocked = K.status.unlocked;
  const avail = Object.keys(cols).filter((k) => unlocked || !cols[k].priv);
  P.order = P.order.filter((k) => avail.includes(k));
  if (!P.order.length) P.order = defs.filter((k) => avail.includes(k));
  const wrap = h('div', { class: 'tbl' });
  const inner = h('div', { class: 'tin' });
  const hd = h('div', { class: 'hd' });
  const body = h('div', { class: 'body' });
  const w = (k) => P.widths[k] || cols[k].w;
  const actW = () => (RA ? 110 : 0);
  const off = (bulk ? 1 : 0) + (star ? 1 : 0);
  const bar = h('div', { class: 'bulkbar', style: { display: 'none' } });
  const selIds = () => [...sel];
  function drawBar() {
    const n = sel.size;
    bar.style.display = n ? 'flex' : 'none';
    onSelect && onSelect(n);
    if (!n || !bulk) return bar.replaceChildren();
    bar.replaceChildren(
      ...[
        h('b', {}, `${n} selected`),
        n < list.length
          ? h(
              'a',
              {
                onClick: () => {
                  list.forEach((r) => sel.add(r.id));
                  sync();
                },
              },
              `Select all ${list.length.toLocaleString('en-US')}`
            )
          : null,
        h('span', { style: { flex: 1 } }),
        ...bulk.actions.map((a) =>
          h(
            'button',
            {
              class: (a.cls || 'ob2') + ' sm',
              // the button goes along, so that a menu can open under it
              onClick: (e) =>
                a.run(
                  selIds(),
                  () => {
                    sel.clear();
                    sync();
                  },
                  e.currentTarget
                ),
            },
            typeof a.label === 'function' ? a.label() : a.label
          )
        ),
        h(
          'a',
          {
            onClick: () => {
              sel.clear();
              sync();
            },
          },
          'Clear'
        ),
      ].filter(Boolean)
    );
  }
  let anchorId = null;
  function rangeTo(id, on) {
    const ids = list.map((x) => x.id);
    const a = ids.indexOf(anchorId),
      b = ids.indexOf(id);
    if (a < 0 || b < 0) return;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) on ? sel.add(ids[i]) : sel.delete(ids[i]);
  }
  function sync() {
    body.querySelectorAll('.r').forEach((r) => {
      const on = sel.has(r.dataset.id);
      r.classList.toggle('ticked', on);
      const c = r.querySelector('.tk');
      if (c) c.checked = on;
    });
    const hc = hd.querySelector('.tkall');
    if (hc) {
      hc.checked = list.length > 0 && sel.size >= list.length;
      hc.indeterminate = sel.size > 0 && sel.size < list.length;
    }
    drawBar();
  }
  // One press on a heading, by mouse or keyboard. Shift adds the column (up to three).
  function pressSort(k, shift) {
    const had = hd.contains(document.activeElement);
    P.sorts = SortMark.press(P.sorts, own, k, kinds, !!shift);
    saveCols(id, P);
    draw();
    // The keyboard stays on the heading it pressed, and the first selected row stays in view.
    const el = hd.querySelector(`[data-sort="${k}"]`);
    if (had && el) {
      hd.querySelectorAll('[data-sort]').forEach((x) => (x.tabIndex = x === el ? 0 : -1));
      el.focus();
    }
    const first = body.querySelector('.r.ticked');
    if (first) first.scrollIntoView({ block: 'nearest' });
  }
  function draw() {
    const live = new Set();
    const all = rows();
    all.forEach((r) => live.add(r.id));
    for (const x of [...sel]) if (!live.has(x)) sel.delete(x);
    const cells = [];
    if (bulk)
      cells.push(
        h(
          'div',
          { class: 'ck', style: { width: '34px', flex: 'none', cursor: 'default' } },
          h('input', {
            type: 'checkbox',
            class: 'tkall',
            title: 'Select everyone in this list',
            onClick: (e) => {
              e.stopPropagation();
              if (e.target.checked) list.forEach((r) => sel.add(r.id));
              else sel.clear();
              sync();
            },
          })
        )
      );
    // A sort on a column that has since been hidden is dropped, so the mark is never out of sight.
    P.sorts = P.sorts.filter((s) => (s.k === '__star' ? !!star : P.order.includes(s.k)));
    // The row's one Tab stop: the first sorted heading, or the first heading (sort-mark.md, section 6).
    const eff = SortMark.effective(P.sorts, own);
    const tabKey = eff.length && (eff[0].k === '__star' || P.order.includes(eff[0].k)) ? eff[0].k : star ? '__star' : P.order[0];
    const mark = (el, k, heading) => {
      el.dataset.sort = k;
      sortHeading(el, heading, kinds[k], SortMark.where(P.sorts, own, k), k === tabKey);
    };
    // The star is its own column, so it sorts like one: starred first, then starred last, then off.
    if (star) {
      const sd = h('div', { class: 'sth', style: { width: '28px', flex: 'none' } });
      mark(sd, '__star', 'Starred');
      sd.querySelector('.shw').textContent = '★';
      sd.addEventListener('click', (e) => pressSort('__star', e.shiftKey));
      cells.push(sd);
    }
    hd.replaceChildren(
      ...cells,
      ...P.order.map((k) => {
        const c = cols[k];
        const rs = h('span', { class: 'rs' });
        const d = h(
          'div',
          { draggable: 'true', 'data-c': k, class: kinds[k] === 'num' ? 'num' : null, style: { width: w(k) + 'px', flex: 'none' } },
          rs
        );
        mark(d, k, c.t);
        d.addEventListener('click', (e) => {
          if (e.target === rs) return;
          pressSort(k, e.shiftKey);
        });
        d.addEventListener('dragstart', (e) => e.dataTransfer.setData('col', k));
        d.addEventListener('dragover', (e) => {
          e.preventDefault();
          d.classList.add('drop');
        });
        d.addEventListener('dragleave', () => d.classList.remove('drop'));
        d.addEventListener('drop', (e) => {
          e.preventDefault();
          const f = e.dataTransfer.getData('col');
          if (!f || f === k) return;
          P.order.splice(P.order.indexOf(f), 1);
          P.order.splice(P.order.indexOf(k), 0, f);
          saveCols(id, P);
          draw();
        });
        rs.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const sx = e.clientX,
            sw = w(k);
          const mv = (m) => {
            P.widths[k] = Math.max(50, sw + m.clientX - sx);
            d.style.width = P.widths[k] + 'px';
            body.querySelectorAll('.r').forEach((r) => {
              const cell = r.children[P.order.indexOf(k) + off];
              if (cell) cell.style.width = P.widths[k] + 'px';
            });
          };
          const up = () => {
            document.removeEventListener('mousemove', mv);
            document.removeEventListener('mouseup', up);
            saveCols(id, P);
          };
          document.addEventListener('mousemove', mv);
          document.addEventListener('mouseup', up);
        });
        return d;
      }),
      ...(RA ? [h('div', { class: 'act', style: { width: actW() + 'px', flex: 'none', cursor: 'default' } }, '')] : [])
    );
    sortKeys(hd, pressSort);
    list = all.slice().sort(SortMark.compare(P.sorts, own, scols));
    const part = list.slice(0, shown);
    const rowEl = (p) => {
      const r = h(
        'div',
        {
          class: 'r' + (sel.has(p.id) ? ' ticked' : '') + (curId === p.id ? ' cur' : ''),
          'data-id': p.id,
          title: 'Double-click, or press Enter, to open details',
          // Narrator names a row by what it shows, not by its tip (R019).
          'aria-label':
            P.order
              .map((k) => cols[k].get(p))
              .filter((v) => v !== '' && v != null)
              .join(', ') || null,
          tabindex: '0',
          onDblclick: () => onDetails(p),
          onKeydown: (e) => {
            if (e.key === 'Enter' && e.target === e.currentTarget) {
              e.preventDefault();
              onDetails(p);
            }
          },
          onClick: onRow
            ? () => {
                if (curId === p.id) return;
                const was = body.querySelector('.r.cur');
                if (was) was.classList.remove('cur');
                curId = p.id;
                r.classList.add('cur');
                onRow(p);
              }
            : null,
        },
        bulk
          ? h(
              'div',
              {
                class: 'ck',
                style: { width: '34px', flex: 'none' },
                onClick: (e) => e.stopPropagation(),
                onDblclick: (e) => e.stopPropagation(),
              },
              h('input', {
                type: 'checkbox',
                class: 'tk',
                'aria-label': 'Select ' + (p.name || p.title || 'this row'),
                checked: sel.has(p.id) ? true : null,
                onClick: (e) => {
                  if (e.shiftKey && anchorId) {
                    rangeTo(p.id, e.target.checked);
                  } else {
                    e.target.checked ? sel.add(p.id) : sel.delete(p.id);
                  }
                  anchorId = p.id;
                  sync();
                },
              })
            )
          : null,
        star
          ? h(
              'div',
              {
                class: 'stc' + (star.has(p.id) ? ' on' : ''),
                style: { width: '28px', flex: 'none' },
                title: star.has(p.id) ? 'Starred. Click to unstar.' : 'Click to star',
                onClick: (e) => {
                  e.stopPropagation();
                  star.toggle(p.id);
                  e.currentTarget.classList.toggle('on', star.has(p.id));
                  e.currentTarget.textContent = star.has(p.id) ? '★' : '☆';
                },
                onDblclick: (e) => e.stopPropagation(),
              },
              star.has(p.id) ? '★' : '☆'
            )
          : null,
        ...P.order.map((k) => {
          const v = cols[k].get(p);
          return h(
            'div',
            { 'data-c': k, class: kinds[k] === 'num' ? 'num' : null, style: { width: w(k) + 'px', flex: 'none' }, title: String(v) },
            cols[k].b ? h('b', {}, v) : v
          );
        }),
        RA
          ? h(
              'div',
              { class: 'act', style: { width: actW() + 'px', flex: 'none' } },
              h(
                'button',
                {
                  class: 'ob2 sm',
                  onClick: (e) => {
                    e.stopPropagation();
                    RA.run(p);
                  },
                  onDblclick: (e) => e.stopPropagation(),
                },
                RA.label
              )
            )
          : null
      );
      if (bulk)
        r.addEventListener('click', (e) => {
          if (!(e.ctrlKey || e.metaKey || e.shiftKey) || e.target.closest('button,a,input')) return;
          e.preventDefault();
          if (e.shiftKey && anchorId) rangeTo(p.id, true);
          else sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id);
          anchorId = p.id;
          sync();
        });
      if (rowMenu)
        r.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          menu(
            { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY, top: e.clientY, width: 0 }) },
            rowMenu(p, {
              selected: sel.has(p.id),
              tick: () => {
                sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id);
                sync();
              },
            })
          );
        });
      return r;
    };
    body.replaceChildren(
      ...(list.length
        ? part.map(rowEl)
        : [
            h(
              'div',
              { class: 'empty', role: 'row' },
              h('span', { role: 'cell' }, typeof empty === 'function' ? empty() : empty || 'Nothing here yet.')
            ),
          ]),
      ...(list.length > shown
        ? [
            h(
              'div',
              { class: 'more', role: 'row' },
              h(
                'span',
                { role: 'cell' },
                `Showing ${shown.toLocaleString('en-US')} of ${list.length.toLocaleString('en-US')}. `,
                h(
                  'a',
                  {
                    onClick: () => {
                      shown += PAGE_ROWS;
                      draw();
                    },
                  },
                  'Show more'
                ),
                '  ',
                h(
                  'a',
                  {
                    onClick: () => {
                      shown = list.length;
                      draw();
                    },
                  },
                  'Show all'
                )
              )
            ),
          ]
        : [])
    );
    tableRoles(inner, label);
    const hc = hd.querySelector('.tkall');
    if (hc) {
      hc.checked = list.length > 0 && sel.size >= list.length;
      hc.indeterminate = sel.size > 0 && sel.size < list.length;
    }
    drawBar();
  }
  const custom = h(
    'button',
    {
      class: 'ob2 sm',
      onClick: (e) =>
        menu(e.currentTarget, [
          ...avail.map((k) => ({
            label: cols[k].t,
            check: P.order.includes(k),
            keep: true,
            run: () => {
              if (P.order.includes(k)) {
                if (P.order.length > 1) P.order = P.order.filter((x) => x !== k);
              } else P.order.push(k);
              saveCols(id, P);
              draw();
            },
          })),
          {
            label: 'Reset columns',
            run: () => {
              P.order = defs.filter((k) => avail.includes(k));
              P.widths = {};
              saveCols(id, P);
              draw();
            },
          },
        ]),
    },
    'Customize columns'
  );
  inner.append(hd, body);
  wrap.append(inner);
  draw();
  const outer = h(
    'div',
    { class: 'lvwrap' },
    bar,
    wrap,
    h('div', { class: 'tip' }, 'Tip: double-click a row to open its details. Select the boxes to change many at once.')
  );
  return {
    el: outer,
    redraw: () => {
      shown = PAGE_ROWS;
      draw();
    },
    custom,
    setAction: (a) => {
      RA = a;
      draw();
    },
    selected: selIds,
    clear: () => {
      sel.clear();
      draw();
    },
    current: () => curId,
    setCurrent: (v) => {
      curId = v;
      draw();
    },
  };
}

// ---- helpers used by the People list ----
const fullName = (f, m, l) =>
  [f, m, l]
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .join(' ');
function editDist(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function didYouMean(q, rows) {
  const t = q.trim().toLowerCase();
  if (!t || t.includes(' ') || t.length < 3) return null;
  let best = null,
    bd = 3;
  for (const p of rows)
    for (const w of (p.name + ' ' + p.jobsText + ' ' + p.city).toLowerCase().split(/[\s,]+/)) {
      if (w.length < 3) continue;
      const d = editDist(t, w);
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
  return best;
}
// small box with a search field and a list, for the Job filter
function pickMenu(anchor, items, cur, onPick, allLabel) {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'menu pm', style: { left: Math.min(r.left, innerWidth - 270) + 'px', top: r.bottom + 4 + 'px' } });
  const inp = h('input', { placeholder: 'Search jobs' });
  const list = h('div', { class: 'pml' });
  const draw = () => {
    const t = inp.value.trim().toLowerCase();
    const f = items.filter((x) => !t || x.text.toLowerCase().includes(t));
    setKids(
      list,
      h(
        'div',
        {
          class: 'di' + (!cur ? ' on' : ''),
          onClick: () => {
            m.remove();
            onPick('');
          },
        },
        allLabel
      ),
      ...f.map((x) =>
        h(
          'div',
          {
            class: 'di' + (x.text === cur ? ' on' : ''),
            onClick: () => {
              m.remove();
              onPick(x.text);
            },
          },
          x.text,
          h('span', { class: 'hint' }, '  ' + x.n)
        )
      ),
      f.length ? null : h('div', { class: 'hint', style: { padding: '6px 10px' } }, 'No job like that.')
    );
  };
  inp.addEventListener('input', draw);
  m.append(h('div', { style: { padding: '2px 2px 6px' } }, inp), list);
  document.body.append(m);
  draw();
  setTimeout(() => inp.focus(), 20);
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
}
// Add a job, a tag, an address, or a project to many people at once
function bulkEditDialog(ids, done) {
  const unlocked = K.status.unlocked;
  let close;
  const job = combo({
    placeholder: 'Type or pick a job',
    options: () => jobOptions().map((x) => ({ text: x.job, sub: x.dept, data: x })),
    addWord: 'Add job',
  });
  const tag = combo({ placeholder: 'Type or pick a tag', options: () => listOf('tagsPeople'), addWord: 'Add tag' });
  const mk = (l, ph, kind, ctx) => {
    const i = h('input', { placeholder: ph });
    if (kind) bindKind(i, kind, { ctx });
    return [i, h('div', { class: 'f' }, h('label', {}, l), i)];
  };
  const [street, fs] = mk('Street address', '');
  const [city, fc] = mk('City', '', 'city');
  const [state, fst] = mk('State', 'PA', 'state');
  const [zip, fz] = mk('ZIP', '', 'zip', () => ({ state: state.value }));
  const go1 = async () => {
    let n = 0;
    if (job.input.value.trim()) {
      const m = jobOptions().find((x) => x.job.toLowerCase() === job.input.value.trim().toLowerCase());
      await api('peopleBulk', ids, 'job', { position: job.input.value.trim(), dept: m ? m.dept : '' });
      if (!m) await listAdd('jobs', '|' + job.input.value.trim());
      n++;
    }
    if (unlocked && tag.input.value.trim()) {
      await api('peopleBulk', ids, 'tag', tag.input.value.trim());
      await listAdd('tagsPeople', tag.input.value.trim());
      n++;
    }
    const set = unlocked
      ? { street: street.value.trim(), city: city.value.trim(), state: stateAbbr(state.value), zip: zip.value.trim() }
      : {};
    if (Object.values(set).some(Boolean)) {
      await api('peopleBulk', ids, 'set', set);
      n++;
    }
    close();
    if (!n) return toast('Nothing was filled in, so nothing changed.');
    toast(`Updated ${plural(ids.length, 'person', 'people')}.`);
    done();
  };
  close = modal(
    `Edit ${plural(ids.length, 'person', 'people')} at once`,
    h(
      'div',
      {},
      h('p', { class: 'sub' }, 'Fill in only what you want to add. Empty boxes change nothing.'),
      h('div', { class: 'f' }, h('label', {}, 'Add this job'), job.el),
      unlocked
        ? h('div', {}, h('div', { class: 'f' }, h('label', {}, 'Add this tag'), tag.el), fs, h('div', { class: 'row' }, fc, fst, fz))
        : h('div', { class: 'note' }, 'Tags and addresses are private. Open Komanda with your password to change them.'),
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'go', onClick: go1 }, 'Apply'),
        h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
      )
    )
  );
}
// choose projects (many) and jobs (many, or type one) for many people
async function addToProjectsDialog(personIds, jobsOfOne, done) {
  const ps = await api('projectsAll');
  if (!ps.length) return toast('Make a project first.');
  const pick = new Set();
  let close;
  const sel = new Set();
  const typed = [];
  const find = h('input', { placeholder: 'Search projects' });
  const list = h('div', { class: 'pickbox' });
  const jobsBox = h('div', {});
  const btn = h('button', { class: 'go' }, 'Add');
  const upd = () => {
    const n = pick.size;
    btn.textContent = n ? `Add to ${plural(n, 'project')}` : 'Add';
    btn.disabled = !n;
  };
  const drawP = () => {
    const t = find.value.trim().toLowerCase();
    const f = ps.filter((x) => !t || x.name.toLowerCase().includes(t));
    list.replaceChildren(
      h(
        'label',
        { class: 'cb' },
        h('input', {
          type: 'checkbox',
          onClick: (e) => {
            f.forEach((x) => (e.target.checked ? pick.add(x.id) : pick.delete(x.id)));
            drawP();
            upd();
          },
        }),
        h('b', {}, 'Select all shown')
      ),
      ...f.map((x) =>
        h(
          'label',
          { class: 'cb' },
          h('input', {
            type: 'checkbox',
            checked: pick.has(x.id) ? true : null,
            onClick: (e) => {
              e.target.checked ? pick.add(x.id) : pick.delete(x.id);
              upd();
            },
          }),
          x.name,
          h('span', { class: 'hint' }, x.type ? '  ' + x.type : '')
        )
      )
    );
  };
  find.addEventListener('input', drawP);
  const jc = combo({
    placeholder: 'Or type a job, like 1st AC',
    options: () => jobOptions().map((x) => ({ text: x.job, sub: x.dept, data: x })),
    addWord: 'Add job',
    onPick: (v) => {
      addTyped(v);
    },
  });
  const addTyped = (v) => {
    v = v.trim();
    if (!v || typed.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    typed.push(v);
    jc.input.value = '';
    jc.input.blur();
    drawJ();
  };
  jc.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTyped(jc.input.value);
    }
  });
  const drawJ = () => {
    jobsBox.replaceChildren(
      ...[
        ...(jobsOfOne || []).map((j) =>
          h(
            'label',
            { class: 'cb' },
            h('input', {
              type: 'checkbox',
              checked: sel.has(j.id) ? true : null,
              onClick: (e) => (e.target.checked ? sel.add(j.id) : sel.delete(j.id)),
            }),
            j.position || j.dept
          )
        ),
        ...typed.map((v) =>
          h(
            'label',
            { class: 'cb' },
            h('input', { type: 'checkbox', checked: true, disabled: true }),
            v + '  (new job)',
            h(
              'a',
              {
                onClick: (e) => {
                  e.preventDefault();
                  typed.splice(typed.indexOf(v), 1);
                  drawJ();
                },
              },
              'remove'
            )
          )
        ),
        (jobsOfOne || []).length || typed.length
          ? null
          : h('div', { class: 'hint' }, 'No jobs yet. Type one below, or leave it empty to add with no job.'),
      ].filter(Boolean)
    );
  };
  if (jobsOfOne && jobsOfOne.length === 1) sel.add(jobsOfOne[0].id);
  drawP();
  drawJ();
  upd();
  btn.addEventListener('click', async () => {
    const jobs = [
      ...(jobsOfOne || []).filter((j) => sel.has(j.id)).map((j) => ({ id: j.id })),
      ...typed.map((v) => {
        const m = jobOptions().find((x) => x.job.toLowerCase() === v.toLowerCase());
        return { position: v, dept: m ? m.dept : '' };
      }),
    ];
    let added = 0;
    for (const pid of personIds) {
      const r = await api('historyAddMany', { personId: pid, productionIds: [...pick], jobs });
      added += r.added || 0;
    }
    for (const v of typed) await listAdd('jobs', '|' + v);
    close();
    toast(added ? `Added ${plural(added, 'place on a project', 'places on projects')}.` : 'They were already on those projects.');
    done && done();
  });
  close = modal(
    personIds.length > 1 ? `Add ${personIds.length} people to projects` : 'Add to projects',
    h(
      'div',
      {},
      h('div', { class: 'f' }, h('label', {}, 'Projects (pick one or more)'), find, list),
      h('div', { class: 'f' }, h('label', {}, 'Jobs (pick one or more)'), jobsBox, jc.el),
      h('div', { class: 'btns' }, btn, h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))
    ),
    { wide: true }
  );
}
async function bulkDeletePeople(ids, done) {
  if (
    !(await confirmBox(
      `Delete ${plural(ids.length, 'person', 'people')} for good?`,
      'They are taken off every project and location. Their pictures, jobs, private notes and pay go too. Right after, you can press Undo. A backup is also saved first if you have a password and a backup location. Archive hides them and keeps everything.',
      'Delete for good',
      'Cancel',
      { danger: true }
    ))
  )
    return;
  sayAs(`Deleted ${plural(ids.length, 'person', 'people')}.`);
  const r = await api('peopleBulk', ids, 'delete');
  if (await need(r)) done();
}

// Bulk bar for Projects and Locations
function bulkFor(kind, call, isArch, reload) {
  const word = kind === 'locations' ? 'locations' : 'projects';
  const self = {
    word,
    actions: [
      {
        label: 'Export',
        run: (ids, done, btn) => {
          const it = [
            ['csv', 'CSV'],
            ['xlsx', 'Excel sheet'],
            ['pdf', 'PDF'],
            ['print', 'Print'],
          ].map(([f, t]) => ({ label: `Export the ${ids.length} selected as ${t}`, run: () => exportAs(kind, f, ids) }));
          menu(btn || document.querySelector('.bulkbar'), it);
        },
      },
      {
        label: () => (isArch() ? 'Restore' : 'Archive'),
        run: async (ids, done) => {
          const on = !isArch();
          const n = plural(ids.length, word.slice(0, -1), word);
          if (on) sayAs(`Archived ${n}.`);
          else sayAs(`${n[0].toUpperCase() + n.slice(1)} taken out of the archive.`, { alone: true });
          const r = await api(call, ids, on ? 'archive' : 'restore');
          if (await need(r)) {
            done();
            await reload();
          }
        },
      },
      {
        label: 'Delete',
        cls: 'ob2 danger',
        run: async (ids, done) => {
          if (
            !(await confirmBox(
              `Delete ${plural(ids.length, word.slice(0, -1), word)} for good?`,
              'Everything inside goes too. Right after, you can press Undo. A backup is also saved first if you have a password and a backup location. Archive hides them and keeps everything.',
              'Delete for good',
              'Cancel',
              { danger: true }
            ))
          )
            return;
          sayAs(`Deleted ${plural(ids.length, word.slice(0, -1), word)}.`);
          const r = await api(call, ids, 'delete');
          if (await need(r)) {
            done();
            await reload();
          }
        },
      },
    ],
  };
  self.menuFor = (id, x) => [
    { label: 'Open', run: () => go(kind === 'locations' ? 'place' : 'project', id) },
    { label: x.selected ? 'Clear' : 'Select', run: x.tick },
    ...self.actions.slice(1).map((a) => ({ label: typeof a.label === 'function' ? a.label() : a.label, run: () => a.run([id], () => {}) })),
  ];
  return self;
}
// People, Cast and Crew are one page with the list fixed. On Cast or Crew the chips that
// would pick between them are pointless, so each list gets the filters that suit it.
const LIST_CHIPS = {
  people: [
    ['all', 'Everyone'],
    ['crew', 'Crew'],
    ['cast', 'Cast'],
    ['nophone', 'No phone'],
  ],
  crew: [
    ['all', 'Everyone'],
    ['nophone', 'No phone'],
    ['noemail', 'No email'],
  ],
  cast: [
    ['all', 'Everyone'],
    ['nochar', 'No role set'],
    ['nophone', 'No phone'],
    ['noemail', 'No email'],
  ],
};
const LIST_TITLE = { people: 'People', crew: 'Crew', cast: 'Cast' };

async function pagePeople(listArg) {
  const list = LIST_CHIPS[listArg] ? listArg : 'people';
  const key = 'last_people_' + list;
  // Kept while Komanda is open, not from one start to the next: it used to come up on the last
  // search, which looked like a book with four people in it.
  const last = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  })();
  const valid = new Set([...LIST_CHIPS[list].map(([k]) => k), 'archived']);
  let all = await api('peopleAll');
  let q = String(last.q || '')
      .toLowerCase()
      .trim(),
    chip = valid.has(last.chip) && last.chip !== 'archived' ? last.chip : 'all',
    jobF = last.job || '',
    askIds = null,
    starOnly = false;
  let nArch = await api('archivedCount');
  const stars = new Set((await api('prefGet', 'stars')) || []);
  let views = (await api('prefGet', 'views.people')) || [];
  // The words are kept as typed. They were kept in small letters, so "Bo Shah" came back "bo shah".
  const remember = () => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ q: search.value.trim(), chip, job: jobF }));
    } catch {
      /* nowhere to keep it */
    }
  };
  // Which list you are on narrows the book before any chip does.
  const inList = (p) => (list === 'crew' ? p.isCrew : list === 'cast' ? p.isCast : true);
  const chipOk = (p) => {
    if (chip === 'all' || chip === 'archived') return true;
    if (chip === 'crew') return p.isCrew;
    if (chip === 'cast') return p.isCast;
    if (chip === 'nophone') return !String(p.phone || '').trim();
    if (chip === 'noemail') return !String(p.email || '').trim();
    if (chip === 'nochar') return !p.jobs.some((j) => String(j.position || '').trim());
    return true;
  };
  const search = recentSearches(
    h('input', {
      placeholder: 'Search names, phones, jobs, city, state, ZIP. Or ask a question and press Enter.',
      value: String(last.q || ''),
    }),
    'people'
  );
  const used = h('div', { class: 'ask' });
  const count = h('span', { class: 'hint' });
  const banner = h('div', {});
  const loose = h('div', {});
  const jobBtn = h('button', { class: 'ob2 sm' });
  const viewsBox = h('div', { class: 'chips' });
  // Exact matches first. Only when there are none does the search look for near
  // misses, so a name half-remembered still finds its person.
  let looseFor = '';
  const rows = () => {
    const pre = all.filter(
      (p) =>
        inList(p) &&
        chipOk(p) &&
        (!jobF || p.jobs.some((j) => (j.position || j.dept) === jobF)) &&
        (!starOnly || stars.has(p.id)) &&
        (!askIds || askIds.has(p.id))
    );
    const r = looseSearch(pre, q);
    looseFor = r.fuzzy ? q : '';
    return r.rows;
  };
  const reload = async () => {
    all = await api('peopleAll', { archived: chip === 'archived' });
    nArch = await api('archivedCount');
    drawChips();
    setBanner();
    upd();
    pubStats();
  };
  const bulk = {
    word: 'people',
    actions: [
      {
        label: 'Edit',
        run: (ids, done) =>
          bulkEditDialog(ids, async () => {
            done();
            await reload();
          }),
      },
      {
        label: 'Add to project',
        run: (ids, done) =>
          addToProjectsDialog(ids, null, () => {
            done();
            reload();
          }),
      },
      {
        label: 'Export',
        run: (ids, done, btn) => {
          const it = [
            ['csv', 'CSV'],
            ['xlsx', 'Excel sheet'],
            ['pdf', 'PDF'],
            ['vcard', 'Contact cards (.vcf)'],
            ['print', 'Print'],
          ].map(([f, t]) => ({ label: `Export the ${ids.length} selected as ${t}`, run: () => exportAs('people', f, ids) }));
          menu(btn || document.querySelector('.bulkbar'), it);
        },
      },
      {
        label: 'Star',
        run: async (ids, done) => {
          ids.forEach((i) => stars.add(i));
          await api('prefSet', 'stars', [...stars]);
          done();
          upd();
          pubStats();
        },
      },
      {
        label: chip === 'archived' ? 'Restore' : 'Archive',
        run: async (ids, done) => {
          if (chip === 'archived') sayAs(`${plural(ids.length, 'person', 'people')} taken out of the archive.`, { alone: true });
          else sayAs(`Archived ${plural(ids.length, 'person', 'people')}.`);
          const r = await api('peopleBulk', ids, chip === 'archived' ? 'restore' : 'archive');
          if (await need(r)) {
            done();
            await reload();
          }
        },
      },
      {
        label: 'Delete',
        cls: 'ob2 danger',
        run: (ids, done) =>
          bulkDeletePeople(ids, async () => {
            done();
            await reload();
          }),
      },
    ],
  };
  const lv = listView({
    id: 'people',
    label: 'People',
    cols: COLS,
    defs: DEFAULT_COLS,
    rows,
    bulk,
    star: {
      has: (i) => stars.has(i),
      toggle: async (i) => {
        stars.has(i) ? stars.delete(i) : stars.add(i);
        await api('prefSet', 'stars', [...stars]);
        if (starOnly) upd();
        pubStats();
      },
    },
    empty: () => {
      // "No people yet" only when there are none: not in the Archived view with nobody archived, and
      // not when everyone is archived.
      if (!all.length)
        return chip === 'archived'
          ? 'Press "Everyone" to see your people.'
          : nArch
            ? 'Everyone is archived. Press "Archived" to see them.'
            : 'No people yet. Add one, or bring in a file with Import / Export.';
      const dm = didYouMean(q, all);
      return h(
        'div',
        {},
        'No one matches.',
        dm
          ? h(
              'div',
              {},
              'Did you mean ',
              h(
                'a',
                {
                  onClick: () => {
                    search.value = dm;
                    q = dm;
                    upd();
                  },
                },
                dm
              ),
              '?'
            )
          : null
      );
    },
    onDetails: (p) => go('person', p.id),
    rowMenu: (p, x) => [
      { label: 'Open', run: () => go('person', p.id) },
      {
        label: stars.has(p.id) ? 'Remove star' : 'Star',
        run: async () => {
          stars.has(p.id) ? stars.delete(p.id) : stars.add(p.id);
          await api('prefSet', 'stars', [...stars]);
          lv.redraw();
          pubStats();
        },
      },
      { label: x.selected ? 'Clear' : 'Select', run: x.tick },
      { label: 'Add to a project...', run: () => addToProjectsDialog([p.id], p.jobs, () => reload()) },
      { label: 'Copy email', run: () => p.email && copyText(p.email) },
      { label: 'Copy phone', run: () => p.phone && copyText(p.phone) },
      {
        label: chip === 'archived' ? 'Restore' : 'Archive',
        run: async () => {
          if (chip === 'archived') sayAs('Taken out of the archive.', { alone: true });
          else sayAs(`${p.name} is archived.`);
          await api('peopleBulk', [p.id], chip === 'archived' ? 'restore' : 'archive');
          await reload();
        },
      },
      { label: 'Delete...', run: () => bulkDeletePeople([p.id], reload) },
    ],
  });
  const upd = () => {
    remember();
    clear.sync();
    lv.redraw();
    const list = rows();
    count.textContent = plural(list.length, 'person', 'people');
    loose.replaceChildren(
      ...(looseFor
        ? [h('div', { class: 'note' }, 'Nothing matches \u201c' + looseFor + '\u201d exactly. These are the closest names.')]
        : [])
    );
    const jc = {};
    all.forEach((p) =>
      p.jobs.forEach((j) => {
        const k = j.position || j.dept;
        if (k) jc[k] = (jc[k] || 0) + 1;
      })
    );
    jobBtn.textContent = jobF ? `Job: ${jobF}  ✕` : 'Job';
    jobBtn.className = 'ob2 sm' + (jobF ? ' on' : '');
    jobBtn.onclick = (e) => {
      if (jobF && e.offsetX > jobBtn.offsetWidth - 26) {
        jobF = '';
        return upd();
      }
      pickMenu(
        jobBtn,
        Object.entries(jc)
          .map(([text, n]) => ({ text, n }))
          .sort((a, b) => a.text.localeCompare(b.text)),
        jobF,
        (v) => {
          jobF = v;
          upd();
        },
        'All jobs'
      );
    };
    drawViews();
  };
  const drawViews = () =>
    viewsBox.replaceChildren(
      h(
        'button',
        {
          class: 'c' + (starOnly ? ' on' : ''),
          onClick: () => {
            starOnly = !starOnly;
            upd();
          },
        },
        '★ Starred'
      ),
      ...views.map((v) =>
        h(
          'button',
          {
            class: 'c',
            title: 'Saved view. Right-click to remove.',
            onClick: () => {
              chip = v.chip;
              jobF = v.job;
              // The words as they were typed; the search itself ignores capitals.
              search.value = v.typed || v.q || '';
              q = search.value.toLowerCase().trim();
              reload();
            },
            onContextmenu: async (e) => {
              e.preventDefault();
              if (
                await confirmBox('Remove this view?', `"${v.name}" will be removed. Your people are not touched.`, 'Remove', 'Cancel', {
                  danger: true,
                })
              ) {
                views = views.filter((x) => x !== v);
                await api('prefSet', 'views.people', views);
                drawViews();
              }
            },
          },
          v.name
        )
      ),
      h(
        'button',
        {
          class: 'c',
          title: 'Save the current search and filters as a view',
          onClick: async () => {
            const typed = q ? search.value.trim() : ''; // not the words of a question asked with Enter
            const n = await askBox('Save this view', 'Name for this view', jobF || typed || 'My view');
            if (!n) return;
            views.push({ name: n, chip, job: jobF, q, typed });
            await api('prefSet', 'views.people', views);
            drawViews();
            toast('View saved.');
          },
        },
        '+ Save view'
      )
    );
  search.addEventListener(
    'input',
    debounce(() => {
      q = search.value.toLowerCase().trim();
      askIds = null;
      used.replaceChildren();
      upd();
    })
  );
  search.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || search.value.trim().split(/\s+/).length < 3) return;
    const r = await api('ask', search.value);
    if (r.kind === 'people') {
      askIds = new Set(r.ids);
      q = '';
      used.replaceChildren(
        'I used: ',
        ...r.used.map((u) => h('b', {}, u + '  ')),
        h(
          'a',
          {
            onClick: () => {
              askIds = null;
              search.value = '';
              used.replaceChildren();
              upd();
            },
          },
          'Clear'
        )
      );
      upd();
    } else if (r.kind === 'none') used.textContent = r.tip;
    else toast('That answer is a list of ' + r.kind + '. Open that page and use the search there.');
  });
  const chips = h('div', { class: 'chips' });
  const clear = clearBtn(
    () => !!(q || chip !== 'all' || jobF || starOnly),
    () => {
      q = '';
      search.value = '';
      chip = 'all';
      jobF = '';
      starOnly = false;
      askIds = null;
      remember();
      // The list on screen may be the archived one. Load the right one again; marking
      // "Everyone" as chosen and leaving the archived rows there looked like an empty book.
      reload();
    }
  );
  const drawChips = () =>
    chips.replaceChildren(
      ...[...LIST_CHIPS[list], ['archived', 'Archived' + (nArch ? ` (${nArch})` : '')]].map(([k, t]) =>
        h(
          'button',
          {
            class: 'c' + (k === chip ? ' on' : '') + (k === 'archived' && nArch ? ' hot' : ''),
            onClick: async () => {
              chip = k;
              await reload();
            },
          },
          t
        )
      ),
      jobBtn
    );
  const setBanner = () => {
    banner.replaceChildren(
      ...(chip === 'archived'
        ? [
            h(
              'div',
              { class: 'note' },
              all.length
                ? 'These people are hidden from your book. Select them and press Restore, or use the Restore button on a row. Nothing here is lost.'
                : 'Nobody is archived. When you archive a person, they wait here until you restore them.'
            ),
          ]
        : [])
    );
    lv.setAction(
      chip === 'archived'
        ? {
            label: 'Restore',
            run: async (p) => {
              // Restore from the archive: "Taken out of the archive." with Undo (R010 finding 3).
              sayAs('Taken out of the archive.', { alone: true });
              await api('personArchive', p.id, false);
              await reload();
            },
          }
        : null
    );
  };
  const pubStats = () => {
    const mine = all.filter(inList);
    // In the Archived view the count is of the archived, and says so: "0 people" there looked like
    // an empty book.
    const arch = chip === 'archived';
    const t = [[mine.length, arch ? 'archived' : list === 'people' && mine.length === 1 ? 'person' : LIST_TITLE[list].toLowerCase()]];
    if (list === 'people' && (mine.length || !arch))
      t.push([mine.filter((p) => p.isCrew).length, 'crew'], [mine.filter((p) => p.isCast).length, 'cast']);
    const starred = mine.filter((p) => stars.has(p.id)).length;
    const nophone = mine.filter((p) => !String(p.phone || '').trim()).length;
    // A zero is not news. Only the headline count is shown whatever it says.
    if (starred) t.push([starred, 'starred']);
    if (nophone) t.push([nophone, 'with no phone']);
    if (nArch && !arch) t.push([nArch, 'archived']);
    topStats(t);
  };
  const page = h(
    'div',
    { class: 'page' },
    h(
      'div',
      { class: 'top' },
      h('h2', { class: 'ptitle' }, LIST_TITLE[list]),
      search,
      h('button', { class: 'ob2 sm', title: 'Type or paste what you know about someone', onClick: () => quickAdd(reload) }, 'Quick add'),
      h('button', { class: 'go sm', onClick: () => go('person', 'new') }, '+ Add person')
    ),
    used,
    h(
      'div',
      { class: 'top' },
      chips,
      clear,
      h('span', { style: { flex: 1 } }),
      h('button', { class: 'ob2 sm', onClick: () => go('dupes') }, 'Find doubles'),
      ioButton(
        'people',
        () => go('people'),
        () => lv.selected()
      ),
      lv.custom
    ),
    viewsBox,
    banner,
    loose,
    lv.el
  );
  drawChips();
  setBanner();
  upd();
  pubStats();
  return page;
}
// Quick add: paste or type anything and Komanda fills in the boxes
function quickAdd(after) {
  let close;
  const box = h('textarea', {
    placeholder: 'Example: Ava Stone, Gaffer, 570-555-0142, ava@site.com, 71 Public Square, Wilkes-Barre PA 18701',
    style: { minHeight: '90px' },
  });
  const out = h('div', { class: 'hint' });
  const parse = (t) => {
    const r = { email: '', phone: '', city: '', state: '', zip: '' };
    let s = ' ' + t + ' ';
    s = s.replace(/[^\s,;]+@[^\s,;]+\.[a-z]{2,}/i, (m) => {
      r.email = m.toLowerCase();
      return ' ';
    });
    s = s.replace(/(\+?\d[\d\-\s().]{8,}\d)/, (m) => {
      r.phone = phoneFmt(m);
      return ' ';
    });
    s = s.replace(/\b([A-Za-z .'-]+?),?\s+([A-Z]{2})\s*(\d{5})?\b(?=\s*$|,)/, (m, c, st, z) => {
      if (!STATES[st]) return m;
      r.city = c.trim();
      r.state = st;
      r.zip = z || '';
      return ' ';
    });
    const parts = s
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean);
    r.name = parts[0] || '';
    // A street address starts with a number, or ends in a road word. Pulling it out here
    // stops it being read as the job, which is what used to happen - and is why a pasted
    // address never arrived.
    const STREETY =
      /\b(st|street|rd|road|ave|avenue|dr|drive|ln|lane|blvd|boulevard|way|ct|court|pl|place|ter|terrace|cir|circle|hwy|highway|pike|pkwy|parkway|trail|tr|route|rt)\b\.?$/i;
    const rest = parts.slice(1);
    const ai = rest.findIndex((x) => /^\d+[\s-]/.test(x) || /^(po box|p\.o\. box)/i.test(x) || STREETY.test(x));
    if (ai >= 0) {
      r.address = rest[ai].replace(/\s+/g, ' ');
      rest.splice(ai, 1);
    }
    r.job = rest[0] || '';
    return r;
  };
  const go1 = async () => {
    const r = parse(box.value);
    if (!r.name) {
      out.textContent = 'Type a name first.';
      return;
    }
    const nm = r.name.split(/\s+/);
    const first = nm[0],
      last = nm.length > 1 ? nm[nm.length - 1] : '',
      mi = nm.length > 2 ? nm[1].replace('.', '').slice(0, 1) : '';
    close();
    K.quick = {
      first,
      mi,
      last,
      phone: r.phone,
      email: r.email,
      job: r.job,
      address: r.address || '',
      city: r.city,
      state: r.state,
      zip: r.zip,
    };
    go('person', 'new');
    // Addresses live in the private half. Locked, there is nowhere to put one, so say so.
    if (!K.status.unlocked && (r.address || r.city || r.zip))
      toast('The address was not carried over. Addresses are kept in the private half, which is locked right now.', 9000);
  };
  close = modal(
    'Quick add a person',
    h(
      'div',
      {},
      h(
        'p',
        { class: 'sub' },
        'Paste or type what you know. Komanda finds the name, job, phone, email and address. You can fix anything on the next screen.'
      ),
      box,
      out,
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'go', onClick: go1 }, 'Fill in the form'),
        h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
      )
    )
  );
  setTimeout(() => box.focus(), 30);
}

const UNIONS = ['', 'Non-union', 'IATSE', 'SAG-AFTRA', 'DGA', 'WGA', 'Teamsters', 'Other'];
const norm = (v) => {
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) {
      const n = norm(v[k]);
      if (n === '' || n == null || (typeof n === 'object' && !Array.isArray(n) && !Object.keys(n).length)) continue;
      o[k] = n;
    }
    return o;
  }
  return v;
};
async function pagePerson(id) {
  let isNew = id === 'new';
  let pendingPhoto = null;
  const Q = K.quick;
  K.quick = null;
  const p = isNew
    ? {
        id: null,
        name: '',
        first: Q ? Q.first : '',
        mi: Q ? Q.mi : '',
        last: Q ? Q.last : '',
        credit: '',
        phone: Q ? Q.phone : '',
        email: Q ? Q.email : '',
        jobs: Q && Q.job ? [{ dept: '', position: Q.job }] : [],
        history: [],
        profile: K.status.unlocked ? {} : null,
        change_no: null,
        unlocked: K.status.unlocked,
      }
    : await api('personGet', id);
  if (!p) return h('div', { class: 'empty' }, 'That person was not found.');
  if (p.phoneFmt) p.phone = p.phoneFmt;
  p.first ||= '';
  p.mi ||= '';
  p.last ||= '';
  p.credit ||= '';
  const pf = p.profile || {};
  pf.extra ||= {};
  pf.safety ||= {};
  pf.credit ||= {};
  pf.business ||= {};
  pf.unions ||= {};
  pf.rates ||= {};
  pf.tags ||= [];
  // The address Quick add found. It lives in the private half, which is why it has to be
  // put in here rather than on the plain person record above.
  if (Q && isNew) {
    if (Q.address) pf.extra.street ||= Q.address;
    if (Q.city) pf.extra.city ||= Q.city;
    if (Q.state) pf.extra.state ||= Q.state;
    if (Q.zip) pf.extra.zip ||= Q.zip;
  }
  const jobs = p.jobs.map((j) => ({ ...j }));
  let tab = K.personTab || 'contact';
  K.personTab = null;
  const box = h('div', { class: 'scroll' });
  const reg = new Map();
  // What each checked box held when the card was opened. A box nobody changed is not checked on
  // Save: Ben Ito's "570-555-0102 ext 12" and ZIP 18503-1234 from an import stopped every save of
  // his card, whatever was changed (finding R-14).
  const opened = new Map();
  const ticked = new Set();
  const dirtyNow = () => K.guard && K.guard.paint && K.guard.paint();
  let redrawWork = null; // redraws "Work so far" on the Jobs tab, once that tab has been drawn
  const jkey = (j) => j.id || (j.tk ||= Math.random().toString(36).slice(2));
  const shownName = () => fullName(p.first, p.mi, p.last);
  const F = (label, obj, key, opts = {}) => {
    const inp = opts.area
      ? h('textarea', { value: obj[key] || '' })
      : h('input', { value: obj[key] || '', placeholder: opts.ph || '', maxlength: opts.max || null, autocomplete: opts.ac || 'off' });
    {
      const c = opts.caps !== undefined ? opts.caps : capsForKind(opts.kind);
      if (c && !opts.area) inp.dataset.caps = c;
    }
    if (opts.kind) {
      const k = tab + label;
      if (!opened.has(k)) opened.set(k, obj[key] || '');
      const was = isNew ? null : opened.get(k);
      bindKind(inp, opts.kind, { was, ctx: () => obj });
      reg.set(k, {
        label,
        kind: opts.kind,
        tab,
        was,
        ctx: obj,
        get: () => obj[key],
        set: (v) => {
          obj[key] = v;
          inp.value = v;
        },
      });
    }
    inp.addEventListener('input', () => {
      obj[key] = inp.value;
      opts.after && opts.after();
    });
    return h(
      'div',
      { class: 'f' + (opts.cls ? ' ' + opts.cls : ''), style: opts.style },
      h('label', {}, label, opts.help ? h('span', { class: 'hint' }, '  ' + opts.help) : null),
      inp
    );
  };
  const priv = (fn) =>
    p.unlocked ? fn() : h('div', { class: 'note' }, 'This part is locked. Open Komanda with your password to see and change it.');
  function draw() {
    box.replaceChildren(...[tab === 'contact' ? contact() : tab === 'work' ? work() : tab === 'history' ? history() : privateTab()]);
    pubPerson();
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === tab));
  }
  const unionOf = (j) => (pf.unions[j.id || j.tk] || {}).status || '';
  const rateOf = (j) => pf.rates[j.id || j.tk] || {};
  const PT = { daily: 'a day', hourly: 'an hour', weekly: 'a week', flat: 'flat fee' };
  function glance() {
    const rows = jobs
      .filter((j) => j.position || j.dept)
      .map((j) => {
        const r = rateOf(j);
        const bits = [
          unionOf(j),
          r.amount ? `${money(r.amount)} ${PT[r.type || 'daily']}` : '',
          r.dayLen ? `${r.dayLen} hour day` : '',
          r.kit ? `gear ${money(r.kit)}` : '',
          r.food ? `food ${money(r.food)} a day` : '',
          j.dept && j.deptManual !== undefined ? j.dept : '',
        ].filter(Boolean);
        return h(
          'div',
          {},
          h('b', {}, j.position || j.dept),
          bits.length ? '  ·  ' + bits.join('  ·  ') : h('span', { class: 'hint' }, '  ·  no pay set yet')
        );
      });
    return rows.length
      ? h('div', { class: 'glance' }, ...rows)
      : h('div', { class: 'hint' }, 'No jobs yet. Add one on the Jobs and pay tab.');
  }
  // The phone numbers and emails this card does not show: what a merge did not keep, or what an
  // import could not read as one. They can be copied, made the card's own, or taken out.
  async function useArchived(a) {
    if (K.guard && K.guard.dirty()) return toast('Save your changes first, then use the number from the archive.');
    const r = await api('contactArchiveUse', a.id);
    if (!(await need(r))) return;
    K.guard = null;
    toast(`${a.shown} is now the ${a.kind}.${r.before ? ' The one before it is in the archive.' : ''}`, 6000);
    go('person', id);
  }
  async function dropArchived(a) {
    const r = await api('contactArchiveDrop', a.id);
    if (!(await need(r))) return;
    p.archive = p.archive.filter((x) => x.id !== a.id);
    draw();
    toast('Taken out of the archive.', 9000, { label: 'Undo', run: doUndo }); // 9 seconds with Undo (brand sheet)
  }
  const archiveBox = () =>
    !isNew && (p.archive || []).length
      ? h(
          'div',
          { class: 'f archive' },
          h('label', {}, 'Archived phone numbers and emails'),
          ...p.archive.map((a) =>
            h(
              'div',
              { class: 'pl' },
              h(
                'div',
                { class: 't' },
                h('b', {}, a.shown),
                h('span', { class: 'p' }, [a.note, fdate(a.created)].filter(Boolean).join(' · '))
              ),
              h('a', { onClick: () => copyText(a.value) }, 'Copy'),
              a.usable ? h('a', { onClick: () => useArchived(a) }, a.kind === 'phone' ? 'Use as the phone' : 'Use as the email') : null,
              iconBtn('trash', 'Take it out of the archive', () => dropArchived(a))
            )
          )
        )
      : null;
  function contact() {
    const jobChips = jobs
      .filter((j) => j.position || j.dept)
      .map((j) => {
        const n = p.history.filter((x) => x.position === j.position).length;
        return h(
          'span',
          {
            class: 'chipj',
            title: 'Open Jobs and pay',
            onClick: () => {
              tab = 'work';
              draw();
            },
          },
          j.position || j.dept,
          n ? h('span', { class: 'hint' }, plural(n, 'project')) : null
        );
      });
    return h(
      'div',
      {},
      h(
        'div',
        { class: 'row name3' },
        F('First name', p, 'first', { after: nameChanged, ac: 'given-name', caps: 'name' }),
        F('MI', p, 'mi', { cls: 'mi', max: 1, after: nameChanged, caps: 'mi' }),
        F('Last name', p, 'last', { after: nameChanged, ac: 'family-name', caps: 'name' })
      ),
      h(
        'div',
        { class: 'row' },
        F('Phone', p, 'phone', { ph: '570-555-0100', kind: 'phone' }),
        F('Email', p, 'email', { ph: 'name@site.com', kind: 'email' }),
        F('Name for credits', p, 'credit', { ph: 'Only if different', help: '(not private)', caps: 'name' })
      ),
      archiveBox(),
      p.unlocked
        ? h(
            'div',
            {},
            h(
              'div',
              { class: 'row addr' },
              F('Street address', pf.extra, 'street', { ph: '12 Main St', ac: 'street-address', caps: 'street' }),
              F('City', pf.extra, 'city', { kind: 'city' }),
              F('State', pf.extra, 'state', { ph: 'PA', kind: 'state' }),
              F('ZIP', pf.extra, 'zip', { ph: '18503', kind: 'zip' })
            ),
            h(
              'div',
              { class: 'f' },
              h('label', {}, 'Tags'),
              tagPicker({
                tags: pf.tags,
                options: () => listOf('tagsPeople'),
                onChange: (t) => {
                  pf.tags = t;
                  dirtyNow();
                },
                onAddNew: (t) => listAdd('tagsPeople', t),
              })
            ),
            h(
              'div',
              { class: 'f' },
              h('label', {}, 'Jobs'),
              jobChips.length ? h('div', {}, ...jobChips) : h('div', { class: 'hint' }, 'No jobs yet. Add one on the Jobs and pay tab.')
            )
          )
        : h(
            'div',
            {},
            h(
              'div',
              { class: 'f' },
              h('label', {}, 'Jobs'),
              jobChips.length ? h('div', {}, ...jobChips) : h('div', { class: 'hint' }, 'No jobs yet.')
            ),
            h('div', { class: 'hint' }, 'Address, tags and pay are private. They show when you open Komanda with your password.')
          ),
      p.locRoles && p.locRoles.length
        ? h(
            'div',
            {},
            h('h3', { class: 'l' }, 'Location roles'),
            p.locRoles.map((x) =>
              h(
                'div',
                { class: 'pl' },
                h('div', { class: 't' }, h('b', {}, x.label || 'Contact'), h('span', { class: 'p' }, x.place)),
                h('a', { onClick: () => go('place', x.lid) }, 'Open location')
              )
            )
          )
        : null
    );
  }
  // What this person adds up to, in the top strip.
  const pubPerson = () => {
    if (isNew) return topStats([]);
    const projects = new Set(p.history.map((x) => x.productionId)).size;
    const days = p.history.reduce((a, x) => a + (x.days || 0), 0);
    topStats([
      [projects, projects === 1 ? 'project' : 'projects'],
      ...(days ? [[days, days === 1 ? 'day worked' : 'days worked']] : []),
      ...(() => {
        const n = jobs.filter((j) => j.position || j.dept).length;
        return [[n, n === 1 ? 'job' : 'jobs']];
      })(),
    ]);
  };

  function nameChanged() {
    const t = headEl && headEl.querySelector('h2');
    if (t) t.textContent = isNew && !shownName() ? 'Add a person' : shownName();
    // The letters in the round picture follow the name too, unless it shows a photo.
    const a = headEl && headEl.querySelector('.avatar');
    if (a && !isNew && !a.querySelector('img')) a.textContent = initials(shownName());
  }
  function work() {
    const rows = jobs.map((j, i) => {
      const k = jkey(j);
      const un = (pf.unions[k] ||= {});
      const rt = (pf.rates[k] ||= {});
      const jf = jobFields(j, dirtyNow);
      const num = (label, key, kind, ph) => {
        const inp = h('input', { value: rt[key] || '', placeholder: ph || '' });
        bindKind(inp, kind);
        // A money box shows "$1,250.00" but what gets stored is 1250.
        const read = kind === 'money' ? () => String(moneyVal(inp) || '') : () => inp.value;
        inp.addEventListener('input', () => {
          rt[key] = read();
        });
        inp.addEventListener('blur', () => {
          rt[key] = read();
        });
        return h('div', { class: 'f' }, h('label', {}, label), inp);
      };
      const extraSet = !!(rt.dayLen || rt.kit || rt.food || j.dept);
      return h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'row', style: { alignItems: 'end' } },
          h('div', { class: 'f', style: { flex: 2 } }, h('label', {}, 'Job'), jf.job),
          p.unlocked
            ? [
                h(
                  'div',
                  { class: 'f' },
                  h('label', {}, 'Union ', helpFor('union')),
                  h(
                    'select',
                    { onChange: (e) => (un.status = e.target.value) },
                    UNIONS.map((u) => h('option', { value: u, selected: un.status === u ? true : null }, u || 'None picked'))
                  )
                ),
                h(
                  'div',
                  { class: 'f' },
                  h('label', {}, 'Pay type ', helpFor('pay')),
                  h(
                    'select',
                    {
                      onChange: (e) => {
                        rt.type = e.target.value;
                      },
                    },
                    [
                      ['daily', 'Per day'],
                      ['hourly', 'Per hour'],
                      ['weekly', 'Per week'],
                      ['flat', 'Flat fee'],
                    ].map(([v, t]) => h('option', { value: v, selected: (rt.type || 'daily') === v ? true : null }, t))
                  )
                ),
                num('Rate ($)', 'amount', 'money', '0'),
              ]
            : null,
          h(
            'div',
            { style: { flex: '0 0 34px', paddingBottom: '10px' } },
            iconBtn('trash', 'Remove job', () => {
              jobs.splice(i, 1);
              draw();
              dirtyNow();
            })
          )
        ),
        h(
          'details',
          { class: 'more2', open: extraSet ? true : null },
          h('summary', {}, 'More settings (optional)'),
          h(
            'div',
            { class: 'row', style: { marginTop: '8px' } },
            h('div', { class: 'f' }, h('label', {}, 'Department'), jf.dept),
            p.unlocked
              ? [
                  num('Hours a day', 'dayLen', 'hours', '10'),
                  num('Gear per project ($)', 'kit', 'money', '0'),
                  num('Food per day ($)', 'food', 'money', '0'),
                ]
              : null
          )
        )
      );
    });
    // Pay belongs to a project, not to a person, so this tab is the jobs they do and
    // what each project actually paid. The usual rate stays as a starting point for a
    // new project; the figure that counts is set on the project's Pay tab.
    const byProject = () => {
      const hs = (p.history || []).filter((x) => x.days || (x.cost && x.cost.total));
      if (!hs.length) return h('div', { class: 'hint' }, 'No past work recorded yet.');
      const row = (x) => {
        const total = (x.cost && x.cost.total) || 0;
        const per = x.days ? total / x.days : 0;
        return h(
          'div',
          { class: 'jh' },
          h(
            'div',
            { class: 'jp' },
            h('a', { onClick: () => go('project', x.productionId) }, x.project),
            h('div', { class: 'hint' }, [x.dept, x.position].filter(Boolean).join(' \u00b7 ') || 'No job set')
          ),
          h('div', { class: 'jd' }, h('b', {}, String(x.days || 0)), h('span', { class: 'hint' }, x.days === 1 ? 'day' : 'days')),
          p.unlocked
            ? h('div', { class: 'jt' }, h('b', {}, money(total)), h('span', { class: 'hint' }, per ? money(per) + ' a day' : '\u2014'))
            : null
        );
      };
      const paid = hs.reduce((a, x) => a + ((x.cost && x.cost.total) || 0), 0);
      const days = hs.reduce((a, x) => a + (x.days || 0), 0);
      return h(
        'div',
        {},
        h(
          'div',
          { class: 'jh jhead' },
          h('div', { class: 'jp' }, 'Project and job'),
          h('div', { class: 'jd' }, 'Days'),
          p.unlocked ? h('div', { class: 'jt' }, 'Paid') : null
        ),
        ...hs.sort((a, b) => String(b.dates[0] || '').localeCompare(String(a.dates[0] || ''))).map(row),
        p.unlocked && days
          ? h(
              'div',
              { class: 'jh jtot' },
              h('div', { class: 'jp' }, `${hs.length} ${hs.length === 1 ? 'project' : 'projects'}`),
              h('div', { class: 'jd' }, h('b', {}, String(days))),
              h('div', { class: 'jt' }, h('b', {}, money(paid)), h('span', { class: 'hint' }, money(paid / days) + ' a day'))
            )
          : null
      );
    };
    // Drawn into a box of its own, so that a save can bring it up to date without rebuilding the tab.
    const soFar = h('div', {}, byProject());
    redrawWork = () => soFar.replaceChildren(byProject());
    return h(
      'div',
      {},
      h('h3', { class: 'l', style: { marginTop: 0 } }, 'Work so far'),
      soFar,
      h('h3', { class: 'l' }, 'Jobs they do'),
      ...rows,
      h(
        'button',
        {
          class: 'ob2',
          onClick: () => {
            jobs.push({ dept: '', position: '' });
            draw();
          },
        },
        '+ Add a job'
      ),
      h(
        'div',
        { class: 'hint', style: { marginTop: '8px' } },
        p.unlocked
          ? 'The rate here is only a starting point. What a project actually pays is set on that project\u2019s Pay tab.'
          : 'Union and pay are private. Open Komanda with your password to see them.'
      )
    );
  }
  function history() {
    if (isNew) return h('div', { class: 'hint' }, 'Save this person first. Then you can add them to projects.');
    const all = p.history.map((x) => x.id);
    const tickAll = h('input', {
      type: 'checkbox',
      title: 'Select all',
      onClick: (e) => {
        all.forEach((i) => (e.target.checked ? ticked.add(i) : ticked.delete(i)));
        draw();
      },
    });
    tickAll.checked = all.length > 0 && all.every((i) => ticked.has(i));
    const rm = async (ids) => {
      if (
        await confirmBox(
          `Remove from ${plural(ids.length, 'project')}?`,
          `${shownName()} will be taken off ${ids.length === 1 ? 'it' : 'them'}. The person stays in your book.`,
          'Remove',
          'Cancel',
          { danger: true }
        )
      ) {
        for (const x of ids) await api('historyRemove', x);
        ticked.clear();
        await reloadHist();
      }
    };
    return h(
      'div',
      {},
      h(
        'div',
        { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } },
        p.history.length ? h('label', { class: 'cb' }, tickAll, 'Select all') : null,
        h('button', { class: 'ob2', onClick: addToProject }, '+ Add to projects'),
        ticked.size ? h('button', { class: 'ob2 danger', onClick: () => rm([...ticked]) }, `Remove ${ticked.size} selected`) : null
      ),
      p.history.length
        ? p.history.map((x) =>
            h(
              'div',
              { class: 'pl' },
              h('input', {
                type: 'checkbox',
                style: { width: 'auto' },
                checked: ticked.has(x.id) ? true : null,
                onClick: (e) => {
                  e.target.checked ? ticked.add(x.id) : ticked.delete(x.id);
                  draw();
                },
              }),
              h(
                'div',
                { class: 't' },
                h('b', {}, x.project),
                h(
                  'span',
                  { class: 'p' },
                  `${x.position || x.dept || 'No job'}  ·  ${plural(x.days, 'day')}${x.pattern ? '  ·  ' + x.pattern : ''}`,
                  p.unlocked && x.cost && x.cost.total ? `  ·  ${money(x.cost.total)}` : ''
                )
              ),
              h('a', { onClick: () => go('project', x.productionId) }, 'Open project'),
              iconBtn('trash', 'Remove from project', () => rm([x.id]))
            )
          )
        : h('div', { class: 'empty' }, 'Not on any project yet. Press "+ Add to projects" to start.')
    );
  }
  async function reloadHist() {
    const was = K.guard && K.guard.dirty();
    const d = await api('personGet', p.id);
    p.history = d.history;
    for (const j of d.jobs) if (!jobs.some((x) => x.id === j.id)) jobs.push({ ...j });
    draw();
    if (!was && K.guard) K.guard.rebase();
    else dirtyNow();
  }
  function addToProject() {
    addToProjectsDialog(
      [p.id],
      jobs.filter((j) => j.id),
      reloadHist
    );
  }
  function privateTab() {
    return priv(() =>
      h(
        'div',
        {},
        h('h3', { class: 'l' }, 'Safety ', helpFor('private')),
        h(
          'div',
          { class: 'row' },
          F('Allergies or health notes', pf.safety, 'health'),
          F('Emergency contact', pf.safety, 'emName'),
          F('Emergency phone', pf.safety, 'emPhone', { ph: '570-555-0100', kind: 'phone' })
        ),
        h('h3', { class: 'l' }, 'Business'),
        h('div', { class: 'row' }, F('Business name', pf.business, 'company')),
        h('h3', { class: 'l' }, 'Notes'),
        F('Private notes', pf, 'notes', { area: true })
      )
    );
  }
  const tabs = h(
    'div',
    { class: 'tabs' },
    [
      ['contact', 'Contact'],
      ['work', 'Jobs'],
      ['history', 'Projects'],
      ['private', 'Private'],
    ].map(([k, t]) =>
      h(
        'button',
        {
          class: 'tab',
          'data-k': k,
          onClick: () => {
            tab = k;
            draw();
          },
        },
        t
      )
    )
  );
  const err = h('div', { class: 'err' });
  function problem() {
    if (!shownName()) return { msg: 'Type a first or last name first.', tab: 'contact' };
    for (const e of reg.values()) {
      let v = e.get() || '';
      if (e.was != null && v === e.was) continue; // as it came, left as it is
      if (e.kind === 'state') v = stateAbbr(v);
      if (v && CHECK[e.kind]) {
        const m = CHECK[e.kind](v, e.ctx);
        if (m) return { msg: e.label + ': ' + m, tab: e.tab };
      }
    }
    return null;
  }
  async function save(quiet) {
    err.textContent = '';
    if (pf.extra.state) pf.extra.state = stateAbbr(pf.extra.state);
    // A number typed with "x12" is saved with "ext 12", the way an import writes it.
    for (const e of reg.values()) if (e.kind === 'phone' && e.get() && e.get() !== e.was) e.set(phoneTidy(e.get()));
    const bad = problem();
    if (bad) {
      err.textContent = bad.msg;
      if (!quiet) {
        tab = bad.tab;
        draw();
      }
      return false;
    }
    if (isNew && !quiet) {
      const rows = await api('peopleSimple');
      const same = rows.find(
        (r) =>
          r.last.toLowerCase() === p.last.trim().toLowerCase() && r.first.toLowerCase() === p.first.trim().toLowerCase() && p.last.trim()
      );
      if (same) {
        // The box asks whether to open the card already in the book, so it has a button for that.
        const pick = await choiceBox(
          'Is this the same person?',
          `${same.name} is already in your book${same.phone ? ' (' + same.phone + ')' : ''}. Add ${shownName()} as a new person anyway, or open the card you already have?`,
          [
            ['add', 'Add as new', 'go'],
            ['open', `Open ${same.name}'s card`, 'ob2'],
            ['stay', 'Cancel', 'lnk'],
          ]
        );
        if (pick === 'open') {
          K.guard = null; // what was typed here is left behind, as the button says
          go('person', same.id);
          return false;
        }
        if (pick !== 'add') return false;
      }
    }
    const send = {
      id: p.id,
      first: p.first.trim(),
      mi: p.mi.trim(),
      last: p.last.trim(),
      creditName: p.credit,
      phone: p.phone,
      email: p.email,
      jobs: jobs.map((j) => ({ id: j.id, tk: j.tk, dept: j.dept, position: j.position })),
      profile: p.unlocked ? pf : undefined,
    };
    const r = await api('personSave', send, p.change_no);
    if (r.conflict) {
      err.textContent = 'Someone changed this person while you were editing. Go back and open them again.';
      return false;
    }
    if (!r.ok) {
      err.textContent = r.error || 'Could not save.';
      return false;
    }
    if (pendingPhoto) {
      await api('photoSet', 'person', r.id, pendingPhoto);
      pendingPhoto = null;
    }
    if (isNew) {
      K.guard = null;
      K.personTab = tab;
      toast('Saved.');
      go('person', r.id);
      return true;
    }
    p.change_no = r.change_no;
    (r.jobs || []).forEach((jid, i) => {
      const j = jobs[i];
      if (!j || !jid) return;
      if (!j.id && j.tk)
        for (const m of ['unions', 'rates'])
          if (pf[m][j.tk]) {
            pf[m][jid] = pf[m][j.tk];
            delete pf[m][j.tk];
          }
      j.id = jid;
    });
    if (!quiet) toast('Saved.');
    loadLists();
    // "Work so far" shows what each project paid, and that follows the rate just saved. It was
    // drawn from what the page loaded when it opened and stayed at the old figures.
    if (p.unlocked) {
      const fresh = await api('personGet', p.id);
      if (fresh && fresh.history) {
        p.history = fresh.history;
        if (redrawWork) redrawWork();
      }
    }
    return true;
  }
  const saveBtn = h('button', { class: 'go mute', disabled: true, onClick: () => K.guard.save() }, 'Save');
  const setPhoto = async () => {
    const u = await pickImage();
    if (!u) return;
    if (isNew) {
      pendingPhoto = u;
      headEl.querySelector('.avatar').replaceChildren(h('img', { src: u }));
      dirtyNow();
    } else {
      const r = await api('photoSet', 'person', id, u);
      if (r && r.ok === false) return toast(r.error || 'The picture could not be saved.');
      headEl.querySelector('.avatar').replaceChildren(h('img', { src: u }));
      toast('Picture saved.');
    }
  };
  const av = () =>
    isNew
      ? h('div', { class: 'avatar', title: 'Click to add a picture', onClick: setPhoto }, '+')
      : avatar('person', id, shownName(), setPhoto);
  async function deletePerson() {
    const u = await api('personUsage', id);
    const sec = (t, items) =>
      items.length
        ? [
            h('h3', { class: 'l' }, t),
            h(
              'div',
              { class: 'ulist' },
              items.map((x) => h('div', {}, x))
            ),
          ]
        : [];
    let close;
    const cancel = h('a', { class: 'lnk', onClick: () => close() }, 'Cancel');
    const body = h(
      'div',
      {},
      h('p', { class: 'sub' }, `${shownName()} will be taken out of everything listed here. Right after, you can press Undo.`),
      ...sec(
        `Projects: cast and crew lists, pay and credits (${u.roles.length})`,
        u.roles.map((r) => `${r.project}  -  ${r.position || r.dept || 'no job'}`)
      ),
      ...sec(
        `Locations: listed as a contact (${u.placeRoles.length})`,
        u.placeRoles.map((x) => `${x.name}${x.label ? '  -  ' + x.label : ''}`)
      ),
      !u.roles.length && !u.placeRoles.length ? h('p', { class: 'hint' }, 'They are not on any project or location yet.') : null,
      h('p', { class: 'hint' }, 'Their picture, jobs, and private notes and pay go too. Archive hides them and keeps all of it.'),
      h(
        'div',
        { class: 'btns' },
        h(
          'button',
          {
            class: 'go',
            onClick: async () => {
              sayAs(`${shownName() || 'This person'} is deleted.`);
              await api('peopleBulk', [id], 'delete');
              close();
              K.guard = null;
              go('people');
            },
          },
          'Delete for good'
        ),
        h(
          'button',
          {
            class: 'ob2',
            onClick: async () => {
              sayAs(`${shownName() || 'This person'} is archived. Find them under Archived.`);
              await api('personArchive', id, true);
              close();
              K.guard = null;
              go('people');
            },
          },
          'Archive instead'
        ),
        cancel
      )
    );
    // It deletes, so it starts on Cancel and Enter cancels (the same as confirmBox's danger boxes).
    close = modal(`Delete ${shownName()}?`, body, { wide: true, enterCancels: true });
    cancel.focus();
  }
  const headEl = h(
    'div',
    { class: 'head' },
    av(),
    h(
      'div',
      { style: { flex: 1 } },
      h('div', { class: 'eye' }, isNew ? 'New person' : 'Person'),
      h('h2', {}, isNew && !shownName() ? 'Add a person' : shownName()),
      h('div', { class: 'hint' }, 'Click the picture to ' + (isNew ? 'add one.' : 'change it.'))
    ),
    isNew ? null : helpFor('archive'),
    isNew
      ? null
      : h(
          'button',
          {
            class: 'ob2',
            onClick: async () => {
              if (p.archived) sayAs('Taken out of the archive.', { alone: true });
              else sayAs(`${shownName() || 'This person'} is archived. Find them under Archived.`);
              await api('personArchive', id, !p.archived);
              K.guard = null;
              go('people');
            },
          },
          p.archived ? 'Bring back' : 'Archive'
        ),
    isNew ? null : iconBtn('trash', 'Delete person', deletePerson)
  );
  const page = h(
    'div',
    { class: 'page' },
    h('a', { class: 'back', onClick: () => go('people') }, '‹ People'),
    headEl,
    tabs,
    box,
    err,
    h('div', { class: 'btns' }, saveBtn, h('a', { class: 'lnk', onClick: () => go('people') }, 'Back to people'))
  );
  page.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!saveBtn.disabled) K.guard.save();
    }
  });
  draw();
  dirtyBar({
    root: page,
    btn: saveBtn,
    save,
    unsaved: isNew && !!Q, // filled in by Quick add: Save was grey and leaving dropped the person
    snap: () =>
      JSON.stringify(
        norm({
          f: p.first,
          m: p.mi,
          l: p.last,
          c: p.credit,
          ph: p.phone,
          em: p.email,
          j: jobs.map((j) => ({ d: j.dept, p: j.position })),
          pf: p.unlocked ? pf : null,
          photo: !!pendingPhoto,
          ju: p.unlocked ? jobs.map((j) => [pf.unions[j.id || j.tk] || {}, pf.rates[j.id || j.tk] || {}]) : null,
        })
      ),
  });
  if (isNew && Q) setTimeout(() => K.guard && K.guard.paint(), 0);
  // Unsaved work is kept on this PC every few seconds. If Komanda closes by surprise, it offers it back.
  const dkey = 'draft_person_' + (isNew ? 'new' : id);
  K.draftKey = dkey;
  clearInterval(K.draftTimer);
  K.draftTimer = setInterval(() => {
    if (!page.isConnected) {
      clearInterval(K.draftTimer);
      return;
    }
    try {
      if (K.guard && K.guard.root === page && K.guard.dirty())
        localStorage.setItem(
          dkey,
          JSON.stringify({
            at: Date.now(),
            p: { first: p.first, mi: p.mi, last: p.last, credit: p.credit, phone: p.phone, email: p.email },
            pf: null,
            jobs,
            photo: false,
          })
        );
      else localStorage.removeItem(dkey);
    } catch {
      /* storage full */
    }
  }, 3000);
  let draft = null;
  try {
    draft = JSON.parse(localStorage.getItem(dkey) || 'null');
  } catch {
    /* ignore */
  }
  if (draft && Date.now() - draft.at < 7 * DAY) {
    const bar = h(
      'div',
      { class: 'note draftbar' },
      `Komanda kept changes you had not saved (${fdateTime(draft.at)}). `,
      h(
        'button',
        {
          class: 'go sm',
          onClick: () => {
            Object.assign(p, draft.p);
            if (draft.pf && p.unlocked) {
              for (const k of Object.keys(pf)) delete pf[k];
              Object.assign(pf, draft.pf);
            }
            jobs.splice(0, jobs.length, ...draft.jobs);
            bar.remove();
            nameChanged();
            draw();
            if (K.guard) K.guard.paint();
            toast('Your changes are back. Press Save to keep them.');
          },
        },
        'Bring them back'
      ),
      h(
        'a',
        {
          class: 'lnk',
          style: { marginLeft: '10px' },
          onClick: () => {
            localStorage.removeItem(dkey);
            bar.remove();
          },
        },
        'Throw them away'
      )
    );
    page.insertBefore(bar, tabs);
  }
  return page;
}

async function pageDupes() {
  const d = await api('duplicates');
  const page = h(
    'div',
    { class: 'page' },
    h('a', { class: 'back', onClick: () => go('people') }, '‹ People'),
    h('h2', {}, 'Possible doubles'),
    h(
      'p',
      { class: 'sub' },
      'These people may be the same person. Merge keeps one card and moves everything over. Right after, you can press Undo. A backup is also saved first if you have a password and a backup location.'
    )
  );
  const box = h('div', { class: 'scroll' });
  const sel = new Set();
  const bar = h('div', { class: 'top' });
  const desc = (x) =>
    `${x.phoneFmt || ''}  ${x.email || ''}  ·  ${x.jobs.map((j) => j.position || j.dept).join(', ') || 'no job'}  ·  ${plural(x.history.length, 'project')}`;
  const key = (x) => x.a.id + '|' + x.b.id;
  // What the two "Keep" buttons say. Cards with the same name are told apart by the first thing
  // that differs, the phone or the email. Both buttons used to read the same.
  const keepWords = (a, b) => {
    const low = (v) => `${v || ''}`.trim().toLowerCase();
    if (low(a.name) !== low(b.name)) return [`Keep ${a.name}`, `Keep ${b.name}`];
    for (const [k, none] of [
      ['phoneFmt', 'no phone'],
      ['email', 'no email'],
    ])
      if (low(a[k]) !== low(b[k])) return [`Keep ${a.name} (${a[k] || none})`, `Keep ${b.name} (${b[k] || none})`];
    return ['Keep the first card', 'Keep the second card'];
  };
  const drawBar = () => {
    const tickAll = h('input', {
      type: 'checkbox',
      style: { width: 'auto' },
      onClick: (e) => {
        d.forEach((x) => (e.target.checked ? sel.add(key(x)) : sel.delete(key(x))));
        draw();
      },
    });
    tickAll.checked = d.length > 0 && sel.size === d.length;
    tickAll.indeterminate = sel.size > 0 && sel.size < d.length;
    setKids(
      bar,
      ...[
        d.length ? h('label', { class: 'cb' }, tickAll, 'Select all') : null,
        sel.size
          ? h(
              'button',
              {
                class: 'go sm',
                onClick: async () => {
                  const pairs = d.filter((x) => sel.has(key(x))).map((x) => [x.a.id, x.b.id]);
                  if (
                    !(await confirmBox(
                      `Merge ${plural(pairs.length, 'pair')}?`,
                      'In each pair, the fuller card is kept and the other one is folded into it.',
                      'Merge',
                      'Cancel',
                      { danger: true }
                    ))
                  )
                    return;
                  sayAs(`Merged ${pairs.length}.`);
                  await api('mergeMany', pairs);
                  go('dupes');
                },
              },
              `Merge ${sel.size} selected`
            )
          : null,
        sel.size
          ? h(
              'button',
              {
                class: 'ob2 sm',
                onClick: async () => {
                  for (const x of d.filter((y) => sel.has(key(y)))) await api('notSame', x.a.id, x.b.id);
                  toast('Noted. They will not show up again.');
                  go('dupes');
                },
              },
              'They are different people'
            )
          : null,
        h('span', { style: { flex: 1 } }),
        h('button', { class: 'ob2 sm', onClick: () => mergeTwo() }, 'Merge two people yourself'),
      ].filter(Boolean)
    );
  };
  const draw = () => {
    drawBar();
    box.replaceChildren(
      ...(d.length
        ? d.map((x) =>
            h(
              'div',
              { class: 'card' },
              h(
                'div',
                { class: 'dupecard' },
                h('input', {
                  type: 'checkbox',
                  checked: sel.has(key(x)) ? true : null,
                  onClick: (e) => {
                    e.target.checked ? sel.add(key(x)) : sel.delete(key(x));
                    drawBar();
                  },
                }),
                h(
                  'div',
                  {},
                  h('div', { class: 'hint' }, 'Matched by: ' + x.why),
                  h(
                    'div',
                    { class: 'row' },
                    h('div', {}, h('b', {}, x.a.name), h('div', { class: 'hint' }, desc(x.a))),
                    h('div', {}, h('b', {}, x.b.name), h('div', { class: 'hint' }, desc(x.b)))
                  ),
                  h(
                    'div',
                    { class: 'btns' },
                    h(
                      'button',
                      {
                        class: 'go sm',
                        onClick: async () => {
                          sayAs('Merged.');
                          await api('merge', x.a.id, x.b.id);
                          go('dupes');
                        },
                      },
                      keepWords(x.a, x.b)[0]
                    ),
                    h(
                      'button',
                      {
                        class: 'ob2 sm',
                        onClick: async () => {
                          sayAs('Merged.');
                          await api('merge', x.b.id, x.a.id);
                          go('dupes');
                        },
                      },
                      keepWords(x.a, x.b)[1]
                    ),
                    h(
                      'a',
                      {
                        class: 'lnk',
                        onClick: async () => {
                          await api('notSame', x.a.id, x.b.id);
                          go('dupes');
                        },
                      },
                      'They are different people'
                    )
                  )
                )
              )
            )
          )
        : [h('div', { class: 'empty' }, 'No doubles found. If you spot two cards for one person, press "Merge two people yourself".')])
    );
  };
  draw();
  page.append(bar, box);
  return page;
}
// Merge two people the system did not flag
async function mergeTwo() {
  const list = await api('peopleSimple');
  let A = null,
    B = null,
    close;
  const pickA = h('div', { class: 'f' }),
    pickB = h('div', { class: 'f' }),
    tbl = h('div', {});
  const choice = {};
  const mkPick = (lbl, set) => {
    const c = combo({
      placeholder: 'Type a name',
      options: () => list.map((x) => ({ text: x.name, sub: [x.phone, x.email].filter(Boolean).join('  '), data: x })),
      allowAdd: false,
      onPick: async (_t, data) => {
        if (data) {
          set(await api('personGet', data.id));
          drawT();
        }
      },
    });
    return h('div', { class: 'f' }, h('label', {}, lbl), c.el);
  };
  const fields = [
    ['first', 'First name', (x) => x.first],
    ['mi', 'MI', (x) => x.mi],
    ['last', 'Last name', (x) => x.last],
    ['phone', 'Phone', (x) => x.phoneFmt || x.phone],
    ['email', 'Email', (x) => x.email],
  ];
  const drawT = () => {
    if (!A || !B) return tbl.replaceChildren(h('div', { class: 'hint' }, 'Pick two people to compare.'));
    if (A.id === B.id) return tbl.replaceChildren(h('div', { class: 'err' }, 'That is the same card twice. Pick two different people.'));
    tbl.replaceChildren(
      h('p', { class: 'sub' }, 'Card 1 is kept. Pick which value wins for each box. Jobs, projects and pay from both are moved over.'),
      h(
        'table',
        { class: 'mrg' },
        h('tr', {}, h('th', {}, ''), h('th', {}, 'Card 1 (kept)'), h('th', {}, 'Card 2 (merged in)')),
        ...fields.map(([k, t, g]) => {
          choice[k] ||= 'keep';
          return h(
            'tr',
            {},
            h('td', {}, t),
            h(
              'td',
              {},
              h(
                'label',
                {},
                h('input', {
                  type: 'radio',
                  name: 'm' + k,
                  checked: choice[k] === 'keep' ? true : null,
                  onClick: () => (choice[k] = 'keep'),
                }),
                g(A) || '(empty)'
              )
            ),
            h(
              'td',
              {},
              h(
                'label',
                {},
                h('input', {
                  type: 'radio',
                  name: 'm' + k,
                  checked: choice[k] === 'drop' ? true : null,
                  onClick: () => (choice[k] = 'drop'),
                }),
                g(B) || '(empty)'
              )
            )
          );
        })
      ),
      h(
        'div',
        { class: 'btns' },
        h(
          'button',
          {
            class: 'go',
            onClick: async () => {
              sayAs('Merged.');
              const r = await api('merge', A.id, B.id, choice);
              close();
              if (await need(r)) go('dupes');
            },
          },
          'Merge them'
        ),
        h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
      )
    );
  };
  close = modal(
    'Merge two people yourself',
    h(
      'div',
      {},
      mkPick('Card 1 (kept)', (x) => (A = x)),
      mkPick('Card 2 (merged into card 1)', (x) => (B = x)),
      tbl
    ),
    { wide: true }
  );
  drawT();
}
