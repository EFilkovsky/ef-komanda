const DAY = 86400000; // one day in milliseconds, shared by every screen
// Small helpers shared by every screen.
// page starts empty: Komanda then opens on the page it was closed on (Home the first time). It
// started as 'people', so the remembered page was never looked at.
const K = { status: null, page: null, param: null, theme: 'eyal' };
// The search words of a list, kept while Komanda is open and no longer: opening a row and coming
// back finds the list as it was left, and a fresh start shows the whole list.
const lastSearch = {
  get(list) {
    try {
      return sessionStorage.getItem('last_q_' + list) || '';
    } catch {
      return '';
    }
  },
  set(list, words) {
    try {
      if (words) sessionStorage.setItem('last_q_' + list, words);
      else sessionStorage.removeItem('last_q_' + list);
    } catch {
      /* nowhere to keep it */
    }
  },
};
// Big changes get a copy of the whole book first. After one, Undo is offered (toast for the big ones, Ctrl+Z for all).
// Keep in step with UNDOABLE in src/api.js: a name there and not here gets a safety copy but no Undo offer.
const UNDO_LOUD = new Set([
  'peopleBulk',
  'projectsBulk',
  'locationsBulk',
  'mergeMany',
  'merge',
  'personDelete',
  'locationDelete',
  'eraseEverything',
  'projectDelete',
  'importApply',
  'csvApply',
  'listRetag',
]);
const UNDO_QUIET = new Set([
  'personSave',
  'personArchive',
  'daysRemoveMany',
  'historyUpdate',
  'contactArchiveUse',
  'contactArchiveDrop',
  'creditSet',
  'creditsReorder',
  'creditsGroupOrder',
]);
async function doUndo() {
  const r = await window.komanda.call('undoDo');
  K.undo = null;
  if (!(r && r.ok)) return toast((r && r.error) || 'Could not undo.', 6000);
  // Offer the way back, so Undo is not a one-way door.
  const u = await window.komanda.call('redoInfo');
  if (u && u.ok) {
    K.redo = { run: doRedo, at: Date.now() };
    toast('Undone. You can put ' + u.label + ' back.', 9000, { label: 'Redo', run: doRedo });
  } else toast('Undone.');
  navCountsNow();
  go(K.page, K.param);
}
async function doRedo() {
  const r = await window.komanda.call('redoDo');
  K.redo = null;
  if (!(r && r.ok)) return toast((r && r.error) || 'Could not redo.', 6000);
  const u = await window.komanda.call('undoInfo');
  if (u && u.ok) {
    K.undo = { run: doUndo, at: Date.now() };
    toast('Put back. You can undo ' + u.label + ' again.', 9000, { label: 'Undo', run: doUndo });
  } else toast('Put back.');
  navCountsNow();
  go(K.page, K.param);
}
// A box that is waiting for the work it just started (confirmBox, below). The next call to
// Komanda is that work: when it comes back, whether it worked or not, the box is closed, before
// the screen that asked goes on to show its own message.
let whenWorkDone = null;
// One message for a change Undo can take back, not two (R010 finding 8, tour-stops.md section 10).
// A screen that can say what happened ("Bea Quill is archived.") hands its words to the next call
// with sayAs(); that call's message then opens with them in place of "Changed.", and the screen
// shows no message of its own. The second sentence and the Undo link stay the family's.
// With { alone: true } the words are the whole message, as "Taken out of the archive." is: the
// family's second sentence would name the undo as "the archive", which reads backwards there.
let ownWords = null;
let ownAlone = false;
const sayAs = (words, { alone = false } = {}) => {
  ownWords = words;
  ownAlone = alone;
};
// How long a message stays, by its length (tour-stops.md section 4, DEC-160): 2.6 s up to six words,
// then 0.4 s a word, at most 8 s; with an action 9 s up to fifteen words, then 0.4 s a word, at most 12 s.
function msgTime(text, action) {
  const words = String(text || '')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const ms = action ? 9000 + Math.max(0, words - 15) * 400 : 2600 + Math.max(0, words - 6) * 400;
  return Math.min(ms, action ? 12000 : 8000);
}
const api = async (name, ...a) => {
  const after = whenWorkDone;
  whenWorkDone = null;
  const own = ownWords;
  const alone = ownAlone;
  ownWords = null;
  ownAlone = false;
  let r;
  try {
    r = await window.komanda.call(name, ...a);
  } finally {
    if (after) after();
  }
  // Something broke inside Komanda (not an ordinary "that name is taken"). Say so here, once,
  // so a screen that never looks at the answer cannot carry on as though it had worked.
  if (r && r.ok === false && r.thrown && !r.cancelled) {
    r.shown = true;
    if (Date.now() - (K.toldBroken || 0) > 5000) {
      K.toldBroken = Date.now();
      setTimeout(() => toast(r.error || 'Something went wrong inside Komanda.', 9000), 0);
    }
  }
  if ((UNDO_LOUD.has(name) || UNDO_QUIET.has(name)) && !(r && r.ok === false)) {
    navCountsNow(); // the People, Crew and Cast counts in the side bar
    const u = await window.komanda.call('undoInfo');
    K.redo = null;
    if (u && u.ok) {
      K.undo = { run: doUndo, at: Date.now() };
      if (UNDO_LOUD.has(name) || own) {
        const words = own && alone ? own : (own || 'Changed.') + ' You can undo ' + u.label + '.';
        const act = { label: 'Undo', run: doUndo };
        setTimeout(() => toast(words, msgTime(words, act), act), 200);
      }
    } else {
      // No Undo this time: the screen's own words still say what happened.
      if (own) setTimeout(() => toast(own, msgTime(own)), 200);
      // Undo missing because the safety copy failed is worth saying; undo missing because the
      // book is large and the change was small is the normal, quiet case.
      if (u && u.problem && !K.toldCopyProblem) {
        K.toldCopyProblem = true;
        setTimeout(() => toast('Komanda could not write a safety copy, so this change cannot be undone. ' + u.problem, 12000), 200);
      }
    }
  }
  return r;
};
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) {
      const ev = k.slice(2).toLowerCase();
      // A button whose handler goes away and does something slow is held down until it comes
      // back. Double-clicking Import used to run the whole import twice. Buttons that look
      // after their own state say so with data-guarded and are left alone.
      if (ev === 'click' && tag === 'button') {
        el.addEventListener('click', (e) => {
          if (el.dataset.busy) return;
          const out = v(e);
          if (!out || typeof out.then !== 'function' || el.dataset.guarded) return out;
          el.dataset.busy = '1';
          el.disabled = true;
          return out.finally(() => {
            delete el.dataset.busy;
            if (el.isConnected && !el.dataset.guarded) el.disabled = false;
          });
        });
      } else el.addEventListener(ev, v);
    } else if (k === 'value') el.value = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  // A link that is really a button (a click handler and nowhere to go) can be reached with
  // Tab and pressed with Enter or Space, as a button can.
  if (tag === 'a' && props && props.onClick && props.href == null) {
    if (props.tabindex == null) el.setAttribute('tabindex', '0');
    if (props.role == null) el.setAttribute('role', 'button');
    el.addEventListener('keydown', (e) => {
      if (e.target === el && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        el.click();
      }
    });
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const $ = (s, r = document) => r.querySelector(s);
// One run at a time: a second call while the first is still going is ignored. For actions
// started from a key press, which the button guard in h() does not cover.
const once = (fn) => {
  let going = false;
  return async (...a) => {
    if (going) return undefined;
    going = true;
    try {
      return await fn(...a);
    } finally {
      going = false;
    }
  };
};
// Capitalisation is tidied when you leave a field, never while you are typing, so it
// cannot fight you mid-word. Only fields that ask for it are touched: notes and other
// free writing are prose, and nobody's password or web address gets retouched.
function capsFix(el) {
  if (!el || !el.dataset || !el.dataset.caps || el.disabled || el.readOnly) return;
  if (typeof fixCase !== 'function') return;
  const mode = el.dataset.caps;
  const before = el.value;
  const after =
    mode === 'state'
      ? fixState(before)
      : mode === 'email'
        ? fixEmail(before)
        : mode === 'mi'
          ? (before || '').trim().toUpperCase()
          : fixCase(before, { single: mode === 'word', street: mode === 'street' });
  if (after === before) return;
  el.value = after;
  // The screens save on these, so the corrected text is what gets kept.
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener('focusout', (e) => {
  if (e.target && e.target.tagName === 'INPUT') capsFix(e.target);
});
// What a field's existing `kind` implies, so most fields need no extra marking.
const capsForKind = (k) => ({ email: 'email', state: 'state', city: 'name', place: 'name' })[k] || '';
// Let a row be dragged out to the desktop, an email, or anywhere else that takes a file.
// Windows wants the drag to start from the main process, so this hands it straight over.
function dragFileOut(el, file) {
  el.setAttribute('draggable', 'true');
  el.addEventListener('dragstart', (e) => {
    const f = typeof file === 'function' ? file() : file;
    if (!f || !window.komanda.dragOut) return;
    e.preventDefault();
    window.komanda.dragOut(f);
  });
  el.classList.add('dragout');
  return el;
}
// A password box you can look at. Long passwords get mistyped, and when every character is a
// dot there is no way to see which one went wrong. `inp` keeps its identity, so callers go on
// reading inp.value exactly as before. Named pwField, not pwBox: the Settings screen already
// has a container of its own called pwBox, and a clash there would shadow this quietly.
// eyeSvg/eyeOffSvg sit further down this file; both are only called while a screen is drawing.
function pwField(inp, opts = {}) {
  const btn = h('button', { type: 'button', class: 'pweye' });
  const sync = () => {
    const shown = inp.type !== 'password';
    btn.replaceChildren(shown ? eyeOffSvg() : eyeSvg());
    const t = shown ? 'Hide the password' : 'Show the password';
    btn.title = t;
    btn.setAttribute('aria-label', t);
  };
  btn.addEventListener('click', () => {
    inp.type = inp.type === 'password' ? 'text' : 'password';
    sync();
    inp.focus();
  });
  sync();
  const wrap = h('div', { class: 'pwwrap', style: opts.width ? { width: opts.width } : opts.style || null }, inp, btn);
  wrap.syncEye = sync; // for screens that flip the box to plain text themselves
  return wrap;
}
// A <datalist> of suggestions for an input's list= attribute. Used by several screens.
const dl = (id, items) =>
  h(
    'datalist',
    { id },
    (items || []).map((t) => h('option', { value: t }))
  );
// replaceChildren prints a null as the word "null", where h() quietly skips it. Anywhere a
// list of children is built with a conditional in it, this is what to call.
const setKids = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x != null && x !== false));

function mount(node) {
  const a = $('#app');
  a.replaceChildren(node);
}
// Messages stack in one column, the newest lowest. Each used to be drawn in the same spot, so
// a second one covered the first: an import's result was hidden a second later by the Undo offer.
// Messages (brand sheet, the two Messages rows; DEC-152 item 4): one column at the bottom
// center, newest lowest, at most three at once, no close button, and never over a button or a
// link.
const TOAST_MAX = 3;
const TOAST_FROM_BOTTOM = 18;
const TOAST_CLEAR = 8;
// Puts the column in the lowest place where it covers no button and no link. With a box open,
// the box's own buttons are the ones that count: the ones behind the shade can't be pressed.
// Called when a message comes or goes, and when the page, a box or the window's size changes.
function placeToasts() {
  const box = document.querySelector('.toasts');
  if (!box) return;
  box.style.bottom = '';
  if (!box.children.length) return;
  const scope = [...document.querySelectorAll('.shade')].pop() || document.body;
  const things = [...scope.querySelectorAll('button, a, [role="button"], [role="link"]')]
    .filter((e) => !box.contains(e) && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  const H = window.innerHeight;
  box.style.bottom = TOAST_FROM_BOTTOM + 'px';
  const at18 = box.getBoundingClientRect();
  const tall = at18.height;
  // Only what the column could ever cover matters: things in its own width.
  const near = things.filter((r) => r.left < at18.right && r.right > at18.left);
  const covered = (bottom) => {
    const top = H - bottom - tall;
    return near.filter((r) => r.top < H - bottom && r.bottom > top);
  };
  // The places to try, lowest first: the usual one, then 8 above each thing in the way. The
  // column moves no higher than the lower half of the window (DEC-156).
  const places = [TOAST_FROM_BOTTOM, ...near.map((r) => Math.ceil(H - r.top + TOAST_CLEAR))]
    .filter((b) => b >= TOAST_FROM_BOTTOM && H - b - tall >= H / 2)
    .sort((a, b) => a - b);
  if (!places.length) return; // a window too small to have a lower half: the usual place
  const clear = places.find((b) => !covered(b).length);
  if (clear !== undefined) {
    box.style.bottom = clear + 'px';
    return;
  }
  // No clear place. The lowest place that covers the fewest, and never the bottom row of buttons:
  // the lowest thing in the column's way and whatever stands in a row with it.
  const lowest = near.reduce((a, r) => (r.bottom > a.bottom ? r : a), near[0]);
  const bottomRow = near.filter((r) => r.top < lowest.bottom && r.bottom > lowest.top);
  const allowed = places.filter((b) => !covered(b).some((r) => bottomRow.includes(r)));
  const pool = allowed.length ? allowed : places;
  let best = pool[0];
  for (const b of pool) if (covered(b).length < covered(best).length) best = b;
  box.style.bottom = best + 'px';
}
function dropToast(t) {
  if (!t.isConnected) return;
  t.remove();
  placeToasts();
}
// A message while a box is open (brand sheet, Message row; tour-stops.md, last section; DEC-156).
// One that answers a press inside the open box shows at once. Every other one waits until the
// last box closes, and gets its full time from then.
//
// "Answers a press inside the box": the person's latest press, key or change was in the top box,
// or on a message's own link, after that box opened and a short while ago. A message from the
// page under the box or from work in the background has no such press before it, and waits.
const TOAST_ANSWER_MS = 15000;
const toastsWaiting = [];
let lastPress = null; // { at, shade }: where the person last did something
for (const ev of ['pointerdown', 'keydown', 'input', 'change', 'paste', 'drop'])
  document.addEventListener(
    ev,
    (e) => {
      const el = e.target && e.target.closest ? e.target : null;
      const inMessage = !!(el && el.closest('.toasts'));
      // A press on a message's link keeps the place of the press that brought the message.
      if (inMessage && lastPress) lastPress = { at: Date.now(), shade: lastPress.shade };
      else lastPress = { at: Date.now(), shade: el ? el.closest('.shade') : null };
    },
    true
  );
const topBox = () => [...document.querySelectorAll('.shade')].pop() || null;
function answersThePress() {
  const top = topBox();
  return !!(top && lastPress && lastPress.shade === top && Date.now() - lastPress.at < TOAST_ANSWER_MS);
}
// Called when a box closes: once the last one has gone, the waiting messages show in the order
// they came, each with its full time.
function showWaitingToasts() {
  if (topBox() || !toastsWaiting.length) return;
  for (const w of toastsWaiting.splice(0)) showToast(w.msg, w.ms, w.action);
}
function toast(msg, ms = 2600, action) {
  // A message with something to press stays 9 seconds (brand sheet, Message row).
  if (action) ms = 9000;
  if (topBox() && !answersThePress()) {
    const same = toastsWaiting.findIndex((w) => w.msg === String(msg));
    if (same >= 0) toastsWaiting.splice(same, 1); // the same words wait once
    toastsWaiting.push({ msg: String(msg), ms, action });
    return;
  }
  showToast(msg, ms, action);
}
// The message area is on the page, empty, from the start (R019; Eyal's sheet, DEC-184). Made at
// the first message, it arrived with its words already in it, and Narrator does not read words
// that come in with their live region: "Deleted. Undo" was shown and never read.
function toastArea() {
  let box = document.querySelector('.toasts');
  if (!box) {
    box = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  return box;
}
if (document.body) toastArea();
else document.addEventListener('DOMContentLoaded', toastArea);
function showToast(msg, ms, action) {
  const box = toastArea();
  for (const old of [...box.children]) if (old.dataset.msg === String(msg)) old.remove(); // the same words are not shown twice
  const t = h(
    'div',
    { class: 'toast', 'data-msg': String(msg), 'data-act': action ? '1' : null },
    msg,
    action
      ? h(
          'a',
          {
            style: { marginLeft: '12px', fontWeight: 600 },
            // A Tab stop that Enter and Space press, so the Undo can be reached by the keyboard.
            tabindex: '0',
            role: 'button',
            onKeydown: (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.currentTarget.click();
              }
            },
            onClick: () => {
              // An Undo is used up by its press. A link such as Copy address can be pressed
              // again, so its message stays for the rest of its time (action.keep).
              if (!action.keep) dropToast(t);
              action.run();
            },
          },
          action.label
        )
      : null
  );
  // At most three show. When a fourth comes, the oldest one that offers nothing to press goes
  // first, so an Undo is not lost to a "Saved."; if all three offer something, the oldest goes.
  while (box.children.length >= TOAST_MAX) {
    const old = [...box.children];
    (old.find((x) => !x.dataset.act) || old[0]).remove();
  }
  box.append(t);
  placeToasts();
  setTimeout(() => dropToast(t), ms);
}
window.addEventListener('resize', () => placeToasts());
const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
// Dates on screen, the family's rule (dates.md, DEC-171 item 5): this year's read "Fri, Dec 11", any
// other year's "Thu, Dec 11, 2025". "This year" is the PC's clock when the screen is drawn. Anything
// kept or sent (call sheets, PDFs, CSVs, file names) always carries the year and is written elsewhere.
const fdate = (d, now = new Date()) => {
  if (!d) return '';
  const x = d instanceof Date ? d : new Date(String(d).length === 10 ? d + 'T12:00:00' : d);
  if (isNaN(x)) return '';
  const o = { weekday: 'short', month: 'short', day: 'numeric' };
  if (x.getFullYear() !== now.getFullYear()) o.year = 'numeric';
  return x.toLocaleDateString('en-US', o);
};
// A date with its time, in the person's 12- or 24-hour setting: "Fri, Dec 11, 6:30 PM" or
// "Thu, Dec 11, 2025, 18:30".
const fdateTime = (d, now = new Date()) => {
  if (!d) return '';
  const x = d instanceof Date ? d : new Date(d);
  if (isNaN(x)) return '';
  const h24 = localStorage.getItem('time_fmt') === '24';
  const t = x.toLocaleTimeString('en-US', { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', hourCycle: h24 ? 'h23' : 'h12' });
  return fdate(x, now) + ', ' + t;
};
const plural = (n, a, b) => `${n} ${n === 1 ? a : b || a + 's'}`;
const MODALS = []; // the close function of every open dialog, oldest first
// Close the dialog on top the proper way: its key listener goes with it and focus goes back.
function closeTopModal() {
  const c = MODALS[MODALS.length - 1];
  if (c) c();
}
function modal(title, body, { wide, onClose, enterCancels } = {}) {
  const prev = document.activeElement;
  // A suggestion list from the page goes when a box opens (R019, DEC-184): it was drawn over
  // "Save your changes?" and hid its Save button.
  closeSuggestLists();
  const shade = h('div', { class: 'shade' });
  const box = h(
    'div',
    { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('h3', {}, title),
    body
  );
  shade.append(box);
  document.body.append(shade);
  placeToasts(); // a message still showing moves clear of the box's buttons
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    const at = MODALS.indexOf(close);
    if (at >= 0) MODALS.splice(at, 1);
    shade.remove();
    placeToasts();
    showWaitingToasts(); // the last box has gone: what waited shows now, with its full time
    document.removeEventListener('keydown', key, true);
    if (prev && prev.isConnected)
      try {
        prev.focus();
      } catch (e) {
        /* gone */
      }
  };
  const dismiss = () => {
    if (done) return;
    close();
    onClose && onClose();
  };
  const top = () => {
    const all = document.querySelectorAll('.shade');
    return all[all.length - 1] === shade;
  };
  const key = (e) => {
    if (!top()) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      dismiss();
      return;
    }
    // Enter finishes the box, the way every other program does. Typing in a text field and
    // reaching for the mouse to press one button is the thing people complain about, so Enter
    // presses it for them. A textarea keeps Enter for new lines, and a button or link already
    // does its own thing with it, so those are left alone.
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const t = e.target;
      const tag = t && t.tagName;
      if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A' || tag === 'SELECT') return;
      if (t && t.isContentEditable) return;
      // A box that deletes something, or cannot be undone, starts on Cancel, and Enter anywhere
      // else in it cancels too. Only a click, or Enter on the button itself, does the action.
      if (enterCancels) {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        return;
      }
      const go = box.querySelector('button.go:not([disabled])') || box.querySelector('button:not([disabled])');
      if (go && go.offsetParent !== null) {
        e.preventDefault();
        e.stopPropagation();
        go.click();
      }
      return;
    }
    if (e.key !== 'Tab') return;
    const f = [...box.querySelectorAll('button,a[onclick],a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(
      (x) => !x.disabled && x.offsetParent !== null
    );
    if (!f.length) {
      e.preventDefault();
      return;
    }
    const a = document.activeElement,
      i = f.indexOf(a);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) {
      e.preventDefault();
      f[0].focus();
    }
  };
  document.addEventListener('keydown', key, true);
  MODALS.push(close);
  // A click on the shade does nothing, in every box (DEC-126 approvals 23 and 24): a stray click
  // beside a box used to throw away what was typed in it. Esc, Cancel, Close or the box's own
  // buttons close it. Menus and drop-downs still close on a click outside them.
  setTimeout(() => {
    if (!box.contains(document.activeElement)) {
      const f = box.querySelector('input,textarea,select,button');
      if (f) f.focus();
    }
  }, 30);
  return close;
}
// danger: the box deletes something or cannot be undone. Keyboard focus then starts on Cancel,
// so Enter cancels. Esc cancels in every box. The button order stays: the action, then Cancel.
// What a delete box's button says while it works: "Delete for good" gives "Deleting...". A verb
// that is not on the list gives nothing, and the box then closes at once, as before.
const WORKING = { Delete: 'Deleting...', Erase: 'Erasing...', Remove: 'Removing...', Replace: 'Replacing...', Restore: 'Restoring...' };
const workingWord = (yes) => WORKING[String(yes).split(' ')[0]] || '';
function confirmBox(title, text, yes = 'Yes', no = 'Cancel', { danger = false } = {}) {
  return new Promise((res) => {
    let close;
    let cancel;
    let go;
    // A box that deletes, erases or removes: while the work runs, the button says so and can't be
    // pressed again, and the box stays until the work comes back (delete-box.md, section 7). If
    // it fails, the box closes just the same and the screen that asked says what went wrong.
    const working = danger ? workingWord(yes) : '';
    const body = h(
      'div',
      {},
      h('p', { class: 'sub' }, text),
      h(
        'div',
        { class: 'btns' },
        (go = h(
          'button',
          {
            class: 'go',
            onClick: () => {
              if (!working) {
                close();
                return res(true);
              }
              if (go.disabled) return;
              go.disabled = true;
              go.textContent = working;
              go.setAttribute('aria-label', working);
              whenWorkDone = close;
              // Work that asks nothing of Komanda is over by the next turn.
              setTimeout(() => {
                if (whenWorkDone === close) {
                  whenWorkDone = null;
                  close();
                }
              }, 0);
              res(true);
            },
          },
          yes
        )),
        (cancel = h(
          'a',
          {
            class: 'lnk',
            onClick: () => {
              close();
              res(false);
            },
          },
          no
        ))
      )
    );
    close = modal(title, body, { onClose: () => res(false), enterCancels: danger });
    if (danger) cancel.focus();
  });
}
// A box with more than two answers. choices: [key, label, look], where look is 'go' for the main
// button, 'ob2' for another button or 'lnk' for a link. Gives the key pressed, or null when the box
// is closed another way (Escape, the ×).
function choiceBox(title, text, choices) {
  return new Promise((res) => {
    let close;
    const pick = (k) => {
      close();
      res(k);
    };
    const body = h(
      'div',
      {},
      h('p', { class: 'sub' }, text),
      h(
        'div',
        { class: 'btns', style: { flexWrap: 'wrap' } },
        choices.map(([k, label, look]) =>
          look === 'lnk'
            ? h('a', { class: 'lnk', onClick: () => pick(k) }, label)
            : h('button', { class: look || 'ob2', onClick: () => pick(k) }, label)
        )
      )
    );
    close = modal(title, body, { onClose: () => res(null) });
  });
}
function askBox(title, label, value = '', ok = 'Save', secret = false) {
  return new Promise((res) => {
    let close;
    const inp = h('input', {
      value,
      type: secret ? 'password' : 'text',
      autocomplete: 'off',
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          close();
          res(inp.value.trim());
        }
      },
    });
    // A prompt that asks for a name gets the same tidying as a name field on a screen.
    if (!secret && /\bname\b/i.test(label)) inp.dataset.caps = 'name';
    close = modal(
      title,
      h(
        'div',
        {},
        h('label', {}, label),
        inp,
        h(
          'div',
          { class: 'btns' },
          h(
            'button',
            {
              class: 'go',
              onClick: () => {
                close();
                res(inp.value.trim());
              },
            },
            ok
          ),
          h(
            'a',
            {
              class: 'lnk',
              onClick: () => {
                close();
                res(null);
              },
            },
            'Cancel'
          )
        )
      ),
      { onClose: () => res(null) }
    );
    setTimeout(() => inp.focus(), 30);
  });
}
function menu(anchor, items) {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'menu', style: { left: Math.min(r.left, innerWidth - 240) + 'px', top: r.bottom + 4 + 'px' } });
  for (const it of items)
    m.append(
      h(
        'div',
        {
          class: 'cb',
          style: { padding: '5px 8px' },
          onClick: () => {
            if (!it.keep) m.remove();
            it.run();
          },
        },
        it.check != null ? h('input', { type: 'checkbox', checked: it.check ? true : null }) : null,
        it.label
      )
    );
  document.body.append(m);
  // The whole menu stays on screen: one opened low in the window goes above its button.
  const box = m.getBoundingClientRect();
  if (box.bottom > innerHeight - 4) m.style.top = Math.max(4, r.top - box.height - 4) + 'px';
  if (box.right > innerWidth - 4) m.style.left = Math.max(4, innerWidth - box.width - 4) + 'px';
  // Escape closes it, as it closes every other box.
  const esc = (e) => {
    if (!m.isConnected) return document.removeEventListener('keydown', esc, true);
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    m.remove();
    document.removeEventListener('keydown', esc, true);
  };
  document.addEventListener('keydown', esc, true);
  setTimeout(
    () =>
      document.addEventListener('mousedown', function f(e) {
        if (!m.contains(e.target)) {
          m.remove();
          document.removeEventListener('mousedown', f);
        }
      }),
    0
  );
  return m;
}
function link(url, text) {
  return h('a', { onClick: () => api('openUrl', url) }, text);
}
async function need(res, ok) {
  if (res && res.ok === false) {
    if (!res.cancelled && !res.shown) toast(res.error || 'Something went wrong.');
    return false;
  }
  ok && ok(res);
  return true;
}
// The letters in a round picture: the first letter of the first word and of the last one. Only
// words with a letter or a digit in them count, and a "Jr" or "III" at the end is passed over.
// It used to be the first two words, so a middle initial took the surname's place.
const initials = (n) => {
  let words = String(n || '')
    .split(/\s+/)
    .filter((x) => /[\p{L}\p{N}]/u.test(x));
  while (words.length > 1 && /^(jr|sr|ii|iii|iv)\.?,?$/i.test(words[words.length - 1])) words = words.slice(0, -1);
  if (!words.length) return '?';
  const letter = (x) => x.match(/[\p{L}\p{N}]/u)[0];
  return (letter(words[0]) + (words.length > 1 ? letter(words[words.length - 1]) : '')).toUpperCase();
};
function avatar(kind, id, name, onClick) {
  const a = h('div', { class: 'avatar', onClick }, initials(name));
  api('photoGet', kind, id).then((u) => {
    if (u) a.replaceChildren(h('img', { src: u }));
  });
  return a;
}
function pickImage() {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
    document.body.append(i);
    i.addEventListener('change', () => {
      const f = i.files[0];
      i.remove();
      if (!f) return res(null);
      const rd = new FileReader();
      rd.onerror = () => {
        toast('That picture could not be read.');
        res(null);
      };
      rd.onload = () => {
        const img = new Image();
        img.onerror = () => {
          toast('That file is not a picture Komanda can open.');
          res(null);
        };
        img.onload = () => {
          const s = 256 / Math.min(img.width, img.height),
            w = img.width * s,
            hh = img.height * s;
          const c = document.createElement('canvas');
          c.width = c.height = 256;
          c.getContext('2d').drawImage(img, (256 - w) / 2, (256 - hh) / 2, w, hh);
          res(c.toDataURL('image/jpeg', 0.85));
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(f);
    });
    i.click();
  });
}
const debounce = (fn, ms = 120) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};
function copyText(t) {
  navigator.clipboard.writeText(t).then(() => toast('Copied.'));
}

// ---------- icons ----------
const SV = (d, w = 15) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('viewBox', '0 0 24 24');
  e.setAttribute('width', w);
  e.setAttribute('height', w);
  e.setAttribute('fill', 'none');
  e.setAttribute('stroke', 'currentColor');
  e.setAttribute('stroke-width', '2');
  e.setAttribute('stroke-linecap', 'round');
  e.setAttribute('stroke-linejoin', 'round');
  e.innerHTML = d;
  return e;
};
const trashSvg = () => SV('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>');
const editSvg = () => SV('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>');
// The six-dot grab handle people know from every other list they have dragged.
const gripSvg = () =>
  SV(
    '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
    16
  );
// A value going into a CSS attribute selector, so a name with a quote in it cannot break it.
const cssq = (v) => String(v == null ? '' : v).replace(/["\\]/g, '\\$&');
const eyeSvg = () => SV('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>', 16);
const eyeOffSvg = () =>
  SV(
    '<path d="M17.9 17.9A10.9 10.9 0 0112 20C5 20 1 12 1 12a18.5 18.5 0 015.1-5.9M9.9 4.2A9.9 9.9 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.2 3.2M1 1l22 22"/>',
    16
  );
const iconBtn = (kind, title, onClick) =>
  h('button', { class: 'trash ' + (kind === 'edit' ? 'edit' : ''), title, onClick }, kind === 'edit' ? editSvg() : trashSvg());

// ---------- show / hide password eyeball on every password box ----------
function wrapEye(inp) {
  if (inp.dataset.eye || inp.closest('.pwwrap')) return; // pwField has already given this box its eye
  inp.dataset.eye = '1';
  const wrap = h('div', { class: 'pw' });
  inp.replaceWith(wrap);
  wrap.append(inp);
  const b = h('button', { class: 'eyeb', type: 'button', title: 'Show or hide', tabindex: '-1' }, eyeSvg());
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', () => {
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    b.replaceChildren(show ? eyeOffSvg() : eyeSvg());
    inp.focus();
  });
  wrap.append(b);
}
new MutationObserver((muts) => {
  for (const m of muts)
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches && n.matches('input[type=password]')) wrapEye(n);
      n.querySelectorAll && n.querySelectorAll('input[type=password]').forEach(wrapEye);
    }
}).observe(document.documentElement, { childList: true, subtree: true });

// ---------- field formats ----------
const STATES = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
  PR: 'Puerto Rico',
  GU: 'Guam',
  VI: 'U.S. Virgin Islands',
};
// Canada's provinces and territories. An import keeps them (the tester's Di Park, ON, M5V 2T6), so
// the boxes take them too.
const PROVINCES = {
  AB: 'Alberta',
  BC: 'British Columbia',
  MB: 'Manitoba',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia',
  NT: 'Northwest Territories',
  NU: 'Nunavut',
  ON: 'Ontario',
  PE: 'Prince Edward Island',
  QC: 'Quebec',
  SK: 'Saskatchewan',
  YT: 'Yukon',
};
const STATE_BY_NAME = Object.fromEntries(Object.entries({ ...STATES, ...PROVINCES }).map(([k, v]) => [v.toLowerCase(), k]));
// A state or province written out becomes its code. Anything else longer than two letters, such as
// a region of another country, is kept as it was typed; it used to be put in capitals.
const stateAbbr = (v) => {
  const t = String(v || '').trim();
  if (/^[a-z]{2}$/i.test(t)) return t.toUpperCase();
  return STATE_BY_NAME[t.toLowerCase()] || t;
};
// A phone box holds a number, 570-555-0100 or +44 20 7946 0958 for another country, and an
// extension after it if there is one: 570-555-0100 ext 12. While typing, everything from the first
// letter or # on is the extension: "ext", "x" or "#" and up to six numbers, kept as typed, so that
// Backspace takes one character at a time. Leaving the box writes it the one way, " ext 12", which is
// how an import writes it too. It used to keep ten numbers and drop the rest, extension and all.
function phoneFmt(v) {
  const s = String(v || '');
  const at = s.search(/[a-z#]/i);
  const head = at < 0 ? s : s.slice(0, at);
  let main;
  if (/^\s*\+/.test(head))
    main =
      '+' +
      head
        .replace(/[^\d\- ()]/g, '')
        .slice(0, 22)
        .replace(/^\s+/, '');
  else {
    let d = head.replace(/\D/g, '');
    while (d[0] === '1') d = d.slice(1);
    d = d.slice(0, 10);
    main = d.length > 6 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d;
  }
  if (at < 0 || !main) return main;
  // The extension as typed so far: the start of "extension" or "ext.", or "x", or "#", then a space
  // if one was typed, then the numbers. Anything else typed there is left out.
  let word = '',
    gap = '',
    num = '';
  for (const ch of s.slice(at).toLowerCase()) {
    if (/\d/.test(ch)) num = (num + ch).slice(0, 6);
    else if (num) continue;
    else if (ch === ' ') gap = word ? ' ' : '';
    else if (!gap && ['extension', 'ext.', 'x', '#'].some((w) => w.startsWith(word + ch))) word += ch;
  }
  if (!word) return main;
  // "ext5" is shown as "ext 5"; "x5" and "#5" stay as they are until the box is left.
  return main.trimEnd() + ' ' + word + (num && !gap && /^e/.test(word) ? ' ' : gap) + num;
}
// A number and its extension, read apart. "570-555-0100 ext 12", "x12", "#12" and "ext. 12" are all
// the extension 12.
const PHONE_EXT = /^(.*?)\s*(?:ext\.?|extension|x|#)\s*(\d{1,6})$/i;
const phoneParts = (v) => {
  const t = String(v || '').trim();
  const m = PHONE_EXT.exec(t);
  return m ? { main: m[1].trim(), ext: m[2] } : { main: t, ext: '' };
};
// The one way an extension is written, for a number typed into a box. The number itself is left as
// it is. An "ext" with no number after it is dropped.
const phoneTidy = (v) => {
  const { main, ext } = phoneParts(v);
  return ext ? `${main} ext ${ext}` : main.replace(/\s+[a-z.#]+$/i, '');
};
const FMT = {
  phone: phoneFmt,
  // A ZIP is 5 numbers, or 9 written 18503-1234. A postal code of another country keeps its letters,
  // in capitals: M5V 2T6. It used to keep 5 numbers and drop the rest.
  zip: (v) => {
    const t = String(v)
      .toUpperCase()
      .replace(/[^A-Z0-9 -]/g, '')
      .replace(/^[ -]+/, '')
      .replace(/\s+/g, ' ')
      .slice(0, 10);
    if (/[A-Z]/.test(t)) return t;
    const d = t.replace(/\D/g, '').slice(0, 9);
    return d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d;
  },
  state: (v) => {
    const t = String(v)
      .replace(/[^a-zA-Z ]/g, '')
      .slice(0, 20);
    return STATE_BY_NAME[t.trim().toLowerCase()] || (t.length <= 2 ? t.toUpperCase() : t);
  },
  email: (v) => String(v).replace(/\s/g, '').toLowerCase(),
  city: (v) => String(v).replace(/[^\p{L}\p{M}0-9 .'\-]/gu, ''), // letters of any alphabet: Montréal, São Paulo, 29 Palms
  money: (v) => {
    const t = String(v).replace(/[^0-9.]/g, '');
    const i = t.indexOf('.');
    return i < 0
      ? t.slice(0, 7)
      : t.slice(0, i + 1).slice(0, 8) +
          t
            .slice(i + 1)
            .replace(/\./g, '')
            .slice(0, 2);
  },
  hours: (v) => {
    const t = FMT.money(v);
    return Number(t) > 24 ? '24' : t;
  },
};
// What a box may hold, as an import takes it in too: a phone number with an extension, a ZIP of 9
// numbers, a province of Canada with its postal code. The second argument of zip is the rest of the
// address: with a state outside the US, a postal code of that country is taken.
const CHECK = {
  phone: (v) => {
    const { main } = phoneParts(v);
    const d = main.replace(/\D/g, '');
    if (/^\+/.test(main))
      return d.length >= 8 && d.length <= 15 ? '' : 'An international number needs 8 to 15 numbers after the plus sign.';
    return /^\d{3}-\d{3}-\d{4}$/.test(main)
      ? ''
      : 'Phone must be 10 numbers, like 570-555-0100, with an extension after it if there is one: 570-555-0100 ext 12. For another country, start with a plus sign.';
  },
  zip: (v, o) => {
    const st = stateAbbr((o && o.state) || '');
    if (st && !STATES[st]) return /\d/.test(v) && /^[A-Z0-9][A-Z0-9 -]{1,9}$/i.test(v) ? '' : 'That postal code does not look right.';
    return /^\d{5}(-\d{4})?$/.test(v) ? '' : 'ZIP must be 5 numbers, like 18503, or 9, like 18503-1234.';
  },
  state: (v) => (STATES[v] || PROVINCES[v] ? '' : 'State must be a 2 letter code, like PA. A province of Canada works too, like ON.'),
  email: (v) => (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v) ? '' : 'That email does not look right. Use a form like name@site.com.'),
};
// Money boxes read $0.00 when empty, carry the $ while you type, and tidy themselves to
// $1,250.00 when you leave. Clicking into one shows the plain number, selected, so typing
// replaces it and leaving without typing changes nothing. It used to blank the box, and
// the blank was then saved as $0.
function bindMoney(inp) {
  inp.dataset.kind = 'money';
  inp.spellcheck = false;
  inp.inputMode = 'decimal';
  const digits = () => inp.value.replace(/[^0-9.]/g, '');
  const num = () => {
    const n = Number(digits());
    return Number.isFinite(n) ? n : 0;
  };
  const tidy = () => {
    inp.value = '$' + num().toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  // What may stand after the $ while typing: digits, one point, two places after it, 12 in all.
  const clean = (s) => {
    let t = String(s).replace(/[^0-9.]/g, '');
    const i = t.indexOf('.');
    if (i >= 0)
      t =
        t.slice(0, i + 1) +
        t
          .slice(i + 1)
          .replace(/\./g, '')
          .slice(0, 2);
    return t.slice(0, 12);
  };
  let cameIn = null; // what the box held when the cursor came in; Escape puts it back
  // Coming into the box selects the number, so typing replaces it. This is done at once, with
  // no timer: a selection made a moment later can land after the first keys on a busy PC and
  // then swallow them. A first click is taken over here so that it does not put the caret
  // down in the middle of the old number; a click in a box already in use works as usual.
  inp.addEventListener('mousedown', (e) => {
    if (e.button === 0 && document.activeElement !== inp) {
      e.preventDefault();
      inp.focus();
    }
  });
  inp.addEventListener('focus', () => {
    const n = num();
    inp.value = '$' + (n ? String(n) : '');
    cameIn = inp.value;
    try {
      inp.setSelectionRange(1, inp.value.length);
    } catch {
      /* not a text box any more */
    }
  });
  // The cursor stays where it is. It was sent to the end a moment after every key, so a digit
  // typed in the middle of a number was followed by the next one at the end.
  inp.addEventListener('input', () => {
    const at = inp.selectionStart == null ? inp.value.length : inp.selectionStart;
    const t = clean(inp.value);
    const caret = Math.min(t.length, clean(inp.value.slice(0, at)).length) + 1;
    inp.value = '$' + t;
    try {
      inp.setSelectionRange(caret, caret);
    } catch {
      /* not a text box any more */
    }
  });
  // Escape takes the typing back: the box holds what it held when the cursor came in. In a
  // pop-up box Escape never gets here, it closes the box.
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || cameIn == null || inp.value === cameIn) return;
    e.stopPropagation();
    inp.value = cameIn;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    try {
      inp.setSelectionRange(1, inp.value.length);
    } catch {
      /* not a text box any more */
    }
  });
  inp.addEventListener('blur', tidy);
  tidy();
  return inp;
}
// What a money box is worth, as a plain number. The box shows $1,250.00; this gives 1250.
const moneyVal = (inp) => {
  const n = Number(String((inp && inp.value) || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// opt.ctx: a function giving the rest of the address, for a ZIP box. opt.was: what the box held when
// the page opened. A box nobody has changed is not marked, whatever it holds: an import, another EF
// app or an older Komanda may have put it there, and the person may not want to change it now.
function bindKind(inp, kind, opt = {}) {
  if (kind === 'money') return bindMoney(inp);
  if (!FMT[kind]) return;
  inp.dataset.kind = kind;
  inp.spellcheck = false;
  if (kind === 'phone') {
    inp.inputMode = 'tel';
  }
  if (kind === 'zip') {
    inp.inputMode = 'numeric';
  }
  inp.addEventListener('input', () => {
    const v = FMT[kind](inp.value);
    if (v !== inp.value) inp.value = v;
  });
  inp.addEventListener('blur', () => {
    const put = (v) => {
      if (v === inp.value) return;
      inp.value = v;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    };
    if (kind === 'state') {
      const v = stateAbbr(inp.value);
      if (STATES[v] || PROVINCES[v]) put(v);
    }
    if (kind === 'phone' && inp.value !== opt.was) put(phoneTidy(inp.value));
    const same = opt.was != null && inp.value === opt.was;
    const bad = inp.value && !same && CHECK[kind] && CHECK[kind](inp.value, opt.ctx && opt.ctx());
    inp.classList.toggle('bad', !!bad);
    inp.title = bad || '';
  });
}

// ---------- pick-from-a-list box that also lets you add ----------
// Every suggestion list under a field (jobs, departments, addresses) sits on the page itself, not
// in the field. A field taken away with its page gets no blur, so its list stayed on screen over
// the next page (R015: "Key grip, Grip" over Settings). go() closes them all (R016).
function closeSuggestLists() {
  document.querySelectorAll('body > .dd').forEach((d) => d.remove());
}
// A field may show its suggestions only when no box is open above it: suggestions that come in
// late for a field on the page stay closed while a box is open (R019).
function mayShowSuggestions(field) {
  const top = [...document.querySelectorAll('.shade')].pop();
  return !top || top.contains(field);
}
function combo({ value = '', options, placeholder = '', onPick, onType, allowAdd = true, addWord = 'Add', cls = '', kind, onAddNew }) {
  const inp = h('input', { value, placeholder, autocomplete: 'off', class: cls });
  const wrap = h('div', { class: 'combo' }, inp);
  let dd = null,
    idx = -1,
    items = [];
  const close = () => {
    if (dd) {
      dd.remove();
      dd = null;
    }
    idx = -1;
  };
  const choose = (it) => {
    close();
    if (it.add) {
      inp.value = it.text;
      onAddNew && onAddNew(it.text);
      onPick && onPick(it.text, null, true);
    } else {
      inp.value = it.text;
      onPick && onPick(it.text, it.data, false);
    }
  };
  const open = () => {
    const t = inp.value.trim().toLowerCase();
    let list = options().map((o) => (typeof o === 'string' ? { text: o } : o));
    const seen = new Set();
    list = list.filter((o) => {
      const k = o.text.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    items = list
      .filter((o) => !t || (o.text + ' ' + (o.sub || '')).toLowerCase().includes(t))
      .sort((a, b) => {
        const ap = a.text.toLowerCase().startsWith(t) ? 0 : 1,
          bp = b.text.toLowerCase().startsWith(t) ? 0 : 1;
        return ap - bp || a.text.localeCompare(b.text);
      })
      .slice(0, 60);
    if (allowAdd && t && !list.some((o) => o.text.toLowerCase() === t)) items.push({ add: true, text: inp.value.trim() });
    if (!items.length || !mayShowSuggestions(inp)) return close();
    // A list closed by a change of page (closeSuggestLists) is no longer on the page: make a new one.
    if (!dd || !dd.isConnected) {
      dd = h('div', { class: 'dd' });
      document.body.append(dd);
    }
    const r = inp.getBoundingClientRect();
    Object.assign(dd.style, { left: r.left + 'px', top: r.bottom + 2 + 'px', width: Math.max(r.width, 200) + 'px' });
    dd.replaceChildren(
      ...items.map((it, i) =>
        h(
          'div',
          {
            class: 'di' + (i === idx ? ' on' : '') + (it.add ? ' add' : ''),
            onMousedown: (e) => {
              e.preventDefault();
              choose(it);
            },
          },
          it.add ? `${addWord} "${it.text}"` : it.text,
          it.sub ? h('span', { class: 'hint' }, '  ' + it.sub) : null
        )
      )
    );
  };
  inp.addEventListener('input', () => {
    idx = -1;
    open();
    onType && onType(inp.value);
  });
  inp.addEventListener('focus', open);
  inp.addEventListener('blur', () => setTimeout(close, 120));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!dd) open();
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(items.length, 1);
      [...dd.children].forEach((c, i) => c.classList.toggle('on', i === idx));
      e.preventDefault();
    } else if (e.key === 'Enter' && dd && idx >= 0) {
      e.preventDefault();
      choose(items[idx]);
    } else if (e.key === 'Escape') close();
  });
  return { el: wrap, input: inp };
}

// ---------- tags: chips + list + add ----------
function tagPicker({ tags, options, onChange, onAddNew }) {
  const box = h('div', { class: 'tagbox' });
  let cur = [...tags];
  const draw = () => {
    box.replaceChildren(
      ...cur.map((t) =>
        h(
          'span',
          { class: 'tag' },
          t,
          h(
            'b',
            {
              class: 'x',
              title: 'Remove',
              onClick: () => {
                cur = cur.filter((x) => x !== t);
                onChange(cur);
                draw();
              },
            },
            '×'
          )
        )
      ),
      c.el
    );
  };
  const add = (t) => {
    t = t.trim();
    if (!t || cur.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    cur.push(t);
    onChange(cur);
    c.input.value = '';
    draw();
    c.input.focus();
  };
  const c = combo({
    placeholder: 'Add a tag',
    options: () => options().filter((o) => !cur.some((x) => x.toLowerCase() === o.toLowerCase())),
    onPick: (t, _d, isNew) => {
      add(t);
    },
    onAddNew: (t) => onAddNew && onAddNew(t),
    addWord: 'Add tag',
  });
  c.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && c.input.value.trim()) {
      e.preventDefault();
      const t = c.input.value.trim();
      const known = options().some((o) => o.toLowerCase() === t.toLowerCase());
      if (!known) onAddNew && onAddNew(t);
      add(t);
    }
  });
  draw();
  return box;
}

// ---------- lists the user can add to (kinds, tags, jobs) ----------
K.lists = { custom: {}, used: {} };
async function loadLists() {
  K.lists = await api('listsGet');
}
const DEF = {
  kinds: [
    'House',
    'Apartment',
    'Store',
    'Restaurant',
    'Bar',
    'Cafe',
    'Park',
    'Street',
    'Warehouse',
    'Office',
    'School',
    'Hospital',
    'Church',
    'Studio',
    'Farm',
    'Parking lot',
    'Beach',
    'Hotel',
    'Gym',
    'Factory',
    'Garage',
    'Rooftop',
    'Forest',
    'Lake',
    'Bridge',
    'Cemetery',
    'Theater',
    'Library',
    'Train station',
    'Airport',
    'Gas station',
    'Basement',
    'Barn',
  ],
  tagsPlaces: [
    'Free',
    'Paid',
    'Permit needed',
    'Parking',
    'Power',
    'Restrooms',
    'Quiet',
    'Indoor',
    'Outdoor',
    'Night shoot ok',
    'Pet friendly',
    'Wheelchair access',
    'Cell service',
    'Crew parking',
  ],
  tagsPeople: [
    'Reliable',
    'Has truck',
    'Has own gear',
    'Local',
    'Will travel',
    'Bilingual',
    'Preferred',
    'Student',
    'Intern',
    'Do not rehire',
  ],
};
const listOf = (name) => {
  const base = DEF[name] || [];
  return [...new Set([...base, ...((K.lists.custom || {})[name] || []), ...((K.lists.used || {})[name] || [])].filter(Boolean))].sort(
    (a, b) => a.localeCompare(b)
  );
};
async function listAdd(name, value) {
  await api('listAdd', name, value);
  await loadLists();
}
const jobOptions = () => {
  const extra = ((K.lists.custom || {}).jobs || []).concat((K.lists.used || {}).jobs || []).map((x) => {
    const [dept, job] = x.split('|');
    return { dept, job };
  });
  return [...JOBS, ...extra].filter((x) => x.job);
};
const deptOptions = () =>
  [...new Set([...DEPTS, ...((K.lists.custom || {}).depts || []), ...((K.lists.used || {}).depts || [])].filter(Boolean))].sort();
function jobFields(j, onChange) {
  const dept = combo({
    value: j.dept || '',
    options: deptOptions,
    placeholder: 'Department',
    addWord: 'Add department',
    onType: (v) => {
      j.dept = v;
      j.deptManual = true;
      onChange();
    },
    onPick: (v) => {
      j.dept = v;
      j.deptManual = true;
      onChange();
    },
    onAddNew: (v) => listAdd('depts', v),
  });
  const job = combo({
    value: j.position || '',
    options: () => jobOptions().map((x) => ({ text: x.job, sub: x.dept, data: x })),
    placeholder: 'Type a job, like 1st AC',
    addWord: 'Add job',
    onType: (v) => {
      j.position = v;
      const m = jobOptions().find((x) => x.job.toLowerCase() === v.trim().toLowerCase());
      if (m && !j.deptManual) {
        j.dept = m.dept;
        dept.input.value = m.dept;
      }
      onChange();
    },
    onPick: (v, data) => {
      j.position = v;
      if (data && (!j.deptManual || !j.dept)) {
        j.dept = data.dept;
        dept.input.value = data.dept;
      }
      onChange();
    },
    onAddNew: (v) => {
      listAdd('jobs', (j.dept || '') + '|' + v);
    },
  });
  job.input.addEventListener('blur', () => {
    const v = job.input.value.trim();
    if (v && !jobOptions().some((x) => x.job.toLowerCase() === v.toLowerCase())) listAdd('jobs', (j.dept || '') + '|' + v);
  });
  return { job: job.el, dept: dept.el };
}

// ---------- unsaved changes ----------
K.guard = null;
const alwaysSave = () => localStorage.getItem('always_save') === '1';
async function leaveOk() {
  const g = K.guard;
  if (!g || !g.dirty()) {
    K.guard = null;
    return true;
  }
  if (alwaysSave()) {
    const ok = await g.save();
    if (ok) K.guard = null;
    return ok;
  }
  return new Promise((res) => {
    let close;
    const done = (v) => {
      close();
      res(v);
    };
    close = modal(
      'Save your changes?',
      h(
        'div',
        {},
        h('p', { class: 'sub' }, 'You changed something and have not saved it yet.'),
        h(
          'div',
          { class: 'btns', style: { flexWrap: 'wrap' } },
          h(
            'button',
            {
              class: 'go',
              onClick: async () => {
                const ok = await g.save();
                if (ok) {
                  K.guard = null;
                  done(true);
                } else done(false);
              },
            },
            'Yes, save'
          ),
          h(
            'button',
            {
              class: 'ob2',
              onClick: () => {
                localStorage.setItem('always_save', '1');
                g.save().then((ok) => {
                  if (ok) {
                    K.guard = null;
                    done(true);
                  } else done(false);
                });
              },
            },
            'Yes, always'
          ),
          h(
            'button',
            {
              class: 'ob2',
              onClick: () => {
                K.guard = null;
                done(true);
              },
            },
            'No, leave without saving'
          ),
          h('a', { class: 'lnk', onClick: () => done(false) }, 'Stay here')
        ),
        h('div', { class: 'hint' }, '"Yes, always" saves for you each time. You can turn that off in Settings.')
      ),
      { onClose: () => res(false) }
    );
  });
}
setInterval(
  async () => {
    const g = K.guard;
    if (g && g.dirty() && document.body.contains(g.root)) {
      const ok = await g.save(true);
      if (ok) toast('Saved automatically.');
    }
  },
  15 * 60 * 1000
);
// dim save button until something changes
// unsaved: the form was filled in by something other than typing (Quick add) and holds what
// nobody has saved yet, so it counts as changed from the start: Save is ready and leaving asks.
function dirtyBar({ root, snap, save, btn, unsaved }) {
  let base = unsaved ? null : snap();
  const dirty = () => snap() !== base;
  btn.dataset.guarded = '1'; // dirtyBar owns this button's enabled state
  const paint = () => {
    const d = dirty();
    btn.disabled = !d;
    btn.classList.toggle('mute', !d);
  };
  // One save at a time. A new person has no id yet, so two saves running together both
  // insert and the book ends up with the same person twice: a fast double-click on Save
  // was enough to do it. The button is held down for the duration as well, so the second
  // click has nothing to hit rather than being quietly dropped.
  let saving = null;
  const guarded = async (quiet) => {
    if (saving) return saving;
    const wasDisabled = btn.disabled;
    btn.disabled = true;
    saving = (async () => {
      try {
        const ok = await save(quiet);
        if (ok) {
          base = snap();
          paint();
        }
        return ok;
      } finally {
        saving = null;
        if (!btn.isConnected) return;
        if (wasDisabled) btn.disabled = true;
        else paint();
      }
    })();
    return saving;
  };
  const g = {
    root,
    dirty,
    rebase: () => {
      base = snap();
      paint();
    },
    save: guarded,
    paint,
    get saving() {
      return !!saving;
    },
  };
  root.addEventListener('input', () => setTimeout(paint, 0));
  root.addEventListener('change', () => setTimeout(paint, 0));
  root.addEventListener('click', () => setTimeout(paint, 0));
  K.guard = g;
  paint();
  return g;
}

// Import and export, one menu for People, Projects and Locations.
async function csvImport(kind, after, given) {
  const word = kind === 'locations' ? 'locations' : 'projects';
  const r = await api('csvPick', kind, given);
  if (!(await need(r))) return;
  if (!r.total) return toast(`That file has no ${word} in it.`);
  if (
    !(await confirmBox(
      `Bring in ${r.total} ${r.total === 1 ? word.slice(0, -1) : word}?`,
      `${r.total - r.same} ${r.total - r.same === 1 ? 'is' : 'are'} new. ${r.same} already ${r.same === 1 ? 'exists' : 'exist'} and will be skipped.` +
        (r.badDates ? ` ${plural(r.badDates, 'date')} could not be read and will be left out. Dates work as 2026-10-09 or 10/9/2026.` : ''),
      'Import',
      'Cancel'
    ))
  )
    return;
  const res = await api('csvApply', kind, r.rows);
  if (!(await need(res))) return;
  toast(`Added ${res.added}, skipped ${res.skipped}.`, 7000);
  after && after();
}
async function exportAs(kind, fmt, ids) {
  const word = { people: ['person', 'people'], locations: ['location', 'locations'], projects: ['project', 'projects'] }[kind];
  const r = await api('exportFile', kind, fmt, ids && ids.length ? ids : null);
  if (r && r.cancelled) return;
  if (await need(r)) {
    if (fmt === 'print') return;
    toast(`Saved ${plural(r.count, word[0], word[1])}.`, 4000);
  }
}
// ioButton(kind, after, getSelected). Shows one Import / Export button with a menu.
function ioButton(kind, after, getSelected) {
  return h(
    'button',
    {
      class: 'ob2 sm',
      title: 'Bring a file in, or save your list to a file',
      onClick: (e) => {
        const sel = getSelected ? getSelected() : [];
        const items = [{ label: 'Import from a file...', run: () => (kind === 'people' ? importFlow(after) : csvImport(kind, after)) }];
        const fm = [
          ['csv', 'CSV (opens in Excel)'],
          ['xlsx', 'Excel sheet'],
          ['pdf', 'PDF'],
        ];
        if (kind === 'people') fm.push(['vcard', 'Contact cards (one .vcf file)'], ['contacts', 'EF Komanda contacts file']);
        fm.push(['print', 'Print']);
        if (sel.length)
          for (const [f, t] of fm) items.push({ label: `Export the ${sel.length} selected as ${t}`, run: () => exportAs(kind, f, sel) });
        for (const [f, t] of fm) items.push({ label: `Export all as ${t}`, run: () => exportAs(kind, f) });
        menu(e.currentTarget, items);
      },
    },
    'Import / Export'
  );
}

// Active / Archived switch for a list page. Used by Projects and Locations.
// One Clear on every list, which puts the search box, the chips and any job or department
// menu back to how the page opens. It hides itself when there is nothing set, so it is not
// a button that does nothing most of the time.
const copySvg = () => SV('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>');

function clearBtn(isSet, onClear) {
  const b = h('button', { class: 'ob2 sm', title: 'Clear the search and put the filters back', onClick: onClear }, 'Clear filters');
  b.sync = () => {
    b.style.display = isSet() ? '' : 'none';
  };
  b.sync();
  return b;
}

function archiveView({ word, listCall, archiveCall, countKey, lv, setAll }) {
  let chip = 'active',
    n = 0;
  const chips = h('div', { class: 'chips' });
  const banner = h('div', {});
  async function load() {
    const all = await api(listCall, { archived: chip === 'archived' });
    setAll(all);
    n = (await api('archiveCounts'))[countKey];
    chips.replaceChildren(
      ...[
        ['active', 'Active'],
        ['archived', 'Archived' + (n ? ` (${n})` : '')],
      ].map(([k, t]) =>
        h(
          'button',
          {
            class: 'c' + (k === chip ? ' on' : '') + (k === 'archived' && n ? ' hot' : ''),
            onClick: () => {
              chip = k;
              load();
            },
          },
          t
        )
      )
    );
    banner.replaceChildren(
      ...(chip === 'archived'
        ? [
            h(
              'div',
              { class: 'note' },
              all.length
                ? `These ${word} are hidden. Press Restore to bring one back. Nothing here is lost.`
                : `Nothing is archived. When you archive one, it waits here until you restore it.`
            ),
          ]
        : [])
    );
    lv.setAction(
      chip === 'archived'
        ? {
            label: 'Restore',
            run: async (r) => {
              await api(archiveCall, r.id, false);
              toast(r.name + ' is back.');
              load();
            },
          }
        : null
    );
  }
  load();
  return { chips, banner, archived: () => chip === 'archived', count: () => n, reload: load };
}

// Each page says what belongs in the top bar. go() clears it first, so a page that says
// nothing simply shows nothing rather than the last page's numbers.
function topStats(pairs) {
  const box = $('.tstats');
  if (!box) return;
  const kids = [];
  for (const [n, label] of pairs || []) {
    if (kids.length) kids.push(h('span', { class: 'tsep' }));
    kids.push(h('span', { class: 'tstat' }, h('b', {}, String(n)), label));
  }
  box.replaceChildren(...kids);
}
