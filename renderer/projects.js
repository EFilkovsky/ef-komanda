// Projects: list and detail tabs (Days, People, Places, Pay, Credits).
const PCOLS = {
  name: { t: 'Project', w: 220, get: (p) => p.name, b: 1 },
  type: { t: 'Kind', w: 110, get: (p) => p.type },
  year: { t: 'Year', w: 70, get: (p) => p.year, date: 1 },
  days: { t: 'Days', w: 60, get: (p) => p.days, num: 1 },
  people: { t: 'People', w: 70, get: (p) => p.people, num: 1 },
  places: { t: 'Locations', w: 220, get: (p) => p.places.join(', ') },
  cities: { t: 'Cities', w: 140, get: (p) => [...new Set(p.cities)].join(', ') },
};
const KINDS = ['', 'Feature film', 'Short film', 'Commercial', 'Music video', 'Event', 'Other'];
async function pageProjects() {
  let all = await api('projectsAll');
  let q = lastSearch.get('projects').toLowerCase().trim();
  const search = recentSearches(
    h('input', { placeholder: 'Search projects, years, places, or people', value: lastSearch.get('projects') }),
    'projects'
  );
  const rows = () => looseSearch(all, q).rows;
  let av = null; // the Active / Archived switch, made further down
  // What the list says when it shows nothing, by why: a search that finds nothing, the Archived view
  // with nothing in it, every project archived, or none at all. It used to say "No projects yet" for
  // each of them.
  const noneText = () =>
    all.length
      ? 'No project matches.'
      : av && av.archived()
        ? 'Press "Active" to see your projects.'
        : av && av.count()
          ? 'All your projects are archived. Press "Archived" to see them.'
          : 'No projects yet. Add your first one.';
  const bf = bulkFor(
    'projects',
    'projectsBulk',
    () => av.archived(),
    () => av.reload()
  );
  const lv = listView({
    id: 'projects',
    label: 'Projects',
    rowMenu: (p, x) => bf.menuFor(p.id, x),
    cols: PCOLS,
    defs: ['name', 'type', 'year', 'days', 'people', 'places'],
    rows,
    bulk: bf,
    empty: () => noneText(),
    onDetails: (p) => go('project', p.id),
  });
  const clear = clearBtn(
    () => !!q,
    () => {
      q = '';
      search.value = '';
      lastSearch.set('projects', '');
      lv.redraw();
      clear.sync();
    }
  );
  search.addEventListener(
    'input',
    debounce(() => {
      q = search.value.toLowerCase().trim();
      lastSearch.set('projects', search.value.trim());
      lv.redraw();
      clear.sync();
    })
  );
  av = archiveView({
    word: 'projects',
    listCall: 'projectsAll',
    archiveCall: 'projectArchive',
    countKey: 'projects',
    lv,
    setAll: (x) => {
      all = x;
      lv.redraw();
      pub(); // the top line follows the list: it was worked out once and went stale after Restore
    },
  });
  const pub = () => {
    const days = all.reduce((a, p) => a + (p.days || 0), 0);
    const today = isoDate(new Date()); // the local date; isoDate is in extras2.js
    const ahead = all.reduce((a, p) => a + (p.dates || []).filter((d) => d >= today).length, 0);
    topStats([
      [all.length, av && av.archived() ? 'archived' : all.length === 1 ? 'project' : 'projects'],
      [days, days === 1 ? 'shoot day' : 'shoot days'],
      ...(ahead ? [[ahead, 'still to shoot']] : []),
    ]);
  };
  pub();
  return h(
    'div',
    { class: 'page' },
    h(
      'div',
      { class: 'top' },
      h('h2', { class: 'ptitle' }, 'Projects'),
      search,
      h('button', { class: 'go sm', onClick: newProject }, '+ Add project'),
      ioButton(
        'projects',
        () => go('projects'),
        () => lv.selected()
      ),
      lv.custom
    ),
    h('div', { class: 'top' }, av.chips, clear),
    av.banner,
    lv.el
  );
}
async function newProject() {
  const n = await askBox('New project', 'Project name');
  if (!n) return;
  const r = await api('projectSave', { name: n });
  if (r.ok) go('project', r.id);
  else toast(r.error);
}
async function pageProject(id, tab0) {
  const TABS = ['days', 'people', 'places', 'pay'];
  // 'credits' used to be one of these tabs; the credits live on their own page now.
  let tab = TABS.includes(tab0 || K.ptab) ? tab0 || K.ptab : 'days';
  let P = await api('projectGet', id);
  if (!P) return h('div', { class: 'empty' }, 'Project not found.');
  const box = h('div', { class: 'scroll' });
  const refresh = async () => {
    P = await api('projectGet', id);
    draw();
  };
  async function draw() {
    K.ptab = tab;
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === tab));
    box.replaceChildren(await { days: tDays, people: tPeople, places: tPlaces, pay: tPay }[tab]());
  }
  // topStats draws the number itself, so these are the words alone.
  // The locations count those of the project and those its call sheets use (sheetPlaces, src/data.js).
  const placeCount = () => P.places.length + (P.sheetPlaces || []).length;
  const pubStats = () =>
    topStats([
      [P.dayRows.length, P.dayRows.length === 1 ? 'day' : 'days'],
      [new Set(P.lines.map((l) => l.person_id)).size, 'people'],
      [placeCount(), placeCount() === 1 ? 'location' : 'locations'],
    ]);
  let calMonth = null,
    calAnchor = null,
    synced = false;
  async function tDays() {
    const byDate = {};
    P.dayRows.forEach((d) => {
      byDate[d.date] = d;
    });
    if (!calMonth) {
      const f = P.dayRows[0] ? new Date(P.dayRows[0].date + 'T12:00:00') : new Date();
      calMonth = new Date(f.getFullYear(), f.getMonth(), 1);
    }
    const iso = isoDate; // extras2.js
    const span = (x, y) => {
      const A = new Date(Math.min(+new Date(x + 'T12:00:00'), +new Date(y + 'T12:00:00'))),
        Z = new Date(Math.max(+new Date(x + 'T12:00:00'), +new Date(y + 'T12:00:00')));
      const out = [];
      for (const d = new Date(A); d <= Z; d.setDate(d.getDate() + 1)) out.push(iso(d));
      return out;
    };
    const apply = async (dates, mode) => {
      if (mode === 'add') for (const d of dates) await api('dayAdd', id, d);
      else {
        // taken off in one go, so that one Ctrl+Z brings them all back
        const gone = dates.filter((d) => byDate[d]).map((d) => byDate[d].id);
        if (gone.length) await api('daysRemoveMany', gone);
      }
      P = await api('projectGet', id);
      draw();
    };
    let drag = null;
    const mark = () => {
      const set = new Set(drag ? span(drag.start, drag.end) : []);
      cal.querySelectorAll('.cd[data-d]').forEach((c) => {
        c.classList.toggle('pre', set.has(c.dataset.d));
        c.classList.toggle('prerm', set.has(c.dataset.d) && drag.mode === 'remove');
      });
    };
    const down = (date, e) => {
      e.preventDefault();
      if (e.shiftKey && calAnchor) {
        apply(span(calAnchor, date), e.altKey ? 'remove' : 'add');
        calAnchor = date;
        return;
      }
      drag = { start: date, end: date, mode: byDate[date] ? 'remove' : 'add' };
      calAnchor = date;
      mark();
      document.addEventListener('mouseup', up);
    }; // listened for only while a drag is in progress
    const over = (date) => {
      if (drag) {
        drag.end = date;
        mark();
      }
    };
    const up = () => {
      document.removeEventListener('mouseup', up);
      if (!drag) return;
      const d = drag;
      drag = null;
      apply(span(d.start, d.end), d.mode);
    };
    const cal = h('div', { class: 'cal' });
    const wrap = h('div', {});
    const drawCal = () => {
      const y = calMonth.getFullYear(),
        m = calMonth.getMonth();
      const first = new Date(y, m, 1).getDay();
      const n = new Date(y, m + 1, 0).getDate();
      const today = iso(new Date());
      const cells = [];
      for (let i = 0; i < first; i++) cells.push(h('span', { class: 'cd blank' }));
      for (let d = 1; d <= n; d++) {
        const date = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const on = !!byDate[date];
        cells.push(
          h(
            'button',
            {
              class: 'cd' + (on ? ' on' : '') + (date === today ? ' today' : ''),
              'data-d': date,
              title: on ? byDate[date].source + '. Click to remove.' : 'Click to add. Drag to add several.',
              onMousedown: (e) => down(date, e),
              onMouseenter: () => over(date),
            },
            String(d)
          )
        );
      }
      cal.replaceChildren(
        h(
          'div',
          { class: 'ch' },
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: () => {
                calMonth = new Date(y, m - 1, 1);
                drawCal();
              },
            },
            '‹'
          ),
          h('b', {}, calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })),
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: () => {
                calMonth = new Date(y, m + 1, 1);
                drawCal();
              },
            },
            '›'
          )
        ),
        h(
          'div',
          { class: 'cg' },
          ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((x) => h('span', { class: 'cw' }, x)),
          ...cells
        )
      );
    };
    drawCal();
    const list = h(
      'div',
      { class: 'tags' },
      P.dayRows.map((d) =>
        h(
          'span',
          { class: 'tag', title: d.source },
          fdate(d.date),
          h(
            'b',
            {
              class: 'x',
              title: 'Remove day',
              onClick: async () => {
                await api('daysRemoveMany', [d.id]);
                P = await api('projectGet', id);
                draw();
              },
            },
            '×'
          )
        )
      )
    );
    const dIn = h('input', { placeholder: 'next fri to sun', 'aria-label': 'Type a date' });
    const dChips = h('div', { class: 'chips', style: { margin: '8px 0' } });
    const dMsg = h('div', { class: 'hint' });
    let want = [];
    const addBtn = h(
      'button',
      {
        class: 'go',
        style: { display: 'none' },
        onClick: async () => {
          if (!want.length) return;
          const todo = want.filter((d) => !byDate[d]);
          // The box is emptied at once, so the next line can be typed while these days are added.
          const typed = dIn.value;
          dIn.value = '';
          const r = await api('daysAddMany', id, todo);
          if (r && r.ok === false) {
            dIn.value = typed + dIn.value;
            return toast(r.error);
          }
          toast(todo.length ? `Added ${plural(todo.length, 'day')}.` : 'Those days are already there.');
          P = await api('projectGet', id);
          await draw();
          // The tab is drawn again, box and all. The cursor goes into the new box, with anything
          // typed in the meantime, so one line after another can be typed and added with Enter.
          const again = /** @type {HTMLInputElement} */ (box.querySelector('.dtype input'));
          if (again) {
            again.value = dIn.value;
            again.focus();
            if (again.value) again.dispatchEvent(new Event('input', { bubbles: true }));
          }
        },
      },
      'Add'
    );
    const dPrev = () => {
      const r = parseDates(dIn.value);
      want = r.dates;
      const fresh = want.filter((d) => !byDate[d]);
      dChips.replaceChildren(
        ...want.slice(0, 14).map((d) => h('span', { class: 'tag' + (byDate[d] ? ' dim' : '') }, dayLabel(d))),
        ...(want.length > 14 ? [h('span', { class: 'hint' }, `and ${want.length - 14} more`)] : []),
        addBtn
      );
      addBtn.style.display = want.length ? '' : 'none';
      addBtn.textContent = fresh.length ? `Add ${plural(fresh.length, 'day')}` : 'Already there';
      addBtn.disabled = !fresh.length;
      dMsg.textContent = !dIn.value.trim()
        ? 'Try: "dec 3", "dec 3 to 5", "every mon in december", "tomorrow".'
        : r.bad.length
          ? `Komanda did not understand "${r.bad.join('", "')}".`
          : want.length > fresh.length
            ? `${want.length - fresh.length} already on the project.`
            : '';
    };
    dIn.addEventListener('input', dPrev);
    dIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!addBtn.disabled) addBtn.click();
      }
    });
    dPrev();
    wrap.append(
      h(
        'div',
        { class: 'daysrow' },
        h(
          'div',
          { class: 'dcal' },
          h(
            'div',
            { class: 'dch' },
            h('h3', { class: 'l', style: { margin: 0 } }, 'Pick the days'),
            helpDot(
              'Picking shoot days',
              'Click a day to add it, or click it again to take it off. Drag across days to pick several at once. Shift and click picks every day since your last click; hold Alt as well to take those days off instead.'
            )
          ),
          cal,
          h('div', { class: 'dtype' }, h('label', {}, 'Or type them'), dIn, dChips, dMsg, addBtn)
        ),
        h(
          'div',
          { class: 'dlist' },
          h('h3', { class: 'l', style: { margin: '0 0 8px' } }, `${P.dayRows.length} day${P.dayRows.length === 1 ? '' : 's'} selected`),
          P.dayRows.length ? list : h('div', { class: 'hint' }, 'No days yet. Pick them on the calendar, or type them.')
        )
      )
    );
    pubStats();
    return wrap;
  }
  async function tPeople() {
    pubStats();
    const cf = crewFilled(P.lines);
    const bar = P.lines.length
      ? h(
          'div',
          { class: 'card crewbar' },
          h(
            'div',
            { class: 'row', style: { alignItems: 'baseline', justifyContent: 'space-between' } },
            h('b', {}, `${cf.filled} of ${cf.total} key jobs have a person`),
            cf.open.length
              ? h('span', { class: 'hint' }, 'Still open: ' + cf.open.join(', '))
              : h('span', { class: 'hint' }, 'Every key job has someone.')
          ),
          h('div', { class: 'meter' }, h('i', { style: { width: Math.round((100 * cf.filled) / cf.total) + '%' } }))
        )
      : null;
    if (!P.lines.length)
      return h(
        'div',
        {},
        h(
          'div',
          { class: 'empty big' },
          h('h3', {}, 'Quiet on set. Nobody here yet.'),
          h('p', { class: 'sub' }, `Add the first person and the cast and crew list for ${P.name} starts to fill in.`),
          h('button', { class: 'go', onClick: addPerson }, `Add people to ${P.name}`)
        )
      );
    return h(
      'div',
      {},
      bar,
      h(
        'div',
        { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } },
        h('button', { class: 'go sm', onClick: addPerson }, '+ Add person'),
        h('span', { class: 'hint' }, 'Each line is one role. A person with two jobs has two lines.')
      ),
      peopleTable()
    );
  }

  // One compact row per role, sortable by any column, job and department editable in place.
  // This used to be a stack of cards two lines tall, which on a 40-person crew was a very long
  // scroll for very little information.
  function peopleTable() {
    const COLS = [
      ['name', 'Name', '26%'],
      ['position', 'Job', '24%'],
      ['dept', 'Department', '18%'],
      ['days', 'Days', '8%'],
      ['phone', 'Phone', '16%'],
      ['', '', '8%'],
    ];
    // The sort mark's view of the columns. The crew list keeps itself A to Z by name, so that is its
    // own order, and the sort is remembered for the next project (sort-mark.md, sections 2 and 6).
    const SC = {
      name: { get: (l) => l.name },
      position: { get: (l) => l.position },
      dept: { get: (l) => l.dept },
      days: { get: (l) => l.days, num: 1 },
      phone: { get: (l) => l.phone },
    };
    const kinds = { name: 'words', position: 'words', dept: 'words', days: 'num', phone: 'words' };
    const own = { k: 'name', d: 1 };
    let sorts = [];
    try {
      sorts = SortMark.read(JSON.parse(localStorage.getItem('sort_crew')), SC) || [];
    } catch {
      sorts = [];
    }
    const box = h('div', { class: 'tbl' });
    const press = (k, shift) => {
      const had = box.contains(document.activeElement);
      sorts = SortMark.press(sorts, own, k, kinds, !!shift);
      localStorage.setItem('sort_crew', JSON.stringify(sorts));
      draw();
      const el = box.querySelector(`[data-sort="${k}"]`);
      if (had && el) {
        box.querySelectorAll('[data-sort]').forEach((x) => (x.tabIndex = x === el ? 0 : -1));
        el.focus();
      }
    };
    const draw = () => {
      const rows = [...P.lines].sort(SortMark.compare(sorts, own, SC));
      const eff = SortMark.effective(sorts, own);
      const head = h(
        'div',
        { class: 'hd' },
        COLS.map(([key, label, w]) => {
          const d = h('div', { class: kinds[key] === 'num' ? 'num' : null, style: { width: w, cursor: key ? 'pointer' : 'default' } });
          if (!key) return d;
          d.dataset.sort = key;
          sortHeading(d, label, kinds[key], SortMark.where(sorts, own, key), eff[0].k === key);
          d.addEventListener('click', (e) => press(key, e.shiftKey));
          return d;
        })
      );
      sortKeys(head, press);
      const cell = (l, key, w, list) =>
        h(
          'div',
          { style: { width: w } },
          h('input', {
            value: l[key] || '',
            list,
            class: 'cellin',
            onChange: async (e) => {
              l[key] = e.target.value;
              const r = await api('historyUpdate', l.id, { [key]: e.target.value });
              if (await need(r)) toast('Saved.');
            },
          })
        );
      box.replaceChildren(
        dl('dldept2', DEPTS),
        head,
        ...rows.map((l) =>
          h(
            'div',
            // Narrator names the row by the person and job (R019).
            { class: 'r', 'aria-label': [l.name, l.position, l.dept].filter(Boolean).join(', ') },
            h('div', { style: { width: '26%' } }, h('a', { onClick: () => go('person', l.person_id), title: 'Open this person' }, l.name)),
            cell(l, 'position', '24%'),
            cell(l, 'dept', '18%', 'dldept2'),
            h(
              'div',
              { class: 'num', style: { width: '8%' } },
              h('a', { onClick: () => daysModal(l), title: 'Shoot days on this project' }, String(l.days))
            ),
            h('div', { style: { width: '16%' } }, l.phone || ''),
            h(
              'div',
              { style: { width: '8%', textAlign: 'right' } },
              h(
                'button',
                {
                  class: 'trash',
                  title: 'Remove this role',
                  onClick: async () => {
                    if (
                      await confirmBox(
                        'Remove this role?',
                        `${l.name} as ${l.position || l.dept || 'this role'} will be taken off ${P.name}. The person stays in your book.`,
                        'Remove',
                        'Cancel',
                        { danger: true }
                      )
                    ) {
                      await api('historyRemove', l.id);
                      P = await api('projectGet', id);
                      draw();
                    }
                  },
                },
                '\u00d7'
              )
            )
          )
        )
      );
      tableRoles(box, 'Crew on this project');
    };
    draw();
    return box;
  }
  async function daysModal(l) {
    const det = await api('personGet', l.person_id);
    const mine = new Set((det.history.find((x) => x.id === l.id) || { dates: [] }).dates);
    const cbs = P.dayRows.map((d) => h('input', { type: 'checkbox', checked: mine.has(d.date) ? true : null, 'data-d': d.date }));
    let close;
    close = modal(
      `Days for ${l.name}`,
      h(
        'div',
        {},
        P.dayRows.length
          ? P.dayRows.map((d, i) => h('label', { class: 'cb', style: { margin: '4px 0' } }, cbs[i], fdate(d.date)))
          : h('div', { class: 'hint' }, 'Add days to the project first.'),
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                await api(
                  'historyDays',
                  l.id,
                  cbs.filter((c) => c.checked).map((c) => c.dataset.d)
                );
                close();
                refresh();
              },
            },
            'Save'
          ),
          h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
        )
      )
    );
  }
  // Same idea as people: tick several at once, or type a brand new location.
  async function addPlaces() {
    const locs = (await api('locationsAll')) || [];
    const picked = new Set();
    const inp = h('input', { placeholder: 'Type to narrow the list' });
    const list = h('div', { class: 'tbl', style: { maxHeight: '280px', overflow: 'auto', marginTop: '6px' } });
    const count = h('span', { class: 'hint' });
    const nm = h('input', { placeholder: 'Location name' }),
      ci = h('input', { placeholder: 'City' });
    const st = h('input', { placeholder: 'PA', style: { maxWidth: '70px' } }),
      zp = h('input', { placeholder: '18503', style: { maxWidth: '90px' } });
    bindKind(st, 'state');
    bindKind(zp, 'zip', { ctx: () => ({ state: st.value }) });
    bindKind(ci, 'city');
    const err = h('div', { class: 'err' });
    const nf = h(
      'details',
      { style: { marginTop: '10px' } },
      h('summary', { class: 'hint' }, 'Or add a location that is not in your list yet'),
      h('div', { class: 'row', style: { marginTop: '8px' } }, nm, ci, st, zp)
    );
    const already = new Set((P.places || []).map((x) => x.id));
    const shown = () => {
      const t = inp.value.trim().toLowerCase();
      return locs.filter((l) => !t || (l.name + ' ' + (l.city || '') + ' ' + (l.address || '')).toLowerCase().includes(t));
    };
    const sync = () => {
      count.textContent = picked.size ? plural(picked.size, 'location') + ' selected' : 'Nothing selected yet';
      add.textContent = picked.size > 1 ? `Add ${picked.size} locations` : 'Add';
    };
    const dr = () => {
      const rows = shown();
      setKids(
        list,
        h(
          'div',
          { class: 'hd' },
          h('div', { style: { width: '34px' } }),
          h('div', { style: { width: '48%' } }, 'Location'),
          h('div', { style: { width: '52%' } }, 'Where')
        ),
        ...rows.map((l) => {
          const on = already.has(l.id);
          const cb = h('input', {
            type: 'checkbox',
            disabled: on ? true : null,
            checked: picked.has(l.id) ? true : null,
            onChange: (e) => {
              if (e.target.checked) picked.add(l.id);
              else picked.delete(l.id);
              sync();
            },
          });
          return h(
            'div',
            {
              class: 'r',
              style: { cursor: on ? 'default' : 'pointer', opacity: on ? '.5' : '1' },
              onClick: (e) => {
                if (!on && e.target !== cb) {
                  cb.checked = !cb.checked;
                  cb.dispatchEvent(new Event('change'));
                }
              },
            },
            h('div', { style: { width: '34px' } }, cb),
            h('div', { style: { width: '48%' } }, l.name, on ? h('span', { class: 'hint' }, '  already on this project') : null),
            h('div', { style: { width: '52%' }, class: 'hint' }, [l.address, l.city, l.state].filter(Boolean).join(', '))
          );
        }),
        rows.length ? null : h('div', { class: 'tip' }, 'Nothing matches. Add a new one below.')
      );
      sync();
    };
    const add = h(
      'button',
      {
        class: 'go',
        onClick: async () => {
          if (picked.size) {
            for (const lid of picked) await api('projectPlaceAdd', id, lid, 1);
            c();
            refresh();
            return toast(`Added ${plural(picked.size, 'location')}.`);
          }
          if (!nm.value.trim()) {
            err.textContent = 'Select a location, or type a name for a new one.';
            return;
          }
          const r = await api('locationSave', { name: nm.value.trim(), city: ci.value, state: st.value, zip: zp.value });
          if (!r || !r.id) {
            err.textContent = (r && r.error) || 'Could not add that.';
            return;
          }
          await api('projectPlaceAdd', id, r.id, 1);
          c();
          refresh();
        },
      },
      'Add'
    );
    inp.addEventListener('input', dr);
    dr();
    const c = modal(
      'Add locations',
      h(
        'div',
        {},
        inp,
        h(
          'div',
          { class: 'row', style: { gap: '10px', marginTop: '6px', alignItems: 'baseline' } },
          count,
          h(
            'a',
            {
              class: 'lnk',
              onClick: () => {
                for (const l of shown()) if (!already.has(l.id)) picked.add(l.id);
                dr();
              },
            },
            'Select everything shown'
          ),
          h(
            'a',
            {
              class: 'lnk',
              onClick: () => {
                picked.clear();
                dr();
              },
            },
            'Clear'
          )
        ),
        list,
        nf,
        err,
        h('div', { class: 'btns' }, add, h('a', { class: 'lnk', onClick: () => c() }, 'Cancel'))
      ),
      { wide: true }
    );
  }

  // Tick as many as you like. Adding a 40-person crew one dialog at a time was the complaint,
  // and it was a fair one.
  async function addPerson() {
    const people = await api('peopleAll');
    const picked = new Set();
    const inp = h('input', { placeholder: 'Type a name to narrow the list' });
    const list = h('div', { class: 'tbl', style: { maxHeight: '300px', overflow: 'auto', marginTop: '6px' } });
    const jj = { dept: '', position: '' };
    const jf = jobFields(jj);
    const count = h('span', { class: 'hint' });
    const jobRow = h(
      'div',
      { class: 'row', style: { marginTop: '8px' } },
      h('div', { style: { flex: 2 } }, h('label', {}, 'Job'), jf.job),
      h('div', { style: { flex: 1 } }, h('label', {}, 'Department'), jf.dept)
    );
    // Shown in the place of the two boxes above, which keep their room. Hiding them made the
    // whole box shorter, the list moved, and the next quick tick landed on the wrong row.
    const jobNote = h(
      'div',
      { class: 'hint', style: { display: 'none', position: 'absolute', left: 0, right: 0, top: '22px' } },
      'Each person keeps their own job. Select just one if you want to set the job here.'
    );
    let close;
    const shown = () => looseSearch(people, inp.value).rows;
    const sync = () => {
      const n = picked.size;
      count.textContent = n ? plural(n, 'person', 'people') + ' selected' : 'Nobody selected yet';
      jobRow.style.visibility = n > 1 ? 'hidden' : '';
      jobNote.style.display = n > 1 ? '' : 'none';
      addBtn.textContent = n > 1 ? `Add ${n} people` : 'Add';
    };
    const dr = () => {
      const rows = shown();
      setKids(
        list,
        h(
          'div',
          { class: 'hd' },
          h('div', { style: { width: '34px' } }),
          h('div', { style: { width: '44%' } }, 'Name'),
          h('div', { style: { width: '56%' } }, 'Jobs')
        ),
        ...rows.slice(0, 300).map((p) => {
          const cb = h('input', {
            type: 'checkbox',
            checked: picked.has(p.id) ? true : null,
            onChange: (e) => {
              if (e.target.checked) picked.add(p.id);
              else picked.delete(p.id);
              sync();
            },
          });
          return h(
            'div',
            {
              class: 'r',
              style: { cursor: 'pointer' },
              onClick: (e) => {
                if (e.target !== cb) {
                  cb.checked = !cb.checked;
                  cb.dispatchEvent(new Event('change'));
                }
              },
            },
            h('div', { style: { width: '34px' } }, cb),
            h('div', { style: { width: '44%' } }, p.name),
            h(
              'div',
              { style: { width: '56%' }, class: 'hint' },
              (p.jobs || [])
                .map((j) => j.position || j.dept)
                .filter(Boolean)
                .join(', ')
            )
          );
        }),
        rows.length > 300 ? h('div', { class: 'tip' }, `Showing the first 300 of ${rows.length}. Type to narrow it.`) : null
      );
      sync();
    };
    const allBtn = h(
      'a',
      {
        class: 'lnk',
        onClick: () => {
          for (const p of shown()) picked.add(p.id);
          dr();
        },
      },
      'Select everyone shown'
    );
    const noneBtn = h(
      'a',
      {
        class: 'lnk',
        onClick: () => {
          picked.clear();
          dr();
        },
      },
      'Clear'
    );
    const addBtn = h(
      'button',
      {
        class: 'go',
        onClick: async () => {
          if (picked.size) {
            const chosen = people.filter((p) => picked.has(p.id));
            for (const p of chosen) {
              const own = (p.jobs || [])[0] || {};
              const dept = picked.size === 1 ? jj.dept || own.dept || '' : own.dept || '';
              const position = picked.size === 1 ? jj.position || own.position || '' : own.position || '';
              const jobId = (p.jobs || []).find((j) => j.dept === dept && j.position === position);
              await api('historyAdd', { personId: p.id, productionId: id, jobId: (jobId && jobId.id) || null, dept, position });
            }
            close();
            refresh();
            return toast(`Added ${plural(chosen.length, 'person', 'people')} to ${P.name}.`);
          }
          const n = inp.value.trim();
          if (!n) return toast('Select somebody, or type a new name.');
          const r = await api('personSave', { name: n, jobs: [{ dept: jj.dept, position: jj.position }] });
          await api('historyAdd', { personId: r.id, productionId: id, jobId: null, dept: jj.dept, position: jj.position });
          close();
          refresh();
        },
      },
      'Add'
    );
    inp.addEventListener('input', dr);
    dr();
    close = modal(
      'Add people',
      h(
        'div',
        {},
        inp,
        h('div', { class: 'row', style: { gap: '10px', marginTop: '6px', alignItems: 'baseline' } }, count, allBtn, noneBtn),
        list,
        h('div', { style: { position: 'relative' } }, jobRow, jobNote),
        h('div', { class: 'btns' }, addBtn, h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))
      ),
      { wide: true }
    );
  }
  // "Days used here" is counted from the call sheets, one day for each call sheet the location
  // is on, so the days are listed under the number rather than typed.
  const sheetDaysLine = (x) => {
    const ds = x.dates || [];
    if (!ds.length) return 'Not on any call sheet yet.';
    const made = ds.filter((d) => d.made).map((d) => dayLabel(d.date));
    const later = ds.filter((d) => !d.made).map((d) => dayLabel(d.date));
    return [
      made.length ? 'Call sheets: ' + made.join(' · ') + '.' : '',
      later.length ? 'Call sheets not made yet: ' + later.join(' · ') + '. A new call sheet starts with the first three locations.' : '',
    ]
      .filter(Boolean)
      .join(' ');
  };
  // Locations a call sheet of this project uses, from the Locations list, that are not added to the
  // project yet. One press adds one, and it then counts its days like the others.
  const fromSheets = () =>
    (P.sheetPlaces || []).length
      ? h(
          'div',
          { class: 'card sheetonly' },
          h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Used on call sheets of this project, and not added to it yet:'),
          ...P.sheetPlaces.map((x) =>
            h(
              'div',
              { class: 'head', style: { marginBottom: '4px' } },
              h(
                'div',
                { style: { flex: 1 } },
                h('b', {}, x.name),
                h(
                  'div',
                  { class: 'hint' },
                  [[x.address, x.city, x.state].filter(Boolean).join(', '), 'Call sheets: ' + x.dates.map(dayLabel).join(' · ') + '.']
                    .filter(Boolean)
                    .join('  ·  ')
                )
              ),
              h('a', { onClick: () => go('place', x.lid) }, 'Open'),
              h(
                'button',
                {
                  class: 'ob2 sm',
                  onClick: async () => {
                    if (await need(await api('projectPlaceAdd', id, x.lid, 1))) refresh();
                  },
                },
                'Add to this project'
              )
            )
          )
        )
      : null;
  async function tPlaces() {
    pubStats();
    const locs = await api('locationsAll');
    const costs = K.status.unlocked ? await api('projectCosts', id) : null;
    const costOf = (pid) => (costs && costs.places ? (costs.places.find((x) => x.id === pid) || { cost: {} }).cost : {});
    return h(
      'div',
      {},
      h(
        'div',
        { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } },
        h('button', { class: 'go sm', onClick: () => addPlaces() }, '+ Add locations')
      ),
      P.places.length
        ? P.places.map((x) => {
            const c = costOf(x.id);
            return h(
              'div',
              { class: 'card' },
              h(
                'div',
                { class: 'head', style: { marginBottom: '4px' } },
                h(
                  'div',
                  { style: { flex: 1 } },
                  h('b', {}, x.name),
                  h(
                    'div',
                    { class: 'hint' },
                    [x.address, x.city, x.state].filter(Boolean).join(', ') +
                      (x.contacts.length ? '  ·  Contact: ' + x.contacts.map((k) => k.name).join(', ') : '')
                  )
                ),
                h('a', { onClick: () => go('place', x.lid) }, 'Open'),
                h(
                  'button',
                  {
                    class: 'trash',
                    title: 'Remove location',
                    onClick: async () => {
                      if (
                        await confirmBox(
                          'Remove this location?',
                          `${x.name} will be taken off ${P.name}. The location stays on your Locations page.`,
                          'Remove',
                          'Cancel',
                          { danger: true }
                        )
                      ) {
                        await api('projectPlaceRemove', x.id);
                        refresh();
                      }
                    },
                  },
                  trashSvg()
                )
              ),
              h(
                'div',
                { class: 'row' },
                h(
                  'div',
                  { class: 'sheetdays' },
                  h('label', {}, 'Days used here'),
                  h('b', {}, String(x.days)),
                  h('div', { class: 'hint' }, sheetDaysLine(x))
                ),
                K.status.unlocked
                  ? [
                      h(
                        'div',
                        {},
                        h('label', {}, 'Place fee ($)'),
                        h('input', {
                          type: 'number',
                          value: c.fee || '',
                          onChange: async (e) => {
                            c.fee = +e.target.value;
                            await api('placeCostSet', x.id, c);
                          },
                        })
                      ),
                      h(
                        'div',
                        {},
                        h('label', {}, 'Permit ($)'),
                        h('input', {
                          type: 'number',
                          value: c.permit || '',
                          onChange: async (e) => {
                            c.permit = +e.target.value;
                            await api('placeCostSet', x.id, c);
                          },
                        })
                      ),
                      h(
                        'div',
                        { style: { paddingTop: '20px' } },
                        h(
                          'label',
                          { class: 'cb' },
                          h('input', {
                            type: 'checkbox',
                            checked: c.perDay === false ? null : true,
                            onChange: async (e) => {
                              c.perDay = e.target.checked;
                              await api('placeCostSet', x.id, c);
                            },
                          }),
                          'Fee is per day'
                        )
                      ),
                    ]
                  : null
              )
            );
          })
        : (P.sheetPlaces || []).length
          ? null
          : h('div', { class: 'empty' }, 'No locations yet.'),
      fromSheets()
    );
  }
  async function tPay() {
    pubStats();
    if (!K.status.unlocked) return h('div', { class: 'note' }, 'Pay is private. Open Komanda with your password to see it.');
    let c = await api('projectCosts', id);
    const open = K.open || (K.open = new Set());
    // Every figure on this tab can read itself again from a fresh set of costs, so a saved rate
    // brings the sums up to date where they stand. The tab used to be rebuilt, and only once the
    // cursor had left the pay boxes, because a rebuild under the cursor cut the next number off
    // mid-typing: after Tab the old sums stayed on screen for as long as you were in the row.
    const live = [];
    const fig = (el, read) => {
      const set = () => {
        el.textContent = read();
      };
      set();
      live.push(set);
      return el;
    };
    const refigure = async () => {
      const next = await api('projectCosts', id);
      if (!next || next.ok === false || next.locked || tab !== 'pay' || !box.isConnected) return;
      c = next;
      live.forEach((set) => set());
    };
    const NONE = { total: 0, pct: 0, count: 0, days: 0, math: '', jobs: [], people: [] };
    const deptOf = (dn) => c.depts.find((d) => d.name === dn) || NONE;
    const jobOf = (dn, jn) => deptOf(dn).jobs.find((j) => j.name === jn) || NONE;
    const rowOf = (dn, jn, hid) => jobOf(dn, jn).people.find((x) => x.historyId === hid) || NONE;
    const placeOf = (pid) => c.places.find((x) => x.id === pid) || NONE;
    const pctOf = (v) => (c.total ? Math.round((v / c.total) * 100) : 0);
    const bar = (read) => {
      const fill = h('i', {});
      const set = () => {
        fill.style.width = Math.min(100, read()) + '%';
      };
      set();
      live.push(set);
      return h(
        'div',
        { class: 'pct' },
        h('span', {}, fill),
        fig(h('em', {}), () => read() + '%')
      );
    };
    const tree = h(
      'div',
      { class: 'tree card', style: { padding: 0 } },
      h(
        'div',
        { class: 'l3', style: { padding: '6px 10px', color: 'var(--mute)', fontSize: '11px', textTransform: 'uppercase' } },
        h('span', { class: 'nm' }, 'Department  ›  Job  ›  Person'),
        h('span', { style: { width: '160px' } }, '% of total cost'),
        h('span', { class: 'amt' }, 'Cost')
      )
    );
    for (const d of c.depts) {
      const dk = id + 'd' + d.name;
      tree.append(
        h(
          'div',
          {
            class: 'l1',
            onClick: () => {
              open.has(dk) ? open.delete(dk) : open.add(dk);
              draw();
            },
          },
          h('span', {}, open.has(dk) ? '▾' : '▸'),
          h(
            'span',
            { class: 'nm' },
            `${d.name}  `,
            fig(h('span', { class: 'hint' }), () => plural(deptOf(d.name).count, 'person', 'people'))
          ),
          bar(() => deptOf(d.name).pct),
          fig(h('span', { class: 'amt' }), () => money(deptOf(d.name).total))
        )
      );
      if (open.has(dk))
        for (const j of d.jobs) {
          const jk = dk + j.name;
          tree.append(
            h(
              'div',
              {
                class: 'l2',
                onClick: () => {
                  open.has(jk) ? open.delete(jk) : open.add(jk);
                  draw();
                },
              },
              h('span', {}, open.has(jk) ? '▾' : '▸'),
              h('span', { class: 'nm' }, j.name),
              bar(() => pctOf(jobOf(d.name, j.name).total)),
              fig(h('span', { class: 'amt' }), () => money(jobOf(d.name, j.name).total))
            )
          );
          if (open.has(jk))
            for (const x of j.people) {
              // The rate is editable here. Pay is a thing of the project far more often than a
              // thing of the person, so this is where it belongs.
              const rate = h('input', { class: 'payin', value: String(x.rate || ''), title: 'Rate for this person on this project' });
              bindKind(rate, 'money');
              const kind = h(
                'select',
                { class: 'paysel', title: 'How this is paid' },
                [
                  ['daily', '/day'],
                  ['hourly', '/hour'],
                  ['weekly', '/week'],
                  ['flat', 'flat'],
                ].map(([v, t]) => h('option', { value: v, selected: x.payType === v ? true : null }, t))
              );
              // Saved only when something actually changed: on leaving the box, on Enter in
              // it, or on picking how it is paid. The sums then follow in place.
              const was = { amount: Number(x.rate) || 0, type: x.payType || 'daily' };
              const save = debounce(async () => {
                const now = { amount: moneyVal(rate), type: kind.value };
                if (now.amount === was.amount && now.type === was.type) return;
                const r = await api('historyUpdate', x.historyId, {
                  pay: { type: now.type, amount: now.amount, kit: x.kit, food: x.food, dayLen: x.dayLen },
                });
                if (r && r.ok === false) return toast(r.error || 'That rate could not be saved.');
                was.amount = now.amount;
                was.type = now.type;
                refigure();
              }, 200);
              rate.addEventListener('blur', save);
              rate.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') save();
              });
              kind.addEventListener('change', save);
              const me = () => rowOf(d.name, j.name, x.historyId);
              tree.append(
                h(
                  'div',
                  { class: 'l3' },
                  h(
                    'span',
                    { class: 'nm' },
                    h('a', { onClick: () => go('person', x.personId) }, x.name),
                    fig(h('div', { class: 'mth' }), () => me().math)
                  ),
                  h(
                    'span',
                    { class: 'payedit' },
                    rate,
                    kind,
                    fig(h('span', { class: 'hint' }), () => plural(me().days, 'day'))
                  ),
                  bar(() => pctOf(me().total)),
                  fig(h('span', { class: 'amt' }), () => money(me().total))
                )
              );
            }
        }
    }
    if (c.places.length) {
      const lk = id + 'loc';
      tree.append(
        h(
          'div',
          {
            class: 'l1',
            onClick: () => {
              open.has(lk) ? open.delete(lk) : open.add(lk);
              draw();
            },
          },
          h('span', {}, open.has(lk) ? '▾' : '▸'),
          h('span', { class: 'nm' }, 'Locations'),
          bar(() => c.placePct),
          fig(h('span', { class: 'amt' }), () => money(c.locationTotal))
        )
      );
      if (open.has(lk))
        for (const x of c.places)
          tree.append(
            h(
              'div',
              { class: 'l3', style: { paddingLeft: '30px' } },
              h(
                'span',
                { class: 'nm' },
                h('a', { onClick: () => go('place', x.lid) }, x.name),
                x.payee ? h('span', { class: 'hint' }, `  ·  Pay to ${x.payee.name}`) : null,
                h('div', { class: 'mth' }, x.math)
              ),
              bar(() => pctOf(placeOf(x.id).total)),
              h('span', { class: 'amt' }, money(x.total))
            )
          );
    }
    return h(
      'div',
      {},
      h(
        'div',
        { class: 'sum' },
        h(
          'div',
          { class: 'box' },
          fig(h('b', {}), () => money(c.total)),
          h('span', {}, 'total cost')
        ),
        h(
          'div',
          { class: 'box' },
          fig(h('b', {}), () => money(c.peopleTotal)),
          h('span', {}, 'people')
        ),
        h('div', { class: 'box' }, h('b', {}, money(c.locationTotal)), h('span', {}, 'locations'))
      ),
      c.depts.length || c.places.length
        ? tree
        : h('div', { class: 'empty' }, 'Nothing to add up yet. Add people with pay rates, and locations with fees.'),
      h('div', { class: 'hint' }, 'Click a department or job to open it. This is an estimate from the rates and days you entered.')
    );
  }
  const tabs = h(
    'div',
    { class: 'tabs' },
    [
      ['days', 'Days'],
      ['people', 'People'],
      ['places', 'Locations'],
      ['pay', 'Pay'],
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
  const kind = h(
    'select',
    {
      onChange: async (e) => {
        const type = e.target.value;
        const r = await api('projectSave', { id, name: P.name, type });
        // The page has to know the new kind too. "Rename" saves the name together with the kind
        // the page holds, and used to put the old kind back over the one just picked.
        if (await need(r)) P.type = type;
        else e.target.value = P.type || '';
      },
    },
    // A kind that came from a file and is not one of the usual ones is listed too, so it shows.
    [...KINDS, ...(P.type && !KINDS.includes(P.type) ? [P.type] : [])].map((k) =>
      h('option', { value: k, selected: P.type === k ? true : null }, k || 'Kind not picked')
    )
  );
  const page = h(
    'div',
    { class: 'page' },
    h('a', { class: 'back', onClick: () => go('projects') }, '‹ Projects'),
    h(
      'div',
      { class: 'head' },
      h('div', { style: { flex: 1 } }, h('div', { class: 'eye' }, 'Project'), h('h2', {}, P.name)),
      h('div', { style: { width: '170px' } }, kind),
      h(
        'button',
        {
          class: 'ob2',
          title: 'Save the shoot days as a calendar file. Double click it to add them to Outlook, Google or Apple calendars.',
          onClick: async () => {
            const r = await api('projectIcs', id);
            if (r.cancelled) return;
            if (await need(r)) toast('Calendar file saved.', 6000, { label: 'Show', run: () => api('showFile', r.file) });
          },
        },
        'Add to calendar (.ics)'
      ),
      h(
        'button',
        {
          class: 'ob2',
          onClick: async () => {
            const n = await askBox('Rename project', 'Project name', P.name);
            if (n) {
              await api('projectSave', { id, name: n, type: P.type });
              go('project', id);
            }
          },
        },
        'Rename'
      ),
      h(
        'button',
        {
          class: 'ob2',
          title: 'Hide this project. You can restore it later.',
          onClick: async () => {
            await api('projectArchive', id, !P.archived);
            toast(P.archived ? 'Project is back.' : 'Archived. Find it under Archived on the Projects page.');
            go('projects');
          },
        },
        P.archived ? 'Restore' : 'Archive'
      ),
      h(
        'button',
        {
          class: 'trash',
          title: 'Delete project',
          onClick: async () => {
            if (
              await confirmBox(
                'Delete this project?',
                `${P.name} will be removed with its days, roles, pay, call sheets and credits. The people stay in your book. Right after, you can press Undo.`,
                'Delete for good', // the family's word for this button (delete-box picture 09)
                'Cancel',
                { danger: true }
              )
            ) {
              sayAs(`${P.name} is deleted.`);
              const r = await api('projectDelete', id);
              if (await need(r)) go('projects');
            }
          },
        },
        trashSvg()
      )
    ),
    tabs,
    box
  );
  draw();
  return page;
}

// ---- credits ----
// The cast-and-crew list. Create Credits shows it; the roll itself is designed on that page.
async function creditsTab(id) {
  const wrap = h('div', {});
  const body = h('div', {});
  async function draw() {
    body.replaceChildren(await imdbView());
  }
  const exp = (kind) =>
    h(
      'div',
      { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } },
      h('button', { class: 'ob2 sm', onClick: async () => copyText(await api('imdbText', id)) }, 'Copy as text'),
      ['txt', 'pdf', 'doc'].map((f) =>
        h(
          'button',
          {
            class: 'ob2 sm',
            onClick: async () => {
              const r = await api('saveCredits', id, kind, f);
              if (r.ok) toast('Saved.');
              else if (!r.cancelled) toast(r.error || 'Could not save.');
            },
          },
          { txt: 'Save as text', pdf: 'Save as PDF', doc: 'Save as Word file' }[f]
        )
      )
    );
  async function imdbView() {
    const g = await api('imdbList', id);
    // The counts that used to sit in a row of boxes above the list live in the top strip now.
    topStats([
      [g.people, g.people === 1 ? 'person listed' : 'people listed'],
      ...(g.left ? [[g.left, 'left out']] : []),
      ...(g.check ? [[g.check, g.check === 1 ? 'title to check' : 'titles to check']] : []),
      [g.groups.length, 'of ' + g.categories.length + ' groups used'],
    ]);
    const sel = (hid, cur, cats) =>
      h(
        'select',
        {
          style: { width: '190px', padding: '4px 6px', fontSize: '12px' },
          onChange: async (e) => {
            await api('creditSet', hid, { creditGroup: e.target.value });
            draw();
          },
        },
        cats.map((c) => h('option', { value: c, selected: c === cur ? true : null }, c))
      );

    // --- dragging ---------------------------------------------------------
    // Everything on this screen can be rearranged by the handle on its left: a person within a
    // department, a person into another department, or a whole department up or down the list.
    // The order is kept, so the roll and the saved lists come out the way you left them.
    let drag = null; // { kind: 'row' | 'group', ... }
    const clearMarks = () =>
      body.querySelectorAll('.dropup,.dropdn,.dropin').forEach((e) => e.classList.remove('dropup', 'dropdn', 'dropin'));

    // movedId: a person who came from another department. The move and the new order are one
    // change, so one Undo takes back the whole drag.
    async function commitRows(groupName, movedId) {
      const box = body.querySelector(`.cgrp[data-g="${cssq(groupName)}"]`);
      if (!box) return;
      const ids = [...box.querySelectorAll('.crow')].map((r) => r.dataset.hid);
      await api('creditsReorder', id, ids, movedId ? { id: movedId, group: groupName } : null);
    }
    async function commitGroups() {
      const names = [...body.querySelectorAll('.cgrp')].map((b) => b.dataset.g);
      const r = await api('creditsGroupOrder', id, names);
      if (r && r.ok === false) toast(r.error || 'Could not keep that order.');
    }

    function rowDrag(row, item, groupName) {
      const grab = h('span', { class: 'grab', title: 'Drag to move', draggable: 'true' }, gripSvg());
      grab.addEventListener('dragstart', (e) => {
        drag = { kind: 'row', hid: item.historyId, from: groupName };
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', item.historyId);
          e.dataTransfer.setDragImage(row, 16, 14);
        } catch (err) {}
        row.classList.add('dragging');
      });
      grab.addEventListener('dragend', () => {
        row.classList.remove('dragging');
        clearMarks();
        drag = null;
      });
      row.addEventListener('dragover', (e) => {
        if (!drag || drag.kind !== 'row') return;
        e.preventDefault();
        e.stopPropagation();
        clearMarks();
        const b = row.getBoundingClientRect();
        row.classList.add(e.clientY < b.top + b.height / 2 ? 'dropup' : 'dropdn');
      });
      row.addEventListener('drop', async (e) => {
        if (!drag || drag.kind !== 'row') return;
        e.preventDefault();
        e.stopPropagation();
        const moving = body.querySelector(`.crow[data-hid="${cssq(drag.hid)}"]`);
        clearMarks();
        if (!moving || moving === row) return;
        const b = row.getBoundingClientRect();
        row.parentNode.insertBefore(moving, e.clientY < b.top + b.height / 2 ? row : row.nextSibling);
        const to = row.closest('.cgrp').dataset.g;
        await commitRows(to, to !== drag.from ? drag.hid : null);
        draw();
      });
      return grab;
    }

    function groupDrag(box, name, head) {
      const grab = h('span', { class: 'grab', title: 'Drag to move this whole department', draggable: 'true' }, gripSvg());
      grab.addEventListener('dragstart', (e) => {
        drag = { kind: 'group', name };
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', name);
          e.dataTransfer.setDragImage(head, 16, 14);
        } catch (err) {}
        box.classList.add('dragging');
      });
      grab.addEventListener('dragend', () => {
        box.classList.remove('dragging');
        clearMarks();
        drag = null;
      });
      // A whole department dropped on another one changes places with it; a person dropped on a
      // department heading joins the end of it, which is how you move someone between departments
      // without aiming at a particular row.
      box.addEventListener('dragover', (e) => {
        if (!drag) return;
        e.preventDefault();
        clearMarks();
        if (drag.kind === 'group') {
          if (drag.name === name) return;
          const b = box.getBoundingClientRect();
          box.classList.add(e.clientY < b.top + b.height / 2 ? 'dropup' : 'dropdn');
        } else if (drag.from !== name) box.classList.add('dropin');
      });
      box.addEventListener('drop', async (e) => {
        if (!drag) return;
        e.preventDefault();
        clearMarks();
        if (drag.kind === 'group') {
          if (drag.name === name) return;
          const moving = body.querySelector(`.cgrp[data-g="${cssq(drag.name)}"]`);
          if (!moving) return;
          const b = box.getBoundingClientRect();
          box.parentNode.insertBefore(moving, e.clientY < b.top + b.height / 2 ? box : box.nextSibling);
          await commitGroups();
          draw();
          return;
        }
        if (drag.from === name) return;
        const moving = body.querySelector(`.crow[data-hid="${cssq(drag.hid)}"]`);
        if (!moving) return;
        box.append(moving);
        await commitRows(name, drag.hid);
        draw();
      });
      return grab;
    }

    const groupBoxes = g.groups.map((grp) => {
      const box = h('div', { class: 'cgrp', 'data-g': grp.name });
      // One person is in no particular order, so saying so is just noise.
      const note = grp.items.length < 2 ? '' : grp.manual ? '  in your order' : grp.ordered ? '  in billing order' : '  A to Z';
      const head = h('h4', {}, grp.name, h('span', { class: 'hint', style: { textTransform: 'none', letterSpacing: 0 } }, note));
      head.prepend(groupDrag(box, grp.name, head));
      box.append(head);
      for (const i of grp.items) {
        const row = h(
          'div',
          { class: 'crow' + (i.check ? ' chk' : ''), 'data-hid': i.historyId },
          h(
            'label',
            { class: 'cb', title: 'Include in final credits' },
            h('input', {
              type: 'checkbox',
              checked: i.include ? true : null,
              onChange: async (e) => {
                await api('creditSet', i.historyId, { include: e.target.checked });
                draw();
              },
            }),
            'Include in final credits'
          ),
          h('b', { class: 'nm' }, i.name),
          grp.name === 'Cast' || grp.name === 'Self'
            ? h('input', {
                placeholder: 'Character',
                value: i.character,
                onChange: (e) => api('creditSet', i.historyId, { character: e.target.value }),
              })
            : h('input', {
                placeholder: 'Job title in credits',
                value: i.title,
                onChange: (e) => api('creditSet', i.historyId, { creditTitle: e.target.value }),
              }),
          sel(i.historyId, grp.name, g.categories)
        );
        row.prepend(rowDrag(row, i, grp.name));
        box.append(row);
      }
      return box;
    });

    return h(
      'div',
      {},
      h(
        'div',
        { class: 'hint', style: { marginBottom: '10px' } },
        'This list follows the order and wording IMDb uses. Job titles are written in lowercase. A row with an amber bar is a guess \u2014 pick the right group for it.'
      ),
      h(
        'div',
        { class: 'note', style: { marginBottom: '10px' } },
        'Drag the handle on the left to move someone up or down, or onto another department to move them across. The handle next to a department name moves the whole department.'
      ),
      exp('imdb'),
      g.groups.length ? groupBoxes : h('div', { class: 'empty' }, 'Add people to this project first.')
    );
  }

  wrap.append(body);
  await draw();
  return wrap;
}
