// The sort mark: one way, in every EF app, to show which column a table is sorted by and which
// way, and to change it by mouse or keyboard (design-specs\sort-mark.md, with section 5b; DEC-126,
// DEC-136). The rules are kept apart from the drawing, so the tests can check them without a window.
//
// A sort is a list of up to three { k, d } entries, the column and its direction. d = 1 is "up":
// the column's own order (A to Z, smallest first, oldest first, problems first). d = -1 is "down".
// An empty list means the list's own order. When that order is one column (a crew list kept A to Z
// by name), `own` names it, and the heading of that column shows the mark from the start.
(function (root) {
  // What each kind of column calls its two directions, in the words of section 5b.
  const KIND = {
    words: { first: 1, up: 'A to Z', down: 'Z to A' },
    num: { first: 1, up: 'smallest first', down: 'largest first' },
    date: { first: -1, up: 'oldest first', down: 'newest first' },
    status: { first: 1, up: 'problems first', down: 'problems last' },
    // Komanda's star column. Section 5b has no words for it yet, so these follow its pattern and are
    // listed for EF Tools Design in the R004 report.
    star: { first: 1, up: 'starred first', down: 'starred last' },
  };
  const kindOf = (k) => KIND[k] || KIND.words;
  const MAX = 3;
  const PLACE = ['first', 'second', 'third'];

  // The sort as the person sees it: the list's own order stands in when nothing else is sorted.
  function effective(sorts, own) {
    return sorts && sorts.length ? sorts : own ? [own] : [];
  }
  // A sort that is just the list's own order is stored as no sort at all.
  function normal(sorts, own) {
    if (!sorts.length) return [];
    if (own && sorts.length === 1 && sorts[0].k === own.k && sorts[0].d === own.d) return [];
    return sorts;
  }

  // One press on a heading. kinds maps a column to its kind.
  function press(sorts, own, k, kinds, shift) {
    const eff = effective(sorts, own).map((s) => ({ k: s.k, d: s.d }));
    const first = kindOf(kinds[k]).first;
    const at = eff.findIndex((s) => s.k === k);
    if (shift) {
      // Shift and press adds the column as the next place. On a column already in the sort, it
      // flips it; once flipped, the next Shift and press takes it out. A fourth column does nothing.
      if (at < 0) {
        if (eff.length >= MAX) return normal(eff, own);
        eff.push({ k, d: first });
      } else if (eff[at].d === first) eff[at].d = -first;
      else eff.splice(at, 1);
      return normal(eff, own);
    }
    // A plain press sorts by that column alone. With several sorted, it keeps that column's way.
    if (eff.length > 1) return normal([{ k, d: at >= 0 ? eff[at].d : first }], own);
    if (at < 0) return normal([{ k, d: first }], own);
    if (eff[0].d === first) return normal([{ k, d: -first }], own);
    return []; // the third press: back to the list's own order
  }

  // Where one heading stands: its direction, its place, and whether a plain press would sort by it alone.
  function where(sorts, own, k) {
    const eff = effective(sorts, own);
    const at = eff.findIndex((s) => s.k === k);
    return { d: at < 0 ? 0 : eff[at].d, place: eff.length > 1 && at >= 0 ? at + 1 : 0, many: eff.length > 1 };
  }

  const bare = (heading) => String(heading || '').replace(/\?+\s*$/, '');

  // The tooltip says what the next press does (section 5b, item 2).
  function tooltip(kind, heading, st) {
    const K = kindOf(kind);
    if (st.many) return st.d ? `Sort by ${bare(heading)} alone` : `Sort by ${bare(heading)}`;
    if (!st.d) return `Sort by ${bare(heading)}`;
    if (st.d === K.first) return `Sort ${K.first === 1 ? K.down : K.up}`;
    return "Back to the list's own order";
  }

  // The words a screen reader hears after the heading's own name (section 5b, item 3).
  function stands(kind, st) {
    const K = kindOf(kind);
    if (!st.d) return 'Not sorted';
    return 'Sorted ' + (st.d === 1 ? K.up : K.down) + (st.place ? ', ' + PLACE[st.place - 1] : '');
  }
  function next(kind, heading, st) {
    const K = kindOf(kind);
    const firstWay = K.first === 1 ? K.up : K.down;
    if (st.many) return st.d ? `sort by ${heading} alone` : `sort ${firstWay}`;
    if (!st.d) return `sort ${firstWay}`;
    if (st.d === K.first) return `sort ${K.first === 1 ? K.down : K.up}`;
    return "go back to the list's own order";
  }
  function description(kind, heading, st) {
    return `${stands(kind, st)}. Press to ${next(kind, heading, st)}.`;
  }
  // The heading keeps its own words; one that ends in a question mark takes no full stop after it.
  function line(kind, heading, st) {
    return `${heading}${/[?!.]$/.test(heading) ? '' : '.'} ${description(kind, heading, st)}`;
  }
  const ariaSort = (st) => (st.d === 1 ? 'ascending' : st.d === -1 ? 'descending' : null);

  // Compares two rows by the sort, then by the list's own order so equal rows keep a steady place.
  // cols[k] gives { get, key, kind, rank }; rank turns a status or star into a number to sort by.
  function compare(sorts, own, cols) {
    const eff = effective(sorts, own).slice();
    if (own && !eff.some((s) => s.k === own.k)) eff.push(own);
    const val = (c, row) => (c.rank ? c.rank(row) : (c.key || c.get)(row));
    return (a, b) => {
      for (const s of eff) {
        const c = cols[s.k];
        if (!c) continue;
        const x = val(c, a),
          y = val(c, b);
        let r;
        if (c.rank || c.num || c.kind === 'num') r = (Number(x) || 0) - (Number(y) || 0);
        else r = String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), undefined, { numeric: true, sensitivity: 'base' });
        if (r) return r * s.d;
      }
      return 0;
    };
  }

  // A saved sort is used only if it has the shape this file writes.
  function read(v, cols) {
    if (!Array.isArray(v)) return null;
    const out = [];
    for (const s of v) {
      if (!s || typeof s.k !== 'string' || !cols[s.k] || out.some((o) => o.k === s.k)) continue;
      out.push({ k: s.k, d: s.d < 0 ? -1 : 1 });
      if (out.length === MAX) break;
    }
    return out;
  }

  const api = { KIND, MAX, effective, press, where, tooltip, description, line, ariaSort, compare, read };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SortMark = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

// ---- drawing, used in the app only ----

// The chevron from the brand sheet's icon rule: 24 grid, 2 line, round ends, no fill, shown at 15.
function sortChevron(d) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', '15');
  s.setAttribute('height', '15');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'smark');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d > 0 ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6');
  s.append(p);
  return s;
}

// Fills one heading: its words, the mark when sorted, the place number when two or more columns
// are sorted, the tooltip, the screen-reader words and aria-sort. tab says whether it is the row's
// one Tab stop.
function sortHeading(el, heading, kind, st, tab) {
  const SortMark = /** @type {any} */ (globalThis).SortMark;
  const words = document.createElement('span');
  words.className = 'shw';
  words.textContent = heading;
  /** @type {Element[]} */
  const kids = [words];
  if (st.d) kids.push(sortChevron(st.d));
  if (st.place) {
    const n = document.createElement('span');
    n.className = 'splace';
    n.textContent = String(st.place);
    kids.push(n);
  }
  const box = document.createElement('span');
  box.className = 'sh';
  box.append(...kids);
  el.prepend(box);
  el.classList.add('sortable');
  el.classList.toggle('sorted', !!st.d);
  el.setAttribute('role', 'columnheader');
  el.setAttribute('aria-label', heading);
  el.setAttribute('aria-description', SortMark.description(kind, heading, st));
  const as = SortMark.ariaSort(st);
  if (as) el.setAttribute('aria-sort', as);
  else el.removeAttribute('aria-sort');
  el.title = SortMark.tooltip(kind, heading, st);
  el.tabIndex = tab ? 0 : -1;
}

// Turns a header row into one Tab stop: Left and Right move between headings, Enter or Space
// sorts (Shift and Enter adds a column), and Tab goes on into the rows.
function sortKeys(row, onPress) {
  if (row.dataset.sortkeys) return;
  row.dataset.sortkeys = '1';
  row.addEventListener('keydown', (e) => {
    const hs = [...row.querySelectorAll('[data-sort]')];
    const i = hs.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const j = Math.max(0, Math.min(hs.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
      hs.forEach((x, n) => (x.tabIndex = n === j ? 0 : -1));
      hs[j].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPress(hs[i].dataset.sort, e.shiftKey);
    }
  });
}

// Table roles for a list drawn with divs (R019; Eyal's sheet, DEC-184). Without them a heading's
// column header role has no row and no table around it, and Narrator read only "No item in view".
// The list becomes a table, its header and each line a row, each heading a column header and each
// part of a line a cell. Called after every draw, so new rows get their roles too.
function tableRoles(table, label) {
  table.setAttribute('role', 'table');
  if (label) table.setAttribute('aria-label', label);
  const own = (el) => !el.getAttribute('role');
  table.querySelectorAll('.hd').forEach((hd) => {
    hd.setAttribute('role', 'row');
    [...hd.children].forEach((c) => own(c) && c.setAttribute('role', 'columnheader'));
  });
  table.querySelectorAll('.body').forEach((b) => b.setAttribute('role', 'rowgroup'));
  table.querySelectorAll('.r').forEach((r) => {
    r.setAttribute('role', 'row');
    [...r.children].forEach((c) => own(c) && c.setAttribute('role', 'cell'));
  });
}
