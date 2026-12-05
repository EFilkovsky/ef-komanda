'use strict';
// A cache that forgets on purpose.
//
// Google's Service Specific Terms let you keep a place ID for as long as you like, but
// coordinates from the Geocoding API for at most 30 consecutive days, after which they
// must be deleted. So entries carry their own deadline and are swept, rather than being
// kept until memory runs out.
//
// Caching here is also the main thing keeping the bill down: the same shoot location is
// looked up by every copy of the app that has it in their book, and this answers all but
// the first for free.

const DAY = 24 * 60 * 60 * 1000;
const GEO_TTL = 29 * DAY; // a day inside Google's 30, so nothing is ever served stale-illegal

function makeCache({ max = 20000, ttl = GEO_TTL } = {}) {
  const map = new Map(); // key -> { v, dies }
  const put = (k, v, life = ttl) => {
    if (map.size >= max) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
    map.delete(k); // re-inserting moves it to the end, so the sweep is roughly oldest-first
    map.set(k, { v, dies: Date.now() + life });
  };
  const get = (k) => {
    const e = map.get(k);
    if (!e) return undefined;
    if (Date.now() >= e.dies) {
      map.delete(k);
      return undefined;
    }
    return e.v;
  };
  const sweep = () => {
    const now = Date.now();
    let n = 0;
    for (const [k, e] of map)
      if (now >= e.dies) {
        map.delete(k);
        n++;
      }
    return n;
  };
  const timer = setInterval(sweep, 6 * 60 * 60 * 1000);
  if (timer.unref) timer.unref();
  return { get, put, sweep, size: () => map.size, GEO_TTL };
}

module.exports = { makeCache, GEO_TTL, DAY };
