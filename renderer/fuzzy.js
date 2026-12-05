// Searching when you half-remember a name.
//
// The exact search runs first and is untouched. Only when it comes back with nothing
// does this step in and look for near misses, so an ordinary search never slows down
// and never gains rows you did not ask for. That also keeps the cost where it belongs:
// the slow path only runs when the screen would otherwise be empty.
(function (root) {
  const MIN_LEN = 4; // below this, one edit turns Sam into Pam, Tam, Sal and Sap
  const allowance = (t) => (t.length >= 8 ? 2 : 1);

  // How many single-character edits turn `a` into `b`: an insert, a delete, a
  // substitution, or two neighbours swapped, which is the commonest typo of all.
  // Gives up as soon as it is certain the answer is above `max`, and that early exit
  // is what makes this usable across thousands of rows.
  function within(a, b, max) {
    const al = a.length,
      bl = b.length;
    if (Math.abs(al - bl) > max) return false;
    if (a === b) return 0;
    let prev2 = null;
    let prev = new Array(bl + 1);
    let cur = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) prev[j] = j;
    for (let i = 1; i <= al; i++) {
      cur[0] = i;
      const lo = Math.max(1, i - max),
        hi = Math.min(bl, i + max);
      if (lo > 1) cur[lo - 1] = max + 1;
      let best = max + 1;
      for (let j = lo; j <= hi; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v;
        if (v < best) best = v;
      }
      if (hi < bl) cur[hi + 1] = max + 1;
      if (best > max) return false; // every route is already too long
      prev2 = prev;
      prev = cur;
      cur = new Array(bl + 1);
    }
    const d = prev[bl];
    return d <= max ? d : false;
  }

  // Splitting a row's searchable text is the expensive part, so each row's words are
  // kept by the text itself. Rows are rebuilt on every redraw; the text is not.
  const wordCache = new Map();
  function wordsOf(text) {
    let w = wordCache.get(text);
    if (!w) {
      w = text.split(/[^a-z0-9]+/).filter((x) => x.length > 1);
      if (wordCache.size > 20000) wordCache.clear();
      wordCache.set(text, w);
    }
    return w;
  }

  // How far off one word of the query is from the nearest word in a row.
  // 0 is an exact hit, null means not close enough to count.
  function tokenDistance(text, tok) {
    if (text.includes(tok)) return 0;
    if (tok.length < MIN_LEN) return null;
    const max = allowance(tok);
    let best = null;
    for (const w of wordsOf(text)) {
      const d = within(w, tok, max);
      if (d !== false && (best === null || d < best)) {
        best = d;
        if (best <= 1) break;
      }
    }
    return best;
  }

  /**
   * search(list, query, getText)
   * Returns { rows, fuzzy, exactCount }. `fuzzy` is true when nothing matched
   * exactly and what is shown are near misses, so a screen can say so.
   */
  function search(list, query, getText) {
    const text = getText || ((r) => r.search || '');
    const toks = String(query || '')
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!toks.length) return { rows: list, fuzzy: false, exactCount: list.length };

    const exact = list.filter((r) => {
      const s = text(r);
      return toks.every((t) => s.includes(t));
    });
    if (exact.length) return { rows: exact, fuzzy: false, exactCount: exact.length };

    const scored = [];
    for (const r of list) {
      const s = text(r);
      let total = 0,
        ok = true;
      for (const t of toks) {
        const d = tokenDistance(s, t);
        if (d === null) {
          ok = false;
          break;
        }
        total += d;
      }
      if (ok) scored.push([total, r]);
    }
    scored.sort((a, b) => a[0] - b[0]);
    return { rows: scored.map((x) => x[1]), fuzzy: scored.length > 0, exactCount: 0 };
  }

  const api = { search, within, tokenDistance, MIN_LEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.looseSearch = search;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
