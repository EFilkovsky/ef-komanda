// 1.7: My profile, signatures, a small rich-text editor, and the "Send call sheet" dialog.
const FONTS_RT = ['Inter', 'Georgia', 'Arial', 'Verdana', 'Times New Roman', 'Courier New', 'Trebuchet MS'];
const SIZES_RT = [
  ['1', 'Small'],
  ['3', 'Normal'],
  ['4', 'Large'],
  ['5', 'Larger'],
  ['6', 'Big'],
];
const RT_COLORS = ['#c8412b', '#1b4f9c', '#1f7a3d', '#7a7a7a'];
const escH = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Rich text editor: font, size, B I U S, color, align, bullets, numbers, indent, link, clear, undo, redo.
// Anything pasted in here is stored and later written back with innerHTML, and whatever runs in
// the renderer can reach every action on window.komanda. Drop scripts and inline handlers.
// Only what the editor itself produces is kept: an allow-list of tags, attributes and style
// properties. It is parsed in an inert document, so nothing loads or runs while being checked.
const RT_TAGS = new Set([
  'A',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'DEL',
  'FONT',
  'SPAN',
  'DIV',
  'P',
  'BR',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'IMG',
  'H1',
  'H2',
  'H3',
  'H4',
  'SUB',
  'SUP',
  'SMALL',
  'BIG',
  'CENTER',
  'HR',
  'PRE',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TD',
  'TH',
]);
// These go with everything inside them. Any other unknown tag is unwrapped: its words stay.
const RT_DROP = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'FRAME',
  'FRAMESET',
  'OBJECT',
  'EMBED',
  'LINK',
  'META',
  'BASE',
  'TITLE',
  'HEAD',
  'SVG',
  'MATH',
  'TEMPLATE',
  'NOSCRIPT',
  'AUDIO',
  'VIDEO',
  'SOURCE',
  'TRACK',
  'CANVAS',
  'INPUT',
  'BUTTON',
  'SELECT',
  'TEXTAREA',
  'OPTION',
  'APPLET',
  'MAP',
  'AREA',
  'PORTAL',
]);
const RT_ATTR = {
  A: ['href'],
  IMG: ['src', 'alt', 'width', 'height'],
  FONT: ['face', 'size', 'color'],
  TD: ['colspan', 'rowspan'],
  TH: ['colspan', 'rowspan'],
};
const RT_STYLE =
  /^(color|background-color|font-(family|size|weight|style)|text-(align|indent|decoration(-line|-style|-color|-thickness)?)|margin-(top|right|bottom|left)|padding-(top|right|bottom|left)|(max-)?width|height|line-height|vertical-align|white-space|list-style-type|display|border-(top|right|bottom|left)-(width|style|color)|border-collapse)$/;
function cleanHtml(dirty) {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + String(dirty || ''), 'text/html');
  const walk = (node) => {
    for (const c of [...node.childNodes]) if (c.nodeType === 8) c.remove(); // comments
    for (const el of [...node.children]) {
      const tag = el.tagName.toUpperCase();
      if (RT_DROP.has(tag)) {
        el.remove();
        continue;
      }
      walk(el);
      if (!RT_TAGS.has(tag)) {
        el.replaceWith(...el.childNodes);
        continue;
      }
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase();
        const v = a.value.trim();
        const ok = n === 'style' || n === 'align' || n === 'dir' || (n === 'class' && v === 'sigpic') || (RT_ATTR[tag] || []).includes(n);
        if (!ok) {
          el.removeAttribute(a.name);
          continue;
        }
        if (n === 'href' && !/^(https?:\/\/|mailto:)/i.test(v)) el.removeAttribute(a.name);
        if (n === 'src' && !/^(data:image\/(png|jpe?g|gif);base64,|https:\/\/)/i.test(v)) el.removeAttribute(a.name);
      }
      if (el.hasAttribute('style')) {
        for (const p of [...el.style])
          if (!RT_STYLE.test(p) || /url\(|expression|@import|javascript:/i.test(el.style.getPropertyValue(p))) el.style.removeProperty(p);
        if (!el.getAttribute('style')) el.removeAttribute('style');
      }
      if (tag === 'IMG' && !el.hasAttribute('src')) el.remove();
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
function richEditor({ html, onChange, height = 260, dark = false }) {
  const area = h('div', { class: 'rt-area' + (dark ? ' dark' : ''), contenteditable: 'true', style: { minHeight: height + 'px' } });
  area.innerHTML = cleanHtml(html);
  area.addEventListener('paste', (e) => {
    const t = e.clipboardData && e.clipboardData.getData('text/html');
    if (!t) return; // plain text paste needs no help
    e.preventDefault();
    document.execCommand('insertHTML', false, cleanHtml(t));
  });
  const fire = () => onChange && onChange(cleanHtml(area.innerHTML));
  const cmd = (c, v) => {
    area.focus();
    document.execCommand(c, false, v);
    fire();
  };
  const b = (label, title, fn, style) =>
    h('button', { class: 'rt-b', type: 'button', title, style, onMouseDown: (e) => e.preventDefault(), onClick: fn }, label);
  const sel = (opts, title, fn) => {
    const s = h(
      'select',
      {
        class: 'rt-s',
        title,
        onMouseDown: () => {},
        onChange: (e) => {
          fn(e.target.value);
          e.target.selectedIndex = 0;
        },
      },
      h('option', { value: '' }, title),
      ...opts.map(([v, t]) => h('option', { value: v }, t))
    );
    return s;
  };
  const bar = h(
    'div',
    { class: 'rt-bar' },
    sel(
      FONTS_RT.map((f) => [f, f]),
      'Font',
      (v) => v && cmd('fontName', v)
    ),
    sel(SIZES_RT, 'Size', (v) => v && cmd('fontSize', v)),
    b('B', 'Bold', () => cmd('bold'), { fontWeight: 700 }),
    b('I', 'Italic', () => cmd('italic'), { fontStyle: 'italic' }),
    b('U', 'Underline', () => cmd('underline'), { textDecoration: 'underline' }),
    b('S', 'Strikethrough', () => cmd('strikeThrough'), { textDecoration: 'line-through' }),
    ...RT_COLORS.map((c) =>
      h('i', {
        class: 'rt-c',
        title: 'Text color',
        style: { background: c },
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => cmd('foreColor', c),
      })
    ),
    b('Left', 'Align left', () => cmd('justifyLeft')),
    b('Center', 'Center', () => cmd('justifyCenter')),
    b('Right', 'Align right', () => cmd('justifyRight')),
    b('Justify', 'Justify', () => cmd('justifyFull')),
    b('Bullets', 'Bulleted list', () => cmd('insertUnorderedList')),
    b('Numbers', 'Numbered list', () => cmd('insertOrderedList')),
    b('Indent', 'Indent', () => cmd('indent')),
    b('Outdent', 'Outdent', () => cmd('outdent')),
    b('Link', 'Add a link', () => {
      const sl = getSelection();
      const rg = sl.rangeCount ? sl.getRangeAt(0).cloneRange() : null;
      askBox('Add a link', 'Web address', 'https://').then((u) => {
        if (u && /^https?:\/\//i.test(u)) {
          if (rg) {
            sl.removeAllRanges();
            sl.addRange(rg);
          }
          cmd('createLink', u);
        }
      });
    }),
    b('Clear', 'Remove formatting', () => cmd('removeFormat')),
    b('Undo', 'Undo', () => cmd('undo')),
    b('Redo', 'Redo', () => cmd('redo'))
  );
  area.addEventListener('input', fire);
  return {
    el: h('div', { class: 'rt' }, bar, area),
    area,
    get html() {
      return cleanHtml(area.innerHTML);
    },
    set html(v) {
      area.innerHTML = cleanHtml(v);
    },
  };
}
// Shrink a picture so the email stays small.
function shrinkImage(file, max = 600) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => rej(new Error('That file is not a picture.'));
      im.onload = () => {
        const k = Math.min(1, max / im.width);
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * k);
        c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        res({ url: c.toDataURL(/png/i.test(file.type) ? 'image/png' : 'image/jpeg', 0.88), w: c.width, h: c.height });
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
const sigName = (p) => [p.first, p.mi, p.last].filter(Boolean).join(' ');
const defaultSigHtml = (p) =>
  `Thank you,<br><b>${escH(sigName(p) || 'Your name')}</b>` +
  ([p.title, p.company].filter(Boolean).length ? `<br>${escH([p.title, p.company].filter(Boolean).join(' \u00b7 '))}` : '') +
  ([p.phone, p.email].filter(Boolean).length ? `<br>${escH([p.phone, p.email].filter(Boolean).join(' \u00b7 '))}` : '');
const newSig = (p, name = 'My signature') => ({ id: Math.random().toString(36).slice(2, 8), name, html: defaultSigHtml(p) });

async function profileTab(sec) {
  const P = await api('profileGet');
  let t;
  let pend = {};
  // One queue for every kind of change on this tab. They used to share a timer but not a
  // pending list, so a change made within 300 ms of another could cancel or replace it.
  const flush = () => {
    const o = pend;
    pend = {};
    if (Object.keys(o).length) api('profileSave', o);
  };
  const queue = (patch) => {
    for (const [k, v] of Object.entries(patch)) pend[k] = k === 'smtp' ? { ...(pend.smtp || {}), ...v } : v;
    clearTimeout(t);
    t = setTimeout(flush, 300);
  };
  const save = (patch) => {
    Object.assign(P, patch);
    queue(patch);
  };
  if (!P.sigs.length) {
    const s = newSig(P);
    P.sigs = [s];
    P.sigId = s.id;
    api('profileSave', { sigs: P.sigs, sigId: P.sigId });
  }
  const fld = (label, k, w, ph) =>
    h(
      'label',
      { class: 'pf', style: { width: w || '100%' } },
      h('span', { class: 'hint' }, label),
      h('input', { value: P[k] || '', placeholder: ph || '', onInput: (e) => save({ [k]: e.target.value }) })
    );
  const about = sec(
    'About me',
    'Komanda uses this when you send call sheets. It stays on this computer.',
    h('div', { class: 'pfrow' }, fld('First name', 'first', '36%'), fld('MI', 'mi', '12%'), fld('Last name', 'last', '40%')),
    h('div', { class: 'pfrow' }, fld('Job title', 'title', '48%'), fld('Company', 'company', '48%')),
    h('div', { class: 'pfrow' }, fld('My email', 'email', '48%'), fld('My phone', 'phone', '48%')),
    h('div', { class: 'pfrow' }, fld('Website', 'website', '48%'))
  );
  const tick = (label, k, locked, note) =>
    h(
      'label',
      { class: 'cb', style: { display: 'block', margin: '6px 0' } },
      h('input', {
        type: 'checkbox',
        checked: locked ? true : P[k] ? true : null,
        disabled: locked ? true : null,
        onChange: (e) => save({ [k]: e.target.checked }),
      }),
      ' ',
      locked ? h('b', {}, label) : label,
      note ? h('span', { class: 'hint' }, ' ' + note) : null
    );
  const when = sec(
    'When I send',
    'These are the starting choices. You can change them each time.',
    tick('Always send a copy to me', 'copyMe', true, '(always on, so you keep a record)'),
    tick('Hide names from each other (BCC)', 'bcc'),
    tick('Attach the PDF', 'attachPdf'),
    tick('Attach the Word file', 'attachDoc'),
    tick('Add my signature to the bottom', 'addSig')
  );
  // signatures
  const sigBox = h('div', {});
  let ed;
  const cur = () => P.sigs.find((s) => s.id === P.sigId) || P.sigs[0];
  const persistSigs = () => queue({ sigs: P.sigs, sigId: P.sigId });
  const file = h('input', {
    type: 'file',
    accept: 'image/png,image/jpeg',
    style: { display: 'none' },
    onChange: async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (!/^image\/(png|jpeg)$/.test(f.type)) return toast('Please pick a PNG or JPG picture.');
      try {
        const im = await shrinkImage(f);
        ed.area.querySelectorAll('img.sigpic').forEach((x) => x.remove());
        const img = document.createElement('img');
        img.className = 'sigpic';
        img.src = im.url;
        img.style.maxWidth = '220px';
        img.style.display = 'block';
        img.style.marginTop = '6px';
        ed.area.append(img);
        cur().html = cleanHtml(ed.area.innerHTML);
        persistSigs();
        toast('Picture added.');
      } catch (err) {
        toast(err.message || 'Could not use that picture.');
      }
    },
  });
  function drawSig() {
    const s = cur();
    const chips = h(
      'div',
      { class: 'chips' },
      ...P.sigs.map((x) =>
        h(
          'button',
          {
            class: 'c' + (x.id === s.id ? ' on' : ''),
            onClick: () => {
              P.sigId = x.id;
              persistSigs();
              drawSig();
            },
          },
          x.name
        )
      ),
      h(
        'button',
        {
          class: 'c',
          onClick: () => {
            const n = newSig(P, 'Signature ' + (P.sigs.length + 1));
            P.sigs.push(n);
            P.sigId = n.id;
            persistSigs();
            drawSig();
          },
        },
        '+ New signature'
      )
    );
    ed = richEditor({
      html: s.html,
      height: 150,
      onChange: (v) => {
        s.html = v;
        persistSigs();
      },
    });
    ed.area.classList.add('sigarea');
    const nm = h('input', {
      value: s.name,
      style: { width: '200px' },
      onInput: (e) => {
        s.name = e.target.value || 'Signature';
        persistSigs();
        chips.querySelector('.on').textContent = s.name;
      },
    });
    sigBox.replaceChildren(
      chips,
      h(
        'div',
        { style: { margin: '8px 0' } },
        h('span', { class: 'hint' }, 'Name of this signature '),
        nm,
        P.sigs.length > 1
          ? h(
              'button',
              {
                class: 'ob2 sm',
                style: { marginLeft: '8px' },
                onClick: () => {
                  P.sigs = P.sigs.filter((x) => x.id !== s.id);
                  P.sigId = P.sigs[0].id;
                  persistSigs();
                  drawSig();
                },
              },
              'Delete this one'
            )
          : null
      ),
      ed.el,
      h(
        'div',
        { class: 'btns', style: { marginTop: '10px' } },
        h('button', { class: 'go', onClick: () => file.click() }, 'Upload signature picture'),
        h(
          'button',
          {
            class: 'ob2',
            onClick: () => {
              ed.area.querySelectorAll('img').forEach((x) => x.remove());
              s.html = cleanHtml(ed.area.innerHTML);
              persistSigs();
            },
          },
          'Remove picture'
        )
      ),
      h(
        'div',
        { class: 'hint', style: { marginTop: '8px' } },
        'Pictures can be PNG or JPG. A white or clear background works best. Komanda shrinks it so the email stays small.'
      )
    );
  }
  drawSig();
  const signature = sec(
    'My signature',
    'Type it, or add a picture of your handwritten signature. Save a few and pick one when you send.',
    sigBox,
    file
  );
  // sending
  const S = P.smtp;
  const sm = (patch) => {
    Object.assign(S, patch);
    queue({ smtp: patch });
  };
  const provider = h(
    'select',
    {
      onChange: (e) => {
        sm({ provider: e.target.value });
        other.style.display = e.target.value === 'other' ? 'flex' : 'none';
        hintP.replaceChildren(...provHint());
      },
    },
    [
      ['gmail', 'Gmail'],
      ['outlook', 'Outlook.com or Hotmail'],
      ['m365', 'Microsoft 365 (work or school)'],
      ['other', 'Another email'],
    ].map(([v, tx]) => h('option', { value: v, selected: S.provider === v ? true : null }, tx))
  );
  const pass = h('input', {
    type: 'password',
    autocomplete: 'current-password',
    placeholder: S.hasPass ? 'Saved. Type here to change it.' : 'App password',
    onChange: (e) => {
      if (e.target.value) {
        sm({ pass: e.target.value });
        S.hasPass = true;
        toast(S.canSave ? 'Saved on this computer.' : 'Used for this session only.');
      }
    },
  });
  const other = h(
    'div',
    { style: { display: S.provider === 'other' ? 'flex' : 'none', gap: '8px', margin: '8px 0' } },
    h('input', {
      value: S.host || '',
      placeholder: 'Mail server, like smtp.example.com',
      style: { width: '260px' },
      onInput: (e) => sm({ host: e.target.value }),
    }),
    h('input', { value: S.port || 587, style: { width: '70px' }, onInput: (e) => sm({ port: Number(e.target.value) || 587 }) })
  );
  const provHint = () =>
    S.provider === 'gmail'
      ? [
          h('span', {}, 'Gmail needs an app password, not your normal one. Turn on 2-step sign-in, then make one '),
          link('https://myaccount.google.com/apppasswords', 'here'),
          h('span', {}, '.'),
        ]
      : S.provider === 'other'
        ? [h('span', {}, 'Ask your email company for the mail server (SMTP) name and port.')]
        : [h('span', {}, 'Some Microsoft accounts turn this off. If the test fails, use "Open my email app" when you send.')];
  const hintP = h('div', { class: 'hint', style: { margin: '6px 0' } }, ...provHint());
  const res = h('div', { class: 'hint', style: { marginTop: '6px' } });
  const test = h(
    'button',
    {
      class: 'ob2',
      onClick: async () => {
        res.textContent = 'Sending a test to your email...';
        const r = await api('mailTest', { ...S, user: S.user || P.email, pass: pass.value || undefined }, P.email);
        res.textContent = r.ok ? 'It worked. Check your inbox.' : r.error;
        res.style.color = r.ok ? '#6fcf97' : '#ee6a52';
      },
    },
    'Send me a test'
  );
  const sendbox = sec(
    'Send from my own email',
    'Optional. Komanda signs in to your email with an app password and sends for you. Your email goes through your own email company and nowhere else.',
    h(
      'div',
      { class: 'pfrow' },
      h('label', { class: 'pf', style: { width: '48%' } }, h('span', { class: 'hint' }, 'Email company'), provider),
      h(
        'label',
        { class: 'pf', style: { width: '48%' } },
        h('span', { class: 'hint' }, 'Sign-in email (if not the same as My email)'),
        h('input', { value: S.user || '', placeholder: P.email || '', onInput: (e) => sm({ user: e.target.value }) })
      )
    ),
    other,
    h('label', { class: 'pf' }, h('span', { class: 'hint' }, 'App password'), pwField(pass, { width: '260px' })),
    hintP,
    h(
      'div',
      { class: 'btns', style: { marginTop: '8px' } },
      test,
      S.hasPass
        ? h(
            'button',
            {
              class: 'ob2 danger',
              onClick: async () => {
                if (
                  !(await confirmBox(
                    'Disconnect your email?',
                    'Komanda forgets the app password and the server details. Call sheets can still be sent by opening your own email app.',
                    'Disconnect',
                    'Keep it',
                    { danger: true }
                  ))
                )
                  return;
                await api('profileSave', { smtp: { clearPass: true, pass: '', provider: '', user: '', host: '', port: '' } });
                toast('Email disconnected.');
                go('settings', 'me');
              },
            },
            'Disconnect this email'
          )
        : null
    ),
    res,
    S.canSave
      ? null
      : h('div', { class: 'hint' }, 'This computer cannot keep passwords safely, so Komanda will not save it. Type it each time.')
  );
  const parts = [
    ['About me', about],
    ['When I send', when],
    ['My signature', signature],
    ['Send from my own email', sendbox],
  ];
  const pane = h('div', { class: 'pfpane' });
  const bar = h('div', { class: 'pfsub' });
  const pick = (i) => {
    K.pfsub = i;
    [...bar.children].forEach((b, j) => b.classList.toggle('on', j === i));
    pane.replaceChildren(parts[i][1]);
  };
  parts.forEach(([t], i) => bar.append(h('button', { class: 'c', onClick: () => pick(i) }, t)));
  pick(K.pfsub || 0);
  return [bar, pane];
}

// ---- Send call sheet dialog ----
async function sendDialog({ proj, date, data, opts, dayLabel }) {
  const P = await api('profileGet');
  const rec = await api('mailRecipients', proj.id, date, data);
  const sig = () => P.sigs.find((s) => s.id === P.sigId) || P.sigs[0] || { html: defaultSigHtml(P) };
  const S = {
    to: new Set(rec.filter((r) => r.email).map((r) => r.name + '|' + r.kind)),
    filter: 'all',
    q: '',
    bcc: P.bcc !== false,
    pdf: P.attachPdf !== false,
    doc: !!P.attachDoc,
    addSig: P.addSig !== false,
    how: P.smtp && P.smtp.hasPass ? 'direct' : 'app',
    subject: `Call sheet: ${proj.name}, ${dayLabel}`,
    body: `<div>Hi everyone,</div><div><br></div><div>Here is the call sheet for ${escH(dayLabel)}. Please read it and write back if anything looks wrong.</div><div><br></div>`,
  };
  const key = (r) => r.name + '|' + r.kind;
  const shown = () =>
    rec.filter(
      (r) =>
        (S.filter === 'all' || S.filter === 'pick' || r.kind === S.filter) &&
        (!S.q || (r.name + ' ' + r.job + ' ' + r.email).toLowerCase().includes(S.q.toLowerCase()))
    );
  const list = h('div', { class: 'sd-list' });
  const count = h('div', { class: 'hint' });
  const chips = h('div', { class: 'chips' });
  const drawList = () => {
    const rows = shown();
    const withMail = rows.filter((r) => r.email);
    list.replaceChildren(
      ...(rows.length
        ? rows.map((r) =>
            h(
              'label',
              { class: 'sd-row' + (r.email ? '' : ' no') },
              h('input', {
                type: 'checkbox',
                disabled: r.email ? null : true,
                checked: r.email && S.to.has(key(r)) ? true : null,
                onChange: (e) => {
                  e.target.checked ? S.to.add(key(r)) : S.to.delete(key(r));
                  upd();
                },
              }),
              h('div', {}, h('b', {}, r.name), h('div', { class: 'hint' }, r.job + ' \u00b7 ' + (r.email || 'No email, add one in People')))
            )
          )
        : [
            h(
              'div',
              { class: 'hint', style: { padding: '14px' } },
              rec.length ? 'No one matches.' : 'Add cast and crew to this call sheet first.'
            ),
          ])
    );
    upd();
    allBox.checked = withMail.length > 0 && withMail.every((r) => S.to.has(key(r)));
  };
  const picked = () => rec.filter((r) => r.email && S.to.has(key(r)));
  const upd = () => {
    count.textContent =
      `${picked().length} of ${rec.filter((r) => r.email).length} with an email will get it` +
      (rec.some((r) => !r.email) ? `, ${rec.filter((r) => !r.email).length} have no email` : '');
    sendBtn.disabled = !picked().length || null;
  };
  const drawChips = () =>
    chips.replaceChildren(
      ...[
        ['all', 'Everyone'],
        ['cast', 'Cast'],
        ['crew', 'Crew'],
        ['pick', 'Pick people'],
      ].map(([k, t]) =>
        h(
          'button',
          {
            class: 'c' + (S.filter === k ? ' on' : ''),
            onClick: () => {
              S.filter = k;
              if (k === 'cast' || k === 'crew') {
                S.to = new Set(rec.filter((r) => r.email && r.kind === k).map(key));
              }
              if (k === 'all') S.to = new Set(rec.filter((r) => r.email).map(key));
              if (k === 'pick') S.to = new Set();
              drawChips();
              drawList();
            },
          },
          t
        )
      )
    );
  const allBox = h('input', {
    type: 'checkbox',
    onChange: (e) => {
      for (const r of shown()) if (r.email) e.target.checked ? S.to.add(key(r)) : S.to.delete(key(r));
      drawList();
    },
  });
  const search = h('input', {
    placeholder: 'Search',
    style: { width: '100%' },
    onInput: (e) => {
      S.q = e.target.value;
      drawList();
    },
  });
  const subj = h('input', { value: S.subject, style: { width: '100%' }, onInput: (e) => (S.subject = e.target.value) });
  const ed = richEditor({ html: S.body, height: 120, onChange: (v) => (S.body = v) });
  const sigSel = h(
    'select',
    {
      onChange: (e) => {
        P.sigId = e.target.value;
        drawSigPrev();
      },
    },
    ...(P.sigs.length ? P.sigs : [{ id: '', name: 'Default' }]).map((s) =>
      h('option', { value: s.id, selected: s.id === P.sigId ? true : null }, s.name)
    )
  );
  const sigPrev = h('div', { class: 'sd-sig' });
  const drawSigPrev = () => {
    sigPrev.innerHTML = S.addSig ? cleanHtml(sig().html) : '';
    sigPrev.style.display = S.addSig ? '' : 'none';
  };
  const cbx = (label, k, extra) =>
    h(
      'label',
      { class: 'cb', style: { display: 'block', margin: '5px 0' } },
      h('input', {
        type: 'checkbox',
        checked: S[k] ? true : null,
        onChange: (e) => {
          S[k] = e.target.checked;
          if (k === 'addSig') drawSigPrev();
        },
      }),
      ' ' + label,
      extra || null
    );
  const how = h('div', { class: 'sd-hw' });
  const drawHow = () =>
    setKids(
      how,
      h(
        'label',
        {
          class: 'cb',
          title: 'Komanda saves the files, copies your message, and opens a ready email. Paste the message and drag the PDF in.',
        },
        h('input', { type: 'radio', name: 'sdhow', checked: S.how === 'app' ? true : null, onChange: () => (S.how = 'app') }),
        ' Open my email app'
      ),
      h(
        'label',
        { class: 'cb', title: 'Sends the email with the PDF attached, right now.' },
        h('input', {
          type: 'radio',
          name: 'sdhow',
          checked: S.how === 'direct' ? true : null,
          disabled: P.smtp && P.smtp.hasPass ? null : true,
          onChange: () => (S.how = 'direct'),
        }),
        ' Send from my own email'
      ),
      P.smtp && P.smtp.hasPass
        ? null
        : h(
            'a',
            {
              class: 'hint',
              onClick: () => {
                close();
                K.stab = 'me';
                go('settings');
              },
            },
            'Set up sending'
          )
    );
  const msg = h('div', { class: 'hint sd-msg' });
  const sendBtn = h('button', { class: 'go', onClick: () => doSend() }, 'Send');
  async function doSend() {
    if (!P.email) {
      msg.textContent = 'Add your email in Settings, My profile first. A copy always goes to you.';
      msg.style.color = '#ee6a52';
      return;
    }
    sendBtn.disabled = true;
    msg.style.color = '';
    msg.textContent = 'Getting the call sheet ready...';
    const html = S.body + (S.addSig ? '<br>' + sig().html : '');
    const a = await api('mailAttach', proj.id, date, data, opts, { pdf: S.pdf, doc: S.doc });
    // No file, no send. This used to go out without the call sheet and still report success.
    if (!a || a.ok === false || !Array.isArray(a.files) || a.files.length < (S.pdf ? 1 : 0) + (S.doc ? 1 : 0)) {
      msg.textContent = 'The call sheet file could not be made, so nothing was sent. ' + ((a && a.error) || '');
      msg.style.color = '#ee6a52';
      upd();
      return;
    }
    const o = {
      to: picked().map((r) => r.email),
      me: P.email,
      bcc: S.bcc,
      copyMe: true,
      subject: S.subject,
      html,
      files: a.files,
      fromName: sigName(P),
    };
    if (S.how === 'direct') {
      msg.textContent = 'Sending...';
      const r = await api('mailSend', o);
      if (r.ok) {
        toast(`Sent to ${r.sent} ${r.sent === 1 ? 'person' : 'people'}. A copy went to you.`, 5000);
        close();
      } else {
        msg.textContent = r.error;
        msg.style.color = '#ee6a52';
        upd();
      }
      return;
    }
    try {
      const rich = new Blob([html], { type: 'text/html' });
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': rich,
          'text/plain': new Blob([ed.area.innerText + (S.addSig ? '\n' + sigPrev.innerText : '')], { type: 'text/plain' }),
        }),
      ]);
    } catch (e) {
      await navigator.clipboard.writeText(ed.area.innerText).catch(() => {});
    }
    const r = await api('mailOpen', o, a.files);
    if (r && r.noMailApp) {
      // Windows had no mailto: handler. Say so, and leave the person somewhere useful.
      modal(
        'No email app is set up',
        h(
          'div',
          {},
          h(
            'p',
            { class: 'sub' },
            'Windows could not open an email app for this message. That usually means the default "mail app" is set to a web browser, which cannot accept a message this way.'
          ),
          r.saved && r.saved.length
            ? h(
                'div',
                {},
                h(
                  'div',
                  { class: 'hint' },
                  'Your files are saved in Documents \u2192 EF Komanda \u2192 To send, and the folder is open. You can also drag them straight from here into your email.'
                ),
                h(
                  'div',
                  { class: 'chips', style: { margin: '8px 0' } },
                  ...r.saved.map((f) =>
                    dragFileOut(h('span', { class: 'chip', title: 'Drag this file into your email' }, String(f).split(/[\\/]/).pop()), f)
                  )
                )
              )
            : null,
          h(
            'div',
            { class: 'btns' },
            h(
              'button',
              {
                class: 'go',
                onClick: () => {
                  copyText(ed.area.innerText + (S.addSig ? '\n' + sigPrev.innerText : ''));
                  toast('Message copied. Paste it into your email.');
                },
              },
              'Copy the message'
            ),
            h(
              'button',
              {
                class: 'ob2',
                onClick: () => {
                  copyText([...(r.to || []), ...(r.bcc || [])].join(', '));
                  toast('Addresses copied.');
                },
              },
              'Copy the addresses'
            ),
            h('a', { class: 'lnk', onClick: () => closeTopModal() }, 'Close')
          )
        )
      );
      return;
    }
    if (r.ok) {
      toast('Your email is open. Paste the message (Ctrl+V) and drag in the PDF.', 7000);
      close();
      if (r.trimmed) {
        const all = [...(r.to || []), ...(r.bcc || [])].join(', ');
        const ta = h('textarea', { readonly: true, style: { width: '100%', height: '110px' } }, all);
        modal(
          'Too many people for one link',
          h(
            'div',
            {},
            h(
              'p',
              { class: 'sub' },
              'Your email app cannot take this many addresses in one go. Copy them here and paste them into the Bcc box.'
            ),
            ta,
            h(
              'div',
              { class: 'btns' },
              h('button', { class: 'go', onClick: () => copyText(all) }, 'Copy the addresses'),
              h('a', { class: 'lnk', onClick: () => closeTopModal() }, 'Close')
            )
          )
        );
      }
    } else {
      msg.textContent = r.error;
      msg.style.color = '#ee6a52';
      upd();
    }
  }
  const copyMe = h(
    'label',
    { class: 'cb sd-copy', title: 'A copy always goes to you, so you keep a record.' },
    h('input', { type: 'checkbox', checked: true, disabled: true }),
    ' Send a copy to myself',
    h('div', { class: 'hint' }, P.email || 'Add your email in My profile')
  );
  // Adjustable bars. Drag to move, double-click to put back.
  const bar = (cls, tip) => h('div', { class: 'sbar ' + cls, title: tip }, h('i'));
  const vbar = bar('v', 'Drag to resize. Double-click to reset.');
  const hbar = bar('hz', 'Drag to resize. Double-click to reset.');
  // Same as the splitter: the window listeners exist only while a drag is in progress, so
  // reopening the Send dialog does not pile up another pair each time.
  // onMove is handed the distance dragged since the press, not the raw pointer position, so the
  // bar cannot feed its own movement back into the next calculation. Pointer capture keeps the
  // drag alive when the pointer moves fast or leaves the window.
  const grab = (el, onMove, onReset) => {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      document.body.classList.add('resizing');
      const x0 = e.clientX,
        y0 = e.clientY;
      const mv = (m) => onMove(m.clientX - x0, m.clientY - y0);
      const up = () => {
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        try {
          el.releasePointerCapture(e.pointerId);
        } catch {
          /* already released */
        }
        document.body.classList.remove('resizing');
      };
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
    el.addEventListener('dblclick', onReset);
  };
  const LW = 'send_left_w',
    SH = 'send_sig_h';
  const setLeft = (w, keep) => {
    w = Math.max(240, Math.min(w, 640));
    sdEl.style.gridTemplateColumns = w + 'px 10px 1fr';
    if (keep) localStorage.setItem(LW, String(w));
  };
  const setSig = (px, keep) => {
    px = Math.max(40, Math.min(px, 420));
    sigPrev.style.height = px + 'px';
    sigPrev.style.maxHeight = 'none';
    if (keep) localStorage.setItem(SH, String(px));
  };
  const sdEl = h('div', { class: 'sd' });
  // Each bar starts from the size it had when the drag began and adds the distance moved.
  let w0 = 0,
    h0 = 0;
  vbar.addEventListener('pointerdown', () => {
    w0 = parseInt(sdEl.style.gridTemplateColumns, 10) || 360;
  });
  hbar.addEventListener('pointerdown', () => {
    h0 = sigPrev.getBoundingClientRect().height || 84;
  });
  grab(
    vbar,
    (dx) => setLeft(w0 + dx, true),
    () => {
      localStorage.removeItem(LW);
      setLeft(360);
    }
  );
  grab(
    hbar,
    (dx, dy) => setSig(h0 - dy, true),
    () => {
      localStorage.removeItem(SH);
      setSig(84);
    }
  );
  const left = h(
    'div',
    { class: 'sd-left' },
    h('div', { class: 'sd-lh' }, h('div', { class: 'l' }, 'Send to'), copyMe),
    chips,
    search,
    h('label', { class: 'cb', style: { margin: '8px 0 4px' } }, allBox, ' Select all (skips anyone with no email)'),
    list,
    count
  );
  const right = h(
    'div',
    { class: 'sd-right' },
    h('div', { class: 'l', style: { marginBottom: '6px' } }, 'Message'),
    subj,
    ed.el,
    hbar,
    sigPrev
  );
  const foot = h(
    'div',
    { class: 'sd-foot' },
    h(
      'div',
      { class: 'sd-opts' },
      h('label', {}, h('span', { class: 'hint' }, 'Signature '), sigSel),
      cbx('Add my signature', 'addSig'),
      cbx('Attach PDF', 'pdf'),
      cbx('Attach Word', 'doc'),
      cbx('Hide names from each other (BCC)', 'bcc')
    ),
    h(
      'div',
      { class: 'sd-how' },
      h('span', { class: 'l' }, 'How to send'),
      how,
      h('span', { class: 'sp' }),
      msg,
      h('button', { class: 'ob2', onClick: () => close() }, 'Cancel'),
      sendBtn
    )
  );
  const body = h('div', { class: 'sdwrap' }, sdEl, foot);
  const close = modal('Send call sheet', body, { wide: true });
  document.querySelector('.modal.wide').classList.add('sendwide');
  sdEl.append(left, vbar, right);
  setLeft(Number(localStorage.getItem(LW)) || 360);
  setSig(Number(localStorage.getItem(SH)) || 84);
  drawChips();
  drawList();
  drawHow();
  drawSigPrev();
}
