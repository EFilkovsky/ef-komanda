// Runs the Cloudflare Worker file itself. The Worker is the copy of the map service that is
// actually deployed, and until now nothing tested it. It is an ES module with no imports, so
// a copy with an .mjs name can be loaded here as it stands; Cloudflare's cache and Google are
// replaced with stand-ins.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let worker,
  dir,
  asked = 0;
const realFetch = globalThis.fetch;
const ENV = { GOOGLE_MAPS_SERVER_KEY: 'test-key', RATE_PER_MINUTE: '6', RATE_PER_DAY: '1000' };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-worker-'));
  const file = path.join(dir, 'worker.mjs');
  fs.copyFileSync(path.join(__dirname, '..', '..', 'worker', 'worker.js'), file);
  const store = new Map();
  globalThis.caches = {
    default: {
      match: async (u) => (store.has(u) ? store.get(u).clone() : undefined),
      put: async (u, r) => {
        store.set(u, r.clone());
      },
    },
  };
  // Google, standing in: every geocode finds the same public place (Scranton City Hall).
  globalThis.fetch = async () => {
    asked++;
    return new Response(
      JSON.stringify({
        results: [
          {
            address_components: [{ long_name: '340', short_name: '340', types: ['street_number'] }],
            geometry: { location: { lat: 41.4086, lng: -75.6621 }, location_type: 'ROOFTOP' },
            formatted_address: '340 N Washington Ave, Scranton, PA 18503',
            place_id: 'test-place',
          },
        ],
        status: 'OK',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };
  worker = (await import(pathToFileURL(file).href)).default;
});
after(() => {
  globalThis.fetch = realFetch;
  delete globalThis.caches;
  fs.rmSync(dir, { recursive: true, force: true });
});

const ask = (address, { id, ip = '203.0.113.9', body } = {}) =>
  worker.fetch(
    new Request('https://maps.test/v1/geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip, ...(id ? { 'X-Komanda-Install': id } : {}) },
      body: body === undefined ? JSON.stringify({ address }) : body,
    }),
    ENV
  );

test('worker: a geocode is answered, and the second time it comes from the cache', async () => {
  const a = await (await ask('340 N Washington Ave, Scranton PA', { id: 'install-aaaa', ip: '198.51.100.1' })).json();
  assert.equal(a.result.lat, 41.4086);
  const before = asked;
  const b = await (await ask('340 N Washington Ave, Scranton PA', { id: 'install-aaaa', ip: '198.51.100.1' })).json();
  assert.equal(b.cached, true);
  assert.equal(asked, before, 'Google was not asked twice');
});

test('worker: a new made-up install id with every request is still limited by the address', async () => {
  let through = 0,
    refused = 0;
  for (let i = 0; i < 40; i++) {
    const r = await ask('340 N Washington Ave, Scranton PA', { id: 'made-up-' + String(i).padStart(4, '0'), ip: '203.0.113.50' });
    if (r.status === 200) through++;
    else if (r.status === 429) refused++;
  }
  // 6 a minute for one copy, so 24 for one address; a geocode counts as 2, so 12 get through.
  assert.equal(through, 12);
  assert.equal(refused, 28);
  const other = await ask('340 N Washington Ave, Scranton PA', { id: 'install-bbbb', ip: '198.51.100.77' });
  assert.equal(other.status, 200, 'another address is unaffected');
});

test('worker: an over-long address and an over-large body are refused', async () => {
  const long = await ask('x'.repeat(301), { id: 'install-cccc', ip: '198.51.100.3' });
  assert.equal(long.status, 400);
  const big = await ask('', { id: 'install-cccc', ip: '198.51.100.3', body: JSON.stringify({ address: 'a', pad: 'x'.repeat(17 * 1024) }) });
  assert.equal(big.status, 413);
});
