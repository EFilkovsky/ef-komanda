// Settings and About.
const _DON = { paypal: { n: 'PayPal', f: (a) => 'https://paypal.me/filkove' + (a ? '/' + a : '') }, venmo: { n: 'Venmo', f: (a) => 'https://venmo.com/u/EyalF' + (a ? '?txn=pay&amount=' + a : '') }, cashapp: { n: 'Cash App', f: (a) => 'https://cash.app/$EyalF' + (a ? '/' + a : '') } };
async function pageSettings() {
  const st = K.status; const about = await api('about'); const apps = await api('otherApps');
  const look = h('div', { class: 'chips' }, [['eye', 'eyal', "Eyal's Theme"], ['l', 'light', 'Light'], ['d', 'dark', 'Dark']].map(([, k, t]) => h('button', { class: 'c' + (K.theme === k ? ' on' : ''), onClick: async () => { K.theme = k; await api('setTheme', k); applyTheme(); look.querySelectorAll('.c').forEach((c) => c.classList.toggle('on', c.textContent === t)); } }, t)));
  const pwBox = h('div', {});
  if (!st.hasPassword) {
    const p1 = h('input', { type: 'password', placeholder: 'New password' }), p2 = h('input', { type: 'password', placeholder: 'Again' }); const m = strengthMeter(); const e = h('div', { class: 'err' }); p1.addEventListener('input', () => m.set(p1.value));
    pwBox.append(h('div', { class: 'note' }, 'No password yet. Pay, private notes and locked backups need one.'), h('div', { class: 'row' }, p1, p2), m.el, e, h('button', { class: 'go sm', onClick: async () => { if (p1.value !== p2.value) { e.textContent = 'The two passwords do not match.'; return; } const r = await api('setupPassword', p1.value); if (!r.ok) { e.textContent = r.error; return; } K.status = await api('status'); showSetup(1, { rk: r.recoveryKey }); } }, 'Make password'));
  } else {
    const o = h('input', { type: 'password', placeholder: 'Current password' }), n = h('input', { type: 'password', placeholder: 'New password' }); const m = strengthMeter(); const e = h('div', { class: 'err' }); n.addEventListener('input', () => m.set(n.value));
    pwBox.append(h('div', { class: 'row' }, o, n), m.el, e, h('div', { class: 'btns', style: { marginTop: 0 } }, h('button', { class: 'go sm', onClick: async () => { const r = await api('changePassword', o.value, n.value, false); if (!r.ok) { e.textContent = r.error; return; } showKey(r.recoveryKey, 'Password changed. Here is your new recovery key.'); } }, 'Change password'),
      h('button', { class: 'ob2 sm', onClick: async () => { const pw = await askBox('New recovery key', 'Type your password to make a new key', ''); if (!pw) return; const r = await api('newRecoveryKey', pw); if (!r.ok) return toast(r.error); showKey(r.recoveryKey, 'Here is your new recovery key. The old one no longer works.'); } }, 'Make a new recovery key'),
      h('button', { class: 'ob2 sm', onClick: () => lockNow(false) }, 'Lock now'), h('button', { class: 'ob2 sm', onClick: () => lockNow(true) }, 'Log out')), h('div', { class: 'hint', style: { marginTop: '8px' } }, RK_WORDS));
  }
  const lists = h('div', { class: 'ulist' }); const LN = [['kinds', 'Location kinds'], ['tagsPlaces', 'Location tags'], ['tagsPeople', 'People tags'], ['jobs', 'Jobs'], ['depts', 'Departments']];
  const sel = h('select', {}, LN.map(([k, t]) => h('option', { value: k }, t))); const add = h('input', { placeholder: 'Add to this list', style: { maxWidth: '200px' } });
  const drawLists = () => { const k = sel.value; const items = ((K.lists.custom || {})[k] || []).slice().sort((a, b) => a.localeCompare(b));
    lists.replaceChildren(...(items.length ? items.map((x) => h('span', { class: 'tag' }, x.replace(/^\|/, '').replace('|', ' · '), h('b', { class: 'x', title: 'Remove', onClick: async () => { await api('listRemove', k, x); await loadLists(); drawLists(); } }, '×'))) : [h('span', { class: 'hint' }, 'Nothing added yet.')])); };
  const doAdd = async () => { const v = add.value.trim(); if (v) { await listAdd(sel.value, sel.value === 'jobs' ? '|' + v : v); add.value = ''; drawLists(); } };
  add.addEventListener('keydown', (e) => e.key === 'Enter' && doAdd()); sel.addEventListener('change', drawLists); drawLists();
  const listBox = h('div', {}, h('div', { class: 'btns', style: { marginTop: 0, marginBottom: '4px' } }, sel, add, h('button', { class: 'ob2 sm', onClick: doAdd }, 'Add')), lists);
  const alw = h('input', { type: 'checkbox', checked: alwaysSave() ? true : null, onChange: (e) => localStorage.setItem('always_save', e.target.checked ? '1' : '0') });
  const sec = (title, sub, ...kids) => h('div', { class: 'card sset' }, h('h3', {}, title), sub ? h('div', { class: 'hint', style: { marginBottom: '8px' } }, sub) : null, ...kids);
  const reset = h('button', { class: 'ob2 sm', onClick: async () => { if (!(await confirmBox('Reset all settings?', 'This puts the look, saving choices and table column layouts back the way they were at the start. Your people, projects, locations, password, backups and My lists stay as they are.', 'Reset settings', 'Cancel'))) return;
    await api('setTheme', 'eyal'); K.theme = 'eyal'; applyTheme(); ['always_save'].forEach((k) => localStorage.removeItem(k)); Object.keys(localStorage).filter((k) => k.startsWith('cols_')).forEach((k) => localStorage.removeItem(k)); toast('Settings are back to the start.'); go('settings'); } }, 'Reset all settings');
  const T = { look: () => [sec('Look', 'Pick the colors for the app.', look), sec('Saving', null, h('label', { class: 'cb' }, alw, 'Always save my changes when I leave a page, without asking'), h('div', { class: 'hint' }, 'Komanda also saves open changes by itself every 15 minutes.')),
      sec('Start over', 'Puts the look, saving choices and table columns back to the start. Your data is not touched.', reset)],
    pass: () => [sec('Password and recovery key', null, pwBox)],
    lists: () => [sec('My lists', 'Kinds, tags, jobs and departments you added. Remove one here if you typed it by mistake.', listBox)],
    apps: () => [sec('Your other apps', 'All EF apps share one people book, so a person you add in one shows up in the others.', ...apps.map((a) => h('div', { class: 'pl' }, h('span', { class: 'dot ' + (a.found ? '' : 'amber') }), h('div', { class: 't' }, h('b', {}, a.name), h('span', { class: 'p' }, a.found ? 'Found on this PC' : 'Not found on this PC')), a.found ? h('a', { onClick: () => api('openApp', a.path) }, 'Open') : h('a', { onClick: () => api('openUrl', a.page) }, 'Get it'))))],
    about: () => [sec('About', null, h('div', { class: 'head' }, h('img', { src: 'logo.png', style: { height: '54px' } }), h('div', {}, h('h3', {}, 'EF Komanda'), h('div', { class: 'hint' }, `Version ${about.version}  ·  Made by Eyal Filkovsky`))),
        h('p', { class: 'sub' }, 'EF Komanda is a free crew and locations book for film and video people. It keeps everything on your PC. No server. No account.'),
        h('div', { class: 'btns', style: { marginTop: 0 } }, link('https://www.eyalf.com', 'eyalf.com'), h('a', { onClick: () => api('showData') }, 'Show my data file')), h('div', { class: 'hint', style: { marginTop: '6px' } }, about.file)),
      sec('Keep it free', 'EF Komanda is free. If it helps you, you can give a little.', h('div', { class: 'btns', style: { marginTop: 0 } }, link(DONATE_URL, 'Donate')))] };
  const TABS = [['look', 'Look and saving'], ['pass', 'Password'], ['lists', 'My lists'], ['apps', 'Other apps'], ['about', 'About and donate']];
  const body = h('div', { class: 'scroll' }); const tabs = h('div', { class: 'tabs' });
  const show = (k) => { K.stab = k; tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.k === k)); body.replaceChildren(...T[k]()); };
  TABS.forEach(([k, t]) => tabs.append(h('button', { class: 'tab', 'data-k': k, onClick: () => show(k) }, t))); show(K.stab || 'look');
  return h('div', { class: 'page' }, h('div', { class: 'eye' }, 'Settings'), h('h2', {}, 'Settings'), tabs, body);
}
function showKey(rk, text) { modal('Recovery key', h('div', {}, h('p', { class: 'sub' }, text), h('div', { class: 'rk' }, rk), h('div', { class: 'btns', style: { marginTop: 0 } }, h('button', { class: 'ob2', onClick: () => copyText(rk) }, 'Copy'), h('button', { class: 'ob2', onClick: () => printKey(rk) }, 'Print')), h('div', { class: 'note', style: { marginTop: '10px' } }, RK_WORDS))); }
