// Places (locations).
const LCOLS = {
  name: { t: 'Place', w: 200, get: (l) => l.name, b: 1 }, address: { t: 'Address', w: 200, get: (l) => l.address }, city: { t: 'City', w: 110, get: (l) => l.city }, state: { t: 'State', w: 60, get: (l) => l.state }, zip: { t: 'ZIP', w: 70, get: (l) => l.zip },
  type: { t: 'Kind', w: 100, get: (l) => l.type }, contact: { t: 'Contacts', w: 180, get: (l) => l.contactText }, lastUsed: { t: 'Last used', w: 110, get: (l) => fdate(l.lastUsed), key: (l) => l.lastUsed },
  projects: { t: 'Projects', w: 200, get: (l) => l.projects.join(', ') }, tags: { t: 'Tags', w: 120, get: (l) => l.tags },
};
async function pagePlaces() {
  const all = await api('locationsAll'); let q = ''; const search = h('input', { placeholder: 'Search places by name, address, city, state, ZIP, or contact' });
  const rows = () => all.filter((l) => !q || q.split(/\s+/).every((t) => l.search.includes(t)));
  const lv = listView({ id: 'places', cols: LCOLS, defs: ['name', 'address', 'city', 'state', 'contact', 'lastUsed'], rows, empty: 'No places yet. Add the first one.', onDetails: (l) => go('place', l.id) });
  search.addEventListener('input', debounce(() => { q = search.value.toLowerCase().trim(); lv.redraw(); }));
  return h('div', { class: 'page' }, h('div', { class: 'top' }, search, h('button', { class: 'go sm', onClick: () => go('place', 'new') }, '+ Add place'), lv.custom), lv.el);
}
async function pagePlace(id) {
  const isNew = id === 'new'; const L = isNew ? { name: '', address: '', city: '', state: '', zip: '', type: '', tags: '', notes: '', contacts: [], usedOn: [] } : await api('locationGet', id);
  if (!L) return h('div', { class: 'empty' }, 'Place not found.');
  const F = (label, key, o = {}) => h('div', { class: 'f' }, h('label', {}, label), o.area ? h('textarea', { value: L[key] || '', onInput: (e) => (L[key] = e.target.value) }) : h('input', { value: L[key] || '', onInput: (e) => (L[key] = e.target.value) }));
  const err = h('div', { class: 'err' });
  const contacts = h('div', {});
  function drawContacts() {
    contacts.replaceChildren(...(L.contacts.length ? L.contacts.map((c) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, c.name), h('span', { class: 'p' }, `${c.label || 'Contact'}  ·  ${c.phone || ''}${c.note ? '  ·  ' + c.note : ''}`)),
      h('a', { onClick: () => go('person', c.person_id) }, 'Open'), h('a', { onClick: async () => { const lb = await askBox('Role at this place', 'Role (owner, manager, neighbor)', c.label); if (lb != null) { await api('contactUpdate', c.id, lb, c.note); go('place', id); } } }, 'Change'),
      h('button', { class: 'trash', title: 'Remove contact', onClick: async () => { await api('contactRemove', c.id); go('place', id); } }, '🗑'))) : [h('div', { class: 'hint' }, 'No contacts yet.')]));
  }
  async function addContact() {
    const people = await api('peopleAll'); const inp = h('input', { placeholder: 'Type a name' }); const lb = h('input', { placeholder: 'Role: owner, manager, neighbor' }); const list = h('div', { style: { maxHeight: '200px', overflow: 'auto', marginTop: '6px' } }); let pick = null, close;
    const dr = () => { const t = inp.value.toLowerCase(); list.replaceChildren(...people.filter((p) => !t || p.search.includes(t)).slice(0, 30).map((p) => h('div', { class: 'pl', style: { cursor: 'pointer', outline: pick === p ? '1px solid var(--accent)' : 'none' }, onClick: () => { pick = p; dr(); } }, h('div', { class: 't' }, h('b', {}, p.name), h('span', { class: 'p' }, p.phone))))); };
    inp.addEventListener('input', () => { pick = null; dr(); }); dr();
    close = modal('Add a contact', h('div', {}, inp, list, h('div', { class: 'f', style: { marginTop: '8px' } }, h('label', {}, 'Role'), lb), h('div', { class: 'hint' }, 'Not in the list? Type the name and press Add. A new person is made for you.'),
      h('div', { class: 'btns' }, h('button', { class: 'go', onClick: async () => { const r = await api('contactAdd', { locationId: id, personId: pick && pick.id, newName: inp.value.trim(), label: lb.value }); if (r.ok === false) return toast(r.error); close(); go('place', id); } }, 'Add'), h('a', { class: 'lnk', onClick: () => close() }, 'Cancel'))));
  }
  drawContacts();
  async function save() { err.textContent = ''; if (!L.name.trim()) { err.textContent = 'Type a name for the place.'; return; } const r = await api('locationSave', { id: L.id || undefined, name: L.name.trim(), address: L.address, city: L.city, state: L.state, zip: L.zip, type: L.type, tags: L.tags, notes: L.notes });
    if (!r.ok) { err.textContent = r.error; return; } toast('Saved.'); go('place', r.id); }
  return h('div', { class: 'page' }, h('a', { class: 'back', onClick: () => go('places') }, '‹ Places'),
    h('div', { class: 'head' }, isNew ? h('div', { class: 'avatar' }, '+') : avatar('location', id, L.name, async () => { const u = await pickImage(); if (u) { await api('photoSet', 'location', id, u); go('place', id); } }),
      h('div', { style: { flex: 1 } }, h('div', { class: 'eye' }, isNew ? 'New place' : 'Place'), h('h2', {}, isNew ? 'Add a place' : L.name)),
      isNew ? null : h('button', { class: 'trash', title: 'Delete place', onClick: async () => { if (await confirmBox('Delete this place?', `${L.name} will be removed for good${L.usedOn.length ? ' and taken off ' + plural(L.usedOn.length, 'project') : ''}. The contacts stay in your book.`, 'Delete for good')) { await api('locationDelete', id); go('places'); } } }, '🗑')),
    h('div', { class: 'scroll' }, F('Name', 'name'), F('Street address', 'address'), h('div', { class: 'row' }, F('City', 'city'), F('State', 'state'), F('ZIP', 'zip')), h('div', { class: 'row' }, F('Kind (house, store, park)', 'type'), F('Tags (commas)', 'tags')), F('Notes (parking, power, rules)', 'notes', { area: true }),
      isNew ? null : h('div', {}, h('h3', { class: 'l' }, 'Contacts'), contacts, h('button', { class: 'ob2 sm', onClick: addContact }, '+ Add a contact'),
        h('h3', { class: 'l' }, 'Used on'), L.usedOn.length ? L.usedOn.map((u) => h('div', { class: 'pl' }, h('div', { class: 't' }, h('b', {}, u.name), h('span', { class: 'p' }, plural(u.days, 'day'))), h('a', { onClick: () => go('project', u.pid) }, 'Open project'))) : h('div', { class: 'hint' }, 'Not used on a project yet.'))),
    err, h('div', { class: 'btns' }, h('button', { class: 'go', onClick: save }, 'Save'), h('a', { class: 'lnk', onClick: () => go('places') }, 'Cancel')));
}
