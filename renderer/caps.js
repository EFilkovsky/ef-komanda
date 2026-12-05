// Standard US capitalisation for things people type in a hurry: names, cities,
// project and location names, jobs, departments and tags.
//
// The guiding rule is to fix what is plainly unconsidered and leave alone what is
// plainly deliberate. "john smith" and "JOHN SMITH" are someone not bothering;
// "McDonald", "DeVito" and "iPhone" are someone typing carefully. So a word that
// already carries a capital inside it is never touched.

// Loaded two ways: required by the main process, and as a plain script in the window,
// where only the three public functions are put on the global and the rest stays private.
(function (root) {
  // Lower case inside a title, but never as the first or last word. The second row is
  // the particles that run through surnames: "Ludwig van Beethoven", not "Van Beethoven".
  // They follow the same rule, so a name that opens with one still gets its capital.
  const SMALL = new Set([
    'a',
    'an',
    'and',
    'as',
    'at',
    'but',
    'by',
    'for',
    'from',
    'in',
    'into',
    'nor',
    'of',
    'off',
    'on',
    'onto',
    'or',
    'over',
    'per',
    'the',
    'to',
    'up',
    'v',
    'via',
    'vs',
    'with',
    'van',
    'von',
    'der',
    'den',
    'de',
    'del',
    'della',
    'di',
    'da',
    'du',
    'la',
    'le',
    'ter',
    'ten',
    'bin',
    'ibn',
    'al',
  ]);

  // Stay in capitals wherever they appear. Mostly the trade's own shorthand.
  const ALLCAPS = new Set([
    'dp',
    'dop',
    'ad',
    'pa',
    'ac',
    'dit',
    'upm',
    'vfx',
    'sfx',
    'adr',
    'bts',
    'epk',
    'ui',
    'ux',
    'tv',
    'av',
    'hd',
    'uhd',
    'hdr',
    'usa',
    'uk',
    'llc',
    'inc',
    'ltd',
    'ii',
    'iii',
    'iv',
    'vii',
    'viii',
    'ix',
    'xii',
    'nyc',
    'bbc',
    'hbo',
    'bmw',
  ]);
  // Not in the list on purpose: la, co, vi, xi and led are also parts of ordinary names
  // ("de la Cruz", "Co-producer", "Vi Nguyen", "Xi Chen", "Led Zeppelin").

  // Name prefixes that carry a capital on the letter after them.
  const MAC = /^(ma?c)([a-z])(.*)$/i; // McDonald, MacGregor
  const OAP = /^(o)'([a-z])(.*)$/i; // O'Brien

  const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : w);

  // Already-deliberate casing: a capital anywhere but the first letter.
  const deliberate = (w) => /[A-Z]/.test(w.slice(1));

  function word(w, { first, last, single }) {
    if (!w) return w;
    const bare = w.replace(/[^A-Za-z']/g, '');
    if (!bare) return w; // pure punctuation or digits

    const lower = w.toLowerCase();
    if (ALLCAPS.has(lower.replace(/[^a-z]/g, ''))) return w.toUpperCase();

    // A single-word field gets its first letter capitalised and nothing else disturbed.
    if (single) return deliberate(w) ? w : cap(w);

    if (deliberate(w)) return w; // McDonald, DeVito, iPhone
    if (!first && !last && SMALL.has(lower)) return lower;

    let out = cap(lower);
    const mc = out.match(MAC);
    if (mc && bare.length > 3) out = cap(mc[1].toLowerCase()) + mc[2].toUpperCase() + mc[3];
    const ob = out.match(OAP);
    if (ob) out = "O'" + ob[2].toUpperCase() + ob[3];
    return out;
  }

  // Split on spaces but keep hyphens and slashes as joiners, so "smith-jones" and
  // "grip/electric" each get both halves capitalised.
  function piece(p, pos) {
    return p
      .split(/([-/])/)
      .map((part, i) => (/[-/]/.test(part) ? part : word(part, i === 0 ? pos : { ...pos, first: false, last: false })))
      .join('');
  }

  // In a street, road numbers keep their capitals: "US-6", "SR 487", "PA-487", "I-81", "RR 2". So do
  // the two-letter compass points ("NE") and the "PO" of "PO Box". A street written all in capitals is
  // folded down like any other shouting, and these come back up. A state's code makes a road number
  // too ("PA-487", "NY 17"), but before a number with a space between, a code that is also an English
  // word ("4 or 5") stays a word.
  const ROAD = new Set(['us', 'sr', 'cr', 'rt', 'rte', 'rr', 'hc', 'i', 'sh', 'fm']);
  const WORDS = new Set(['al', 'co', 'de', 'hi', 'id', 'in', 'la', 'ma', 'me', 'mo', 'oh', 'ok', 'or']);
  const COMPASS = new Set(['ne', 'nw', 'se', 'sw']);
  function streetCaps(parts) {
    const codes = new Set(Object.values(STATE_CODE).map((c) => c.toLowerCase()));
    return parts.map((p, i) => {
      const low = p.toLowerCase();
      const next = parts[i + 1] || '';
      const joined = /^([a-z]{1,3})(-\d.*)$/i.exec(p);
      if (joined && (ROAD.has(joined[1].toLowerCase()) || codes.has(joined[1].toLowerCase()))) return joined[1].toUpperCase() + joined[2];
      if ((ROAD.has(low) || (codes.has(low) && !WORDS.has(low))) && /^\d/.test(next)) return p.toUpperCase();
      if (COMPASS.has(low.replace(/[.,]$/, ''))) return p.toUpperCase();
      if (low === 'po' && /^box\b/i.test(next)) return 'PO';
      return p;
    });
  }

  /**
   * fixCase(text, opts)
   *   single: true  -> capitalise the first letter only (a one-word field)
   *   single: false -> standard US title case across the whole value
   *   street: true  -> the same, keeping road numbers and compass points in capitals
   * Returns the text unchanged when there is nothing sensible to do.
   */
  function fixCase(text, opts = {}) {
    if (typeof text !== 'string') return text;
    let t = text.trim();
    if (!t) return text;
    // SHOUTING is the one kind of capital that is not deliberate. It is what a
    // contacts export hands you. Fold it down first, then treat it as plain text,
    // so "MCDONALD" can come back as "McDonald" rather than "Mcdonald".
    if (/[A-Z]/.test(t) && !/[a-z]/.test(t)) t = t.toLowerCase();
    // Anything still carrying both cases was typed by someone paying attention:
    // "van Beethoven", "McDonald", "DeVito", "iPhone". Leave the whole value be.
    // This matters most for a surname field on its own, where "van Beethoven"
    // would otherwise be read as a first word and given a capital it should not have.
    else if (/[a-z]/.test(t) && /[A-Z]/.test(t)) return text;
    if (opts.single) {
      const w = t.split(/\s+/);
      return w.map((x, i) => (i === 0 ? word(x, { single: true }) : x)).join(' ');
    }
    const parts = t.split(/\s+/);
    const out = parts.map((p, i) => piece(p, { first: i === 0, last: i === parts.length - 1 }));
    return (opts.street ? streetCaps(out) : out).join(' ');
  }

  // A US state is two letters, always capitals. A state written out in full becomes its code,
  // which is what every address box in the app holds. Anything else is left as a name.
  const STATE_CODE = {
    alabama: 'AL',
    alaska: 'AK',
    arizona: 'AZ',
    arkansas: 'AR',
    california: 'CA',
    colorado: 'CO',
    connecticut: 'CT',
    delaware: 'DE',
    'district of columbia': 'DC',
    florida: 'FL',
    georgia: 'GA',
    hawaii: 'HI',
    idaho: 'ID',
    illinois: 'IL',
    indiana: 'IN',
    iowa: 'IA',
    kansas: 'KS',
    kentucky: 'KY',
    louisiana: 'LA',
    maine: 'ME',
    maryland: 'MD',
    massachusetts: 'MA',
    michigan: 'MI',
    minnesota: 'MN',
    mississippi: 'MS',
    missouri: 'MO',
    montana: 'MT',
    nebraska: 'NE',
    nevada: 'NV',
    'new hampshire': 'NH',
    'new jersey': 'NJ',
    'new mexico': 'NM',
    'new york': 'NY',
    'north carolina': 'NC',
    'north dakota': 'ND',
    ohio: 'OH',
    oklahoma: 'OK',
    oregon: 'OR',
    pennsylvania: 'PA',
    'rhode island': 'RI',
    'south carolina': 'SC',
    'south dakota': 'SD',
    tennessee: 'TN',
    texas: 'TX',
    utah: 'UT',
    vermont: 'VT',
    virginia: 'VA',
    washington: 'WA',
    'west virginia': 'WV',
    wisconsin: 'WI',
    wyoming: 'WY',
    'puerto rico': 'PR',
    guam: 'GU',
  };
  const fixState = (s) => {
    if (typeof s !== 'string') return fixCase(s);
    const t = s.trim();
    if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
    return STATE_CODE[t.toLowerCase().replace(/\s+/g, ' ')] || fixCase(s);
  };
  const fixEmail = (s) => (typeof s === 'string' ? s.trim().toLowerCase() : s);

  const api = { fixCase, fixState, fixEmail, SMALL, ALLCAPS, STATE_CODE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.fixCase = fixCase;
    root.fixState = fixState;
    root.fixEmail = fixEmail;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
