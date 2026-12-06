const { test } = require('node:test');
const assert = require('node:assert');

// A stand-in for Google, so the proxy is exercised end to end without a key or a bill.
// It also records what was asked, which is how the field masks and session tokens are
// checked - those are the two things that decide what a request costs.
const seen = [];
const realFetch = global.fetch;
global.fetch = async (url, opt = {}) => {
  const u = String(url);
  // the test's own calls to the proxy must not be caught by the stand-in for Google
  if (u.includes('127.0.0.1') || u.includes('localhost')) return realFetch(url, opt);
  seen.push({ url: u, headers: opt.headers || {}, body: opt.body ? JSON.parse(opt.body) : null });
  const ok = (j) => new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (u.includes('places:autocomplete'))
    return ok({
      suggestions: [
        {
          placePrediction: {
            placeId: 'PID1',
            structuredFormat: {
              mainText: { text: 'Lackawanna County Courthouse' },
              secondaryText: { text: '200 N Washington Ave, Scranton, PA' },
            },
          },
        },
      ],
    });
  if (u.includes('places.googleapis.com/v1/places/'))
    return ok({
      id: 'PID1',
      displayName: { text: 'Lackawanna County Courthouse' },
      formattedAddress: '200 N Washington Ave, Scranton, PA 18503',
      location: { latitude: 41.4081, longitude: -75.66234 },
      addressComponents: [
        { longText: '200', shortText: '200', types: ['street_number'] },
        { longText: 'North Washington Avenue', shortText: 'N Washington Ave', types: ['route'] },
        { longText: 'Scranton', shortText: 'Scranton', types: ['locality'] },
        { longText: 'Pennsylvania', shortText: 'PA', types: ['administrative_area_level_1'] },
        { longText: '18503', shortText: '18503', types: ['postal_code'] },
        { longText: 'United States', shortText: 'US', types: ['country'] },
      ],
    });
  if (u.includes('maps/api/geocode/json'))
    return ok({
      status: 'OK',
      results: [
        {
          place_id: 'PID1',
          formatted_address: '200 N Washington Ave, Scranton, PA 18503',
          geometry: { location: { lat: 41.4081, lng: -75.66234 }, location_type: 'ROOFTOP' },
          address_components: [{ long_name: '200', short_name: '200', types: ['street_number'] }],
        },
      ],
    });
  if (u.includes('computeRoutes')) return ok({ routes: [{ distanceMeters: 4200, duration: '540s' }] });
  return new Response('{}', { status: 404 });
};

process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key-not-real';
process.env.RATE_PER_MINUTE = '6';
process.env.GLOBAL_PER_DAY = '1000';
const { server, limiter } = require('../src/index');

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => {
  server.close();
  global.fetch = realFetch;
});
// Each test starts with a clean allowance: otherwise the limiter, doing its job, starts
// failing later tests for reasons that have nothing to do with what they check.
test.beforeEach(() => limiter._reset());

const post = (p, body, install = 'testinstall1') =>
  fetch(base + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Komanda-Install': install },
    body: JSON.stringify(body),
  });

test('autocomplete asks for the cheapest field mask and passes the session token on', async () => {
  seen.length = 0;
  const r = await post('/v1/autocomplete', { input: '200 N Washington Ave', sessionToken: 'sess-abc' });
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.suggestions[0].main, 'Lackawanna County Courthouse');
  const call = seen.find((s) => s.url.includes('autocomplete'));
  assert.equal(
    call.headers['X-Goog-FieldMask'],
    'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat',
    'asking for more fields than this moves the request to a dearer tier'
  );
  assert.equal(call.body.sessionToken, 'sess-abc', 'without the token every keystroke is billed on its own');
  assert.ok(!JSON.stringify(call.headers).includes('test-key-not-real') === false, 'the key goes in a header, not the query string');
});

test('a short input is answered without troubling Google at all', async () => {
  seen.length = 0;
  const j = await (await post('/v1/autocomplete', { input: 'abc' })).json();
  assert.deepEqual(j.suggestions, []);
  assert.equal(seen.length, 0, 'nothing was billed');
});

test('place details fill the address boxes and say whether the building was matched', async () => {
  const j = await (await post('/v1/place', { placeId: 'PID1', sessionToken: 'sess-abc' })).json();
  assert.equal(j.place.street, '200 North Washington Avenue');
  assert.equal(j.place.city, 'Scranton');
  assert.equal(j.place.state, 'PA');
  assert.equal(j.place.zip, '18503');
  assert.equal(j.place.exact, true, 'a street number came back, so the pin is the building');
  assert.equal(j.place.lat, 41.4081);
});

test('the same place is not bought twice', async () => {
  seen.length = 0;
  const a = await (await post('/v1/place', { placeId: 'PID1' })).json();
  assert.equal(a.cached, true);
  assert.equal(seen.filter((s) => s.url.includes('/v1/places/')).length, 0, 'the second ask cost nothing');
});

test('geocoding reports how precise the answer was', async () => {
  const j = await (await post('/v1/geocode', { address: '200 N Washington Ave, Scranton, PA 18503' })).json();
  assert.equal(j.result.lat, 41.4081);
  assert.equal(j.result.exact, true);
  assert.equal(j.result.precision, 'ROOFTOP');
  const again = await (await post('/v1/geocode', { address: '200 N Washington Ave, Scranton, PA 18503' })).json();
  assert.equal(again.cached, true);
});

test('a route comes back as plain distance and time', async () => {
  seen.length = 0;
  const j = await (await post('/v1/route', { from: { placeId: 'PID1' }, to: { lat: 41.40218, lon: -75.63965 } })).json();
  assert.deepEqual(j.route, { meters: 4200, seconds: 540 });
  const call = seen.find((s) => s.url.includes('computeRoutes'));
  assert.equal(call.headers['X-Goog-FieldMask'], 'routes.distanceMeters,routes.duration', 'no polyline, no steps, cheapest tier');
});

test('one copy of the app is held back before it can run up a bill', async () => {
  limiter._reset();
  const me = 'greedyinstall99';
  let blocked = null;
  for (let i = 0; i < 12; i++) {
    const r = await post('/v1/autocomplete', { input: 'some address ' + i }, me);
    if (r.status === 429) {
      blocked = await r.json();
      break;
    }
  }
  assert.ok(blocked, 'it should have been stopped');
  assert.match(blocked.error, /Too many map lookups/);
  assert.ok(blocked.retryAfter > 0);
  const other = await post('/v1/autocomplete', { input: 'another address' }, 'someoneelse42');
  assert.equal(other.status, 200, 'and everyone else carries on');
});

test('a failure from Google never carries the key back out', async () => {
  limiter._reset();
  const f = global.fetch;
  global.fetch = async (url, opt) =>
    String(url).includes('127.0.0.1')
      ? realFetch(url, opt)
      : new Response(JSON.stringify({ error: { message: 'API key test-key-not-real is invalid' } }), { status: 403 });
  const r = await post('/v1/geocode', { address: 'somewhere that will fail' });
  const j = await r.json();
  global.fetch = f;
  assert.equal(r.status, 502);
  assert.ok(!JSON.stringify(j).includes('test-key-not-real'), 'the key must not appear in what the app is told');
});

test("the map page carries the browser key and leaves Google's attribution alone", async () => {
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'browser-key-xyz';
  const r = await fetch(base + '/map.html');
  const html = await r.text();
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.ok(html.includes('browser-key-xyz'), 'the browser key is written in, which is why it must be referrer-restricted');
  assert.ok(!html.includes('test-key-not-real'), 'the server key is never sent to a browser');
  assert.ok(/frame-ancestors/.test(r.headers.get('content-security-policy') || ''), 'only the app may frame it');
  assert.ok(!/bottom:\s*0/.test(html), 'nothing is pinned over the strip holding the Google logo');
});
