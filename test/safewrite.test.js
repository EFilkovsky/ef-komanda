const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('../src/safewrite');

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'aw-'));

test('a file is written whole', () => {
  const d = tmpdir();
  const f = path.join(d, 'out.csv');
  writeAtomic(f, 'name,role\nAvery Stone,Grip\n');
  assert.match(fs.readFileSync(f, 'utf8'), /Avery Stone/);
});

test('nothing is left lying about afterwards', () => {
  const d = tmpdir();
  const f = path.join(d, 'out.csv');
  writeAtomic(f, 'one');
  writeAtomic(f, 'two');
  assert.deepStrictEqual(fs.readdirSync(d), ['out.csv'], 'no .part files survive');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'two');
});

test('a write that fails leaves the file that was already there', () => {
  const d = tmpdir();
  const f = path.join(d, 'out.csv');
  writeAtomic(f, 'the good export');

  const realRename = fs.renameSync;
  fs.renameSync = () => {
    throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  };
  let threw = null;
  try {
    writeAtomic(f, 'the replacement that never lands');
  } catch (e) {
    threw = e;
  }
  fs.renameSync = realRename;

  assert.ok(threw, 'the failure is reported, not swallowed');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'the good export', 'the old file is untouched');
  assert.deepStrictEqual(fs.readdirSync(d), ['out.csv'], 'and the half-written one is cleaned up');
});
