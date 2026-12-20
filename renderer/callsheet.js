// Create Call Sheet: pick the project and the day, fill in the tabs, watch the paper change.
const CS_TIMES = [
  ['crew_call', 'Crew call'],
  ['shoot_call', 'Shooting call'],
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['second_meal', 'Second meal'],
  ['first_shot', 'First shot'],
  ['wrap', 'Estimated wrap'],
  ['out', 'Out of location'],
];
// Scenes sits after Cast and Crew because a scene is built out of them: by the time you
// get here the people and the places are already on the sheet, so a scene is picked from
// what is there rather than typed again.
const CS_TABS = [
  ['times', 'Call Times'],
  ['locs', 'Locations'],
  ['cast', 'Cast'],
  ['crew', 'Crew'],
  ['scenes', 'Scenes'],
  ['notes', 'Notes'],
];
const isoOf = (d) => isoDate(d); // extras2.js, loaded before this file
// On screen only (the call sheet itself writes its date with the year, in src/callsheet.js).
const niceDay = (iso) => fdate(iso);
const is24 = () => localStorage.getItem('time_fmt') === '24';
const fmtT = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v || '');
  if (!m) return v || '';
  if (is24()) return m[1].padStart(2, '0') + ':' + m[2];
  const hh = +m[1];
  return (hh % 12 || 12) + ':' + m[2] + ' ' + (hh >= 12 ? 'PM' : 'AM');
};
const parseT = (t) => {
  // "noon" and "midnight" are times too
  const word = `${t || ''}`.trim().toLowerCase();
  if (word === 'noon' || word === '12 noon') return '12:00';
  if (word === 'midnight' || word === '12 midnight') return '00:00';
  const m = /^\s*(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?m?\.?\s*$/i.exec(t || '');
  if (!m) return null;
  let hh = +m[1];
  const mm = +(m[2] || 0);
  if (mm > 59 || hh > 24) return null;
  if (m[3]) {
    if (hh > 12 || hh < 1) return null;
    hh = (hh % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  } else if (hh === 24) hh = 0;
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
};
const seg = (opts, cur, on) =>
  h(
    'div',
    { class: 'seg' },
    opts.map(([k, t]) => h('button', { class: k === cur ? 'on' : '', onClick: () => on(k) }, t))
  );

async function pageMakeSheet(pidArg) {
  const list = await api('projectsAll', {});
  // Opened for one project in particular (from Home): that becomes the one the page is on.
  if (pidArg && list.some((p) => String(p.id) === String(pidArg))) rememberProject('mkcs', pidArg);
  const proj = lastProject('mkcs', list);
  const page = h('div', { class: 'page cs' });
  if (!proj) {
    page.append(
      h('div', { class: 'mkhead' }, h('h2', {}, 'Call sheet')),
      h(
        'div',
        { class: 'empty big' },
        h('h3', {}, 'No projects yet'),
        h('p', {}, 'Make a project first. Then come back here.'),
        h('button', { class: 'go', onClick: () => go('projects') }, 'Go to Projects')
      )
    );
    return page;
  }
  let people = (await api('peopleAll', {})) || [];
  const locs = (await api('locationsAll', {})) || [];
  // A half-written value here used to throw before the screen was built, leaving the
  // call sheet permanently blank with nothing said, and no way back without clearing
  // the browser store. Fall back to the defaults instead, as every other screen does.
  const CS_DEFAULTS = { page: 'letter', layout: 'classic' };
  const savedOpts = (() => {
    try {
      const o = JSON.parse(localStorage.getItem('cs_opts'));
      return { ...CS_DEFAULTS, ...(o && typeof o === 'object' && !Array.isArray(o) ? o : {}) };
    } catch {
      return { ...CS_DEFAULTS };
    }
  })();
  const S = { tab: 'times', days: await api('csDays', proj.id), opts: savedOpts, zoom: 0 };
  const stored = localStorage.getItem('cs_date_' + proj.id);
  S.date = stored || (S.days.find((d) => !d.made) || S.days[0] || { date: isoOf(new Date()) }).date;
  S.data = await api('csGet', proj.id, S.date);
  // allow-same-origin so this page can measure and zoom the paper; no scripts, forms or pop-ups in it.
  const frame = h('iframe', { class: 'sheetframe', sandbox: 'allow-same-origin' });
  const pager = h('span', { class: 'hint' });
  let timer = null;
  // What this sheet amounts to, in the top strip: who is called, who has no time yet.
  const pubCS = () => {
    const d = S.data || {};
    const all = [...(d.crew || []), ...(d.cast || [])];
    const named = (r) => (r.name || `${r.first || ''} ${r.last || ''}`).trim();
    const noTime = all.filter((r) => named(r) && !String(r.call || '').trim()).length;
    const sc = (d.scenes || []).length,
      lo = (d.locations || []).length;
    topStats([
      [(d.crew || []).length, 'crew'],
      [(d.cast || []).length, 'cast'],
      ...(noTime ? [[noTime, 'with no call time']] : []),
      ...(sc ? [[sc, sc === 1 ? 'scene' : 'scenes']] : []),
      ...(lo ? [[lo, lo === 1 ? 'location' : 'locations']] : []),
    ]);
  };
  // The paper is redrawn a moment after typing stops rather than on every letter, and it stays
  // where it was scrolled to: reloading the frame used to jump back to the top each time.
  let prevTimer = null,
    keepY = 0;
  const prev = (top) => {
    pubCS();
    try {
      keepY = top || !frame.contentWindow ? 0 : frame.contentWindow.scrollY;
    } catch (_) {
      keepY = 0;
    }
    return api('csHtml', proj.id, S.date, S.data, { ...S.opts, time24: is24() }).then((html) => {
      frame.srcdoc = html;
    });
  };
  const prevSoon = () => {
    pubCS();
    clearTimeout(prevTimer);
    prevTimer = setTimeout(() => prev(), 200);
  };
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      timer = null;
      await api('csSave', proj.id, S.date, S.data);
      S.days = await api('csDays', proj.id);
    }, 500);
    prevSoon();
  };
  const pgInfo = () => {
    try {
      const doc = frame.contentDocument;
      const p = doc.querySelector('.paper');
      if (!p) return;
      const ph = parseFloat(doc.defaultView.getComputedStyle(p).minHeight) || p.offsetHeight;
      const n = Math.max(1, Math.ceil((p.offsetHeight - 4) / ph));
      S.pages = n;
      pager.textContent = `Page ${S.cur || 1} of ${n}`;
    } catch (_) {
      /* wait */
    }
  };
  frame.addEventListener('load', () => {
    frame.style.height = '100%';
    fit();
    pgInfo();
    try {
      frame.contentWindow.scrollTo(0, keepY);
    } catch (_) {
      /* frame gone */
    }
  });
  const fit = () => {
    try {
      const doc = frame.contentDocument;
      const p = doc.querySelector('.paper');
      if (!p) return;
      const wrapW = frame.parentElement.clientWidth - 24;
      const z = S.zoom || Math.min(1.2, wrapW / p.offsetWidth);
      doc.body.style.zoom = z;
    } catch (_) {
      /* wait */
    }
  };
  // The paper is fitted again whenever the room for it changes: the window, or the bar between
  // the two halves. It was fitted only when it was drawn, so it stayed at the old size.
  const roomWatch = new ResizeObserver(() => {
    if (!frame.isConnected) return;
    fit();
    pgInfo();
  });
  setTimeout(() => frame.parentElement && roomWatch.observe(frame.parentElement), 0);
  const go2 = (d) => {
    S.cur = Math.max(1, Math.min(S.pages || 1, (S.cur || 1) + d));
    const doc = frame.contentDocument;
    const p = doc.querySelector('.paper');
    const ph = parseFloat(doc.defaultView.getComputedStyle(p).minHeight) || p.offsetHeight;
    frame.contentWindow.scrollTo(0, (S.cur - 1) * ph * (parseFloat(doc.body.style.zoom) || 1));
    pgInfo();
  };
  const zoom = (f) => {
    const doc = frame.contentDocument;
    const cur = parseFloat(doc.body.style.zoom) || 1;
    S.zoom = f === 0 ? 0 : Math.max(0.3, Math.min(2, cur * f));
    fit();
  };

  // A time box holds a time only while the whole of what is typed reads as one. It used to keep
  // the last thing it could read: "25:99" left the "2" behind, and the paper printed 2:00 AM.
  const timeBox = (obj, k) => {
    const why = h('em', { class: 'twhy' });
    return h('input', {
      type: 'text',
      value: fmtT(obj[k]),
      placeholder: is24() ? '18:30' : '6:30 PM',
      title: 'Type a time like 6:30 pm or 18:30',
      onInput: (e) => {
        const v = parseT(e.target.value) || '';
        const bad = !!e.target.value.trim() && !v;
        e.target.classList.toggle('bad', bad);
        if (!bad) why.remove();
        if (v !== (obj[k] || '')) {
          obj[k] = v;
          changed();
        }
      },
      onBlur: (e) => {
        if (obj[k]) e.target.value = fmtT(obj[k]);
        else if (e.target.value.trim()) {
          // Not a time. The words stay so they can be put right, nothing is printed, and it says why.
          why.textContent = `Not a time Komanda can read. Type it like ${is24() ? '18:30' : '6:30 pm'}.`;
          e.target.after(why);
        }
      },
    });
  };
  const input = (obj, k, ph, type = 'text', extra = {}) =>
    h('input', {
      type,
      value: obj[k] || '',
      placeholder: ph || '',
      ...extra,
      onInput: (e) => {
        obj[k] = e.target.value;
        changed();
      },
    });
  const field = (label, ...kids) => h('label', { class: 'fld' }, h('span', {}, label), ...kids);
  // A column may name a picker. 'one' offers a list but still takes anything typed;
  // 'many' opens a tick box and writes back a comma list. Both are fed from what is
  // already on the sheet, so a scene cannot name a person who was never called.
  const rows = (arr, cols, blank, addLabel, after) => {
    const box = h('div', { class: 'rows' });
    const cell = (r, c, draw) => {
      // A column is [key, label, width, picker, list id]. A picker is an object, { one } or
      // { many }; a plain word in that place ('text', 'time') is only a note about the column.
      const [k, label, w, p4, listId] = c;
      const pick = p4 && typeof p4 === 'object' ? p4 : null;
      const inp = h('input', {
        value: r[k] || '',
        placeholder: label,
        'data-col': k, // so the style sheet can give a small box room for its hint word
        style: { width: w },
        onInput: (e) => {
          r[k] = e.target.value;
          if (after) after(r, k, draw);
          changed();
        },
      });
      if (typeof listId === 'string') inp.setAttribute('list', listId);
      if (!pick) return inp;
      if (pick.one) {
        const id = 'dl-' + k + '-' + Math.random().toString(36).slice(2, 8);
        inp.setAttribute('list', id);
        return h('span', { class: 'pickwrap', style: { width: w } }, inp, dl(id, pick.one()));
      }
      const btn = h(
        'button',
        {
          class: 'pickbtn',
          type: 'button',
          title: 'Pick from who is on this sheet',
          onClick: () =>
            tickPick(
              pick.many(),
              String(r[k] || '')
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean),
              (chosen) => {
                r[k] = chosen.join(', ');
                inp.value = r[k];
                changed();
              }
            ),
        },
        '\u2630'
      );
      return h('span', { class: 'pickwrap', style: { width: w } }, inp, btn);
    };
    const draw = () => {
      box.replaceChildren(
        ...arr.map((r, i) =>
          h(
            'div',
            {
              class: 'rrow',
              onContextmenu: (e) => {
                e.preventDefault();
                menu({ getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY, top: e.clientY, width: 0 }) }, [
                  {
                    label: 'Remove this row',
                    run: () => {
                      arr.splice(i, 1);
                      draw();
                      changed();
                    },
                  },
                ]);
              },
            },
            ...cols.map((c) => cell(r, c, draw)),
            h(
              'button',
              {
                class: 'x',
                title: 'Remove',
                onClick: () => {
                  arr.splice(i, 1);
                  draw();
                  changed();
                },
              },
              '\u00d7'
            )
          )
        ),
        h(
          'button',
          {
            class: 'ob2 sm',
            onClick: () => {
              arr.push(blank());
              draw();
              changed();
            },
          },
          '+ ' + addLabel
        )
      );
    };
    draw();
    return box;
  };

  // Tick who is in the scene. Everyone already called is listed; anything typed by hand
  // that is not on the sheet is kept at the top so it is not quietly dropped.
  function tickPick(options, current, done) {
    let close;
    const chosen = new Set(current);
    const extra = current.filter((x) => !options.includes(x));
    const list = h('div', { class: 'mlist' });
    const draw = () =>
      setKids(
        list,
        ...[...extra, ...options].map((name) =>
          h(
            'label',
            { class: 'mrow' },
            h('input', {
              type: 'checkbox',
              checked: chosen.has(name) ? true : null,
              onChange: (e) => {
                if (e.target.checked) chosen.add(name);
                else chosen.delete(name);
              },
            }),
            h('b', {}, name),
            extra.includes(name) ? h('span', { class: 'hint' }, 'not on this sheet') : null
          )
        )
      );
    draw();
    close = modal(
      'Who is in this scene?',
      h(
        'div',
        {},
        options.length ? null : h('div', { class: 'hint' }, 'Nobody is on the Cast tab yet. Add them there and they show up here.'),
        list,
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: () => {
                close();
                done([...extra, ...options].filter((n) => chosen.has(n)));
              },
            },
            'Use these'
          ),
          h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
        )
      )
    );
  }

  const panes = {
    times: () =>
      h(
        'div',
        {},
        h(
          'div',
          { class: 'tgrid' },
          CS_TIMES.map(([k, l]) => field(l, timeBox(S.data.times, k)))
        ),
        h(
          'div',
          {
            class: 'filled',
            // typing a hospital takes the line about the missing one away
            onInput: (e) => {
              const line = e.currentTarget.querySelector('.erwhy');
              if (line && S.data.auto.er) line.remove();
            },
          },
          h('b', {}, 'Filled in for you'),
          helpDot(
            'Filled in for you',
            'Sunrise, sunset, weather and the nearest hospital come from the shoot location and the date. Call the hospital to check it has an ER before you print. The first time a location is on the sheet, and whenever you press the button, the address and date go to map and weather sites on the internet.'
          ),
          h(
            'div',
            { class: 'tgrid' },
            [
              ['sunrise', 'Sunrise'],
              ['sunset', 'Sunset'],
            ].map(([k, l]) => field(l, timeBox(S.data.auto, k))),
            [
              ['weather', 'Weather'],
              ['er', 'Nearest hospital'],
            ].map(([k, l]) => field(l, input(S.data.auto, k, 'Type it, or fill it for me')))
          ),
          // said for as long as the hospital box is empty after a look-up that came back without one
          S.noEr && !S.data.auto.er ? h('div', { class: 'hint erwhy' }, NO_ER) : null,
          fillButton('Fill these in for me')
        )
      ),
    locs: () =>
      h(
        'div',
        {},
        h('div', { class: 'hint' }, 'Pick from your Locations list, or type a new one.'),
        dl(
          'dlloc',
          locs.map((l) => l.name)
        ),
        rows(
          S.data.locations,
          [
            ['name', 'Location', '46%', 'text', 'dlloc'],
            ['address', 'Address', '46%'],
            ['parking', 'Parking', '46%'],
            ['notes', 'Notes', '46%'],
          ],
          () => ({ name: '', address: '', parking: '', notes: '' }),
          'Add a location',
          (r, k, draw) => {
            if (k === 'name') {
              const l = locs.find((x) => x.name === r.name);
              if (l && !r.address) {
                r.address = [l.address, l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
                draw();
              }
            }
          }
        ),
        field(
          'Safety notes',
          h(
            'textarea',
            {
              rows: 4,
              placeholder: 'Nearest hospital, fire, stunts, anything people must know.',
              onInput: (e) => {
                S.data.safety = e.target.value;
                changed();
              },
            },
            S.data.safety || ''
          )
        )
      ),
    scenes: () => {
      const named = (r) => (r.name || `${r.first || ''} ${r.mi ? r.mi + ' ' : ''}${r.last || ''}`).replace(/\s+/g, ' ').trim();
      const castOnSheet = () => (S.data.cast || []).map(named).filter(Boolean);
      const locsOnSheet = () => (S.data.locations || []).map((l) => l.name || l.address).filter(Boolean);
      return h(
        'div',
        {},
        h(
          'div',
          { class: 'hint', style: { marginBottom: '10px' } },
          'Cast and location come from the Cast and Locations tabs. Press the button in a box to pick from them.'
        ),
        rows(
          S.data.scenes,
          [
            ['scene', 'Scene', '12%'],
            ['set', 'Set', '42%'],
            ['dn', 'D/N', '10%'],
            ['pages', 'Pages', '14%'],
            ['cast', 'Cast', '46%', { many: castOnSheet }],
            ['location', 'Location', '40%', { one: locsOnSheet }],
          ],
          () => ({ scene: '', set: '', dn: 'D', pages: '', cast: '', location: locsOnSheet()[0] || '' }),
          'Add a scene'
        )
      );
    },
    cast: () =>
      h(
        'div',
        {},
        dl(
          'dlpeople',
          people.map((p) => p.name)
        ),
        addPersonBtn('cast'),
        rows(
          S.data.cast,
          [
            ['pick', 'Pick from People', '96%', 'text', 'dlpeople'],
            ['first', 'First name', '40%'],
            ['mi', 'MI', '12%'],
            ['last', 'Last name', '40%'],
            ['character', 'Character', '46%'],
            ['status', 'Status (W, SW, SWF)', '26%'],
            ['call', 'Call', '30%', 'time'],
            ['phone', 'Phone', '46%'],
          ],
          () => ({ first: '', mi: '', last: '', character: '', status: 'W', call: '', phone: '' }),
          'Add a person',
          fillPerson
        )
      ),
    crew: () =>
      h(
        'div',
        {},
        dl(
          'dlpeople',
          people.map((p) => p.name)
        ),
        addPersonBtn('crew'),
        rows(
          S.data.crew,
          [
            ['pick', 'Pick from People', '96%', 'text', 'dlpeople'],
            ['first', 'First name', '40%'],
            ['mi', 'MI', '12%'],
            ['last', 'Last name', '40%'],
            ['position', 'Job', '46%'],
            ['dept', 'Department', '46%'],
            ['call', 'Call', '30%', 'time'],
            ['phone', 'Phone', '46%'],
          ],
          () => ({ first: '', mi: '', last: '', position: '', dept: '', call: '', phone: '' }),
          'Add a person',
          fillPerson
        )
      ),
    notes: () =>
      h(
        'div',
        {},
        field(
          'Notes for everyone',
          h(
            'textarea',
            {
              rows: 12,
              placeholder: 'Lunch, parking, weather plans, reminders.',
              onInput: (e) => {
                S.data.notes = e.target.value;
                changed();
              },
            },
            S.data.notes || ''
          )
        )
      ),
  };
  function fillPerson(r, k, draw) {
    if (k !== 'pick') return;
    const p = people.find((x) => x.name === r.pick);
    if (!p) return;
    Object.assign(r, { first: p.first || '', mi: p.mi || '', last: p.last || '', phone: r.phone || p.phone || '', pick: '' });
    if (!p.first && !p.last) {
      const t = p.name.split(' ');
      r.first = t[0];
      r.last = t.slice(1).join(' ');
    }
    if ('position' in r && !r.position) {
      const j = (p.jobs || [])[0];
      if (j) {
        r.position = j.position || '';
        r.dept = r.dept || j.dept || '';
      }
    }
    draw();
  }
  // Shared by the Call Times panel and the Locations tab. S.filling drives the "Looking this
  // up..." state so the button is not silent for the ten seconds the three services can take.
  // Does the day on screen already have a saved call sheet?
  const sheetSaved = () => !!(S.days.find((d) => d.date === S.date) || {}).made;
  const NO_ER = 'The nearest hospital did not come back. Press the button again in a minute, or type it in.';
  async function fillAuto({ quiet = false } = {}) {
    if (S.filling) return;
    S.filling = true;
    drawLeft();
    const day = S.date,
      data = S.data;
    try {
      const r = await api('csLookup', proj.id, day, data);
      // The day was changed while the answer was on its way. It belongs to the other day.
      if (S.date !== day || S.data !== data) return;
      if (r && r.ok) {
        // Asked for with the button, the answer replaces what is there. Coming by itself it only
        // fills empty boxes, so nothing typed, and no hospital copied from another day, is lost.
        for (const [k, v] of Object.entries(r.auto)) if (!quiet || !data.auto[k]) data.auto[k] = v;
        S.noEr = !data.auto.er;
        // An answer that came by itself is not a change made by the user. On a day with no sheet
        // yet it is shown and not saved: saving it made a call sheet of every day that was only
        // looked at, and Home counted them. It is saved with the first real change.
        if (!quiet || sheetSaved()) changed();
        else prevSoon();
        if (!quiet) toast('Filled in from the location.' + (S.noEr ? ' ' + NO_ER : ''), S.noEr ? 9000 : undefined);
      } else if (!quiet) toast((r && r.error) || 'Could not look that up. Check your internet.');
      S.autoTried = true;
    } finally {
      S.filling = false;
      drawLeft();
    }
  }
  // Once a location with an address is on the sheet, fetch quietly, once for each day opened.
  // Only empty boxes are filled, and a failure stays silent.
  function maybeAutoFill() {
    if (S.filling || S.autoTried) return;
    const a = S.data.auto || {};
    // Sun and weather belong to the day. If any of them is there, the day has been looked up or
    // filled in by hand. A hospital alone does not count: a sheet copied from another day brings
    // its hospital along and still needs its own sun and weather.
    if (a.sunrise || a.sunset || a.weather) {
      S.autoTried = true;
      return;
    }
    if (!(S.data.locations || []).some((l) => (l.address || '').trim() || (l.name || '').trim())) return;
    S.autoTried = true;
    fillAuto({ quiet: true });
  }
  const fillButton = (label) =>
    h(
      'button',
      { class: 'ob2 sm', disabled: S.filling ? true : null, onClick: () => fillAuto() },
      S.filling ? 'Looking this up...' : label
    );

  // Add somebody without leaving the call sheet. They go into People, onto this project and
  // onto this sheet in one go, which is what you actually want when you spot a gap at 11pm.
  function addPersonHere(kind) {
    const f = { first: '', mi: '', last: '', position: '', dept: kind === 'cast' ? 'Cast' : '', phone: '', character: '', call: '' };
    const bind = (k) => h('input', { value: f[k], onInput: (e) => (f[k] = e.target.value) });
    const first = bind('first'),
      last = bind('last'),
      job = bind('position'),
      phone = bind('phone'),
      ch = bind('character');
    const dept = h('input', { value: f.dept, list: 'dldept', placeholder: 'Department', onInput: (e) => (f.dept = e.target.value) });
    const body = h(
      'div',
      {},
      dl('dldept', DEPTS),
      h('div', { class: 'tgrid' }, field('First name', first), field('Last name', last)),
      kind === 'cast' ? field('Character', ch) : h('div', { class: 'tgrid' }, field('Job', job), field('Department', dept)),
      field('Phone', phone),
      h('div', { class: 'hint' }, 'They are added to your People list, put on this project, and added to this call sheet.'),
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'go', onClick: save }, 'Add them'),
        h('a', { class: 'lnk', onClick: () => closeTopModal() }, 'Cancel')
      )
    );
    async function save() {
      if (!f.first.trim() && !f.last.trim()) return toast('Give them a name first.');
      const dpt = kind === 'cast' ? 'Cast' : f.dept.trim() || 'Other';
      const pos = kind === 'cast' ? 'Actor' : f.position.trim() || 'Crew';
      const r = await api('personSave', {
        first: f.first.trim(),
        mi: f.mi.trim(),
        last: f.last.trim(),
        phone: f.phone.trim(),
        jobs: [{ dept: dpt, position: pos }],
      });
      if (!r || !r.id) return toast((r && r.error) || 'Could not add them.');
      await api('historyAddMany', { personId: r.id, productionIds: [proj.id], jobs: [{ dept: dpt, position: pos }] });
      if (kind === 'cast')
        S.data.cast.push({
          first: f.first.trim(),
          mi: f.mi.trim(),
          last: f.last.trim(),
          character: f.character.trim(),
          status: 'W',
          call: '',
          phone: f.phone.trim(),
        });
      else
        S.data.crew.push({
          dept: dpt,
          position: pos,
          first: f.first.trim(),
          mi: f.mi.trim(),
          last: f.last.trim(),
          call: '',
          phone: f.phone.trim(),
        });
      S.data.newPeople = (S.data.newPeople || []).filter((x) => x.last !== f.last.trim() || x.first !== f.first.trim());
      await api('csSave', proj.id, S.date, S.data);
      people = (await api('peopleAll', {})) || [];
      closeTopModal();
      drawLeft();
      prev();
      toast('Added.');
    }
    modal(kind === 'cast' ? 'Add a cast member' : 'Add a crew member', body);
  }
  const addPersonBtn = (kind) =>
    h(
      'div',
      { class: 'btns', style: { marginTop: '8px' } },
      h('button', { class: 'ob2 sm', onClick: () => addPersonHere(kind) }, kind === 'cast' ? '+ New cast member' : '+ New crew member'),
      h('span', { class: 'hint' }, 'Adds them to People and to this project too.')
    );

  const left = h('div', { class: 'csleft' });
  const right = h('div', { class: 'csright' });
  // Anyone put on the project after this sheet was saved. The sheet keeps what you typed, so
  // they are offered rather than merged in behind your back.
  // Someone with two jobs on the project is one person in the count.
  const headCount = (list) => new Set((list || []).map((p) => `${p.first || ''} ${p.last || ''}`.trim().toLowerCase())).size;
  const addNewPeople = async () => {
    for (const p of S.data.newPeople || []) {
      const { cast, ...row } = p;
      if (cast)
        S.data.cast.push({
          first: row.first,
          mi: row.mi,
          last: row.last,
          character: row.character,
          call: '',
          status: 'W',
          phone: row.phone,
        });
      else
        S.data.crew.push({
          dept: row.dept,
          position: row.position,
          first: row.first,
          mi: row.mi,
          last: row.last,
          call: '',
          phone: row.phone,
        });
    }
    const n = headCount(S.data.newPeople);
    S.data.newPeople = [];
    await api('csSave', proj.id, S.date, S.data);
    S.data = await api('csGet', proj.id, S.date);
    drawLeft();
    prev();
    toast(`Added ${plural(n, 'person', 'people')} to this call sheet.`);
  };
  const newBanner = () => {
    const list = S.data.newPeople || [];
    if (!list.length) return null;
    return h(
      'div',
      { class: 'filled', style: { borderColor: 'var(--accent)', margin: '0 0 10px' } },
      h('b', {}, plural(headCount(list), 'person', 'people') + ' added to this project since this sheet was saved'),
      h(
        'div',
        { class: 'hint' },
        list.map((p) => [p.first, p.last].filter(Boolean).join(' ') + (p.position ? ' (' + p.position + ')' : '')).join(', ')
      ),
      h(
        'div',
        { class: 'btns', style: { marginTop: '8px' } },
        h('button', { class: 'go sm', onClick: addNewPeople }, 'Add them'),
        h(
          'a',
          {
            class: 'lnk',
            onClick: () => {
              S.data.newPeople = [];
              drawLeft();
            },
          },
          'Not now'
        )
      )
    );
  };
  const drawLeft = () => {
    setTimeout(maybeAutoFill, 0);
    left.replaceChildren(
      h(
        'div',
        { class: 'tabs' },
        CS_TABS.map(([k, t]) =>
          h(
            'button',
            {
              class: 'tab' + (k === S.tab ? ' on' : ''),
              onClick: () => {
                S.tab = k;
                drawLeft();
              },
            },
            t
          )
        )
      ),
      h('div', { class: 'csbody' }, newBanner(), panes[S.tab]())
    );
  };
  right.append(
    h(
      'div',
      { class: 'pvbar' },
      h('button', { class: 'ob2 sm', title: 'Previous page', onClick: () => go2(-1) }, '\u2039'),
      pager,
      h('button', { class: 'ob2 sm', title: 'Next page', onClick: () => go2(1) }, '\u203a'),
      h('span', { class: 'sp' }),
      h('button', { class: 'ob2 sm', title: 'Zoom out', onClick: () => zoom(1 / 1.15) }, '\u2212'),
      h('button', { class: 'ob2 sm', onClick: () => zoom(0) }, 'Fit'),
      h('button', { class: 'ob2 sm', title: 'Zoom in', onClick: () => zoom(1.15) }, '+')
    ),
    h('div', { class: 'pvwrap' }, frame)
  );

  const reload = async (date) => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
      await api('csSave', proj.id, S.date, S.data);
    }
    S.date = date;
    localStorage.setItem('cs_date_' + proj.id, date);
    S.data = await api('csGet', proj.id, date);
    S.cur = 1;
    // Each day gets its own look-up. It ran once for each visit to the page, so a day copied
    // from another one waited for the button.
    S.autoTried = false;
    S.noEr = false;
    drawLeft();
    prev(true);
    drawHead();
  };
  const dayBtn = () =>
    bigPicker({ label: 'Day \u00b7 click to change', value: niceDay(S.date), min: 190, onClick: (e) => calendar(e.currentTarget) });
  function calendar(anchor) {
    document.querySelectorAll('.pdd').forEach((m) => m.remove());
    const [y0, m0] = S.date.split('-').map(Number);
    let y = y0,
      mo = m0 - 1;
    const r = anchor.getBoundingClientRect();
    const pop = h('div', {
      class: 'pdd cal',
      style: { left: Math.min(r.left, innerWidth - 340) + 'px', top: r.bottom + 6 + 'px', width: '320px' },
    });
    document.body.append(pop);
    const draw = () => {
      const first = new Date(y, mo, 1);
      const n = new Date(y, mo + 1, 0).getDate();
      const by = Object.fromEntries(S.days.map((d) => [d.date, d]));
      const cells = [];
      for (let i = 0; i < first.getDay(); i++) cells.push(h('i'));
      for (let d = 1; d <= n; d++) {
        const iso = isoOf(new Date(y, mo, d));
        const x = by[iso];
        cells.push(
          h(
            'button',
            {
              class: 'cd' + (x ? ' shoot' : '') + (x && x.made ? ' made' : '') + (iso === S.date ? ' sel' : ''),
              title: x ? `Day ${x.n}${x.made ? ' \u00b7 made' : ''}` : 'Click to make a call sheet for this day',
              onClick: () => {
                pop.remove();
                reload(iso);
              },
            },
            String(d),
            x ? h('small', {}, 'Day ' + x.n) : null
          )
        );
      }
      pop.replaceChildren(
        h(
          'div',
          { class: 'calhead' },
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: () => {
                mo--;
                if (mo < 0) {
                  mo = 11;
                  y--;
                }
                draw();
              },
            },
            '\u2039'
          ),
          h('b', {}, new Date(y, mo, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })),
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: () => {
                mo++;
                if (mo > 11) {
                  mo = 0;
                  y++;
                }
                draw();
              },
            },
            '\u203a'
          )
        ),
        h('div', { class: 'calgrid' }, ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((t) => h('span', { class: 'dow' }, t)), ...cells),
        h(
          'div',
          { class: 'hint', style: { padding: '6px 4px' } },
          'Red days have a call sheet. Outlined days are shoot days. Any day works. Click one to make its call sheet.'
        ),
        h(
          'label',
          { class: 'rc', style: { padding: '0 4px 4px' } },
          h('small', {}, 'Or type a date'),
          h('input', {
            type: 'date',
            value: S.date,
            onChange: (e) => {
              if (/^\d{4}-\d\d-\d\d$/.test(e.target.value)) {
                pop.remove();
                reload(e.target.value);
              }
            },
          })
        )
      );
    };
    draw();
    document.addEventListener('keydown', function k(e) {
      if (e.key === 'Escape') {
        pop.remove();
        document.removeEventListener('keydown', k);
      } else if (!pop.isConnected) document.removeEventListener('keydown', k);
    });
    setTimeout(
      () =>
        document.addEventListener('mousedown', function f(e) {
          if (!pop.contains(e.target)) {
            pop.remove();
            document.removeEventListener('mousedown', f);
          }
        }),
      0
    );
  }
  const head = h('div', {});
  const optrow = h('div', { class: 'optrow' });
  const setOpts = (k, v) => {
    S.opts[k] = v;
    S.cur = 1;
    localStorage.setItem('cs_opts', JSON.stringify(S.opts));
    drawOpts();
    prev(true);
  };
  const saveAs = async (fmt) => {
    await api('csSave', proj.id, S.date, S.data);
    const r = await api('csExport', proj.id, S.date, S.data, { ...S.opts, time24: is24() }, fmt);
    if (r && r.ok) toast('Saved.');
    else if (r && !r.cancelled) toast(r.error || 'Could not save.');
  };
  const copyDay = async () => {
    const free = S.days.filter((d) => !d.made && d.date !== S.date);
    if (!free.length) return toast('Add another shoot day on the Project first.');
    dropList(
      copyBtn,
      free.map((d) => ({
        title: niceDay(d.date),
        sub: 'Day ' + d.n,
        run: async () => {
          await api('csCopy', proj.id, S.date, d.date);
          S.days = await api('csDays', proj.id);
          toast('Copied to ' + niceDay(d.date));
          reload(d.date);
        },
      }))
    );
  };
  const copyBtn = h('button', { class: 'ob2', onClick: copyDay }, 'Copy to a new day');
  const drawOpts = () =>
    optrow.replaceChildren(
      h('span', { class: 'hint' }, 'Page'),
      seg(
        [
          ['letter', 'Letter'],
          ['a4', 'A4'],
          ['legal', 'Legal'],
        ],
        S.opts.page,
        (k) => setOpts('page', k)
      ),
      h('span', { class: 'hint' }, 'Layout'),
      seg(
        [
          ['classic', 'Classic'],
          ['compact', 'Compact'],
          ['big', 'Big print'],
        ],
        S.opts.layout,
        (k) => setOpts('layout', k)
      ),
      copyBtn
    );
  const drawHead = () =>
    head.replaceChildren(
      createHeader({
        title: 'Call sheet for',
        key: 'mkcs',
        list,
        proj,
        onPick: () => go('mkcs'),
        extra: [dayBtn()],
        right: [
          h('button', { class: 'go', onClick: () => saveAs('pdf') }, 'Save PDF'),
          h('button', { class: 'ob2', onClick: () => saveAs('doc') }, 'Save Word'),
          h(
            'button',
            {
              class: 'ob2',
              onClick: async () => {
                await api('csSave', proj.id, S.date, S.data);
                // The email is sent and kept, so its date always carries the year (dates.md):
                // measured against year 1970, every date counts as "another year".
                sendDialog({ proj, date: S.date, data: S.data, opts: { ...S.opts, time24: is24() }, dayLabel: fdate(S.date, new Date(0)) });
              },
            },
            'Send'
          ),
        ],
      })
    );
  drawHead();
  drawOpts();
  drawLeft();
  prev();
  const split = splitter({ left, right, key: 'callsheet', def: 480, min: 340, minRight: 360 });
  page.append(head, optrow, split);
  return page;
}
