// Starts the app and moves between screens.
// Match Windows has no colors of its own: it shows Light or Dark, as Windows is set right now, and
// Light when Windows gives no answer (look-picker.md, section 7).
const windowsDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
const shownLook = () => (K.theme === 'windows' ? (windowsDark() ? 'dark' : 'light') : K.theme);
function applyTheme() {
  const t = shownLook();
  document.body.classList.toggle('light', t === 'light');
  document.body.classList.toggle('dark', t === 'dark');
  if (K.lookRefresh) K.lookRefresh(); // the Look card in Settings, when it is on screen
}
if (window.matchMedia) {
  const q = window.matchMedia('(prefers-color-scheme: dark)');
  if (q.addEventListener) q.addEventListener('change', () => K.theme === 'windows' && applyTheme());
}
const PAGES = {
  home: pageHome,
  people: pagePeople,
  crew: (x) => pagePeople('crew'),
  cast: (x) => pagePeople('cast'),
  projects: pageProjects,
  places: pagePlaces,
  backups: () => pageSettings('backups'),
  settings: pageSettings,
  dupes: pageDupes,
  mkcs: pageMakeSheet,
  mkcr: pageMakeCredits,
};
const NAVS = [
  ['home', 'Home'],
  ['people', 'People'],
  ['cast', 'Cast', 'sub'],
  ['crew', 'Crew', 'sub'],
  ['places', 'Locations'],
  ['projects', 'Projects'],
  ['settings', 'Settings'],
];
let navToken = 0;
async function go(page, param) {
  if (!(await leaveOk())) return;
  if (K.draftKey) {
    localStorage.removeItem(K.draftKey);
    K.draftKey = null;
    clearInterval(K.draftTimer);
  }
  K.page = page;
  K.param = param;
  topStats([]);
  if (PAGES[page]) localStorage.setItem('last_page', page);
  const tok = ++navToken;
  const host = $('.main');
  if (!host) return;
  let node;
  try {
    node =
      page === 'person'
        ? await pagePerson(param)
        : page === 'project'
          ? await pageProject(param)
          : page === 'place'
            ? await pagePlace(param)
            : await PAGES[page](param);
  } catch (e) {
    node = h('div', { class: 'empty' }, 'Something went wrong: ' + e.message);
  }
  if (tok !== navToken) return;
  host.replaceChildren(node);
  refreshNavCounts();
  document
    .querySelectorAll('.n')
    .forEach((n) =>
      n.classList.toggle(
        'on',
        n.dataset.k ===
          (page === 'person' || page === 'dupes'
            ? 'people'
            : page === 'project'
              ? 'projects'
              : page === 'place'
                ? 'places'
                : page === 'backups'
                  ? 'settings'
                  : page)
      )
    );
}
const APP_ICON = { imagetool: 'EF_Image_Tool_512.png', dubldit: 'EF_Dubldit_512.png', opys: 'EF_Opys_512.png' };
async function sideBits() {
  const apps = await api('otherApps');
  const bo = await api('backupOverview');
  const worst = bo.places.find((p) => p.color === 'red') || bo.places.find((p) => p.color === 'amber');
  return [
    h('h4', {}, 'Open'),
    ...apps.map((a) =>
      h(
        'button',
        {
          class: 'ob' + (a.found ? '' : ' off'),
          title: a.found ? 'Open ' + a.name + ' (or bring it to the front)' : a.name + ' is not on this PC. Click to get it.',
          onClick: () => (a.found ? api('openApp', a.id) : api('openUrl', a.page)),
        },
        h('img', { src: 'appicons/' + APP_ICON[a.id], alt: '' }),
        h('span', {}, a.name.replace('EF ', ''))
      )
    ),
    h(
      'div',
      { class: 'stat' },
      K.status.unlocked ? h('b', {}, 'Unlocked') : h('b', { class: 'amber' }, K.status.hasPassword ? 'Locked view' : 'No password'),
      h('br'),
      bo.places.length
        ? worst
          ? h('b', { class: worst.color }, 'Backup needs a look')
          : h('b', {}, 'Backups are fine')
        : h('b', { class: 'amber' }, 'No backup location yet')
    ),
  ];
}
async function refreshSide() {
  const o = $('.open');
  if (o) o.replaceChildren(...(await sideBits()));
}
async function lockNow(forget) {
  if (!(await leaveOk())) return;
  await api('lockNow', forget);
  K.status = await api('status');
  K.skipRemember = true;
  start();
}
// The mask mark with Komanda's badge on it, for the name block. The badge files are Design's, cut
// from the final icon: 21 px at 100% screen scale, 42 at 200%, 63 at 300% (design-specs\app-badges.md).
function markWithBadge() {
  const badge = h('img', { class: 'bdg', src: 'img/komanda-badge-21.png', alt: '' });
  badge.srcset = 'img/komanda-badge-21.png 1x, img/komanda-badge-42.png 2x, img/komanda-badge-63.png 3x';
  return h('span', { class: 'mk' }, h('img', { class: 'mark', src: 'logo.png', alt: '' }), badge);
}
async function shell() {
  const navBtn = ([k, t, sub]) =>
    h(
      'button',
      { class: 'n' + (sub ? ' sub' : ''), 'data-k': k, title: t, onClick: () => go(k) },
      sub ? h('span', { class: 'ic' }) : navIcon(k),
      h('span', { class: 'lb' }, t),
      h('span', { class: 'ct', 'data-ct': k })
    );
  const colb = h('button', { class: 'colb', title: 'Make the menu narrow or wide again (Ctrl+B)', onClick: toggleSide });
  const side = h(
    'div',
    { class: 'side' },
    h('div', { class: 'brand' }, markWithBadge(), h('div', {}, h('b', {}, 'EF Komanda'), h('small', {}, 'Your crew book'))),
    h('div', { class: 'nav' }, NAVS.map(navBtn)),
    h('div', { class: 'create' }, h('h4', {}, 'Create'), h('div', { class: 'nav' }, CREATES.map(navBtn))),
    h('div', { class: 'open' }, ...(await sideBits())),
    colb
  );
  const hasPw = K.status.hasPassword;
  const top = h(
    'div',
    { class: 'topbar' },
    h('div', { class: 'tstats' }),
    h('span', { class: 'sp' }),
    K.status.unlocked ? h('span', { class: 'pill ok' }, 'Unlocked') : null,
    hasPw
      ? h(
          'button',
          { class: 'ob2 sm', title: 'Lock now. Your sign in stays remembered for next time.', onClick: () => lockNow(false) },
          'Lock'
        )
      : h('button', { class: 'ob2 sm', onClick: () => go('settings') }, 'Make a password'),
    hasPw ? h('button', { class: 'ob2 sm', title: 'Lock and forget my saved sign in', onClick: () => lockNow(true) }, 'Log out') : null,
    h('button', { class: 'ob2 sm acc', title: 'EF Komanda is free. Chip in if it helps you.', onClick: () => donateBox() }, 'Donate')
  );
  const foot = h(
    'div',
    { class: 'foot' },
    h('span', {}, 'EF Komanda is free. Made by Eyal Filkovsky.'),
    link('https://www.eyalf.com', 'eyalf.com')
  );
  mount(
    h(
      'div',
      { style: { display: 'flex', width: '100%', height: '100%' } },
      side,
      h('div', { class: 'col' }, top, h('div', { class: 'main' }), foot)
    )
  );
}
async function start() {
  K.status = await api('status');
  K.theme = K.status.theme;
  K.lookFailed = !!K.status.lookFailed;
  applyTheme();
  if (!K.status.setupDone && !K.status.hasPassword) return showSetup(0);
  if (K.status.hasPassword && !K.status.unlocked && !K.status.skipped) {
    if (K.skipRemember) {
      K.skipRemember = false;
      return showUnlock();
    }
    const r = await api('tryRemember');
    if (r.ok) {
      K.status = await api('status');
    } else return showUnlock();
  }
  await shell();
  await loadLists();
  applySide();
  if (!K.page || ['person', 'project', 'place'].includes(K.page)) K.page = localStorage.getItem('last_page') || 'home';
  go(PAGES[K.page] ? K.page : 'people');
  afterStart();
  api('backupAuto').catch(() => {});
}
window.addEventListener('DOMContentLoaded', start);

// People, Cast and Crew each carry their count in the sidebar, so the split is visible
// without opening anything. One call, cached for a few seconds, since go() runs it often.
let navCountAt = 0,
  navCounts = null;
// After a change to the book: ask again now, not in up to five seconds and not only when a page opens.
function navCountsNow() {
  navCountAt = 0;
  return refreshNavCounts();
}
async function refreshNavCounts() {
  const show = () => {
    if (!navCounts) return;
    for (const [k, v] of Object.entries(navCounts)) {
      const el = document.querySelector(`[data-ct="${k}"]`);
      if (el) el.textContent = v ? String(v) : '';
    }
  };
  show();
  if (Date.now() - navCountAt < 5000) return;
  navCountAt = Date.now();
  try {
    const c = await api('navCounts');
    if (c && c.ok !== false) navCounts = { people: c.people, crew: c.crew, cast: c.cast };
    show();
  } catch {
    /* the sidebar is not worth an error */
  }
}
