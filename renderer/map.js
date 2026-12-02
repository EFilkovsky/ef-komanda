// A small slippy map. No library: a grid of OpenStreetMap tiles, drag to pan, wheel to zoom.
// Tiles are only fetched once the person asks for a map, because this app otherwise keeps a
// location's address on their own computer.
const TILE = 256;
const lon2x = (lon, z) => ((lon + 180) / 360) * Math.pow(2, z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, z);
};

function miniMap({ lat, lon, zoom = 15, height = 320 }) {
  let z = zoom;
  let cx = lon2x(lon, z) * TILE;       // centre, in pixels at this zoom
  let cy = lat2y(lat, z) * TILE;

  const layer = h('div', { style: { position: 'absolute', inset: '0', overflow: 'hidden' } });
  const pin = h('div', { class: 'mappin', title: 'The address' });
  const credit = h('a', { class: 'mapcred', title: 'Map data from OpenStreetMap',
    onClick: () => api('openUrl', 'https://www.openstreetmap.org/copyright') }, '© OpenStreetMap');
  const zin = h('button', { class: 'mapz', title: 'Zoom in', onClick: () => setZoom(z + 1) }, '+');
  const zout = h('button', { class: 'mapz', title: 'Zoom out', onClick: () => setZoom(z - 1) }, '−');
  const wrap = h('div', { class: 'mapwrap', style: { height: height + 'px' } },
    layer, pin, h('div', { class: 'mapzs' }, zin, zout), credit);

  function draw() {
    const w = wrap.clientWidth || 600, hgt = wrap.clientHeight || height;
    const n = Math.pow(2, z);
    const left = cx - w / 2, top = cy - hgt / 2;
    const x0 = Math.floor(left / TILE), y0 = Math.floor(top / TILE);
    const x1 = Math.floor((left + w) / TILE), y1 = Math.floor((top + hgt) / TILE);
    const tiles = [];
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        const tx = ((x % n) + n) % n;
        tiles.push(h('img', {
          src: `https://tile.openstreetmap.org/${z}/${tx}/${y}.png`,
          alt: '', draggable: 'false', loading: 'lazy',
          style: { position: 'absolute', width: TILE + 'px', height: TILE + 'px',
            left: Math.round(x * TILE - left) + 'px', top: Math.round(y * TILE - top) + 'px' },
        }));
      }
    }
    layer.replaceChildren(...tiles);
    // The pin stays on the address, not in the middle, so panning away shows you have moved.
    const px = lon2x(lon, z) * TILE - left, py = lat2y(lat, z) * TILE - top;
    pin.style.left = px + 'px'; pin.style.top = py + 'px';
    pin.style.display = px < -20 || py < -20 || px > w + 20 || py > hgt + 20 ? 'none' : '';
  }
  function setZoom(nz, anchor) {
    nz = Math.max(2, Math.min(19, nz));
    if (nz === z) return;
    const f = Math.pow(2, nz - z);
    if (anchor) { cx = (cx + anchor.dx) * f - anchor.dx; cy = (cy + anchor.dy) * f - anchor.dy; }
    else { cx *= f; cy *= f; }
    z = nz; draw();
  }
  // Pointer capture, so a fast drag does not drop the map the way the old splitter did.
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); wrap.setPointerCapture(e.pointerId); wrap.classList.add('grabbing');
    const sx = e.clientX, sy = e.clientY, ox = cx, oy = cy;
    const mv = (m) => { cx = ox - (m.clientX - sx); cy = oy - (m.clientY - sy); draw(); };
    const up = () => {
      wrap.removeEventListener('pointermove', mv); wrap.removeEventListener('pointerup', up); wrap.removeEventListener('pointercancel', up);
      try { wrap.releasePointerCapture(e.pointerId); } catch { /* gone */ }
      wrap.classList.remove('grabbing');
    };
    wrap.addEventListener('pointermove', mv); wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
  });
  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    setZoom(z + (e.deltaY < 0 ? 1 : -1), { dx: e.clientX - r.left - r.width / 2, dy: e.clientY - r.top - r.height / 2 });
  }, { passive: false });
  wrap.addEventListener('dblclick', () => setZoom(z + 1));

  const ro = new ResizeObserver(() => { if (!wrap.isConnected) return ro.disconnect(); draw(); });
  setTimeout(() => { draw(); ro.observe(wrap); }, 0);
  return wrap;
}

// "Show the map" rather than loading one the moment a location opens: the tiles are fetched
// from the internet, and this app otherwise keeps an address on the person's own computer.
function mapPanel(addressParts) {
  const box = h('div', {});
  const q = addressParts.filter(Boolean).join(', ');
  const show = async () => {
    if (!q) { box.replaceChildren(h('div', { class: 'hint' }, 'Add an address and the map can find it.')); return; }
    box.replaceChildren(h('div', { class: 'hint' }, 'Finding it...'));
    const g = await api('geocode', q);
    if (!g) { box.replaceChildren(h('div', { class: 'hint' }, 'Could not find that address on the map.'),
      h('div', { class: 'btns' }, h('button', { class: 'ob2 sm', onClick: show }, 'Try again'))); return; }
    box.replaceChildren(miniMap({ lat: g.lat, lon: g.lon }),
      h('div', { class: 'hint', style: { marginTop: '6px' } }, 'Drag to move, scroll to zoom. Check the pin is on the right building before you send the call sheet.'));
  };
  box.replaceChildren(h('div', { class: 'btns', style: { marginTop: 0 } },
    h('button', { class: 'ob2 sm', onClick: show }, 'Show on a map'),
    h('span', { class: 'hint' }, 'Looks the address up on OpenStreetMap.')));
  return box;
}
