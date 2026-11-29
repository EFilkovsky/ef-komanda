// Starts the app and moves between screens.
function applyTheme() { document.body.classList.toggle('light', K.theme === 'light'); document.body.classList.toggle('dark', K.theme === 'dark'); }
const PAGES = { people: pagePeople, projects: pageProjects, places: pagePlaces, backups: pageBackups, settings: pageSettings, dupes: pageDupes };
const NAVS = [['people', 'People'], ['projects', 'Projects'], ['places', 'Places'], ['backups', 'Backups'], ['settings', 'Settings']];
let navToken = 0;
async function go(page, param) {
  K.page = page; K.param = param; const tok = ++navToken; const host = $('.main'); if (!host) return;
  let node; try { node = page === 'person' ? await pagePerson(param) : page === 'project' ? await pageProject(param) : page === 'place' ? await pagePlace(param) : await PAGES[page](); }
  catch (e) { node = h('div', { class: 'empty' }, 'Something went wrong: ' + e.message); }
  if (tok !== navToken) return; host.replaceChildren(node);
  document.querySelectorAll('.n').forEach((n) => n.classList.toggle('on', n.dataset.k === (page === 'person' || page === 'dupes' ? 'people' : page === 'project' ? 'projects' : page === 'place' ? 'places' : page)));
}
async function shell() {
  const apps = await api('otherApps'); const bo = await api('backupOverview'); const worst = bo.places.find((p) => p.color === 'red') || bo.places.find((p) => p.color === 'amber');
  const side = h('div', { class: 'side' }, h('div', { class: 'brand' }, h('img', { src: 'logo.png' }), h('div', {}, h('b', {}, 'EF Komanda'), h('small', {}, 'Your crew book'))),
    h('div', { class: 'nav' }, NAVS.map(([k, t]) => h('button', { class: 'n', 'data-k': k, onClick: () => go(k) }, t))),
    h('div', { class: 'open' }, h('h4', {}, 'Open'), apps.map((a) => h('button', { class: 'ob' + (a.found ? '' : ' off'), title: a.found ? 'Open ' + a.name : a.name + ' is not on this PC', onClick: () => (a.found ? api('openApp', a.path) : api('openUrl', a.page)) }, a.name.replace('EF ', ''))),
      h('div', { class: 'stat' }, K.status.unlocked ? h('b', {}, 'Unlocked') : h('b', { class: 'amber' }, K.status.hasPassword ? 'Locked view' : 'No password'), h('br'), bo.places.length ? (worst ? h('b', { class: worst.color }, 'Backup needs a look') : h('b', {}, 'Backups are fine')) : h('b', { class: 'amber' }, 'No backup place yet'))));
  mount(h('div', { style: { display: 'flex', width: '100%' } }, side, h('div', { class: 'main' })));
}
async function start() {
  K.status = await api('status'); K.theme = K.status.theme === 'eyal' ? 'eyal' : K.status.theme; applyTheme();
  if (!K.status.setupDone && !K.status.hasPassword) return showSetup(0);
  if (K.status.hasPassword && !K.status.unlocked && !K.status.skipped) { const r = await api('tryRemember'); if (r.ok) { K.status = await api('status'); } else return showUnlock(); }
  await shell(); go(K.page && !['person', 'project', 'place'].includes(K.page) ? K.page : 'people');
  api('backupAuto').catch(() => {});
}
window.addEventListener('DOMContentLoaded', start);
