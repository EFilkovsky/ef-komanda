// The preview roll must list people in the same order as the cast-and-crew list, because the two
// are meant to be the same credits seen two ways.
const test = require('node:test');
const assert = require('node:assert');
const { seeded } = require('./helpers');

async function book() {
  const t = await seeded();
  const add = async (first, last, dept, position) => {
    const id = (await t.api.personSave({ first, last, jobs: [{ dept, position }] })).id;
    await t.api.historyAddMany({ personId: id, productionIds: [t.projectId], jobs: [{ dept, position }] });
    return id;
  };
  await add('Dana', 'Reed', 'Directing', 'Director');
  await add('Omar', 'Vance', 'Writing', 'Writer');
  await add('Cleo', 'Park', 'Cast', 'Lead');
  await add('Dev', 'Shah', 'Production', 'Producer');
  await add('Fay', 'Lin', 'Camera', 'Director of Photography');
  await add('Gus', 'Hart', 'Post', 'Editor');
  return t;
}

test('the roll cards follow the cast-and-crew order', async () => {
  const t = await book();
  const C = require('../src/credits');
  const groups = C.imdbList(t.projectId).groups.map((g) => g.name);
  const cards = C.defaultCards(t.projectId);

  assert.strictEqual(cards[0].type, 'title', 'the title card comes first');

  // Every group card, in the order the cards give them, against the list's own order.
  const fromCards = cards.filter((c) => c.type === 'group' || c.type === 'cast').map((c) => (c.type === 'cast' ? 'Cast' : c.group));
  assert.deepStrictEqual(fromCards, groups, 'the cards and the list must agree');

  // And that order is the house order, not alphabetical or whatever came back from the database.
  const housePositions = fromCards.map((n) => C.ORDER.indexOf(n));
  const sorted = [...housePositions].sort((a, b) => a - b);
  assert.deepStrictEqual(housePositions, sorted, 'groups must run down the house order');
});

test('each group card gets a readable title, and the thanks card comes last', async () => {
  const t = await book();
  const C = require('../src/credits');
  const cards = C.defaultCards(t.projectId);
  const byGroup = Object.fromEntries(cards.filter((c) => c.type === 'group').map((c) => [c.group, c.title]));
  assert.strictEqual(byGroup.Directors, 'Directed by');
  assert.strictEqual(byGroup.Cinematographers, 'Director of Photography');
  assert.strictEqual(cards.at(-1).type, 'places', 'the location thanks close the roll');
});

test('jobs with "director" in the name land in the right group', async () => {
  await seeded();
  const C = require('../src/credits');
  const cases = [
    ['Directing', 'Director', 'Directors'],
    ['Directing', '1st Assistant Director', 'Assistant Directors'],
    ['Directing', '2nd Assistant Director', 'Assistant Directors'],
    ['Directing', 'Second Unit Director', 'Assistant Directors'],
    ['Casting', 'Casting Director', 'Casting Directors'],
    ['Art', 'Art Director', 'Art Directors'],
    ['Camera', 'Director of Photography', 'Cinematographers'],
    ['Music', 'Music Director', 'Music Department'],
    ['Stunts', 'Stunt Coordinator', 'Stunts'],
    ['Production', 'Line Producer', 'Producers'], // credited under Produced by, as IMDb has it
    ['Production', 'Unit Production Manager', 'Production Managers'],
    ['Art', 'Production Designer', 'Production Designers'],
    ['Electric', 'Gaffer', 'Camera and Electrical Department'],
    ['Post', 'Editor', 'Editors'],
    ['Writing', 'Writer', 'Writers'],
  ];
  for (const [dept, pos, want] of cases) assert.strictEqual(C.mapJob(dept, pos).cat, want, `${pos} (${dept})`);
});

test('the roll follows the list: dragged department order reaches the cards', async () => {
  const t = await book();
  const C = require('../src/credits');
  const names = (cards) => cards.filter((c) => c.type === 'group' || c.type === 'cast').map((c) => (c.type === 'cast' ? 'Cast' : c.group));

  // Save the roll as it stands, so there is a stored card list to disagree with us later.
  const first = C.rollGet(t.projectId);
  C.rollSave(t.projectId, first);
  const before = names(C.rollGet(t.projectId).cards);
  assert.ok(before.length > 2, 'the fixture needs a few departments');

  // Drag the last department to the front, the way the list does it.
  const moved = [before.at(-1), ...before.slice(0, -1)];
  assert.strictEqual(C.creditsGroupOrder(t.projectId, moved).ok, true);

  assert.deepStrictEqual(names(C.rollGet(t.projectId).cards), moved, 'the roll must reorder with the list');
  // The title card stays at the top and the thanks stay at the bottom.
  const cards = C.rollGet(t.projectId).cards;
  assert.strictEqual(cards[0].type, 'title');
  assert.strictEqual(cards.at(-1).type, 'places');
});

test('a department that gains its first person gains a card', async () => {
  const t = await book();
  const C = require('../src/credits');
  C.rollSave(t.projectId, C.rollGet(t.projectId));
  const has = () => C.rollGet(t.projectId).cards.some((c) => c.group === 'Sound Department');
  assert.strictEqual(has(), false, 'nobody is in sound yet');

  const id = (await t.api.personSave({ first: 'Ida', last: 'Vance', jobs: [{ dept: 'Sound', position: 'Boom Operator' }] })).id;
  await t.api.historyAddMany({ personId: id, productionIds: [t.projectId], jobs: [{ dept: 'Sound', position: 'Boom Operator' }] });
  assert.strictEqual(has(), true, 'the roll must pick up the new department');
});

test('a manual order inside a department survives, and reaches the roll', async () => {
  const t = await book();
  const C = require('../src/credits');
  const cast = () =>
    C.imdbList(t.projectId)
      .groups.find((g) => g.name === 'Cast')
      .items.map((i) => i.name);
  const start = cast();
  assert.ok(start.length >= 1);
  const ids = C.imdbList(t.projectId)
    .groups.find((g) => g.name === 'Cast')
    .items.map((i) => i.historyId);
  C.creditsReorder(t.projectId, [...ids].reverse());
  assert.deepStrictEqual(cast(), [...start].reverse(), 'the order the user set must stick');
  assert.strictEqual(C.imdbList(t.projectId).groups.find((g) => g.name === 'Cast').manual, true);
});
