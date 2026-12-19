// Every action the screens can ask for. Same list for the app and for tests.
const fs = require('fs');
const core = require('./core');
const D = require('./data');
const HOME = require('./home');
const B = require('./backup');
const CR = require('./credits');
const ML = require('./mail');
const CS = require('./callsheet');
const IO = require('./io');
const CSV = require('./csvio');
const A = require('./apps');
const DB = require('./db');
const BK = require('./book');
const { safeName } = require('./names');
const { state } = core;
// Today, by the clock on this PC. toISOString() gives the date in UTC, which is tomorrow's
// from early evening onwards in the Americas.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function build(ui) {
  // Files the screens may name: only ones this process handed out itself - a dialog answer, a
  // file it wrote, a file dropped on the window (main.js reports those through ui.grantPath).
  const P = require('path');
  const granted = new Set();
  const grant = (p) => {
    if (p && typeof p === 'string') granted.add(P.resolve(p));
    return p;
  };
  const isGranted = (p) => typeof p === 'string' && granted.has(P.resolve(p));
  const need = (p) => {
    if (!isGranted(p)) throw Object.assign(new Error('Komanda lost track of that file. Pick it again.'), { code: 'NOT_GRANTED' });
    return p;
  };
  ui.grantPath = grant;
  ui.isGranted = isGranted;
  // The recent list feeds the granted set, so only this process may add to it.
  const recentAdd = (f) => {
    const l = (api.prefGet('recent') || []).filter((x) => x !== f);
    l.unshift(f);
    DB.setMeta(state.db, 'ui_recent', JSON.stringify(l.slice(0, 10)));
    ui.recent && ui.recent(f);
    return { ok: true };
  };
  const api = {
    // lock
    status: () => {
      const s = core.status();
      if (ui.look) {
        s.theme = ui.look.current();
        s.lookFailed = ui.look.failed();
      }
      return s;
    },
    strength: (pw) => core.strength(pw),
    setupPassword: async (pw) => {
      const r = await core.setupPassword(pw);
      if (r.ok !== false) {
        DB.setMeta(state.db, 'setup_done', '1');
      }
      return r;
    },
    unlock: (pw, remember) => core.unlock(pw, remember),
    recover: (key, pw) => core.recover(key, pw),
    changePassword: (o, n, rec) => core.changePassword(o, n, rec),
    newRecoveryKey: (pw) => core.newRecoveryKeyFor(pw),
    lock: () => core.lock(),
    skipPassword: () => {
      DB.setMeta(state.db, 'setup_done', '1');
      return core.skipPassword();
    },
    tryRemember: () => ({ ok: core.tryRemember() }),
    // The look is shared by every EF app (src/look.js). Without the shared file (the tests, and
    // the scheduled backup, which has no window) it is kept in the book, as before 1.8.0.
    // A save that fails still changes the look here: saved: false says the other apps won't follow.
    setTheme: (t) => {
      if (!['eyal', 'light', 'dark', 'windows'].includes(t)) return { ok: false, error: 'No such look.' };
      if (ui.look) {
        const r = ui.look.set(t);
        return { ok: true, saved: r.ok };
      }
      DB.setMeta(state.db, 'theme', t);
      return { ok: true, saved: true };
    },
    // people
    peopleAll: (o) => D.peopleAll(o),
    personGet: (id) => D.personGet(id),
    personSave: (p, c) => D.personSave(p, c),
    personArchive: (id, on) => D.personArchive(id, on),
    personDelete: (id) => D.personDelete(id),
    contactArchiveUse: (id) => D.archiveUse(id),
    contactArchiveDrop: (id) => D.archiveDrop(id),
    personUsage: (id) => D.personUsage(id),
    photoGet: (k, id) => D.photoGet(k, id),
    photoSet: (k, id, u) => D.photoSet(k, id, u),
    historyAdd: (o) => D.historyAdd(o),
    historyUpdate: (id, p) => D.historyUpdate(id, p),
    historyRemove: (id) => D.historyRemove(id),
    historyDays: (id, d) => D.historyDays(id, d),
    // projects
    projectsAll: (o) => D.projectsAll(o),
    projectArchive: (id, on) => D.projectArchive(id, on),
    locationArchive: (id, on) => D.locationArchive(id, on),
    archiveCounts: () => D.archiveCounts(),
    projectGet: (id) => D.projectGet(id),
    projectSave: (p) => D.projectSave(p),
    projectDelete: (id) => D.projectDelete(id),
    dayAdd: (p, d, s) => D.dayAdd(p, d, s),
    dayRemove: (id) => D.dayRemove(id),
    projectPlaceAdd: (p, l, d) => D.projectPlaceAdd(p, l, d),
    projectPlaceRemove: (id) => D.projectPlaceRemove(id),
    projectPlaceDays: (id, d) => D.projectPlaceDays(id, d),
    projectCosts: (id) => D.projectCosts(id),
    placeCostSet: (id, c) => D.placeCostSet(id, c),
    // locations
    locationsAll: (o) => D.locationsAll(o),
    locationGet: (id) => D.locationGet(id),
    locationSave: (l) => D.locationSave(l),
    locationDelete: (id) => D.locationDelete(id),
    contactAdd: (o) => D.contactAdd(o),
    contactUpdate: (id, l, n) => D.contactUpdate(id, l, n),
    contactRemove: (id) => D.contactRemove(id),
    ask: (t) => D.ask(t),
    archivedCount: () => D.archivedCount(),
    listsGet: () => D.listsGet(),
    listAdd: (n, v) => D.listAdd(n, v),
    listRemove: (n, v) => D.listRemove(n, v),
    listRetag: (n, from, to) => D.listRetag(n, from, to),
    addressSuggest: (t) => ui.suggest(t),
    printHtml: (html, title) => ui.printHtml(html, title),
    lockNow: (forget) => {
      const r = forget ? core.lock() : core.lockKeepRemember();
      return r;
    },
    // credits
    imdbList: (id) => CR.imdbList(id),
    imdbText: (id) => CR.imdbText(id),
    rollGet: (id) => CR.rollGet(id),
    rollSave: (id, d) => CR.rollSave(id, d),
    rollText: (id) => CR.rollText(id),
    creditsReorder: (id, ids, moved) => CR.creditsReorder(id, ids, moved),
    creditsGroupOrder: (id, names) => CR.creditsGroupOrder(id, names),
    rollCardText: (id, card) => CR.rollCardText(id, card, CR.rollGet(id).roles),
    jobMapSet: (d, p, i) => CR.mapSet(d, p, i),
    imdbTitle: (t) => CR.imdbTitle(t),
    creditSet: (hid, patch) => D.historyUpdate(hid, patch),
    saveCredits: async (id, kind, fmt) => {
      const proj = D.projectGet(id);
      const base = safeName(`${proj.name} ${kind === 'imdb' ? 'full cast and crew' : 'end credits'}`);
      const ext = { txt: 'txt', pdf: 'pdf', doc: 'docx' }[fmt] || 'txt';
      const file = await ui.saveFile({
        defaultPath: `${base}.${ext}`,
        filters: [{ name: ext === 'docx' ? 'Word document' : ext.toUpperCase(), extensions: [ext] }],
      });
      if (!file) return { ok: false, cancelled: true };
      if (ext === 'txt') fs.writeFileSync(file, kind === 'imdb' ? CR.imdbText(id) : CR.rollText(id));
      else if (ext === 'docx') fs.writeFileSync(file, CR.creditsDocx(id, kind));
      else await ui.pdf(CR.creditsHtml(id, kind), file);
      return { ok: true, file };
    },
    creditsFlat: (id) => CR.flat(id),
    savePng: async (name, dataUrl) => {
      if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(String(dataUrl))) return { ok: false, error: 'There is no picture to save.' };
      const file = await ui.saveFile({ defaultPath: safeName(name) + '.png', filters: [{ name: 'PNG', extensions: ['png'] }] });
      if (!file) return { ok: false, cancelled: true };
      fs.writeFileSync(file, Buffer.from(String(dataUrl).split(',')[1], 'base64'));
      return { ok: true, file };
    },
    creditsEditor: async (id, o) => {
      const dir = await ui.pickFolder();
      if (!dir) return { ok: false, cancelled: true };
      const proj = D.projectGet(id);
      const base = require('path').join(dir, safeName(proj.name) + ' credits');
      const made = [];
      if (o.fcp) {
        fs.writeFileSync(base + '.fcpxml', CR.fcpxml(id, o));
        made.push(base + '.fcpxml');
      }
      if (o.otio) {
        fs.writeFileSync(base + '.otio', CR.otio(id, o));
        made.push(base + '.otio');
      }
      if (o.txt) {
        fs.writeFileSync(base + ' text.txt', CR.rollText(id) + '\nFont: ' + ((o.look || {}).font || '') + '\n');
        made.push(base + ' text.txt');
      }
      return { ok: true, files: made, dir };
    },
    // mail
    profileGet: () => ML.profileGet(api),
    profileSave: (p) => ML.profileSave(api, p),
    mailRecipients: (pid, date, data) => ML.recipients(data),
    mailAttach: async (pid, date, data, o, kinds) => {
      const os = require('os');
      const path = require('path');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'komanda-mail-'));
      const proj = D.projectGet(pid);
      const base = safeName(`${proj.name} call sheet ${date}`);
      const files = [];
      const html = CS.html(pid, date, data, { ...o, print: true });
      if (kinds.pdf) {
        const f = path.join(dir, base + '.pdf');
        await ui.pdf(html, f);
        files.push(f);
      }
      if (kinds.doc) {
        const f = path.join(dir, base + '.docx');
        fs.writeFileSync(f, CS.docx(pid, date, data, o));
        files.push(f);
      }
      files.forEach(grant);
      return { ok: true, files };
    },
    mailSend: async (o) => {
      for (const f of (o && o.files) || []) need(f);
      const r = await ML.sendSmtp(api, o);
      return r;
    },
    mailTest: async (smtp, me) => {
      const prof = api.prefGet('profile') || {};
      const addr = me || prof.email || (smtp && smtp.user);
      return ML.sendSmtp(api, {
        smtp,
        me: addr,
        to: [addr],
        bcc: false,
        copyMe: false,
        subject: 'EF Komanda test',
        html: '<p>This is a test from EF Komanda. If you can read this, sending works.</p>',
      });
    },
    // A mailto: link cannot carry attachments, so the files have to land somewhere the person
    // can drag them from. This used to open a folder picker first, with no explanation, which
    // read as the app misbehaving - and then handed the mailto: to Windows and said nothing
    // when nothing happened. Now the files go to a known folder, Explorer opens on them, and a
    // mail app that will not open is reported.
    mailOpen: async (o, files) => {
      for (const f of files || []) need(f);
      const m = ML.mailtoUrl(o);
      if (m.error) return { ok: false, error: m.error };
      const path = require('path');
      const os = require('os');
      const saved = [];
      if (files && files.length) {
        const docs = (ui.documentsDir && ui.documentsDir()) || os.homedir();
        const dest = path.join(docs, 'EF Komanda', 'To send');
        try {
          fs.mkdirSync(dest, { recursive: true });
          for (const f of files) {
            const t = path.join(dest, path.basename(f));
            fs.copyFileSync(f, t);
            saved.push(grant(t));
          }
          if (saved.length) ui.showItem(saved[0]);
        } catch (e) {
          return { ok: false, error: 'Could not put the files anywhere. ' + (e.message || '') };
        }
      }
      const r = await ui.openMail(m.url);
      if (!r || r.ok === false)
        return { ok: false, noMailApp: true, saved, error: (r && r.error) || 'Windows could not open an email app.' };
      return { ok: true, trimmed: m.trimmed, saved, to: m.to, bcc: m.bcc };
    },
    // call sheets
    csGet: (pid, date) => CS.get(pid, date),
    csSave: (pid, date, data) => CS.save(pid, date, data),
    csDays: (pid) => CS.days(pid),
    csHtml: (pid, date, data, o) => CS.html(pid, date, data, o),
    csCopy: (pid, from, to) => CS.copy(pid, from, to),
    csLookup: async (pid, date, data) => {
      const r = await CS.lookup(pid, date, data);
      // Why the hospital did not come back goes in komanda.log, so that it can be found out.
      if (r && r.note && ui.log) ui.log('call sheet look-up: ' + r.note);
      return r;
    },
    csExport: async (pid, date, data, o, fmt) => {
      const proj = D.projectGet(pid);
      const ext = fmt === 'doc' ? 'docx' : 'pdf';
      const file = await ui.saveFile({
        defaultPath: `${safeName(proj.name)} call sheet ${date}.${ext}`,
        filters: [{ name: ext === 'docx' ? 'Word document' : 'PDF', extensions: [ext] }],
      });
      if (!file) return { ok: false, cancelled: true };
      if (ext === 'docx') fs.writeFileSync(file, CS.docx(pid, date, data, o));
      else await ui.pdf(CS.html(pid, date, data, { ...o, print: true }), file);
      return { ok: true, file };
    },
    // backups
    backupOverview: (fresh) => B.overview({ fresh: !!fresh }),
    backupNow: () => B.runNow({ force: true }),
    backupAuto: () => B.runNow({ force: false, reason: 'auto' }),
    backupPlaceAdd: async () => {
      const dir = await ui.pickFolder(B.defaultDir());
      if (!dir) return { ok: false, cancelled: true };
      const t = B.testPlace(dir);
      if (!t.ok) return t;
      return B.placeAdd('', dir);
    },
    backupPlaceDefault: () => B.placeDefault(),
    backupPlaceMove: async (id) => {
      const dir = await ui.pickFolder(B.defaultDir());
      if (!dir) return { ok: false, cancelled: true };
      const t = B.testPlace(dir);
      if (!t.ok) return t;
      return B.placeChange(id, { path: dir });
    },
    backupPlaceChange: (id, patch) =>
      B.placeChange(id, {
        name:
          String((patch && patch.name) || '')
            .trim()
            .slice(0, 80) || 'Backup location',
      }),
    backupPlaceRemove: (id) => B.placeRemove(id),
    backupPlaceFiles: (id) => {
      const p = B.places().find((x) => x.id === id);
      return p ? B.listIn(p.path) : [];
    },
    backupSchedule: async (s) =>
      B.scheduleSet({
        freq: s && s.freq === 'weekly' ? 'weekly' : 'daily',
        time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String((s && s.time) || '')) ? s.time : '21:00',
        onClose: !!(s && s.onClose),
      }),
    backupSaveCopy: async () => {
      const f = await ui.saveFile({
        defaultPath: `Komanda_Backup_${today()}.komanda`,
        filters: [{ name: 'EF Komanda backup', extensions: ['komanda'] }],
      });
      if (!f) return { ok: false, cancelled: true };
      return B.saveCopy(f);
    },
    backupPick: async () => {
      const f = await ui.pickFile({ filters: [{ name: 'EF Komanda backup', extensions: ['komanda'] }] });
      return f ? { ok: true, file: grant(f) } : { ok: false, cancelled: true };
    },
    restorePreview: (file, secret, rec) => {
      try {
        return { ok: true, ...B.restorePreview(need(file), secret, rec) };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    restoreApply: (file, secret, rec) => {
      try {
        return B.restoreApply(need(file), secret, rec);
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    showFile: (f) => (typeof f === 'string' && f ? ui.showItem(f) : { ok: false }),
    // import and export
    importPick: async () => {
      const f = await ui.pickFile({ filters: [{ name: 'Contacts', extensions: ['csv', 'xlsx', 'vcf', 'efcontacts', 'json'] }] });
      if (!f) return { ok: false, cancelled: true };
      grant(f);
      try {
        return { ok: true, ...IO.importPreview(f) };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    importPath: async (f, map) => {
      try {
        need(f);
        return { ok: true, ...IO.importPreview(f, map) };
      } catch (e) {
        // These reach the screen, so say it the way a person would: Node's ENOENT text does not.
        const m = String((e && e.message) || '');
        const friendly = /ENOENT|no such file/i.test(m)
          ? 'That file is not there any more. Pick it again.'
          : /EACCES|EPERM|permission/i.test(m)
            ? 'Windows would not let Komanda open that file. Close it in any other program and try again.'
            : /EISDIR/i.test(m)
              ? 'That is a folder, not a file. Pick the file inside it.'
              : m || 'That file could not be read.';
        return { ok: false, error: friendly };
      }
    },
    importApply: (rows, o) => IO.importApply(rows, o),
    // For a file dropped on the window: is it people, locations or projects?
    importKind: (f) => ({ ok: true, kind: CSV.tableKind(need(f)) }),
    csvPick: async (kind, given) => {
      const f = given ? need(given) : await ui.pickFile({ filters: [{ name: 'CSV or Excel', extensions: ['csv', 'xlsx'] }] });
      if (!f) return { ok: false, cancelled: true };
      try {
        const rows = kind === 'locations' ? CSV.locationRows(f) : CSV.projectRows(f);
        return {
          ok: true,
          total: rows.length,
          same: rows.filter((r) => r.same).length,
          badDates: rows.reduce((a, r) => a + (r.badDates || 0), 0),
          rows,
        };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    csvApply: (kind, rows) => (kind === 'locations' ? CSV.locationsApply(rows) : CSV.projectsApply(rows)),

    // kind: people, locations or projects. fmt: csv, xlsx, pdf, vcard or contacts. ids: only these rows (empty means all).
    exportFile: async (kind, fmt, ids) => {
      const word = { people: 'people', locations: 'locations', projects: 'projects' }[kind] || 'people';
      const ext = { csv: 'csv', xlsx: 'xlsx', pdf: 'pdf', vcard: 'vcf', contacts: 'efcontacts' }[fmt] || 'csv';
      if (fmt === 'print') {
        const t = kind === 'locations' ? CSV.locationsTable(ids) : kind === 'projects' ? CSV.projectsTable(ids) : IO.peopleTable(ids);
        await ui.printHtml(CSV.tableHtml(t), 'EF Komanda ' + word);
        return { ok: true, count: t.rows.length };
      }
      const f = await ui.saveFile({ defaultPath: `EF Komanda ${word}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (!f) return { ok: false, cancelled: true };
      try {
        if (fmt === 'vcard') return { ...IO.exportVCard(f, ids), file: f };
        if (fmt === 'contacts') return { ...IO.exportContacts(f, ids), file: f };
        const t = kind === 'locations' ? CSV.locationsTable(ids) : kind === 'projects' ? CSV.projectsTable(ids) : IO.peopleTable(ids);
        if (fmt === 'pdf') {
          await ui.pdf(CSV.tableHtml(t), f, { landscape: true });
          return { ok: true, count: t.rows.length, file: f };
        }
        return { ...CSV.writeTable(f, fmt, t), file: f };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    // many at once. A backup is saved first when something is deleted or merged.
    // Says whether a backup was really taken, and why not when it was not (no location, no password, a dead drive).
    safetyBackup: async () => {
      try {
        const r = await B.runNow({ force: false, reason: 'before change' });
        return r && r.ok
          ? { ok: true }
          : {
              ok: false,
              why: (r && r.error) || ((r && r.results) || []).map((x) => x.error).filter(Boolean)[0] || 'The backup did not finish.',
            };
      } catch (e) {
        return { ok: false, why: e.message };
      }
    },
    peopleBulk: async (ids, action, arg) => {
      const sb = action === 'delete' ? await api.safetyBackup() : null;
      const r = D.peopleBulk(ids, action, arg);
      return sb ? { ...r, backup: sb.ok, backupWhy: sb.why || '' } : r;
    },
    projectsBulk: async (ids, action) => {
      const sb = action === 'delete' ? await api.safetyBackup() : null;
      const r = D.projectsBulk(ids, action);
      return sb ? { ...r, backup: sb.ok, backupWhy: sb.why || '' } : r;
    },
    locationsBulk: async (ids, action) => {
      const sb = action === 'delete' ? await api.safetyBackup() : null;
      const r = D.locationsBulk(ids, action);
      return sb ? { ...r, backup: sb.ok, backupWhy: sb.why || '' } : r;
    },
    historyAddMany: (o) =>
      D.tx(() => {
        let n = 0;
        for (const prod of o.productionIds)
          for (const jb of o.jobs && o.jobs.length ? o.jobs : [null]) {
            const r = D.addRole(o.personId, prod, jb);
            if (!r.skipped) n++;
          }
        return { ok: true, added: n };
      }),
    mergeMany: async (pairs) => {
      await api.safetyBackup();
      let n = 0;
      for (const [k, d] of pairs) {
        if (IO.merge(k, d).ok) n++;
      }
      return { ok: true, count: n };
    },
    peopleSimple: () =>
      D.q('SELECT id,name,first,mi,last,phone,email FROM people WHERE archived=0 ORDER BY name').map((p) => ({
        ...p,
        phone: D.fmtPhone(p.phone),
      })),
    duplicates: () => IO.findDuplicates(),
    notSame: (a, b) => IO.notSame(a, b),
    merge: async (k, d, pick) => {
      await api.safetyBackup();
      return IO.merge(k, d, pick);
    },
    prefGet: (k) => {
      try {
        return JSON.parse(DB.getMeta(state.db, 'ui_' + k, 'null'));
      } catch {
        return null;
      }
    },
    prefSet: (k, v) => {
      if (k === 'recent') return { ok: false, error: 'Komanda keeps that list itself.' };
      DB.setMeta(state.db, 'ui_' + String(k), JSON.stringify(v));
      return { ok: true };
    },
    daysAddMany: (pid, dates) =>
      D.tx(() => {
        for (const d of dates) D.dayAdd(pid, d, 'Typed');
        return { ok: true, count: dates.length };
      }),
    // Shoot days taken off, one or several, as one change: one Ctrl+Z brings them all back.
    daysRemoveMany: (ids) =>
      D.tx(() => {
        for (const id of ids) D.dayRemove(id);
        return { ok: true, count: ids.length };
      }),
    projectIcs: async (id) => {
      const P = D.projectGet(id);
      if (!P.dayRows.length) return { ok: false, error: 'Add shoot days first.' };
      const f = await ui.saveFile({
        defaultPath: `${safeName(P.name)} shoot days.ics`,
        filters: [{ name: 'Calendar file', extensions: ['ics'] }],
      });
      if (!f) return { ok: false, cancelled: true };
      const days = P.dayRows.map((d) => d.date).sort();
      const runs = [];
      // The day after a YYYY-MM-DD date, worked out in UTC so the computer's time zone cannot shift it.
      const plus1 = (iso) => {
        const [y, m, dd] = iso.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
      };
      for (const d of days) {
        const last = runs[runs.length - 1];
        if (last && plus1(last.to) === d) last.to = d;
        else runs.push({ from: d, to: d });
      }
      const esc = (t) => String(t).replace(/([,;\\])/g, '\\$1');
      const comp = (d) => d.replace(/-/g, '');
      const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
      const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EF Komanda//eyalf.com//EN', 'CALSCALE:GREGORIAN'];
      runs.forEach((r, i) => {
        out.push(
          'BEGIN:VEVENT',
          `UID:${id}-${i}@komanda.eyalf.com`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${comp(r.from)}`,
          `DTEND;VALUE=DATE:${comp(plus1(r.to))}`,
          `SUMMARY:${esc(P.name)} (shoot)`,
          'TRANSP:TRANSPARENT',
          'END:VEVENT'
        );
      });
      out.push('END:VCALENDAR');
      fs.writeFileSync(f, out.join('\r\n') + '\r\n');
      return { ok: true, file: f, events: runs.length };
    },
    saveEverything: async () => {
      const base = await ui.pickFolder();
      if (!base) return { ok: false, cancelled: true };
      try {
        const dir = require('path').join(base, 'EF Komanda ' + today());
        fs.mkdirSync(dir, { recursive: true });
        const P = (n) => require('path').join(dir, n);
        let files = 0;
        CSV.writeTable(P('People.xlsx'), 'xlsx', IO.peopleTable([]));
        files++;
        CSV.writeTable(P('Projects.xlsx'), 'xlsx', CSV.projectsTable([]));
        files++;
        CSV.writeTable(P('Locations.xlsx'), 'xlsx', CSV.locationsTable([]));
        files++;
        IO.exportVCard(P('Contact cards.vcf'), []);
        files++;
        await B.saveCopy(P('Komanda backup.komanda'));
        files++;
        return { ok: true, folder: P('Komanda backup.komanda'), files };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
    // where the book lives, and Undo
    undoInfo: () => BK.undoInfo(),
    undoDo: () => BK.undoDo(),
    redoInfo: () => BK.redoInfo(),
    redoDo: () => BK.redoDo(),
    bookMove: async () => {
      const dir = await ui.pickFolder();
      if (!dir) return { ok: false, cancelled: true };
      const r = BK.moveTo(dir);
      if (r.ok) setTimeout(() => ui.relaunch(), 1200);
      return r;
    },
    bookUse: async () => {
      const dir = await ui.pickFolder();
      if (!dir) return { ok: false, cancelled: true };
      const r = BK.useFolder(dir);
      if (r.ok) setTimeout(() => ui.relaunch(), 1200);
      return r;
    },
    // apps and about
    // otherApps answers at once, from the apps folder and the last Start menu list that was read.
    // otherAppsFresh first reads Windows' Start menu list, when it is needed and not read in the
    // last minute, then answers (other-apps-list.md, section 7c).
    otherApps: () => A.detect(),
    otherAppsFresh: async () => {
      // Asking Windows is the main program's job (ui.startList); without it nothing is read.
      if (ui.startList) await A.refresh({ run: ui.startList });
      return A.detect();
    },
    home: () => HOME.home(),
    navCounts: () => HOME.navCounts(),
    openApp: (id) => {
      const a = A.detect().find((x) => x.id === id && x.found);
      // A copy found by its file's program is started as a program. A Store copy, and one found
      // in Windows' Start menu list, is started by its app ID; its program's name is passed only
      // so that a window already open can be brought to the front.
      return a ? ui.openApp(a.path || a.exe, a.launch) : { ok: false, error: 'That app is not on this PC.' };
    },
    openUrl: (u) => ui.openUrl(u),
    reportInfo: () => ui.reportInfo(),
    reportSave: () => ui.reportSave(),
    reportShow: (name) => ui.reportShow(name),
    about: () => ({ version: DB.APP_VERSION, layout: DB.LAYOUT, file: state.file, dataDir: state.dir }),
    showData: () => ui.showItem(state.file),
    quit: () => ui.quit(),
    zoomGet: () => ui.zoomGet(),
    zoomSet: (f) => ui.zoomSet(f),
    fullscreen: (on) => ui.fullscreen(on),
    loginGet: () => ui.loginGet(),
    loginSet: (on) => ui.loginSet(on),
    geoAll: () => D.geoAll(),
    geoSave: (addr, pt) => D.geoSave(addr, pt),
    placePick: (id) => ui.placePick(id),
    mapRoute: (f, t, m) => ui.mapRoute(f, t, m),
    mapStatus: () => ui.mapStatus(),
    mapSetProxy: (u) => ui.mapSetProxy(u),
    mapTestProxy: (u) => ui.mapTestProxy(u),
    geocode: (t, name) => ui.geocode(t, name),
    updateInfo: () => ui.updateInfo(),
    updateCheck: () => ui.updateCheck(),
    updateNow: () => ui.updateNow(),
    recentList: async () => {
      const list = (api.prefGet('recent') || []).filter((f) => typeof f === 'string' && f);
      // Asked all at once and off the main thread, so a file on an unplugged drive cannot hold the window up.
      const there = await Promise.all(
        list.map((f) =>
          fs.promises.access(f).then(
            () => true,
            () => false
          )
        )
      );
      return list.filter((_f, i) => there[i]).map((f) => ({ file: grant(f), name: P.basename(f) }));
    },
    bookStats: () => ({
      people: D.q('SELECT COUNT(*) n FROM people')[0].n,
      projects: D.q('SELECT COUNT(*) n FROM productions')[0].n,
      locations: D.q('SELECT COUNT(*) n FROM locations')[0].n,
      days: D.q('SELECT COUNT(*) n FROM prod_days')[0].n,
      since: (D.q('SELECT MIN(created) c FROM people')[0] || {}).c || '',
    }),
    eraseEverything: async () => {
      await api.safetyBackup();
      D.tx(() => {
        for (const t of [
          'history_days',
          'history',
          'jobs',
          'location_contacts',
          'prod_locations',
          'prod_days',
          'people',
          'locations',
          'productions',
          'not_same',
          'name_answers',
          'job_map',
          'callsheets',
          'contact_archive',
        ]) {
          try {
            D.run('DELETE FROM ' + t);
          } catch {
            /* table not in this version */
          }
        }
        try {
          D.run('DELETE FROM priv');
          D.run("DELETE FROM meta WHERE k IN ('ui_profile','ui_recent','ui_stars')");
        } catch {
          /* none */
        }
      });
      return { ok: true };
    },
    settingsExport: async (blob) => {
      const f = await ui.saveFile({ defaultPath: 'EF Komanda settings.json', filters: [{ name: 'Settings', extensions: ['json'] }] });
      if (!f) return { ok: false, cancelled: true };
      fs.writeFileSync(f, JSON.stringify(blob, null, 2));
      return { ok: true, file: f };
    },
    settingsImport: async () => {
      const f = await ui.pickFile({ filters: [{ name: 'Settings', extensions: ['json'] }] });
      if (!f) return { ok: false, cancelled: true };
      try {
        return { ok: true, blob: JSON.parse(fs.readFileSync(f, 'utf8')) };
      } catch {
        return { ok: false, error: 'That is not a Komanda settings file.' };
      }
    },
  };
  // Every change that cannot be taken back by hand gets a copy of the whole book first, so Undo always works.
  // A delete or an archive goes through the bulk calls wherever it is started (the list's bar, the
  // right-click menu, a card's own button), so for those the words come from what was done.
  const bulkWords = (ids, action) => ({ delete: 'the delete', archive: 'the archive' })[action] || 'that change';
  const UNDOABLE = {
    peopleBulk: bulkWords,
    projectsBulk: bulkWords,
    locationsBulk: bulkWords,
    mergeMany: 'the merge',
    merge: 'the merge',
    eraseEverything: 'erasing your book',
    personDelete: 'the delete',
    personArchive: 'the archive',
    locationDelete: 'the delete',
    personSave: 'that save',
    projectDelete: 'the delete',
    importApply: 'the import',
    csvApply: 'the import',
    listRetag: 'the rename',
    // small changes, undone with Ctrl+Z and no message, as a saved person is
    daysRemoveMany: 'that change',
    historyUpdate: 'that change',
    creditSet: 'that change',
    creditsReorder: 'that change',
    creditsGroupOrder: 'that change',
    contactArchiveUse: 'that change',
    contactArchiveDrop: 'that change',
  };
  for (const n of Object.keys(api)) {
    const f = api[n];
    if (BK.isRead(n)) continue;
    api[n] = async (...x) => {
      if (!BK.isKept(n)) BK.bump();
      let file = null,
        at = '';
      if (UNDOABLE[n] && BK.worthCopy(n)) {
        // Not swallowed any more: a failure here is why Undo would otherwise just vanish.
        try {
          at = new Date().toISOString();
          file = BK.snapshot();
          BK.clearCopyProblem();
        } catch (e) {
          file = null;
          BK.noteCopyProblem(e);
        }
      }
      const r = await f(...x);
      // A call sheet saved for a day the project did not have adds the day too, which Undo cannot
      // carry over: that one ends Undo after all.
      if (BK.isKept(n) && r && r.dayAdded) BK.bump();
      const label = typeof UNDOABLE[n] === 'function' ? UNDOABLE[n](...x) : UNDOABLE[n];
      if (file && !(r && r.ok === false)) BK.offerUndo(file, label, at);
      return r;
    };
  }
  // Every file Komanda saves goes on the Recent files list. `file` is one file, `files` is the
  // set written for an editor, and `folder` is the backup inside "Save everything".
  for (const n of [
    'exportFile',
    'backupSaveCopy',
    'saveCredits',
    'csExport',
    'savePng',
    'projectIcs',
    'settingsExport',
    'creditsEditor',
    'saveEverything',
  ]) {
    const f = api[n];
    api[n] = async (...x) => {
      const r = await f(...x);
      if (r && r.ok)
        for (const file of [...(Array.isArray(r.files) ? r.files.slice().reverse() : []), r.file, r.folder])
          if (typeof file === 'string' && file) recentAdd(file);
      return r;
    };
  }
  return api;
}
module.exports = { build };
