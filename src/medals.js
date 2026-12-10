// Medals and rank (1.8). Just for fun, and the person can switch it off in Settings.
//
// Feet of film are the score. Most of them are worked out from the book as it stands, so
// deleting something takes back the feet it earned and test entries cannot pad a score. A few
// things leave nothing in the book to count (a call sheet being sent, a PDF being saved, the app
// being opened), so those are written down as they happen, in one meta key, ui_medals. The ui_
// prefix matters: Undo carries ui_ keys across (book.js, swap), so taking back a change never
// takes back a medal.
//
// A medal, once earned, stays earned. Only the everyday feet follow the book.
const core = require('./core');
const D = require('./data');
const DB = require('./db');
const { state } = core;

const KEY = 'ui_medals';
const ON_KEY = 'ui_medals_on';

// The ladder. Each rank is a real length of 35mm film, which runs 90 feet a minute at 24 fps.
const RANKS = [
  { name: 'PA', feet: 0 },
  { name: 'Grip', feet: 100 },
  { name: 'Key Grip', feet: 400 },
  { name: '1st AC', feet: 1000 },
  { name: 'Camera Operator', feet: 2000 },
  { name: 'DoP', feet: 4000 },
  { name: 'Unit Production Manager', feet: 5400 },
  { name: '1st AD', feet: 8100 },
  { name: 'Director', feet: 10800 },
  { name: 'Producer', feet: 16200 },
];

// Feet for everyday work, and the most of each that counts in one day.
const FEET = { sheet: 25, revision: 5, project: 10, person: 2, location: 5, credit: 1, save: 1, open: 5, wrap: 250 };
const PER_DAY = { revision: 2, save: 5 };

// The icons are drawn on a 24 by 24 grid, with lines only. The same paths draw the share card.
const MEDALS = [
  {
    id: 'greenlit',
    name: 'Greenlit',
    how: 'Create your first 5 projects.',
    feet: 100,
    of: 5,
    icon: 'M8 2h8v20H8z M10.5 6.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0 M10.5 17.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  },
  {
    id: 'skeleton',
    name: 'Skeleton Crew',
    how: 'Add your first 5 crew members.',
    feet: 50,
    of: 5,
    icon: 'M12 3a7 7 0 0 0-7 7c0 2.6 1.4 4.2 3 5v3h8v-3c1.6-.8 3-2.4 3-5a7 7 0 0 0-7-7z M9 11h.01 M15 11h.01 M10 18v3 M14 18v3',
  },
  {
    id: 'casting',
    name: 'Casting Call',
    how: 'Add your first 5 cast members.',
    feet: 50,
    of: 5,
    icon: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4l-5.3 3 1.2-6-4.5-4.1 6-.7z',
  },
  {
    id: 'scout',
    name: 'Location Scout',
    how: 'Add your first 5 locations.',
    feet: 50,
    of: 5,
    icon: 'M4 15a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M14 15a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M10 15h4 M5 12.5L7.5 5h2l.5 7.5 M19 12.5L16.5 5h-2l-.5 7.5',
  },
  {
    id: 'calltime',
    name: 'Call Time',
    how: 'Send your first 5 call sheets.',
    feet: 50,
    of: 5,
    icon: 'M12 21a8 8 0 1 0 0-16a8 8 0 1 0 0 16z M12 9v4l2.5 2 M3.5 5l3-2.5 M20.5 5l-3-2.5',
  },
  {
    id: 'credits',
    name: 'Roll Credits',
    how: 'Add your first 5 credits.',
    feet: 50,
    of: 5,
    icon: 'M5 3h14v18H5z M8 7h8 M9 10h6 M8 13h8 M10 16h4',
  },
  {
    id: 'rolling',
    name: 'Rolling!',
    how: 'Send your first call sheet.',
    feet: 50,
    of: 1,
    icon: 'M3 11h18v9H3z M3 11L4.5 6l16-2 .9 4.6 M8.5 5.4l1.6 4.6 M13.5 4.8l1.6 4.6',
  },
  { id: 'taketwo', name: 'Take Two', how: 'Send a revised call sheet.', feet: 100, of: 1, icon: 'M4 12a8 8 0 1 0 2.3-5.7 M4 3.5v4h4' },
  {
    id: 'wrap',
    name: "That's a Wrap",
    how: 'Finish your first production.',
    feet: 250,
    of: 1,
    icon: 'M4 10h16v10H4z M3 7h18v3H3z M12 7v13 M12 7C10 3 6 4 8 7 M12 7c2-4 6-3 4 0',
  },
  {
    id: 'location3',
    name: 'Location, Location, Location',
    how: 'Add 25 locations.',
    feet: 150,
    of: 25,
    icon: 'M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z M10 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  },
  {
    id: 'fullcrew',
    name: 'Full Crew',
    how: 'Add 50 crew members.',
    feet: 150,
    of: 50,
    icon: 'M6 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M16 7.5a2.5 2.5 0 1 1 0 5 M17 14.5c2.4.6 4 2.8 4 5.5',
  },
  {
    id: 'abby',
    name: 'The Abby Singer',
    how: "Finish a production's second-to-last shoot day.",
    feet: 100,
    of: 1,
    icon: 'M7 3h10 M7 21h10 M8 3c0 5 8 5 8 9s-8 4-8 9 M16 3c0 5-8 5-8 9s8 4 8 9 M10 19h4',
  },
  {
    id: 'martini',
    name: 'The Martini Shot',
    how: "Finish a production's last shoot day.",
    feet: 100,
    of: 1,
    icon: 'M4 4h16l-8 9z M12 13v7 M8 20h8 M14 7l4-4',
  },
  {
    id: 'turnaround',
    name: 'Turnaround Violation',
    how: 'Send a call sheet after 2 a.m.',
    feet: 100,
    of: 1,
    icon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z M16 3v4 M14 5h4',
  },
  {
    id: 'golden',
    name: 'Golden Hour',
    how: 'Send a call sheet within 30 minutes of sunset.',
    feet: 100,
    of: 1,
    icon: 'M3 17h18 M7 17a5 5 0 0 1 10 0 M12 5v3 M5 9.5l2 1.5 M19 9.5l-2 1.5 M7 21h10',
  },
  {
    id: 'rainday',
    name: 'Rain Day',
    how: 'Move a shoot day to a new date.',
    feet: 100,
    of: 1,
    icon: 'M7 14a4 4 0 1 1 1-7.9A5 5 0 0 1 17.5 8 3 3 0 0 1 17 14z M8 17l-1 3 M12 17l-1 3 M16 17l-1 3',
  },
  {
    id: 'paper',
    name: 'Paper Trail',
    how: 'Save 25 PDFs.',
    feet: 100,
    of: 25,
    icon: 'M9 3h7l4 4v11H9z M16 3v4h4 M5 7v14h11 M12 11h5 M12 14h5',
  },
  {
    id: 'sides',
    name: 'Sides Hustle',
    how: 'Attach sides to 10 call sheets.',
    feet: 150,
    of: 10,
    icon: 'M6 3h9l3 3v15H6z M9 8h4 M9 11h6 M13 13l-2.5 4h3L11 21',
  },
  {
    id: 'craft',
    name: 'Craft Services',
    how: 'Add meal times to 10 call sheets.',
    feet: 150,
    of: 10,
    icon: 'M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M16 10h2a2 2 0 0 1 0 4h-2 M8 2.5c-1 1.5 1 2.5 0 4 M12 2.5c-1 1.5 1 2.5 0 4',
  },
  {
    id: 'backtoone',
    name: 'Back to One',
    how: 'Open EF Komanda 7 days in a row.',
    feet: 100,
    of: 7,
    icon: 'M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M9 15l2 2 4-4',
  },
];

const pad2 = (n) => String(n).padStart(2, '0');
const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
// "16:37", "4:37 PM" or "4:37pm" -> minutes after midnight, or null.
function clockMinutes(s) {
  const m = /(\d{1,2}):(\d{2})\s*([ap])?/i.exec(String(s || ''));
  if (!m) return null;
  let h = Number(m[1]) % 24;
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  return h * 60 + Number(m[2]);
}
const prevDay = (d) => {
  const t = new Date(d + 'T12:00:00');
  t.setDate(t.getDate() - 1);
  return dayOf(t);
};

const blankLog = () => ({
  v: 1,
  started: '',
  sent: {}, // "projectId|date" -> when it was first sent
  revisions: {}, // day -> how many revised sends that day
  saves: {}, // day -> how many PDF or Word files saved that day
  savesTotal: 0,
  opens: 0, // days the app was opened
  lastOpen: '',
  streak: 0, // days in a row, ending on lastOpen
  copies: [], // call sheets copied to another day, for Rain Day: [projectId, fromDate]
  special: {}, // one-off moments: turnaround, golden, rainday
  earned: {}, // medal id -> the day it was earned
  shown: {}, // medal id -> true once the person has been told
});

function readLog() {
  const raw = DB.getMeta(state.db, KEY, '');
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    return o && typeof o === 'object' ? { ...blankLog(), ...o } : null;
  } catch {
    return null;
  }
}
const writeLog = (L) => DB.setMeta(state.db, KEY, JSON.stringify(L));

// The first time, the call sheets already in the book count as sent: they were made to be sent,
// and a person who has used Komanda for months should not start from nothing. Medals they have
// already earned are marked as told, so they are not announced one after another; the screen
// says once how many there are instead (see check).
function load() {
  let L = readLog();
  if (L) return L;
  L = blankLog();
  L.started = new Date().toISOString();
  for (const r of D.q('SELECT production_id AS pid, date, updated FROM callsheets')) L.sent[r.pid + '|' + r.date] = r.updated || L.started;
  L.firstRun = true;
  writeLog(L);
  return L;
}

const isOn = () => DB.getMeta(state.db, ON_KEY, 'true') !== 'false';
function setOn(on) {
  DB.setMeta(state.db, ON_KEY, on ? 'true' : 'false');
  return { ok: true, on: !!on };
}

// What the book holds now, counted the way the scoring needs it.
function counts(L) {
  const sheets = new Set(D.q("SELECT production_id || '|' || date AS k FROM callsheets").map((r) => r.k));
  const sentKeys = Object.keys(L.sent).filter((k) => sheets.has(k));
  const sentProjects = new Set(sentKeys.map((k) => k.split('|')[0]));
  const people = D.q('SELECT id FROM people').length;
  const crew = new Set(
    D.q(`SELECT DISTINCT j.person_id AS id FROM jobs j WHERE LOWER(TRIM(COALESCE(j.dept,''))) <> 'cast'`).map((r) => r.id)
  );
  const cast = new Set(
    D.q(`SELECT DISTINCT j.person_id AS id FROM jobs j WHERE LOWER(TRIM(COALESCE(j.dept,''))) = 'cast'`).map((r) => r.id)
  );
  let crewN = crew.size;
  let castN = cast.size;
  // The book's own idea of crew and cast, when it can be had: it knows things jobs alone do not.
  try {
    const all = D.peopleAll({});
    crewN = all.filter((p) => p.isCrew).length;
    castN = all.filter((p) => p.isCast).length;
  } catch {
    /* jobs are a fair count when the book is locked */
  }
  const locations = D.one('SELECT COUNT(*) AS n FROM locations').n;
  const projects = D.one('SELECT COUNT(*) AS n FROM productions').n;
  const credits = D.one('SELECT COUNT(*) AS n FROM history WHERE COALESCE(include_credit,1)=1').n;
  // Meal times on a sheet: breakfast, lunch or a second meal.
  let meals = 0;
  for (const r of D.q('SELECT data FROM callsheets')) {
    try {
      const t = (JSON.parse(r.data) || {}).times || {};
      if (['breakfast', 'lunch', 'second_meal'].some((k) => String(t[k] || '').trim())) meals++;
    } catch {
      /* a sheet that cannot be read counts for nothing */
    }
  }
  // Productions and their days, for the wrap and the last two days.
  const t = dayOf();
  const daysBy = {};
  for (const r of D.q('SELECT production_id AS pid, date FROM prod_days ORDER BY date')) (daysBy[r.pid] ||= []).push(r.date);
  let wraps = 0,
    abby = false,
    martini = false;
  for (const [pid, days] of Object.entries(daysBy)) {
    const sent = days.filter((d) => L.sent[pid + '|' + d] && sheets.has(pid + '|' + d));
    const last = days[days.length - 1];
    const second = days[days.length - 2];
    if (second && second < t && sent.includes(second)) abby = true;
    if (days.length >= 2 && last < t && sent.includes(last)) martini = true;
    if (last < t && sent.length >= 3) wraps++;
  }
  return {
    sentKeys,
    sentProjects: sentProjects.size,
    people,
    crew: crewN,
    cast: castN,
    locations,
    projects,
    credits,
    meals,
    wraps,
    abby,
    martini,
  };
}

const sumCapped = (byDay, cap) => Object.values(byDay || {}).reduce((a, n) => a + Math.min(Number(n) || 0, cap), 0);

// How far along each medal is: [have, need].
function progress(L, C) {
  return {
    greenlit: C.projects,
    skeleton: C.crew,
    casting: C.cast,
    scout: C.locations,
    calltime: C.sentKeys.length,
    credits: C.credits,
    rolling: C.sentKeys.length,
    taketwo: Object.values(L.revisions).reduce((a, n) => a + (Number(n) || 0), 0),
    wrap: C.wraps,
    location3: C.locations,
    fullcrew: C.crew,
    abby: C.abby ? 1 : 0,
    martini: C.martini ? 1 : 0,
    turnaround: L.special.turnaround ? 1 : 0,
    golden: L.special.golden ? 1 : 0,
    rainday: L.special.rainday ? 1 : 0,
    paper: L.savesTotal,
    sides: 0, // Komanda call sheets do not carry sides yet, so this one cannot be earned in 1.8.0
    craft: C.meals,
    backtoone: L.streak,
  };
}

function rankFor(feet) {
  let i = 0;
  while (i + 1 < RANKS.length && feet >= RANKS[i + 1].feet) i++;
  const next = RANKS[i + 1] || null;
  return { rank: RANKS[i].name, index: i, next: next ? next.name : '', nextFeet: next ? next.feet : null, fromFeet: RANKS[i].feet };
}

// Works out the score, marks newly earned medals, and returns the lot. Saving only when
// something changed keeps a plain look at the page from counting as a change to the book.
function compute({ save = true } = {}) {
  const L = load();
  const before = JSON.stringify(L);
  const C = counts(L);
  const P = progress(L, C);
  const today = dayOf();
  for (const m of MEDALS) if (!L.earned[m.id] && P[m.id] >= m.of) L.earned[m.id] = today;
  const work = {
    sheets: C.sentKeys.length * FEET.sheet,
    revisions: sumCapped(L.revisions, PER_DAY.revision) * FEET.revision,
    projects: C.sentProjects * FEET.project,
    people: C.people * FEET.person,
    locations: C.locations * FEET.location,
    credits: C.credits * FEET.credit,
    saves: sumCapped(L.saves, PER_DAY.save) * FEET.save,
    opens: L.opens * FEET.open,
    wraps: C.wraps * FEET.wrap,
  };
  const medalFeet = MEDALS.filter((m) => L.earned[m.id]).reduce((a, m) => a + m.feet, 0);
  const feet = Object.values(work).reduce((a, n) => a + n, 0) + medalFeet;
  if (save && JSON.stringify(L) !== before) writeLog(L);
  const medals = MEDALS.map((m) => ({
    id: m.id,
    name: m.name,
    how: m.how,
    feet: m.feet,
    icon: m.icon,
    earned: L.earned[m.id] || '',
    have: Math.min(P[m.id], m.of),
    need: m.of,
  }));
  const earned = medals.filter((m) => m.earned);
  const newest = earned.slice().sort((a, b) => (a.earned < b.earned ? 1 : a.earned > b.earned ? -1 : 0))[0] || null;
  return {
    ok: true,
    on: isOn(),
    feet,
    work,
    medalFeet,
    ...rankFor(feet),
    ranks: RANKS,
    medals,
    earnedCount: earned.length,
    newest,
    stats: { sent: C.sentKeys.length, wraps: C.wraps, people: C.people, locations: C.locations },
    L,
  };
}

// The page asks this after it moves between screens. It hands back the medals the person has not
// been told about yet, and marks them told. With medals switched off, nothing is announced, and
// what was earned meanwhile is marked told too, so switching back on does not set off a flood.
function check() {
  const R = compute();
  const L = R.L;
  const fresh = R.medals.filter((m) => m.earned && !L.shown[m.id]);
  let firstRun = false;
  if (fresh.length || L.firstRun) {
    firstRun = !!L.firstRun && fresh.length > 1;
    for (const m of fresh) L.shown[m.id] = true;
    delete L.firstRun;
    writeLog(L);
  }
  if (!R.on) return { ok: true, on: false, fresh: [], firstRun: false };
  return {
    ok: true,
    on: true,
    firstRun,
    count: R.earnedCount,
    fresh: firstRun ? [] : fresh.map(({ id, name, feet, icon }) => ({ id, name, feet, icon })),
  };
}

function summary() {
  const R = compute();
  delete R.L; // the raw record stays in the main process
  return R;
}

// ---- things that leave nothing in the book to count. Each is called by the api after the real
// action has worked, and never lets a problem here spoil that action.
function safely(fn) {
  try {
    if (!state.db) return;
    fn();
  } catch {
    /* the score is never worth a failed send or save */
  }
}

// A call sheet went out. sheet = { pid, date }. Sends that only went to the person themselves
// ("Copy to myself") do not count. The first send of a day is a send, any later one a revision.
function noteSent(sheet, o, when = new Date()) {
  safely(() => {
    if (!sheet || typeof sheet.pid !== 'string' || typeof sheet.date !== 'string') return;
    if (!D.one('SELECT 1 FROM callsheets WHERE production_id=? AND date=?', sheet.pid, sheet.date)) return;
    const me = String((o && o.me) || '')
      .trim()
      .toLowerCase();
    const others = ((o && o.to) || [])
      .map((x) =>
        String(x || '')
          .trim()
          .toLowerCase()
      )
      .filter((x) => x && x !== me);
    if (!others.length) return;
    const L = load();
    const k = sheet.pid + '|' + sheet.date;
    const day = dayOf(when);
    if (L.sent[k]) L.revisions[day] = (L.revisions[day] || 0) + 1;
    else L.sent[k] = when.toISOString();
    const h = when.getHours();
    if (h >= 2 && h < 5) L.special.turnaround = true;
    try {
      const data = JSON.parse(D.one('SELECT data FROM callsheets WHERE production_id=? AND date=?', sheet.pid, sheet.date).data);
      const sun = clockMinutes(data && data.auto && data.auto.sunset);
      if (sun != null && Math.abs(minutesOf(when) - sun) <= 30) L.special.golden = true;
    } catch {
      /* no sunset on the sheet, no Golden Hour */
    }
    writeLog(L);
  });
}

// A PDF or Word file was saved.
function noteSaved(when = new Date()) {
  safely(() => {
    const L = load();
    const day = dayOf(when);
    L.saves[day] = (L.saves[day] || 0) + 1;
    L.savesTotal = (Number(L.savesTotal) || 0) + 1;
    writeLog(L);
  });
}

// The app was opened. Counted once a day; days in a row make the streak for Back to One.
function noteOpened(when = new Date()) {
  safely(() => {
    const L = load();
    const day = dayOf(when);
    if (L.lastOpen === day) return;
    L.streak = L.lastOpen && L.lastOpen === prevDay(day) ? (Number(L.streak) || 0) + 1 : 1;
    L.lastOpen = day;
    L.opens = (Number(L.opens) || 0) + 1;
    writeLog(L);
  });
}

// Rain Day: a call sheet copied to another day, and then the day it came from taken off the
// project. That is how a shoot day is moved in Komanda.
function noteCopied(pid, from) {
  safely(() => {
    const L = load();
    L.copies = [...(L.copies || []).filter(([p, f]) => !(p === pid && f === from)), [pid, from]].slice(-50);
    writeLog(L);
  });
}
function noteDaysRemoved(rows) {
  safely(() => {
    const L = load();
    const moved = (rows || []).some((r) => (L.copies || []).some(([p, f]) => p === r.pid && f === r.date));
    if (!moved || L.special.rainday) return;
    L.special.rainday = true;
    writeLog(L);
  });
}

module.exports = {
  RANKS,
  MEDALS,
  FEET,
  PER_DAY,
  isOn,
  setOn,
  compute,
  summary,
  check,
  rankFor,
  clockMinutes,
  noteSent,
  noteSaved,
  noteOpened,
  noteCopied,
  noteDaysRemoved,
};
