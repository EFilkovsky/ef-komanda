// Settings and About.
const DON = { paypal: { n: 'PayPal', f: (a) => 'https://paypal.me/filkove' + (a ? '/' + a : '') }, venmo: { n: 'Venmo', f: (a) => 'https://venmo.com/u/EyalF' + (a ? '?txn=pay&amount=' + a : '') }, cashapp: { n: 'Cash App', f: (a) => 'https://cash.app/$EyalF' + (a ? '/' + a : '') } };
function donateCards() {
  return h('div', { class: 'don' }, Object.entries(DON).map(([k, d]) => { let amt = '5'; const img = h('img', { src: `qr/${k}_${amt}.png`, alt: d.n + ' code' }); const bar = h('div', { class: 'amts' });
    const set = (a) => { amt = a; img.src = `qr/${k}_${a}.png`; bar.querySelectorAll('.c').forEach((c) => c.classList.toggle('on', c.dataset.a === a)); };
    ['3', '5', '10', 'other'].forEach((a) => bar.append(h('button', { class: 'c' + (a === amt ? ' on' : ''), 'data-a': a, onClick: () => set(a) }, a === 'other' ? 'Other' : '$' + a)));
    return h('div', { class: 'dc' }, h('h4', {}, d.n), bar, img, h('div', { style: { marginTop: '8px' } }, h('button', { class: 'ob2 sm', onClick: () => api('openUrl', d.f(amt === 'other' ? '' : amt)) }, 'Give with ' + d.n))); }));
}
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
  const lists = h('div', {}); const lq = h('input', { placeholder: 'Search my lists' });
  const LN = [['kinds', 'Place kinds'], ['tagsPlaces', 'Place tags'], ['tagsPeople', 'People tags'], ['jobs', 'Jobs I added'], ['depts', 'Departments I added']];
  const drawLists = () => { const t = lq.value.toLowerCase(); lists.replaceChildren(...LN.map(([k, title]) => { const items = ((K.lists.custom || {})[k] || []).slice().sort((a, b) => a.localeCompare(b)).filter((x) => !t || x.toLowerCase().includes(t)); const add = h('input', { placeholder: 'Add to this list', style: { maxWidth: '260px' } });
    const doAdd = async () => { const v = add.value.trim(); if (v) { await listAdd(k, k === 'jobs' ? '|' + v : v); drawLists(); } };
    add.addEventListener('keydown', (e) => e.key === 'Enter' && doAdd());
    return h('div', { class: 'card' }, h('b', {}, title), h('div', { class: 'tags' }, items.length ? items.map((x) => h('span', { class: 'tag' }, x.replace(/^\|/, '').replace('|', '  ·  '), h('b', { class: 'x', title: 'Remove', onClick: async () => { await api('listRemove', k, x); await loadLists(); drawLists(); } }, '×'))) : h('span', { class: 'hint' }, 'Nothing added yet. The standard list is always there.')),
      h('div', { class: 'btns', style: { marginTop: 4 } }, add, h('button', { class: 'ob2 sm', onClick: doAdd }, 'Add'))); })); };
  lq.addEventListener('input', drawLists); drawLists();
  const alw = h('input', { type: 'checkbox', checked: alwaysSave() ? true : null, onChange: (e) => localStorage.setItem('always_save', e.target.checked ? '1' : '0') });
  return h('div', { class: 'page' }, h('div', { class: 'eye' }, 'Settings'), h('h2', {}, 'Settings and About'), h('div', { class: 'scroll' },
    h('h3', { class: 'l' }, 'Look'), look, h('h3', { class: 'l' }, 'Password and key'), pwBox,
    h('h3', { class: 'l' }, 'Saving'), h('label', { class: 'cb' }, alw, 'Always save my changes when I leave a page, without asking'), h('div', { class: 'hint' }, 'Komanda also saves open changes by itself every 15 minutes.'),
    h('h3', { class: 'l' }, 'My lists'), h('div', { class: 'hint', style: { marginBottom: '6px' } }, 'Kinds, tags, jobs and departments you added. Remove one here if you typed it by mistake.'), lq, lists,
    h('h3', { class: 'l' }, 'Your other apps'), apps.map((a) => h('div', { class: 'pl' }, h('span', { class: 'dot ' + (a.found ? '' : 'amber') }), h('div', { class: 't' }, h('b', {}, a.name), h('span', { class: 'p' }, a.found ? 'Found on this PC' : 'Not found on this PC')), a.found ? h('a', { onClick: () => api('openApp', a.path) }, 'Open') : h('a', { onClick: () => api('openUrl', a.page) }, 'Get it'))),
    h('div', { class: 'hint' }, 'All EF apps share one people book, so a person you add in one shows up in the others.'),
    h('h3', { class: 'l' }, 'About'), h('div', { class: 'card' }, h('div', { class: 'head' }, h('img', { src: 'logo.png', style: { height: '54px' } }), h('div', {}, h('h3', {}, 'EF Komanda'), h('div', { class: 'hint' }, `Version ${about.version}  ·  Made by Eyal Filkovsky`))),
      h('p', { class: 'sub' }, 'EF Komanda is a free crew and places book for film and video people. It keeps everything on your PC. No server. No account.'),
      h('div', { class: 'btns', style: { marginTop: 0 } }, link('https://www.eyalf.com', 'eyalf.com'), h('a', { onClick: () => api('showData') }, 'Show my data file')), h('div', { class: 'hint', style: { marginTop: '6px' } }, about.file)),
    h('h3', { class: 'l' }, 'Keep it free'), h('p', { class: 'sub' }, 'EF Komanda is free. If it helps you, you can give a little. Scan a code or press a button. Links open in your browser.'), donateCards()));
}
function showKey(rk, text) { modal('Recovery key', h('div', {}, h('p', { class: 'sub' }, text), h('div', { class: 'rk' }, rk), h('div', { class: 'btns', style: { marginTop: 0 } }, h('button', { class: 'ob2', onClick: () => copyText(rk) }, 'Copy'), h('button', { class: 'ob2', onClick: () => printKey(rk) }, 'Print')), h('div', { class: 'note', style: { marginTop: '10px' } }, RK_WORDS))); }
