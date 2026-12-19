// Shared setup for the tests. src/ imports nothing from Electron, so a plain Node process can
// drive the whole data layer with a stub standing in for the file dialogs.
const fs = require('fs');
const os = require('os');
const path = require('path');

const PW = 'night train demo pass 2026';
const noop = async () => null;

function stubUi(onSave) {
  return {
    pickFile: noop,
    pickFolder: noop,
    saveFile: async (o) => {
      if (onSave) onSave(o.defaultPath);
      return null;
    },
    pdf: async () => {},
    printHtml: async () => {},
    openUrl: () => ({ ok: true }),
    reportInfo: () => ({ version: '1.8.0', windows: 'Windows 11 24H2' }),
    reportSave: async () => ({ ok: true, name: 'EF Komanda - Problem report - 2026-12-19 11-42.zip', mailed: true }),
    reportShow: () => ({ ok: true }),
    openMail() {},
    showItem() {},
    suggest: noop,
    quit() {},
    relaunch() {},
    recent() {},
    zoomGet: () => 1,
    zoomSet() {},
    fullscreen() {},
    loginGet: () => ({}),
    loginSet() {},
    updateInfo: () => ({}),
    updateNow() {},
    openApp: () => ({ ok: true }),
    documentsDir: () => null,
  };
}

// A fresh book in its own temp folder, with the src/ modules reloaded so state does not leak
// between tests.
function freshBook(onSave) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-test-'));
  process.env.APPDATA = dir;
  process.env.USERPROFILE = dir;
  for (const m of Object.keys(require.cache)) if (m.includes(`${path.sep}src${path.sep}`)) delete require.cache[m];
  const core = require('../src/core');
  const { build } = require('../src/api');
  core.init(dir, { exePath: 'test', safe: null, documentsDir: () => null });
  const ui = stubUi(onSave);
  return {
    dir,
    core,
    ui,
    api: build(ui),
    D: require('../src/data'),
    B: require('../src/backup'),
    BK: require('../src/book'),
    IO: require('../src/io'),
    DB: require('../src/db'),
  };
}

// A book with one project, one shoot day, one person on it, one location and one saved sheet.
async function seeded(onSave) {
  const t = freshBook(onSave);
  await t.api.setupPassword(PW);
  t.projectId = (await t.api.projectSave({ name: 'Night Train' })).id;
  await t.api.dayAdd(t.projectId, '2026-10-09', 'Typed');
  t.personId = (await t.api.personSave({ first: 'Ava', last: 'Stone', jobs: [{ dept: 'Electric', position: 'Gaffer' }] })).id;
  await t.api.historyAddMany({ personId: t.personId, productionIds: [t.projectId], jobs: [{ dept: 'Electric', position: 'Gaffer' }] });
  t.locationId = (await t.api.locationSave({ name: "Rosie's Diner", address: '412 Maple Ave' })).id;
  await t.api.contactAdd({ locationId: t.locationId, personId: t.personId, label: 'Owner' });
  await t.api.projectPlaceAdd(t.projectId, t.locationId, 1);
  await t.api.csSave(t.projectId, '2026-10-09', { ...(await t.api.csGet(t.projectId, '2026-10-09')), notes: 'v1' });
  return t;
}

// Give the book somewhere to back up to.
function withBackupDir(t) {
  const bdir = path.join(t.dir, 'backups');
  fs.mkdirSync(bdir, { recursive: true });
  t.B.placeAdd('Test', bdir);
  t.B.forgetOverview();
  return bdir;
}
// An unlocked empty book, plus dates relative to today, for the tests that care about
// "ahead of now" rather than a fixed calendar.
async function book() {
  const t = freshBook();
  await t.api.setupPassword(PW);
  return t.api;
}
const iso = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const komandaFiles = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.komanda'));

module.exports = { PW, stubUi, freshBook, seeded, withBackupDir, komandaFiles, book, iso };
