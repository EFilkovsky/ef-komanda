// 1.8.0, the family update (R004): the words a person reads, and the rules every box follows.
// These read the app's own files, so a word or a habit put back later fails here.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const renderer = fs
  .readdirSync(path.join(ROOT, 'renderer'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => 'renderer/' + f);
const src = fs
  .readdirSync(path.join(ROOT, 'src'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => 'src/' + f);
const SHIPPED = [...renderer, ...src, 'main.js', 'renderer/index.html', 'renderer/splash.html'];

// The string literals of a script, with comments left out: [{ line, text }].
function strings(code) {
  const out = [];
  let i = 0;
  const line = (at) => code.slice(0, at).split('\n').length;
  while (i < code.length) {
    const c = code[i];
    if (c === '/' && code[i + 1] === '/') {
      const j = code.indexOf('\n', i);
      i = j < 0 ? code.length : j;
      continue;
    }
    if (c === '/' && code[i + 1] === '*') {
      const j = code.indexOf('*/', i + 2);
      i = j < 0 ? code.length : j + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1,
        buf = '';
      while (j < code.length && code[j] !== c) {
        if (code[j] === '\\') {
          buf += code[j + 1];
          j += 2;
          continue;
        }
        if (c === '`' && code[j] === '$' && code[j + 1] === '{') {
          let depth = 1;
          j += 2;
          while (j < code.length && depth) {
            if (code[j] === '{') depth++;
            else if (code[j] === '}') depth--;
            j++;
          }
          buf += ' ';
          continue;
        }
        if (code[j] === '\n' && c !== '`') break;
        buf += code[j];
        j++;
      }
      out.push({ line: line(i), text: buf });
      i = j + 1;
      continue;
    }
    i++;
  }
  return out;
}
// What a person can read in a file: its string literals, and for a page its text.
function readable(f) {
  const t = read(f);
  if (f.endsWith('.html'))
    return t
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '')
      .split('\n')
      .map((x, i) => ({ line: i + 1, text: x.replace(/<[^>]+>/g, ' ') }));
  let s = strings(t);
  // The What's new lines of old versions stay as they were written (R004 Job 1, item 3).
  if (f === 'renderer/extras.js') {
    const start = t.indexOf('const VERSION_NOTES = [');
    const end = t.indexOf('];', start);
    const lo = t.slice(0, start).split('\n').length,
      hi = t.slice(0, end).split('\n').length;
    s = s.filter((x) => x.line < lo || x.line > hi || /^New in 1\.8\b/.test(x.text));
  }
  return s;
}
// A class, an id, a key or a state name: one word, maybe with a dot or a hash, and no spaces inside.
const codeName = (s) => /^\s*[.#]?[\w-]+(?:[.#][\w-]+)*\s*$/.test(s);

test('no "tick", "untick" or "Unselect" word a person reads; one word, "selected" (DEC-126, DEC-135)', () => {
  const bad = [];
  const word = /\b(tick|ticks|ticked|ticking|untick|unticks|unticked|pre-ticked|unselect|unselects|unselected)\b/i;
  for (const f of SHIPPED)
    for (const s of readable(f)) if (word.test(s.text) && !codeName(s.text)) bad.push(`${f}:${s.line} "${s.text.trim().slice(0, 80)}"`);
  assert.deepEqual(bad, [], 'these say "tick" or "Unselect" where a person reads them');
});

test('"[n] days picked" is "[n] days selected", and menus say Select and Clear', () => {
  const p = read('renderer/projects.js');
  assert.doesNotMatch(p, /days?'\}? picked|s'\} picked`/);
  assert.match(p, /\$\{P\.dayRows\.length === 1 \? '' : 's'\} selected`/);
  const people = read('renderer/people.js');
  assert.match(people, /label: x\.selected \? 'Clear' : 'Select', run: x\.tick/);
  assert.doesNotMatch(people, /Tick this row/);
});

test('the words found while checking that untrue or retired lines are gone (DEC-070, DEC-094, DEC-115)', () => {
  const banned =
    /\b(no server|nothing is uploaded|no cloud|works offline|collects nothing|zero data|stays free|free forever|always free|subscription|no telemetry|adverts)\b/i;
  const bad = [];
  for (const f of SHIPPED) for (const s of readable(f)) if (banned.test(s.text)) bad.push(`${f}:${s.line} "${s.text.trim().slice(0, 80)}"`);
  assert.deepEqual(bad, []);
  const st = read('renderer/settings.js');
  assert.match(st, /'Only EF Komanda changes your book\. EF Image Tool never opens it\.'/, 'Settings, Other apps (DEC-115)');
  assert.match(st, /'One file\. Only EF Komanda changes it\.'/, 'Settings, This computer (DEC-115)');
  assert.doesNotMatch(st, /All EF apps share/);
  assert.match(st, /The app collects no usage data and runs no analytics\./, 'the privacy sentence (DEC-094)');
  assert.match(
    read('renderer/lock.js'),
    /'If OneDrive backs up your Documents folder, it uploads these backups too\.'/,
    'the backup step (DEC-125 item 10)'
  );
});

test('a click on the shade does nothing, in every box (DEC-126 approvals 23 and 24)', () => {
  const ui = read('renderer/ui.js');
  const body = ui.slice(ui.indexOf('function modal('), ui.indexOf('function confirmBox('));
  assert.doesNotMatch(body, /shade\.addEventListener|shade\.onclick|shade\.onmousedown/, 'the box itself has no shade listener');
  for (const f of renderer) {
    const t = read(f);
    assert.doesNotMatch(
      t,
      /\.shade['"]?\)?\s*\.addEventListener\(\s*['"](click|mousedown|pointerdown)/,
      f + ' closes nothing on a shade click'
    );
    assert.doesNotMatch(t, /class: 'shade'[^)]*onClick/, f + ' has no clickable shade');
  }
  // Every box still has a way out of its own: Esc closes it.
  assert.match(body, /if \(e\.key === 'Escape'\)[\s\S]*?dismiss\(\)/);
});

test('a text link is text-soft and underlined, never red (DEC-126 approval 16)', () => {
  const css = read('renderer/styles.css');
  const rule = (sel) => {
    const at = css.indexOf(sel + ' {');
    assert.ok(at >= 0, 'styles.css has ' + sel);
    return css.slice(at, css.indexOf('}', at));
  };
  for (const sel of ['.lnk', '.home .hcard .ch .more', '.cpy a', '.rt-area a']) {
    const r = rule(sel);
    assert.match(r, /color: var\(--soft\)/, sel + ' is text-soft');
    assert.doesNotMatch(r, /var\(--red\)|var\(--accent\)|#ee6a52|#c8412b/, sel + ' is not red');
  }
  assert.match(rule('.home .hcard .ch .more'), /text-decoration: underline/);
});

test('Calm animations is off at first start, and Windows\u2019 reduce motion locks it with the family line (DEC-087, R004 approval 22)', () => {
  const x = read('renderer/extras.js');
  assert.match(x, /const calmOn = \(\) => reduceMotion\(\) \|\| localStorage\.getItem\('calm'\) === '1';/);
  assert.match(x, /'On, because Windows is set to reduce motion\. You can change that in Windows Settings\.'/);
  assert.match(x, /const CALM_LABEL = 'Calm animations \(turn off movement\)';/, 'the brand sheet\u2019s label (DEC-140 item 8)');
  for (const f of renderer) assert.doesNotMatch(read(f), /getItem\('calm'\) !== '0'/, f + ' does not treat no answer as on');
});

test('the menu bar is hidden and shows when Alt is pressed (window-frame.md, DEC-126 approval 17)', () => {
  const m = read('main.js');
  const at = m.indexOf('win = new BrowserWindow({');
  assert.ok(at >= 0);
  assert.match(m.slice(at, m.indexOf('});', at)), /autoHideMenuBar: true/);
  assert.doesNotMatch(m, /setMenuBarVisibility\(true\)|setAutoHideMenuBar\(false\)/);
});

test('the version is 1.8.1, and What is new names no unreleased app and makes no promise (DEC-020, DEC-037)', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '1.8.1');
  const notes = readable('renderer/extras.js').filter((s) => /^New in 1\.8\.[01]/.test(s.text));
  assert.ok(notes.filter((n) => /^New in 1\.8\.1/.test(n.text)).length >= 4, 'What is new has the 1.8.1 lines');
  assert.ok(notes.filter((n) => /^New in 1\.8\.0/.test(n.text)).length >= 4, 'and keeps the 1.8.0 lines');
  const log = read('CHANGELOG.md');
  const part = log.slice(log.indexOf('## 1.8.1'), log.indexOf('## 1.7.4'));
  assert.ok(log.indexOf('## 1.8.1') >= 0 && log.indexOf('## 1.8.1') < log.indexOf('## 1.8.0'), 'the changelog has 1.8.1 on top');
  // R019 (DEC-183): nothing says one look for every EF app while EF Image Tool 1.0.4 keeps its own.
  for (const t of [part, ...notes.map((n) => n.text), read('renderer/settings.js')])
    assert.doesNotMatch(t.replace(/\s+/g, ' '), /one look for every EF app|colors for every EF app/i);
  // Public's R014 open items 3 and 4: the header says the app's list is shorter, and Windows' size.
  assert.match(log.replace(/\s+/g, ' '), /The app has a shorter list of the same changes under Help, What is new\./);
  for (const t of [part, ...notes.map((n) => n.text)]) assert.doesNotMatch(t, /226 MB/);
  assert.ok(notes.some((n) => /about 216 MB/.test(n.text)) && /about 216 MB/.test(part));
  for (const t of [part, ...notes.map((n) => n.text)]) {
    assert.doesNotMatch(t, /\b(Dubldit|Opys|Wrangler|Kartka|coming soon|will be|always|never)\b/i);
    // DEC-140 item 10: true whichever EF apps are installed.
    assert.doesNotMatch(t.replace(/\s+/g, ' '), /every EF app on this PC changes with it/);
  }
  // DEC-155 item 4: the released EF Image Tool does not read the shared look yet, so nothing
  // says the other apps follow it.
  for (const t of [part, ...notes.map((n) => n.text)]) assert.doesNotMatch(t.replace(/\s+/g, ' '), /follow it|share the look/);
  assert.match(part.replace(/\s+/g, ' '), /Pick Eyal's Theme, Light, Dark or Match Windows in Settings\. Match Windows follows/);
  assert.ok(notes.some((n) => /Pick Eyal.{1,6}s Theme, Light, Dark or Match Windows in Settings\.$/.test(n.text)));
  assert.match(log, /## 1\.7\.4 — December 14, 2026/);
});

test('README, SECURITY and PRIVACY carry Public\u2019s words (R006 Job 5; DEC-070, DEC-094, DEC-140 item 12)', () => {
  const flat = (f) => read(f).replace(/\s+/g, ' ');
  const readme = flat('README.md'),
    sec = flat('SECURITY.md'),
    priv = flat('PRIVACY.md');
  // What may not be said in any of the three.
  for (const [name, t] of [
    ['README.md', readme],
    ['SECURITY.md', sec],
    ['PRIVACY.md', priv],
  ]) {
    assert.doesNotMatch(t, /no server|nothing is uploaded|works offline|zero data|telemetry/i, name);
    assert.doesNotMatch(t, /other EF (apps|tools)/i, name + ' hints at no other app');
    assert.doesNotMatch(t, /SignPath|Licence|programme/i, name);
    assert.doesNotMatch(t, /eyal@eyalfilkovsky\.com/, name + ' shows the support address only');
    assert.doesNotMatch(t, /\b(Dubldit|Opys|Wrangler|Kartka)\b/, name + ' names no unreleased app');
  }
  // README (words file A1).
  assert.match(readme, /Part of EF Tools, free Windows apps for film crews and photographers, at \[eyalf\.com\]/);
  assert.match(
    readme,
    /Your book is kept on your computer, in one file in your EF Tools folder\. There is no account\. The app collects no usage data and runs no analytics\./
  );
  assert.match(
    readme,
    /Each release is built from a tagged commit of this repository\. The automatic checks must pass first\. The Windows installer is signed with Microsoft Artifact Signing, and Windows' own signature check is run on every signed file before a release is published\./
  );
  assert.match(
    readme,
    /From version 1\.7\.4, the direct-download installer is signed by Eyal Filkovsky with Microsoft Artifact Signing\. Earlier versions are not signed\. The Microsoft Store version is checked by Microsoft\./
  );
  assert.match(readme, /## License MIT\./);
  assert.match(
    readme,
    /## Credit If you share this app or build on its code, please give visible credit to Eyal Filkovsky and EF Tools\. This is a request, not a condition of the license\./
  );
  assert.doesNotMatch(readme, /release\.yml|never on anyone's own machine/);
  // SECURITY (A3, then Public's R008 check, section 3).
  assert.match(sec, /\*\*Email:\*\* eftoolssupport@eyalfilkovsky\.com/);
  assert.match(
    sec,
    /Everything lives in one file on your own computer, in your EF Tools book\. There is no account, and EF Komanda never uploads your book\./
  );
  assert.match(
    sec,
    /A lost password \*\*and\*\* a lost recovery key means the private part of the book \(pay, private notes and backups\) cannot be opened\./
  );
  // PRIVACY (A4, then Public's R008 check, section 3).
  assert.match(
    priv,
    /Short version: EF Komanda keeps your work on your own computer\. It needs no account and shows no ads\. The app collects no usage data and runs no analytics\./
  );
  assert.match(
    priv,
    /stored in a single file on your own computer, in your EF Tools book\. EF Komanda never uploads that file\. Only the lookups listed below leave your computer\./
  );
  assert.match(priv, /That request carries nothing from your book\. As with any web request, GitHub can see your internet address\./);
  assert.match(priv, /EF Komanda never uploads your book\. The only service it runs is the map service described above\./);
  assert.match(priv, /not linked to your name or to your book/, 'kept as it was');
  // "Your book is never sent/uploaded" is a claim about every program on the PC (OneDrive can
  // upload it). The words say what EF Komanda does.
  for (const [name, t] of [
    ['README.md', readme],
    ['SECURITY.md', sec],
    ['PRIVACY.md', priv],
  ])
    assert.doesNotMatch(t, /book is never (sent|uploaded)|no tracking/i, name);
});

test('CODE_SIGNING_POLICY.md says who signs, and nothing that is not confirmed (R007 Job 5; DEC-147, DEC-151)', () => {
  const t = read('CODE_SIGNING_POLICY.md').replace(/\s+/g, ' ');
  assert.match(
    t,
    /From version 1\.7\.4, the direct-download installer is signed by Eyal Filkovsky with Microsoft Artifact Signing\. Earlier versions are not signed\. The Microsoft Store version is checked by Microsoft and is not covered by this policy\./
  );
  assert.match(t, /The program \(`EF Komanda\.exe`\), its uninstaller and the installer \(`EF-Komanda-Setup-<version>\.exe`\)\./);
  assert.match(
    t,
    /The project has one maintainer, Eyal Filkovsky \(\[@EFilkovsky\]\(https:\/\/github\.com\/EFilkovsky\)\)\. He reviews, merges, builds and signs\./
  );
  assert.match(t, /The installer's SHA-256 checksum is published on eyalf\.com\./);
  assert.match(t, /The app collects no usage data and runs no analytics\./);
  // SignPath is out, "self-signed" is never said, and two-step sign-in is not confirmed.
  assert.doesNotMatch(t, /SignPath|self-signed|self signed|certificate provided by/i);
  assert.doesNotMatch(t, /multi-factor|two-factor|two-step|2FA|MFA/i);
  assert.doesNotMatch(t, /telemetry|no tracking|no server|nothing is uploaded|works offline|zero data/i);
  assert.doesNotMatch(t, /Approve a signing request|Nothing else is signed|never on anyone's own machine/);
  assert.doesNotMatch(t, /other EF (apps|tools)/i);
  assert.doesNotMatch(t, /\b(Dubldit|Opys|Wrangler|Kartka)\b/);
  assert.doesNotMatch(t, /eyal@eyalfilkovsky\.com/);
  // The README points at it with the same sentence.
  assert.match(read('README.md').replace(/\s+/g, ' '), /signed by Eyal Filkovsky with Microsoft Artifact Signing/);
});

test('the screens carry Public\u2019s corrections (R007 Job 5, R008 check section 2)', () => {
  const s = read('renderer/settings.js');
  const key =
    "EF Komanda keeps no copy of this key. If you lose both your password and this key, your pay, private notes and backups can't be opened.";
  assert.ok(read('renderer/lock.js').includes(key));
  assert.ok(read('renderer/extras2.js').includes(key));
  assert.ok(s.includes('Names, phone numbers, call times and the rest of your book are never sent to the map service.'));
  assert.ok(
    s.includes(
      'Komanda also checks for a new version in the background. You can turn that off in Settings, This computer. It sends an email only when you press Send. The Microsoft Store version is updated by the Store.'
    )
  );
  assert.ok(s.includes('can read the private part without the password or the recovery key.'));
  assert.ok(s.includes('A recovery key is made at setup. It is the only way back in if you lose your password.'));
  for (const f of renderer) {
    const t = read(f);
    assert.doesNotMatch(t, /Nothing else leaves this computer|never go anywhere|made once, at setup|can't reset a password/, f);
  }
  // The Store sentence is true: the Store copy does not run Komanda's own update check.
  assert.match(read('main.js'), /process\.windowsStore/);
});

test('the delete boxes\u2019 buttons read as the "Which boxes count" board has them (R008 Job 4; delete-box picture 09)', () => {
  const calls = (f) => read(f).replace(/\s+/g, ' ');
  // Delete people, projects or locations for good: "Delete for good", from a list and from a page.
  const people = calls('renderer/people.js');
  assert.match(
    people,
    /for good\?`, 'They are taken off every project and location\.[^`]*?', 'Delete for good', 'Cancel', \{ danger: true \}/
  );
  assert.match(people, /for good\?`, 'Everything inside goes too\.[^`]*?', 'Delete for good', 'Cancel', \{ danger: true \}/);
  assert.match(calls('renderer/places.js'), /'Delete this location\?', `[^`]*`, 'Delete for good', 'Cancel', \{ danger: true \}/);
  assert.match(calls('renderer/projects.js'), /'Delete this project\?', `[^`]*`, 'Delete for good', .{0,90}?'Cancel', \{ danger: true \}/);
  // Replace the book with a backup: "Replace".
  assert.match(calls('renderer/backups.js'), /'Replace what you have\?', `[^`]*`, 'Replace', 'Cancel', \{ danger: true \}/);
  // Reset all settings: "Reset settings".
  assert.match(calls('renderer/settings.js'), /'Reset all settings\?', '[^']*', 'Reset settings', 'Cancel', \{ danger: true \}/);
  // Every box that deletes a person, a project or a location says "for good" on its button:
  // a bare 'Delete' is left only on the My lists box, which removes suggestions.
  const bare = renderer.flatMap((f) =>
    [...calls(f).matchAll(/confirmBox\(.{0,400}?, 'Delete', 'Cancel', \{ danger: true \}/g)].map(() => f)
  );
  assert.deepEqual(bare, ['renderer/settings.js']);
  // Erase the whole book is not a Cancel-first box in Komanda: nothing is erased until the word
  // ERASE is typed, so Enter on an empty box erases nothing.
  const s = read('renderer/settings.js');
  assert.match(s, /askBox\('Erase everything', 'Type ERASE to remove every person, project and location', '', 'Erase everything'\)/);
  assert.match(s, /if \(w !== 'ERASE'\) return/);
  // The uninstall question is Windows' own Yes and No, and No is the default.
  assert.match(read('build/installer.nsh'), /MB_YESNO\|MB_ICONQUESTION\|MB_DEFBUTTON2/);
});

test('US spelling in every word a person can read (R008 Job 2; DEC-152 item 6)', () => {
  // British forms of words the app could use. "Customise columns" was the one found. "Dialogue"
  // and "theatre" are not on the list: "Dialogue editor" is the job's US name, and a theatre can
  // be a place's own name.
  const BRITISH =
    /\b(customis\w*|organis\w*|recognis\w*|colour\w*|favourite\w*|centre[ds]?|licence|cancelled|cancelling|labelled|travell\w*|grey\w*|catalogue|behaviour|analys(e|ed|ing)|whilst|programme|minimis\w*|maximis\w*|capitalis\w*|summaris\w*|authoris\w*|neighbour\w*|fulfil|learnt|spelt|emphasis(e|ed|ing)|finalis\w*|personalis\w*|prioritis\w*|synchronis\w*|normalis\w*|optimis\w*|realis(e|ed|ing)|specialis\w*|standardis\w*|categoris\w*)\b/i;
  // Not words on the screen: a field of an answer, an HTML attribute, and the words the settings
  // search also answers to, where "colour" helps someone who types it that way.
  const NOT_SHOWN = /^(cancelled|aria-labelledby)$|^theme colour dark light eyal$/;
  for (const f of SHIPPED)
    for (const s of readable(f)) {
      if (NOT_SHOWN.test(s.text.trim())) continue;
      assert.doesNotMatch(s.text, BRITISH, `${f}:${s.line} "${s.text.slice(0, 80)}"`);
    }
  assert.ok(read('renderer/people.js').includes("'Customize columns'"));
});
