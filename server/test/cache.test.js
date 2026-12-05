const { test } = require('node:test');
const assert = require('node:assert');
const { makeCache, DAY } = require('../src/cache');

test('coordinates are dropped inside the 30 days Google allows', () => {
  const c = makeCache();
  assert.ok(c.GEO_TTL < 30 * DAY, 'the deadline must sit inside the 30 day limit, not on it');
  assert.ok(c.GEO_TTL > 20 * DAY, 'but far enough out to be worth having');
});

test('an entry past its deadline is gone, not merely stale', () => {
  const c = makeCache({ ttl: 20 });
  c.put('x', { lat: 1, lon: 2 });
  assert.deepEqual(c.get('x'), { lat: 1, lon: 2 });
  return new Promise((done) =>
    setTimeout(() => {
      assert.equal(c.get('x'), undefined, 'reading it back after the deadline gives nothing');
      assert.equal(c.size(), 0, 'and it is actually deleted, not just hidden');
      done();
    }, 40)
  );
});

test('a miss is remembered too, so a bad address is not asked twice', () => {
  const c = makeCache();
  c.put('nowhere', null);
  assert.strictEqual(c.get('nowhere'), null, 'null is a cached answer');
  // loose != would call these equal, which is exactly the mistake the server must not make:
  // it tells "we asked and there is nothing there" from "we never asked".
  assert.notStrictEqual(c.get('nowhere'), undefined, 'and is told apart from never having been asked');
  assert.strictEqual(c.get('never-asked'), undefined);
});

test('the cache does not grow without limit', () => {
  const c = makeCache({ max: 50 });
  for (let i = 0; i < 200; i++) c.put('k' + i, i);
  assert.ok(c.size() <= 50, 'size ' + c.size());
});
