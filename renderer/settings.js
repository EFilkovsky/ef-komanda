// Settings and About.
// The look-and-layout settings kept in this browser's storage. One list, used by save, load and reset.
const SETTING_KEY = /^(cols2_[a-z]+|density|calm|always_save|side_slim|time_fmt|cs_opts|split_[a-z0-9_]+)$/;
async function pageSettings(tab0) {
  // tab0 lets the File menu's About item land on the right tab
  const st = K.status;
  const about = await api('about');
  const apps = await api('otherApps');
  const look = h(
    'div',
    { class: 'chips' },
    [
      ['eye', 'eyal', "Eyal's Theme"],
      ['l', 'light', 'Light'],
      ['d', 'dark', 'Dark'],
    ].map(([, k, t]) =>
      h(
        'button',
        {
          class: 'c' + (K.theme === k ? ' on' : ''),
          onClick: async () => {
            K.theme = k;
            await api('setTheme', k);
            applyTheme();
            look.querySelectorAll('.c').forEach((c) => c.classList.toggle('on', c.textContent === t));
          },
        },
        t
      )
    )
  );
  const pwBox = h('div', {});
  if (!st.hasPassword) {
    const p1 = h('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password' }),
      p2 = h('input', { type: 'password', placeholder: 'Again', autocomplete: 'new-password' });
    const m = strengthMeter();
    const e = h('div', { class: 'err' });
    p1.addEventListener('input', () => m.set(p1.value));
    pwBox.append(
      h('div', { class: 'note' }, 'No password yet. Pay, private notes and locked backups need one.'),
      h('div', { class: 'row' }, pwField(p1), pwField(p2)),
      m.el,
      e,
      h(
        'button',
        {
          class: 'go sm',
          onClick: async () => {
            if (p1.value !== p2.value) {
              e.textContent = 'The two passwords do not match.';
              return;
            }
            const r = await api('setupPassword', p1.value);
            if (!r.ok) {
              e.textContent = r.error;
              return;
            }
            K.status = await api('status');
            showSetup(1, { rk: r.recoveryKey });
          },
        },
        'Make password'
      )
    );
  } else {
    const o = h('input', { type: 'password', placeholder: 'Current password', autocomplete: 'current-password' }),
      n = h('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password' });
    const m = strengthMeter();
    const e = h('div', { class: 'err' });
    n.addEventListener('input', () => m.set(n.value));
    pwBox.append(
      h('div', { class: 'row' }, pwField(o), pwField(n)),
      m.el,
      e,
      h(
        'div',
        { class: 'btns', style: { marginTop: 0 } },
        h(
          'button',
          {
            class: 'go sm',
            onClick: async () => {
              const r = await api('changePassword', o.value, n.value, false);
              if (!r.ok) {
                e.textContent = r.error;
                return;
              }
              showKey(r.recoveryKey, 'Password changed. Here is your new recovery key.');
            },
          },
          'Change password'
        ),
        h(
          'button',
          {
            class: 'ob2 sm',
            onClick: async () => {
              const pw = await askBox('New recovery key', 'Type your password to make a new key', '', 'Make key', true);
              if (!pw) return;
              const r = await api('newRecoveryKey', pw);
              if (!r.ok) return toast(r.error);
              showKey(r.recoveryKey, 'Here is your new recovery key. The old one no longer works.');
            },
          },
          'Make a new recovery key'
        ),
        h('button', { class: 'ob2 sm', onClick: () => lockNow(false) }, 'Lock now'),
        h('button', { class: 'ob2 sm', onClick: () => lockNow(true) }, 'Log out')
      ),
      h('div', { class: 'hint', style: { marginTop: '8px' } }, RK_WORDS)
    );
  }
  // Every list as its own column, tags underneath, each one editable, removable and mergeable.
  // The columns can be resized and each sorted on its own.
  const LN = [
    ['kinds', 'Location kinds'],
    ['tagsPlaces', 'Location tags'],
    ['tagsPeople', 'People tags'],
    ['jobs', 'Jobs'],
    ['depts', 'Departments'],
  ];
  const listBox = h('div', { class: 'lcols' });
  const picked = new Map(LN.map(([k]) => [k, new Set()]));
  K.lists ||= { custom: {} };
  K.lsort ||= {};
  const label = (k, x) => (k === 'jobs' ? x.replace(/^\|/, '').replace('|', ' \u00b7 ') : x);

  async function retag(k, from, to, what) {
    const r = await api('listRetag', k, from, to);
    if (!r || !r.ok) return toast((r && r.error) || 'Could not change that.');
    await loadLists();
    picked.get(k).clear();
    drawLists();
    toast(r.touched ? `${what}. Changed on ${plural(r.touched, 'entry', 'entries')}.` : what + '.');
  }
  async function removeTags(k, xs) {
    const cnt = (K.lists.counts || {})[k] || {};
    const used = xs.filter((x) => cnt[x]);
    if ((k === 'jobs' || k === 'depts') && used.length) return toast('A job needs a title and a department. Rename it instead.');
    const msg = used.length
      ? `${plural(used.length, 'one', 'of them')} still in use. Deleting takes the word off everything carrying it.`
      : 'These are only suggestions, so nothing else changes.';
    if (!(await confirmBox(`Delete ${plural(xs.length, 'entry', 'entries')}?`, msg, 'Delete'))) return;
    for (const x of xs) {
      if (cnt[x]) await api('listRetag', k, x, '');
      else await api('listRemove', k, x);
    }
    await loadLists();
    picked.get(k).clear();
    drawLists();
    toast(plural(xs.length, 'Entry', 'Entries') + ' deleted.');
  }
  function renameTag(k, x) {
    let close;
    const inp = h('input', { value: label(k, x), style: { width: '100%' } });
    const save = async () => {
      const v = inp.value.trim();
      close();
      if (v && v !== label(k, x)) await retag(k, x, k === 'jobs' ? '|' + v : v, 'Renamed');
    };
    const body = h(
      'div',
      {},
      h('label', {}, 'New wording'),
      h('div', {}, inp),
      h(
        'div',
        { class: 'hint', style: { marginTop: '6px' } },
        'Everything already using this word is changed to the new one. If something already uses the new word, the two are merged.'
      ),
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'go', onClick: save }, 'Rename'),
        h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
      )
    );
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        save();
      }
    });
    close = modal('Rename', body);
    setTimeout(() => inp.select(), 30);
  }
  function mergeTags(k) {
    const chosen = [...picked.get(k)];
    if (chosen.length < 2) return toast('Tick two or more first.');
    let close;
    let keep = chosen[0];
    const go = h('button', { class: 'go' }, 'Merge');
    const rows = chosen.map((x) =>
      h(
        'label',
        { class: 'mrow' },
        h('input', {
          type: 'radio',
          name: 'mergekeep',
          checked: x === keep ? true : null,
          onChange: () => {
            keep = x;
            go.textContent = `Merge into "${label(k, x)}"`;
          },
        }),
        h('b', {}, label(k, x)),
        h('span', { class: 'hint' }, (((K.lists.counts || {})[k] || {})[x] || 0) + ' in use')
      )
    );
    go.textContent = `Merge into "${label(k, keep)}"`;
    go.onclick = async () => {
      close();
      await retag(
        k,
        chosen.filter((x) => x !== keep),
        keep,
        'Merged'
      );
    };
    const body = h(
      'div',
      {},
      h('div', { class: 'sub' }, 'Which wording do you want to keep? Everything using the others is changed to it.'),
      h('div', { class: 'mlist' }, ...rows),
      h('div', { class: 'hint', style: { marginTop: '8px' } }, 'Right after, you can press Undo.'),
      h('div', { class: 'btns' }, go, h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))
    );
    close = modal(`Merge ${plural(chosen.length, 'entry', 'entries')}`, body);
  }

  const drawLists = () => {
    listBox.replaceChildren(
      ...LN.map(([k, title]) => {
        const dir = K.lsort[k] === 'desc' ? -1 : 1;
        const cnt = (K.lists.counts || {})[k] || {};
        // Everything in this book: words typed into the list, and words actually in use on
        // locations, jobs or people. A word only in use still needs renaming and merging.
        const items = [...new Set([...((K.lists.custom || {})[k] || []), ...((K.lists.used || {})[k] || [])])].sort((a, b) =>
          K.lsort[k] === 'most'
            ? (cnt[b] || 0) - (cnt[a] || 0) || label(k, a).localeCompare(label(k, b))
            : label(k, a).localeCompare(label(k, b)) * dir
        );
        const sel = picked.get(k);
        // The merge button is a lasting element whose label is updated in place. Rebuilding the
        // column on every tick would pull the checkbox out from under the pointer mid-click.
        const ebtn = h('button', { class: 'ob2 sm', onClick: () => renameTag(k, [...sel][0]) }, 'Edit');
        const dbtn = h('button', { class: 'ob2 sm dng', onClick: () => removeTags(k, [...sel]) }, 'Delete');
        const mbtn = h('button', { class: 'ob2 sm', onClick: () => mergeTags(k) }, 'Merge');
        const bar = h('div', { class: 'lbar' }, ebtn, mbtn, dbtn);
        // One ticked: edit it or delete it. More than one: editing makes no sense, so that
        // button becomes Merge.
        const sync = () => {
          ebtn.style.display = sel.size === 1 ? '' : 'none';
          mbtn.textContent = `Merge ${sel.size}`;
          mbtn.style.display = sel.size > 1 ? '' : 'none';
          dbtn.textContent = sel.size > 1 ? `Delete ${sel.size}` : 'Delete';
          bar.style.display = sel.size ? '' : 'none';
        };
        const add = h('input', {
          placeholder: 'Add',
          onKeyDown: async (e) => {
            if (e.key !== 'Enter') return;
            const v = e.target.value.trim();
            if (!v) return;
            await listAdd(k, k === 'jobs' ? '|' + v : v);
            e.target.value = '';
            drawLists();
          },
        });
        const body = items.length
          ? items.map((x) =>
              h(
                'div',
                { class: 'lrow' },
                h('input', {
                  type: 'checkbox',
                  checked: sel.has(x) ? true : null,
                  onChange: (e) => {
                    if (e.target.checked) sel.add(x);
                    else sel.delete(x);
                    sync();
                  },
                }),
                h('span', { class: 'lw', title: 'Click to rename', onClick: () => renameTag(k, x) }, label(k, x)),
                cnt[x] ? h('span', { class: 'lct', title: plural(cnt[x], 'use', 'uses') }, String(cnt[x])) : null,
                cnt[x]
                  ? null
                  : h(
                      'button',
                      {
                        class: 'trash',
                        title: 'Remove from this list',
                        onClick: async () => {
                          await api('listRemove', k, x);
                          await loadLists();
                          sel.delete(x);
                          drawLists();
                        },
                      },
                      '\u00d7'
                    )
              )
            )
          : [h('div', { class: 'hint' }, 'Nothing here yet.')];
        sync();
        return h(
          'div',
          { class: 'lcol' },
          h(
            'div',
            { class: 'lhead' },
            h('b', {}, title),
            h(
              'a',
              {
                class: 'lnk',
                title: 'Change the order',
                onClick: () => {
                  K.lsort[k] = K.lsort[k] === 'asc' || !K.lsort[k] ? 'desc' : K.lsort[k] === 'desc' ? 'most' : 'asc';
                  drawLists();
                },
              },
              K.lsort[k] === 'desc' ? 'Z\u2013A' : K.lsort[k] === 'most' ? 'Most used' : 'A\u2013Z'
            )
          ),
          add,
          bar,
          h('div', { class: 'lbody' }, ...body)
        );
      })
    );
  };
  drawLists();
  loadLists().then(drawLists); // people tags only arrive once the book is unlocked
  const alw = h('input', {
    type: 'checkbox',
    checked: alwaysSave() ? true : null,
    onChange: (e) => localStorage.setItem('always_save', e.target.checked ? '1' : '0'),
  });
  const sec = (title, sub, ...kids) =>
    h(
      'div',
      { class: 'card sset' },
      h('h3', {}, title),
      sub ? h('div', { class: 'hint', style: { marginBottom: '8px' } }, sub) : null,
      ...kids
    );
  const reset = h(
    'button',
    {
      class: 'ob2 sm',
      onClick: async () => {
        if (
          !(await confirmBox(
            'Reset all settings?',
            'This puts the look, saving choices and table column layouts back the way they were at the start. Your people, projects, locations, password, backups and My lists stay as they are.',
            'Reset settings',
            'Cancel'
          ))
        )
          return;
        await api('setTheme', 'eyal');
        K.theme = 'eyal';
        applyTheme();
        await api('zoomSet', 1); // the text size is kept apart from the rest, and was left out
        Object.keys(localStorage)
          .filter((k) => SETTING_KEY.test(k) || k.startsWith('cols_'))
          .forEach((k) => localStorage.removeItem(k));
        slimUser = null;
        applySide();
        applyLook();
        toast('Settings are back to the start.');
        go('settings');
      },
    },
    'Reset all settings'
  );
  const seg = (key, opts, def, after) => {
    const w = h('div', { class: 'chips' });
    const cur = () => localStorage.getItem(key) || def;
    const d = () =>
      w.replaceChildren(
        ...opts.map(([v, t]) =>
          h(
            'button',
            {
              class: 'c' + (cur() === v ? ' on' : ''),
              onClick: () => {
                localStorage.setItem(key, v);
                after && after(v);
                d();
              },
            },
            t
          )
        )
      );
    d();
    return w;
  };
  const zoomNow = await api('zoomGet');
  const sizeBox = h('div', { class: 'chips' });
  const sizes = [
    [0.9, 'Small'],
    [1, 'Normal'],
    [1.15, 'Large'],
    [1.3, 'Extra large'],
  ];
  const drawSize = (z) =>
    sizeBox.replaceChildren(
      ...sizes.map(([v, t]) =>
        h(
          'button',
          {
            class: 'c' + (Math.abs(z - v) < 0.06 ? ' on' : ''),
            onClick: async () => {
              await api('zoomSet', v);
              drawSize(v);
            },
          },
          t
        )
      )
    );
  drawSize(zoomNow);
  const stats = await api('bookStats');
  // Recent files is asked for again each time This computer is shown, so a file saved on another
  // tab since Settings was opened (Import / Export, Backups) is on it straight away.
  let recent = await api('recentList');
  const recentRows = (list) =>
    list.length
      ? list.map((r) =>
          dragFileOut(
            h(
              'div',
              { class: 'pl', title: 'Drag this file to your desktop or into an email' },
              h('div', { class: 't' }, h('b', {}, r.name), h('span', { class: 'p' }, r.file)),
              h('a', { onClick: () => api('showFile', r.file) }, 'Show in Explorer')
            ),
            r.file
          )
        )
      : [h('div', { class: 'hint' }, 'Backups and exports you save show up here.')];
  const recentBox = () => {
    const box = h('div', {}, ...recentRows(recent));
    api('recentList').then((r) => {
      recent = r || [];
      box.replaceChildren(...recentRows(recent));
    });
    return box;
  };
  const upInfo = await api('updateInfo');
  const upd = h(
    'div',
    { class: 'note' },
    upInfo && upInfo.ready
      ? [`Version ${upInfo.version} is ready. `, h('button', { class: 'go sm', onClick: () => restartForUpdate() }, 'Restart and update')]
      : `You have version ${about.version}.`
  );
  const login = h('input', {
    type: 'checkbox',
    onChange: async (e) => {
      const r = await api('loginSet', e.target.checked);
      if (r && r.ok === false) {
        e.target.checked = false;
        toast(r.error || 'Windows would not change that.');
      }
    },
  });
  api('loginGet').then((r) => {
    login.checked = !!(r && r.on);
    if (r && r.store) {
      login.disabled = true;
      login.title = 'Not available in the Microsoft Store version yet.';
    }
  });
  const upOff = h('input', { type: 'checkbox', checked: true, onChange: (e) => api('prefSet', 'update_off', !e.target.checked) });
  api('prefGet', 'update_off').then((v) => {
    upOff.checked = !v;
  });
  const eraseAll = async () => {
    const w = await askBox('Erase everything', 'Type ERASE to remove every person, project and location', '', 'Erase everything');
    if (w !== 'ERASE') return w == null ? null : toast('Nothing erased. You have to type ERASE.');
    const r = await api('eraseEverything');
    if (await need(r)) {
      // What this browser remembered about the people and projects that are now gone.
      Object.keys(localStorage)
        .filter((k) => /^(draft_person_|recent_q_|last_people_|mk_proj_|cs_date_)/.test(k))
        .forEach((k) => localStorage.removeItem(k));
      toast('Everything is erased. A safety copy was saved first if you had a backup location.', 6000);
      go('people');
    }
  };
  const T = {
    me: () => [h('div', { class: 'hint' }, 'Loading...')],
    look: () => [
      sec(
        'Your book',
        'A quick look at what you have built.',
        h(
          'div',
          { class: 'sum' },
          [
            [stats.people, 'people'],
            [stats.projects, 'projects'],
            [stats.locations, 'locations'],
            [stats.days, 'shoot days'],
          ].map(([n, t]) => h('div', { class: 'box' }, h('b', {}, Number(n).toLocaleString('en-US')), t))
        )
      ),
      sec('Look', 'Pick the colors for the app.', look),
      sec(
        'Medals and rank',
        'Just for fun. Earn medals and climb from PA to Producer as you use Komanda. Off hides them everywhere; Komanda keeps counting quietly, so nothing is lost.',
        h(
          'label',
          { class: 'cb' },
          h('input', {
            type: 'checkbox',
            checked: K.medalsOn !== false ? true : null,
            onChange: async (e) => {
              await api('medalsSetOn', e.target.checked);
              K.medalsOn = e.target.checked;
              applyMedalsNav();
            },
          }),
          'Show medals and rank'
        )
      ),
      sec(
        'Time',
        'How times look on call sheets. It changes right away.',
        seg(
          'time_fmt',
          [
            ['12', '12-hour (6:30 PM)'],
            ['24', '24-hour (18:30)'],
          ],
          '12'
        )
      ),
      sec(
        'Size and spacing',
        'Text size also works with Ctrl and + or -.',
        h('label', {}, 'Text size'),
        sizeBox,
        h('label', { style: { marginTop: '8px' } }, 'Row spacing'),
        seg(
          'density',
          [
            ['snug', 'Snug'],
            ['comfortable', 'Comfortable'],
            ['roomy', 'Roomy'],
          ],
          'comfortable',
          applyLook
        ),
        h(
          'label',
          { class: 'cb', style: { marginTop: '10px' } },
          h('input', {
            type: 'checkbox',
            checked: localStorage.getItem('calm') !== '0' ? true : null,
            onChange: (e) => {
              localStorage.setItem('calm', e.target.checked ? '1' : '0');
              applyLook();
            },
          }),
          'Calm animations (turn off movement)'
        )
      ),
      sec(
        'Saving',
        null,
        h('label', { class: 'cb' }, alw, 'Always save my changes when I leave a page, without asking'),
        h('div', { class: 'hint' }, 'Komanda also saves open changes by itself every 15 minutes.')
      ),
      sec(
        'Save and move',
        'Keep your settings in a file, or load them on another PC.',
        h(
          'div',
          { class: 'btns', style: { marginTop: 0, flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: async () => {
                const blob = {
                  app: 'komanda',
                  v: 1,
                  local: Object.fromEntries(
                    Object.keys(localStorage)
                      .filter((k) => SETTING_KEY.test(k))
                      .map((k) => [k, localStorage.getItem(k)])
                  ),
                  theme: K.theme,
                  zoom: await api('zoomGet'),
                };
                const r = await api('settingsExport', blob);
                if (r.ok) toast('Settings saved.');
              },
            },
            'Save settings to a file'
          ),
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: async () => {
                const r = await api('settingsImport');
                if (!(await need(r))) return;
                const b = r.blob;
                if (!b || b.app !== 'komanda') return toast('That is not a Komanda settings file.');
                // Everything goes back to the start first. A choice that was never changed is not
                // written into a file, so a file can only say what was different from the start: with
                // the present choices left in place, loading could not put those back.
                Object.keys(localStorage)
                  .filter((k) => SETTING_KEY.test(k))
                  .forEach((k) => localStorage.removeItem(k));
                // Only settings this screen knows about, and only values of the kind it writes itself.
                for (const [k, v] of Object.entries(b.local && typeof b.local === 'object' ? b.local : {}))
                  if (SETTING_KEY.test(k) && typeof v === 'string' && v.length < 4000) localStorage.setItem(k, v);
                // The look and the text size: as the file says; the start when it says nothing. A
                // value that is not one Komanda writes is passed over, as before.
                if (b.theme == null || ['eyal', 'light', 'dark'].includes(b.theme)) {
                  K.theme = b.theme || 'eyal';
                  await api('setTheme', K.theme);
                  applyTheme();
                }
                if (b.zoom == null) await api('zoomSet', 1);
                else if (Number(b.zoom) >= 0.6 && Number(b.zoom) <= 2) await api('zoomSet', Number(b.zoom));
                slimUser = localStorage.getItem('side_slim');
                applySide();
                applyLook();
                toast('Settings loaded.');
                go('settings');
              },
            },
            'Load settings from a file'
          )
        )
      ),
      sec('Start over', 'Puts the look, saving choices and table columns back to the start. Your data is not touched.', reset),
      sec(
        'Erase everything',
        'Removes every person, project and location from this book. Because the other EF apps share this book, they lose them too. Komanda keeps a copy first, so you can press Undo right after.',
        h('button', { class: 'ob2 sm danger', onClick: eraseAll }, 'Erase everything...')
      ),
    ],
    pc: () => [
      sec(
        'Updates',
        'Komanda checks for updates quietly. It never restarts by itself.',
        upd,
        h(
          'div',
          { class: 'btns', style: { marginTop: 0, marginBottom: '8px' } },
          h('button', { class: 'ob2 sm', onClick: () => checkUpdatesBox() }, 'Check for updates now')
        ),
        h('label', { class: 'cb' }, upOff, 'Check for updates in the background')
      ),
      sec(
        'Starting up',
        null,
        h('label', { class: 'cb' }, login, 'Start Komanda when I sign in to Windows'),
        h('div', { class: 'hint' }, 'Off unless you turn it on. Komanda also reopens on the same screen and size it was on.')
      ),
      sec(
        'Where your data lives',
        'One file. All EF apps share it.',
        h('div', { class: 'rk', style: { fontSize: '12.5px', textAlign: 'left', userSelect: 'text', margin: '4px 0' } }, about.file),
        h(
          'div',
          { class: 'btns', style: { marginTop: 0, flexWrap: 'wrap' } },
          h('button', { class: 'ob2 sm', onClick: () => api('showData') }, 'Show in Explorer'),
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: async () => {
                if (
                  !(await confirmBox(
                    'Move your book?',
                    'Komanda copies your book into the folder you pick. It checks the copy. Then it restarts and uses the copy. The old file stays put until you delete it. EF Wrangler looks in the old place, so it may ask you to find the book.',
                    'Pick a folder',
                    'Cancel'
                  ))
                )
                  return;
                const r = await api('bookMove');
                if (r.cancelled) return;
                if (!(await need(r))) return;
                modal(
                  'Book moved',
                  h(
                    'p',
                    { class: 'sub' },
                    'Your book is now in ' +
                      r.to +
                      '. Komanda is restarting.' +
                      (r.sync
                        ? ' That folder is synced by ' + r.sync + '. Syncing a book while it is open can damage it, so keep backups going.'
                        : '')
                  )
                );
              },
            },
            'Move my book...'
          ),
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: async () => {
                if (
                  !(await confirmBox(
                    'Use a book from a folder?',
                    'Pick the folder that holds a file called ef-tools.db. Komanda restarts and uses that book. Your current book is not deleted.',
                    'Pick a folder',
                    'Cancel'
                  ))
                )
                  return;
                const r = await api('bookUse');
                if (r.cancelled) return;
                if (!(await need(r))) return;
                modal(
                  'Book changed',
                  h(
                    'p',
                    { class: 'sub' },
                    'Komanda is restarting with the book in ' +
                      r.to +
                      '.' +
                      (r.sync
                        ? ' That folder is synced by ' + r.sync + '. Syncing a book while it is open can damage it, so keep backups going.'
                        : '')
                  )
                );
              },
            },
            'Use a book from a folder...'
          )
        )
      ),
      sec('Recent files', null, recentBox()),
      sec('Keyboard', null, h('button', { class: 'ob2 sm', onClick: shortcutsSheet }, 'Show keyboard shortcuts')),
    ],
    pass: () => [sec('Password and recovery key', null, pwBox)],
    lists: () => [
      sec(
        'My lists',
        'Kinds, tags, jobs and departments you have added. Click a word to rename it everywhere it is used, tick two or more to merge them, or remove one you typed by mistake. Drag the edge of a column to widen it.',
        listBox
      ),
    ],
    apps: () => [
      sec(
        'Your other apps',
        'All EF apps share one people book, so a person you add in one shows up in the others.',
        ...apps.map((a) =>
          h(
            'div',
            { class: 'pl' },
            h('span', { class: 'dot ' + (a.found ? '' : 'amber') }),
            h(
              'div',
              { class: 't' },
              h('b', {}, a.name),
              h('span', { class: 'p' }, a.note ? a.note : a.found ? 'Found on this PC' : 'Not found on this PC')
            ),
            a.found ? h('a', { onClick: () => api('openApp', a.id) }, 'Open') : h('a', { onClick: () => api('openUrl', a.page) }, 'Get it')
          )
        )
      ),
    ],
    io: () => {
      // Everything about getting work in and out, in one place. It used to be spread
      // across the Backups page and two sections of Look and saving.
      const WHAT = [
        ['people', 'Everyone', (ps) => ps],
        ['crew', 'Crew only', (ps) => ps.filter((p) => p.isCrew)],
        ['cast', 'Cast only', (ps) => ps.filter((p) => p.isCast)],
        ['starred', 'Starred only', (ps, stars) => ps.filter((p) => stars.has(p.id))],
        ['locations', 'Locations', null],
        ['projects', 'Projects', null],
      ];
      const AS = [
        ['xlsx', 'Excel sheet'],
        ['csv', 'CSV'],
        ['pdf', 'PDF'],
        ['print', 'Print'],
        ['vcard', 'Contact cards (.vcf)'],
        ['contacts', 'EF Komanda contacts file'],
      ];
      let what = 'people',
        as = 'xlsx';
      const whatRow = h('div', { class: 'chips' });
      const asRow = h('div', { class: 'chips' });
      const count = h('div', { class: 'hint' });
      const isPeople = () => !['locations', 'projects'].includes(what);

      const draw = async () => {
        setKids(
          whatRow,
          ...WHAT.map(([k, t]) =>
            h(
              'button',
              {
                class: 'c' + (what === k ? ' on' : ''),
                onClick: () => {
                  what = k;
                  if (!isPeople() && ['vcard', 'contacts'].includes(as)) as = 'xlsx';
                  draw();
                },
              },
              t
            )
          )
        );
        setKids(
          asRow,
          ...AS.filter(([f]) => isPeople() || !['vcard', 'contacts'].includes(f)).map(([f, t]) =>
            h(
              'button',
              {
                class: 'c' + (as === f ? ' on' : ''),
                onClick: () => {
                  as = f;
                  draw();
                },
              },
              t
            )
          )
        );
        const n = await howMany();
        count.textContent = n == null ? '' : `${n} ${n === 1 ? 'row' : 'rows'} will go out.`;
      };
      const pickIds = async () => {
        const row = WHAT.find(([k]) => k === what);
        if (!row[2]) return null; // locations and projects go out whole
        const ps = await api('peopleAll');
        const stars = new Set((await api('prefGet', 'stars')) || []); // stars are kept in the book, not in this browser
        return row[2](ps, stars).map((p) => p.id);
      };
      const howMany = async () => {
        if (what === 'locations') return (await api('locationsAll')).length;
        if (what === 'projects') return (await api('projectsAll')).length;
        return (await pickIds()).length;
      };

      const run = async () => {
        const ids = await pickIds();
        if (ids && !ids.length) return toast('There is nothing in that list to send out.');
        const kind = isPeople() ? 'people' : what;
        const r = await api('exportFile', kind, as, ids || undefined);
        if (r.cancelled) return;
        if (!(await need(r))) return;
        toast(`Sent out ${plural(r.count, 'row', 'rows')}.`);
      };

      draw();
      return [
        sec(
          'Send out',
          'Pick what goes, and what kind of file. Pay and private notes never leave in these files.',
          h(
            'div',
            {},
            h('label', {}, 'What'),
            whatRow,
            h('label', { style: { marginTop: '12px' } }, 'As'),
            asRow,
            h('div', { class: 'btns' }, h('button', { class: 'go', onClick: run }, 'Send out'), count)
          )
        ),
        sec(
          'Bring in',
          'A spreadsheet, a contacts file, or cards exported from a phone. You see what matched before anything is added.',
          h(
            'div',
            { class: 'btns', style: { marginTop: 0, flexWrap: 'wrap' } },
            h('button', { class: 'ob2', onClick: () => importFlow(() => go('people')) }, 'Bring people in'),
            h('button', { class: 'ob2', onClick: () => csvImport('locations', () => go('places')) }, 'Bring locations in'),
            h('button', { class: 'ob2', onClick: () => csvImport('projects', () => go('projects')) }, 'Bring projects in')
          )
        ),
        sec(
          'Save everything to a folder',
          'One folder with your people, projects and locations as Excel files, all contact cards in one file, and a full backup. Handy before a big change, or to hand to someone.',
          h(
            'button',
            {
              class: 'ob2',
              onClick: async () => {
                const r = await api('saveEverything');
                if (r.cancelled) return;
                if (!(await need(r))) return;
                toast('Saved ' + r.files + ' files.', 6000);
              },
            },
            'Save everything'
          )
        ),
        sec(
          'Moving to a new computer',
          'Make a backup file, copy it over, and open it in Komanda there. Your settings can move too, on the Look and saving tab.',
          h(
            'div',
            { class: 'btns', style: { marginTop: 0, flexWrap: 'wrap' } },
            h('button', { class: 'ob2', onClick: () => show('backups') }, 'Go to Backups'),
            h('button', { class: 'ob2', onClick: () => restoreFlow() }, 'Open a backup file')
          )
        ),
      ];
    },
    maps: () => {
      const hold = h('div', { class: 'maphold' }, h('div', { class: 'hint' }, 'Checking the map service\u2026'));
      (async () => {
        const st = await api('mapStatus');
        const inp = h('input', {
          value: st.proxy || '',
          placeholder: st.builtIn || 'https://maps.your-domain.com',
          style: { width: '100%' },
        });
        const out = h('div', { class: 'hint', style: { marginTop: '8px' } });
        const dot = (ok, txt) =>
          h('div', { class: 'safe' + (ok ? '' : ' no') }, h('span', {}, ok ? '\u2713' : '!'), h('div', {}, h('div', { class: 'st' }, txt)));
        const check = async (url) => {
          out.textContent = 'Trying it\u2026';
          const r = await api('mapTestProxy', url);
          out.textContent = r.ok ? 'That worked. Maps are on.' : r.error;
          out.style.color = r.ok ? 'var(--ok)' : 'var(--amber)';
          return r.ok;
        };
        setKids(
          hold,
          st.off
            ? dot(false, 'Google maps are turned off, so the free OpenStreetMap maps are being used')
            : st.configured && !st.usingFallback
              ? dot(true, st.proxy ? 'Google maps are on, through your own map service' : 'Google maps are on')
              : dot(
                  false,
                  st.configured
                    ? 'The map service cannot be reached just now, so the free map is being used instead'
                    : 'No map service set, so the free map is being used'
                ),
          h(
            'div',
            { class: 'f', style: { marginTop: '10px' } },
            h('label', {}, 'Map service address'),
            inp,
            h(
              'div',
              { class: 'hint', style: { marginTop: '6px' } },
              'EF Komanda comes with a map service already set up, so there is nothing to do here. This box is for running your own instead: it holds the Google key so the app does not have to. Empty means the one that comes with the app.'
            )
          ),
          h(
            'div',
            { class: 'btns' },
            h(
              'button',
              {
                class: 'go',
                onClick: async () => {
                  const s = await api('mapSetProxy', inp.value.trim());
                  if (s && s.ok === false) {
                    out.textContent = s.error || 'That address could not be saved.';
                    out.style.color = 'var(--amber)';
                    return;
                  }
                  if (await check(inp.value.trim())) setTimeout(() => show('maps'), 700);
                },
              },
              'Save and test'
            ),
            h('button', { class: 'ob2', onClick: () => check(inp.value.trim()) }, 'Test only'),
            // The deliberate opt out, for anyone who would rather no address of theirs went to Google.
            st.off
              ? h(
                  'button',
                  {
                    class: 'ob2',
                    onClick: async () => {
                      await api('mapSetProxy', '');
                      show('maps');
                    },
                  },
                  'Turn Google maps back on'
                )
              : h(
                  'button',
                  {
                    class: 'ob2',
                    onClick: async () => {
                      await api('mapSetProxy', 'off');
                      show('maps');
                    },
                  },
                  'Use free maps only'
                )
          ),
          out,
          h(
            'div',
            { class: 'hint', style: { marginTop: '14px', lineHeight: '1.55' } },
            'The addresses you type are sent to the map service and on to Google, so they can be checked and put on the map. Nothing else leaves this computer: names, numbers, call times and the rest of your book never go anywhere. If the map service cannot be reached, the app quietly falls back to free OpenStreetMap maps and carries on.'
          )
        );
      })();
      return [hold];
    },
    backups: () => [h('div', { class: 'bkhold' }, h('div', { class: 'hint' }, 'Looking at your backup locations\u2026'))],
    about: () => {
      const grp = (title, lines) =>
        h(
          'div',
          { class: 'abgrp' },
          h('h4', {}, title),
          h(
            'ul',
            { class: 'ab' },
            lines.map((t) => h('li', {}, t))
          )
        );
      return [
        sec(
          'About',
          null,
          h(
            'div',
            { class: 'head' },
            h('img', { src: 'logo.png', style: { height: '54px' } }),
            h('div', {}, h('h3', {}, 'EF Komanda'), h('div', { class: 'hint' }, `Version ${about.version}  \u00b7  Made by Eyal Filkovsky`))
          ),
          h(
            'p',
            { class: 'sub' },
            'A free crew, cast and locations book for people who make films. Everything lives on your own computer. There is no server, no account and no subscription, and there never will be.'
          ),
          h(
            'div',
            { class: 'btns', style: { marginTop: 0 } },
            link('https://www.eyalf.com', 'eyalf.com'),
            h('a', { onClick: () => api('showData') }, 'Show my data file'),
            h('a', { onClick: whatsNew }, 'What is new'),
            h('a', { onClick: () => checkUpdatesBox() }, 'Check for updates'),
            h('a', { onClick: reportProblem }, 'Report a problem')
          ),
          h('div', { class: 'hint', style: { marginTop: '6px' } }, about.file)
        ),

        sec(
          'What it does',
          null,
          grp('People', [
            'Your whole crew and cast in one book, with phone, email, photo and the jobs each person does.',
            'Every person carries their history: which productions, which role, which days, so you can see who you have worked with and how often.',
            'Find people by job, department, tag or anything typed about them.',
            'Spot the same person entered twice and join the two records together.',
            'Bring people in from a spreadsheet, a CSV or a phone contact card, and send them back out the same way.',
          ]),
          grp('Projects', [
            'A production holds its shoot days, its crew and cast, its locations and what each is costing.',
            'Day rates and totals per person and per project, so a budget line is a lookup rather than a guess.',
            'Export the shoot days to a calendar file that Outlook, Apple Calendar or Google Calendar will read.',
          ]),
          grp('Call sheets', [
            'Build a call sheet for any shoot day. Crew, cast and locations arrive already filled in from the project.',
            'Sunrise, sunset, the weather and the nearest hospital are worked out from the location and the date.',
            'Scenes, call times, parking, safety notes, and a live preview of the printed page as you type.',
            'Three paper sizes and three layouts, including a big-print one for people reading it on set.',
            'Save as PDF or Word, or send it to the whole unit with a copy to yourself.',
            'Copy a day to make the next one, so day two takes a minute rather than an hour.',
          ]),
          grp('Credits', [
            'End credits built from the people who actually worked on the production, in billing order, with their real titles.',
            'A cast and crew list in the order and wording IMDb expects, ready to paste into a submission.',
            'Design the roll on screen: your own fonts, colours, card order and shape, from 16:9 to 9:16 to square.',
            'Send the roll to your editor as a file they can still edit on the timeline - Final Cut Pro XML or OpenTimelineIO - or export plain text or a picture.',
          ]),
          grp('Locations', [
            'Addresses, parking, access notes, photos and who to call, with the owner or manager attached to the place.',
            'See a location on a map before you send the unit there.',
            'Which productions have used a place, and how many days.',
          ])
        ),

        sec(
          'Safety and privacy',
          'What keeps a book full of other people\u2019s phone numbers out of trouble.',
          grp('Your data stays yours', [
            'Everything is in one file on your computer. Your book is never uploaded: there is no account, and no server that holds it.',
            'No sign-in, no telemetry, no adverts, nothing tracking what you do.',
            'A few things are looked up on the internet for you, without a button: an address you type (to suggest it and to put it on the map), the map pictures, and, on a call sheet, sunrise, weather and the nearest hospital for the shoot location.',
            'What goes out for a lookup is the address (or the location’s name when it has no address) and the shoot date, with a random install number that lets the map service limit heavy use. People’s names, phone numbers, pay and notes are never sent.',
            'Komanda also checks for a new version in the background (This computer has the switch), and sends an email only when you press Send.',
          ]),
          grp('The private half of the book', [
            'Pay rates, addresses, union status and personal notes are encrypted with AES-256-GCM and unlocked by your password.',
            'The password is turned into a key with scrypt and is never stored, so nobody - including the app - can read the private part without it.',
            'A printed recovery key is made once, at setup, as the only way back in if the password is lost.',
            'Lock the book from the menu or let it lock itself; the private fields go dark and the rest keeps working.',
          ]),
          grp('Not losing the work', [
            'Backups run on a schedule, when the app starts and when it closes, to as many folders as you like.',
            'Every backup is encrypted, verified against its own checksum after it is written, and older ones are thinned out rather than piling up.',
            'A safety copy is taken before anything destructive, and Undo puts the book back as it was.',
            'The book can be moved to another folder - a NAS, a synced drive - and the other EF tools follow it.',
          ])
        ),

        sec(
          'Where this is going',
          null,
          h(
            'p',
            { class: 'sub' },
            'EF Komanda is the middle of a set of tools, not the whole of it. The crew book is the part everything else leans on.'
          ),
          grp('In the works', [
            'EF Wrangler, for DITs on set: offloads with checksums that prove the copy matches the card, and reports you can hand to production. In development.',
            'EF Image Tool converts and resizes whole folders of photos on your PC, offline.',
            'A pro option later on, with a phone app and a web page that stay in step with the desktop, for people who want their book on set in their pocket. The free desktop app stays free and stays working with no internet.',
          ]),
          h('p', { class: 'hint' }, 'Suggestions are welcome and get read. Report a problem is above, or write from eyalf.com.')
        ),
      ];
    },
  };

  const TABS = [
    ['me', 'My profile'],
    ['look', 'Look and saving'],
    ['pc', 'This computer'],
    ['backups', 'Backups'],
    ['io', 'Import / Export'],
    ['maps', 'Maps'],
    ['pass', 'Password'],
    ['lists', 'My lists'],
    ['apps', 'Other apps'],
    ['about', 'About'],
  ];
  const body = h('div', { class: 'scroll' });
  const tabs = h('div', { class: 'tabs' });
  const show = (k) => {
    K.stab = k;
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === k));
    body.replaceChildren(...T[k]());
    if (k === 'backups') {
      const hold = body.querySelector('.bkhold');
      backupsSections().then((ns) => {
        if (hold.isConnected) setKids(hold, ...ns);
      });
    }
    if (k === 'me')
      profileTab(sec).then((n) => {
        if (K.stab === 'me') body.replaceChildren(...n);
      });
  };
  TABS.forEach(([k, t]) => tabs.append(h('button', { class: 'tab', 'data-k': k, onClick: () => show(k) }, t)));
  show(tab0 || K.stab || 'me');
  const find = h('input', { placeholder: 'Search settings', style: { maxWidth: '260px', marginBottom: '6px' } });
  // The tabs are built once for a search, not once per letter: two of them ask the main process
  // for the whole people list and the map status every time they are built. My profile and
  // Backups fill themselves in later, so they are offered as a button rather than searched.
  let built = null;
  const LATER = { me: /prof|sign|mail|send|smtp|name/, backups: /back|restor|sched|copy|safe/ };
  find.addEventListener(
    'input',
    debounce(() => {
      const t = find.value.trim().toLowerCase();
      if (!t) {
        built = null;
        return show(K.stab || 'me');
      }
      tabs.querySelectorAll('.tab').forEach((x) => x.classList.remove('on'));
      if (!built) built = TABS.filter(([k]) => !LATER[k]).flatMap(([k]) => T[k]());
      const jump = TABS.filter(([k, title]) => LATER[k] && (title.toLowerCase().includes(t) || LATER[k].test(t))).map(([k, title]) =>
        h(
          'div',
          { class: 'card sset' },
          h('h3', {}, title),
          h(
            'button',
            {
              class: 'ob2 sm',
              onClick: () => {
                find.value = '';
                built = null;
                show(k);
              },
            },
            'Open ' + title
          )
        )
      );
      const hits = [...jump, ...built.filter((n) => n.textContent.toLowerCase().includes(t))];
      body.replaceChildren(...(hits.length ? hits : [h('div', { class: 'empty' }, 'No setting like that. Try another word.')]));
    }, 200)
  );
  return h('div', { class: 'page' }, h('div', { class: 'eye' }, 'Settings'), h('h2', {}, 'Settings'), find, tabs, body);
}
function showKey(rk, text) {
  modal(
    'Recovery key',
    h(
      'div',
      {},
      h('p', { class: 'sub' }, text),
      h('div', { class: 'rk' }, rk),
      h(
        'div',
        { class: 'btns', style: { marginTop: 0 } },
        h('button', { class: 'ob2', onClick: () => copyText(rk) }, 'Copy'),
        h('button', { class: 'ob2', onClick: () => printKey(rk) }, 'Print')
      ),
      h('div', { class: 'note', style: { marginTop: '10px' } }, RK_WORDS)
    )
  );
}
