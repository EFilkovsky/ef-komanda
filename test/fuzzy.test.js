const test = require('node:test');
const assert = require('node:assert');
const F = require('../renderer/fuzzy');

const book = [
  { search: 'sam ortega gaffer scranton 570-555-0101 5705550101' },
  { search: 'john smith key grip wilkes-barre' },
  { search: 'rosalind quartermaine sound mixer dunmore' },
  { search: 'marguerite okonjo director of photography pittston' },
];
const names = (r) => r.rows.map((x) => x.search.split(' ')[1]).join(',');

test('an exact search behaves exactly as before, and is not called a guess', () => {
  const r = F.search(book, 'ortega');
  assert.strictEqual(r.rows.length, 1);
  assert.strictEqual(r.fuzzy, false);
  assert.strictEqual(names(r), 'ortega');
});

test('one letter wrong still finds the person', () => {
  for (const typo of ['ortaga', 'ortego', 'ortegaa', 'orteja']) {
    const r = F.search(book, typo);
    assert.strictEqual(names(r), 'ortega', `"${typo}" should still find Ortega`);
    assert.strictEqual(r.fuzzy, true, `"${typo}" is a near miss, and should say so`);
  }
});

test('typing the first few letters is not a guess, it is a plain match', () => {
  for (const part of ['orteg', 'orte', 'quartermain']) {
    const r = F.search(book, part);
    assert.strictEqual(r.rows.length, 1, `"${part}" finds one person`);
    assert.strictEqual(r.fuzzy, false, `"${part}" is a substring, so nothing is being guessed`);
  }
});

test('two letters swapped, which is the commonest typo of all', () => {
  assert.strictEqual(names(F.search(book, 'otrega')), 'ortega');
  assert.strictEqual(names(F.search(book, 'smtih')), 'smith');
});

test('a longer word is allowed two mistakes, a shorter one only the one', () => {
  assert.strictEqual(names(F.search(book, 'quartermane')), 'quartermaine');
  assert.strictEqual(names(F.search(book, 'quartermayne')), 'quartermaine');
  assert.strictEqual(F.search(book, 'smiht').rows.length, 1);     // 5 letters, one swap
  assert.strictEqual(F.search(book, 'sixth').rows.length, 0);     // two off from smith: too far
});

test('very short words are never guessed at, or everyone matches everyone', () => {
  assert.strictEqual(F.tokenDistance('sam ortega', 'pam'), null);
  assert.strictEqual(F.tokenDistance('sam ortega', 'tam'), null);
  assert.strictEqual(F.tokenDistance('sam ortega', 'sam'), 0);
});

test('a search that matches nothing still matches nothing', () => {
  const r = F.search(book, 'zzzzqqqq');
  assert.strictEqual(r.rows.length, 0);
  assert.strictEqual(r.fuzzy, false);
});

test('exact hits are never pushed aside by near ones', () => {
  const two = [{ search: 'anna stone' }, { search: 'anne stone' }];
  const r = F.search(two, 'anna');
  assert.strictEqual(r.rows.length, 1, 'the exact one alone');
  assert.strictEqual(r.fuzzy, false);
});

test('closest first when it is guessing', () => {
  const list = [{ search: 'barrett' }, { search: 'barret' }, { search: 'garrett' }];
  const r = F.search(list, 'barrettt');
  assert.strictEqual(r.rows[0].search, 'barrett', 'one edit away comes before two');
});

test('an empty search returns the whole list untouched', () => {
  const r = F.search(book, '   ');
  assert.strictEqual(r.rows.length, book.length);
  assert.strictEqual(r.fuzzy, false);
});

test('every word still has to match something', () => {
  assert.strictEqual(F.search(book, 'ortega gaffer').rows.length, 1);
  assert.strictEqual(F.search(book, 'ortega zzzzqqqq').rows.length, 0);
  assert.strictEqual(F.search(book, 'ortaga gafer').rows.length, 1, 'both words may be near misses');
});

test('it stays quick on a big book', () => {
  const big = [];
  for (let i = 0; i < 10000; i++) big.push({ search: `person ${i} barrett okonjo scranton gaffer` });
  const t0 = Date.now();
  F.search(big, 'barrettt okonjoo');
  const ms = Date.now() - t0;
  assert.ok(ms < 150, `the slow path took ${ms}ms over 10,000 rows`);
});
