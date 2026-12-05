// Splits and joins names. Stored name stays "First MI Last" so the other EF apps keep working.
const clean = (s) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
function splitName(full) {
  const t = clean(full).split(' ').filter(Boolean);
  if (!t.length) return { first: '', mi: '', last: '' };
  if (t.length === 1) return { first: t[0], mi: '', last: '' };
  const last = t[t.length - 1];
  const mid = t.slice(1, -1);
  if (mid.length === 1 && /^[A-Za-z]\.?$/.test(mid[0])) return { first: t[0], mi: mid[0].replace('.', '').toUpperCase(), last };
  return { first: [t[0], ...mid].join(' '), mi: '', last };
}
const joinName = (first, mi, last) => [clean(first), clean(mi).replace('.', ''), clean(last)].filter(Boolean).join(' ');
const key = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
// Two names may be the same person when first and last match and the middle initials do not disagree.
function sameName(a, b) {
  const x = a.first !== undefined && a.first !== null ? a : { ...splitName(a.name), name: a.name };
  const y = b.first !== undefined && b.first !== null ? b : { ...splitName(b.name), name: b.name };
  if (!key(x.first) || !key(y.first)) return key(a.name) && key(a.name) === key(b.name) ? 'exact' : '';
  if (key(x.first) !== key(y.first) || key(x.last) !== key(y.last)) return '';
  const mx = key(x.mi)[0] || '',
    my = key(y.mi)[0] || '';
  if (mx === my) return 'exact';
  if (!mx || !my) return 'initial';
  return '';
}
// Whether two names can be one person written two ways: "Ada Vance", "A. Vance" and "Ada M. Vance"
// can; "Cy Moss" and "Cleo Reed" cannot, and nor can "Ada Vance" and "Ada Moss". The surnames are the
// same, the first names are the same or one is the initial of the other, and the middle initials do
// not disagree. An import trusts a shared phone number or email only when the names agree as well.
function namesAgree(a, b) {
  if (sameName(a, b)) return true;
  const x = a.first !== undefined && a.first !== null ? a : splitName(a.name);
  const y = b.first !== undefined && b.first !== null ? b : splitName(b.name);
  const f = key(x.first),
    g = key(y.first);
  if (!f || !g || key(x.last) !== key(y.last)) return false;
  const mx = key(x.mi)[0] || '',
    my = key(y.mi)[0] || '';
  if (mx && my && mx !== my) return false;
  return (f.length === 1 && g[0] === f) || (g.length === 1 && f[0] === g);
}
// Windows refuses \ / : * ? " < > | in a file name, refuses a trailing dot or space, and keeps a
// handful of device names reserved. Everything that builds a file name from a project or person
// goes through here.
const safeName = (s, fallback = 'Untitled') =>
  String(s == null ? '' : s)
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.\s]+$/, '')
    .replace(/^(CON|PRN|AUX|NUL|COM\d|LPT\d)$/i, '_$1')
    .slice(0, 120)
    .trim() || fallback;

module.exports = { splitName, joinName, sameName, namesAgree, key, safeName };
