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

test('requests that are refused do not use up the shared allowance', () => {
  const L = makeLimiter({ perMinute: 30, perDay: 500, globalPerDay: 1000 });
  let through = 0;
  for (let i = 0; i < 60000; i++) if (L.check('i:noisy').ok) through++;
  assert.equal(through, 30, 'the noisy copy gets its own allowance and no more');
  assert.ok(L.check('i:quiet').ok, 'and a quiet copy is still served');
});

test('a new made-up id with every request is still limited by the address it comes from', () => {
  const L = makeLimiter({ perMinute: 30, perDay: 500, globalPerDay: 50000 });
  let through = 0;
  for (let i = 0; i < 60000; i++) if (L.check('i:made-up-' + i, 1, 'ip:203.0.113.9').ok) through++;
  assert.equal(through, 120, 'four times one copy\'s allowance per minute, not the whole shared cap');
  assert.ok(L.check('i:someone-else', 1, 'ip:198.51.100.4').ok, 'another address is unaffected');
});

test('a call that costs more than a whole allowance is refused without being counted', () => {
  const L = makeLimiter({ perMinute: 3, perDay: 100, globalPerDay: 1000 });
  assert.equal(L.check('i:a', 4).ok, false);
  for (let i = 0; i < 3; i++) assert.ok(L.check('i:a').ok, 'the allowance is untouched');
});

test('the daily gate holds once the minute gate would have let it through', () => {
  const L = makeLimiter({ perMinute: 1000, perDay: 4, globalPerDay: 1000 });
  for (let i = 0; i < 4; i++) assert.ok(L.check('i:a').ok);
  const r = L.check('i:a');
  assert.equal(r.ok, false);
  assert.equal(r.why, 'day');
});
