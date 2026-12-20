// Report a problem (design-specs\report-a-problem.md, Piece 4): one zip, holding about.txt and
// Komanda's report log, saved in Downloads for the person to attach to an email.
//
// The report log is a second log, apart from komanda.log, and it is the only log that ever goes in
// the zip. It is clean by the way it is written, not by being cleaned afterwards: a line is a time,
// one of the fixed labels below, and at most a count and a kind. The kind is an error's code or
// class name, such as ENOENT or TypeError. An error's own words, its stack, a path, a name or
// anything from the book has no way in, because note() takes none of them.
//
// komanda.log keeps the full error text for looking at on the PC itself. It never leaves the PC.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const APP = 'EF Komanda';
const SHORT = 'Komanda';
const SUPPORT = 'eftoolssupport@eyalfilkovsky.com';
const DAYS = 14;
const MAX_BYTES = 256 * 1024; // the report log never grows past this; the oldest lines go first

// Everything the report log can say. A label that is not here is not written.
const LABELS = {
  started: 'Komanda started',
  closed: 'Komanda closed',
  book_opened: 'the book opened',
  book_set_aside: 'a damaged book was set aside and a new one started',
  book_set_aside_failed: 'a damaged book could not be set aside',
  start_failed: 'Komanda could not start',
  window_failed: 'the window could not open',
  crash: 'an error Komanda did not expect',
  crash_page: 'an error on the page Komanda did not expect',
  close_failed: 'the book could not be closed cleanly',
  backup_made: 'a backup was made',
  backup_failed: 'a backup could not be made',
  backup_no_place: 'No backup: no location is set.',
  backup_before_update_failed: 'the backup before an update could not be made',
  update_failed: 'the check for a new version failed',
  update_ready: 'a new version was downloaded',
  look_failed: 'the shared look file could not be read or saved',
  apps_note_failed: 'the note for the other EF apps could not be written',
  browser_failed: 'the web browser could not be opened',
  lookup_failed: 'a call sheet look-up failed',
  report_saved: 'a problem report was saved',
  // What the person did, in counts only (R011). Never a name: the label is fixed and the count is a number.
  person_added: 'a person was added',
  people_deleted: 'people were deleted',
  people_archived: 'people were archived',
  people_restored: 'people were taken out of the archive',
  project_added: 'a project was added',
  projects_deleted: 'projects were deleted',
  projects_archived: 'projects were archived',
  projects_restored: 'projects were taken out of the archive',
  location_added: 'a location was added',
  locations_deleted: 'locations were deleted',
  locations_archived: 'locations were archived',
  locations_restored: 'locations were taken out of the archive',
  people_merged: 'people were joined',
  imported: 'rows were brought in',
  undone: 'a change was undone',
  book_restored: 'the book was put back from a backup',
  book_erased: 'the book was erased',
  action_failed: 'an action failed',
};

// One report-log line for what an api call did, from its name, its arguments and its answer. It
// returns a label and a count, and never anything from the book: an id or a name never leaves here.
const BULK = {
  peopleBulk: { delete: 'people_deleted', archive: 'people_archived', restore: 'people_restored' },
  projectsBulk: { delete: 'projects_deleted', archive: 'projects_archived', restore: 'projects_restored' },
  locationsBulk: { delete: 'locations_deleted', archive: 'locations_archived', restore: 'locations_restored' },
};
const ONE = {
  personDelete: 'people_deleted',
  projectDelete: 'projects_deleted',
  locationDelete: 'locations_deleted',
};
const ARCHIVE_ONE = {
  personArchive: ['people_archived', 'people_restored'],
  projectArchive: ['projects_archived', 'projects_restored'],
  locationArchive: ['locations_archived', 'locations_restored'],
};
const ADDED = { personSave: 'person_added', projectSave: 'project_added', locationSave: 'location_added' };
const num = (n) => (Number.isInteger(n) && n >= 0 ? n : undefined);
function activity(name, args, r) {
  const a = Array.isArray(args) ? args : [];
  if (r && r.thrown) return { label: 'action_failed', err: r.code || 'unknown' };
  if (!r || r.ok === false) {
    // No location set is not a failure: the log says what happened instead (R015).
    if (name === 'backupNow' || name === 'backupAuto') return { label: r && r.noPlace ? 'backup_no_place' : 'backup_failed' };
    return null;
  }
  if (BULK[name]) {
    const label = BULK[name][a[1]];
    return label ? { label, count: num(r.count) } : null;
  }
  if (ONE[name]) return { label: ONE[name], count: 1 };
  if (ARCHIVE_ONE[name]) return { label: ARCHIVE_ONE[name][a[1] ? 0 : 1], count: 1 };
  if (ADDED[name]) return a[0] && !a[0].id ? { label: ADDED[name] } : null;
  if (name === 'backupNow' || name === 'backupAuto') return r.skipped ? null : { label: 'backup_made' };
  if (name === 'mergeMany') return { label: 'people_merged', count: num(r.count) };
  if (name === 'merge') return { label: 'people_merged', count: 1 };
  if (name === 'importApply') return { label: 'imported', count: num(r.added) };
  if (name === 'csvApply') return { label: 'imported', count: num(r.count) };
  if (name === 'undoDo') return { label: 'undone' };
  if (name === 'restoreApply') return { label: 'book_restored' };
  if (name === 'eraseEverything') return { label: 'book_erased' };
  return null;
}

// The kind of an error, from a closed set of shapes: a Node or SQLite code (ENOENT, EPERM,
// SQLITE_CONSTRAINT_UNIQUE, ERR_INVALID_ARG_TYPE) or the name of its class (TypeError). Never its
// message. Anything else is "unknown".
function kindOf(err) {
  if (err == null) return '';
  if (typeof err === 'string') return /^[A-Z][A-Z0-9_]{2,40}$/.test(err) ? err : 'unknown';
  const code = err && err.code;
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{2,40}$/.test(code)) return code;
  const name = err && err.name;
  if (typeof name === 'string' && /^[A-Z][A-Za-z]{2,30}Error$|^Error$/.test(name)) return name;
  return 'unknown';
}
// One clean line, or '' when the label is not one of ours.
function line(label, { err, count, version, now = new Date() } = {}) {
  const words = LABELS[label];
  if (!words) return '';
  let s = now.toISOString() + ' ' + words;
  if (label === 'started' && /^\d+\.\d+\.\d+$/.test(String(version || ''))) s += ' (version ' + version + ')';
  if (Number.isInteger(count) && count >= 0 && count < 1e6) s += ' (' + count + ')';
  const k = kindOf(err);
  if (k) s += ': ' + k;
  return s;
}
function note(file, label, opts) {
  const s = line(label, opts);
  if (!s) return false;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    let old = '';
    try {
      old = fs.readFileSync(file, 'utf8');
    } catch {
      /* no report log yet */
    }
    let all = old + s + '\n';
    if (Buffer.byteLength(all) > MAX_BYTES) {
      const rows = all.split('\n');
      while (rows.length > 1 && Buffer.byteLength(rows.join('\n')) > MAX_BYTES / 2) rows.shift();
      all = rows.join('\n');
    }
    fs.writeFileSync(file, all);
    return true;
  } catch {
    return false;
  }
}
// The lines of the last 14 days. A line that is not in the clean shape is left out, so a file
// someone edited, or one from a later version with other labels, can add nothing of its own.
const SHAPES = Object.values(LABELS);
function cleanLine(row) {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z) (.+)$/.exec(row);
  if (!m) return null;
  const rest = m[2];
  const words = SHAPES.find((w) => rest === w || rest.startsWith(w + ' (') || rest.startsWith(w + ': '));
  if (!words) return null;
  const tail = rest.slice(words.length);
  if (!/^( \((version \d+\.\d+\.\d+|\d{1,6})\))*(: ([A-Z][A-Z0-9_]{2,40}|[A-Z][A-Za-z]{2,30}Error|Error|unknown))?$/.test(tail))
    return null;
  return { at: new Date(m[1]), text: row };
}
function recent(file, now = new Date()) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
  const from = now.getTime() - DAYS * 24 * 3600 * 1000;
  const keep = text
    .split('\n')
    .map(cleanLine)
    .filter((l) => l && l.at.getTime() >= from)
    .map((l) => l.text);
  return keep.length ? keep.join('\r\n') + '\r\n' : '';
}

// "Windows 11 24H2", from the build number. A build this list does not know is given by number.
const BUILDS = [
  [26200, 'Windows 11 25H2'],
  [26100, 'Windows 11 24H2'],
  [22631, 'Windows 11 23H2'],
  [22621, 'Windows 11 22H2'],
  [22000, 'Windows 11 21H2'],
  [19045, 'Windows 10 22H2'],
  [19044, 'Windows 10 21H2'],
];
function windowsVersion(release = os.release(), platform = process.platform) {
  if (platform !== 'win32') return platform === 'darwin' ? 'macOS' : 'Linux';
  const build = Number(String(release).split('.')[2]);
  if (!Number.isInteger(build)) return 'Windows';
  const hit = BUILDS.find(([b]) => build === b);
  if (hit) return hit[1];
  return (build >= 22000 ? 'Windows 11' : 'Windows 10') + ' (build ' + build + ')';
}

const two = (n) => String(n).padStart(2, '0');
// "EF Komanda - Problem report - 2026-12-13 11-42.zip", in the PC's own time.
function fileName(now = new Date()) {
  return `${APP} - Problem report - ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}-${two(now.getMinutes())}.zip`;
}
function aboutText({ version, windows, now = new Date() }) {
  const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  return [`${APP}`, `Version ${version}`, `Windows version: ${windows}`, `Made ${when}`, ''].join('\r\n');
}
// The email that opens, word for word (section 5).
function email({ version, windows, name }) {
  const subject = `${APP} ${version} problem report`;
  const body = [
    'Hi Eyal,',
    '',
    'What happened:',
    '',
    'What I was doing just before:',
    '',
    `The file ${name} is in my Downloads folder. I attached it to this email.`,
    '',
    `${APP} ${version} on ${windows}`,
  ].join('\r\n');
  return { to: SUPPORT, subject, body, url: `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
}

// ---- a small zip writer. Only what a report needs: a few short text files, deflated. ----
let CRC = null;
function crc32(buf) {
  if (!CRC) {
    CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let at = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const raw = Buffer.from(f.text, 'utf8');
    const packed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // names are UTF-8
    head.writeUInt16LE(8, 8);
    head.writeUInt16LE(time, 10);
    head.writeUInt16LE(date, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(name.length, 26);
    parts.push(head, name, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt16LE(time, 12);
    c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(at, 42);
    central.push(c, name);
    at += head.length + name.length + packed.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

// Saves the report in the given folder. about.txt always goes in; the log goes in only when it
// has a line from the last 14 days. Written to a .part file first and then renamed, so a full
// disk never leaves half a zip behind.
function save({ folder, logFile, version, now = new Date(), windows = windowsVersion() }) {
  const name = fileName(now);
  const file = path.join(folder, name);
  const files = [{ name: 'about.txt', text: aboutText({ version, windows, now }) }];
  const log = recent(logFile, now);
  if (log) files.push({ name: 'komanda-report-log.txt', text: log });
  const part = file + '.part';
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(part, zip(files, now));
    fs.renameSync(part, file);
  } catch (e) {
    try {
      fs.rmSync(part, { force: true });
    } catch {
      /* nothing to clear */
    }
    const code = (e && e.code) || '';
    return { ok: false, why: code === 'ENOSPC' ? 'full' : code === 'EACCES' || code === 'EPERM' || code === 'EROFS' ? 'locked' : code === 'ENOENT' ? 'nofolder' : 'other' };
  }
  return { ok: true, file, name, files: files.map((f) => f.name), mail: email({ version, windows, name }), windows };
}

module.exports = {
  APP,
  SHORT,
  SUPPORT,
  DAYS,
  LABELS,
  kindOf,
  line,
  note,
  recent,
  cleanLine,
  windowsVersion,
  fileName,
  aboutText,
  email,
  zip,
  crc32,
  save,
  activity,
};
