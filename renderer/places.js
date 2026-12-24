// Places (locations).
const LCOLS = {
  name: { t: 'Location', w: 200, get: (l) => l.name, b: 1 },
  address: { t: 'Address', w: 200, get: (l) => l.address },
  city: { t: 'City', w: 110, get: (l) => l.city },
  state: { t: 'State', w: 60, get: (l) => l.state },
  zip: { t: 'ZIP', w: 70, get: (l) => l.zip },
  type: { t: 'Kind', w: 100, get: (l) => l.type },
  contact: { t: 'Contacts', w: 180, get: (l) => l.contactText },
  lastUsed: { t: 'Last used', w: 110, get: (l) => fdate(l.lastUsed), key: (l) => l.lastUsed, date: 1 },
  projects: { t: 'Projects', w: 200, get: (l) => l.projects.join(', ') },
  tags: { t: 'Tags', w: 120, get: (l) => l.tags },
};
async function pagePlaces() {
  let all = await api('locationsAll');
  let q = lastSearch.get('places').toLowerCase().trim();
  const search = recentSearches(
    h('input', { placeholder: 'Search locations by name, address, city, state, ZIP, or contact', value: lastSearch.get('places') }),
    'places'
  );
  const rows = () => looseSearch(all, q).rows;
  let av = null; // the Active / Archived switch, made further down
  // What the list says when it shows nothing, by why: a search that finds nothing, the Archived view
  // with nothing in it, every location archived, or none at all. It used to say "No locations yet"
  // for each of them.
  const noneText = () =>
    all.length
      ? 'No location matches.'
      : av && av.archived()
        ? 'Press "Active" to see your locations.'
        : av && av.count()
          ? 'All your locations are archived. Press "Archived" to see them.'
          : 'No locations yet. Add the first one.';
  const addrOf = (l) => [l.address, l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

  // The map is part of the page, not something to press a button for. Addresses are looked
  // up once each and kept, so a book that has been opened before draws straight away and
  // only new addresses go to the internet - one at a time, which is what the map service asks.
  let geo = await api('geoAll');
  let cur = null,
    mapEl = null;
  const key = (l) => addrOf(l).trim().toLowerCase();
  // A point found with Google may only be drawn on the Google map. On the OpenStreetMap
  // fallback it is left out and looked up again (fillIn), this time from OpenStreetMap.
  const onOsm = () => !!(mapEl && mapEl.dataset.fallback);
  const googleOnly = (g) => !!g && g.src === 'google' && onOsm();
  const pinsFor = () =>
    rows()
      .map((l) => {
        const g = geo[key(l)];
        return g && g.lat != null && !googleOnly(g)
          ? { id: l.id, lat: g.lat, lon: g.lon, label: l.name, sub: l.address, selected: l.id === cur }
          : null;
      })
      .filter(Boolean);

  const status = h('span', { class: 'hint' });
  const detail = h('div', { class: 'mdet' });
  const drawDetail = () => {
    const l = all.find((x) => x.id === cur);
    if (!l) {
      detail.replaceChildren(h('div', { class: 'hint' }, rows().length ? 'Pick a location to see it on the map.' : noneText()));
      return;
    }
    const g = geo[key(l)];
    const bit = (t, v) => h('div', {}, h('div', { class: 'hint' }, t), h('div', {}, v || '\u2014'));
    // Phone and email sit in a box you can select from, with a button that copies, because
    // the point of having them here is putting them somewhere else.
    const copyBit = (t, v, href) =>
      h(
        'div',
        {},
        h('div', { class: 'hint' }, t),
        v
          ? h(
              'div',
              { class: 'cpy' },
              h(
                'a',
                {
                  href,
                  title: 'Open',
                  onClick: async (e) => {
                    e.preventDefault();
                    const r = await api('openUrl', href);
                    if (r && r.ok === false) toast('Windows has no app set up for that. The Copy button still works.');
                  },
                },
                v
              ),
              h(
                'button',
                {
                  class: 'cpb',
                  title: 'Copy ' + t.toLowerCase(),
                  onClick: async () => {
                    await navigator.clipboard.writeText(v);
                    toast(t + ' copied.');
                  },
                },
                copySvg()
              )
            )
          : h('div', {}, '\u2014')
      );
    const c0 = (l.contacts || []).find((c) => c.phone || c.email) || {};
    setKids(
      detail,
      h(
        'div',
        { class: 'mdh' },
        h('b', {}, l.name),
        h('span', { class: 'hint' }, [l.type, l.lastUsed ? 'last used ' + fdate(l.lastUsed) : ''].filter(Boolean).join(' \u00b7 ')),
        h('span', { style: { flex: 1 } }),
        g
          ? h(
              'button',
              {
                class: 'ob2 sm',
                title: 'Open this spot in your browser map',
                onClick: () =>
                  api(
                    'openUrl',
                    g.src === 'google'
                      ? `https://www.google.com/maps/search/?api=1&query=${g.lat},${g.lon}`
                      : `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lon}#map=17/${g.lat}/${g.lon}`
                  ),
              },
              'Directions'
            )
          : null,
        h('button', { class: 'ob2 sm', onClick: () => go('place', l.id) }, 'Open')
      ),
      h(
        'div',
        { class: 'mdg' },
        bit('Address', addrOf(l)),
        bit('Who to call', l.contactText),
        copyBit('Phone', c0.phone, 'tel:' + String(c0.phone || '').replace(/[^\d+]/g, '')),
        copyBit('Email', c0.email, 'mailto:' + (c0.email || ''))
      ),
      h(
        'div',
        { class: 'mdg', style: { marginTop: '8px' } },
        bit('Kind', l.type),
        bit('Tags', l.tags),
        bit('Projects', l.projects.join(', ')),
        bit('Last used', l.lastUsed ? fdate(l.lastUsed) : '')
      ),
      g && g.exact === false
        ? h(
            'div',
            { class: 'hint', style: { marginTop: '8px', color: 'var(--amber)' } },
            g.byName
              ? 'The address has no building number, so the map found this place by its name. Check the pin before you send anyone here.'
              : 'The map could only find the street, not the building number. Drag the map and check the pin before you send anyone here.'
          )
        : null
    );
  };

  // The map places itself until you move it yourself. Without this it opened at 0,0 - the
  // Atlantic - on a book whose addresses had never been looked up, and stayed there while
  // the pins quietly arrived off screen.
  let moved = false;
  // The top line: how many locations, and how many of them have a pin. It counted every address
  // ever looked up, which outlives the book: an empty book read "0 locations | 41 on the map".
  const pubStats = () => {
    const pinned = all.filter((l) => {
      const g = addrOf(l) ? geo[key(l)] : null;
      return g && g.lat != null;
    }).length;
    const word = av && av.archived() ? 'archived' : all.length === 1 ? 'location' : 'locations';
    topStats([[all.length, word], ...(pinned ? [[pinned, 'on the map']] : [])]);
  };
  const refreshMap = () => {
    pubStats();
    if (!mapEl) return drawDetail();
    mapEl.setPins(pinsFor());
    if (!moved) mapEl.fitAll();
    drawDetail();
  };
  // Tick two or more and the map frames those; untick back to one and it follows the list again.
  const onTick = () => {
    if (!lv || !mapEl) return;
    const ids = lv.selected();
    if (ids.length > 1) {
      moved = false;
      mapEl.fitPins(ids);
      moved = true;
    }
  };

  // Walk the addresses that have never been looked up, slowly, and stop the moment the
  // page is left so a background trickle cannot outlive what asked for it.
  async function fillIn(page) {
    // The page is handed back before it is put on screen, so wait for it to arrive. Checking
    // isConnected straight away found it false and gave up, which is why no address was ever
    // looked up and the map sat empty.
    for (let i = 0; i < 40 && !page.isConnected; i++) await new Promise((r) => setTimeout(r, 50));
    if (!page.isConnected) return;
    // A street found without its building number is asked again once, by the place's name (src/mapsproxy.js).
    const byNameToDo = (l, g) => !!g && g.exact === false && !g.named && !!String(l.name || '').trim();
    const todo = all.filter((l) => addrOf(l) && (!(key(l) in geo) || googleOnly(geo[key(l)]) || byNameToDo(l, geo[key(l)])));
    if (!todo.length) {
      status.textContent = '';
      return;
    }
    for (let i = 0; i < todo.length; i++) {
      if (!page.isConnected) return;
      status.textContent = `Finding ${todo.length - i} more on the map\u2026`;
      const l = todo[i];
      const pt = await api('geocode', addrOf(l), l.name);
      if (!page.isConnected) return;
      geo[key(l)] = pt
        ? {
            lat: pt.lat,
            lon: pt.lon,
            exact: !!pt.exact,
            src: pt.source === 'google' ? 'google' : 'osm',
            byName: !!pt.byName,
            named: !!pt.named,
          }
        : null;
      // Only remember a real answer. A lookup that failed because the service was busy must not
      // be written down as "there is no such address", or the pin never appears again.
      if (pt) await api('geoSave', addrOf(l), pt);
      refreshMap();
      await new Promise((r) => setTimeout(r, 1100));
    }
    status.textContent = '';
  }

  const clear = clearBtn(
    () => !!q,
    () => {
      q = '';
      search.value = '';
      lv.redraw();
      refreshMap();
      clear.sync();
    }
  );
  const bf = bulkFor(
    'locations',
    'locationsBulk',
    () => av.archived(),
    () => av.reload()
  );
  let lv;
  lv = listView({
    id: 'places',
    label: 'Locations',
    rowMenu: (p, x) => bf.menuFor(p.id, x),
    cols: LCOLS,
    defs: ['type', 'name', 'address', 'city', 'state', 'contact', 'lastUsed'],
    rows,
    bulk: bf,
    empty: () => noneText(),
    onDetails: (l) => go('place', l.id),
    onRow: (l) => {
      cur = l.id;
      const g = geo[key(l)];
      if (g && g.lat != null && mapEl) {
        moved = false;
        mapEl.goTo(g.lat, g.lon, 16);
        moved = true;
      }
      refreshMap();
    },
    onSelect: () => {
      if (lv) onTick();
    },
  });
  search.addEventListener(
    'input',
    debounce(() => {
      q = search.value.toLowerCase().trim();
      lastSearch.set('places', search.value.trim());
      lv.redraw();
      refreshMap();
      clear.sync();
    })
  );
  av = archiveView({
    word: 'locations',
    listCall: 'locationsAll',
    archiveCall: 'locationArchive',
    countKey: 'locations',
    lv,
    setAll: (x) => {
      all = x;
      lv.redraw();
      refreshMap();
    },
  });

  cur = rows().length ? rows()[0].id : null;
  lv.setCurrent(cur);
  mapEl = await mapView({
    pins: [],
    height: 300,
    fill: true,
    onMoved: () => {
      moved = true;
    },
    onPick: (id) => {
      cur = id;
      lv.setCurrent(id);
      refreshMap();
    },
  });
  mapEl.setPins(pinsFor()); // set once it is known which map this is
  setTimeout(() => {
    if (!moved) mapEl.fitAll();
  }, 60);

  pubStats();

  const page = h(
    'div',
    { class: 'page places' },
    h(
      'div',
      { class: 'top' },
      h('h2', { class: 'ptitle' }, 'Locations'),
      search,
      h('button', { class: 'go sm', onClick: () => go('place', 'new') }, '+ Add location'),
      ioButton(
        'locations',
        () => go('places'),
        () => lv.selected()
      ),
      lv.custom
    ),
    h(
      'div',
      { class: 'top' },
      av.chips,
      clear,
      h('span', { style: { flex: 1 } }),
      status,
      h(
        'button',
        {
          class: 'ob2 sm',
          title: 'Move the map so every pin fits',
          onClick: () => {
            moved = false;
            mapEl.fitAll();
            moved = true;
          },
        },
        'Fit all'
      )
    ),
    av.banner,
    h('div', { class: 'psplit' }, h('div', { class: 'plist' }, lv.el), h('div', { class: 'pmap' }, mapEl, detail))
  );

  drawDetail();
  fillIn(page); // stops on its own once the page is off the screen
  return page;
}

// Address suggestions, with a keyboard. Arrow keys move through the list, Enter takes the
// highlighted one, Escape closes it. Before this there was no key handling at all, so
// arrowing down to a suggestion and pressing Enter did nothing at all.
function suggestBox(inp, onPick) {
  let dd = null,
    tok = 0,
    items = [],
    idx = -1;
  const close = () => {
    if (dd) {
      dd.remove();
      dd = null;
    }
    items = [];
    idx = -1;
    inp.removeAttribute('aria-activedescendant');
  };
  const mark = () => {
    if (!dd) return;
    [...dd.children].forEach((el, i) => el.classList.toggle('on', i === idx));
    const el = dd.children[idx];
    if (el) el.scrollIntoView({ block: 'nearest' });
  };
  const take = (it) => {
    close();
    onPick(it);
  };
  // Google's suggestion carries its city and state in its second half ("Wilkes-Barre, PA, USA"),
  // not in the boxes, so five "71 Public Square" lines read the same (R010 finding 13). Show both.
  const label = (it) =>
    it.google && it.line ? it.line : [it.name, it.street, it.city, it.state, it.zip].filter(Boolean).join(', ');
  const show = (list, msg) => {
    if (!mayShowSuggestions(inp)) return close();
    // A list closed by a change of page (closeSuggestLists) is no longer on the page: make a new one.
    if (!dd || !dd.isConnected) {
      dd = h('div', { class: 'dd', role: 'listbox' });
      document.body.append(dd);
    }
    const r = inp.getBoundingClientRect();
    Object.assign(dd.style, { left: r.left + 'px', top: r.bottom + 4 + 'px', width: r.width + 'px' });
    items = msg ? [] : list;
    idx = -1;
    setKids(
      dd,
      ...(msg
        ? [h('div', { class: 'di hint' }, msg)]
        : list.map((it) =>
            h(
              'div',
              {
                class: 'di',
                role: 'option',
                onMousedown: (e) => {
                  e.preventDefault();
                  take(it);
                },
              },
              label(it)
            )
          ))
    );
  };
  const run = debounce(async () => {
    const t = inp.value.trim();
    if (t.length < 4 || document.activeElement !== inp) return close();
    const my = ++tok;
    const r = await api('addressSuggest', t);
    if (my !== tok || document.activeElement !== inp) return;
    if (r === null) return show([], 'Suggestions need an internet connection. You can still type the address.');
    if (!r.length) return close();
    show(r);
  }, 350);
  inp.addEventListener('input', run);
  inp.addEventListener('blur', () => setTimeout(close, 150));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return close();
    if (!items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      idx = (idx + 1) % items.length;
      mark();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      idx = (idx <= 0 ? items.length : idx) - 1;
      mark();
    } else if (e.key === 'Enter' && idx >= 0) {
      e.preventDefault();
      take(items[idx]);
    } else if (e.key === 'Tab' && idx >= 0) {
      take(items[idx]);
    }
  });
}

async function pagePlace(id) {
  const isNew = id === 'new';
  const L = isNew
    ? { name: '', address: '', city: '', state: '', zip: '', type: '', tags: '', notes: '', contacts: [], usedOn: [] }
    : await api('locationGet', id);
  if (!L) return h('div', { class: 'empty' }, 'Location not found.');
  // What the boxes held when the page opened. A State or ZIP nobody changed is not checked on Save,
  // so a place an import brought in with a postal code from another country can still be saved.
  const opened = isNew ? {} : { ...L };
  let pendingPhoto = null;
  const inputs = {};
  const F = (label, key, o = {}) => {
    const inp = o.area ? h('textarea', { value: L[key] || '' }) : h('input', { value: L[key] || '', placeholder: o.ph || '' });
    inputs[key] = inp;
    if (o.kind) bindKind(inp, o.kind, { was: isNew ? null : opened[key] || '', ctx: () => L });
    {
      const c = o.caps !== undefined ? o.caps : capsForKind(o.kind);
      if (c && !o.area) inp.dataset.caps = c;
    }
    inp.addEventListener('input', () => {
      L[key] = inp.value;
    });
    if (o.suggest)
      suggestBox(inp, async (it) => {
        let full = it;
        if (it.google && it.placeId) {
          inp.value = it.line || inp.value;
          const got = await api('placePick', it.placeId);
          if (got) full = { ...got, google: true };
        }
        fill(full, key);
        // Keep what Google gave us against the finished address, place id included. That
        // id is the part Google lets you store for good, and it is what keeps the pin on
        // the right building later on.
        if (full.lat != null) {
          const a = addrNow();
          if (a) await api('geoSave', a, { lat: full.lat, lon: full.lon, exact: full.exact !== false, placeId: full.placeId || '' });
          lastLooked = '';
        }
        mapSoon();
      });
    if (['address', 'city', 'state', 'zip'].includes(key)) inp.addEventListener('input', () => mapSoon());
    return h('div', { class: 'f' }, h('label', {}, label), inp);
  };
  const setField = (key, v) => {
    L[key] = v;
    if (inputs[key]) {
      inputs[key].value = v;
      inputs[key].dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  const mapSoon = debounce(() => placeOnMap(), 700);
  // The box you picked in gets filled first. A suggestion without a street - a park, a
  // stadium - used to leave the address box exactly as you typed it.
  function fill(it, from) {
    if (it.placeId) L.placeId = it.placeId;
    if (it.lat != null) {
      L.lat = it.lat;
      L.lon = it.lon;
      L.exact = it.exact !== false;
    }
    const street = it.street || it.name || '';
    if (from === 'address' || !L.address) setField('address', street);
    if (it.name && !L.name) setField('name', it.name);
    if (it.city) setField('city', it.city);
    if (it.state) setField('state', stateAbbr(it.state));
    if (it.zip) setField('zip', String(it.zip).replace(/\D/g, '').slice(0, 5));
    if (!L.name) setField('name', it.name || street);
  }
  const err = h('div', { class: 'err' });
  const contacts = h('div', {});

  // The same map as the Locations page, always on screen while you edit. It follows the
  // address boxes: finish typing, or pick a suggestion, and the pin moves.
  const mapBox = h('div', { class: 'editmap' });
  const mapNote = h('div', { class: 'hint' });
  let eMap = null,
    lastLooked = '';
  const addrNow = () =>
    [
      inputs.address && inputs.address.value,
      inputs.city && inputs.city.value,
      [inputs.state && inputs.state.value, inputs.zip && inputs.zip.value].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', ')
      .trim();
  async function placeOnMap() {
    const a = addrNow();
    if (!a || a === lastLooked) return;
    lastLooked = a;
    mapNote.textContent = 'Finding it on the map\u2026';
    const nm = ((inputs.name && inputs.name.value) || '').trim();
    let pt = await api('geoAll').then((c) => c[a.toLowerCase()]);
    // A street found without its building number is asked again once, by the place's name.
    if (!pt || (pt.exact === false && !pt.named && nm)) {
      const fresh = await api('geocode', a, nm);
      if (fresh) {
        pt = fresh;
        await api('geoSave', a, pt);
      }
    }
    if (lastLooked !== a) return;
    if (!pt || pt.lat == null) {
      mapNote.textContent = 'The map could not find that address yet.';
      return;
    }
    // A point found with Google is only drawn on the Google map.
    if (pt.src === 'google' || pt.source === 'google') {
      const ms = await api('mapStatus');
      if (lastLooked !== a) return;
      if (!ms || !ms.mapUrl || ms.usingFallback) {
        if (eMap) eMap.setPins([]);
        mapNote.textContent = 'This address was found with Google Maps, which cannot be reached right now, so its pin is not drawn here.';
        return;
      }
    }
    mapNote.textContent =
      pt.exact === false
        ? pt.byName
          ? 'The address has no building number, so the map found this place by its name. Check the pin.'
          : 'Only the street was found, not the building number. Check the pin.'
        : '';
    const pins = [{ id: 'here', lat: pt.lat, lon: pt.lon, label: inputs.name && inputs.name.value, selected: true }];
    if (!eMap) {
      eMap = await mapView({ pins, zoom: 16, fill: true });
      mapBox.replaceChildren(eMap);
    } else {
      eMap.setPins(pins);
      eMap.goTo(pt.lat, pt.lon, 16);
    }
  }
  const mapPanel = h('div', { class: 'f', style: { marginTop: '6px' } }, h('label', {}, 'On the map'), mapBox, mapNote);
  setTimeout(() => {
    mapBox.replaceChildren(h('div', { class: 'hint', style: { padding: '14px' } }, 'Type a street address and it appears here.'));
    placeOnMap();
  }, 0);
  const reload = async () => {
    const d = await api('locationGet', id);
    L.contacts = d.contacts;
    drawContacts();
  };
  function drawContacts() {
    contacts.replaceChildren(
      ...(L.contacts.length
        ? L.contacts.map((c) =>
            h(
              'div',
              { class: 'pl' },
              h(
                'div',
                { class: 't' },
                h('b', {}, c.name),
                h('span', { class: 'p' }, `${c.label || 'Contact'}  ·  ${c.phone || ''}${c.note ? '  ·  ' + c.note : ''}`)
              ),
              h('a', { onClick: () => go('person', c.person_id) }, 'Open'),
              h(
                'a',
                {
                  onClick: async () => {
                    const lb = await askBox('Role at this location', 'Role (owner, manager, neighbor)', c.label);
                    if (lb != null) {
                      await api('contactUpdate', c.id, lb, c.note);
                      await reload();
                    }
                  },
                },
                'Change'
              ),
              h(
                'button',
                {
                  class: 'trash',
                  title: 'Remove contact',
                  onClick: async () => {
                    await api('contactRemove', c.id);
                    await reload();
                  },
                },
                trashSvg()
              )
            )
          )
        : [h('div', { class: 'hint' }, 'No contacts yet.')])
    );
  }
  async function addContact() {
    const people = await api('peopleAll');
    const inp = h('input', { placeholder: 'Type a name' });
    const lb = h('input', { placeholder: 'Role: owner, manager, neighbor' });
    const list = h('div', { style: { maxHeight: '200px', overflow: 'auto', marginTop: '6px' } });
    let pick = null,
      close;
    const dr = () => {
      const t = inp.value.toLowerCase();
      list.replaceChildren(
        ...looseSearch(people, t)
          .rows.slice(0, 30)
          .map((p) =>
            h(
              'div',
              {
                class: 'pl',
                style: { cursor: 'pointer', outline: pick === p ? '1px solid var(--accent)' : 'none' },
                onClick: () => {
                  pick = p;
                  dr();
                },
              },
              h('div', { class: 't' }, h('b', {}, p.name), h('span', { class: 'p' }, p.phone))
            )
          )
      );
    };
    inp.addEventListener('input', () => {
      pick = null;
      dr();
    });
    dr();
    close = modal(
      'Add a contact',
      h(
        'div',
        {},
        inp,
        list,
        h('div', { class: 'f', style: { marginTop: '8px' } }, h('label', {}, 'Role'), lb),
        h('div', { class: 'hint' }, 'Not in the list? Type the name and press Add. A new person is made for you.'),
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                const r = await api('contactAdd', {
                  locationId: id,
                  personId: pick && pick.id,
                  newName: inp.value.trim(),
                  label: lb.value,
                });
                if (r.ok === false) return toast(r.error);
                close();
                await reload();
              },
            },
            'Add'
          ),
          h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')
        )
      )
    );
  }
  drawContacts();
  const kindBox = combo({
    value: L.type || '',
    options: () => listOf('kinds'),
    placeholder: 'Pick or type a kind',
    addWord: 'Add kind',
    onType: (v) => {
      L.type = v;
    },
    onPick: (v) => {
      L.type = v;
      dirtyNow();
    },
    onAddNew: (v) => listAdd('kinds', v),
  });
  const dirtyNow = () => K.guard && K.guard.paint && K.guard.paint();
  const tagsBox = tagPicker({
    tags: String(L.tags || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
    options: () => listOf('tagsPlaces'),
    onChange: (t) => {
      L.tags = t.join(', ');
      dirtyNow();
    },
    onAddNew: (t) => listAdd('tagsPlaces', t),
  });
  function problem() {
    if (!L.name.trim()) return 'Type a name for the location.';
    const st = stateAbbr(L.state);
    if (L.state && st !== stateAbbr(opened.state) && CHECK.state(st)) return 'State: ' + CHECK.state(st);
    if (L.zip && L.zip !== opened.zip && CHECK.zip(L.zip, L)) return 'ZIP: ' + CHECK.zip(L.zip, L);
    return '';
  }
  async function save(quiet) {
    err.textContent = '';
    L.state = stateAbbr(L.state);
    const bad = problem();
    if (bad) {
      err.textContent = bad;
      return false;
    }
    if (L.type && !listOf('kinds').some((k) => k.toLowerCase() === L.type.toLowerCase())) await listAdd('kinds', L.type);
    const r = await api('locationSave', {
      id: L.id || (isNew ? undefined : id),
      name: L.name.trim(),
      address: L.address,
      city: L.city,
      state: L.state,
      zip: L.zip,
      type: L.type,
      tags: L.tags,
      notes: L.notes,
    });
    if (!r.ok) {
      err.textContent = r.error;
      return false;
    }
    if (pendingPhoto) {
      await api('photoSet', 'location', r.id, pendingPhoto);
      pendingPhoto = null;
    }
    if (isNew) {
      K.guard = null;
      toast('Saved.');
      go('place', r.id);
      return true;
    }
    if (!quiet) toast('Saved.');
    loadLists();
    return true;
  }
  const saveBtn = h('button', { class: 'go mute', disabled: true, onClick: () => K.guard.save() }, 'Save');
  const head = h(
    'div',
    { class: 'head' },
    isNew
      ? h(
          'div',
          {
            class: 'avatar',
            title: 'Click to add a picture',
            onClick: async () => {
              const u = await pickImage();
              if (u) {
                pendingPhoto = u;
                head.querySelector('.avatar').replaceChildren(h('img', { src: u }));
                dirtyNow();
              }
            },
          },
          '+'
        )
      : avatar('location', id, L.name, async () => {
          const u = await pickImage();
          if (u) {
            await api('photoSet', 'location', id, u);
            head.querySelector('.avatar').replaceChildren(h('img', { src: u }));
            toast('Picture saved.');
          }
        }),
    h(
      'div',
      { style: { flex: 1 } },
      h('div', { class: 'eye' }, isNew ? 'New location' : 'Location'),
      h('h2', {}, isNew ? 'Add a location' : L.name),
      h('div', { class: 'hint' }, 'Click the picture to ' + (isNew ? 'add one.' : 'change it.'))
    ),
    isNew
      ? null
      : h(
          'button',
          {
            class: 'ob2',
            title: 'Hide this location. You can restore it later.',
            onClick: async () => {
              await api('locationArchive', id, !L.archived);
              K.guard = null;
              toast(L.archived ? 'Location is back.' : 'Archived. Find it under Archived on the Locations page.');
              go('places');
            },
          },
          L.archived ? 'Restore' : 'Archive'
        ),
    isNew
      ? null
      : iconBtn('trash', 'Delete location', async () => {
          if (
            await confirmBox(
              'Delete this location?',
              `${L.name} will be removed for good${L.usedOn.length ? ' and taken off ' + plural(L.usedOn.length, 'project') + ': ' + L.usedOn.map((u) => u.name).join(', ') : ''}. The contacts stay in your book.`,
              'Delete for good',
              'Cancel',
              { danger: true }
            )
          ) {
            sayAs(`${L.name} is deleted.`);
            await api('locationDelete', id);
            K.guard = null;
            go('places');
          }
        })
  );
  const page = h(
    'div',
    { class: 'page' },
    h('a', { class: 'back', onClick: () => go('places') }, '‹ Locations'),
    head,
    // The boxes on the left, the map pinned on the right where it stays in view. You watch the
    // pin move as you type the address, instead of scrolling down to find out whether it landed
    // in the right place.
    h(
      'div',
      { class: 'scroll' },
      h(
        'div',
        { class: 'edsplit' },
        h(
          'div',
          { class: 'edl' },
          F('Name', 'name', { ph: 'What you call this place', caps: 'name' }),
          F('Street address', 'address', { suggest: true, ph: 'Start typing and pick from the list' }),
          h(
            'div',
            { class: 'row' },
            F('City', 'city', { kind: 'city' }),
            F('State', 'state', { kind: 'state', ph: 'PA' }),
            F('ZIP', 'zip', { kind: 'zip', ph: '18503' })
          ),
          h(
            'div',
            { class: 'row' },
            h('div', { class: 'f' }, h('label', {}, 'Kind (house, store, park)'), kindBox.el),
            h('div', { class: 'f' }, h('label', {}, 'Tags'), tagsBox)
          ),
          F('Notes (parking, power, rules)', 'notes', { area: true }),
          isNew
            ? h('div', { class: 'hint' }, 'Save first. Then you can add contacts.')
            : h(
                'div',
                {},
                h('h3', { class: 'l' }, 'Contacts'),
                contacts,
                h('button', { class: 'ob2 sm', onClick: addContact }, '+ Add a contact'),
                h('h3', { class: 'l' }, 'Used on'),
                L.usedOn.length
                  ? L.usedOn.map((u) =>
                      h(
                        'div',
                        { class: 'pl' },
                        h('div', { class: 't' }, h('b', {}, u.name), h('span', { class: 'p' }, plural(u.days, 'day'))),
                        h('a', { onClick: () => go('project', u.pid) }, 'Open project')
                      )
                    )
                  : h('div', { class: 'hint' }, 'Not used on a project yet.')
              )
        ),
        h('div', { class: 'edr' }, mapPanel)
      )
    ),
    err,
    h('div', { class: 'btns' }, saveBtn, h('a', { class: 'lnk', onClick: () => go('places') }, 'Back to locations'))
  );
  page.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!saveBtn.disabled) K.guard.save();
    }
  });
  dirtyBar({
    root: page,
    btn: saveBtn,
    save,
    snap: () =>
      JSON.stringify(
        norm({ n: L.name, a: L.address, c: L.city, s: L.state, z: L.zip, t: L.type, g: L.tags, o: L.notes, p: !!pendingPhoto })
      ),
  });
  return page;
}
