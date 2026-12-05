'use strict';
// Rate limiting, in memory. Three gates, because they stop three different things:
//
//   per minute   one copy of the app typing fast, or stuck in a loop
//   per day      one copy of the app working through a large book
//   global       everyone together, so a bad day cannot empty the billing account
//
// The global gate is the one that protects the card. The other two only make it
// fair, and would not save you on their own.

const MIN = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

function bucket(limit, windowMs) {
  const hits = new Map(); // id -> { n, resetAt }
  return {
    take(id, cost = 1) {
      const now = Date.now();
      let e = hits.get(id);
      if (!e || now >= e.resetAt) {
        e = { n: 0, resetAt: now + windowMs };
        hits.set(id, e);
      }
      if (e.n + cost > limit) return { ok: false, retryAfter: Math.ceil((e.resetAt - now) / 1000), limit, used: e.n };
      e.n += cost;
      return { ok: true, remaining: limit - e.n, resetAt: e.resetAt };
    },
    // Would this fit? Looks without counting.
    room(id, cost = 1) {
      const now = Date.now();
      const e = hits.get(id);
      if (!e || now >= e.resetAt) return cost > limit ? { ok: false, retryAfter: Math.ceil(windowMs / 1000) } : { ok: true };
      return e.n + cost > limit ? { ok: false, retryAfter: Math.ceil((e.resetAt - now) / 1000) } : { ok: true };
    },
    // Called on a timer; without it a long-running server holds every id it ever saw.
    sweep() {
      const now = Date.now();
      for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k);
    },
    size: () => hits.size,
    _reset() {
      hits.clear();
    },
  };
}

// addressFactor: how many times one install's allowance a single network address gets. The
// install id is made up by the caller, so on its own it limits nothing: a new id with every
// request would never be stopped. The address cannot be chosen that way. Four leaves room for
// a few PCs behind one router.
function makeLimiter({ perMinute, perDay, globalPerDay, addressFactor = 4 }) {
  const m = bucket(perMinute, MIN);
  const d = bucket(perDay, DAY);
  const g = bucket(globalPerDay, DAY);
  const am = bucket(perMinute * addressFactor, MIN);
  const ad = bucket(perDay * addressFactor, DAY);
  const timer = setInterval(() => {
    m.sweep();
    d.sweep();
    g.sweep();
    am.sweep();
    ad.sweep();
  }, 5 * MIN);
  if (timer.unref) timer.unref();
  return {
    // cost lets an expensive call count for more than one. A Routes request is not
    // priced like an autocomplete keystroke, so it should not count like one either.
    // address is the network address the request came from; leave it out to skip that gate.
    check(id, cost = 1, address = '') {
      const gates = [
        [m, id, 'minute'],
        [d, id, 'day'],
      ];
      if (address) gates.push([am, address, 'minute'], [ad, address, 'day']);
      gates.push([g, 'all', 'global']);
      // Look at every gate first, and count only when all of them have room. Counting the
      // shared gate before the caller's own let one refused client use up everybody's day.
      for (const [b, key, why] of gates) {
        const r = b.room(key, cost);
        if (!r.ok) return { ok: false, why, retryAfter: r.retryAfter };
      }
      let remaining = Infinity;
      for (const [b, key, why] of gates) {
        const r = b.take(key, cost);
        if (why !== 'global') remaining = Math.min(remaining, r.remaining);
      }
      return { ok: true, remaining };
    },
    stats: () => ({ clients: d.size() }),
    _reset() {
      m._reset();
      d._reset();
      g._reset();
      am._reset();
      ad._reset();
    },
  };
}

module.exports = { makeLimiter, bucket, MIN, DAY };
