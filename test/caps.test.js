const test = require('node:test');
const assert = require('node:assert');
const { fixCase, fixState, fixEmail } = require('../renderer/caps');

const same = (input, want, opts) => assert.strictEqual(fixCase(input, opts), want, JSON.stringify(input));

test('a name typed in a hurry comes out in standard capitals', () => {
  same('john smith', 'John Smith');
  same('rosalind quartermaine', 'Rosalind Quartermaine');
  same('john smith iii', 'John Smith III');
});

test('SHOUTING, which is what a contacts export hands you, is folded down', () => {
  same('JOHN SMITH', 'John Smith');
  same('MCDONALD', 'McDonald');
  same("O'BRIEN", "O'Brien");
  same('WILKES-BARRE', 'Wilkes-Barre');
});

test('a value already carrying both cases is left exactly as typed', () => {
  same('van Beethoven', 'van Beethoven'); // a surname field on its own
  same('de Niro', 'de Niro');
  same('John Smith', 'John Smith');
  same('eBay Listings', 'eBay Listings');
});

test('capitals someone clearly meant are left alone', () => {
  same('McDonald', 'McDonald');
  same('MacGregor', 'MacGregor');
  same('DeVito', 'DeVito');
  same('iPhone', 'iPhone', { single: true });
  same('van der Berg', 'van der Berg'); // already mixed: left exactly as typed
});

test("the trade's own shorthand stays in capitals", () => {
  same('vfx supervisor', 'VFX Supervisor');
  same('1st ad', '1st AD');
  same('dp', 'DP');
  same('adr mixer', 'ADR Mixer');
});

test('surname particles keep their small letter in the middle of a name', () => {
  same('ludwig van beethoven', 'Ludwig van Beethoven');
  same('robert de niro', 'Robert de Niro');
  same('van halen', 'Van Halen'); // nothing before it, so it takes the capital
});

test('small words stay small inside a title, but not at either end', () => {
  same('director of photography', 'Director of Photography');
  same('the king of the hill', 'The King of the Hill');
  same('a river runs through it', 'A River Runs Through It');
  same('what are you waiting for', 'What Are You Waiting For'); // last word, so capital
});

test('hyphens and slashes capitalise both halves', () => {
  same('smith-jones', 'Smith-Jones');
  same('grip/electric', 'Grip/Electric');
  same('wilkes-barre', 'Wilkes-Barre');
});

test('a one-word field gets its first letter capitalised and nothing else', () => {
  same('grip', 'Grip', { single: true });
  same('gaffer', 'Gaffer', { single: true });
  same('GRIP', 'Grip', { single: true });
  same('iPhone', 'iPhone', { single: true });
  same('mcdonald', 'Mcdonald', { single: true }); // one word, one capital: the first letter
});

test('nothing is invented out of nothing', () => {
  assert.strictEqual(fixCase(''), '');
  assert.strictEqual(fixCase('   '), '   ');
  assert.strictEqual(fixCase(null), null);
  assert.strictEqual(fixCase(undefined), undefined);
  assert.strictEqual(fixCase(42), 42);
  same('123', '123');
  same('-', '-');
});

test('states are two capitals, emails are lower case', () => {
  assert.strictEqual(fixState('pa'), 'PA');
  assert.strictEqual(fixState('Pa'), 'PA');
  assert.strictEqual(fixState('pennsylvania'), 'PA');
  assert.strictEqual(fixState('New  York'), 'NY');
  assert.strictEqual(fixState('ontario'), 'Ontario');
  assert.strictEqual(fixEmail('JOHN@Example.COM'), 'john@example.com');
  assert.strictEqual(fixEmail('  Ada@Example.com '), 'ada@example.com');
});

test('running it twice changes nothing the second time', () => {
  for (const s of ['john smith', 'JOHN SMITH', 'director of photography', 'mcdonald', "o'brien", '1st ad']) {
    const once = fixCase(s);
    assert.strictEqual(fixCase(once), once, `not settled: ${s} -> ${once}`);
  }
});

// --- the import path, where SHOUTING actually arrives from ---
const { seeded } = require('./helpers');

test('a contacts export full of capitals is tidied as it is imported', async () => {
  const t = await seeded();
  const IO = require('../src/io');
  const r = IO.importApply([
    {
      action: 'add',
      first: 'JOHN',
      mi: 'q',
      last: 'MCDONALD',
      email: 'JOHN@Example.COM',
      street: '12 main st',
      city: 'WILKES-BARRE',
      state: 'pa',
      zip: '18701',
    },
    { action: 'add', first: 'rosalind', last: "o'brien", email: 'R.OBrien@Example.com', city: 'scranton', state: 'PA' },
  ]);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.added, 2);

  const all = await t.api.peopleAll();
  const john = all.find((p) => /McDonald/.test(p.name || ''));
  const ros = all.find((p) => /O'Brien/.test(p.name || ''));
  assert.ok(john, 'JOHN MCDONALD came back as John McDonald');
  assert.ok(ros, "o'brien came back as O'Brien");
  assert.strictEqual(john.email, 'john@example.com', 'the email was lowercased');
  assert.strictEqual(ros.email, 'r.obrien@example.com');
});

test('importing does not touch a name that was already typed properly', async () => {
  await seeded();
  const IO = require('../src/io');
  IO.importApply([{ action: 'add', first: 'Ludwig', last: 'van Beethoven', city: 'Bonn' }]);
  const D = require('../src/data');
  const all = D.peopleAll({});
  const p = all.find((x) => /Beethoven/.test(x.name || ''));
  assert.ok(p, 'the person was saved');
  assert.match(p.name, /van Beethoven/, 'the particle kept its small letter');
});

test('a phone number typed without its dashes still finds the person', async () => {
  const t = await seeded();
  await t.api.personSave({ first: 'Marguerite', last: 'Okonjo', phone: '570-555-0184' });
  const D = require('../src/data');
  const row = D.peopleAll({}).find((p) => /Okonjo/.test(p.name || ''));
  assert.ok(row, 'the person was saved');
  // This is the text the People search matches against.
  assert.ok(row.search.includes('570-555-0184'), 'the number as written');
  assert.ok(row.search.includes('5705550184'), 'and the same number as bare digits');
});

test('a record with nothing in it is refused rather than filed as a blank row', async () => {
  const t = await seeded();
  const before = (await t.api.peopleAll()).length;

  const empty = await t.api.personSave({});
  assert.strictEqual(empty.ok, false, 'an empty person is refused');
  assert.match(empty.error, /name, a phone number or an email/i);

  const noName = await t.api.projectSave({ name: '' });
  assert.strictEqual(noName.ok, false, 'a nameless project is refused');
  assert.match(noName.error, /needs a name/i);

  assert.strictEqual((await t.api.peopleAll()).length, before, 'nothing was filed');

  // A number before a name is how it really happens on set, so that still saves.
  const justPhone = await t.api.personSave({ phone: '570-555-0199' });
  assert.strictEqual(justPhone.ok, true, 'a phone with no name yet is allowed');
});
