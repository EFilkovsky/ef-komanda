'use strict';
// EF Komanda's map proxy.
//
// The desktop app holds no Google key. It asks this server, this server asks Google
// with a key that never leaves the machine, and the answer goes back. That is the only
// arrangement that works for an app people install, because anything shipped inside a
// .exe can be read out of it.
//
// Two keys, two different jobs:
//   GOOGLE_MAPS_SERVER_KEY   restricted by IP to this server. Geocoding, Places, Routes.
//   GOOGLE_MAPS_BROWSER_KEY  restricted by HTTP referrer to this server's own domain.
//                            Written into /map.html, which the app shows in a window.
//                            It is visible to anyone who opens that page, which is
//                            exactly why the referrer restriction has to be set.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { makeLimiter } = require('./limit');
const { makeCache } = require('./cache');
const G = require('./google');

const env = (k, d) => (process.env[k] === undefined || process.env[k] === '' ? d : process.env[k]);
const PORT = Number(env('PORT', 8787));
const ORIGIN = String(env('PUBLIC_ORIGIN', '')).replace(/\/$/, '');

const limiter = makeLimiter({
  perMinute: Number(env('RATE_PER_MINUTE', 30)),
  perDay: Number(env('RATE_PER_DAY', 500)),
  globalPerDay: Number(env('GLOBAL_PER_DAY', 50000)),
});
const geoCache = makeCache();
const placeCache = makeCache();

// Each install sends a random id it made up on first run. It is not an account and says
// nothing about who the person is; it is only so one copy of the app cannot use up the
// quota that belongs to everyone else.
// The network address the request came from. X-Forwarded-For is written by whoever sends the
// request, so it is believed only as far as your own proxies wrote it: each proxy adds the
// address it saw to the right-hand end, so with TRUST_PROXY=1 (one proxy of yours in front)
// the last entry is the real one. With TRUST_PROXY unset the header is ignored.
const TRUST_PROXY = Math.max(0, Math.floor(Number(env('TRUST_PROXY', 0))) || 0);
function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (TRUST_PROXY > 0 && fwd.length >= TRUST_PROXY) return fwd[fwd.length - TRUST_PROXY];
  return req.socket.remoteAddress || '?';
}
function clientId(req) {
  const h = String(req.headers['x-komanda-install'] || '').slice(0, 64);
  if (/^[A-Za-z0-9_-]{8,64}$/.test(h)) return 'i:' + h;
  return 'ip:' + clientIp(req);
}

const send = (res, code, body, extra = {}) => {
  const s = JSON.stringify(body);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  });
  res.end(s);
};

async function readBody(req, cap = 16 * 1024) {
  const parts = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > cap) throw Object.assign(new Error('Too much data.'), { status: 413 });
    parts.push(c);
  }
  if (!n) return {};
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw Object.assign(new Error('That was not JSON.'), { status: 400 });
  }
}

// How much of the daily allowance each kind of call uses up. A route is not priced
// like a keystroke, so it does not count like one.
const COST = { autocomplete: 1, details: 2, geocode: 2, route: 4 };
const MAX_TEXT = 300; // no real address is longer; anything more is not an address

const ROUTES = {
  'GET /health': async () => ({ ok: true, clients: limiter.stats().clients, cached: geoCache.size() + placeCache.size() }),

  'POST /v1/autocomplete': async (body) => {
    const input = String(body.input || '')
      .trim()
      .slice(0, MAX_TEXT);
    if (input.length < 4) return { suggestions: [] }; // nothing useful comes back shorter than this
    const token = String(body.sessionToken || '').slice(0, 64) || undefined;
    return { suggestions: await G.autocomplete({ input, sessionToken: token, country: body.country || 'us' }) };
  },

  'POST /v1/place': async (body) => {
    const id = String(body.placeId || '').trim();
    if (!id) throw Object.assign(new Error('placeId is needed.'), { status: 400 });
    const hit = placeCache.get(id);
    if (hit) return { place: hit, cached: true };
    const place = await G.placeDetails({ placeId: id, sessionToken: String(body.sessionToken || '').slice(0, 64) || undefined });
    placeCache.put(id, place);
    return { place };
  },

  'POST /v1/geocode': async (body) => {
    const address = String(body.address || '').trim();
    if (!address) throw Object.assign(new Error('address is needed.'), { status: 400 });
    if (address.length > MAX_TEXT) throw Object.assign(new Error('That address is too long.'), { status: 400 });
    const k = address.toLowerCase();
    const hit = geoCache.get(k);
    if (hit !== undefined) return { result: hit, cached: true };
    const result = await G.geocode({ address, region: body.region || 'us' });
    geoCache.put(k, result); // a miss is cached too, so a bad address is not asked twice
    return { result };
  },

  'POST /v1/route': async (body) => {
    if (!body.from || !body.to) throw Object.assign(new Error('from and to are needed.'), { status: 400 });
    return { route: await G.route({ from: body.from, to: body.to, mode: body.mode || 'DRIVE' }) };
  },
};

// The map page, with the browser key written in and the app's own install id allowed to
// frame it. Served from this server's domain so the referrer restriction on that key works.
let mapHtml = null;
function serveMap(req, res) {
  if (mapHtml === null) mapHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'map.html'), 'utf8');
  const key = env('GOOGLE_MAPS_BROWSER_KEY', '');
  const html = mapHtml
    .replace(/__BROWSER_KEY__/g, encodeURIComponent(key))
    .replace(/__MAP_ID__/g, encodeURIComponent(env('GOOGLE_MAPS_MAP_ID', '')));
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    // Only this server's own pages and the desktop app may frame it.
    'Content-Security-Policy': "frame-ancestors 'self' app://* file://*",
  });
  res.end(html);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = `${req.method} ${url.pathname}`;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-Komanda-Install',
      'Access-Control-Max-Age': '86400',
    });
    return res.end();
  }
  if (key === 'GET /map.html' || key === 'GET /map') return serveMap(req, res);

  const handler = ROUTES[key];
  if (!handler) return send(res, 404, { error: 'No such endpoint.' });
  res.setHeader('Access-Control-Allow-Origin', '*');

  const kind = url.pathname.split('/').pop();
  if (key !== 'GET /health') {
    const gate = limiter.check(clientId(req), COST[kind] || 1, 'ip:' + clientIp(req));
    if (!gate.ok) {
      return send(
        res,
        429,
        {
          error: gate.why === 'global' ? 'The map service is busy. Try again later.' : 'Too many map lookups just now. Give it a moment.',
          retryAfter: gate.retryAfter,
        },
        { 'Retry-After': String(gate.retryAfter) }
      );
    }
  }

  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    send(res, 200, await handler(body, req));
  } catch (e) {
    const code = e.status && Number.isInteger(e.status) ? e.status : 502;
    // Never let Google's message through untouched: it can carry the key back out.
    const safe =
      code === 400 || code === 413
        ? e.message
        : code === 429
          ? 'The map service is busy. Try again shortly.'
          : 'The map service could not answer that.';
    if (code >= 500) console.error('[maps-proxy]', key, e.message);
    send(res, code, { error: safe });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`EF Komanda map proxy on :${PORT}`);
    if (!env('GOOGLE_MAPS_SERVER_KEY', '')) console.warn('  ! GOOGLE_MAPS_SERVER_KEY is not set: lookups will fail.');
    if (!env('GOOGLE_MAPS_BROWSER_KEY', '')) console.warn('  ! GOOGLE_MAPS_BROWSER_KEY is not set: the map will not draw.');
    if (!ORIGIN) console.warn('  ! PUBLIC_ORIGIN is not set.');
  });
}
module.exports = { server, limiter, geoCache, placeCache };
