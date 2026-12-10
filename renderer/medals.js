// 1.8: Medals and rank. The Medals page, the small medal notice, the Medals part of Home and the
// share card. The scoring itself lives in src/medals.js.
const fmtFeet = (n) => Number(n || 0).toLocaleString('en-US');
// A medal's icon in its ring. The paths are line drawings on a 24 by 24 grid.
function medalBadge(m, size = 42, on = true) {
  const svg = SV(`<path d="${m.icon}"/>`, Math.round(size * 0.52));
  svg.setAttribute('aria-hidden', 'true');
  return h('span', { class: 'mbadge' + (on ? ' on' : ''), style: { width: size + 'px', height: size + 'px' }, title: m.name }, svg);
}
// How far to the next rank, as a share of the gap from this rank to the next.
const rankPct = (R) =>
  R.nextFeet == null ? 100 : Math.max(0, Math.min(100, Math.round(((R.feet - R.fromFeet) / (R.nextFeet - R.fromFeet)) * 100)));
const toNext = (R) => (R.nextFeet == null ? 'Top of the ladder' : `${fmtFeet(R.feet)} of ${fmtFeet(R.nextFeet)} ft to ${R.next}`);

// Shown after moving between screens. Medals switched off: nothing is shown.
let medalBusy = false;
async function medalsAnnounce() {
  if (medalBusy) return;
  medalBusy = true;
  try {
    const r = await api('medalsCheck');
    if (!r || r.ok === false || !r.on) return;
    if (r.firstRun)
      medalNote({ title: 'Medals are here', line: `You have already earned ${r.count}. Have a look.`, run: () => go('medals') });
    for (const m of r.fresh || []) medalNote({ title: `Medal earned · +${m.feet} ft`, line: m.name, icon: m, run: () => go('medals') });
  } catch {
    /* a medal is never worth an error */
  } finally {
    medalBusy = false;
  }
}
// The medal notice: bottom right, never takes the keyboard away from what the person is doing,
// and goes by itself. Clicking it opens Medals.
function medalNote({ title, line, icon, run }) {
  let box = document.querySelector('.mtoasts');
  if (!box) {
    box = h('div', { class: 'mtoasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  const t = h(
    'button',
    {
      class: 'mtoast',
      tabIndex: -1,
      title: 'Open Medals',
      onClick: () => {
        t.remove();
        run && run();
      },
    },
    icon ? medalBadge(icon, 34) : null,
    h('span', {}, h('small', {}, title.toUpperCase()), h('b', {}, line))
  );
  box.append(t);
  setTimeout(() => t.remove(), 7000);
}

async function pageMedals() {
  const R = await api('medals');
  const page = h('div', { class: 'page medalsp' });
  if (!R || R.ok === false) return h('div', { class: 'empty' }, (R && R.error) || 'Medals could not be loaded.');
  if (!R.on)
    return h(
      'div',
      { class: 'page medalsp' },
      h('div', { class: 'eye' }, 'Medals'),
      h('h2', {}, 'Medals are switched off'),
      h('div', { class: 'hint' }, 'Turn them on in Settings, Look, Medals and rank. Komanda kept counting, so nothing was lost.'),
      h('div', { class: 'btns' }, h('button', { class: 'go', onClick: () => go('settings') }, 'Open Settings'))
    );
  const showSwitch = h('input', {
    type: 'checkbox',
    checked: true,
    onChange: async (e) => {
      await api('medalsSetOn', e.target.checked);
      K.medalsOn = e.target.checked;
      applyMedalsNav();
      go('medals');
    },
  });
  const ladder = h(
    'div',
    { class: 'mladder' },
    R.ranks.map((x, i) => h('div', { class: i === R.index ? 'on' : '' }, h('div', {}, x.name), h('div', {}, fmtFeet(x.feet) + ' ft')))
  );
  const hero = h(
    'div',
    { class: 'hcard mhero' },
    h('div', { class: 'ch' }, 'YOUR RANK', h('span', { class: 'more' }, toNext(R))),
    h(
      'div',
      { class: 'mrank' },
      h('b', {}, R.rank),
      h('span', {}, `${fmtFeet(R.feet)} feet of film · ${R.earnedCount} of ${R.medals.length} medals`)
    ),
    h('div', { class: 'mbar' }, h('i', { style: { width: rankPct(R) + '%' } })),
    ladder
  );
  const grid = h(
    'div',
    { class: 'mgrid' },
    R.medals.map((m) => {
      const got = !!m.earned;
      const tag = got ? 'EARNED' : m.need > 1 && m.have > 0 ? `${m.have} / ${m.need}` : 'LOCKED';
      return h(
        'div',
        { class: 'mcard' + (got ? ' on' : ''), title: got ? 'Earned ' + fdate(m.earned) : m.how },
        h(
          'div',
          { class: 'mtop' },
          medalBadge(m, 42, got),
          h('div', { class: 'mtag' }, h('div', { class: got ? 'got' : '' }, tag), h('div', {}, `+${m.feet} ft`))
        ),
        h('div', { class: 'mname' }, m.name),
        h('div', { class: 'hint' }, m.how)
      );
    })
  );
  page.append(
    h(
      'div',
      { class: 'mhead' },
      h(
        'div',
        { style: { flex: 1 } },
        h('div', { class: 'eye' }, 'Medals'),
        h('h2', {}, 'Medals'),
        h('div', { class: 'hint' }, 'Every call sheet you send puts more feet of film in the can.')
      ),
      h('label', { class: 'cb' }, showSwitch, 'Show medals and rank'),
      h('button', { class: 'go', onClick: () => shareCard(R) }, 'Share my card')
    ),
    hero,
    grid
  );
  return page;
}

// The Medals part of Home's bottom right card. Nothing at all when medals are off.
function homeMedals(R) {
  if (!R || R.ok === false || !R.on) return null;
  const recent = R.medals
    .filter((m) => m.earned)
    .sort((a, b) => (a.earned < b.earned ? 1 : -1))
    .slice(0, 5);
  return h(
    'div',
    { class: 'sub2 hmedals' },
    h('div', { class: 'hint mch' }, 'MEDALS', h('a', { class: 'more', onClick: () => go('medals') }, 'All medals ›')),
    h('div', { class: 'hmrow' }, h('b', {}, R.rank), h('span', { class: 'hint' }, toNext(R))),
    h('div', { class: 'mbar' }, h('i', { style: { width: rankPct(R) + '%' } })),
    h(
      'div',
      { class: 'hmrow' },
      h(
        'span',
        { class: 'micons' },
        recent.map((m) => medalBadge(m, 26))
      ),
      h('span', { class: 'hint' }, `${R.earnedCount} of ${R.medals.length} earned`)
    )
  );
}

// Show or hide the Medals item in the side bar.
function applyMedalsNav() {
  const b = document.querySelector('.n[data-k="medals"]');
  if (b) b.style.display = K.medalsOn === false ? 'none' : '';
}

// ---- the share card: a square picture made to look like a clapperboard, for social media.
// It carries the person's own name and counts only: never anyone else in the book, a phone number or a place.
async function drawCard(R, name) {
  try {
    await Promise.all([
      document.fonts.load('800 120px Fraunces'),
      document.fonts.load('600 30px Inter'),
      document.fonts.load('400 20px Inter'),
    ]);
  } catch {
    /* the fall-back fonts still make a card */
  }
  const S = 1080;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const RED = '#c8412b',
    SOFT = '#ee6a52',
    TXT = '#ece8e1',
    MUTE = '#a9a39a',
    PANEL = '#141417',
    LINE = '#2e2e33';
  g.fillStyle = '#09090a';
  g.fillRect(0, 0, S, S);
  const glow = g.createRadialGradient(S, S, 0, S, S, 560);
  glow.addColorStop(0, 'rgba(200,65,43,0.32)');
  glow.addColorStop(1, 'rgba(200,65,43,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, S, S);
  // the clapper stripes
  g.save();
  g.beginPath();
  g.rect(0, 0, S, 80);
  g.clip();
  g.fillStyle = TXT;
  g.fillRect(0, 0, S, 80);
  g.fillStyle = '#09090a';
  for (let x = -120; x < S + 120; x += 112) {
    g.beginPath();
    g.moveTo(x, 80);
    g.lineTo(x + 56, 80);
    g.lineTo(x + 56 + 56, 0);
    g.lineTo(x + 56, 0);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.fillStyle = RED;
  g.fillRect(0, 80, S, 6);
  const L = 72,
    W = S - L * 2;
  const text = (s, x, y, font, color, align = 'left') => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(s, x, y);
  };
  const fit = (s, font, max) => {
    g.font = font;
    let t = String(s);
    while (t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2) + '…';
    return t;
  };
  // the slate: production, roll, take
  let y = 130;
  g.strokeStyle = '#3a3a40';
  g.lineWidth = 2;
  g.strokeRect(L, y, W, 88);
  for (const i of [1, 2]) {
    g.beginPath();
    g.moveTo(L + (W / 3) * i, y);
    g.lineTo(L + (W / 3) * i, y + 88);
    g.stroke();
  }
  [
    ['PRODUCTION', name],
    ['ROLL', fmtFeet(R.feet) + ' ft'],
    ['TAKE', R.earnedCount + (R.earnedCount === 1 ? ' medal' : ' medals')],
  ].forEach(([k, v], i) => {
    const x = L + (W / 3) * i + 20;
    g.save();
    g.font = '600 15px Inter';
    g.fillStyle = SOFT;
    g.textAlign = 'left';
    if ('letterSpacing' in g) g.letterSpacing = '3px';
    g.fillText(k, x, y + 32);
    g.restore();
    text(fit(v, '600 26px Inter', W / 3 - 40), x, y + 70, '600 26px Inter', TXT);
  });
  // the rank
  y = 268;
  text('Just made rank', L, y, '400 22px Inter', MUTE);
  let size = 128;
  g.font = `800 ${size}px Fraunces`;
  while (size > 60 && g.measureText(R.rank).width > W) {
    size -= 4;
    g.font = `800 ${size}px Fraunces`;
  }
  text(R.rank, L, y + 22 + size * 0.9, `800 ${size}px Fraunces`, RED);
  y = y + 22 + size * 0.9 + 28;
  g.fillStyle = '#26262b';
  g.beginPath();
  g.roundRect(L, y, W, 18, 9);
  g.fill();
  g.fillStyle = RED;
  g.beginPath();
  g.roundRect(L, y, Math.max(18, (W * rankPct(R)) / 100), 18, 9);
  g.fill();
  y += 48;
  text(R.nextFeet == null ? fmtFeet(R.feet) + ' ft' : `${fmtFeet(R.feet)} of ${fmtFeet(R.nextFeet)} ft`, L, y, '400 20px Inter', MUTE);
  text(R.next ? 'Next up: ' + R.next : 'Top of the ladder', L + W, y, '400 20px Inter', MUTE, 'right');
  // the newest medal
  y += 64;
  const m = R.newest;
  g.fillStyle = PANEL;
  g.beginPath();
  g.roundRect(L, y, W, 148, 16);
  g.fill();
  if (m) {
    const cx = L + 28 + 40,
      cy = y + 74;
    g.strokeStyle = RED;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(cx, cy, 38, 0, Math.PI * 2);
    g.stroke();
    g.save();
    g.translate(cx - 24, cy - 24);
    g.scale(2, 2);
    g.strokeStyle = TXT;
    g.lineWidth = 1.8;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke(new Path2D(m.icon));
    g.restore();
    g.save();
    g.font = '600 16px Inter';
    g.fillStyle = SOFT;
    g.textAlign = 'left';
    if ('letterSpacing' in g) g.letterSpacing = '3px';
    g.fillText('NEWEST MEDAL', L + 136, y + 44);
    g.restore();
    text(fit(m.name, '600 34px Fraunces', W - 160), L + 136, y + 88, '600 34px Fraunces', TXT);
    text(fit(m.how, '400 20px Inter', W - 160), L + 136, y + 120, '400 20px Inter', MUTE);
  } else text('No medals yet. The first one is close.', L + 28, y + 82, '400 24px Inter', MUTE);
  // four counts, sitting just above the foot of the card
  y = S - 220;
  const st = R.stats;
  [
    [st.sent, st.sent === 1 ? 'call sheet sent' : 'call sheets sent'],
    [st.wraps, st.wraps === 1 ? 'production wrapped' : 'productions wrapped'],
    [st.people, st.people === 1 ? 'person on the books' : 'people on the books'],
    [st.locations, st.locations === 1 ? 'location' : 'locations'],
  ].forEach(([n, t], i) => {
    const x = L + (W / 4) * i;
    text(fmtFeet(n), x, y, '700 38px Inter', TXT);
    text(t, x, y + 30, '400 18px Inter', MUTE);
  });
  // the foot of the card
  g.fillStyle = LINE;
  g.fillRect(L, S - 120, W, 2);
  text('EF Komanda', L, S - 76, '800 30px Fraunces', TXT);
  text('Free call sheets and crew tools · eyalf.com', L, S - 46, '400 18px Inter', MUTE);
  text('#EFTools', L + W, S - 60, '600 22px Inter', SOFT, 'right');
  return c;
}

async function shareCard(R0) {
  const R = R0 || (await api('medals'));
  const me = (await api('profileGet')) || {};
  const name =
    [me.first, me.last]
      .map((x) => String(x || '').trim())
      .filter(Boolean)
      .join(' ') || 'My crew book';
  const canvas = await drawCard(R, name);
  const url = canvas.toDataURL('image/png');
  const caption = `Just made ${R.rank} on EF Komanda 🎬 ${fmtFeet(R.feet)} feet of film and ${R.earnedCount} ${R.earnedCount === 1 ? 'medal' : 'medals'} so far. Free call sheets and crew tools at eyalf.com #EFTools`;
  const msg = h('div', { class: 'hint', role: 'status' });
  const say = (t) => (msg.textContent = t);
  const img = h('img', {
    src: url,
    alt: `Share card: ${R.rank}, ${fmtFeet(R.feet)} feet of film, ${R.earnedCount} medals`,
    class: 'mshare',
  });
  const cap = h('textarea', { class: 'mcap', rows: 3, readOnly: true, 'aria-label': 'Caption' }, caption);
  cap.value = caption;
  const close = modal(
    'Share my card',
    h(
      'div',
      {},
      h(
        'p',
        { class: 'sub' },
        'A picture to post wherever you like. It shows your name from My profile and counts only: nobody else in your book, no phone numbers and no places.'
      ),
      img,
      h('label', {}, 'Caption'),
      cap,
      msg,
      h(
        'div',
        { class: 'btns' },
        h(
          'button',
          {
            class: 'go',
            onClick: async () => {
              const r = await api('savePng', `EF Komanda ${R.rank} card`, url);
              if (r && r.ok) {
                say('Saved.');
                toast('Card saved', 4000, { label: 'Show in Explorer', run: () => api('showFile', r.file) });
              } else if (r && !r.cancelled) say((r && r.error) || 'The picture could not be saved.');
            },
          },
          'Save picture'
        ),
        h(
          'button',
          {
            class: 'ob2',
            onClick: async () => {
              try {
                const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                say('Picture copied. Paste it into your post.');
              } catch {
                say('Windows would not copy the picture. Use Save picture instead.');
              }
            },
          },
          'Copy picture'
        ),
        h(
          'button',
          {
            class: 'ob2',
            onClick: async () => {
              try {
                await navigator.clipboard.writeText(caption);
                say('Caption copied.');
              } catch {
                cap.select();
                say('Select the caption and press Ctrl+C.');
              }
            },
          },
          'Copy caption'
        ),
        h('button', { class: 'ob2', onClick: () => close() }, 'Close')
      )
    ),
    { wide: true }
  );
}
