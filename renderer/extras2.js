// More helpers: "?" help, recent searches, typing dates in plain words, crew filled, reminders, little surprises.

// ---- "?" help next to a field ----
let helpOpen = null;
function closeHelp() {
  if (helpOpen) {
    helpOpen.remove();
    helpOpen = null;
  }
}
document.addEventListener('click', (e) => {
  if (helpOpen && !e.target.closest('.helppop') && !e.target.closest('.helpdot')) closeHelp();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeHelp();
});
function helpDot(title, text, url) {
  const b = h(
    'button',
    {
      class: 'helpdot',
      type: 'button',
      title: 'What is this?',
      'aria-label': 'Help: ' + title,
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (helpOpen) {
          const same = helpOpen.dataset.t === title;
          closeHelp();
          if (same) return;
        }
        const pop = h(
          'div',
          { class: 'helppop', 'data-t': title, role: 'dialog' },
          h('b', {}, title),
          h('p', {}, text),
          url ? link(url, 'Learn more on eyalf.com') : null
        );
        document.body.append(pop);
        helpOpen = pop;
        const r = b.getBoundingClientRect();
        const w = 320;
        pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left - 20)) + 'px';
        const below = r.bottom + 8 + pop.offsetHeight < innerHeight;
        pop.style.top = (below ? r.bottom + 8 : Math.max(8, r.top - 8 - pop.offsetHeight)) + 'px';
      },
    },
    '?'
  );
  return b;
}
const HELP = {
  union: [
    'What is Union?',
    'The union or guild this person belongs to for this job, like IATSE or SAG-AFTRA. Pick "Non-union" if none. It is private. Only you see it, and only when Komanda is unlocked.',
  ],
  pay: [
    'What is Pay type?',
    'How the rate is counted: per day, per hour, per week, or one flat fee. Komanda uses it to work out costs on the Pay tab of a project.',
  ],
  archive: [
    'Archive or delete?',
    'Archive hides a person but keeps everything about them. You can bring them back. Delete removes them for good, with their jobs, pay and notes. Right after a delete you can press Undo.',
  ],
  private: [
    'What is private?',
    'Pay, union, address, tags, notes and safety details are locked with your password. They show only when Komanda is unlocked. The name, phone, email and the name for credits are not private.',
  ],
  recovery: [
    'What is the recovery key?',
    "EF Komanda does not store this key, so it can't reset a password. If both the password and the key are lost, the backup can't be opened.",
  ],
};
function helpFor(k) {
  const x = HELP[k];
  return helpDot(x[0], x[1]);
}

// ---- recent searches under a search box ----
const ASK_IDEAS = {
  people: ['who worked on Night Train', 'gaffers in Denver', 'who has a truck'],
  projects: ['projects in 2026', 'shorts with more than 5 days'],
  places: ['locations in Pennsylvania', 'places with parking'],
};
function recentSearches(input, key, onPick) {
  const store = 'recent_q_' + key;
  const get = () => {
    try {
      return JSON.parse(localStorage.getItem(store) || '[]');
    } catch {
      return [];
    }
  };
  let pop = null,
    idx = -1,
    items = [];
  const close = () => {
    if (pop) {
      pop.remove();
      pop = null;
    }
  };
  const remember = () => {
    const v = input.value.trim();
    if (v.length < 2) return;
    const l = get().filter((x) => x !== v);
    l.unshift(v);
    localStorage.setItem(store, JSON.stringify(l.slice(0, 6)));
  };
  const use = (v) => {
    input.value = v;
    close();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    onPick && onPick(v);
  };
  const open = () => {
    if (input.value.trim()) return close();
    const rec = get();
    const ideas = ASK_IDEAS[key] || [];
    if (!rec.length && !ideas.length) return close();
    close();
    items = [...rec, ...ideas];
    idx = -1;
    const mk = (v, i) =>
      h(
        'div',
        {
          class: 'ri',
          'data-i': i,
          onMousedown: (e) => {
            e.preventDefault();
            use(v);
          },
        },
        v
      );
    pop = h(
      'div',
      { class: 'recent' },
      rec.length ? h('div', { class: 'rh' }, 'Recent searches') : null,
      ...rec.map((v, i) => mk(v, i)),
      ideas.length ? h('div', { class: 'rh' }, 'Try asking') : null,
      ...ideas.map((v, i) => mk(v, rec.length + i)),
      rec.length
        ? h(
            'div',
            {
              class: 'ri mute',
              onMousedown: (e) => {
                e.preventDefault();
                localStorage.removeItem(store);
                close();
              },
            },
            'Clear recent searches'
          )
        : null
    );
    const r = input.getBoundingClientRect();
    document.body.append(pop);
    pop.style.left = r.left + 'px';
    pop.style.top = r.bottom + 4 + 'px';
    pop.style.width = r.width + 'px';
  };
  input.addEventListener('focus', open);
  input.addEventListener('input', () => {
    if (!input.value.trim()) open();
    else close();
  });
  input.addEventListener('blur', () => {
    remember();
    setTimeout(close, 120);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') remember();
    if (!pop || !items.length) return;
    const rows = [...pop.querySelectorAll('.ri[data-i]')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      rows.forEach((x, i) => x.classList.toggle('on', i === idx));
    } else if (e.key === 'Enter' && idx >= 0) {
      e.preventDefault();
      use(items[idx]);
    } else if (e.key === 'Escape') close();
  });
  return input;
}

// ---- type a date in plain words ----
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WDS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const isoDate = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const noon = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return noon(x);
};
const monIdx = (w) => MON.findIndex((m) => w.startsWith(m));
const wdIdx = (w) => WDS.findIndex((m) => w.startsWith(m));
// A day that exists, or null. new Date(2026, 1, 30) is not an error: it is March 2. So
// "feb 30" used to be offered as "Tue, Mar 2".
const realDay = (y, m, d) => {
  const x = noon(new Date(y, m, d));
  return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d ? x : null;
};
function fixYear(m, d, y, today) {
  if (y) return realDay(y < 100 ? 2000 + y : y, m, d);
  const x = realDay(today.getFullYear(), m, d);
  return x && x >= addDays(today, -60) ? x : realDay(today.getFullYear() + 1, m, d);
}
function parseOneDate(s, today, after) {
  s = s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '');
  if (!s) return null;
  let m;
  if (s === 'today') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  if (s === 'yesterday') return addDays(today, -1);
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return realDay(+m[1], +m[2] - 1, +m[3]);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) return fixYear(+m[1] - 1, +m[2], m[3] ? +m[3] : 0, today);
  if ((m = s.match(/^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/)) && monIdx(m[1]) >= 0 && /^[a-z]+$/.test(m[1]))
    return fixYear(monIdx(m[1]), +m[2], m[3] ? +m[3] : 0, today);
  if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3,9})\.?(?:,? (\d{4}))?$/)) && monIdx(m[2]) >= 0)
    return fixYear(monIdx(m[2]), +m[1], m[3] ? +m[3] : 0, today);
  if ((m = s.match(/^(?:(next|this|on) )?([a-z]{3,9})$/)) && wdIdx(m[2]) >= 0 && WDS.some((w) => m[2] === w || m[2].startsWith(w))) {
    const from = after || today;
    let d = addDays(from, 1);
    while (d.getDay() !== wdIdx(m[2])) d = addDays(d, 1);
    return d;
  }
  if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?$/)) && after) {
    const x = realDay(after.getFullYear(), after.getMonth(), +m[1]);
    if (x && x >= after) return x;
    const next = new Date(after.getFullYear(), after.getMonth() + 1, 1);
    return realDay(next.getFullYear(), next.getMonth(), +m[1]);
  }
  return null;
}
// Returns { dates: ['2026-12-04', ...], bad: ['text that was not understood'] }
function parseDates(text, today = noon(new Date())) {
  const dates = new Set(),
    bad = [];
  const t = String(text || '').trim();
  if (!t) return { dates: [], bad: [] };
  const parts = t.split(/,(?!\s*\d{4}\b)|;|\band\b|&/i);
  for (let part of parts) {
    part = part.trim();
    if (!part) continue;
    let m;
    if ((m = part.toLowerCase().match(/^every ([a-z]+?)s? in ([a-z]+)(?: (\d{4}))?$/)) && wdIdx(m[1]) >= 0 && monIdx(m[2]) >= 0) {
      const mi = monIdx(m[2]);
      let y = m[3] ? +m[3] : today.getFullYear();
      if (!m[3] && new Date(y, mi + 1, 0) < today) y++;
      for (let d = noon(new Date(y, mi, 1)); d.getMonth() === mi; d = addDays(d, 1)) if (d.getDay() === wdIdx(m[1])) dates.add(isoDate(d));
      continue;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) {
      const d = parseOneDate(part, today);
      if (d) dates.add(isoDate(d));
      else bad.push(part);
      continue;
    }
    const rg = part.match(/^(.+?)\s*(?:\bto\b|\bthrough\b|\bthru\b|\buntil\b|–|—|-)\s*(.+)$/i);
    if (rg) {
      const a = parseOneDate(rg[1], today);
      const b = a && parseOneDate(rg[2], today, a);
      if (a && b && b >= a && (b - a) / DAY <= 366) {
        for (let d = a; d <= b; d = addDays(d, 1)) dates.add(isoDate(d));
        continue;
      }
    }
    const one = parseOneDate(part, today);
    if (one) dates.add(isoDate(one));
    else bad.push(part);
  }
  return { dates: [...dates].sort(), bad };
}
const dayLabel = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// ---- who is still needed on a project ----
const CREW_CORE = [
  ['Director', ['director']],
  ['Producer', ['producer', 'executive producer', 'line producer']],
  ['DP', ['dp', 'director of photography', 'cinematographer', 'dop']],
  ['1st AD', ['1st ad', 'first ad', 'first assistant director', '1st assistant director']],
  ['1st AC', ['1st ac', 'first ac', 'focus puller', 'first assistant camera']],
  ['Gaffer', ['gaffer']],
  ['Key Grip', ['key grip', 'grip']],
  ['Sound Mixer', ['sound mixer', 'production sound mixer', 'sound recordist']],
  ['Boom Op', ['boom op', 'boom operator']],
  ['Script Supervisor', ['script supervisor', 'scripty', 'continuity']],
  ['Production Designer', ['production designer', 'art director']],
  ['Editor', ['editor']],
];
function crewFilled(lines) {
  const have = new Set(
    lines.map((l) =>
      String(l.position || '')
        .trim()
        .toLowerCase()
    )
  );
  const open = [];
  let n = 0;
  for (const [name, al] of CREW_CORE) {
    if (al.some((a) => have.has(a))) n++;
    else open.push(name);
  }
  return { filled: n, total: CREW_CORE.length, open };
}

// ---- reminders and surprises, once the book is open ----
async function gentleNotes() {
  try {
    const st = await api('bookStats');
    const marks = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
    const seen = Number(localStorage.getItem('milestone') || 0);
    const hit = marks.filter((m) => st.people >= m && m > seen).pop();
    if (hit) {
      localStorage.setItem('milestone', String(hit));
      setTimeout(() => toast(`${hit.toLocaleString('en-US')} people in your book. That is a real crew.`, 7000), 2500);
    }
    const o = await api('backupOverview');
    const wk = 7 * DAY;
    const lastNote = Number(localStorage.getItem('backup_note') || 0);
    if (st.people > 0 && Date.now() - lastNote > wk) {
      const lastCopy = o.lastAny ? new Date(o.lastAny).getTime() : 0;
      if (!o.places.length || Date.now() - lastCopy > wk) {
        localStorage.setItem('backup_note', String(Date.now()));
        setTimeout(
          () =>
            toast(
              o.places.length ? 'It has been a week since your last backup.' : 'You have no backup yet. A copy keeps your book safe.',
              10000,
              { label: 'Back up', run: () => go('backups') }
            ),
          4000
        );
      }
    }
    const dl = Number(localStorage.getItem('dupes_note') || 0);
    if (st.people > 1 && Date.now() - dl > wk) {
      const d = await api('duplicates');
      const n = Array.isArray(d) ? d.length : 0;
      if (n) {
        localStorage.setItem('dupes_note', String(Date.now()));
        setTimeout(() => toast(`${plural(n, 'possible double')} in your book.`, 10000, { label: 'Look', run: () => go('dupes') }), 6500);
      }
    }
  } catch {
    /* quiet */
  }
}
// ---- a tiny surprise: the old up, up, down, down code shows a slate ----
(function () {
  const code = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let at = 0;
  document.addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName)) {
      at = 0;
      return;
    }
    at = e.key.toLowerCase() === code[at].toLowerCase() ? at + 1 : e.key === code[0] ? 1 : 0;
    if (at === code.length) {
      at = 0;
      const s = h(
        'div',
        { class: 'slate', onClick: () => s.remove() },
        h(
          'div',
          { class: 'sl' },
          h('div', { class: 'stripe' }),
          h('b', {}, 'Scene 1  Take 1'),
          h('span', {}, "That's a wrap. Thanks for using EF Komanda."),
          h('small', {}, 'Made by Eyal Filkovsky')
        )
      );
      document.body.append(s);
      setTimeout(() => s.remove(), 4500);
    }
  });
})();
