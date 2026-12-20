// Core: state, password lock, recovery key, private-part storage.
const fs = require('fs');
const path = require('path');
const C = require('./crypto');
const D = require('./db');
const DAY = 86400000; // one day in milliseconds

const COMMON = [
  'password',
  '12345678',
  '123456789',
  'qwertyuiop',
  'iloveyou',
  '11111111',
  'password1',
  'abc12345',
  'letmein1',
  'welcome1',
  'admin123',
  'qwerty123',
  '1q2w3e4r',
  '00000000',
  'football',
  'baseball',
  'komanda1',
];
const state = { dir: null, db: null, file: null, dk: null, cache: new Map(), skipped: false, platform: null, fails: 0 };

// Undo, Redo and Restore replace the book file under the app. Anything held in memory about
// the old file registers here, and is dropped when that happens.
const swapHooks = [];
const onSwap = (fn) => {
  swapHooks.push(fn);
};
const bookSwapped = () => {
  for (const fn of swapHooks) {
    try {
      fn();
    } catch {
      /* rebuilt on next use */
    }
  }
};

function init(dir, platform) {
  state.platform = platform || {};
  const o = D.open(D.dataDir(dir));
  state.db = o.db;
  state.file = o.file;
  state.dir = o.dir;
  state.fails = Number(D.getMeta(state.db, 'fail_count', 0));
  tryRemember();
  return o;
}

function strength(pw) {
  pw = String(pw || '');
  if (!pw) return { score: 0, label: '', ok: false };
  if (COMMON.includes(pw.toLowerCase())) return { score: 0, label: 'Too easy to guess. Try three or four words.', ok: false };
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  const k = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (k >= 3) s++;
  if (/\s/.test(pw) && pw.length >= 14) s++;
  const score = Math.min(3, Math.max(pw.length < 8 ? 0 : 1, Math.ceil(s * 0.75)));
  const label =
    pw.length < 8
      ? 'Too short. Use at least 8 letters or numbers.'
      : score >= 3
        ? 'Strong. Nice.'
        : score === 2
          ? 'Good. A longer password is stronger. Try three or four words.'
          : 'Weak. Add more words or numbers.';
  return { score, label, ok: pw.length >= 8 && score >= 1 };
}

const hasPassword = () => !!D.getMeta(state.db, 'wrap_pw');

function status() {
  return {
    hasPassword: hasPassword(),
    unlocked: !!state.dk,
    skipped: state.skipped,
    setupDone: D.getMeta(state.db, 'setup_done') === '1',
    version: D.APP_VERSION,
    layout: D.LAYOUT,
    theme: D.getMeta(state.db, 'theme', 'eyal'),
    file: state.file,
  };
}

function loadCache() {
  state.cache.clear();
  const rows = state.db.prepare("SELECT owner, enc FROM priv WHERE kind='profile'").all();
  for (const r of rows) {
    try {
      state.cache.set(r.owner, C.openJSON(state.dk, r.enc));
    } catch {
      /* skip unreadable */
    }
  }
}

async function setupPassword(pw) {
  const st = strength(pw);
  if (!st.ok) throw new Error(st.label || 'Pick a stronger password.');
  if (hasPassword()) throw new Error('A password is already set.');
  const dk = C.randomKey();
  const rk = C.newRecoveryKey();
  const kp = await C.newKeyPair();
  const db = state.db;
  // The four parts of a password are useless one without the other: all of them, or none.
  const wrapPw = C.wrapKey(dk, pw),
    wrapRk = C.wrapKey(dk, C.cleanKey(rk)),
    sealedPriv = C.b64(C.seal(dk, Buffer.from(kp.privateKey)));
  db.transaction(() => {
    D.setJSON(db, 'wrap_pw', wrapPw);
    D.setJSON(db, 'wrap_rk', wrapRk);
    D.setMeta(db, 'backup_pub', kp.publicKey);
    D.setMeta(db, 'backup_priv', sealedPriv);
  })();
  state.dk = dk;
  state.skipped = false;
  state.cache.clear();
  return { ok: true, recoveryKey: rk };
}

function failDelay() {
  const until = Number(D.getMeta(state.db, 'fail_until', 0));
  return Math.max(0, until - Date.now());
}
function noteFail() {
  state.fails++;
  D.setMeta(state.db, 'fail_count', state.fails);
  if (state.fails >= 5) D.setMeta(state.db, 'fail_until', Date.now() + Math.min(300000, 2000 * 2 ** (state.fails - 5)));
}
function noteOk() {
  state.fails = 0;
  D.setMeta(state.db, 'fail_count', 0);
  D.setMeta(state.db, 'fail_until', 0);
}

function unlock(pw, remember) {
  const wait = failDelay();
  if (wait > 0) return { ok: false, wait: Math.ceil(wait / 1000), error: 'Too many tries. Wait ' + Math.ceil(wait / 1000) + ' seconds.' };
  try {
    state.dk = C.unwrapKey(D.getJSON(state.db, 'wrap_pw'), pw);
  } catch {
    noteFail();
    return { ok: false, error: 'That password is not right.' };
  }
  noteOk();
  state.skipped = false;
  loadCache();
  if (remember && remember.days !== 'none') saveRemember(remember.days);
  return { ok: true };
}

function recover(key, newPw) {
  const st = strength(newPw);
  if (!st.ok) return { ok: false, error: st.label || 'Pick a stronger password.' };
  let dk;
  try {
    dk = C.unwrapKey(D.getJSON(state.db, 'wrap_rk'), C.cleanKey(key));
  } catch {
    return { ok: false, error: 'That recovery key is not right.' };
  }
  const rk = C.newRecoveryKey();
  D.setJSON(state.db, 'wrap_pw', C.wrapKey(dk, newPw));
  D.setJSON(state.db, 'wrap_rk', C.wrapKey(dk, C.cleanKey(rk)));
  state.dk = dk;
  noteOk();
  loadCache();
  return { ok: true, recoveryKey: rk };
}

function changePassword(oldSecret, newPw, usedRecovery) {
  const st = strength(newPw);
  if (!st.ok) return { ok: false, error: st.label };
  let dk;
  try {
    dk = usedRecovery
      ? C.unwrapKey(D.getJSON(state.db, 'wrap_rk'), C.cleanKey(oldSecret))
      : C.unwrapKey(D.getJSON(state.db, 'wrap_pw'), oldSecret);
  } catch {
    return { ok: false, error: usedRecovery ? 'That recovery key is not right.' : 'The old password is not right.' };
  }
  const rk = C.newRecoveryKey();
  D.setJSON(state.db, 'wrap_pw', C.wrapKey(dk, newPw));
  D.setJSON(state.db, 'wrap_rk', C.wrapKey(dk, C.cleanKey(rk)));
  return { ok: true, recoveryKey: rk };
}
function newRecoveryKeyFor(pw) {
  let dk;
  try {
    dk = C.unwrapKey(D.getJSON(state.db, 'wrap_pw'), pw);
  } catch {
    return { ok: false, error: 'That password is not right.' };
  }
  const rk = C.newRecoveryKey();
  D.setJSON(state.db, 'wrap_rk', C.wrapKey(dk, C.cleanKey(rk)));
  return { ok: true, recoveryKey: rk };
}

// Locking ends any "skipped": the next start must ask for the password (R016).
function lock() {
  state.dk = null;
  state.skipped = false;
  state.cache.clear();
  clearRemember();
  return { ok: true };
}
function lockKeepRemember() {
  state.dk = null;
  state.skipped = false;
  state.cache.clear();
  return { ok: true };
}
// "Skip for now" at setup, and "Open without it" at the lock screen: names, phones and emails, no
// private fields. Setup's Finish no longer calls this once a password is made (R016).
function skipPassword() {
  state.skipped = true;
  return { ok: true };
}

// Remember me: the unlock key is saved locked to the Windows login (safeStorage), and expires.
const remFile = () => path.join(state.dir, 'komanda-remember.bin');
function saveRemember(days) {
  const sp = state.platform.safe;
  if (!sp) return;
  const ms = days === 'session' ? 0 : days === 'forever' ? 3650 * DAY : Number(days) * DAY;
  if (days === 'session') {
    state.platform.sessionKey = state.dk;
    return;
  }
  const payload = JSON.stringify({ exp: Date.now() + ms, dk: state.dk.toString('base64') });
  fs.writeFileSync(remFile(), sp.encrypt(payload));
  D.setMeta(state.db, 'remember_until', Date.now() + ms);
}
function clearRemember() {
  try {
    fs.unlinkSync(remFile());
  } catch {
    /* none */
  }
  state.platform.sessionKey = null;
  D.setMeta(state.db, 'remember_until', 0);
}
function tryRemember() {
  if (!hasPassword()) return false;
  try {
    const sp = state.platform.safe;
    if (state.platform.sessionKey) {
      state.dk = state.platform.sessionKey;
      loadCache();
      return true;
    }
    if (!sp || !fs.existsSync(remFile())) return false;
    // If this file is damaged, forget it and ask for the password rather than refusing to start.
    let p;
    try {
      p = JSON.parse(sp.decrypt(fs.readFileSync(remFile())));
    } catch {
      clearRemember();
      return false;
    }
    if (!p || !p.dk || !p.exp) {
      clearRemember();
      return false;
    }
    if (Date.now() > p.exp) {
      clearRemember();
      return false;
    }
    state.dk = Buffer.from(p.dk, 'base64');
    loadCache();
    return true;
  } catch {
    return false;
  }
}

// Private storage
function needKey() {
  if (!state.dk) {
    const e = new Error('LOCKED');
    e.code = 'LOCKED';
    throw e;
  }
}
function getProfile(id) {
  return state.dk ? state.cache.get(id) || {} : null;
}
function setProfile(id, obj) {
  needKey();
  state.db.prepare("INSERT OR REPLACE INTO priv(owner,kind,enc) VALUES(?, 'profile', ?)").run(id, C.sealJSON(state.dk, obj));
  state.cache.set(id, obj);
}
function getPriv(owner, kind) {
  if (!state.dk) return null;
  const r = state.db.prepare('SELECT enc FROM priv WHERE owner=? AND kind=?').get(owner, kind);
  if (!r) return {};
  try {
    return C.openJSON(state.dk, r.enc);
  } catch {
    return {};
  }
}
function setPriv(owner, kind, obj) {
  needKey();
  state.db.prepare('INSERT OR REPLACE INTO priv(owner,kind,enc) VALUES(?,?,?)').run(owner, kind, C.sealJSON(state.dk, obj));
}
function delPriv(owner, kind) {
  state.db.prepare('DELETE FROM priv WHERE owner=? AND kind=?').run(owner, kind);
  if (kind === 'profile') state.cache.delete(owner);
}
function allPrivOf(kind) {
  if (!state.dk) return [];
  return state.db
    .prepare('SELECT owner, enc FROM priv WHERE kind=?')
    .all(kind)
    .map((r) => {
      try {
        return { owner: r.owner, v: C.openJSON(state.dk, r.enc) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

module.exports = {
  DAY,
  onSwap,
  bookSwapped,
  state,
  init,
  strength,
  status,
  hasPassword,
  setupPassword,
  unlock,
  recover,
  changePassword,
  newRecoveryKeyFor,
  lock,
  lockKeepRemember,
  skipPassword,
  saveRemember,
  tryRemember,
  getProfile,
  setProfile,
  getPriv,
  setPriv,
  delPriv,
  allPrivOf,
  needKey,
  loadCache,
};
