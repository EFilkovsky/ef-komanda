// Places (locations).
const LCOLS = {
  name: { t: 'Location', w: 200, get: (l) => l.name, b: 1 }, address: { t: 'Address', w: 200, get: (l) => l.address }, city: { t: 'City', w: 110, get: (l) => l.city }, state: { t: 'State', w: 60, get: (l) => l.state }, zip: { t: 'ZIP', w: 70, get: (l) => l.zip },
  type: { t: 'Kind', w: 100, get: (l) => l.type }, contact: { t: 'Contacts', w: 180, get: (l) => l.contactText }, lastUsed: { t: 'Last used', w: 110, get: (l) => fdate(l.lastUsed), key: (l) => l.lastUsed },
  projects: { t: 'Projects', w: 200, get: (l) => l.projects.join(', ') }, tags: { t: 'Tags', w: 120, get: (l) => l.tags },
};
async function pagePlaces() {
  let all = await api('locationsAll'); let q = '';
  const search = recentSearches(h('input', { placeholder: 'Search locations by name, address, city, state, ZIP, or contact' }), 'places');
  const rows = () => all.filter((l) => !q || q.split(/\s+/).every((t) => l.search.includes(t)));
  const addrOf = (l) => [l.address, l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

  // The map is part of the page, not something to press a button for. Addresses are looked
  // up once each and kept, so a book that has been opened before draws straight away and
  // only new addresses go to the internet - one at a time, which is what the map service asks.
  let geo = await api('geoAll');
  let cur = null, mapEl = null;
  const key = (l) => addrOf(l).trim().toLowerCase();
  const pinsFor = () => rows().map((l) => { const g = geo[key(l)]; return g && g.lat != null
    ? { id: l.id, lat: g.lat, lon: g.lon, label: l.name, sub: l.address, selected: l.id === cur } : null; }).filter(Boolean);

  const status = h('span', { class: 'hint' });
  const detail = h('div', { class: 'mdet' });
  const drawDetail = () => {
    const l = all.find((x) => x.id === cur);
    if (!l) { detail.replaceChildren(h('div', { class: 'hint' }, rows().length ? 'Pick a location to see it on the map.' : 'No locations yet.')); return; }
    const g = geo[key(l)];
    const bit = (t, v) => h('div', {}, h('div', { class: 'hint' }, t), h('div', {}, v || '\u2014'));
    setKids(detail,
      h('div', { class: 'mdh' }, h('b', {}, l.name), h('span', { class: 'hint' }, [l.type, l.lastUsed ? 'last used ' + fdate(l.lastUsed) : ''].filter(Boolean).join(' \u00b7 ')),
        h('span', { style: { flex: 1 } }),
        g ? h('button', { class: 'ob2 sm', title: 'Open this spot in your browser map', onClick: () => api('openUrl', `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lon}#map=17/${g.lat}/${g.lon}`) }, 'Directions') : null,
        h('button', { class: 'ob2 sm', onClick: () => go('place', l.id) }, 'Open')),
      h('div', { class: 'mdg' }, bit('Address', addrOf(l)), bit('Who to call', l.contactText), bit('Tags', l.tags), bit('Projects', l.projects.join(', '))),
      g && g.exact === false ? h('div', { class: 'hint', style: { marginTop: '8px', color: 'var(--amber)' } },
        'The map could only find the street, not the building number. Drag the map and check the pin before you send anyone here.') : null);
  };

  const refreshMap = () => { if (mapEl) mapEl.setPins(pinsFor()); drawDetail(); };

  // Walk the addresses that have never been looked up, slowly, and stop the moment the
  // page is left so a background trickle cannot outlive what asked for it.
  async function fillIn(page) {
    const todo = all.filter((l) => addrOf(l) && !(key(l) in geo));
    if (!todo.length) { status.textContent = ''; return; }
    for (let i = 0; i < todo.length; i++) {
      if (!page.isConnected) return;
      status.textContent = `Finding ${todo.length - i} more on the map\u2026`;
      const l = todo[i];
      const pt = await api('geocode', addrOf(l));
      if (!page.isConnected) return;
      geo[key(l)] = pt ? { lat: pt.lat, lon: pt.lon, exact: !!pt.exact } : null;
      await api('geoSave', addrOf(l), pt);
      refreshMap();
      await new Promise((r) => setTimeout(r, 1100));
    }
    status.textContent = '';
  }

  const clear = clearBtn(() => !!q, () => { q = ''; search.value = ''; lv.redraw(); refreshMap(); clear.sync(); });
  const bf = bulkFor('locations', 'locationsBulk', () => av.archived(), () => av.reload());
  const lv = listView({ id: 'places', rowMenu: (p, x) => bf.menuFor(p.id, x), cols: LCOLS,
    defs: ['name', 'address', 'city', 'state', 'contact', 'lastUsed'], rows, bulk: bf,
    empty: 'No locations yet. Add the first one.', onDetails: (l) => go('place', l.id),
    onRow: (l) => { cur = l.id; const g = geo[key(l)]; if (g && g.lat != null && mapEl) mapEl.goTo(g.lat, g.lon, 16); refreshMap(); } });
  search.addEventListener('input', debounce(() => { q = search.value.toLowerCase().trim(); lv.redraw(); refreshMap(); clear.sync(); }));
  const av = archiveView({ word: 'locations', listCall: 'locationsAll', archiveCall: 'locationArchive', countKey: 'locations', lv, setAll: (x) => { all = x; lv.redraw(); refreshMap(); } });

  cur = rows().length ? rows()[0].id : null;
  lv.setCurrent(cur);
  mapEl = slippyMap({ pins: pinsFor(), height: 300, fill: true, onPick: (id) => { cur = id; lv.setCurrent(id); refreshMap(); } });
  setTimeout(() => { mapEl.fitAll(); }, 60);

  const withGeo = () => Object.values(geo).filter(Boolean).length;
  topStats([[all.length, 'locations'], ...(withGeo() ? [[withGeo(), 'on the map']] : [])]);

  const page = h('div', { class: 'page places' },
    h('div', { class: 'top' }, h('h2', { class: 'ptitle' }, 'Locations'), search,
      h('button', { class: 'go sm', onClick: () => go('place', 'new') }, '+ Add location'),
      ioButton('locations', () => go('places'), () => lv.selected()), lv.custom),
    h('div', { class: 'top' }, av.chips, clear, h('span', { style: { flex: 1 } }), status,
      h('button', { class: 'ob2 sm', title: 'Move the map so every pin fits', onClick: () => mapEl.fitAll() }, 'Fit all')),
    av.banner,
    h('div', { class: 'psplit' },
      h('div', { class: 'plist' }, lv.el),
      h('div', { class: 'pmap' }, mapEl, detail)));

  drawDetail();
  fillIn(page);   // stops on its own once the page is off the screen
  return page;
}

function suggestBox(inp, onPick) {
  let dd = null, tok = 0; const close = () => { if (dd) { dd.remove(); dd = null; } };
  const show = (items, msg) => { if (!dd) { dd = h('div', { class: 'dd' }); document.body.append(dd); } const r = inp.getBoundingClientRect(); Object.assign(dd.style, { left: r.left + 'px', top: r.bottom + 2 + 'px', width: Math.max(r.width, 320) + 'px' });
    dd.replaceChildren(...(msg ? [h('div', { class: 'di hint' }, msg)] : items.map((it) => h('div', { class: 'di', onMousedown: (e) => { e.preventDefault(); close(); onPick(it); } }, [it.name, it.street, it.city, [stateAbbr(it.state), it.zip.slice(0, 5)].filter(Boolean).join(' ')].filter(Boolean).join(', '))))); };
  const run = debounce(async () => { const t = inp.value.trim(); if (t.length < 4 || document.activeElement !== inp) return close(); const my = ++tok; const r = await api('addressSuggest', t); if (my !== tok) return;
    if (r === null) return show([], 'Suggestions need an internet connection. You can still type the address.'); if (!r.length) return close(); show(r); }, 350);
  inp.addEventListener('input', run); inp.addEventListener('blur', () => setTimeout(close, 150)); inp.addEventListener('keydown', (e) => e.key === 'Escape' && close());
}
async function pagePlace(id) {
  const isNew = id === 'new'; const L = isNew ? { name: '', address: '', city: '', state: '', zip: '', type: '', tags: '', notes: '', contacts: [], usedOn: [] } : await api('locationGet', id);
  if (!L) return h('div', { class: 'empty' }, 'Location not found.');
  let pendingPhoto = null; const inputs = {};
  const F = (label, key, o = {}) => { const inp = o.area ? h('textarea', { value: L[key] || '' }) : h('input', { value: L[key] || '', placeholder: o.ph || '' }); inputs[key] = inp; if (o.kind) bindKind(inp, o.kind); inp.addEventListener('input', () => { L[key] = inp.value; });
    if (o.suggest) suggestBox(inp, (it) => fill(it, key)); return h('div', { class: 'f' }, h('label', {}, label), inp); };
  const setField = (key, v) => { L[key] = v; if (inputs[key]) { inputs[key].value = v; inputs[key].dispatchEvent(new Event('input', { bubbles: true })); } };
  function fill(it, from) { if (it.name && (from === 'name' || !L.name)) setField('name', it.name); if (it.street) setField('address', it.street); setField('city', it.city); setField('state', stateAbbr(it.state)); setField('zip', String(it.zip || '').replace(/\D/g, '').slice(0, 5)); if (!it.name && !L.name) setField('name', it.street); }
  const err = h('div', { class: 'err' }); const contacts = h('div', {});
  const reload = async () => { const d = await api('locationGet', id); L.contacts = d.contacts; drawContacts(); };
  function drawContacts() {
    contacts.replaceChildren(...(L.contacts.length ? L.contacts.map((c) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, c.name), h('span', { class: 'p' }, `${c.label || 'Contact'}  ·  ${c.phone || ''}${c.note ? '  ·  ' + c.note : ''}`)),
      h('a', { onClick: () => go('person', c.person_id) }, 'Open'), h('a', { onClick: async () => { const lb = await askBox('Role at this location', 'Role (owner, manager, neighbor)', c.label); if (lb != null) { await api('contactUpdate', c.id, lb, c.note); await reload(); } } }, 'Change'),
      h('button', { class: 'trash', title: 'Remove contact', onClick: async () => { await api('contactRemove', c.id); await reload(); } }, trashSvg()))) : [h('div', { class: 'hint' }, 'No contacts yet.')]));
  }
  async function addContact() {
    const people = await api('peopleAll'); const inp = h('input', { placeholder: 'Type a name' }); const lb = h('input', { placeholder: 'Role: owner, manager, neighbor' }); const list = h('div', { style: { maxHeight: '200px', overflow: 'auto', marginTop: '6px' } }); let pick = null, close;
    const dr = () => { const t = inp.value.toLowerCase(); list.replaceChildren(...people.filter((p) => !t || p.search.includes(t)).slice(0, 30).map((p) => h('div', { class: 'pl', style: { cursor: 'pointer', outline: pick === p ? '1px solid var(--accent)' : 'none' }, onClick: () => { pick = p; dr(); } }, h('div', { class: 't' }, h('b', {}, p.name), h('span', { class: 'p' }, p.phone))))); };
    inp.addEventListener('input', () => { pick = null; dr(); }); dr();
    close = modal('Add a contact', h('div', {}, inp, list, h('div', { class: 'f', style: { marginTop: '8px' } }, h('label', {}, 'Role'), lb), h('div', { class: 'hint' }, 'Not in the list? Type the name and press Add. A new person is made for you.'),
      h('div', { class: 'btns' }, h('button', { class: 'go', onClick: async () => { const r = await api('contactAdd', { locationId: id, personId: pick && pick.id, newName: inp.value.trim(), label: lb.value }); if (r.ok === false) return toast(r.error); close(); await reload(); } }, 'Add'), h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))));
  }
  drawContacts();
  const kindBox = combo({ value: L.type || '', options: () => listOf('kinds'), placeholder: 'Pick or type a kind', addWord: 'Add kind', onType: (v) => { L.type = v; }, onPick: (v) => { L.type = v; dirtyNow(); }, onAddNew: (v) => listAdd('kinds', v) });
  const dirtyNow = () => K.guard && K.guard.paint && K.guard.paint();
  const tagsBox = tagPicker({ tags: String(L.tags || '').split(',').map((x) => x.trim()).filter(Boolean), options: () => listOf('tagsPlaces'), onChange: (t) => { L.tags = t.join(', '); dirtyNow(); }, onAddNew: (t) => listAdd('tagsPlaces', t) });
  function problem() {
    if (!L.name.trim()) return 'Type a name for the location.'; const st = stateAbbr(L.state);
    if (L.state && !STATES[st]) return 'State: ' + CHECK.state(st); if (L.zip && CHECK.zip(L.zip)) return 'ZIP: ' + CHECK.zip(L.zip); return '';
  }
  async function save(quiet) {
    err.textContent = ''; L.state = stateAbbr(L.state); const bad = problem(); if (bad) { err.textContent = bad; return false; }
    if (L.type && !listOf('kinds').some((k) => k.toLowerCase() === L.type.toLowerCase())) await listAdd('kinds', L.type);
    const r = await api('locationSave', { id: L.id || (isNew ? undefined : id), name: L.name.trim(), address: L.address, city: L.city, state: L.state, zip: L.zip, type: L.type, tags: L.tags, notes: L.notes });
    if (!r.ok) { err.textContent = r.error; return false; }
    if (pendingPhoto) { await api('photoSet', 'location', r.id, pendingPhoto); pendingPhoto = null; }
    if (isNew) { K.guard = null; toast('Saved.'); go('place', r.id); return true; }
    if (!quiet) toast('Saved.'); loadLists(); return true;
  }
  const saveBtn = h('button', { class: 'go mute', disabled: true, onClick: () => K.guard.save() }, 'Save');
  const head = h('div', { class: 'head' }, isNew ? h('div', { class: 'avatar', title: 'Click to add a picture', onClick: async () => { const u = await pickImage(); if (u) { pendingPhoto = u; head.querySelector('.avatar').replaceChildren(h('img', { src: u })); dirtyNow(); } } }, '+')
      : avatar('location', id, L.name, async () => { const u = await pickImage(); if (u) { await api('photoSet', 'location', id, u); head.querySelector('.avatar').replaceChildren(h('img', { src: u })); toast('Picture saved.'); } }),
    h('div', { style: { flex: 1 } }, h('div', { class: 'eye' }, isNew ? 'New location' : 'Location'), h('h2', {}, isNew ? 'Add a location' : L.name), h('div', { class: 'hint' }, 'Click the picture to ' + (isNew ? 'add one.' : 'change it.'))),
    isNew ? null : h('button', { class: 'ob2', title: 'Hide this location. You can restore it later.', onClick: async () => { await api('locationArchive', id, !L.archived); K.guard = null; toast(L.archived ? 'Location is back.' : 'Archived. Find it under Archived on the Locations page.'); go('places'); } }, L.archived ? 'Restore' : 'Archive'),
    isNew ? null : iconBtn('trash', 'Delete location', async () => { if (await confirmBox('Delete this location?', `${L.name} will be removed for good${L.usedOn.length ? ' and taken off ' + plural(L.usedOn.length, 'project') + ': ' + L.usedOn.map((u) => u.name).join(', ') : ''}. The contacts stay in your book.`, 'Delete for good')) { await api('locationDelete', id); K.guard = null; go('places'); } }));
  const page = h('div', { class: 'page' }, h('a', { class: 'back', onClick: () => go('places') }, '‹ Locations'), head,
    h('div', { class: 'scroll' }, F('Name', 'name', { suggest: true, ph: 'Start typing a location or an address' }), F('Street address', 'address', { suggest: true }), h('div', { class: 'row' }, F('City', 'city', { kind: 'city' }), F('State', 'state', { kind: 'state', ph: 'PA' }), F('ZIP', 'zip', { kind: 'zip', ph: '18503' })),
      h('div', { class: 'row' }, h('div', { class: 'f' }, h('label', {}, 'Kind (house, store, park)'), kindBox.el), h('div', { class: 'f' }, h('label', {}, 'Tags'), tagsBox)), F('Notes (parking, power, rules)', 'notes', { area: true }),
      h('h3', { class: 'l' }, 'On the map'),
      mapPanel([L.address, L.city, L.state, L.zip]),
      isNew ? h('div', { class: 'hint' }, 'Save first. Then you can add contacts.') : h('div', {}, h('h3', { class: 'l' }, 'Contacts'), contacts, h('button', { class: 'ob2 sm', onClick: addContact }, '+ Add a contact'),
        h('h3', { class: 'l' }, 'Used on'), L.usedOn.length ? L.usedOn.map((u) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, u.name), h('span', { class: 'p' }, plural(u.days, 'day'))), h('a', { onClick: () => go('project', u.pid) }, 'Open project'))) : h('div', { class: 'hint' }, 'Not used on a project yet.'))),
    err, h('div', { class: 'btns' }, saveBtn, h('a', { class: 'lnk', onClick: () => go('places') }, 'Back to locations')));
  page.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!saveBtn.disabled) K.guard.save(); } });
  dirtyBar({ root: page, btn: saveBtn, save, snap: () => JSON.stringify(norm({ n: L.name, a: L.address, c: L.city, s: L.state, z: L.zip, t: L.type, g: L.tags, o: L.notes, p: !!pendingPhoto })) });
  return page;
}
