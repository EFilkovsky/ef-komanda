// EF Komanda map proxy, as a Cloudflare Worker.
//
// The desktop app holds no Google key. It asks this Worker, this Worker asks Google with
// a key that never leaves Cloudflare, and the answer goes back. That is the only
// arrangement that works for an app people install, because anything shipped inside a
// .exe can be read back out of it.
//
// Three secrets, set in the Worker's Settings -> Variables, each marked Secret:
//   GOOGLE_MAPS_SERVER_KEY   Geocoding, Places, Routes. Restricted to "None" (Cloudflare
//                            has no fixed IP) and locked to those four APIs instead.
//   GOOGLE_MAPS_BROWSER_KEY  Written into /map.html, which the app shows in a window.
//                            Anyone who opens that page can read it, which is exactly why
//                            it is restricted by HTTP referrer to this Worker's domain.
//   GOOGLE_MAPS_MAP_ID       Optional. A Map ID from the Cloud console, for styled maps.
//
// The hard spend limit is NOT here. It is set per API in the Google Cloud console, under
// Quotas, as requests per day. Google enforces that one and nothing can get past it. The
// limits below only stop a single copy of the app being rude.

const COST = { autocomplete: 1, details: 2, geocode: 2, route: 4 };
const MIN = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const GEO_TTL = 29 * DAY; // a day inside Google's 30-day limit on storing coordinates
const MAX_TEXT = 300; // no real address is longer; anything more is not an address
const MAX_BODY = 16 * 1024;

// ---- rate limiting ------------------------------------------------------------------
// Per isolate, and Cloudflare runs many, so this is a speed bump rather than a wall. It
// catches the thing worth catching: one copy of the app stuck in a loop. The money is
// guarded by the Google quota, which is absolute.
const hits = new Map();
function take(id, limit, windowMs, cost) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k);
  let e = hits.get(id);
  if (!e || now >= e.resetAt) {
    e = { n: 0, resetAt: now + windowMs };
    hits.set(id, e);
  }
  if (e.n + cost > limit) return { ok: false, retryAfter: Math.ceil((e.resetAt - now) / 1000) };
  e.n += cost;
  return { ok: true };
}
// Would this fit? Looks without counting.
function room(id, limit, windowMs, cost) {
  const now = Date.now();
  const e = hits.get(id);
  if (!e || now >= e.resetAt) return cost > limit ? { ok: false, retryAfter: Math.ceil(windowMs / 1000) } : { ok: true };
  return e.n + cost > limit ? { ok: false, retryAfter: Math.ceil((e.resetAt - now) / 1000) } : { ok: true };
}
function gate(env, id, cost, address) {
  // 120 is about 60 address lookups a minute: enough for someone importing a list of
  // locations in one go, nowhere near what a stuck loop would produce. The real spending
  // limit is the daily quota in the Google console, not this.
  const perMin = Number(env.RATE_PER_MINUTE || 120);
  const perDay = Number(env.RATE_PER_DAY || 500);
  // The install id is made up by whoever is asking, so on its own it limits nothing: a new
  // id with every request would never be stopped. The network address cannot be chosen that
  // way. It gets four times one install's allowance, which leaves room for a few PCs behind
  // one router.
  const gates = [
    ['m:' + id, perMin, MIN],
    ['d:' + id, perDay, DAY],
  ];
  if (address) gates.push(['am:' + address, perMin * 4, MIN], ['ad:' + address, perDay * 4, DAY]);
  // Look at every gate first, and count only when all of them have room.
  for (const [k, limit, win] of gates) {
    const r = room(k, limit, win, cost);
    if (!r.ok) return r;
  }
  for (const [k, limit, win] of gates) take(k, limit, win, cost);
  return { ok: true };
}

// Each install sends a random id it made up on first run. It is not an account and says
// nothing about who the person is; it only stops one copy using everyone else's quota.
// cf-connecting-ip is set by Cloudflare itself and cannot be sent by the caller.
const clientIp = (request) => request.headers.get('cf-connecting-ip') || '?';
function clientId(request) {
  const h = String(request.headers.get('x-komanda-install') || '').slice(0, 64);
  if (/^[A-Za-z0-9_-]{8,64}$/.test(h)) return 'i:' + h;
  return 'ip:' + clientIp(request);
}

// ---- the shared cache ---------------------------------------------------------------
// Cloudflare's edge cache, so a location looked up by one person is free for the next.
// This is the main thing keeping the bill down, and it survives restarts, unlike memory.
async function cached(key, ttl, make) {
  const url = 'https://komanda-cache.invalid/' + key;
  const store = caches.default;
  const hit = await store.match(url);
  if (hit) return { value: await hit.json(), cached: true };
  const value = await make();
  await store.put(
    url,
    new Response(JSON.stringify(value), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${Math.floor(ttl / 1000)}` },
    })
  );
  return { value, cached: false };
}

// ---- Google -------------------------------------------------------------------------
// Field masks are not optional. Places (New) prices a request by the most expensive field
// you ask for, so asking for everything turns an Essentials call into an Enterprise one.
// Each mask below is the smallest that answers the question.
async function call(env, url, { method = 'GET', body, headers = {} } = {}) {
  const key = env.GOOGLE_MAPS_SERVER_KEY || '';
  if (!key) throw err(503, 'The server has no Google Maps key set.');
  const res = await fetch(url, {
    method,
    headers: { 'X-Goog-Api-Key': key, 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* Google sent something that is not JSON */
  }
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || `Google answered ${res.status}`;
    throw err(res.status === 429 ? 429 : 502, msg);
  }
  return json;
}
const err = (status, message) => Object.assign(new Error(message), { status });
const redact = (s) => String(s || '').replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza***');

// A session token ties the keystrokes and the one Place Details that follows into a single
// billed session. Without it every keystroke is its own billable request, which is the
// usual way a maps bill gets out of hand.
async function autocomplete(env, { input, sessionToken, country = 'us' }) {
  const body = { input, sessionToken, includedRegionCodes: country ? [country] : undefined };
  const j = await call(env, 'https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    body,
    headers: { 'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat' },
  });
  return (j.suggestions || [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .map((p) => ({
      placeId: p.placeId,
      main: (p.structuredFormat && p.structuredFormat.mainText && p.structuredFormat.mainText.text) || '',
      secondary: (p.structuredFormat && p.structuredFormat.secondaryText && p.structuredFormat.secondaryText.text) || '',
    }));
}

const comp = (list, type) => {
  const c = (list || []).find((x) => (x.types || []).includes(type));
  return c ? { long: c.longText || '', short: c.shortText || '' } : { long: '', short: '' };
};

function shapePlace(j) {
  const a = j.addressComponents || [];
  const num = comp(a, 'street_number').long;
  const route = comp(a, 'route').long;
  return {
    placeId: j.id || '',
    name: (j.displayName && j.displayName.text) || '',
    street: [num, route].filter(Boolean).join(' '),
    city:
      comp(a, 'locality').long || comp(a, 'postal_town').long || comp(a, 'sublocality').long || comp(a, 'administrative_area_level_3').long,
    state: comp(a, 'administrative_area_level_1').short,
    zip: comp(a, 'postal_code').long,
    country: comp(a, 'country').short,
    formatted: j.formattedAddress || '',
    lat: j.location ? j.location.latitude : null,
    lon: j.location ? j.location.longitude : null,
    // Whether Google matched a building number or only the street. The app says so on
    // screen rather than letting a pin that is a street away look exact.
    exact: !!num,
  };
}

async function placeDetails(env, { placeId, sessionToken }) {
  const u = new URL('https://places.googleapis.com/v1/places/' + encodeURIComponent(placeId));
  if (sessionToken) u.searchParams.set('sessionToken', sessionToken);
  const j = await call(env, u.toString(), {
    headers: { 'X-Goog-FieldMask': 'id,location,formattedAddress,addressComponents,displayName,shortFormattedAddress' },
  });
  return shapePlace(j);
}

async function geocode(env, { address, region = 'us' }) {
  const key = env.GOOGLE_MAPS_SERVER_KEY || '';
  if (!key) throw err(503, 'The server has no Google Maps key set.');
  const u = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  u.searchParams.set('address', address);
  if (region) u.searchParams.set('region', region);
  u.searchParams.set('key', key); // this endpoint still takes the key in the query
  const res = await fetch(u.toString());
  const j = await res.json();
  if (j.status === 'ZERO_RESULTS') return null;
  if (j.status !== 'OK') throw err(j.status === 'OVER_QUERY_LIMIT' ? 429 : 502, j.error_message || j.status);
  const r = j.results[0];
  const num = comp(r.address_components, 'street_number').long;
  return {
    placeId: r.place_id,
    formatted: r.formatted_address,
    lat: r.geometry.location.lat,
    lon: r.geometry.location.lng,
    // ROOFTOP means Google put the point on the building. Anything else is an
    // interpolation or the middle of a road, and the app should say so.
    exact: r.geometry.location_type === 'ROOFTOP' || !!num,
    precision: r.geometry.location_type || '',
  };
}

const placeOrPoint = (x) => (x && x.placeId ? { placeId: x.placeId } : { location: { latLng: { latitude: x.lat, longitude: x.lon } } });

// Replaces the old Directions API. The mask keeps it to the cheapest tier: distance and
// duration only, no polyline, no per-step directions.
async function route(env, { from, to, mode = 'DRIVE' }) {
  const j = await call(env, 'https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration' },
    body: {
      origin: placeOrPoint(from),
      destination: placeOrPoint(to),
      travelMode: mode,
      routingPreference: mode === 'DRIVE' ? 'TRAFFIC_AWARE' : undefined,
    },
  });
  const r = (j.routes || [])[0];
  if (!r) return null;
  return { meters: r.distanceMeters || 0, seconds: Number(String(r.duration || '0s').replace('s', '')) };
}

// ---- endpoints ------------------------------------------------------------------------
const ROUTES = {
  'GET /health': async () => ({ ok: true, service: 'ef-komanda-map-proxy' }),

  'POST /v1/autocomplete': async (env, body) => {
    const input = String(body.input || '')
      .trim()
      .slice(0, MAX_TEXT);
    if (input.length < 4) return { suggestions: [] }; // nothing useful comes back shorter
    const token = String(body.sessionToken || '').slice(0, 64) || undefined;
    return { suggestions: await autocomplete(env, { input, sessionToken: token, country: body.country || 'us' }) };
  },

  'POST /v1/place': async (env, body) => {
    const id = String(body.placeId || '').trim();
    if (!id) throw err(400, 'placeId is needed.');
    const token = String(body.sessionToken || '').slice(0, 64) || undefined;
    // A place ID may be kept indefinitely under Google's terms, but the coordinates that
    // come with it may not, so this is capped at the same 29 days as a geocode.
    const r = await cached('place/' + id, GEO_TTL, () => placeDetails(env, { placeId: id, sessionToken: token }));
    return { place: r.value, cached: r.cached };
  },

  'POST /v1/geocode': async (env, body) => {
    const address = String(body.address || '').trim();
    if (!address) throw err(400, 'address is needed.');
    if (address.length > MAX_TEXT) throw err(400, 'That address is too long.');
    const k = 'geo/' + encodeURIComponent(address.toLowerCase());
    // A miss is cached too, so a bad address is not paid for twice.
    const r = await cached(k, GEO_TTL, () => geocode(env, { address, region: body.region || 'us' }));
    return { result: r.value, cached: r.cached };
  },

  'POST /v1/route': async (env, body) => {
    if (!body.from || !body.to) throw err(400, 'from and to are needed.');
    return { route: await route(env, { from: body.from, to: body.to, mode: body.mode || 'DRIVE' }) };
  },
};

// ---- the map page -----------------------------------------------------------------------
// Served from this Worker's own domain so the referrer restriction on the browser key works.
const MAP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>EF Komanda map</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html, body { margin: 0; height: 100%; background: #0d0d0f; }
  #map { position: absolute; inset: 0; }
  /* Nothing is drawn over the bottom strip of the map: that is where Google puts its
     logo and the attributions, and covering them breaks the terms of service. */
  #msg {
    position: absolute; left: 0; right: 0; top: 0; padding: 10px 14px;
    font: 13px/1.45 system-ui, sans-serif; color: #ece8e1; background: rgba(13,13,15,.92);
    border-bottom: 1px solid #2e2e33; display: none;
  }
</style>
</head>
<body>
<div id="map"></div>
<div id="msg"></div>
<script>
  // The app talks to this page with postMessage. The page holds no data of its own and
  // never calls anything but Google Maps.
  const KEY = decodeURIComponent('__BROWSER_KEY__');
  const MAP_ID = decodeURIComponent('__MAP_ID__');
  const el = document.getElementById('map');
  const msg = document.getElementById('msg');
  const say = (t) => { msg.textContent = t || ''; msg.style.display = t ? 'block' : 'none'; };

  let map = null, markers = [], info = null, ready = false;
  const queue = [];

  // '*' because the app's page is a local file, which has no origin that could be named here.
  // What is sent is only "ready", "moved" and the id of a clicked pin.
  function tell(type, data) { parent.postMessage({ source: 'komanda-map', type, ...data }, '*'); }

  async function start() {
    if (!KEY) return say('This server has no browser key set, so the map cannot draw.');
    try {
      const { Map } = await google.maps.importLibrary('maps');
      map = new Map(el, {
        center: { lat: 41.4090, lng: -75.6624 },
        zoom: 12,
        mapId: MAP_ID || undefined,
        mapTypeControl: true,
        streetViewControl: true,
        fullscreenControl: false,
        // The app says which look it is in (?scheme=light or dark). Anything else keeps the dark map.
        colorScheme: new URLSearchParams(location.search).get('scheme') === 'light' ? 'LIGHT' : 'DARK',
      });
      // Tell the app when the person moves the map themselves, so it stops re-centring it.
      // Only a drag or the mouse wheel counts: zoom_changed and center_changed also fire when
      // the app itself moves the map.
      map.addListener('dragstart', () => tell('moved'));
      el.addEventListener('wheel', () => tell('moved'), { passive: true });
      ready = true;
      tell('ready');
      while (queue.length) handle(queue.shift());
    } catch (e) {
      say('The map could not load. ' + (e && e.message ? e.message : ''));
    }
  }

  async function setPins(pins, fit) {
    if (!map) return;
    const { AdvancedMarkerElement } = MAP_ID ? await google.maps.importLibrary('marker') : {};
    markers.forEach((m) => { m.map = null; if (m.setMap) m.setMap(null); });
    markers = [];
    const bounds = new google.maps.LatLngBounds();
    for (const p of pins) {
      if (p.lat == null) continue;
      const pos = { lat: p.lat, lng: p.lon };
      let m;
      if (AdvancedMarkerElement) {
        const dot = document.createElement('div');
        dot.style.cssText = \`width:\${p.selected ? 16 : 12}px;height:\${p.selected ? 16 : 12}px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:\${p.selected ? '#c8412b' : '#8a857d'};border:2px solid #0d0d0f\`;
        m = new AdvancedMarkerElement({ map, position: pos, title: p.label || '', content: dot, zIndex: p.selected ? 2 : 1 });
      } else {
        m = new google.maps.Marker({ map, position: pos, title: p.label || '', zIndex: p.selected ? 2 : 1 });
      }
      m.addListener('click', () => tell('pick', { id: p.id }));
      markers.push(m);
      bounds.extend(pos);
      if (p.selected && p.label) {
        if (info) info.close();
        info = new google.maps.InfoWindow({ content: \`<div style="font:600 13px system-ui;color:#111">\${esc(p.label)}</div>\${p.sub ? \`<div style="font:12px system-ui;color:#555">\${esc(p.sub)}</div>\` : ''}\` });
        info.open({ map, anchor: m, shouldFocus: false }); // the keyboard stays with Komanda
      }
    }
    if (fit && markers.length) {
      if (markers.length === 1) { map.setCenter(bounds.getCenter()); map.setZoom(16); }
      else map.fitBounds(bounds, 48);
    }
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function handle(m) {
    if (!ready) { queue.push(m); return; }
    if (m.type === 'pins') setPins(m.pins || [], m.fit !== false);
    else if (m.type === 'goTo' && m.lat != null) { map.setCenter({ lat: m.lat, lng: m.lon }); if (m.zoom) map.setZoom(m.zoom); }
    else if (m.type === 'note') say(m.text);
  }

  // Only the window this page is framed in may give it orders.
  addEventListener('message', (e) => { const d = e.data; if (e.source === parent && d && d.source === 'komanda-app') handle(d); });

  // Google's own loader. Written out rather than script-tagged so the key is not in the
  // markup twice, and so a missing key fails with a message instead of a blank square.
  (function (g) {
    let h, a, k, p = 'The Google Maps JavaScript API', c = 'google', l = 'importLibrary', q = '__ib__', m = document, b = window;
    b = b[c] || (b[c] = {});
    const d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams(), u = () => h || (h = new Promise(async (f, n) => {
      a = m.createElement('script');
      e.set('libraries', [...r] + '');
      for (k in g) e.set(k.replace(/[A-Z]/g, (t) => '_' + t[0].toLowerCase()), g[k]);
      e.set('callback', c + '.maps.' + q);
      a.src = \`https://maps.\${c}apis.com/maps/api/js?\` + e;
      d[q] = f; a.onerror = () => (h = n(Error(p + ' could not load.')));
      a.nonce = (m.querySelector('script[nonce]') || {}).nonce || ''; m.head.append(a);
    }));
    d[l] ? console.warn(p + ' only loads once.') : (d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)));
  })({ key: KEY, v: 'weekly' });

  start();
</script>
</body>
</html>
`;

function serveMap(env) {
  const html = MAP_HTML.replace(/__BROWSER_KEY__/g, encodeURIComponent(env.GOOGLE_MAPS_BROWSER_KEY || '')).replace(
    /__MAP_ID__/g,
    encodeURIComponent(env.GOOGLE_MAPS_MAP_ID || '')
  );
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      // Only this Worker's own pages and the desktop app may put it in a frame.
      'Content-Security-Policy': "frame-ancestors 'self' app://* file://*",
    },
  });
}

const json = (code, body, extra = {}) =>
  new Response(JSON.stringify(body), {
    status: code,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
      ...extra,
    },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const key = request.method + ' ' + url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, X-Komanda-Install',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    if (key === 'GET /map.html' || key === 'GET /map') return serveMap(env);

    const handler = ROUTES[key];
    if (!handler) return json(404, { error: 'No such endpoint.' });

    if (key !== 'GET /health') {
      const kind = url.pathname.split('/').pop();
      const g = gate(env, clientId(request), COST[kind] || 1, 'ip:' + clientIp(request));
      if (!g.ok) {
        return json(
          429,
          { error: 'Too many map lookups just now. Give it a moment.', retryAfter: g.retryAfter },
          { 'Retry-After': String(g.retryAfter) }
        );
      }
    }

    try {
      let body = {};
      if (request.method === 'POST') {
        // Refuse by the declared size before reading anything, then check what actually arrived.
        if (Number(request.headers.get('content-length') || 0) > MAX_BODY) throw err(413, 'Too much data.');
        const text = await request.text();
        if (text.length > MAX_BODY) throw err(413, 'Too much data.');
        if (text) {
          try {
            body = JSON.parse(text);
          } catch {
            throw err(400, 'That was not JSON.');
          }
        }
      }
      return json(200, await handler(env, body));
    } catch (e) {
      const code = Number.isInteger(e.status) ? e.status : 502;
      // Never let Google's own message through untouched: it can carry the key back out.
      const safe =
        code === 400 || code === 413
          ? e.message
          : code === 429
            ? 'The map service is busy. Try again shortly.'
            : 'The map service could not answer that.';
      // Google's refusals quote the key back at you, and these logs are readable in the
      // Cloudflare dashboard, so take any key-shaped thing out before writing it down.
      if (code >= 500) console.error('[maps-proxy]', key, redact(e.message));
      return json(code, { error: safe });
    }
  },
};
