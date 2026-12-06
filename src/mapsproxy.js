'use strict';
// The app's side of the map proxy.
//
// No Google key is here, and none is wanted: the app asks the proxy, the proxy holds
// the key. Everything below is about two things - keeping the person out of all of
// that, and getting the address right.
//
// Addresses are right when the person picks a real place rather than typing one. So
// the address box offers Google's suggestions, and what comes back fills the boxes
// from Google's own structured parts, never from the line of text on screen. The
// place id that comes with it is kept: it is the one piece Google lets you store
// indefinitely, and it is what makes an address still correct in two years when the
// street has been renamed.
//
// If the proxy cannot be reached the app does not stop working. It falls back to the
// free OpenStreetMap services, says so quietly, and carries on. A map that breaks
// because a server is down is not a stress-free map.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// The map service every copy of the app talks to unless its owner points it somewhere else.
// It holds the Google key so this app does not have to; see worker/ for what runs there.
const DEFAULT_PROXY = 'https://ef-komanda-maps.eyal-eb4.workers.dev';
const BUILD_PROXY = process.env.KOMANDA_MAP_PROXY || DEFAULT_PROXY;

let dir = null;
const cfgPath = () => path.join(dir, 'maps.json');

// Read once and kept; every change goes through save(), which also keeps this copy current.
let cfg = null;
function load() {
  if (cfg) return cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(cfgPath(), 'utf8'));
  } catch {
    cfg = {};
  }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) cfg = {};
  return cfg;
}
function save(c) {
  cfg = c;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(cfgPath(), JSON.stringify(c, null, 2));
    return true;
  } catch {
    return false;
  }
}
// https only, or this very machine for someone running the service themselves. Parsed rather
// than pattern-matched: "http://localhost.evil.example" starts with the right letters and is
// not localhost.
function okProxyUrl(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
}

// A random string made once on this machine. Not an account, and it says nothing about
// who the person is - it exists so one copy of the app cannot use up the daily
// allowance that belongs to everybody else.
function installId() {
  const c = load();
  if (c.installId) return c.installId;
  c.installId = crypto.randomBytes(12).toString('base64url');
  save(c);
  return c.installId;
}

// An empty box means "use the one the app came with", not "use nothing": someone who clears the
// field is undoing their own entry, not asking to lose maps. OFF is the deliberate way to say no
// Google at all, and leaves the app on the free OpenStreetMap maps.
const OFF = 'off';
const proxyUrl = () => {
  const mine = String(load().proxy || '').trim();
  if (mine.toLowerCase() === OFF) return '';
  // An address saved by an older version that would not be accepted today is not used.
  return String((mine && okProxyUrl(mine) ? mine : '') || BUILD_PROXY || '').replace(/\/$/, '');
};
function setProxy(url) {
  const want = String(url || '')
    .trim()
    .replace(/\/$/, '');
  if (want && want.toLowerCase() !== OFF && !okProxyUrl(want)) return { ok: false, error: 'The address must start with https://' };
  const c = { ...load(), proxy: want };
  if (!save(c)) return { ok: false, error: 'Komanda could not save that setting.' };
  state.lastFail = 0;
  return { ok: true, proxy: c.proxy };
}

const state = { lastFail: 0, usingFallback: false };
// After a failure, stop hammering a server that is down: wait a minute before trying it
// again. Everything keeps working on the fallback in the meantime.
const COOLDOWN = 60 * 1000;
const proxyUsable = () => !!proxyUrl() && Date.now() - state.lastFail > COOLDOWN;

async function ask(path, body, timeout = 8000) {
  const base = proxyUrl();
  if (!base) throw Object.assign(new Error('no-proxy'), { soft: true });
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Komanda-Install': installId() },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (res.status === 429) {
    const j = await res.json().catch(() => ({}));
    throw Object.assign(new Error(j.error || 'Busy.'), { busy: true, retryAfter: j.retryAfter });
  }
  if (!res.ok) throw new Error('proxy ' + res.status);
  return res.json();
}

// ---- what the app actually calls ---------------------------------------------------

// One session token covers the letters typed and the single lookup that follows, so
// the whole act of picking an address is billed once instead of once per keystroke.
let session = null;
const newSession = () => {
  session = crypto.randomUUID();
  return session;
};
const sessionNow = () => session || newSession();

async function suggest(text, osmFallback) {
  const t = String(text || '').trim();
  if (t.length < 4) return [];
  if (proxyUsable()) {
    try {
      const j = await ask('/v1/autocomplete', { input: t, sessionToken: sessionNow() });
      state.usingFallback = false;
      return (j.suggestions || []).map((s) => ({
        placeId: s.placeId,
        name: s.main,
        street: '',
        city: '',
        state: '',
        zip: '',
        line: [s.main, s.secondary].filter(Boolean).join(', '),
        secondary: s.secondary,
        google: true,
      }));
    } catch (e) {
      if (e.busy) return []; // the person is typing fast; say nothing and let them carry on
      state.lastFail = Date.now();
    }
  }
  state.usingFallback = true;
  return osmFallback ? osmFallback(t) : [];
}

// Called when a suggestion is picked. This is where the address becomes accurate: the
// boxes are filled from Google's structured parts, and the session is closed.
async function pick(placeId) {
  if (!placeId || !proxyUsable()) return null;
  try {
    const j = await ask('/v1/place', { placeId, sessionToken: sessionNow() });
    newSession(); // that session is spent; the next search starts a new one
    return j.place || null;
  } catch (e) {
    if (!e.busy) state.lastFail = Date.now();
    return null;
  }
}

// Is an answer in the state the address names? Asked for "US-6, Eynon, PA 18403", the service
// answered with the middle of the whole highway, which is in Nebraska. Google's answer carries
// the address it found written out ("..., Omaha, NE 68102, USA"); the OpenStreetMap one names
// the state. With no state at the end of the address, or nothing to compare it with, the
// answer is taken as it comes.
const STATE_NAME = Object.fromEntries(Object.entries(require('../renderer/caps').STATE_CODE).map(([name, code]) => [code, name]));
const stateOf = (address) => {
  const m = /,\s*([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?)?\s*$/.exec(String(address || ''));
  const st = m ? m[1].toUpperCase() : '';
  return STATE_NAME[st] ? st : '';
};
function inState(address, r) {
  const st = stateOf(address);
  if (!st || !r) return true;
  if (r.source === 'google') {
    const f = String(r.formatted || '');
    return !f.trim() || new RegExp(`(?:^|,)\\s*${st}(?:\\s+\\d{5}(?:-\\d{4})?)?\\s*(?:,|$)`).test(f);
  }
  const s = String(r.state || '')
    .trim()
    .toLowerCase();
  return !s || s === STATE_NAME[st] || s === st.toLowerCase();
}
// The town, state and ZIP on their own: the last two parts of "US-6, Eynon, PA 18403".
const townOf = (address) =>
  String(address || '')
    .split(',')
    .slice(-2)
    .join(',')
    .trim();

async function geocode(address, osmFallback, name) {
  const a = String(address || '').trim();
  if (!a) return null;
  const found = await byAddress(a, osmFallback);
  const nm = String(name || '').trim();
  if (!found || found.exact !== false || !nm || !osmFallback) return found;
  // A street with no building number puts the pin somewhere along the road: Archbald Pothole State
  // Park, at "US-6, Eynon, PA 18403", was pinned in the middle of Eynon. A place with a name is then
  // looked for by that name, near where its street was found. This look-up goes to OpenStreetMap
  // even when Google found the street, because only its answer names what it found, so it can be
  // told apart from the town or the road. `named` says the look-up was made, so the screens do not
  // ask again on every visit.
  const hit = await osmFallback(nm, { lat: found.lat, lon: found.lon });
  return isThePlace(hit, nm, a, found) ? { ...hit, exact: false, byName: true, named: true } : { ...found, named: true };
}
async function byAddress(a, osmFallback) {
  const first = await geocodeOnce(a, osmFallback);
  if (!first || inState(a, first)) return first;
  // Not in the state the address names. The town is a better answer than a pin somewhere else,
  // and it is marked approximate so the screen asks for the pin to be checked.
  const town = townOf(a);
  const second = town && town !== a ? await geocodeOnce(town, osmFallback) : null;
  return second && inState(a, second) ? { ...second, exact: false, placeId: '' } : null;
}
// Is the answer to a look-up by name the place itself? What OpenStreetMap found must carry the
// place's name, be in the state of its address, and be within 20 km of where the street was found.
const looseName = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
function kmApart(p, q) {
  const r = Math.PI / 180;
  const x = Math.sin(((q.lat - p.lat) * r) / 2) ** 2 + Math.cos(p.lat * r) * Math.cos(q.lat * r) * Math.sin(((q.lon - p.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}
function isThePlace(hit, name, address, near) {
  if (!hit || hit.lat == null || hit.lon == null || !inState(address, hit)) return false;
  if (near.lat != null && near.lon != null && kmApart(near, hit) > 20) return false;
  const a = looseName(hit.name),
    b = looseName(name);
  return !!a && !!b && (a === b || (a.length >= 6 && b.includes(a)) || (b.length >= 6 && a.includes(b)));
}
async function geocodeOnce(a, osmFallback) {
  if (proxyUsable()) {
    try {
      const j = await ask('/v1/geocode', { address: a });
      state.usingFallback = false;
      return j.result ? { ...j.result, source: 'google' } : null;
    } catch (e) {
      if (!e.busy) state.lastFail = Date.now();
    }
  }
  state.usingFallback = true;
  return osmFallback ? osmFallback(a) : null;
}

async function route(from, to, mode = 'DRIVE') {
  if (!proxyUsable()) return null;
  try {
    return (await ask('/v1/route', { from, to, mode })).route;
  } catch (e) {
    if (!e.busy) state.lastFail = Date.now();
    return null;
  }
}

// `proxy` is the address this person typed in Settings, and is usually empty. `builtIn` is the one
// the app ships with. They are kept apart so the Settings box shows the built-in as a greyed-out
// placeholder rather than filling it in as though the person had chosen it.
const status = () => ({
  proxy: String(load().proxy || '').replace(/\/$/, ''),
  off:
    String(load().proxy || '')
      .trim()
      .toLowerCase() === OFF,
  builtIn: String(BUILD_PROXY || '').replace(/\/$/, ''),
  effective: proxyUrl(),
  configured: !!proxyUrl(),
  usingFallback: state.usingFallback || !proxyUsable(),
  mapUrl: proxyUrl() ? proxyUrl() + '/map.html' : '',
});

async function testProxy(url) {
  const base = String(url || proxyUrl() || '').replace(/\/$/, '');
  if (!base) return { ok: false, error: 'No address set.' };
  if (!okProxyUrl(base)) return { ok: false, error: 'The address must start with https://' };
  try {
    const r = await fetch(base + '/health', { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { ok: false, error: 'The server answered ' + r.status };
    const j = await r.json();
    return { ok: true, ...j };
  } catch {
    return { ok: false, error: 'Could not reach that address.' };
  }
}

const init = (userDir) => {
  dir = userDir;
  cfg = null;
};

module.exports = { init, installId, setProxy, suggest, pick, geocode, route, status, testProxy };
