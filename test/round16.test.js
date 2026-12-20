// R016: locking always asks for the password next time, even after "Open without it" or "Skip",
// and setup's Finish no longer marks a book that has a password as skipped.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const H = require('./helpers');

test('Lock now and Log out end a skipped start: the next start asks for the password', async () => {
  const t = H.freshBook();
  await t.api.setupPassword(H.PW);
  // "Open without it", as from the lock screen.
  t.api.skipPassword();
  assert.equal(t.api.status().skipped, true);
  t.api.lockNow(false);
  assert.equal(t.api.status().skipped, false, 'Lock now');
  assert.equal(t.api.status().unlocked, false);
  t.api.skipPassword();
  t.api.lockNow(true);
  assert.equal(t.api.status().skipped, false, 'Log out');
});

test("setup's Finish skips only when there is no password, and lands on Home with the keyboard there", () => {
  const l = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'lock.js'), 'utf8');
  assert.match(l, /async function finishSetup\(\) \{\s*const st = await api\('status'\)\.catch\(\(\) => \(\{\}\)\);\s*if \(!st\.hasPassword\) await api\('skipPassword'\)/);
  assert.match(l, /K\.page = 'home';\s*K\.focusMain = true;\s*await start\(\);/);
  assert.equal((l.match(/finishSetup\(\)/g) || []).length, 3, 'Finish and "Start with an empty book" both use it');
});
