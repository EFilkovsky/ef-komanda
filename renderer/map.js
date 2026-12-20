// A small slippy map. No library: a grid of OpenStreetMap tiles, drag to pan, wheel to zoom.
// Tiles are fetched whenever a map is on screen. The Locations page shows one as soon as it
// opens; About (Settings) says so in plain words.
const TILE = 256;
const lon2x = (lon, z) => ((lon + 180) / 360) * Math.pow(2, z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z);
};

// One map, however many pins. The detail page passes a single point; Locations passes the
// whole book. Everything below works the same either way.
function slippyMap({ pins = [], zoom = 15, height = 320, onPick = null, fill = false, onMoved = null }) {
  let z = zoom;
  let marks = pins.slice();
  const first = marks.find((m) => m.selected) || marks[0] || { lat: 0, lon: 0 };
  let cx = lon2x(first.lon, z) * TILE; // centre, in pixels at this zoom
  let cy = lat2y(first.lat, z) * TILE;

  const layer = h('div', { style: { position: 'absolute', inset: '0', overflow: 'hidden' } });
  const pinLayer = h('div', { class: 'mappins' });
  const credit = h(
    'a',
    { class: 'mapcred', title: 'Map data from OpenStreetMap', onClick: () => api('openUrl', 'https://www.openstreetmap.org/copyright') },
    '© OpenStreetMap'
  );
  const zin = h('button', { class: 'mapz', title: 'Zoom in', onClick: () => setZoom(z + 1) }, '+');
  const zout = h('button', { class: 'mapz', title: 'Zoom out', onClick: () => setZoom(z - 1) }, '−');
  const wrap = h(
    'div',
    { class: 'mapwrap' + (fill ? ' fill' : ''), style: fill ? {} : { height: height + 'px' } },
    layer,
    pinLayer,
    h('div', { class: 'mapzs' }, zin, zout),
    credit
  );

  function draw() {
    const w = wrap.clientWidth || 600,
      hgt = wrap.clientHeight || height;
    const n = Math.pow(2, z);
    const left = cx - w / 2,
      top = cy - hgt / 2;
    const x0 = Math.floor(left / TILE),
      y0 = Math.floor(top / TILE);
    const x1 = Math.floor((left + w) / TILE),
      y1 = Math.floor((top + hgt) / TILE);
    const tiles = [];
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        const tx = ((x % n) + n) % n;
        tiles.push(
          h('img', {
            src: `https://tile.openstreetmap.org/${z}/${tx}/${y}.png`,
            alt: '',
            draggable: 'false',
            loading: 'lazy',
            style: {
              position: 'absolute',
              width: TILE + 'px',
              height: TILE + 'px',
              left: Math.round(x * TILE - left) + 'px',
              top: Math.round(y * TILE - top) + 'px',
            },
          })
        );
      }
    }
    layer.replaceChildren(...tiles);
    // Pins stay on their address rather than in the middle, so panning away shows you moved.
    const out = [];
    for (const m of marks) {
      if (m.lat == null) continue;
      const px = lon2x(m.lon, z) * TILE - left,
        py = lat2y(m.lat, z) * TILE - top;
      if (px < -30 || py < -40 || px > w + 30 || py > hgt + 30) continue;
      const el = h('div', {
        class: 'mappin' + (m.selected ? ' on' : ''),
        title: m.label || '',
        style: { left: px + 'px', top: py + 'px' },
        onPointerdown: onPick
          ? (e) => {
              e.stopPropagation();
            }
          : null,
        onClick: onPick ? () => onPick(m.id) : null,
      });
      out.push(el);
      if (m.selected && m.label)
        out.push(
          h(
            'div',
            { class: 'maplab', style: { left: px + 'px', top: py + 'px' } },
            h('b', {}, m.label),
            m.sub ? h('span', {}, m.sub) : null
          )
        );
    }
    pinLayer.replaceChildren(...out);
  }
  function setZoom(nz, anchor) {
    nz = Math.max(2, Math.min(19, nz));
    if (nz === z) return;
    const f = Math.pow(2, nz - z);
    if (anchor) {
      cx = (cx + anchor.dx) * f - anchor.dx;
      cy = (cy + anchor.dy) * f - anchor.dy;
    } else {
      cx *= f;
      cy *= f;
    }
    z = nz;
    draw();
  }
  // Pointer capture, so a fast drag does not drop the map the way the old splitter did.
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    wrap.setPointerCapture(e.pointerId);
    wrap.classList.add('grabbing');
    const sx = e.clientX,
      sy = e.clientY,
      ox = cx,
      oy = cy;
    const mv = (m) => {
      cx = ox - (m.clientX - sx);
      cy = oy - (m.clientY - sy);
      if (onMoved && (Math.abs(m.clientX - sx) > 3 || Math.abs(m.clientY - sy) > 3)) onMoved();
      draw();
    };
    const up = () => {
      wrap.removeEventListener('pointermove', mv);
      wrap.removeEventListener('pointerup', up);
      wrap.removeEventListener('pointercancel', up);
      try {
        wrap.releasePointerCapture(e.pointerId);
      } catch {
        /* gone */
      }
      wrap.classList.remove('grabbing');
    };
    wrap.addEventListener('pointermove', mv);
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', up);
  });
  wrap.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (onMoved) onMoved();
      const r = wrap.getBoundingClientRect();
      setZoom(z + (e.deltaY < 0 ? 1 : -1), { dx: e.clientX - r.left - r.width / 2, dy: e.clientY - r.top - r.height / 2 });
    },
    { passive: false }
  );
  wrap.addEventListener('dblclick', () => setZoom(z + 1));

  const ro = new ResizeObserver(() => {
    if (!wrap.isConnected) return ro.disconnect();
    draw();
  });
  setTimeout(() => {
    draw();
    ro.observe(wrap);
  }, 0);

  // Changing the pins or moving to one must not throw away where the person panned to,
  // unless they asked to go somewhere.
  wrap.setPins = (next) => {
    marks = next.slice();
    draw();
  };
  wrap.goTo = (lat, lon, nz) => {
    if (lat == null) return;
    if (nz) z = Math.max(2, Math.min(19, nz));
    cx = lon2x(lon, z) * TILE;
    cy = lat2y(lat, z) * TILE;
    draw();
  };
  // Frame a named set of pins; with none named, frame them all.
  wrap.fitPins = (ids) => {
    const want = new Set(ids || []);
    fit(marks.filter((m) => m.lat != null && (!ids || want.has(m.id))));
  };
  wrap.fitAll = () => fit(marks.filter((m) => m.lat != null));
  function fit(pts) {
    if (!pts.length) return;
    if (pts.length === 1) return wrap.goTo(pts[0].lat, pts[0].lon, 16);
    const la = pts.map((p) => p.lat),
      lo = pts.map((p) => p.lon);
    const w = wrap.clientWidth || 600,
      hgt = wrap.clientHeight || height;
    for (let t = 19; t >= 2; t--) {
      const dx = (lon2x(Math.max(...lo), t) - lon2x(Math.min(...lo), t)) * TILE;
      const dy = (lat2y(Math.min(...la), t) - lat2y(Math.max(...la), t)) * TILE;
      if (dx < w * 0.8 && dy < hgt * 0.8) {
        z = t;
        break;
      }
    }
    cx = ((lon2x(Math.max(...lo), z) + lon2x(Math.min(...lo), z)) / 2) * TILE;
    cy = ((lat2y(Math.max(...la), z) + lat2y(Math.min(...la), z)) / 2) * TILE;
    draw();
  }
  return wrap;
}

// ---- Google map ---------------------------------------------------------------------
// Drawn by the Maps JavaScript API inside a page served from the proxy's own domain,
// which is what lets the browser key be locked to that domain. Nothing is drawn over the
// bottom of the frame: Google's logo and the attributions live there, and covering them
// breaks the terms.
//
// Same shape as slippyMap - setPins, goTo, fitAll, fitPins - so the pages using it do
// not care which one they got.
// One listener for every map, holding each frame weakly: a map that was never shown, or has
// been replaced, is simply dropped the next time a message arrives or a map is made.
const GMAPS = new Set(); // WeakRef(frame); the frame carries its own origin and handler
const gmapSweep = () => {
  for (const r of GMAPS) if (!r.deref()) GMAPS.delete(r);
};
addEventListener('message', (e) => {
  for (const r of GMAPS) {
    const f = r.deref();
    if (!f) {
      GMAPS.delete(r);
      continue;
    }
    if (e.source === f.contentWindow && e.origin === f._origin) f._onMsg(e.data);
  }
});
// The map is a page of its own and can take the keyboard for itself. Google's bubble with the
// place's name does so when it opens, and it opens whenever Komanda picks a place: after a click
// on a row, "/" and every other key went to the map and never reached Komanda. So when the
// keyboard goes to a map within two seconds of Komanda telling that map to do something, it is
// taken back and given to whatever had it a moment before. A click on the map at any other
// time is left alone: that is the user asking to work in the map.
let ownFocusLeft = null; // the box of Komanda's own that the keyboard left last, and when
addEventListener(
  'focusout',
  (e) => {
    ownFocusLeft = { el: e.target, at: Date.now() };
  },
  true
);
addEventListener('blur', () => {
  const left = ownFocusLeft;
  setTimeout(() => {
    for (const r of GMAPS) {
      const f = r.deref();
      if (!f || document.activeElement !== f || Date.now() - (f._told || 0) > 2000) continue;
      f.blur();
      if (left && Date.now() - left.at < 300 && left.el.isConnected && typeof left.el.focus === 'function') left.el.focus();
    }
  }, 0);
});
function googleMap({ pins = [], height = 320, fill = false, onPick = null, onMoved = null, mapUrl, origin }) {
  const frame = h('iframe', {
    src: mapUrl,
    title: 'Map',
    loading: 'lazy',
    referrerPolicy: 'origin', // the proxy's own origin, which is what the key is locked to
    sandbox: 'allow-scripts allow-same-origin allow-popups',
    style: { border: '0', width: '100%', height: '100%', display: 'block' },
  });
  const wrap = h('div', { class: 'mapwrap gmap' + (fill ? ' fill' : ''), style: fill ? {} : { height: height + 'px' } }, frame);

  let ready = false;
  const waiting = [];
  // Pin names and addresses go to the map service's own origin and nowhere else.
  const post = (m) => {
    if (!ready) return waiting.push(m);
    try {
      frame.contentWindow.postMessage({ source: 'komanda-app', ...m }, origin);
      frame._told = Date.now(); // when the map was last told to do something
    } catch {
      /* frame gone */
    }
  };

  frame._origin = origin;
  frame._onMsg = (d) => {
    if (!d || d.source !== 'komanda-map') return;
    if (d.type === 'ready') {
      ready = true;
      while (waiting.length) post(waiting.shift());
    } else if (d.type === 'pick' && onPick) onPick(d.id);
    else if (d.type === 'moved' && onMoved) onMoved();
  };
  gmapSweep();
  GMAPS.add(new WeakRef(frame));

  wrap.setPins = (next) => post({ type: 'pins', pins: next, fit: false });
  wrap.goTo = (lat, lon, zoom) => post({ type: 'goTo', lat, lon, zoom });
  wrap.fitAll = () => post({ type: 'pins', pins: wrap._pins || pins, fit: true });
  wrap.fitPins = (ids) => post({ type: 'pins', pins: (wrap._pins || pins).filter((p) => !ids || ids.includes(p.id)), fit: true });
  const realSet = wrap.setPins;
  wrap.setPins = (next) => {
    wrap._pins = next;
    realSet(next);
  };
  wrap._pins = pins;
  post({ type: 'pins', pins, fit: true });
  return wrap;
}

// Google when the proxy is set up and reachable, OpenStreetMap when it is not. The
// caller asks for a map and gets one either way.
async function mapView(opts) {
  let st = null;
  try {
    st = await api('mapStatus');
  } catch {
    /* fall through to OpenStreetMap */
  }
  let origin = '';
  try {
    origin = new URL(st.mapUrl).origin;
  } catch {
    /* no usable address: OpenStreetMap below */
  }
  if (st && st.mapUrl && origin && origin !== 'null' && !st.usingFallback) {
    // The map's own colors follow the look (R010 finding 10): Light gets Google's light map. The
    // map service reads this when the map is drawn; one that does not know it keeps its dark map.
    const scheme = document.body.classList.contains('light') ? 'light' : 'dark';
    const mapUrl = st.mapUrl + (st.mapUrl.includes('?') ? '&' : '?') + 'scheme=' + scheme;
    return googleMap({ ...opts, mapUrl, origin });
  }
  const m = slippyMap(opts);
  m.dataset.fallback = '1';
  return m;
}
