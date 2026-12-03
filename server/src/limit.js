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
  const hits = new Map();           // id -> { n, resetAt }
  return {
    take(id, cost = 1) {
      const now = Date.now();
      let e = hits.get(id);
      if (!e || now >= e.resetAt) { e = { n: 0, resetAt: now + windowMs }; hits.set(id, e); }
      if (e.n + cost > limit) return { ok: false, retryAfter: Math.ceil((e.resetAt - now) / 1000), limit, used: e.n };
      e.n += cost;
      return { ok: true, remaining: limit - e.n, resetAt: e.resetAt };
    },
    // Called on a timer; without it a long-running server holds every id it ever saw.
    sweep() { const now = Date.now(); for (const [k, v] of hits) if (now >= v.resetAt) hits.delete(k); },
    size: () => hits.size,
    _reset() { hits.clear(); },
  };
}

function makeLimiter({ perMinute, perDay, globalPerDay }) {
  const m = bucket(perMinute, MIN);
  const d = bucket(perDay, DAY);
  const g = bucket(globalPerDay, DAY);
  const timer = setInterval(() => { m.sweep(); d.sweep(); g.sweep(); }, 5 * MIN);
  if (timer.unref) timer.unref();
  return {
    // cost lets an expensive call count for more than one. A Routes request is not
    // priced like an autocomplete keystroke, so it should not count like one either.
    check(id, cost = 1) {
      const gg = g.take('all', cost);
      if (!gg.ok) return { ok: false, why: 'global', retryAfter: gg.retryAfter };
      const mm = m.take(id, cost);
      if (!mm.ok) return { ok: false, why: 'minute', retryAfter: mm.retryAfter };
      const dd = d.take(id, cost);
      if (!dd.ok) return { ok: false, why: 'day', retryAfter: dd.retryAfter };
      return { ok: true, remaining: Math.min(mm.remaining, dd.remaining) };
    },
    stats: () => ({ clients: d.size() }),
    _reset() { m._reset(); d._reset(); g._reset(); },
  };
}

module.exports = { makeLimiter, bucket, MIN, DAY };
