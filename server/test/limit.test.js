const { test } = require('node:test');
const assert = require('node:assert');
const { makeLimiter } = require('../src/limit');

test('one copy of the app cannot use everyone else\'s allowance', () => {
  const L = makeLimiter({ perMinute: 3, perDay: 100, globalPerDay: 1000 });
  for (let i = 0; i < 3; i++) assert.ok(L.check('i:aaa').ok, 'first three go through');
  const blocked = L.check('i:aaa');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.why, 'minute');
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 60);
  assert.ok(L.check('i:bbb').ok, 'a different copy is unaffected');
});

test('the global gate stops everyone, which is what protects the card', () => {
  const L = makeLimiter({ perMinute: 1000, perDay: 1000, globalPerDay: 5 });
  for (let i = 0; i < 5; i++) assert.ok(L.check('i:' + i).ok);
  const r = L.check('i:someone-new');
  assert.equal(r.ok, false);
  assert.equal(r.why, 'global');
});

test('an expensive call counts for more than a cheap one', () => {
  const L = makeLimiter({ perMinute: 10, perDay: 1000, globalPerDay: 1000 });
  assert.ok(L.check('i:a', 4).ok);
  assert.ok(L.check('i:a', 4).ok);
  assert.equal(L.check('i:a', 4).ok, false, '12 would be past the minute allowance of 10');
  assert.ok(L.check('i:a', 2).ok, 'but something cheap still fits');
});

test('the daily gate holds once the minute gate would have let it through', () => {
  const L = makeLimiter({ perMinute: 1000, perDay: 4, globalPerDay: 1000 });
  for (let i = 0; i < 4; i++) assert.ok(L.check('i:a').ok);
  const r = L.check('i:a');
  assert.equal(r.ok, false);
  assert.equal(r.why, 'day');
});
