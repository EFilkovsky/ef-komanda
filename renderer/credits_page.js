// 1.7: Create Credits. Live picture, Look panel, player, Save picture, Send to an editor.
const SHAPES = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [1000, 1000], '4:5': [800, 1000], '4:3': [1200, 900], '21:9': [1470, 630] };
const FONTS = { Fraunces: 'Fraunces, serif', Inter: 'Inter, sans-serif', Classic: 'Georgia, serif', Typewriter: '"Courier New", monospace' };
const SWATCH = ['#ffffff', '#ece8e1', '#c8412b', '#ee6a52', '#f2c14e', '#6fb1e8', '#000000', '#0b0b0c', '#1b2a41'];
const DEF_LOOK = { font: 'Fraunces', title: 64, heads: 26, names: 34, gap: 14, fg: '#ece8e1', bg: '#0b0b0c' };

async function pageMakeCredits() {
  const key = 'mkcr'; const list = await api('projectsAll', {}); const proj = lastProject(key, list); const page = h('div', { class: 'page cs' });
  const redraw = () => go(key);
  if (!proj) { page.append(createHeader({ title: 'Credits for', key, list, proj, onPick: redraw }), h('div', { class: 'empty big' }, h('h3', {}, 'No projects yet'), h('p', {}, 'Make a project first. Then its credits show up here.'), h('button', { class: 'go', onClick: () => go('projects') }, 'Go to Projects'))); return page; }
  const R = await api('rollGet', proj.id); const lines = await api('creditsFlat', proj.id);
  const S = { look: { ...DEF_LOOK, ...(R.look || {}) }, shape: SHAPES[R.shape] ? R.shape : '16:9', layout: R.layout || 'center', colors: R.colors || [], t: 0, dir: 1, playing: false, speed: 1, loop: false };
  let saveT; const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { R.look = S.look; R.shape = S.shape; R.layout = S.layout; R.colors = S.colors; api('rollSave', proj.id, R); }, 400); };
  const cv = h('canvas', { class: 'crcv' }); const stage = h('div', { class: 'crstage' }, cv);
  let total = 1;
  function layoutLines(ctx, W) {
    const L = S.look; const ff = FONTS[L.font]; const out = []; let y = 0; const two = S.layout === 'two';
    for (const l of lines) {
      if (l.k === 'title') { out.push({ f: `700 ${L.title}px ${ff}`, c: 'c', t: l.t, y: y + L.title }); y += L.title * 1.5 + L.gap; }
      else if (l.k === 'head') { out.push({ f: `600 ${L.heads}px ${ff}`, c: 'c', t: l.t.toUpperCase(), y: y + L.heads, dim: true, sp: true }); y += L.heads * 1.6 + L.gap; }
      else if (l.k === 'gap') y += L.gap * 2.5;
      else if (l.k === 'line') { out.push({ f: `400 ${L.names}px ${ff}`, c: 'c', t: l.t, y: y + L.names }); y += L.names * 1.3 + L.gap * 0.4; }
      else if (two) { out.push({ f: `400 ${L.names * .7}px ${ff}`, c: 'r', t: l.role, y: y + L.names, dim: true }); out.push({ f: `500 ${L.names}px ${ff}`, c: 'l', t: l.name, y: y + L.names }); y += L.names * 1.3 + L.gap * 0.4; }
      else { if (l.role) { out.push({ f: `400 ${L.names * .6}px ${ff}`, c: 'c', t: l.role, y: y + L.names * .6, dim: true }); y += L.names * .75; } out.push({ f: `500 ${L.names}px ${ff}`, c: 'c', t: l.name, y: y + L.names }); y += L.names * 1.25 + L.gap * 0.5; }
    }
    return { items: out, h: y };
  }
  let lay = null;
  function draw(forPng) {
    const [W, H] = SHAPES[S.shape]; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const ctx = cv.getContext('2d'); const L = S.look;
    ctx.fillStyle = L.bg; ctx.fillRect(0, 0, W, H);
    lay = layoutLines(ctx, W); total = lay.h + H; const off = H - S.t * total; const mid = W / 2;
    ctx.fillStyle = L.fg; ctx.textBaseline = 'alphabetic';
    for (const it of lay.items) {
      const y = it.y + off; if (y < -100 || y > H + 100) continue; ctx.font = it.f; ctx.globalAlpha = it.dim ? .7 : 1;
      if (it.sp) { try { ctx.letterSpacing = '4px'; } catch (e) {} } else { try { ctx.letterSpacing = '0px'; } catch (e) {} }
      ctx.textAlign = it.c === 'c' ? 'center' : it.c === 'r' ? 'right' : 'left'; const x = it.c === 'c' ? mid : it.c === 'r' ? mid - 20 : mid + 20; ctx.fillText(it.t, x, y);
    }
    ctx.globalAlpha = 1;
  }
  function fit() { const w = stage.clientWidth, hh = stage.clientHeight; const [W, H] = SHAPES[S.shape]; const k = Math.min((w - 24) / W, (hh - 24) / H, 1.4); cv.style.width = W * k + 'px'; cv.style.height = H * k + 'px'; }
  const scrub = h('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'crscrub' }); const tlab = h('span', { class: 'hint', style: { minWidth: '88px', textAlign: 'right' } }, '0:00');
  const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const secsTotal = () => Math.max(8, total / 70 / S.speed);
  let last = 0; const playBtn = h('button', { class: 'ob2 sm acc', onClick: () => { S.dir = 1; if (S.t >= 1) S.t = 0; setPlay(true); } }, 'Play');
  function setPlay(on) { S.playing = on; last = performance.now(); if (on) requestAnimationFrame(tick); }
  function tick(now) {
    if (!S.playing || !cv.isConnected) { S.playing = false; return; }
    const dt = (now - last) / 1000; last = now; S.t += S.dir * dt * S.speed * 70 / total;
    if (S.t >= 1 || S.t <= 0) { if (S.loop) { S.t = S.dir > 0 ? 0 : 1; } else { S.t = Math.max(0, Math.min(1, S.t)); S.playing = false; } }
    sync(); if (S.playing) requestAnimationFrame(tick);
  }
  function sync() { draw(); scrub.value = Math.round(S.t * 1000); tlab.textContent = fmt(S.t * total / 70 / S.speed) + ' / ' + fmt(total / 70 / S.speed); }
  scrub.addEventListener('input', () => { S.t = scrub.value / 1000; setPlay(false); sync(); });
  const btn = (t, fn, cls = '') => h('button', { class: 'ob2 sm ' + cls, onClick: fn }, t);
  const bar = h('div', { class: 'crbar' }, btn('Restart', () => { S.t = 0; S.dir = 1; sync(); }), btn('Reverse', () => { S.dir = -1; if (S.t <= 0) S.t = 1; setPlay(true); }), playBtn, btn('Pause', () => setPlay(false)), btn('Jump to end', () => { S.t = 1; setPlay(false); sync(); }), scrub, tlab,
    h('div', { class: 'seg' }, [['Slow', .5], ['Normal', 1], ['Fast', 2]].map(([t, v]) => { const b = h('button', { class: S.speed === v ? 'on' : '', onClick: () => { S.speed = v; bar.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); sync(); } }, t); return b; })),
    h('label', { class: 'cb' }, h('input', { type: 'checkbox', onChange: (e) => (S.loop = e.target.checked) }), ' Loop'));
  // --- Look panel ---
  const look = h('div', { class: 'crlook' });
  const rerender = () => { fit(); sync(); persist(); };
  const slider = (label, k, min, max) => { const v = h('b', {}, String(S.look[k])); return h('div', { class: 'crsl' }, h('span', {}, label), h('input', { type: 'range', min, max, value: S.look[k], onInput: (e) => { S.look[k] = Number(e.target.value); v.textContent = e.target.value; rerender(); } }), v); };
  const colorRow = (label, k) => {
    const row = h('div', { class: 'crsw' }); const hex = h('input', { value: S.look[k], style: { width: '88px' }, onChange: (e) => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) set(e.target.value); } });
    const pick = h('input', { type: 'color', value: S.look[k], title: 'Pick any color', onInput: (e) => set(e.target.value), onChange: (e) => { if (!S.colors.includes(e.target.value) && !SWATCH.includes(e.target.value)) { S.colors.push(e.target.value); persist(); drawSw(); } } });
    function set(c) { S.look[k] = c; hex.value = c; pick.value = c; drawSw(); rerender(); }
    function drawSw() { row.replaceChildren(...[...SWATCH, ...S.colors].map((c) => h('i', { class: S.look[k].toLowerCase() === c.toLowerCase() ? 'on' : '', style: { background: c }, title: c, onClick: () => set(c) })), pick, hex); }
    drawSw(); return h('div', {}, h('div', { class: 'l', style: { margin: '10px 0 4px' } }, label), row);
  };
  const fontChips = h('div', { class: 'chips' }, Object.keys(FONTS).map((f) => h('button', { class: 'c' + (S.look.font === f ? ' on' : ''), style: { fontFamily: FONTS[f] }, onClick: (e) => { S.look.font = f; fontChips.querySelectorAll('.c').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); rerender(); } }, f)));
  look.append(h('h3', { class: 'l', style: { marginTop: 0 } }, 'Look'), h('div', { class: 'hint' }, 'Changes show right away and are saved with this project.'), h('div', { class: 'l', style: { margin: '10px 0 4px' } }, 'Font'), fontChips,
    slider('Title', 'title', 30, 120), slider('Job names', 'heads', 14, 50), slider('People names', 'names', 20, 70), slider('Space between lines', 'gap', 0, 50), colorRow('Text color', 'fg'), colorRow('Background', 'bg'),
    h('div', { class: 'btns' }, h('button', { class: 'ob2 sm', onClick: () => { Object.assign(S.look, DEF_LOOK); persist(); redraw(); } }, 'Reset')));
  // --- header ---
  const shapeSeg = h('div', { class: 'seg' }, Object.keys(SHAPES).map((s) => h('button', { class: S.shape === s ? 'on' : '', onClick: (e) => { S.shape = s; shapeSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); S.t = Math.min(S.t, 1); rerender(); } }, s)));
  const layoutSeg = h('div', { class: 'seg' }, [['center', 'Centered'], ['two', 'Two columns']].map(([k, t]) => h('button', { class: S.layout === k ? 'on' : '', onClick: (e) => { S.layout = k; layoutSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); rerender(); } }, t)));
  const savePic = h('button', { class: 'ob2', onClick: async () => { draw(); const r = await api('savePng', proj.name + ' credits', cv.toDataURL('image/png')); if (r.ok) toast('Saved the picture.'); } }, 'Save picture');
  const send = h('button', { class: 'ob2', onClick: () => editorDialog() }, 'Send to an editor');
  page.append(createHeader({ title: 'Credits for', key, list, proj, onPick: redraw, right: [savePic, send] }),
    h('div', { class: 'crrow' }, h('span', { class: 'hint' }, 'Shape'), shapeSeg, h('span', { class: 'hint', style: { marginLeft: '14px' } }, 'Layout'), layoutSeg));
  const empty = !lines.length;
  const left = h('div', { class: 'crleft' }, empty ? h('div', { class: 'empty big' }, h('h3', {}, 'No credits yet'), h('p', {}, 'Add people to this project and tick them for the credits. They show up here.')) : stage, bar);
  const right = h('div', { class: 'crside' }, look);
  page.append(splitter({ left: right, right: left, key: 'credits', def: 330, min: 260, minRight: 420, side: 'left' }));
  // splitter puts the first area on the left; we want the preview on the left, so swap sides.
  const sp = page.querySelector('.split'); sp.replaceChildren(left, sp.querySelector('.splitbar'), right);
  left.classList.remove('splitfix'); right.classList.add('splitfix'); left.classList.add('splitflex');
  function editorDialog() {
    const o = { fcp: true, otio: true, txt: true, fps: 24, size: '1920x1080' }; const cb = (k, t, sub) => h('label', { class: 'cb', style: { display: 'block', margin: '8px 0' } }, h('input', { type: 'checkbox', checked: o[k], onChange: (e) => (o[k] = e.target.checked) }), ' ' + t, h('div', { class: 'hint', style: { marginLeft: '24px' } }, sub));
    const fps = h('select', { onChange: (e) => (o.fps = Number(e.target.value)) }, [23.976, 24, 25, 29.97, 30].map((f) => h('option', { value: f, selected: f === 24 }, String(f)))); const size = h('select', { onChange: (e) => (o.size = e.target.value) }, ['1920x1080', '3840x2160', '1080x1920', '1080x1080'].map((s) => h('option', { value: s }, s.replace('x', ' by '))));
    const m = modal('Send credits to an editor', h('div', {}, h('div', { class: 'hint' }, 'Pick what to save. Komanda asks for a folder, then puts the files there.'),
      cb('fcp', 'Final Cut Pro (.fcpxml)', 'The credits as a title on a timeline.'), cb('otio', 'OpenTimelineIO (.otio)', 'One text clip per line. Other editors can read this.'), cb('txt', 'Plain text and font', 'The words, and the font you picked.'),
      h('div', { class: 'row' }, h('label', {}, 'Frame rate ', fps), h('label', {}, 'Picture size ', size)),
      h('div', { class: 'note', style: { marginTop: '10px' } }, 'Premiere (.xml) and Avid (.aaf) files are not made yet. These files have not been tested in every editor.'),
      h('div', { class: 'btns' }, h('button', { class: 'go', onClick: async () => { o.look = S.look; const r = await api('creditsEditor', proj.id, o); if (r.ok) { toast('Saved ' + r.files.length + ' file' + (r.files.length === 1 ? '' : 's') + '.'); m(); } } }, 'Save the files'))));
  }
  setTimeout(() => { fit(); sync(); }, 30); new ResizeObserver(() => { fit(); }).observe(stage);
  return page;
}
