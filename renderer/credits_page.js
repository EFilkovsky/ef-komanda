// 1.7: Create Credits. Live picture, Look panel, player, Save picture, Send to an editor.
const SHAPES = {
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '1:1': [1000, 1000],
  '4:5': [800, 1000],
  '4:3': [1200, 900],
  '21:9': [1470, 630],
};
const FONTS = {
  Fraunces: 'Fraunces, serif',
  Inter: 'Inter, sans-serif',
  Classic: 'Georgia, serif',
  Typewriter: '"Courier New", monospace',
};
const SWATCH = ['#ffffff', '#ece8e1', '#c8412b', '#ee6a52', '#f2c14e', '#6fb1e8', '#000000', '#0b0b0c', '#1b2a41'];
const DEF_LOOK = { font: 'Fraunces', title: 64, heads: 26, names: 34, gap: 14, fg: '#ece8e1', bg: '#0b0b0c' };

// The color wheel popup: wheel, Brightness, Opacity, HEX / RGB / CMYK, and "Use and save to my colors".
let cpopClose = null; // the open colour popup's own close, so that opening another one closes it properly
function colorPopup(anchor, start, { live, use }) {
  if (cpopClose) cpopClose();
  document.querySelectorAll('.cpop').forEach((x) => x.remove());
  const hsv = { h: 0, s: 0, v: 1, a: 1 };
  const toRgb = () => {
    const { h, s, v } = hsv;
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)].map((x) => Math.round(x * 255));
  };
  const hx = (n) => n.toString(16).padStart(2, '0');
  const toHex = () => '#' + toRgb().map(hx).join('') + (hsv.a < 1 ? hx(Math.round(hsv.a * 255)) : '');
  const fromHex = (c) => {
    const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim());
    if (!m) return false;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) / 255,
      g = ((n >> 8) & 255) / 255,
      b = (n & 255) / 255;
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b),
      d = mx - mn;
    let H = 0;
    if (d) H = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hsv.h = H * 60;
    hsv.s = mx ? d / mx : 0;
    hsv.v = mx;
    hsv.a = m[2] ? parseInt(m[2], 16) / 255 : 1;
    return true;
  };
  fromHex(start || '#ffffff');
  const D = 180;
  const cv = h('canvas', { width: D, height: D, style: { cursor: 'crosshair', borderRadius: '50%' } });
  const bright = h('input', {
    type: 'range',
    'aria-label': 'Brightness',
    min: 0,
    max: 100,
    style: { width: '100%', accentColor: '#c8412b' },
  });
  const opac = h('input', { type: 'range', 'aria-label': 'Opacity', min: 0, max: 100, style: { flex: 1, accentColor: '#c8412b' } });
  const opn = h('input', { 'aria-label': 'Opacity number', style: { width: '52px' } });
  const hexI = h('input', { style: { width: '96px' } });
  const rgbI = h('input', { style: { width: '120px' } });
  const cmykI = h('input', { style: { width: '150px' } });
  const prev = h('div', { style: { width: '100%', height: '26px', borderRadius: '8px', border: '1px solid #444' } });
  function paintWheel() {
    const c = cv.getContext('2d');
    const img = c.createImageData(D, D);
    const R = D / 2;
    for (let y = 0; y < D; y++)
      for (let x = 0; x < D; x++) {
        const dx = x - R,
          dy = y - R,
          r = Math.hypot(dx, dy);
        const i = (y * D + x) * 4;
        if (r > R) {
          img.data[i + 3] = 0;
          continue;
        }
        const H = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const sv = { ...hsv, h: H, s: r / R };
        const k = (n) => {
          const q = (n + H / 60) % 6;
          return sv.v - sv.v * sv.s * Math.max(0, Math.min(q, 4 - q, 1));
        };
        img.data[i] = k(5) * 255;
        img.data[i + 1] = k(3) * 255;
        img.data[i + 2] = k(1) * 255;
        img.data[i + 3] = 255;
      }
    c.putImageData(img, 0, 0);
    const a = (hsv.h * Math.PI) / 180,
      rr = hsv.s * R;
    c.beginPath();
    c.arc(R + Math.cos(a) * rr, R + Math.sin(a) * rr, 7, 0, 7);
    c.lineWidth = 2;
    c.strokeStyle = '#fff';
    c.stroke();
    c.beginPath();
    c.arc(R + Math.cos(a) * rr, R + Math.sin(a) * rr, 8, 0, 7);
    c.lineWidth = 1;
    c.strokeStyle = '#000';
    c.stroke();
  }
  function cmyk() {
    const [r, g, b] = toRgb().map((x) => x / 255);
    const k = 1 - Math.max(r, g, b);
    if (k >= 1) return [0, 0, 0, 100];
    return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k].map((x) => Math.round(x * 100));
  }
  function refresh(from, send = true) {
    paintWheel();
    bright.value = Math.round(hsv.v * 100);
    opac.value = Math.round(hsv.a * 100);
    opn.value = Math.round(hsv.a * 100) + '%';
    if (from !== 'hex') hexI.value = toHex();
    if (from !== 'rgb') rgbI.value = toRgb().join(', ');
    if (from !== 'cmyk') cmykI.value = cmyk().join(', ');
    prev.style.background = toHex();
    if (send) live(toHex());
  }
  const pickAt = (e) => {
    const r = cv.getBoundingClientRect();
    const dx = e.clientX - r.left - D / 2,
      dy = e.clientY - r.top - D / 2;
    hsv.h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    hsv.s = Math.min(1, Math.hypot(dx, dy) / (D / 2));
    refresh('wheel');
  };
  let down = false;
  cv.addEventListener('mousedown', (e) => {
    down = true;
    pickAt(e);
  });
  const mv = (e) => down && pickAt(e);
  const up = () => (down = false);
  window.addEventListener('mousemove', mv);
  window.addEventListener('mouseup', up);
  bright.addEventListener('input', () => {
    hsv.v = bright.value / 100;
    refresh('bright');
  });
  opac.addEventListener('input', () => {
    hsv.a = opac.value / 100;
    refresh('opac');
  });
  opn.addEventListener('change', () => {
    const n = parseFloat(opn.value);
    if (n >= 0 && n <= 100) {
      hsv.a = n / 100;
      refresh('opn');
    }
  });
  hexI.addEventListener('change', () => {
    if (fromHex(hexI.value)) refresh('hex');
  });
  rgbI.addEventListener('change', () => {
    const n = rgbI.value.split(/[ ,]+/).map(Number);
    if (n.length === 3 && n.every((x) => x >= 0 && x <= 255)) {
      fromHex('#' + n.map((x) => hx(Math.round(x))).join(''));
      refresh('rgb');
    }
  });
  cmykI.addEventListener('change', () => {
    const n = cmykI.value.split(/[ ,%]+/).map(Number);
    if (n.length === 4 && n.every((x) => x >= 0 && x <= 100)) {
      const [c, m, y, k] = n.map((x) => x / 100);
      fromHex('#' + [c, m, y].map((x) => hx(Math.round(255 * (1 - x) * (1 - k)))).join(''));
      refresh('cmyk');
    }
  });
  const lab = (t, el) =>
    h(
      'label',
      { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0', fontSize: '12px' } },
      h('span', { style: { width: '46px', color: 'var(--soft)' } }, t),
      el
    );
  const r = anchor.getBoundingClientRect();
  const pop = h(
    'div',
    {
      class: 'cpop',
      style: {
        left: Math.max(8, Math.min(r.left, innerWidth - 270)) + 'px',
        top: Math.max(8, Math.min(r.bottom + 6, innerHeight - 470)) + 'px',
      },
    },
    h('div', { style: { display: 'flex', justifyContent: 'center' } }, cv),
    lab('Bright', bright),
    lab('Opacity', h('div', { style: { display: 'flex', gap: '6px', flex: 1 } }, opac, opn)),
    prev,
    lab('HEX', hexI),
    lab('RGB', rgbI),
    lab('CMYK', cmykI),
    h(
      'div',
      { class: 'btns', style: { marginTop: '8px' } },
      h(
        'button',
        {
          class: 'go',
          style: { width: '100%' },
          onClick: () => {
            use(toHex());
            close();
          },
        },
        'Use and save to my colors'
      )
    )
  );
  function close() {
    if (cpopClose === close) cpopClose = null;
    pop.remove();
    window.removeEventListener('mousemove', mv);
    window.removeEventListener('mouseup', up);
    document.removeEventListener('mousedown', outside);
    document.removeEventListener('keydown', escK, true);
    anchor.focus && anchor.focus();
  }
  const escK = (e) => {
    if (e.key === 'Escape' && !document.querySelector('.shade')) {
      e.stopPropagation();
      close();
    }
  };
  document.addEventListener('keydown', escK, true);
  const outside = (e) => {
    if (!pop.contains(e.target) && !anchor.contains(e.target)) close();
  };
  document.body.append(pop);
  pop.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)) + 'px';
  refresh('init', false);
  setTimeout(() => document.addEventListener('mousedown', outside), 0);
  cpopClose = close;
}

async function pageMakeCredits() {
  const key = 'mkcr';
  const list = await api('projectsAll', {});
  const proj = lastProject(key, list);
  const page = h('div', { class: 'page cs' });
  const redraw = () => go(key);
  if (!proj) {
    page.append(
      createHeader({ title: 'Credits for', key, list, proj, onPick: redraw }),
      h(
        'div',
        { class: 'empty big' },
        h('h3', {}, 'No projects yet'),
        h('p', {}, 'Make a project first. Then its credits show up here.'),
        h('button', { class: 'go', onClick: () => go('projects') }, 'Go to Projects')
      )
    );
    return page;
  }
  const R = await api('rollGet', proj.id);
  const lines = await api('creditsFlat', proj.id);
  const S = {
    look: { ...DEF_LOOK, ...(R.look || {}) },
    shape: SHAPES[R.shape] ? R.shape : '16:9',
    layout: R.layout || 'center',
    colors: R.colors || [],
    t: 0,
    dir: 1,
    playing: false,
    speed: 1,
    loop: false,
  };
  let saveT = null;
  const saveNow = () => {
    clearTimeout(saveT);
    saveT = null;
    R.look = S.look;
    R.shape = S.shape;
    R.layout = S.layout;
    R.colors = S.colors;
    return api('rollSave', proj.id, R).then((r) => {
      if (r && r.ok === false && !S.warned) {
        S.warned = true;
        toast('Sign in to keep these changes. They show now but will not be saved.');
      }
    });
  };
  const persist = () => {
    clearTimeout(saveT);
    saveT = setTimeout(saveNow, 400);
  };
  // The page draws itself again from what is saved. A change still waiting its 400 ms is saved
  // first, or the page came back with the look from before it: Reset after a slider was moved did
  // nothing the first time.
  const redrawSaved = async () => {
    if (saveT) await saveNow();
    redraw();
  };
  const cv = h('canvas', { class: 'crcv' });
  const stage = h('div', { class: 'crstage' }, cv);
  let total = 1;
  function layoutLines(ctx, W) {
    const L = S.look;
    const ff = FONTS[L.font];
    const out = [];
    let y = 0;
    const two = S.layout === 'two';
    // Every line stays inside the frame, with a strip at each side kept clear. Lines used to be
    // drawn at full size whatever their length, so a long title lost its first and last words.
    const edge = Math.round(W * 0.05);
    const spaced = (sp) => {
      try {
        ctx.letterSpacing = sp ? '4px' : '0px';
      } catch {
        /* not supported here */
      }
    };
    // The font for one piece of text: its own size, or smaller when it is wider than its room.
    const fitted = (weight, size, text, room, sp) => {
      let px = size;
      for (let i = 0; i < 3; i++) {
        ctx.font = `${weight} ${px}px ${ff}`;
        spaced(sp);
        const w = ctx.measureText(text).width;
        if (w <= room) break;
        px = Math.max(1, Math.floor(((px * room) / w) * 10) / 10);
      }
      return `${weight} ${px}px ${ff}`;
    };
    // A centred line. One that is too wide goes onto as many lines as it needs, broken between
    // words; a single word that is still too wide is drawn smaller. Says how many lines it took.
    const centred = (weight, size, text, more = {}) => {
      const room = W - 2 * edge;
      ctx.font = `${weight} ${size}px ${ff}`;
      spaced(more.sp);
      const rows = [];
      let cur = '';
      for (const word of String(text).split(/\s+/).filter(Boolean)) {
        const next = cur ? cur + ' ' + word : word;
        if (cur && ctx.measureText(next).width > room) {
          rows.push(cur);
          cur = word;
        } else cur = next;
      }
      rows.push(cur);
      rows.forEach((t, i) => out.push({ f: fitted(weight, size, t, room, more.sp), c: 'c', t, y: y + size + i * size * 1.15, ...more }));
      return rows.length;
    };
    for (const l of lines) {
      if (l.k === 'title') {
        const n = centred(700, L.title, l.t);
        y += (n - 1) * L.title * 1.15 + L.title * 1.5 + L.gap;
      } else if (l.k === 'head') {
        const n = centred(600, L.heads, l.t.toUpperCase(), { dim: true, sp: true });
        y += (n - 1) * L.heads * 1.15 + L.heads * 1.6 + L.gap;
      } else if (l.k === 'gap') y += L.gap * 2.5;
      else if (l.k === 'line') {
        const n = centred(400, L.names, l.t);
        y += (n - 1) * L.names * 1.15 + L.names * 1.3 + L.gap * 0.4;
      } else if (two) {
        const half = W / 2 - 20 - edge; // the room on each side of the middle
        out.push({ f: fitted(400, L.names * 0.7, l.role || '', half), c: 'r', t: l.role, y: y + L.names, dim: true });
        out.push({ f: fitted(500, L.names, l.name || '', half), c: 'l', t: l.name, y: y + L.names });
        y += L.names * 1.3 + L.gap * 0.4;
      } else {
        if (l.role) {
          const n = centred(400, L.names * 0.6, l.role, { dim: true });
          y += (n - 1) * L.names * 0.6 * 1.15 + L.names * 0.75;
        }
        const n = centred(500, L.names, l.name);
        y += (n - 1) * L.names * 1.15 + L.names * 1.25 + L.gap * 0.5;
      }
    }
    return { items: out, h: y };
  }
  let lay = null;
  function draw(forPng) {
    const [W, H] = SHAPES[S.shape];
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const ctx = cv.getContext('2d');
    const L = S.look;
    ctx.fillStyle = L.bg;
    ctx.fillRect(0, 0, W, H);
    lay = layoutLines(ctx, W);
    total = lay.h + H;
    const off = H - S.t * total;
    const mid = W / 2;
    ctx.fillStyle = L.fg;
    ctx.textBaseline = 'alphabetic';
    for (const it of lay.items) {
      const y = it.y + off;
      if (y < -100 || y > H + 100) continue;
      ctx.font = it.f;
      ctx.globalAlpha = it.dim ? 0.7 : 1;
      // letterSpacing is not in every canvas build; where it is missing the roll just draws untracked.
      if (it.sp) {
        try {
          ctx.letterSpacing = '4px';
        } catch {
          /* not supported here */
        }
      } else {
        try {
          ctx.letterSpacing = '0px';
        } catch {
          /* not supported here */
        }
      }
      ctx.textAlign = it.c === 'c' ? 'center' : it.c === 'r' ? 'right' : 'left';
      const x = it.c === 'c' ? mid : it.c === 'r' ? mid - 20 : mid + 20;
      ctx.fillText(it.t, x, y);
    }
    ctx.globalAlpha = 1;
  }
  function fit() {
    const w = stage.clientWidth,
      hh = stage.clientHeight;
    const [W, H] = SHAPES[S.shape];
    const k = Math.min((w - 24) / W, (hh - 24) / H, 1.4);
    cv.style.width = W * k + 'px';
    cv.style.height = H * k + 'px';
  }
  const scrub = h('input', { type: 'range', 'aria-label': 'Where you are in the credits', min: 0, max: 1000, value: 0, class: 'crscrub' });
  const tlab = h('span', { class: 'hint', style: { minWidth: '88px', textAlign: 'right' } }, '0:00');
  const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const secsTotal = () => Math.max(8, total / 70 / S.speed);
  let last = 0;
  const playBtn = h(
    'button',
    {
      class: 'ob2 sm acc',
      onClick: () => {
        S.dir = 1;
        if (S.t >= 1) S.t = 0;
        setPlay(true);
      },
    },
    'Play'
  );
  function setPlay(on) {
    S.playing = on;
    last = performance.now();
    if (on) requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!S.playing || !cv.isConnected) {
      S.playing = false;
      return;
    }
    // Time never runs backwards: the first frame after Play can carry a time a hair earlier than
    // the click. And the roll stops only at the end it is heading for. At the very start, that
    // hair used to count as "ran back past the start", so Play after Restart stopped at once.
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    S.t += (S.dir * dt * S.speed * 70) / total;
    if (S.dir > 0 ? S.t >= 1 : S.t <= 0) {
      if (S.loop) {
        S.t = S.dir > 0 ? 0 : 1;
      } else {
        S.t = Math.max(0, Math.min(1, S.t));
        S.playing = false;
      }
    }
    sync();
    if (S.playing) requestAnimationFrame(tick);
  }
  function sync() {
    draw();
    scrub.value = Math.round(S.t * 1000);
    tlab.textContent = fmt((S.t * total) / 70 / S.speed) + ' / ' + fmt(total / 70 / S.speed);
  }
  scrub.addEventListener('input', () => {
    S.t = scrub.value / 1000;
    setPlay(false);
    sync();
  });
  const btn = (t, fn, cls = '') => h('button', { class: 'ob2 sm ' + cls, onClick: fn }, t);
  const bar = h(
    'div',
    { class: 'crbar' },
    btn('Restart', () => {
      S.t = 0;
      S.dir = 1;
      sync();
    }),
    btn('Reverse', () => {
      S.dir = -1;
      if (S.t <= 0) S.t = 1;
      setPlay(true);
    }),
    playBtn,
    btn('Pause', () => setPlay(false)),
    btn('Jump to end', () => {
      S.t = 1;
      setPlay(false);
      sync();
    }),
    scrub,
    tlab,
    h(
      'div',
      { class: 'seg' },
      [
        ['Slow', 0.5],
        ['Normal', 1],
        ['Fast', 2],
      ].map(([t, v]) => {
        const b = h(
          'button',
          {
            class: S.speed === v ? 'on' : '',
            onClick: () => {
              S.speed = v;
              bar.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
              sync();
            },
          },
          t
        );
        return b;
      })
    ),
    h('label', { class: 'cb' }, h('input', { type: 'checkbox', onChange: (e) => (S.loop = e.target.checked) }), ' Loop')
  );
  // --- Look panel ---
  const look = h('div', { class: 'crlook' });
  const rerender = () => {
    fit();
    sync();
    persist();
  };
  // One handle for all four, so a roll can be made bigger or smaller without the title,
  // the job names, the names and the spacing drifting out of proportion with each other.
  const SIZED = [
    ['title', 30, 120],
    ['heads', 14, 50],
    ['names', 20, 70],
    ['gap', 0, 50],
  ];
  const sliders = {};
  const allSlider = () => {
    let base = SIZED.map(([k]) => S.look[k]);
    const pct = h('b', {}, '100%');
    const inp = h('input', {
      type: 'range',
      'aria-label': 'All sizes together',
      min: 40,
      max: 200,
      value: 100,
      onPointerdown: () => {
        base = SIZED.map(([k]) => S.look[k]);
      },
      onInput: (e) => {
        const f = Number(e.target.value) / 100;
        pct.textContent = Math.round(f * 100) + '%';
        SIZED.forEach(([k, mn, mx], i) => {
          const v = Math.max(mn, Math.min(mx, Math.round(base[i] * f)));
          S.look[k] = v;
          if (sliders[k]) {
            sliders[k].inp.value = String(v);
            sliders[k].out.textContent = String(v);
          }
        });
        rerender();
      },
      onChange: (e) => {
        base = SIZED.map(([k]) => S.look[k]);
        e.target.value = 100;
        pct.textContent = '100%';
      },
    });
    return h('div', { class: 'crsl all' }, h('span', {}, 'All together'), inp, pct);
  };
  const slider = (label, k, min, max) => {
    const v = h('b', {}, String(S.look[k]));
    const inp = h('input', {
      type: 'range',
      'aria-label': label,
      min,
      max,
      value: S.look[k],
      onInput: (e) => {
        S.look[k] = Number(e.target.value);
        v.textContent = e.target.value;
        rerender();
      },
    });
    sliders[k] = { inp, out: v }; // so All together can move it
    return h('div', { class: 'crsl' }, h('span', {}, label), inp, v);
  };
  const colorRow = (label, k) => {
    const row = h('div', { class: 'crsw' });
    const hex = h('input', {
      value: S.look[k],
      style: { width: '88px' },
      onChange: (e) => {
        if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(e.target.value)) set(e.target.value);
      },
    });
    const pick = h(
      'button',
      {
        class: 'cpbtn',
        title: 'Add a color with the color wheel',
        onClick: (e) =>
          colorPopup(e.currentTarget, S.look[k], {
            live: (c) => set(c, true),
            use: (c) => {
              if (!S.colors.includes(c) && !SWATCH.includes(c)) S.colors.push(c);
              set(c);
            },
          }),
      },
      '+'
    );
    function set(c, quiet) {
      S.look[k] = c;
      hex.value = c;
      if (!quiet) drawSw();
      rerender();
    }
    function drawSw() {
      row.replaceChildren(
        ...[...SWATCH, ...S.colors].map((c) =>
          h('i', {
            class: S.look[k].toLowerCase() === c.toLowerCase() ? 'on' : '',
            style: { background: c },
            title: c,
            onClick: () => set(c),
          })
        ),
        pick,
        hex
      );
    }
    drawSw();
    return h('div', {}, h('div', { class: 'l', style: { margin: '10px 0 4px' } }, label), row);
  };
  const fontChips = h(
    'div',
    { class: 'chips' },
    Object.keys(FONTS).map((f) =>
      h(
        'button',
        {
          class: 'c' + (S.look.font === f ? ' on' : ''),
          style: { fontFamily: FONTS[f] },
          onClick: (e) => {
            S.look.font = f;
            fontChips.querySelectorAll('.c').forEach((x) => x.classList.toggle('on', x === e.currentTarget));
            rerender();
          },
        },
        f
      )
    )
  );
  look.append(
    h('h3', { class: 'l', style: { marginTop: 0 } }, 'Look'),
    h('div', { class: 'hint' }, 'Changes show right away and are saved with this project.'),
    h('div', { class: 'l', style: { margin: '10px 0 4px' } }, 'Font'),
    fontChips,
    allSlider(),
    slider('Title', 'title', 30, 120),
    slider('Job names', 'heads', 14, 50),
    slider('People names', 'names', 20, 70),
    slider('Space between lines', 'gap', 0, 50),
    colorRow('Text color', 'fg'),
    colorRow('Background', 'bg'),
    h(
      'div',
      { class: 'btns' },
      h(
        'button',
        {
          class: 'ob2 sm',
          onClick: async () => {
            Object.assign(S.look, DEF_LOOK);
            await saveNow();
            redraw();
          },
        },
        'Reset'
      )
    )
  );
  // --- header ---
  const shapeSeg = h(
    'div',
    { class: 'seg' },
    Object.keys(SHAPES).map((s) =>
      h(
        'button',
        {
          class: S.shape === s ? 'on' : '',
          onClick: (e) => {
            S.shape = s;
            shapeSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === e.currentTarget));
            S.t = Math.min(S.t, 1);
            rerender();
          },
        },
        s
      )
    )
  );
  const layoutSeg = h(
    'div',
    { class: 'seg' },
    [
      ['center', 'Centered'],
      ['two', 'Two columns'],
    ].map(([k, t]) =>
      h(
        'button',
        {
          class: S.layout === k ? 'on' : '',
          onClick: (e) => {
            S.layout = k;
            layoutSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === e.currentTarget));
            rerender();
          },
        },
        t
      )
    )
  );
  const savePic = h(
    'button',
    {
      class: 'ob2',
      onClick: async () => {
        draw();
        const r = await api('savePng', proj.name + ' credits', cv.toDataURL('image/png'));
        if (r.ok) toast('Saved the picture.');
        else if (!r.cancelled) toast(r.error || 'The picture could not be saved.');
      },
    },
    'Save picture'
  );
  const send = h('button', { class: 'ob2', onClick: () => editorDialog() }, 'Send to an editor');
  // Two modes, so credits live in one place. The cast-and-crew list used to be a tab inside the
  // project, which meant two screens doing credits and a roll editor in each.
  K.crmode = K.crmode === 'list' ? 'list' : 'roll';
  const isList = K.crmode === 'list';
  // Shape, layout, Save picture and Send to an editor are all about the roll, so they are not
  // on screen while you are working on the list.
  page.append(createHeader({ title: 'Credits for', key, list, proj, onPick: redraw, right: isList ? [] : [savePic, send] }));
  const empty = !lines.length;
  // The two modes are the first choice on this screen, so they are the first thing on it and the
  // biggest. Shape and layout belong to the roll, so they sit under the switch, not above it.
  const modeChips = h('div', { class: 'crmode' });
  const listBox = h('div', {});
  const drawMode = async () => {
    modeChips.replaceChildren(
      ...[
        ['roll', 'Design the roll', 'How the credits look and move'],
        ['list', 'Cast and crew list', 'Who is in them, and what their title says'],
      ].map(([k, t, sub]) =>
        h(
          'button',
          {
            class: K.crmode === k ? 'on' : '',
            onClick: () => {
              K.crmode = k;
              redrawSaved();
            },
          },
          h('b', {}, t),
          h('span', {}, sub)
        )
      )
    );
  };
  const left = h(
    'div',
    { class: 'crleft' },
    empty
      ? h(
          'div',
          { class: 'empty big' },
          h('h3', {}, 'No credits yet'),
          h('p', {}, 'Add people to this project and select them for the credits. They show up here.')
        )
      : stage,
    bar
  );
  const right = h('div', { class: 'crside' }, look);
  await drawMode();
  page.append(modeChips);
  if (!isList)
    page.append(
      h(
        'div',
        { class: 'crrow' },
        h('span', { class: 'hint' }, 'Shape'),
        shapeSeg,
        h('span', { class: 'hint', style: { marginLeft: '14px' } }, 'Layout'),
        layoutSeg
      )
    );
  if (isList) {
    page.append(listBox);
    setKids(
      listBox,
      h(
        'div',
        { class: 'hint', style: { marginBottom: '8px' } },
        'Who is in the credits, what their title says, and which group they sit in. The roll uses whatever you set here.'
      ),
      await creditsTab(proj.id)
    );
    return page;
  }
  page.append(splitter({ left: right, right: left, key: 'credits', def: 330, min: 260, minRight: 420, side: 'left' }));
  // splitter puts the first area on the left; we want the preview on the left, so swap sides.
  const sp = page.querySelector('.split');
  sp.replaceChildren(left, sp.querySelector('.splitbar'), right);
  function editorDialog() {
    const o = { fcp: true, otio: true, txt: true, fps: 24, size: '1920x1080' };
    const cb = (k, t, sub) =>
      h(
        'label',
        { class: 'cb', style: { display: 'block', margin: '8px 0' } },
        h('input', { type: 'checkbox', checked: o[k], onChange: (e) => (o[k] = e.target.checked) }),
        ' ' + t,
        h('div', { class: 'hint', style: { marginLeft: '24px' } }, sub)
      );
    const fps = h(
      'select',
      { onChange: (e) => (o.fps = Number(e.target.value)) },
      [23.976, 24, 25, 29.97, 30].map((f) => h('option', { value: f, selected: f === 24 }, String(f)))
    );
    const size = h(
      'select',
      { onChange: (e) => (o.size = e.target.value) },
      ['1920x1080', '3840x2160', '1080x1920', '1080x1080'].map((s) => h('option', { value: s }, s.replace('x', ' by ')))
    );
    const m = modal(
      'Send credits to an editor',
      h(
        'div',
        {},
        h('div', { class: 'hint' }, 'Pick what to save. Komanda asks for a folder, then puts the files there.'),
        cb('fcp', 'Final Cut Pro (.fcpxml)', 'The credits as a title on a timeline.'),
        cb('otio', 'OpenTimelineIO (.otio)', 'One text clip per line. Other editors can read this.'),
        cb('txt', 'Plain text and font', 'The words, and the font you picked.'),
        h('div', { class: 'row' }, h('label', {}, 'Frame rate ', fps), h('label', {}, 'Picture size ', size)),
        h(
          'div',
          { class: 'note', style: { marginTop: '10px' } },
          'Premiere (.xml) and Avid (.aaf) files are not made yet. These files have not been tested in every editor.'
        ),
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                o.look = S.look;
                o.secs = Math.round(secsTotal());
                const r = await api('creditsEditor', proj.id, o);
                if (r.ok) {
                  toast('Saved ' + r.files.length + ' file' + (r.files.length === 1 ? '' : 's') + '.');
                  m();
                }
              },
            },
            'Save the files'
          )
        )
      )
    );
  }
  // A roll starts below the frame, so time zero is a black rectangle. That is right for the film
  // and wrong for a first look at the design, so open on the first thing that is actually on screen.
  function parkAtFirstLine() {
    draw();
    if (!lay || !lay.items.length || !total) return;
    const H = SHAPES[S.shape][1];
    S.t = Math.max(0, Math.min(0.3, (H * 0.68 + lay.items[0].y) / total));
  }
  setTimeout(() => {
    fit();
    parkAtFirstLine();
    sync();
  }, 30); // Stops itself once the page has been left: an element taken off the page reports a size of
  // nothing, which calls this one last time.
  const watch = new ResizeObserver(() => {
    if (!stage.isConnected) {
      watch.disconnect();
      return;
    }
    fit();
  });
  watch.observe(stage);
  return page;
}
