// 1.8.0 (R003 Finding 2): nothing on GitHub can ever publish an unsigned build. Every release is
// built and signed on Eyal's PC and uploaded from there, each step with his OK (DEC-093).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '.github', 'workflows');
const files = fs.readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f));
const text = (f) =>
  fs
    .readFileSync(path.join(DIR, f), 'utf8')
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');

test('the installer workflow no longer runs on tags, and has no step that publishes', () => {
  const t = text('release.yml');
  assert.doesNotMatch(t, /\btags:/, 'no tag trigger');
  assert.doesNotMatch(t, /action-gh-release|gh release|--publish always|--publish onTag/);
  assert.match(t, /EF_SIGN: '0'/, 'what it builds is a test build');
  assert.match(t, /contents: read/, 'it cannot write to the project');
});

test('no workflow publishes a release or uploads to one', () => {
  for (const f of files) {
    const t = text(f);
    assert.doesNotMatch(t, /action-gh-release|gh release (create|upload|edit)|--publish (always|onTag|onTagOrDraft)/, f);
    assert.doesNotMatch(t, /contents: write/, f + ' cannot write to the project');
  }
});
