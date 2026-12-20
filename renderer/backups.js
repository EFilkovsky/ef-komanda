// Backups, restore, import and export.
const MATCH_FIELDS = [
  ['first', 'First name'],
  ['mi', 'Middle initial'],
  ['last', 'Last name'],
  ['name', 'Full name (if there is no first and last)'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['position', 'Job'],
  ['dept', 'Department'],
  ['street', 'Street address'],
  ['city', 'City'],
  ['state', 'State'],
  ['zip', 'ZIP'],
];
// Files from Google Contacts, Outlook or Excel name their columns their own way. This lets you say which is which.
function matchColumns(r) {
  return new Promise((resolve) => {
    const t = r.table;
    const heads = t.headers;
    const sels = {};
    const rows = MATCH_FIELDS.map(([f, label]) => {
      const sel = h(
        'select',
        {},
        h('option', { value: '-1' }, '(none)'),
        heads.map((x, i) =>
          h('option', { value: String(i), selected: t.mapping[f] === i ? true : null }, x || '(blank column ' + (i + 1) + ')')
        )
      );
      sels[f] = sel;
      return h('div', { class: 'f' }, h('label', {}, label), sel);
    });
    const sample = t.sample[0]
      ? h('div', { class: 'hint', style: { marginTop: '6px' } }, 'First row: ' + t.sample[0].filter(Boolean).slice(0, 8).join('  ·  '))
      : null;
    let close;
    let done = false;
    const fin = (v) => {
      if (!done) {
        done = true;
        resolve(v);
      }
    };
    close = modal(
      'Match your columns',
      h(
        'div',
        {},
        h('p', { class: 'sub' }, `${r.kind} from another program. Tell Komanda which column is which. Komanda made its best guess.`),
        h('div', { class: 'cols2', style: { maxHeight: '340px', overflow: 'auto' } }, rows),
        h(
          'div',
          { class: 'hint', style: { marginTop: '6px' } },
          'A row with nothing in the Phone or Email column you pick takes the number or address from the file’s other phone and email columns.'
        ),
        sample,
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                const map = {};
                for (const [f] of MATCH_FIELDS) {
                  const v = Number(sels[f].value);
                  if (v >= 0) map[f] = v;
                }
                if (map.name == null && map.first == null && map.last == null) return toast('Pick a column for the name.');
                const n = await api('importPath', r.file, map);
                if (!(await need(n))) return;
                close();
                fin(n);
              },
            },
            'Continue'
          ),
          h(
            'a',
            {
              class: 'lnk',
              onClick: () => {
                close();
                fin(null);
              },
            },
            'Cancel'
          )
        )
      ),
      { wide: true, onClose: () => fin(null) }
    );
  });
}
// What an import will not fill in, as the preview row says it: phone "not a phone", ZIP "ABCDE".
const asideLine = (list) =>
  "Not filled in, kept on the person's page: " +
  list.map((a) => `${a.why === 'extra' ? 'another ' : ''}${a.kind === 'zip' ? 'ZIP' : a.kind} "${a.value}"`).join(', ');
// The message after an import. Something that could not be read, and a second phone number or email
// that could be read but has no box of its own, are told apart: the first is not filled in at all,
// the second is kept beside the one that is.
const asideWords = (res) => {
  const who = (names) => (names.length === 1 ? names[0] : plural(names.length, 'person', 'people'));
  const bad = (res && res.aside) || [],
    more = (res && res.more) || [];
  return (
    (bad.length
      ? ` ${who(bad)} had a phone number, email or ZIP that could not be read. It is not filled in; it is kept on the person's page.`
      : '') +
    (more.length
      ? ` ${who(more)} had more than one phone number or email. The first is filled in; the others are kept on ${more.length === 1 ? "the person's page" : "each person's page"}, under "Archived phone numbers and emails".`
      : '')
  );
};
async function importFlow(after, given) {
  let r = given ? await api('importPath', given) : await api('importPick');
  if (!(await need(r))) return;
  if (r.table) {
    const t = r.table;
    const used = new Set([...Object.values(t.mapping), ...(t.skip || [])]);
    const clean = t.headers.every((x, i) => used.has(i) || !String(x).trim());
    if (!clean || !(t.mapping.name != null || t.mapping.first != null)) {
      r = await matchColumns(r);
      if (!r) return;
    }
  }
  const rows = r.rows;
  if (!rows.length) return toast('That file has no people in it.');
  const sels = rows.map((x) =>
    h(
      'select',
      { style: { padding: '4px 6px', width: '150px' } },
      [
        ['add', 'Add as new'],
        ['merge', 'Merge with match'],
        ['skip', 'Skip'],
      ]
        .filter(([v]) => v !== 'merge' || x.match || x.dupOf != null)
        .map(([v, t]) => h('option', { value: v, selected: x.action === v ? true : null }, t))
    )
  );
  let close;
  const table = h(
    'div',
    { style: { maxHeight: '320px', overflow: 'auto', border: '1px solid var(--line)', borderRadius: '6px' } },
    rows.map((x, i) =>
      h(
        'div',
        { class: 'r' },
        h('div', { style: { width: '160px', flex: 'none' } }, h('b', {}, x.name)),
        h('div', { style: { width: '110px', flex: 'none' } }, x.phone),
        // The middle column takes what room is left and no more: a long note under a row wraps
        // inside it, so every row's choice box stays in its place at the right.
        h(
          'div',
          { style: { flex: 1, minWidth: 0, whiteSpace: 'normal' } },
          x.dupOf != null
            ? `Same as ${(rows[x.dupOf] || x).name}, higher up in this file`
            : x.match
              ? x.shares
                ? `Same ${x.shares === 'email' ? 'email' : 'phone number'} as ${x.match.name}`
                : 'Looks like ' + x.match.name
              : 'New',
          x.aside && x.aside.length ? h('div', { class: 'hint' }, asideLine(x.aside)) : null
        ),
        h('div', { style: { padding: '4px 8px', flex: 'none' } }, sels[i])
      )
    )
  );
  close = modal(
    `Bring in ${plural(r.total, 'person', 'people')}`,
    h(
      'div',
      {},
      h(
        'p',
        { class: 'sub' },
        `${r.kind}. ${r.same} may already be in your book.` +
          (r.shared
            ? ` ${plural(r.shared, 'row has', 'rows have')} the phone number or email of someone with another name. ${r.shared === 1 ? 'It comes' : 'They come'} in as new unless you pick "Merge with match".`
            : '') +
          (r.twice ? ` ${plural(r.twice, 'row repeats', 'rows repeat')} someone higher up in this file.` : '') +
          ' Nothing changes until you press Import.'
      ),
      table,
      h(
        'div',
        { class: 'btns' },
        h(
          'button',
          {
            class: 'go',
            onClick: async () => {
              const res = await api(
                'importApply',
                rows.map((x, i) => ({ ...x, action: sels[i].value })),
                { file: r.file }
              );
              if (!(await need(res))) return;
              close();
              toast(
                `Added ${res.added}, merged ${res.merged}, skipped ${res.skipped}.` + asideWords(res),
                (res.aside && res.aside.length) || (res.more && res.more.length) ? 15000 : 7000
              );
              after && after();
            },
          },
          'Import'
        ),
        h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
      )
    ),
    { wide: true }
  );
}
async function restoreFlow(given) {
  const f = typeof given === 'string' ? { ok: true, file: given } : await api('backupPick');
  if (!(await need(f))) return;
  const sec = h('input', { type: 'password', placeholder: 'Password for that backup', autocomplete: 'current-password' });
  const secW = pwField(sec);
  let rec = false;
  const e = h('div', { class: 'err' });
  let close;
  const lab = h('label', {}, 'Password for that backup');
  const swap = h(
    'a',
    {
      onClick: () => {
        rec = !rec;
        sec.type = rec ? 'text' : 'password';
        secW.syncEye();
        sec.placeholder = rec ? 'Recovery key' : 'Password for that backup';
        lab.textContent = rec ? 'Recovery key' : 'Password for that backup';
        swap.textContent = rec ? 'Use the password instead' : 'Use the recovery key instead';
      },
    },
    'Use the recovery key instead'
  );
  close = modal(
    'Open a backup',
    h(
      'div',
      {},
      h(
        'p',
        { class: 'sub' },
        'Backups are locked. Type the password or key that was in use when it was made. You see what is inside before anything changes.'
      ),
      h('div', { class: 'f' }, lab, secW),
      swap,
      e,
      h(
        'div',
        { class: 'btns' },
        h(
          'button',
          {
            class: 'go',
            onClick: async () => {
              e.textContent = '';
              const p = await api('restorePreview', f.file, sec.value, rec);
              if (!p.ok) {
                e.textContent = p.error;
                return;
              }
              close();
              if (
                await confirmBox(
                  'Replace what you have?',
                  `This backup was made ${fdate(p.created)}. It has ${plural(p.people, 'person', 'people')}, ${plural(p.projects, 'project')} and ${plural(p.locations, 'location')}. Your current book is saved to a safety copy first.`,
                  'Replace',
                  'Cancel',
                  { danger: true }
                )
              ) {
                const r = await api('restoreApply', f.file, sec.value, rec);
                if (r.ok) {
                  toast('Restored. A safety copy of the old book was saved.');
                  start();
                } else toast(r.error);
              }
            },
          },
          'Look inside'
        ),
        h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
      )
    )
  );
}
function placeRow(p, redraw, { compact } = {}) {
  const edit = async () => {
    let name = p.name,
      dir = p.path;
    let close;
    const nm = h('input', { value: name });
    const pth = h('div', { class: 'rk', style: { fontSize: '13px', textAlign: 'left', user: 'select', margin: '4px 0' } }, dir);
    close = modal(
      'Edit backup location',
      h(
        'div',
        {},
        h('div', { class: 'f' }, h('label', {}, 'Name'), nm),
        h('label', {}, 'Folder'),
        pth,
        h(
          'button',
          {
            class: 'ob2 sm',
            onClick: async () => {
              const r = await api('backupPlaceMove', p.id);
              if (r.ok) {
                const o = await api('backupOverview');
                const q = o.places.find((x) => x.id === p.id);
                if (q) {
                  dir = q.path;
                  pth.textContent = dir;
                  p.path = dir;
                }
              } else if (!r.cancelled) toast(r.error || 'That folder cannot be used.');
            },
          },
          'Choose another folder'
        ),
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                await api('backupPlaceChange', p.id, { name: nm.value.trim() || p.name });
                close();
                redraw();
              },
            },
            'Save'
          ),
          h(
            'a',
            {
              class: 'lnk',
              onClick: () => {
                close();
                redraw();
              },
            },
            'Close'
          )
        )
      )
    );
  };
  const del = async () => {
    if (
      await confirmBox(
        'Stop using this location?',
        'Komanda stops saving backups there. The files already in the folder stay.',
        'Stop using',
        'Cancel',
        { danger: true }
      )
    ) {
      await api('backupPlaceRemove', p.id);
      redraw();
    }
  };
  return h(
    'div',
    { class: 'pl' },
    h('span', { class: 'dot ' + p.color }),
    h(
      'div',
      { class: 't' },
      h('b', {}, p.name),
      h('span', { class: 'p' }, p.path),
      compact
        ? null
        : h(
            'span',
            { class: 'p' },
            // The date in the family's form (dates.md), in the person's 12- or 24-hour setting.
            (p.last && /^Saved in the folder /.test(p.text)
              ? 'Saved in the folder ' + fdateTime(p.last) + (/ Two or more backups were missed\.$/.test(p.text) ? ' Two or more backups were missed.' : '')
              : p.text) + (p.count ? `  ·  ${plural(p.count, 'copy', 'copies')} kept` : '')
          )
    ),
    compact
      ? null
      : h(
          'a',
          {
            onClick: async () => {
              const fs = await api('backupPlaceFiles', p.id);
              if (fs[0]) api('showFile', fs[0].full);
              else api('showFile', p.path);
            },
          },
          'Show folder'
        ),
    iconBtn('edit', 'Edit this location', edit),
    iconBtn('trash', 'Remove this location (files stay)', del)
  );
}
// The Backups tab in Settings. Everything that was its own page, minus the page's own
// heading, since Settings supplies one.
async function backupsSections() {
  const o = await api('backupOverview', true);
  const sc = o.schedule;
  const btnNow = h(
    'button',
    {
      class: 'go',
      disabled: !o.places.length || !o.hasKey,
      onClick: async () => {
        btnNow.disabled = true;
        btnNow.textContent = 'Backing up...';
        const r = await api('backupNow');
        if (r.ok) toast('Backup saved.');
        else toast(r.error || (r.results || []).map((x) => x.error).filter(Boolean)[0] || 'Backup failed.');
        go('backups');
      },
    },
    'Back up now'
  );
  // Returned as an array rather than a tree, so a null has to be dropped here: h() skips
  // them, replaceChildren would print the word.
  return [
    h(
      'div',
      { class: 'head', style: { marginTop: 0 } },
      h(
        'div',
        { style: { flex: 1 } },
        h('h3', {}, 'Keep your book safe'),
        h('p', { class: 'sub' }, o.lastAny ? 'Last backup: ' + fdateTime(o.lastAny) : 'No backup yet.')
      ),
      btnNow
    ),
    !o.hasKey ? h('div', { class: 'note' }, 'Backups are locked with your password. Make a password in Settings first.') : null,
    h('h3', { class: 'l' }, 'Backup locations'),
    o.places.length
      ? o.places.map((p) =>
          placeRow(p, () => {
            go('backups');
            refreshSide();
          })
        )
      : h('div', { class: 'hint' }, 'No backup locations yet.'),
    h(
      'button',
      {
        class: 'ob2 sm',
        onClick: async () => {
          await need(await api('backupPlaceAdd'), () => go('backups'));
        },
      },
      '+ Add a backup location'
    ),
    h('h3', { class: 'l' }, 'When'),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'row', style: { alignItems: 'end' } },
        h(
          'div',
          {},
          h('label', {}, 'How often'),
          h(
            'select',
            { id: 'freq' },
            [
              ['daily', 'Every day'],
              ['weekly', 'Every Sunday'],
            ].map(([v, t]) => h('option', { value: v, selected: sc.freq === v ? true : null }, t))
          )
        ),
        h('div', {}, h('label', {}, 'Time'), h('input', { type: 'time', 'aria-label': 'Time', id: 'tm', value: sc.time })),
        h(
          'div',
          { style: { paddingBottom: '9px' } },
          h(
            'label',
            { class: 'cb' },
            h('input', { type: 'checkbox', id: 'onclose', checked: sc.onClose ? true : null }),
            'Also when I close Komanda'
          )
        ),
        h(
          'button',
          {
            class: 'ob2',
            style: { flex: '0 0 auto' },
            // Windows takes a few seconds to set its timer. The button says so and is off
            // meanwhile; with no sign of life it looked as if the click had missed.
            onClick: async (e) => {
              const b = e.currentTarget;
              b.disabled = true;
              b.textContent = 'Saving...';
              try {
                const r = await api('backupSchedule', {
                  freq: $('#freq').value,
                  time: $('#tm').value || '21:00',
                  onClose: $('#onclose').checked,
                });
                toast(r.task === 'error' ? 'Saved. Windows would not set the timer: ' + r.taskError : 'Saved.');
              } finally {
                b.disabled = false;
                b.textContent = 'Save';
              }
            },
          },
          'Save'
        )
      ),
      h(
        'div',
        { class: 'hint', style: { marginTop: '6px' } },
        'The timer is a Windows task. It runs even when Komanda is closed. If the PC is off at that time, it runs the next time you sign in. Komanda keeps the newest 10 copies and one a month for a year.'
      )
    ),
    h('h3', { class: 'l' }, 'Open or save a copy'),
    h(
      'div',
      { class: 'btns', style: { marginTop: 0 } },
      h('button', { class: 'ob2', onClick: () => restoreFlow() }, 'Open a backup file'),
      h(
        'button',
        {
          class: 'ob2',
          disabled: !o.hasKey,
          onClick: async () => {
            const r = await api('backupSaveCopy');
            if (r.ok) toast('Saved.');
            else if (!r.cancelled) toast(r.error);
          },
        },
        'Save a copy to...'
      )
    ),
    h('h3', { class: 'l' }, 'Bringing work in and out'),
    h('div', { class: 'hint' }, 'Importing and exporting moved to the Import / Export tab.'),
  ].filter((x) => x != null);
}
