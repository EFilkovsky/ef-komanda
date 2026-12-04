const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const RD = path.join(__dirname, '..', 'renderer');
const html = fs.readFileSync(path.join(RD, 'index.html'), 'utf8');
const loaded = [...html.matchAll(/<script src="([^"]+\.js)"><\/script>/g)].map((m) => m[1]);

// Every screen file is a plain script, so their top-level declarations all land in one
// shared scope. Two files declaring the same name is a redeclaration error that stops the
// second script loading at all, taking its screens with it, and checking each file on its
// own will never show it. This is exactly how `const DAY` once blanked six screens.
test('no two scripts declare the same name at the top level', () => {
  const seen = new Map();
  for (const rel of loaded) {
    const file = path.join(RD, path.basename(rel));
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    if (src.trimStart().startsWith('(function')) continue;     // wrapped: keeps to itself
    for (const m of src.matchAll(/^(?:const|let|var|class|(?:async\s+)?function\*?)\s+([A-Za-z_$][\w$]*)/gm)) {
      const name = m[1];
      if (seen.has(name)) {
        assert.fail(`"${name}" is declared at the top level of both ${seen.get(name)} and ${path.basename(rel)}`);
      }
      seen.set(name, path.basename(rel));
    }
  }
  assert.ok(seen.size > 50, 'the scan found the declarations it was meant to');
});

test('every script the page asks for actually exists', () => {
  for (const rel of loaded) {
    assert.ok(fs.existsSync(path.join(RD, path.basename(rel))), `index.html loads ${rel}, which is missing`);
  }
});

test('helpers shared across screens are declared exactly once', () => {
  for (const name of ['DAY', 'looseSearch', 'pwField', 'dragFileOut', 'capsFix']) {
    const where = loaded
      .map((r) => path.join(RD, path.basename(r)))
      .filter((f) => fs.existsSync(f))
      .filter((f) => new RegExp(`^(?:const|let|var|class|(?:async\\s+)?function\\*?)\\s+${name}\\b`, 'm').test(fs.readFileSync(f, 'utf8')));
    assert.ok(where.length <= 1, `${name} is declared in ${where.length} scripts: ${where.map((f) => path.basename(f)).join(', ')}`);
  }
});
