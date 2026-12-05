// What the Home page shows. One call, because the page is a single screen and a dozen
// round trips for one screen is a dozen chances to show half a page.
//
// Everything here is read from the book as it stands. Nothing is cached: the page is
// cheap to build and a stale dashboard is worse than no dashboard.
const core = require('./core');
const { state, DAY } = core;
const D = require('./data');

const q = (...a) => D.q(...a);
const one = (...a) => D.one(...a);
const pad2 = (n) => String(n).padStart(2, '0');
// The date on the wall, not the date in Greenwich.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

// "2026-12-05" -> how many days from today. Dates are plain YYYY-MM-DD with no zone, so
// they are compared as strings and differenced as UTC days; no clock arithmetic involved.
const daysFrom = (d, from = today()) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY);

function sheetFor(pid, date) {
  const r = one('SELECT data FROM callsheets WHERE production_id=? AND date=?', pid, date);
  if (!r) return null;
  try {
    return JSON.parse(r.data);
  } catch {
    return null;
  }
}

// Every shoot day from today on, soonest first, with the project it belongs to and
// whichever call sheet has been saved for it.
function upcoming(limit = 40) {
  const t = today();
  const rows = q(
    `SELECT d.date, d.production_id AS pid, p.name AS project
                  FROM prod_days d JOIN productions p ON p.id=d.production_id
                  WHERE COALESCE(p.archived,0)=0 AND d.date>=?
                  ORDER BY d.date LIMIT ?`,
    t,
    limit
  );
  const byProj = {};
  for (const r of q(`SELECT production_id AS pid, date FROM prod_days ORDER BY date`)) (byProj[r.pid] ||= []).push(r.date);
  return rows.map((r) => {
    const all = byProj[r.pid] || [];
    const sheet = sheetFor(r.pid, r.date);
    const loc = sheet && sheet.locations && sheet.locations[0];
    return {
      date: r.date,
      pid: r.pid,
      project: r.project,
      dayNo: all.indexOf(r.date) + 1,
      dayCount: all.length,
      inDays: daysFrom(r.date, t),
      hasSheet: !!sheet,
      call: (sheet && sheet.times && (sheet.times.crew_call || sheet.times.shoot_call)) || '',
      location: loc ? loc.name || loc.address || '' : '',
      sheet,
    };
  });
}

// The next day in full: calls, what was looked up for it, and who is on it.
function nextDay(list) {
  const n = list[0];
  if (!n) return null;
  const s = n.sheet || {};
  const people = [...(s.crew || []), ...(s.cast || [])];
  const named = (r) => (r.name || `${r.first || ''} ${r.last || ''}`).trim();
  return {
    date: n.date,
    pid: n.pid,
    project: n.project,
    dayNo: n.dayNo,
    dayCount: n.dayCount,
    inDays: n.inDays,
    hasSheet: n.hasSheet,
    times: s.times || {},
    auto: s.auto || {},
    location: (s.locations && s.locations[0]) || null,
    crewCalled: (s.crew || []).length,
    castCalled: (s.cast || []).length,
    noTime: people.filter((r) => named(r) && !String(r.call || '').trim()).length,
  };
}

// Only things the person can act on. A count of zero is left out rather than shown as a
// tick, because a list of things that are fine is not a list of things to do.
const pl = (n, one, many) => (n === 1 ? one : many);

function needsYou(next) {
  const out = [];
  const add = (id, n, tone, go, one, many) => {
    if (n) out.push({ id, n, tone, go, text: pl(n, one, many) });
  };
  if (next)
    add(
      'notime',
      next.noTime,
      'warn',
      ['mkcs', next.pid],
      `person on ${next.project} has no call time`,
      `people on ${next.project} have no call time`
    );
  add(
    'credits',
    (one(`SELECT COUNT(*) AS n FROM history WHERE COALESCE(include_credit,1)=1 AND TRIM(COALESCE(credit_title,''))=''`) || {}).n,
    'warn',
    ['mkcr'],
    'credit title is still a guess',
    'credit titles are still a guess'
  );
  add(
    'nophone',
    (one(`SELECT COUNT(*) AS n FROM people WHERE COALESCE(archived,0)=0 AND TRIM(COALESCE(phone,''))=''`) || {}).n,
    '',
    ['people'],
    'person has no phone number',
    'people have no phone number'
  );
  add(
    'nosheet',
    q(`SELECT d.date FROM prod_days d JOIN productions p ON p.id=d.production_id
                    WHERE COALESCE(p.archived,0)=0 AND d.date>=date('now','localtime') AND d.date<=date('now','localtime','+14 day')
                      AND NOT EXISTS (SELECT 1 FROM callsheets c WHERE c.production_id=d.production_id AND c.date=d.date)`).length,
    '',
    ['mkcs'],
    'shoot day in the next fortnight has no call sheet',
    'shoot days in the next fortnight have no call sheet'
  );
  return out;
}

function counts() {
  const people = D.peopleAll({ archived: false });
  return {
    people: people.length,
    crew: people.filter((p) => p.isCrew).length,
    cast: people.filter((p) => p.isCast).length,
    locations: one(`SELECT COUNT(*) AS n FROM locations WHERE COALESCE(archived,0)=0`).n,
    projects: one(`SELECT COUNT(*) AS n FROM productions WHERE COALESCE(archived,0)=0`).n,
    callsheets: one(`SELECT COUNT(*) AS n FROM callsheets`).n,
  };
}

// Who you actually work with, by department, counting people rather than job lines so
// somebody with two roles in one department is still one person.
const departments = () =>
  q(`SELECT dept AS name, COUNT(DISTINCT person_id) AS n FROM history
     WHERE TRIM(COALESCE(dept,''))<>'' GROUP BY dept ORDER BY n DESC, dept LIMIT 6`);

const thisMonth = () => ({
  days: one(`SELECT COUNT(*) AS n FROM prod_days WHERE substr(date,1,7)=substr(date('now','localtime'),1,7)`).n,
  added: one(`SELECT COUNT(*) AS n FROM people WHERE substr(COALESCE(created,''),1,7)=substr(date('now','localtime'),1,7)`).n,
});

function home() {
  const list = upcoming();
  const next = nextDay(list);
  return {
    today: today(),
    next,
    coming: list.slice(0, 8).map(({ sheet, ...r }) => r),
    counts: counts(),
    needs: needsYou(next),
    depts: departments(),
    month: thisMonth(),
    unlocked: !!state.dk,
  };
}

// The three numbers the side bar shows. Asked for often, so only the numbers cross to the page.
const navCounts = () => {
  const people = D.peopleAll({ archived: false });
  return { people: people.length, crew: people.filter((p) => p.isCrew).length, cast: people.filter((p) => p.isCast).length };
};
module.exports = { home, daysFrom, navCounts };
