// Desktop habits and little helpers: side bar, shortcuts, command palette, drag in, updates, what is new, report a problem.
const VERSION_NOTES = [
  'New in 1.8.1: Narrator reads each list as a table: the column headings, how the list is sorted, and each row.',
  'New in 1.8.1: Narrator reads each message, such as "Deleted.", and its Undo can be reached with the Tab key.',
  'New in 1.8.1: suggestions under a field close when a box opens, so they no longer cover the box\u2019s buttons.',
  'New in 1.8.1: setup says "Your backups go to the folder below." once it has picked one. After Finish, Home is on screen at once.',
  'New in 1.8.0: four looks. Pick Eyal\u2019s Theme, Light, Dark or Match Windows in Settings.',
  'New in 1.8.0: a new icon. A thin line across the top of the window and a badge on the mask mark show which EF app you are in.',
  'New in 1.8.0: sort by up to three columns. Press a heading for A to Z, again for Z to A, again to go back. Hold Shift to add a column. Dates start newest first.',
  'New in 1.8.0: the menu bar shows when you press Alt. Every shortcut works as before.',
  'New in 1.8.0: a click beside a box no longer closes it, so nothing you typed is lost. Esc, Cancel or Close closes it.',
  'New in 1.8.0: Calm animations is off at first. If Windows is set to reduce motion, Komanda follows it.',
  'New in 1.8.0: Report a problem saves one file with the app\u2019s version, your Windows version and Komanda\u2019s own log. You attach it to an email yourself.',
  'New in 1.8.0: one word for check boxes, "selected", the same in every EF app. Text links are no longer red.',
  'New in 1.8.0: Windows lists the app as "EF Komanda", and Installed apps shows the folder it is in.',
  'New in 1.8.0: uninstalling leaves no copy of the installer behind. Version 1.7.4 left one of about 216 MB.',
  'New in 1.8.0: answering No when uninstalling keeps your book and settings, and takes away the files the app made for itself.',
  'New in 1.8.0: Lock now asks for your password, also right after you make one in setup. Before, it could open the book again without it.',
  'New in 1.8.0: the splash shows only once it is drawn, so there is no empty box at the start.',
  'New in 1.8.0: setup says which backup folder it picked in your Documents, once it has picked it.',
  'New in 1.8.0: one message for each delete or archive, with Undo. Taking someone out of the archive has Undo too.',
  'New in 1.8.0: after Report a problem saves its file, it shows the support address each time, with Copy the address.',
  'New in 1.8.0: Make a password opens Settings, Password from every page. Suggestions under a field close when you change page.',
  'New in 1.8.0: dates show the weekday, month and day, and the year only when it is not this year.',
  'New in 1.7.2: Redo. Press Ctrl+Shift+Z, or the Redo button on the message after an undo, to put a change back.',
  'New in 1.7.2: every password box has an eye, so you can check a long password before pressing Enter.',
  'New in 1.7.2: drag a finished file straight out of Komanda onto your desktop or into an email. Settings, This computer, Recent files.',
  'New in 1.7.2: Windows tells you if a scheduled backup could not finish, instead of it going unnoticed.',
  'New in 1.7.2: easier to read and easier to use by keyboard. Dim text is lighter and the box you are typing in is clearly ringed.',
  'New in 1.7: Create Call Sheet and Create Credits are built in. Make a call sheet for any shoot day, save it as PDF or Word, and send it from the app.',
  'New in 1.7: Send to cast and crew from Komanda, with a copy to you. Set up My profile and signatures in Settings.',
  'New in 1.7: credits you can play, style and save as a picture, or send to an editor as a file.',
  'New in 1.6.1: Undo for deletes, merges, bulk changes and saves, even with no backup place. Press Ctrl+Z or the Undo link.',
  'New in 1.6.1: type shoot days in plain words, like "next fri to sun". A crew filled bar. Add shoot days to your calendar (.ics).',
  'New in 1.6.1: move your book to another folder. If an EF app cannot find the book, it asks you where it is, and never starts an empty one.',
  'New in 1.6.1: save everything to a folder, match columns when importing from Google or Outlook, recent searches, "?" help, and unsaved work comes back after a crash.',
  'Names are now First, MI and Last. Komanda can tell "Eyal Filkovsky" and "Eyal M Filkovsky" may be the same person.',
  'Tick boxes on People, Projects and Locations. Edit, archive, delete or export many at once. Undo brings archived ones back.',
  'A Job filter on the People list, with a search box.',
  'Import and export as CSV, Excel, PDF, contact cards, or print. Works for people, projects and locations.',
  'Possible doubles: tick all and merge, or merge two people yourself.',
  'A cleaner Jobs and pay tab. Pay shows on the Contact tab at a glance.',
  'Add a person to many projects and jobs at once. You can type a new job.',
  'The picture button works again.',
  'Quick add, starred people, saved views, Ctrl+K search for anything, and a keyboard shortcuts list (press ?).',
  'Zoom, full screen, a real menu bar, and Komanda remembers where you left its window.',
];
// One line for each key. Ctrl+S had two lines with two meanings; "?" is the key the Help menu
// writes as Shift+/, so both are given.
const SHORTCUTS = [
  ['Ctrl+S', 'Save the person or the location you are editing. On Create Call Sheet: save PDF. On Create Credits: save picture'],
  ['Ctrl+E', 'On Create Call Sheet: send by email'],
  ['Ctrl+P', 'On Create Call Sheet: save PDF'],
  ['Ctrl+N', 'Add a person'],
  ['Ctrl+F or /', 'Search this list'],
  ['Ctrl+K', 'Find anything'],
  ['Ctrl+Z', 'Undo the last change, such as a delete, an archive or an import'],
  ['Ctrl+Y or Ctrl+Shift+Z', 'Redo: put back what Undo took back'],
  ['Ctrl+B', 'Show or hide the side bar'],
  ['Ctrl + and Ctrl -', 'Zoom in and out'],
  ['Ctrl+0', 'Reset zoom'],
  ['F11', 'Full screen'],
  ['Ctrl+Shift+V', 'Paste without formatting'],
  ['Esc', 'Close a box'],
  ['? (Shift+/)', 'Show this list'],
  ['Alt+F, E, V, W, H', 'Open a menu'],
];
function shortcutsSheet() {
  modal(
    'Keyboard shortcuts',
    h(
      'div',
      {},
      h(
        'div',
        { class: 'keys' },
        SHORTCUTS.map(([k, t]) => h('div', { class: 'krow' }, h('kbd', {}, k), h('span', {}, t)))
      ),
      h('div', { class: 'btns' }, h('a', { class: 'lnk', onClick: () => closeTopModal() }, 'Close'))
    )
  );
}
// The Donate page, as design-specs\donate.md (Piece 3) says it, word for word. Three ways to give,
// each with its QR code from eyalf.com so a phone can take over. The codes are fixed at $5; the
// buttons carry the amount picked, and "Other" opens each page with no amount.
const DONATE_WAYS = [
  {
    id: 'paypal',
    name: 'PayPal',
    handle: '@filkove',
    line: 'Card or PayPal balance',
    qr: 'img/qr-paypal.png',
    plain: 'paypal.me/filkove',
    url: (a) => (a ? `https://paypal.me/filkove/${a}USD` : 'https://paypal.me/filkove'),
  },
  {
    id: 'venmo',
    name: 'Venmo',
    handle: '@EyalF',
    line: 'US accounts only',
    qr: 'img/qr-venmo.png',
    plain: 'venmo.com/u/EyalF',
    url: (a) => `https://venmo.com/?txn=pay&recipients=EyalF${a ? '&amount=' + a : ''}&note=${encodeURIComponent('EF Komanda')}`,
  },
  {
    id: 'cashapp',
    name: 'Cash App',
    handle: '$EyalF',
    line: 'US accounts only',
    qr: 'img/qr-cashapp.png',
    plain: 'cash.app/$EyalF',
    url: (a) => (a ? `https://cash.app/$EyalF/${a}` : 'https://cash.app/$EyalF'),
  },
];
const DONATE_AMOUNTS = [3, 5, 10, 0]; // 0 is "Other"
const donateLine = (pick) =>
  pick === 5
    ? 'Scan a code with your phone, or press a button to open it in your web browser.'
    : pick
      ? `The codes are for $5. To give $${pick}, press a button.`
      : 'The codes are for $5. For your own amount, press a button and type it there.';

function donateBox() {
  let pick = 5;
  const line = h('div', { class: 'hint dline' }, donateLine(pick));
  const chips = DONATE_AMOUNTS.map((v) =>
    h(
      'button',
      {
        class: 'c' + (pick === v ? ' on' : ''),
        type: 'button',
        'aria-pressed': String(pick === v),
        onClick: () => {
          pick = v;
          // The chips stay where they are, so the keyboard stays on the one just picked.
          chips.forEach((c, i) => {
            c.classList.toggle('on', DONATE_AMOUNTS[i] === v);
            c.setAttribute('aria-pressed', String(DONATE_AMOUNTS[i] === v));
          });
          line.textContent = donateLine(v);
        },
      },
      v ? '$' + v : 'Other'
    )
  );
  // The page stays open after a press, so a person can come back to it. If the web browser does
  // not open, a message gives the address and a way to copy it.
  const give = async (w) => {
    const r = await api('openUrl', w.url(pick));
    if (r && r.ok) return;
    // It answers a press on this page, so it shows at once, above the shade. It stays the 9
    // seconds of a message with a link, and "Copied." shows under it (tour-stops.md, last section).
    toast(`Komanda could not open your web browser. The address is ${w.plain}.`, 9000, {
      label: 'Copy address',
      keep: true,
      run: () => navigator.clipboard.writeText(w.plain).then(() => toast('Copied.')),
    });
  };
  const cards = h(
    'div',
    { class: 'dways' },
    DONATE_WAYS.map((w) =>
      h(
        'div',
        { class: 'dway' },
        h('b', {}, w.name),
        h('img', { src: w.qr, alt: `QR code for ${w.name}`, width: 128, height: 128 }),
        h('div', { class: 'hnd' }, w.handle),
        h('div', { class: 'hint' }, w.line),
        h('button', { class: 'ob2', type: 'button', onClick: () => give(w) }, `Give with ${w.name}`)
      )
    )
  );
  let close;
  close = modal(
    'Donate to EF Komanda',
    h(
      'div',
      { class: 'donate' },
      h(
        'p',
        { class: 'sub' },
        'EF Komanda is free. If it has saved you time on a shoot, you can give something back here. A donation unlocks nothing.'
      ),
      h('div', { class: 'hint dlab', id: 'donate-amount' }, 'Amount'),
      h('div', { class: 'chips', role: 'group', 'aria-labelledby': 'donate-amount' }, chips),
      line,
      cards,
      h(
        'div',
        { class: 'btns' },
        h(
          'span',
          { class: 'hint', style: { flex: '1' } },
          'PayPal, Venmo and Cash App handle the payment, so your card details do not pass through EF Komanda.'
        ),
        h('a', { class: 'lnk', onClick: () => close() }, 'Close')
      )
    ),
    { wide: true }
  );
  // The keyboard starts on $5. Every stop in the box is a button or a link, so Enter presses what
  // it is on and never closes the page.
  chips[1].focus();
  // Back from the web browser, Windows gives the window the keyboard but nothing in the page has
  // it, so Tab started again at $3 while $10 was picked (R010 finding 12). The keyboard goes back
  // to the picked amount.
  const box = chips[0].closest('.donate');
  const back = () => {
    if (!box.isConnected) return removeEventListener('focus', back);
    if (box.contains(document.activeElement)) return;
    chips[DONATE_AMOUNTS.indexOf(pick)].focus();
  };
  addEventListener('focus', back);
}

// Restart into the new version, after the usual question about changes that are not saved yet.
async function restartForUpdate() {
  if (K.guard && K.guard.dirty() && !(await leaveOk())) return;
  api('updateNow');
}
async function checkUpdatesBox() {
  const msg = h('div', { class: 'hint' }, 'Checking...');
  modal(
    'Check for updates',
    h('div', {}, msg, h('div', { class: 'btns' }, h('a', { class: 'lnk', onClick: () => closeTopModal() }, 'Close')))
  );
  const r = await api('updateCheck');
  if (!r || r.ok === false) {
    msg.textContent = (r && r.error) || 'Could not check.';
    return;
  }
  if (r.ready) {
    msg.replaceChildren(
      h('div', {}, `Version ${r.version} is downloaded and ready.`),
      h('div', { class: 'btns' }, h('button', { class: 'go', onClick: () => restartForUpdate() }, 'Restart and update'))
    );
    return;
  }
  if (r.found) {
    msg.textContent = `Version ${r.version} is available. It downloads in the background, and Komanda will ask before restarting.`;
    return;
  }
  msg.textContent = `You are on the newest version (${r.version}).`;
}

function whatsNew() {
  modal(
    'What is new',
    h(
      'div',
      {},
      h(
        'ul',
        { class: 'wn' },
        VERSION_NOTES.map((x) => h('li', {}, x))
      ),
      h('div', { class: 'btns' }, h('a', { class: 'lnk', onClick: () => closeTopModal() }, 'Close'))
    )
  );
}
// Report a problem, as design-specs\report-a-problem.md (Piece 4) says it, word for word. One box:
// it lists what goes in the file, saves the zip in Downloads, shows it in its folder and opens an
// email to EF Tools support. The keyboard starts on Cancel, and nothing is saved until the person
// presses the button.
const REPORT_TO = 'eftoolssupport@eyalfilkovsky.com';
async function reportProblem() {
  const info = await api('reportInfo');
  const err = h('div', { class: 'rperr', role: 'alert', hidden: true });
  const save = h('button', { class: 'go', type: 'button' }, 'Save file and write email');
  const next = h(
    'p',
    { class: 'rpline' },
    'Next, Komanda shows the file in its folder and opens a new email. Attach the file, say what happened, and send it.'
  );
  let cancel, close;
  const fail = (why) => {
    // What went wrong, and what to do. The button then tries again.
    const words =
      why === 'full'
        ? 'The file could not be saved, because the Downloads folder is full. Free some space, then try again.'
        : why === 'locked'
          ? 'The file could not be saved, because Windows did not let EF Komanda save in the Downloads folder. Check that the folder is not read-only, then try again.'
          : why === 'nofolder'
            ? 'The file could not be saved, because the Downloads folder could not be found. Check that the folder is there, then try again.'
            : 'The file could not be saved in the Downloads folder. Try again in a moment.';
    err.replaceChildren(h('span', { class: 'rpdot', 'aria-hidden': 'true' }), h('span', {}, words));
    err.hidden = false;
    next.hidden = true; // the error line takes the place of the "Next" line, as drawn
    save.textContent = 'Try again';
    save.disabled = false;
    save.focus();
  };
  save.addEventListener('click', async () => {
    save.disabled = true;
    save.textContent = 'Saving...';
    err.hidden = true;
    const r = await api('reportSave');
    if (!r || !r.ok) return fail(r && r.why);
    close();
    // Where to send it, every time (R011). Windows may answer the email with its own "pick an app"
    // box, or with nothing at all, and still say it opened; this box is what the person can count on.
    reportSent(r.name, !r.mailed);
  });
  close = modal(
    'Report a problem',
    h(
      'div',
      { class: 'rp' },
      h('p', { class: 'sub' }, 'EF Komanda saves one file for you to attach to an email to EF Tools support.'),
      h(
        'div',
        { class: 'rpbox' },
        h('div', { class: 'rplab' }, 'IN THE FILE'),
        h(
          'ul',
          {},
          h('li', {}, `EF Komanda version ${info.version}`),
          h('li', {}, `Windows version: ${info.windows}`),
          h(
            'li',
            {},
            'Komanda\u2019s own log of the last 14 days: what it did, and any errors. The log holds counts and kinds of errors only, such as "a backup could not be made: ENOSPC". No file names, paths, people\u2019s names or project names'
          )
        )
      ),
      h('p', { class: 'rpline' }, 'The file holds none of your book, contacts, file names or project names.'),
      next,
      err,
      h('div', { class: 'btns' }, save, (cancel = h('a', { class: 'lnk', onClick: () => close() }, 'Cancel')))
    )
  );
  cancel.focus();
}
// After the file is saved, always: where it is and who to send it to. With no email program it is the
// spec's "No email program opened" box. When Windows said an email opened, the same box says so in
// its title and first words, because Windows may only have shown its own "pick an app" box (R010).
function reportSent(name, noMail) {
  let copy, close;
  close = modal(
    noMail ? 'No email program opened' : 'Your report is saved',
    h(
      'div',
      { class: 'rp' },
      h('p', { class: 'sub' }, `The file is saved in your Downloads folder as ${name}.`),
      h(
        'p',
        { class: 'sub' },
        noMail
          ? `Send it from any email you use, to ${REPORT_TO}. Say what happened in the email.`
          : `Attach it to the email that opened. If no email opened, send it from any email you use, to ${REPORT_TO}. Say what happened in the email.`
      ),
      h(
        'div',
        { class: 'btns' },
        (copy = h('button', { class: 'ob2', type: 'button', onClick: () => copyText(REPORT_TO) }, 'Copy the address')),
        h('button', { class: 'ob2', type: 'button', onClick: () => api('reportShow', name) }, 'Show the file'),
        h('a', { class: 'lnk', onClick: () => close() }, 'Close')
      )
    )
  );
  copy.focus();
}
// ---- side bar ----
let slimUser = localStorage.getItem('side_slim');
function applySide() {
  const s = $('.side');
  if (!s) return;
  const slim = slimUser != null ? slimUser === '1' : innerWidth < 1100;
  s.classList.toggle('slim', slim);
  const b = $('.colb', s);
  if (b) {
    b.replaceChildren(
      SV(slim ? '<polyline points="9 6 15 12 9 18"/>' : '<polyline points="15 6 9 12 15 18"/>', 15),
      slim ? '' : ' Collapse menu'
    );
    b.title = slim ? 'Show the full menu (Ctrl+B)' : 'Make the menu narrow (Ctrl+B)';
  }
}
function toggleSide() {
  const s = $('.side');
  if (!s) return;
  slimUser = s.classList.contains('slim') ? '0' : '1';
  localStorage.setItem('side_slim', slimUser);
  applySide();
}
window.addEventListener('resize', debounce(applySide, 100));
// ---- look: density and calm motion ----
// Calm animations is off at first start (DEC-087, from 1.8.0), so only a person's own choice turns
// it on. Windows' reduce motion always wins: the box is then selected and locked, with the family
// line under it (reduce-motion-hint.md), and goes back to the person's choice when Windows lets go.
const REDUCE_MOTION_LINE = 'On, because Windows is set to reduce motion. You can change that in Windows Settings.';
const reduceMotionQuery = () => (window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
const reduceMotion = () => {
  const q = reduceMotionQuery();
  return !!(q && q.matches);
};
const calmOn = () => reduceMotion() || localStorage.getItem('calm') === '1';
function applyLook() {
  const d = localStorage.getItem('density') || 'comfortable';
  document.body.classList.remove('d-snug', 'd-comfortable', 'd-roomy');
  document.body.classList.add('d-' + d);
  document.body.classList.toggle('calm', calmOn());
}
const CALM_LABEL = 'Calm animations (turn off movement)';
function calmBox() {
  // The label is the brand sheet's (DEC-140 item 8). Only while Windows locks the box does it get a
  // short name, so a screen reader says "Calm animations, checked, unavailable" and then the hint
  // (reduce-motion-hint.md, section 5). The words on screen never change.
  const inp = h('input', { type: 'checkbox', 'aria-describedby': 'calm-hint' });
  const words = h('span', { class: 'calmw' }, CALM_LABEL);
  const hint = h('span', { class: 'rmhint', id: 'calm-hint' });
  const label = h('label', { class: 'cb calmbox', style: { marginTop: '10px' } }, inp, h('span', { class: 'calmtx' }, words, hint));
  const sync = () => {
    const rm = reduceMotion();
    inp.checked = rm || localStorage.getItem('calm') === '1';
    inp.disabled = rm;
    label.classList.toggle('locked', rm);
    if (rm) inp.setAttribute('aria-label', 'Calm animations');
    else inp.removeAttribute('aria-label');
    hint.textContent = rm ? REDUCE_MOTION_LINE : '';
    hint.hidden = !rm;
  };
  inp.addEventListener('change', () => {
    if (reduceMotion()) return sync();
    localStorage.setItem('calm', inp.checked ? '1' : '0');
    applyLook();
  });
  const q = reduceMotionQuery();
  if (q) {
    const follow = () => {
      if (!label.isConnected) return q.removeEventListener('change', follow);
      sync();
    };
    q.addEventListener('change', follow);
  }
  sync();
  return label;
}
document.addEventListener('DOMContentLoaded', () => {
  applyLook();
  // Windows' setting can change while Komanda is open; the look follows at once.
  const q = reduceMotionQuery();
  if (q) q.addEventListener('change', applyLook);
});
// ---- undo the last archive (Ctrl+Z) ----
const _toast = toast; // Only a toast that offers Undo makes Ctrl+Z do something. A "Redo", "Back up" or "Show" button is not an undo.
window.toast = function (msg, ms, action) {
  if (action && action.label === 'Undo') K.undo = { run: action.run, at: Date.now() };
  return _toast(msg, ms, action);
};
// ---- command palette ----
async function palette() {
  if ($('.palette')) return;
  const people = await api('peopleSimple');
  let close;
  const inp = h('input', { placeholder: 'Type to find a person, a page or a setting' });
  const list = h('div', { class: 'pml', style: { maxHeight: '340px' } });
  let items = [],
    idx = 0;
  const cmds = [
    ['Go to People', () => go('people')],
    ['Go to Projects', () => go('projects')],
    ['Go to Locations', () => go('places')],
    ['Go to Backups', () => go('backups')],
    ['Go to Settings', () => go('settings')],
    ['Create a call sheet', () => go('mkcs')],
    ['Create credits', () => go('mkcr')],
    ['Save the call sheet as PDF', () => pressOn('mkcs', 'Save PDF')],
    ['Send the call sheet by email', () => pressOn('mkcs', 'Send')],
    ['Save the credits picture', () => pressOn('mkcr', 'Save picture')],
    [
      'Settings: My profile',
      () => {
        K.stab = 'me';
        go('settings');
      },
    ],
    ['Add a person', () => go('person', 'new')],
    [
      'Quick add a person',
      () => {
        go('people').then(() => quickAdd(() => go('people')));
      },
    ],
    ['Find doubles', () => go('dupes')],
    ['Open a backup file', () => restoreFlow()],
    ['Lock now', () => lockNow(false)],
    ['Zoom in', () => api('zoomSet', 1.1)],
    ['Reset zoom', () => api('zoomSet', 1)],
    ['Show or hide the side bar', toggleSide],
    ['Keyboard shortcuts', shortcutsSheet],
    ['What is new', whatsNew],
    ['Report a problem', reportProblem],
    [
      'Settings: Look',
      () => {
        K.stab = 'look';
        go('settings');
      },
    ],
    [
      'Settings: This computer',
      () => {
        K.stab = 'pc';
        go('settings');
      },
    ],
    [
      'Settings: Password',
      () => {
        K.stab = 'pass';
        go('settings');
      },
    ],
    [
      'Settings: My lists',
      () => {
        K.stab = 'lists';
        go('settings');
      },
    ],
    // Single settings: the name shown, the tab of Settings it is on, and more words to find it by.
    // The box says it finds settings and knew none; "time" gave "Nothing found."
    ...[
      ['Setting: Look (colors, light or dark)', 'look', 'theme colour dark light eyal'],
      ['Setting: Time, 12-hour or 24-hour', 'look', 'clock am pm'],
      ['Setting: Text size', 'look', 'zoom font bigger smaller larger'],
      ['Setting: Row spacing', 'look', 'density snug comfortable roomy'],
      ['Setting: Calm animations', 'look', 'motion movement'],
      ['Setting: Always save my changes', 'look', 'autosave saving ask'],
      ['Setting: Save or load my settings, start over', 'look', 'reset export import file'],
      ['Setting: Updates', 'pc', 'update version new check'],
      ['Setting: Start Komanda when I sign in to Windows', 'pc', 'startup launch login'],
      ['Setting: Where my data lives', 'pc', 'folder file location book'],
      ['Setting: Backups, how often and where', 'backups', 'backup copy time timer'],
      ['Setting: Import and export', 'io', 'csv excel file bring in'],
      ['Setting: Maps', 'maps', 'map google address'],
    ].map(([name, tab, words]) => [
      name,
      () => {
        K.stab = tab;
        go('settings');
      },
      words,
    ]),
  ];
  const draw = () => {
    const t = inp.value.trim().toLowerCase();
    const pe = people
      .filter((p) => !t || (p.name + ' ' + p.email + ' ' + p.phone).toLowerCase().includes(t))
      .slice(0, t ? 8 : 0)
      .map((p) => ({ text: p.name, sub: 'Person', run: () => go('person', p.id) }));
    const cm = cmds
      .filter(([n, , words]) => !t || (n + ' ' + (words || '')).toLowerCase().includes(t))
      .slice(0, 9)
      .map(([n, r]) => ({ text: n, sub: '', run: r }));
    items = [...pe, ...cm];
    idx = Math.min(idx, Math.max(0, items.length - 1));
    list.replaceChildren(
      ...(items.length
        ? items.map((x, i) =>
            h(
              'div',
              {
                class: 'di' + (i === idx ? ' on' : ''),
                onClick: () => {
                  close();
                  x.run();
                },
              },
              x.text,
              x.sub ? h('span', { class: 'hint' }, '  ' + x.sub) : null
            )
          )
        : [h('div', { class: 'hint', style: { padding: '8px' } }, 'Nothing found.')])
    );
  };
  inp.addEventListener('input', () => {
    idx = 0;
    draw();
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      idx = (idx + 1) % items.length;
      draw();
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      idx = (idx - 1 + items.length) % items.length;
      draw();
      e.preventDefault();
    } else if (e.key === 'Enter' && items[idx]) {
      const x = items[idx];
      close();
      x.run();
    }
  });
  close = modal('Find anything', h('div', { class: 'palette' }, inp, list));
  draw();
  setTimeout(() => inp.focus(), 20);
}
// ---- Create screens: press a button by its words, shortcuts, and screen-reader labels ----
async function pressOn(page, label) {
  if (K.page !== page) await go(page);
  setTimeout(() => {
    const b = [...document.querySelectorAll('.page button')].find((x) => x.textContent.trim() === label);
    if (b) b.click();
    else toast('Pick a project first.');
  }, 400);
}
document.addEventListener(
  'keydown',
  (e) => {
    const c = e.ctrlKey || e.metaKey;
    if (!c || !$('.side') || $('.shade')) return;
    const k = e.key.toLowerCase();
    if (K.page === 'mkcs' && (k === 'p' || k === 's')) {
      e.preventDefault();
      pressOn('mkcs', 'Save PDF');
    } else if (K.page === 'mkcs' && k === 'e') {
      e.preventDefault();
      pressOn('mkcs', 'Send');
    } else if (K.page === 'mkcr' && k === 's') {
      e.preventDefault();
      pressOn('mkcr', 'Save picture');
    }
  },
  true
);
// Label anything new that has no accessible name. This used to re-query the whole document on
// every frame in which anything changed; during a big table render that is a full-document
// sweep per frame. Walk only what was actually added.
const SEL =
  'button:not([aria-label]),input:not([aria-label]):not([type=checkbox]):not([type=radio]),select:not([aria-label]),textarea:not([aria-label])';
const label = (el) => {
  const t =
    el.title ||
    el.placeholder ||
    (el.tagName === 'BUTTON' ? el.textContent.trim() : '') ||
    (el.closest('label') && el.closest('label').textContent.trim().slice(0, 60));
  if (!t) return;
  el.setAttribute('aria-label', t);
  if (el.tagName === 'BUTTON' && !el.title && el.textContent.trim().length <= 2) el.title = t;
};
new MutationObserver((muts) => {
  for (const m of muts)
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches && n.matches(SEL)) label(n);
      if (n.querySelectorAll) n.querySelectorAll(SEL).forEach(label);
    }
}).observe(document.body, { childList: true, subtree: true });
// ---- keyboard ----
document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName) || (e.target && e.target.isContentEditable);
  const c = e.ctrlKey || e.metaKey;
  if (!$('.side')) return;
  if ($('.shade')) return; // with a dialog open the keys belong to the dialog
  if (c && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!$('.shade')) palette();
  } else if (c && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    go('person', 'new');
  } else if (c && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    toggleSide();
  } else if (c && e.key.toLowerCase() === 'f') {
    const s = $('.page .top input');
    if (s) {
      e.preventDefault();
      s.focus();
      s.select();
    }
  } else if (c && e.shiftKey && e.key.toLowerCase() === 'z' && !typing && K.redo && Date.now() - K.redo.at < 60000) {
    e.preventDefault();
    const r = K.redo;
    K.redo = null;
    r.run();
  } else if (c && e.key.toLowerCase() === 'y' && !typing && K.redo && Date.now() - K.redo.at < 60000) {
    e.preventDefault();
    const r = K.redo;
    K.redo = null;
    r.run();
  } else if (c && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && K.undo && Date.now() - K.undo.at < 60000) {
    e.preventDefault();
    const u = K.undo;
    K.undo = null;
    u.run();
  } else if (!typing && !c && e.key === '/') {
    const s = $('.page .top input');
    if (s) {
      e.preventDefault();
      s.focus();
    }
  } else if (!typing && !c && e.key === '?') {
    e.preventDefault();
    shortcutsSheet();
  }
});
// ---- messages from the menu bar and from Windows ----
function updateBanner(v) {
  if ($('.updbar')) return;
  const m = $('.main');
  if (!m) return;
  const bar = h(
    'div',
    { class: 'updbar' },
    h('span', {}, `Version ${v} is ready.`),
    h('button', { class: 'go sm', onClick: () => restartForUpdate() }, 'Restart and update'),
    h('a', { onClick: () => bar.remove() }, 'Later')
  );
  m.prepend(bar);
}
async function afterStart() {
  const about = await api('about');
  if (localStorage.getItem('seen_ver') !== about.version) {
    if (localStorage.getItem('seen_ver')) whatsNew();
    localStorage.setItem('seen_ver', about.version);
  }
  const u = await api('updateInfo');
  if (u && u.ready) updateBanner(u.version);
  gentleNotes();
}
if (window.komanda && window.komanda.on)
  window.komanda.on(async (ch, a) => {
    if (ch === 'new-person') go('person', 'new');
    else if (ch === 'goto') {
      // Two menu items open a tab of Settings: My profile and signature, and Import / Export.
      const tab = { myprofile: 'me', io: 'io' }[a];
      if (tab) {
        K.stab = tab;
        go('settings');
      } else go(a);
    } else if (ch === 'find') {
      const s = $('.page .top input');
      if (s) {
        s.focus();
        s.select();
      }
    } else if (ch === 'undo') menuUndo(false);
    else if (ch === 'redo') menuUndo(true);
    else if (ch === 'toggle-side') toggleSide();
    else if (ch === 'palette') {
      if (!$('.shade')) palette();
    } else if (ch === 'shortcuts') shortcutsSheet();
    else if (ch === 'whatsnew') whatsNew();
    else if (ch === 'report') reportProblem();
    else if (ch === 'check-updates') checkUpdatesBox();
    else if (ch === 'about') go('settings', 'about');
    else if (ch === 'donate') donateBox();
    else if (ch === 'open-backup') restoreFlow(typeof a === 'string' ? a : undefined);
    else if (ch === 'update-ready') updateBanner(a);
    else if (ch === 'look') {
      // Another EF app changed the shared look: Komanda follows at once, with no message.
      if (['eyal', 'light', 'dark', 'windows'].includes(a)) {
        K.theme = a;
        applyTheme();
      }
    } else if (ch === 'wake') {
      if (['people', 'projects', 'places'].includes(K.page) && !(K.guard && K.guard.dirty()) && !$('.shade')) go(K.page);
    }
  });
// Edit menu, Undo and Redo. With the cursor in a text box it is the typing that is undone.
// Anywhere else it is the last big change to the book, for as long as the book still has it.
async function menuUndo(redo) {
  const el = document.activeElement;
  if (el && (/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable)) return void document.execCommand(redo ? 'redo' : 'undo');
  const mine = redo ? K.redo : K.undo;
  if (mine && Date.now() - mine.at < 60000) {
    if (redo) K.redo = null;
    else K.undo = null;
    return void mine.run();
  }
  const info = await window.komanda.call(redo ? 'redoInfo' : 'undoInfo');
  if (info && info.ok) return void (redo ? doRedo() : doUndo());
  toast(redo ? 'Nothing to redo.' : 'Nothing to undo.');
}
// ---- drag a file in ----
const IN_EXT = /\.(csv|xlsx|vcf|efcontacts|json|komanda)$/i;
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) {
    e.preventDefault();
    document.body.classList.add('dropping');
  }
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dropping');
});
window.addEventListener('drop', async (e) => {
  document.body.classList.remove('dropping');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  if (!IN_EXT.test(f.name))
    return toast('Komanda can read CSV, Excel, vCard, contacts files and backups. That file is a different kind.', 5000);
  const path = window.komanda.pathFor ? window.komanda.pathFor(f) : '';
  if (!path) return toast('Could not read that file. Try Import / Export instead.');
  if (/\.komanda$/i.test(f.name)) return restoreFlow(path);
  // A spreadsheet can be people, locations or projects. Its first row says which.
  if (/\.(csv|xlsx)$/i.test(f.name)) {
    const k = await api('importKind', path);
    if (k && k.ok && k.kind === 'locations') return csvImport('locations', () => go('places'), path);
    if (k && k.ok && k.kind === 'projects') return csvImport('projects', () => go('projects'), path);
  }
  await importFlow(() => go('people'), path);
});
// ---- tooltips are real titles; this just keeps the cursor honest on clickable things ----
