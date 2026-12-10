// The landing page. One screen, no scrolling, and only things worth acting on.
// What goes where follows the usual dashboard rule: the thing that matters most is the
// largest and sits top left, the least important bottom right.
async function pageHome() {
  const H = await api('home');
  // The backup line and the greeting are not part of status(); ask the two places that know.
  const bo = (await api('backupOverview')) || {};
  const me = (await api('profileGet')) || {};
  const medalsNow = await api('medals').catch(() => null);
  const bplaces = bo.places || [];
  const backup = {
    ok: bplaces.length > 0 && !!bo.lastAny && !bplaces.some((p) => p.color === 'red'),
    when: bo.lastAny ? 'Last copy saved ' + new Date(bo.lastAny).toLocaleString() : '',
  };
  const page = h('div', { class: 'page home' });
  // Open Create Call Sheet on this project and this day. The page keeps "the day I was on" per project.
  const openSheet = (pid, date) => {
    if (date) localStorage.setItem('cs_date_' + pid, date);
    go('mkcs', pid);
  };

  const fd = (d) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const partOfDay = () => {
    const n = new Date().getHours();
    return n < 12 ? 'Good morning' : n < 18 ? 'Good afternoon' : 'Good evening';
  };
  const card = (title, more, ...kids) =>
    h(
      'div',
      { class: 'hcard' },
      h('div', { class: 'ch' }, title, more ? h('a', { class: 'more', onClick: more[1] }, more[0] + ' ›') : null),
      ...kids
    );
  // one: the word for one of them. "1 call sheet", not "1 call sheets".
  const stat = (n, one, many) => h('div', { class: 'hstat' }, h('b', {}, String(n)), h('span', {}, n === 1 ? one : many));

  // ---- the next shoot day, or the gap where it would be
  const n = H.next;
  const when = n ? (n.inDays === 0 ? 'Today' : n.inDays === 1 ? 'Tomorrow' : `In ${n.inDays} days`) : '';
  const d = n ? new Date(n.date + 'T00:00:00') : null;
  const timeBox = (label, value) =>
    h('div', { class: 'tbox' }, h('div', { class: 'hint' }, label), h('div', { class: 'tv' }, value || '—'));

  const nextCard = n
    ? h(
        'div',
        { class: 'hcard next' },
        h(
          'div',
          { class: 'ch' },
          'YOUR NEXT SHOOT DAY · ' + when.toUpperCase(),
          h(
            'a',
            { class: 'more', onClick: () => openSheet(n.pid, n.date) },
            (n.hasSheet ? 'Open the call sheet' : 'Make the call sheet') + ' ›'
          )
        ),
        h(
          'div',
          { class: 'nrow' },
          h(
            'div',
            { class: 'ndate' },
            h('div', { class: 'dow' }, d.toLocaleDateString(undefined, { weekday: 'long' })),
            h('div', { class: 'dnum' }, String(d.getDate())),
            h('div', { class: 'dmon' }, d.toLocaleDateString(undefined, { month: 'long' })),
            n.dayCount > 1 ? h('div', { class: 'hint' }, `Day ${n.dayNo} of ${n.dayCount}`) : null
          ),
          h(
            'div',
            { class: 'nbody' },
            h('div', { class: 'nproj' }, n.project),
            h(
              'div',
              { class: 'hint' },
              n.location ? [n.location.name, n.location.address].filter(Boolean).join(' · ') : 'No location on the sheet yet'
            ),
            h(
              'div',
              { class: 'tboxes' },
              // fmtT (callsheet.js) writes a time in the clock chosen in Settings, as the sheet does
              timeBox('Crew call', fmtT(n.times.crew_call)),
              timeBox('Shooting call', fmtT(n.times.shoot_call)),
              timeBox('Sunrise / sunset', [n.auto.sunrise, n.auto.sunset].filter(Boolean).map(fmtT).join('  ·  ')),
              h('div', { class: 'tbox grow' }, h('div', { class: 'hint' }, 'Weather'), h('div', { class: 'tw' }, n.auto.weather || '—'))
            ),
            h(
              'div',
              { class: 'nwho' },
              h('span', {}, h('b', {}, String(n.crewCalled)), ' crew called'),
              h('span', {}, h('b', {}, String(n.castCalled)), ' cast called'),
              n.noTime ? h('span', { class: 'warn' }, `● ${plural(n.noTime, 'person has', 'people have')} no call time yet`) : null
            )
          )
        )
      )
    : h(
        'div',
        { class: 'hcard next' },
        h('div', { class: 'ch' }, 'YOUR NEXT SHOOT DAY'),
        h(
          'div',
          { class: 'empty' },
          'No shoot days ahead. Add days to a project and the next one shows up here.',
          h('div', { class: 'btns' }, h('button', { class: 'go', onClick: () => go('projects') }, 'Open Projects'))
        )
      );

  // ---- only what can be acted on
  const needsCard = card(
    'NEEDS YOU',
    null,
    H.needs.length
      ? h(
          'div',
          { class: 'needs' },
          H.needs.map((x) =>
            h(
              'button',
              { class: 'need' + (x.tone === 'warn' ? ' warn' : ''), onClick: () => go(...x.go) },
              h('b', {}, String(x.n)),
              h('span', {}, x.text),
              h('span', { class: 'arr' }, '›')
            )
          )
        )
      : h('div', { class: 'allgood' }, h('span', {}, '✓'), 'Nothing is waiting on you.')
  );

  // ---- the days after the next one
  const comingCard = card(
    'COMING UP',
    ['All projects', () => go('projects')],
    H.coming.length > 1
      ? h(
          'div',
          { class: 'coming' },
          H.coming.map((c) =>
            h(
              'button',
              { class: 'cday', onClick: () => openSheet(c.pid, c.date) },
              h(
                'div',
                { class: 'cd' },
                h('span', {}, new Date(c.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase()),
                h('b', {}, new Date(c.date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }))
              ),
              h('div', { class: 'cp' }, h('div', {}, c.project), h('div', { class: 'hint' }, c.location || '—')),
              h(
                'div',
                { class: 'cr' },
                h('div', {}, fmtT(c.call)),
                h('div', { class: 'hint' }, c.hasSheet ? 'sheet ready' : 'no sheet yet')
              )
            )
          )
        )
      : h('div', { class: 'hint' }, 'Nothing else booked in.')
  );

  // ---- the book at a glance
  const { counts: C, depts } = H;
  const top = depts.length ? depts[0].n : 1;
  const bookCard = card(
    'YOUR BOOK',
    ['People', () => go('people')],
    h('div', { class: 'big' }, h('b', {}, String(C.people)), h('span', {}, C.people === 1 ? 'person' : 'people')),
    // The bar is the crew and the cast side by side, each as wide as its count: with no cast, all of
    // it is crew. With neither, it is an empty grey bar, not two equal halves.
    h(
      'div',
      { class: 'split', style: C.crew || C.cast ? {} : { background: 'var(--line)' } },
      h('i', { style: { flex: String(C.crew || 0) } }),
      h('u', { style: { flex: String(C.cast || 0) } })
    ),
    h('div', { class: 'legend' }, h('span', { class: 'crew' }, `${C.crew} crew`), h('span', { class: 'cast' }, `${C.cast} cast`)),
    h(
      'div',
      { class: 'srow' },
      stat(C.locations, 'location', 'locations'),
      stat(C.projects, 'project', 'projects'),
      stat(C.callsheets, 'call sheet', 'call sheets')
    ),
    depts.length
      ? h(
          'div',
          { class: 'sub2' },
          h('div', { class: 'hint' }, 'WHO YOU WORK WITH MOST'),
          depts.map((x) =>
            h(
              'div',
              { class: 'bar' },
              h('span', {}, x.name),
              h('i', {}, h('u', { style: { width: Math.round((x.n / top) * 100) + '%' } })),
              h('em', {}, String(x.n))
            )
          )
        )
      : null
  );

  // ---- the quiet reassurances, bottom right
  const line = (ok, title, sub) =>
    h(
      'div',
      { class: 'safe' + (ok ? '' : ' no') },
      h('span', {}, ok ? '✓' : '!'),
      h('div', {}, h('div', { class: 'st' }, title), h('div', { class: 'hint' }, sub))
    );
  const safeCard = card(
    'SAFE AND SOUND',
    ['Backups', () => go('backups')],
    line(
      backup.ok,
      backup.ok ? 'Your book is backed up' : bplaces.length ? 'Your backup needs a look' : 'No backup yet',
      backup.ok
        ? backup.when
        : bplaces.length
          ? backup.when || 'No copy has been saved there yet'
          : 'A copy somewhere else is the one thing that cannot be undone later'
    ),
    line(
      H.unlocked,
      H.unlocked ? 'Private half unlocked' : 'Private half locked',
      H.unlocked ? 'Pay, addresses and notes are readable while you work' : 'Unlock to see pay, addresses and notes'
    ),
    h(
      'div',
      { class: 'sub2' },
      h('div', { class: 'hint' }, 'THIS MONTH'),
      h('div', { class: 'srow' }, stat(H.month.days, 'shoot day', 'shoot days'), stat(H.month.added, 'person added', 'people added'))
    ),
    homeMedals(medalsNow)
  );

  const needs = H.needs.reduce((a, x) => a + x.n, 0);
  topStats([
    ...(n
      ? [
          [
            n.inDays === 0 ? 'Today' : n.inDays,
            n.inDays === 0 ? 'is a shoot day' : n.inDays === 1 ? 'day to the next shoot' : 'days to the next shoot',
          ],
        ]
      : []),
    [C.people, C.people === 1 ? 'person' : 'people'],
    [C.projects, C.projects === 1 ? 'project' : 'projects'],
    ...(H.needs.length ? [[needs, needs === 1 ? 'thing needs you' : 'things need you']] : []),
  ]);

  page.replaceChildren(
    h(
      'div',
      { class: 'hhead' },
      h('h1', {}, partOfDay() + (String(me.first || '').trim() ? ', ' + String(me.first).trim() : '')),
      h('div', { style: { flex: 1 } }),
      h('button', { class: 'go', onClick: () => go('mkcs') }, '+ New call sheet'),
      h('button', { class: 'ob2', onClick: () => go('person', 'new') }, '+ Add person'),
      h('button', { class: 'ob2', onClick: () => go('projects') }, '+ New project')
    ),
    h('div', { class: 'hrow a' }, nextCard, needsCard),
    h('div', { class: 'hrow b' }, comingCard, bookCard, safeCard)
  );
  return page;
}
