// First-run setup, unlock and forgot-password screens.
// The backup step picks a folder in Documents. When OneDrive backs up Documents, it sends
// the backups to the cloud on its own, so the step says so (DEC-125 item 10).
const BACKUP_ONEDRIVE_LINE = 'If OneDrive backs up your Documents folder, it uploads these backups too.';
const RK_WORDS =
  "EF Komanda keeps no copy of this key. If you lose both your password and this key, your pay, private notes and backups can't be opened.";
function strengthMeter() {
  const bar = h('i', { style: { width: '0%' } });
  const lab = h('div', { class: 'hint' }, ' ');
  return {
    el: h('div', {}, h('div', { class: 'meter' }, bar), lab),
    async set(pw) {
      const s = await api('strength', pw);
      const c = ['#c8412b', '#c8412b', '#e0a030', '#4fae6a'][s.score];
      bar.style.width = (pw ? 25 + s.score * 25 : 0) + '%';
      bar.style.background = c;
      lab.textContent = s.label || ' ';
      return s;
    },
  };
}
function setupFrame(step, names, pane) {
  return h(
    'div',
    { class: 'center' },
    h(
      'div',
      { class: 'setup' },
      h(
        'div',
        { class: 'steps' },
        h(
          'div',
          { class: 'brand' },
          h('img', { src: 'logo.png' }),
          h('div', {}, h('b', {}, 'EF Komanda'), h('small', {}, 'Your crew book'))
        ),
        names.map((n, i) =>
          h('div', { class: 's' + (i === step ? ' on' : i < step ? ' done' : '') }, h('i', {}, i < step ? '✓' : i + 1), n)
        )
      ),
      pane
    )
  );
}
const SETUP_STEPS = ['Password', 'Recovery key', 'Backups', 'Bring people in'];
function showSetup(step = 0, ctx = {}) {
  let pane;
  if (step === 0) {
    const p1 = h('input', { type: 'password', placeholder: 'Type a password', autocomplete: 'new-password', autofocus: true }),
      p2 = h('input', { type: 'password', placeholder: 'Type it again', autocomplete: 'new-password' });
    const m = strengthMeter();
    const e = h('div', { class: 'err' });
    p1.addEventListener('input', () => m.set(p1.value));
    const go = once(async () => {
      e.textContent = '';
      if (p1.value !== p2.value) {
        p2.classList.add('bad');
        e.textContent = 'The two passwords do not match.';
        return;
      }
      const r = await api('setupPassword', p1.value);
      if (!r.ok) {
        e.textContent = r.error;
        return;
      }
      showSetup(1, { rk: r.recoveryKey });
    });
    pane = h(
      'div',
      { class: 'pane' },
      h('div', { class: 'eye' }, 'Step 1 of 4'),
      h('h2', {}, 'Make a password'),
      h('p', { class: 'sub' }, 'This locks your private notes, pay and backups. Three or four words in a row works well.'),
      h('div', { class: 'f' }, h('label', {}, 'Password'), pwField(p1)),
      m.el,
      h('div', { class: 'f' }, h('label', {}, 'Password again'), pwField(p2)),
      e,
      h('div', { class: 'note' }, 'Nobody can reset this for you. No one else holds a key. The next step gives you a recovery key.'),
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'go', onClick: go }, 'Next'),
        h(
          'a',
          {
            class: 'lnk',
            onClick: async () => {
              if (
                await confirmBox(
                  'Skip the password?',
                  'Names, phones and emails still work. Pay, private notes and locked backups need a password. You can make one later in Settings.',
                  'Skip for now',
                  'Go back'
                )
              ) {
                await api('skipPassword');
                start();
              }
            },
          },
          'Skip for now'
        )
      ),
      // Someone with a backup and a new or emptied book should not have to set a password first.
      h(
        'div',
        { class: 'hint', style: { marginTop: '14px' } },
        'Had a book before? ',
        h('a', { onClick: () => restoreFlow() }, 'Open a backup file'),
        ' to bring it back.'
      )
    );
    p2.addEventListener('keydown', (ev) => ev.key === 'Enter' && go());
  } else if (step === 1) {
    const ck = h('input', { type: 'checkbox' });
    const go = h('button', { class: 'go', disabled: true, onClick: () => showSetup(2) }, 'Next');
    ck.onchange = () => (go.disabled = !ck.checked);
    pane = h(
      'div',
      { class: 'pane' },
      h('div', { class: 'eye' }, 'Step 2 of 4'),
      h('h2', {}, 'Save your recovery key'),
      h(
        'p',
        { class: 'sub' },
        'If you forget your password, this key gets you back in. Keep it somewhere safe, like a password manager or a printed page.'
      ),
      h('div', { class: 'rk' }, ctx.rk),
      h(
        'div',
        { class: 'btns', style: { marginTop: 0 } },
        h('button', { class: 'ob2', onClick: () => copyText(ctx.rk) }, 'Copy'),
        h('button', { class: 'ob2', onClick: () => printKey(ctx.rk) }, 'Print')
      ),
      h('div', { class: 'note', style: { marginTop: '12px' } }, RK_WORDS),
      h('label', { class: 'cb' }, ck, 'I saved my recovery key.'),
      h('div', { class: 'btns' }, go)
    );
  } else if (step === 2) {
    // What the page says follows what it did (R016). On the PC the folder took a moment to appear,
    // and meanwhile the page already said it had picked one, over an empty list.
    const MORE = 'You can change it, remove it, or add more, like a USB stick or a cloud folder such as OneDrive.';
    const say = h('span', {}, 'Picking a folder in your Documents…');
    const list = h('div', {});
    const draw = async () => {
      const o = await api('backupOverview', true);
      list.replaceChildren(
        ...(o.places.length
          ? o.places.map((p) => placeRow(p, draw, { compact: true }))
          : [h('div', { class: 'hint' }, 'No backup location yet.')])
      );
      return o;
    };
    pane = h(
      'div',
      { class: 'pane' },
      h('div', { class: 'eye' }, 'Step 3 of 4'),
      h('h2', {}, 'Pick a backup location'),
      h('p', { class: 'sub' }, 'Backups are locked files. ', say),
      h('div', { class: 'hint', style: { marginBottom: '8px' } }, BACKUP_ONEDRIVE_LINE),
      list,
      h(
        'button',
        {
          class: 'ob2',
          onClick: async () => {
            await need(await api('backupPlaceAdd'));
            const o = await draw();
            if (o.places.length && !say.textContent.startsWith('We picked')) say.textContent = 'Your backups go to the folder below. ' + MORE;
          },
        },
        '+ Add a backup location'
      ),
      h(
        'div',
        { class: 'btns' },
        h('button', { class: 'go', onClick: () => showSetup(3) }, 'Next'),
        h('a', { class: 'lnk', onClick: () => showSetup(3) }, 'Do this later')
      )
    );
    (async () => {
      const o0 = await api('backupOverview', true);
      let made = null;
      if (!o0.places.length && !ctx.noDefault) made = await api('backupPlaceDefault');
      const o = await draw();
      const ours = made && made.ok && !made.existed;
      say.textContent = !o.places.length
        ? made && !made.ok
          ? 'Komanda could not make a folder in your Documents. Add a backup location, or do this later.'
          : 'Add a backup location, like a folder, a USB stick or a cloud folder such as OneDrive.'
        : ours
          ? 'We picked a folder in your Documents. ' + MORE
          : 'Your backups go to the folder below. ' + MORE;
    })();
  } else {
    pane = h(
      'div',
      { class: 'pane' },
      h('div', { class: 'eye' }, 'Step 4 of 4'),
      h('h2', {}, 'Bring your people in'),
      h(
        'p',
        { class: 'sub' },
        'Pick a file with your contacts. It can be a CSV file, a vCard file, or a contacts file from another EF app. You can also do this later on the Backups page.'
      ),
      h(
        'button',
        {
          class: 'ob2',
          onClick: async () => {
            await importFlow();
          },
        },
        'Choose a file'
      ),
      h(
        'div',
        { class: 'hint', style: { marginTop: '8px' } },
        'Komanda cannot find the old data of the other EF apps by itself. Export a contacts file from there, then pick it here.'
      ),
      h(
        'div',
        { class: 'btns' },
        h(
          'button',
          { class: 'go', onClick: () => finishSetup() },
          'Finish'
        ),
        h('a', { class: 'lnk', onClick: () => finishSetup() }, 'Start with an empty book')
      )
    );
  }
  mount(setupFrame(step, SETUP_STEPS, pane));
}
// The end of setup (R016): the person lands on Home, drawn, with the keyboard in it, not on an
// empty main area or back on the page setup was started from. A book that has a password is never
// marked "skipped": that let Lock now show the shell without asking for the password.
async function finishSetup() {
  const st = await api('status').catch(() => ({}));
  if (!st.hasPassword) await api('skipPassword').catch(() => {});
  K.page = 'home';
  K.focusMain = true;
  await start();
}
function printKey(rk) {
  api(
    'printHtml',
    `<html><body style="font:16px Arial,sans-serif;padding:30px"><h2>EF Komanda recovery key</h2><p style="font:22px 'Courier New',monospace;letter-spacing:1px;word-break:break-all">${rk}</p><p>${RK_WORDS}</p><p>Keep this page somewhere safe.</p></body></html>`,
    'Print recovery key'
  );
}
function showUnlock() {
  const pw = h('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password', autofocus: true });
  const e = h('div', { class: 'err' });
  const rem = h(
    'select',
    {},
    [
      ['session', 'Until I close Komanda'],
      ['7', 'For 7 days'],
      ['30', 'For 30 days'],
      ['forever', 'Until I lock it myself'],
      ['none', 'No, ask every time'],
    ].map(([v, t]) => h('option', { value: v }, t))
  );
  const go = once(async () => {
    e.textContent = '';
    const r = await api('unlock', pw.value, { days: rem.value });
    if (!r.ok) {
      pw.classList.add('bad');
      e.textContent = r.error;
      return;
    }
    start();
  });
  pw.addEventListener('keydown', (ev) => ev.key === 'Enter' && go());
  mount(
    h(
      'div',
      { class: 'center' },
      h(
        'div',
        { class: 'unlock' },
        h('img', { src: 'logo.png' }),
        h('h2', {}, 'Welcome back'),
        h('p', { class: 'sub' }, 'Type your password to open EF Komanda.'),
        h('div', { class: 'f' }, pwField(pw)),
        e,
        h('div', { class: 'f' }, h('label', {}, 'Stay signed in?'), rem),
        h(
          'div',
          { class: 'btns' },
          h('button', { class: 'go', onClick: go }, 'Open'),
          h('a', { class: 'lnk', onClick: showForgot }, 'Forgot my password'),
          h('span', { class: 'sp' }),
          h(
            'a',
            {
              class: 'lnk',
              onClick: async () => {
                await api('skipPassword');
                start();
              },
            },
            'Open without it'
          )
        ),
        h(
          'div',
          { class: 'hint', style: { marginTop: '10px' } },
          'Without the password you can see names, phones and emails. Pay and private notes stay hidden.'
        )
      )
    )
  );
}
function showForgot() {
  const k = h('input', { placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX' });
  const p1 = h('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password' });
  const m = strengthMeter();
  const e = h('div', { class: 'err' });
  p1.addEventListener('input', () => m.set(p1.value));
  mount(
    h(
      'div',
      { class: 'center' },
      h(
        'div',
        { class: 'unlock', style: { width: 'min(520px,100%)' } },
        h('h2', {}, 'Use your recovery key'),
        h('p', { class: 'sub' }, 'Type the key you saved, then pick a new password.'),
        h('div', { class: 'f' }, h('label', {}, 'Recovery key'), k),
        h('div', { class: 'f' }, h('label', {}, 'New password'), pwField(p1)),
        m.el,
        e,
        h('div', { class: 'note' }, RK_WORDS),
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                const r = await api('recover', k.value, p1.value);
                if (!r.ok) {
                  e.textContent = r.error;
                  return;
                }
                await need(r);
                showNewKey(r.recoveryKey);
              },
            },
            'Open'
          ),
          h('a', { class: 'lnk', onClick: showUnlock }, 'Back')
        )
      )
    )
  );
}
function showNewKey(rk) {
  mount(
    h(
      'div',
      { class: 'center' },
      h(
        'div',
        { class: 'unlock', style: { width: 'min(520px,100%)' } },
        h('h2', {}, 'Here is your new key'),
        h('p', { class: 'sub' }, 'Your old key no longer works. Save this one.'),
        h('div', { class: 'rk' }, rk),
        h(
          'div',
          { class: 'btns', style: { marginTop: 0 } },
          h('button', { class: 'ob2', onClick: () => copyText(rk) }, 'Copy'),
          h('button', { class: 'ob2', onClick: () => printKey(rk) }, 'Print')
        ),
        h('div', { class: 'btns' }, h('button', { class: 'go', onClick: start }, 'I saved it'))
      )
    )
  );
}
