// Small helpers shared by every screen.
const K = { status: null, page: 'people', param: null, theme: 'eyal', apps: [] };
const api = (name, ...a) => window.komanda.call(name, ...a);
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (v === true) el.setAttribute(k, ''); else el.setAttribute(k, v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const $ = (s, r = document) => r.querySelector(s);
function mount(node) { const a = $('#app'); a.replaceChildren(node); }
function toast(msg, ms = 2600) { const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), ms); }
const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
const fdate = (d) => { if (!d) return ''; const x = new Date(d.length === 10 ? d + 'T12:00:00' : d); return x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const plural = (n, a, b) => `${n} ${n === 1 ? a : b || a + 's'}`;
function modal(title, body, { wide, onClose } = {}) {
  const shade = h('div', { class: 'shade' }); const box = h('div', { class: 'modal' + (wide ? ' wide' : '') }, h('h3', {}, title), body);
  shade.append(box); document.body.append(shade);
  const close = () => { shade.remove(); onClose && onClose(); };
  shade.addEventListener('mousedown', (e) => { if (e.target === shade) close(); });
  return close;
}
function confirmBox(title, text, yes = 'Yes', no = 'Cancel') {
  return new Promise((res) => { let close; const body = h('div', {}, h('p', { class: 'sub' }, text), h('div', { class: 'btns' }, h('button', { class: 'go', onClick: () => { close(); res(true); } }, yes), h('a', { class: 'lnk', onClick: () => { close(); res(false); } }, no)));
    close = modal(title, body, { onClose: () => res(false) }); });
}
function askBox(title, label, value = '', ok = 'Save') {
  return new Promise((res) => { let close; const inp = h('input', { value, onKeydown: (e) => { if (e.key === 'Enter') { close(); res(inp.value.trim()); } } });
    close = modal(title, h('div', {}, h('label', {}, label), inp, h('div', { class: 'btns' }, h('button', { class: 'go', onClick: () => { close(); res(inp.value.trim()); } }, ok), h('a', { class: 'lnk', onClick: () => { close(); res(null); } }, 'Cancel'))), { onClose: () => res(null) });
    setTimeout(() => inp.focus(), 30); });
}
function menu(anchor, items) {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect(); const m = h('div', { class: 'menu', style: { left: Math.min(r.left, innerWidth - 240) + 'px', top: r.bottom + 4 + 'px' } });
  for (const it of items) m.append(h('div', { class: 'cb', style: { padding: '5px 8px' }, onClick: () => { if (!it.keep) m.remove(); it.run(); } }, it.check != null ? h('input', { type: 'checkbox', checked: it.check ? true : null }) : null, it.label));
  document.body.append(m); setTimeout(() => document.addEventListener('mousedown', function f(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', f); } }), 0); return m;
}
function link(url, text) { return h('a', { onClick: () => api('openUrl', url) }, text); }
async function need(res, ok) { if (res && res.ok === false) { if (!res.cancelled) toast(res.error || 'Something went wrong.'); return false; } ok && ok(res); return true; }
const initials = (n) => String(n || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
function avatar(kind, id, name, onClick) {
  const a = h('div', { class: 'avatar', onClick }, initials(name));
  api('photoGet', kind, id).then((u) => { if (u) a.replaceChildren(h('img', { src: u })); }); return a;
}
function pickImage() {
  return new Promise((res) => { const i = h('input', { type: 'file', accept: 'image/*' }); i.onchange = () => { const f = i.files[0]; if (!f) return res(null);
    const img = new Image(); img.onload = () => { const s = 256 / Math.min(img.width, img.height), w = img.width * s, hh = img.height * s; const c = document.createElement('canvas'); c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (256 - w) / 2, (256 - hh) / 2, w, hh); res(c.toDataURL('image/jpeg', .85)); }; img.src = URL.createObjectURL(f); }; i.click(); });
}
const debounce = (fn, ms = 120) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
function copyText(t) { navigator.clipboard.writeText(t).then(() => toast('Copied.')); }
