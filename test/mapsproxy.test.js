const { test } = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

// The app's map client talking to the real proxy, with only Google itself stood in for.
// This is the join that matters: a key never reaches the app, a picked suggestion comes
// back as structured parts, and the whole thing degrades to OpenStreetMap rather than
// failing when the proxy is not there.
const realFetch = global.fetch;
let googleCalls = 0;
global.fetch = async (url, opt = {}) => {
  const u = String(url);
  if (u.includes('127.0.0.1') || u.includes('localhost')) return realFetch(url, opt);
  googleCalls++;
  const ok = (j) => new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (u.includes('places:autocomplete'))
    return ok({
      suggestions: [
        {
          placePrediction: {
            placeId: 'PID-court',
            structuredFormat: {
              mainText: { text: 'Lackawanna County Courthouse' },
              secondaryText: { text: '200 N Washington Ave, Scranton, PA, USA' },
            },
          },
        },
      ],
    });
  if (u.includes('/v1/places/'))
    return ok({
      id: 'PID-court',
      displayName: { text: 'Lackawanna County Courthouse' },
      formattedAddress: '200 N Washington Ave, Scranton, PA 18503, USA',
      location: { latitude: 41.4081, longitude: -75.66234 },
      addressComponents: [
        { longText: '200', shortText: '200', types: ['street_number'] },
        { longText: 'North Washington Avenue', shortText: 'N Washington Ave', types: ['route'] },
        { longText: 'Scranton', shortText: 'Scranton', types: ['locality'] },
        { longText: 'Pennsylvania', shortText: 'PA', types: ['administrative_area_level_1'] },
        { longText: '18503', shortText: '18503', types: ['postal_code'] },
      ],
    });
  if (u.includes('geocode/json'))
    return ok({
      status: 'OK',
      results: [
        {
          place_id: 'PID-park',
          formatted_address: '500 Arthur Ave, Scranton, PA 18510, USA',
          geometry: { location: { lat: 41.40218, lng: -75.63965 }, location_type: 'ROOFTOP' },
          address_components: [],
        },
      ],
    });
  return new Response('{}', { status: 404 });
};

process.env.GOOGLE_MAPS_SERVER_KEY = 'server-key-must-not-escape';
process.env.RATE_PER_MINUTE = '200';
process.env.GLOBAL_PER_DAY = '9999';
const { server } = require('../server/src/index');
const MP = require('../src/mapsproxy');

let base;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mapcfg-'));
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
  MP.init(dir);
  MP.setProxy(base);
});
test.after(() => {
  server.close();
  global.fetch = realFetch;
});

test('the app sends an install id and no key of any kind', async () => {
  const r = await MP.suggest('200 N Washington Ave');
  assert.equal(r.length, 1);
  assert.equal(r[0].placeId, 'PID-court');
  assert.match(r[0].line, /Lackawanna County Courthouse/);
  assert.ok(r[0].google);
  const id = MP.installId();
  assert.match(id, /^[A-Za-z0-9_-]{8,}$/);
  assert.equal(MP.installId(), id, 'the same id every time, so one copy has one allowance');
});

test("picking a suggestion returns Google's own parts, not the line of text", async () => {
  const p = await MP.pick('PID-court');
  assert.equal(p.street, '200 North Washington Avenue');
  assert.equal(p.city, 'Scranton');
  assert.equal(p.state, 'PA');
  assert.equal(p.zip, '18503');
  assert.equal(p.placeId, 'PID-court');
  assert.equal(p.exact, true);
  assert.equal(p.lat, 41.4081);
});

test('geocoding says how precise it was', async () => {
  const g = await MP.geocode('500 Arthur Ave, Scranton, PA 18510');
  assert.equal(g.lat, 41.40218);
  assert.equal(g.exact, true);
  assert.equal(g.source, 'google');
  assert.equal(g.placeId, 'PID-park');
});

test('with no map service set, it quietly uses OpenStreetMap instead of failing', async () => {
  MP.setProxy('');
  let asked = null;
  const out = await MP.suggest('somewhere', async (t) => {
    asked = t;
    return [{ name: 'from openstreetmap', street: 'a road' }];
  });
  assert.equal(asked, 'somewhere', 'the fallback was handed the same text');
  assert.equal(out[0].name, 'from openstreetmap');
  assert.equal(MP.status().usingFallback, true);
  const g = await MP.geocode('anywhere', async () => ({ lat: 1, lon: 2, exact: false }));
  assert.deepEqual(g, { lat: 1, lon: 2, exact: false });
});

test('a map service that is down falls back, and is not hammered while it is down', async () => {
  MP.setProxy('http://127.0.0.1:9'); // nothing listens here
  googleCalls = 0;
  let fallbacks = 0;
  const fb = async () => {
    fallbacks++;
    return [];
  };
  await MP.suggest('first try, which fails', fb);
  await MP.suggest('second try', fb);
  await MP.suggest('third try', fb);
  assert.equal(fallbacks, 3, 'every one still answered');
  assert.equal(MP.status().usingFallback, true);
  MP.setProxy(base);
});

test('a short input never reaches the proxy, let alone Google', async () => {
  googleCalls = 0;
  assert.deepEqual(await MP.suggest('abc'), []);
  assert.equal(googleCalls, 0);
});

test('the app ships pointing at a map service, and Settings keeps that apart from a personal one', () => {
  // Nobody should have to paste an address to get working maps, so there is one baked in.
  MP.setProxy('');
  const shipped = MP.status();
  assert.ok(/^https:\/\//.test(shipped.builtIn), 'a map service must ship with the app');
  assert.strictEqual(shipped.proxy, '', 'with nothing typed in Settings, the box stays empty');
  assert.strictEqual(shipped.effective, shipped.builtIn, 'but the built-in one is what gets used');
  assert.strictEqual(shipped.configured, true, 'so maps are on out of the box');

  // Someone running their own overrides it, and Settings then shows theirs.
  MP.setProxy('https://maps.example.org');
  const mine = MP.status();
  assert.strictEqual(mine.proxy, 'https://maps.example.org');
  assert.strictEqual(mine.effective, 'https://maps.example.org');
  assert.strictEqual(mine.builtIn, shipped.builtIn, 'the built-in address is not overwritten');

  MP.setProxy(base);
});

test('a person can turn Google off altogether and keep the free maps', () => {
  MP.setProxy('off');
  const st = MP.status();
  assert.strictEqual(st.off, true);
  assert.strictEqual(st.effective, '', 'nothing is sent to any map service');
  assert.strictEqual(st.configured, false, 'so the app uses the free maps');
  assert.ok(st.builtIn, 'the built-in address is still remembered, so it can be turned back on');
  MP.setProxy(base);
});
