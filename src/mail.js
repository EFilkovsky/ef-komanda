// Sending call sheets: profile, signatures, recipients, and the two ways to send.
const fs = require('fs');
const core = require('./core');
const D = require('./data');
const { state } = core;

let sessionPass = '';
const DEF_PROFILE = {
  first: '',
  mi: '',
  last: '',
  title: '',
  company: '',
  email: '',
  phone: '',
  website: '',
  copyMe: true,
  bcc: true,
  attachPdf: true,
  attachDoc: false,
  addSig: true,
  sigId: '',
  sigs: [],
  smtp: { provider: 'gmail', host: '', port: 587, user: '', pass: '' },
};
const PROVIDERS = {
  gmail: { host: 'smtp.gmail.com', port: 465, secure: true },
  outlook: { host: 'smtp-mail.outlook.com', port: 587, secure: false },
  m365: { host: 'smtp.office365.com', port: 587, secure: false },
};

function profileGet(api) {
  const p = api.prefGet('profile') || {};
  const smtp = { ...DEF_PROFILE.smtp, ...(p.smtp || {}) };
  const out = { ...DEF_PROFILE, ...p, smtp: { ...smtp, pass: '' } };
  out.smtp.hasPass = !!smtp.pass || !!sessionPass;
  out.smtp.canSave = !!state.platform.safe;
  return out;
}
function profileSave(api, patch) {
  const cur = api.prefGet('profile') || {};
  const next = { ...cur, ...patch };
  if (patch.smtp) {
    const old = cur.smtp || {};
    next.smtp = { ...old, ...patch.smtp };
    delete next.smtp.hasPass;
    delete next.smtp.canSave;
    if (patch.smtp.clearPass) sessionPass = '';
    if (patch.smtp.pass) {
      sessionPass = patch.smtp.pass;
      const sp = state.platform.safe;
      next.smtp.pass = sp ? sp.encrypt(patch.smtp.pass).toString('base64') : '';
    } else if (patch.smtp.pass === '' || patch.smtp.pass === undefined) next.smtp.pass = old.pass || '';
    if (patch.smtp.clearPass) next.smtp.pass = '';
    delete next.smtp.clearPass;
  }
  api.prefSet('profile', next);
  return { ok: true };
}
const smtpPass = (api, typed) => {
  if (typed) return typed;
  if (sessionPass) return sessionPass;
  const p = (api.prefGet('profile') || {}).smtp || {};
  if (!p.pass || !state.platform.safe) return '';
  try {
    return state.platform.safe.decrypt(Buffer.from(p.pass, 'base64'));
  } catch {
    return '';
  }
};

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// Everyone on the call sheet, with an email when we can find one in People.
function recipients(data) {
  data = data || {}; // called across IPC: a missing sheet is an empty list, not a crash
  const all = D.q('SELECT id,name,first,mi,last,email FROM people WHERE archived=0');
  const byName = new Map();
  const put = (k, p) => {
    if (!k) return;
    const a = byName.get(k) || [];
    if (!a.includes(p)) a.push(p);
    byName.set(k, a);
  };
  for (const p of all) {
    put(norm(p.name), p);
    put(norm([p.first, p.mi, p.last].filter(Boolean).join(' ')), p);
    put(norm(`${p.first} ${p.last}`), p);
  }
  const find = (k) => {
    const a = byName.get(k);
    return a && a.length === 1 ? a[0] : null;
  };
  const rows = [];
  const add = (r, kind) => {
    const full = [r.first, r.mi, r.last].filter(Boolean).join(' ');
    const name = full || r.pick || '';
    if (!name) return;
    const p = find(norm(full)) || find(norm(r.pick)) || find(norm(`${r.first} ${r.last}`));
    rows.push({
      kind,
      name,
      job: kind === 'cast' ? r.character || 'Cast' : r.position || r.dept || 'Crew',
      email: ((p && p.email) || r.email || '').trim(),
    });
  };
  for (const r of data.cast || []) add(r, 'cast');
  for (const r of data.crew || []) add(r, 'crew');
  const seen = new Set();
  return rows.filter((r) => {
    const k = norm(r.name) + '|' + r.kind;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
const stripHtml = (h) =>
  String(h || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<li>/gi, '- ')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
// Turn data-URL pictures into attachments the email can show inline.
function inlineImages(html) {
  const atts = [];
  let n = 0;
  const out = String(html || '').replace(/<img([^>]*?)src="data:(image\/[a-z+]+);base64,([^"]+)"([^>]*)>/gi, (m, a, type, b64, z) => {
    const cid = `img${++n}@komanda`;
    atts.push({
      filename: `picture${n}.${type.split('/')[1].replace('jpeg', 'jpg')}`,
      content: Buffer.from(b64, 'base64'),
      cid,
      contentType: type,
    });
    return `<img${a}src="cid:${cid}"${z}>`;
  });
  return { html: out, atts };
}
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e || '');
function plan(o) {
  // o: { to:[emails], bcc:bool, me, copyMe, subject, html }
  const to = [...new Set((o.to || []).filter(emailOk))];
  const me = emailOk(o.me) ? o.me : '';
  if (!to.length) return { error: 'Pick at least one person who has an email address.' };
  return { to, me };
}
async function sendSmtp(api, o) {
  const pl = plan(o);
  if (pl.error) return { ok: false, error: pl.error };
  const prof = api.prefGet('profile') || {};
  const saved = { ...DEF_PROFILE.smtp, ...(prof.smtp || {}) };
  const s = { ...saved, ...(o.smtp || {}) };
  const serverOf = (x) => PROVIDERS[x.provider] || { host: x.host, port: Number(x.port) || 587, secure: Number(x.port) === 465 };
  // The saved password belongs to the saved server and sign-in. Anything else must bring its own.
  const sameServer =
    String(serverOf(s).host || '').toLowerCase() === String(serverOf(saved).host || '').toLowerCase() &&
    (s.user || o.me || '') === (saved.user || o.me || '');
  const pass = (o.smtp && o.smtp.pass) || (sameServer ? smtpPass(api, '') : '');
  if (!s.user && !o.me) return { ok: false, error: 'Add your email in My profile first.' };
  if (!pass) return { ok: false, error: 'Add your email app password in My profile first.' };
  const pv = serverOf(s);
  if (!pv.host) return { ok: false, error: 'Add the mail server name in My profile.' };
  let nm;
  try {
    nm = require('nodemailer');
  } catch {
    return { ok: false, error: 'The mail part is missing from this copy of Komanda.' };
  }
  const tr = nm.createTransport({
    host: pv.host,
    port: pv.port,
    secure: pv.secure,
    requireTLS: !pv.secure,
    auth: { user: s.user || o.me, pass },
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
  });
  const files = [];
  for (const f of o.files || []) {
    try {
      await fs.promises.access(f);
      files.push(f);
    } catch {
      /* gone: R07 makes the screen say so before sending */
    }
  }
  const im = inlineImages(o.html);
  const attachments = [...im.atts, ...files.map((f) => ({ path: f }))];
  const from = { name: o.fromName || '', address: s.user || o.me };
  const base = { from, subject: o.subject || '', html: im.html, text: stripHtml(o.html), attachments };
  try {
    let info;
    if (o.bcc) {
      info = await tr.sendMail({ ...base, to: pl.me || from.address, bcc: pl.to.filter((x) => x !== pl.me) });
    } else {
      info = await tr.sendMail({ ...base, to: pl.to, bcc: o.copyMe !== false && pl.me && !pl.to.includes(pl.me) ? [pl.me] : undefined });
    }
    return { ok: true, sent: pl.to.length, accepted: (info.accepted || []).length, copy: !!pl.me };
  } catch (e) {
    return { ok: false, error: friendly(e) };
  }
}
function friendly(e) {
  const m = String((e && e.message) || e);
  if (/535|Invalid login|Username and Password|AUTH/i.test(m))
    return 'The mail server did not accept your email and app password. For Gmail, use an app password, not your normal password.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout/i.test(m))
    return 'Could not reach the mail server. Check your internet and the server name.';
  return 'Sending failed: ' + m;
}
// "Open my email app": a mailto link. It cannot carry a picture or a file, so the app also saves the PDF and copies the message.
function mailtoUrl(o) {
  const pl = plan(o);
  if (pl.error) return { error: pl.error };
  const q = [];
  const subj = encodeURIComponent(o.subject || '');
  q.push('subject=' + subj);
  const body = encodeURIComponent(stripHtml(o.html));
  q.push('body=' + body);
  let to = pl.me;
  let bcc = pl.to.filter((x) => x !== pl.me);
  if (!o.bcc) {
    to = pl.to.join(',');
    bcc = o.copyMe !== false && pl.me && !pl.to.includes(pl.me) ? [pl.me] : [];
  }
  if (bcc.length) q.push('bcc=' + encodeURIComponent(bcc.join(',')));
  let url = 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@').replace(/%2C/g, ',') + '?' + q.join('&');
  let trimmed = false;
  if (url.length > 1900) {
    url =
      'mailto:' +
      encodeURIComponent(to).replace(/%40/g, '@').replace(/%2C/g, ',') +
      '?subject=' +
      subj +
      (bcc.length ? '&bcc=' + encodeURIComponent(bcc.join(',')) : '');
    trimmed = true;
  }
  if (url.length > 1900) {
    url = 'mailto:?subject=' + subj;
    trimmed = 'all';
  }
  return { url, trimmed, to, bcc };
}
module.exports = { profileGet, profileSave, recipients, sendSmtp, mailtoUrl };
