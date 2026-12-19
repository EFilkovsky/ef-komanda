// 1.8.0: the sort mark's rules and words (design-specs\sort-mark.md with section 5b; DEC-126,
// DEC-136). The drawing is checked by the screen tests (test/ui/family180.test.js).
const test = require('node:test');
const assert = require('node:assert');
const S = require('../renderer/sortmark');

const kinds = { name: 'words', dept: 'words', size: 'num', copied: 'date', status: 'status', __star: 'star' };
const press = (sorts, k, shift, own = null) => S.press(sorts, own, k, kinds, shift);

test('a words column: A to Z, Z to A, then back to the list\u2019s own order', () => {
  let s = press([], 'dept');
  assert.deepEqual(s, [{ k: 'dept', d: 1 }]);
  s = press(s, 'dept');
  assert.deepEqual(s, [{ k: 'dept', d: -1 }]);
  s = press(s, 'dept');
  assert.deepEqual(s, []);
});

test('a number column starts smallest first; a date column starts newest first', () => {
  assert.deepEqual(press([], 'size'), [{ k: 'size', d: 1 }]);
  assert.deepEqual(press([{ k: 'size', d: 1 }], 'size'), [{ k: 'size', d: -1 }]);
  assert.deepEqual(press([], 'copied'), [{ k: 'copied', d: -1 }], 'the mark points down: newest first');
  assert.deepEqual(press([{ k: 'copied', d: -1 }], 'copied'), [{ k: 'copied', d: 1 }]);
  assert.deepEqual(press([{ k: 'copied', d: 1 }], 'copied'), []);
  assert.deepEqual(press([], 'status'), [{ k: 'status', d: 1 }], 'problems first');
});

test('a list kept A to Z by name shows the mark there from the start, and Off goes back to it', () => {
  const own = { k: 'name', d: 1 };
  assert.deepEqual(S.where([], own, 'name'), { d: 1, place: 0, many: false });
  let s = press([], 'name', false, own);
  assert.deepEqual(s, [{ k: 'name', d: -1 }]);
  s = press(s, 'name', false, own);
  assert.deepEqual(s, [], 'back to the list\u2019s own order, A to Z');
  s = press([], 'dept', false, own);
  assert.deepEqual(s, [{ k: 'dept', d: 1 }]);
  assert.deepEqual(S.where(s, own, 'name'), { d: 0, place: 0, many: false }, 'another column sorted: the name heading is unsorted');
});

test('Shift and press adds up to three columns; a fourth does nothing; it flips, then takes out', () => {
  let s = press([], 'dept');
  s = press(s, 'name', true);
  assert.deepEqual(s, [
    { k: 'dept', d: 1 },
    { k: 'name', d: 1 },
  ]);
  s = press(s, 'size', true);
  assert.equal(s.length, 3);
  assert.deepEqual(press(s, 'copied', true), s, 'a fourth Shift and press does nothing');
  s = press(s, 'name', true);
  assert.deepEqual(s[1], { k: 'name', d: -1 }, 'on a column already in the sort it flips');
  s = press(s, 'name', true);
  assert.deepEqual(
    s.map((x) => x.k),
    ['dept', 'size'],
    'the next Shift and press takes it out'
  );
  assert.deepEqual(S.where(s, null, 'size'), { d: 1, place: 2, many: true });
});

test('a plain press with several sorted sorts by that column alone, keeping its way', () => {
  const s = [
    { k: 'dept', d: -1 },
    { k: 'name', d: 1 },
  ];
  assert.deepEqual(press(s, 'dept'), [{ k: 'dept', d: -1 }]);
  assert.deepEqual(press(s, 'size'), [{ k: 'size', d: 1 }], 'a column not in the sort starts its own way');
});

test('the tooltips say what the next press does (5b, item 2)', () => {
  const t = (kind, heading, sorts, k) => S.tooltip(kind, heading, S.where(sorts, null, k));
  assert.equal(t('words', 'Name', [], 'name'), 'Sort by Name');
  assert.equal(t('words', 'Name', [{ k: 'name', d: 1 }], 'name'), 'Sort Z to A');
  assert.equal(t('words', 'Name', [{ k: 'name', d: -1 }], 'name'), "Back to the list's own order");
  assert.equal(t('num', 'Size', [{ k: 'size', d: 1 }], 'size'), 'Sort largest first');
  assert.equal(t('date', 'Date', [{ k: 'copied', d: -1 }], 'copied'), 'Sort oldest first');
  assert.equal(t('status', 'Status', [{ k: 'status', d: 1 }], 'status'), 'Sort problems last');
  assert.equal(t('status', 'Safe to erase?', [], 'status'), 'Sort by Safe to erase', 'a heading\u2019s question mark is dropped');
  assert.equal(t('date', 'Copied', [{ k: 'copied', d: 1 }], 'copied'), "Back to the list's own order");
});

test('the screen-reader line, word for word (5b, item 3)', () => {
  const l = (kind, heading, sorts, k) => S.line(kind, heading, S.where(sorts, null, k));
  assert.equal(l('num', 'Size', [], 'size'), 'Size. Not sorted. Press to sort smallest first.');
  assert.equal(l('date', 'Copied', [{ k: 'copied', d: -1 }], 'copied'), 'Copied. Sorted newest first. Press to sort oldest first.');
  assert.equal(
    l('status', 'Safe to erase?', [{ k: 'status', d: 1 }], 'status'),
    'Safe to erase? Sorted problems first. Press to sort problems last.'
  );
  assert.equal(
    l('status', 'Status', [{ k: 'status', d: -1 }], 'status'),
    "Status. Sorted problems last. Press to go back to the list's own order."
  );
  const two = [
    { k: 'dept', d: 1 },
    { k: 'name', d: 1 },
  ];
  assert.equal(l('words', 'Department', two, 'dept'), 'Department. Sorted A to Z, first. Press to sort by Department alone.');
  assert.equal(l('words', 'Name', two, 'name'), 'Name. Sorted A to Z, second. Press to sort by Name alone.');
  assert.equal(l('num', 'Size', two, 'size'), 'Size. Not sorted. Press to sort smallest first.');
  assert.equal(S.ariaSort(S.where(two, null, 'dept')), 'ascending');
  assert.equal(S.ariaSort(S.where([{ k: 'x', d: -1 }], null, 'x')), 'descending');
  assert.equal(S.ariaSort(S.where(two, null, 'size')), null);
});

test('rows are put in order by every sorted column, then by the list\u2019s own order', () => {
  const rows = [
    { name: 'Cy', dept: 'Grip', size: 3, copied: '2026-12-01' },
    { name: 'Ada', dept: 'Camera', size: 10, copied: '2026-12-09' },
    { name: 'Bo', dept: 'Grip', size: 2, copied: '' },
    { name: 'ada b', dept: 'Camera', size: 2, copied: '2026-11-30' },
  ];
  const cols = {
    name: { get: (r) => r.name },
    dept: { get: (r) => r.dept },
    size: { get: (r) => r.size, num: 1 },
    copied: { get: (r) => r.copied },
  };
  const own = { k: 'name', d: 1 };
  const order = (sorts) =>
    rows
      .slice()
      .sort(S.compare(sorts, own, cols))
      .map((r) => r.name);
  assert.deepEqual(order([]), ['Ada', 'ada b', 'Bo', 'Cy'], 'own order: A to Z, capitals ignored');
  assert.deepEqual(order([{ k: 'size', d: -1 }]), ['Ada', 'Cy', 'ada b', 'Bo'], 'largest first, then by name');
  assert.deepEqual(
    order([
      { k: 'dept', d: 1 },
      { k: 'size', d: 1 },
    ]),
    ['ada b', 'Ada', 'Bo', 'Cy']
  );
  assert.deepEqual(order([{ k: 'copied', d: -1 }]), ['Ada', 'Cy', 'ada b', 'Bo'], 'newest first, no date last');
});

test('a saved sort is used only if it has the right shape', () => {
  const cols = { name: {}, dept: {} };
  assert.deepEqual(S.read([{ k: 'dept', d: -5 }, { k: 'gone' }, { k: 'dept', d: 1 }, 'x'], cols), [{ k: 'dept', d: -1 }]);
  assert.equal(S.read('not a list', cols), null);
  assert.equal(S.read([{ k: 'name' }, { k: 'dept' }, { k: 'name' }], cols).length, 2);
});
