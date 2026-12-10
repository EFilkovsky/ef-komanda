const { test } = require('node:test');
const assert = require('node:assert');
const { freshBook, seeded, PW, iso } = require('./helpers');

const MD = () => require('../src/medals');
const medal = (S, id) => S.medals.find((m) => m.id === id);
async function emptyBook() {
  const t = freshBook();
  await t.api.setupPassword(PW);
  return t;
}
const crew = (t, n, dept = 'Grip') =>
  Promise.all(
    Array.from({ length: n }, (_, i) => t.api.personSave({ first: 'Crew' + i, last: 'Test', jobs: [{ dept, position: 'Grip' }] }))
  );

test('a brand new book starts at PA with nothing earned', async () => {
  const t = await emptyBook();
  const S = await t.api.medals();
  assert.equal(S.rank, 'PA');
  assert.equal(S.feet, 0);
  assert.equal(S.earnedCount, 0);
  assert.equal(S.next, 'Grip');
  assert.equal(S.nextFeet, 100);
  assert.equal(S.medals.length, 20);
  assert.equal(S.on, true, 'on unless the person turns it off');
});

test('the ladder: ten ranks, each a real length of film', () => {
  const { rankFor, RANKS } = MD();
  assert.deepEqual(
    RANKS.map((r) => r.name),
    ['PA', 'Grip', 'Key Grip', '1st AC', 'Camera Operator', 'DoP', 'Unit Production Manager', '1st AD', 'Director', 'Producer']
  );
  assert.equal(rankFor(99).rank, 'PA');
  assert.equal(rankFor(100).rank, 'Grip');
  assert.equal(rankFor(615).rank, 'Key Grip');
  assert.equal(rankFor(5400).rank, 'Unit Production Manager');
  assert.equal(rankFor(16200).rank, 'Producer');
  assert.equal(rankFor(99999).nextFeet, null, 'nothing above Producer');
});

test('five crew earn Skeleton Crew, and the feet add up', async () => {
  const t = await emptyBook();
  await crew(t, 5);
  const S = await t.api.medals();
  assert.ok(medal(S, 'skeleton').earned);
  assert.equal(S.work.people, 10, '2 ft a person');
  assert.equal(S.feet, 10 + 50, 'people plus the medal');
  assert.equal(S.rank, 'PA');
});

test('deleting people takes their feet back, but a medal stays earned', async () => {
  const t = await emptyBook();
  const ids = (await crew(t, 5)).map((r) => r.id);
  await t.api.medals();
  for (const id of ids) await t.api.personDelete(id);
  const S = await t.api.medals();
  assert.equal(S.work.people, 0);
  assert.ok(medal(S, 'skeleton').earned, 'medals are not taken away');
});

test('call sheets already in the book count as sent the first time', async () => {
  const t = await seeded();
  const S = await t.api.medals();
  assert.equal(S.work.sheets, 25);
  assert.equal(S.work.projects, 10, 'a project counts once it has a sent call sheet');
  assert.ok(medal(S, 'rolling').earned);
});

test('a send counts once; another send of the same sheet is a revision', async () => {
  const t = await emptyBook();
  const pid = (await t.api.projectSave({ name: 'Harbor Lights' })).id;
  const date = iso(3);
  await t.api.medals(); // medals start before the sheet exists
  await t.api.csSave(pid, date, await t.api.csGet(pid, date));
  const o = { me: 'producer@example.com', to: ['gaffer@example.com'] };
  MD().noteSent({ pid, date }, o, new Date(2026, 11, 9, 14, 0));
  let S = await t.api.medals();
  assert.equal(S.work.sheets, 25);
  assert.equal(S.work.revisions, 0);
  MD().noteSent({ pid, date }, o, new Date(2026, 11, 9, 15, 0));
  S = await t.api.medals();
  assert.equal(S.work.sheets, 25, 'still one call sheet');
  assert.equal(S.work.revisions, 5);
  assert.ok(medal(S, 'taketwo').earned);
});

test('revisions count at most twice a day', async () => {
  const t = await emptyBook();
  const pid = (await t.api.projectSave({ name: 'Harbor Lights' })).id;
  const date = iso(3);
  await t.api.medals();
  await t.api.csSave(pid, date, await t.api.csGet(pid, date));
  const o = { me: 'me@example.com', to: ['crew@example.com'] };
  for (let i = 0; i < 6; i++) MD().noteSent({ pid, date }, o, new Date(2026, 11, 9, 10 + i, 0));
  const S = await t.api.medals();
  assert.equal(S.work.revisions, 2 * 5);
});

test('a send only to yourself does not count', async () => {
  const t = await emptyBook();
  const pid = (await t.api.projectSave({ name: 'Harbor Lights' })).id;
  const date = iso(3);
  await t.api.medals();
  await t.api.csSave(pid, date, await t.api.csGet(pid, date));
  MD().noteSent({ pid, date }, { me: 'Me@Example.com', to: ['me@example.com'] });
  const S = await t.api.medals();
  assert.equal(S.work.sheets, 0);
  assert.ok(!medal(S, 'rolling').earned);
});

test('Turnaround Violation for a send after 2 a.m., Golden Hour near sunset', async () => {
  const t = await emptyBook();
  const pid = (await t.api.projectSave({ name: 'Harbor Lights' })).id;
  const a = iso(3),
    b = iso(4);
  await t.api.medals();
  await t.api.csSave(pid, a, await t.api.csGet(pid, a));
  const sheet = await t.api.csGet(pid, b);
  await t.api.csSave(pid, b, { ...sheet, auto: { ...sheet.auto, sunset: '16:37' } });
  const o = { me: 'me@example.com', to: ['crew@example.com'] };
  MD().noteSent({ pid, date: a }, o, new Date(2026, 11, 9, 1, 59));
  let S = await t.api.medals();
  assert.ok(!medal(S, 'turnaround').earned, '1:59 a.m. is not after 2');
  MD().noteSent({ pid, date: a }, o, new Date(2026, 11, 9, 2, 30));
  MD().noteSent({ pid, date: b }, o, new Date(2026, 11, 9, 16, 55));
  S = await t.api.medals();
  assert.ok(medal(S, 'turnaround').earned);
  assert.ok(medal(S, 'golden').earned, '18 minutes after a 4:37 PM sunset');
});

test('sunset times are read in either clock', () => {
  const { clockMinutes } = MD();
  assert.equal(clockMinutes('16:37'), 16 * 60 + 37);
  assert.equal(clockMinutes('4:37 PM'), 16 * 60 + 37);
  assert.equal(clockMinutes('12:05 am'), 5);
  assert.equal(clockMinutes(''), null);
});

test('saved PDFs: 1 ft each, five a day at most, all of them toward Paper Trail', async () => {
  const t = await emptyBook();
  for (let i = 0; i < 7; i++) MD().noteSaved(new Date(2026, 11, 9, 9, i));
  const S = await t.api.medals();
  assert.equal(S.work.saves, 5);
  assert.equal(medal(S, 'paper').have, 7);
});

test('Back to One: seven days in a row, a gap starts the count again', async () => {
  const t = await emptyBook();
  for (const d of [1, 2, 3, 5, 6, 7, 8, 9, 10, 11]) MD().noteOpened(new Date(2026, 11, d, 9));
  MD().noteOpened(new Date(2026, 11, 11, 18)); // twice in one day is one day
  const S = await t.api.medals();
  assert.equal(S.work.opens, 10 * 5);
  assert.ok(medal(S, 'backtoone').earned, 'the 5th to the 11th is seven days');
});

test('Rain Day: a sheet copied to a new day, then the old day taken off', async () => {
  const t = await emptyBook();
  const pid = (await t.api.projectSave({ name: 'Harbor Lights' })).id;
  const a = iso(5),
    b = iso(6);
  await t.api.dayAdd(pid, a);
  await t.api.dayAdd(pid, b);
  await t.api.csSave(pid, a, await t.api.csGet(pid, a));
  await t.api.csCopy(pid, a, b);
  const P = await t.api.projectGet(pid);
  await t.api.daysRemoveMany([P.dayRows.find((r) => r.date === a).id]);
  const S = await t.api.medals();
  assert.ok(medal(S, 'rainday').earned);
});

test('a production wraps once its last day is past with three sent sheets', async () => {
  const t = await emptyBook();
  const pid = (await t.api.projectSave({ name: 'Harbor Lights' })).id;
  for (const n of [-5, -4, -3]) {
    await t.api.dayAdd(pid, iso(n));
    await t.api.csSave(pid, iso(n), await t.api.csGet(pid, iso(n)));
  }
  const S = await t.api.medals();
  assert.equal(S.work.wraps, 250);
  assert.ok(medal(S, 'wrap').earned);
  assert.ok(medal(S, 'abby').earned);
  assert.ok(medal(S, 'martini').earned);
});

test('the first look announces a pile of medals once, not one by one', async () => {
  const t = await seeded();
  await crew(t, 5);
  const first = await t.api.medalsCheck();
  assert.equal(first.firstRun, true);
  assert.deepEqual(first.fresh, []);
  assert.ok(first.count >= 2);
  const again = await t.api.medalsCheck();
  assert.deepEqual(again.fresh, [], 'nothing is announced twice');
  await t.api.locationSave({ name: 'Pier 9' });
  for (let i = 0; i < 4; i++) await t.api.locationSave({ name: 'Spot ' + i });
  const next = await t.api.medalsCheck();
  assert.deepEqual(
    next.fresh.map((m) => m.id),
    ['scout']
  );
});

test('switched off: nothing announced, still counted, and no flood when switched back on', async () => {
  const t = await emptyBook();
  await t.api.medalsCheck();
  await t.api.medalsSetOn(false);
  await crew(t, 5);
  const off = await t.api.medalsCheck();
  assert.equal(off.on, false);
  assert.deepEqual(off.fresh, []);
  const S = await t.api.medals();
  assert.equal(S.on, false);
  assert.ok(medal(S, 'skeleton').earned, 'kept counting quietly');
  await t.api.medalsSetOn(true);
  const back = await t.api.medalsCheck();
  assert.deepEqual(back.fresh, []);
});

test('the score cannot be written from the page', async () => {
  const t = await emptyBook();
  const r = await t.api.prefSet('medals', { earned: { greenlit: '2026-01-01' } });
  assert.equal(r.ok, false);
});

test('looking at medals does not end Undo', async () => {
  await emptyBook();
  const BK = require('../src/book');
  for (const n of ['medals', 'medalsCheck', 'medalsSetOn']) assert.ok(BK.isRead(n), n);
});
