// The one door between the screens and everything in src/. It lives here, not in main.js, so
// that it can be tested without Electron. main.js decides only whether the caller is the app's
// own page; this decides what a call may be, and what comes back when it fails.

// What an unexpected failure looks like: a programming error, a database error or a file
// system error. A plain Error thrown by the data layer is a sentence meant for the screen.
const unexpected = (e) => !(e && e.constructor === Error) || /^(E[A-Z0-9_]+|SQLITE_)/.test(String(e.code || ''));
const plainWords = (e) => {
  const c = String((e && e.code) || '');
  if (c === 'ENOENT') return 'That file or folder is not there any more.';
  if (c === 'EACCES' || c === 'EPERM' || c === 'EBUSY')
    return 'Windows would not let Komanda use that file or folder. Close it in any other program and try again.';
  if (c === 'ENOSPC') return 'The disk is full, so that could not be saved.';
  return 'Something went wrong inside Komanda and that step was not finished. The details are in komanda.log (Settings, This computer, Show in Explorer).';
};

// api is the object build(ui) returns. log takes one line of text.
function makeDispatch(api, log = () => {}) {
  return async function dispatch(name, args) {
    try {
      if (
        typeof name !== 'string' ||
        !Array.isArray(args) ||
        !Object.prototype.hasOwnProperty.call(api, name) ||
        typeof api[name] !== 'function'
      )
        throw Object.assign(new Error('Unknown action'), { code: 'UNKNOWN_ACTION' });
      return await api[name](...args);
    } catch (e) {
      if (e && e.code === 'LOCKED') return { ok: false, error: 'Unlock first.', code: 'LOCKED' };
      if (!unexpected(e)) return { ok: false, error: e.message, code: e.code };
      // Not foreseen: write the real thing down, and give the page one plain sentence.
      try {
        log('api ' + String(name) + ': ' + ((e && (e.stack || e.message)) || String(e)));
      } catch {
        /* the log must never break a call */
      }
      return { ok: false, error: plainWords(e), code: e && e.code, thrown: true };
    }
  };
}

module.exports = { makeDispatch, unexpected, plainWords };
