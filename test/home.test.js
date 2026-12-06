const { test } = require('node:test');
const assert = require('node:assert');
const { book, iso } = require('./helpers');

test('daysFrom counts whole days, and does not drift over a month or a year end', () => {
  const H = require('../src/home');
  assert.equal(H.daysFrom('2026-12-05', '2026-12-02'), 3);
  assert.equal(H.daysFrom('2026-12-02', '2026-12-02'), 0);
  assert.equal(H.daysFrom('2027-01-01', '2026-12-31'), 1);
  assert.equal(H.daysFrom('2026-04-01', '2026-03-01'), 31);
  assert.equal(H.daysFrom('2026-03-01', '2026-02-01'), 28);
});

test('home shows the next shoot day ahead and never one gone by', async () => {
  const api = await book();
  const pid = (await api.projectSave({ name: 'Night Train' })).id;
  for (const n of [-10, -1, 4, 9]) await api.dayAdd(pid, iso(n));
  const H = await api.home();
  assert.equal(H.next.date, iso(4), 'the soonest day from today, not the earliest on record');
  assert.equal(H.next.inDays, 4);
  assert.equal(H.next.dayNo, 3, 'numbered within the whole shoot, past days included');
  assert.equal(H.next.dayCount, 4);
  assert.ok(
    H.coming.every((c) => c.date >= H.today),
    'no day already gone by is listed as coming up'
  );
});

test('an archived project is not what home points you at', async () => {
  const api = await book();
  const live = (await api.projectSave({ name: 'Live one' })).id;
  const old = (await api.projectSave({ name: 'Old one' })).id;
  await api.dayAdd(old, iso(1));
  await api.dayAdd(live, iso(5));
  await api.projectArchive(old, true);
  const H = await api.home();
  assert.equal(H.next.project, 'Live one');
  assert.ok(!H.coming.some((c) => c.project === 'Old one'));
});

test('needs you counts people on the next sheet with no call time, and says it in English', async () => {
  const api = await book();
  const pid = (await api.projectSave({ name: 'Night Train' })).id;
  await api.dayAdd(pid, iso(2));
  await api.csSave(pid, iso(2), {
    times: { crew_call: '07:00' },
    auto: {},
    locations: [{ name: 'The Barn' }],
    crew: [
      { name: 'Ava Stone', call: '07:00' },
      { name: 'Marcus Webb', call: '' },
    ],
    cast: [{ name: 'Nadia Brooks', call: '  ' }],
    scenes: [],
    notes: '',
    safety: '',
  });
  const H = await api.home();
  assert.equal(H.next.noTime, 2, 'blank and whitespace-only both count as no call time');
  assert.equal(H.next.crewCalled, 2);
  assert.equal(H.next.castCalled, 1);
  const need = H.needs.find((x) => x.id === 'notime');
  assert.match(need.text, /people on Night Train have no call time/);

  const api2 = await book();
  const p2 = (await api2.projectSave({ name: 'Solo' })).id;
  await api2.dayAdd(p2, iso(2));
  await api2.csSave(p2, iso(2), {
    times: {},
    auto: {},
    locations: [],
    crew: [{ name: 'Ava Stone', call: '' }],
    cast: [],
    scenes: [],
    notes: '',
    safety: '',
  });
  const only = (await api2.home()).needs.find((x) => x.id === 'notime');
  assert.match(only.text, /person on Solo has no call time/, 'one person reads as one person');
});

test('home holds up on an empty book rather than throwing', async () => {
  const api = await book();
  const H = await api.home();
  assert.equal(H.next, null);
  assert.deepEqual(H.coming, []);
  assert.equal(H.counts.people, 0);
  assert.ok(Array.isArray(H.needs));
});
