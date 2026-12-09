// Demo book for the EF Komanda hero shot. Fictional people (555 numbers, example.com),
// Eyal's own productions, real public places only.
const path = require('path');
const fs = require('fs');
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10).replace(/^(\d{4}-\d{2}-\d{2}).*/, '$1'); };
const local = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
module.exports = async (t) => {
  const a = t.api;
  // Start from an empty book: the harness seeds a test project, person and location.
  for (const p of await a.projectsAll({})) await a.projectDelete(p.id);
  for (const p of await a.peopleAll({})) await a.personDelete(p.id);
  for (const l of await a.locationsAll({})) await a.locationDelete(l.id);
  await a.profileSave({ first: 'Eyal', last: 'Filkovsky' });

  const projects = {};
  for (const [name, type] of [
    ['Black Friday', 'Feature film'],
    ['ICONOCAUST - Devil to Believe', 'Feature film'],
    ['Lost Point - Hollywood Girl', 'Series'],
    ['Phazed - Ragnarok', 'Short film'],
  ]) projects[name] = (await a.projectSave({ name, type })).id;

  const locs = {};
  for (const l of [
    { name: 'Steamtown National Historic Site', address: '350 Cliff Street', city: 'Scranton', state: 'PA', zip: '18503' },
    { name: 'Electric City Trolley Museum', address: '300 Cliff Street', city: 'Scranton', state: 'PA', zip: '18503' },
    { name: 'Lackawanna Coal Mine Tour', address: '22 Bald Mountain Road', city: 'Scranton', state: 'PA', zip: '18504' },
    { name: 'Nay Aug Park', address: '', city: 'Scranton', state: 'PA', zip: '' },
  ]) locs[l.name] = (await a.locationSave(l)).id;

  const people = [
    ['Leo', 'Brandt', 'Camera', 'Director of Photography'], ['Maria', 'Alvarez', 'Camera', '1st AC'], ['Marcus', 'Bell', 'Camera', 'Camera Operator'],
    ['Nina', 'Park', 'Camera', '2nd AC'], ['Tom', 'Nguyen', 'Electric', 'Gaffer'], ['Dan', 'Ortiz', 'Electric', 'Best Boy Electric'],
    ['Ray', 'Kowalski', 'Electric', 'Electrician'], ['Jake', 'Moreno', 'Grip', 'Key Grip'], ['Carl', 'Reyes', 'Grip', 'Dolly Grip'],
    ['Priya', 'Shah', 'Sound', 'Production Sound Mixer'], ['Omar', 'Haddad', 'Sound', 'Boom Operator'], ['Elena', 'Cruz', 'Art', 'Production Designer'],
    ['Grace', 'Lin', 'Art', 'Set Dresser'], ['Ivy', 'Marsh', 'Hair & Makeup', 'Key Makeup Artist'], ['Hana', 'Ito', 'Hair & Makeup', 'Hair Stylist'],
    ['Zoe', 'Fischer', 'Wardrobe', 'Costume Designer'], ['Ruth', 'Kim', 'Production', 'Production Coordinator'], ['Beth', 'Cole', 'Production', 'Production Assistant'],
    ['Sam', 'Reed', 'Production', '1st AD'], ['Kevin', 'Shaw', 'Production', '2nd AD'], ['Finn', 'Walsh', 'Post', 'Editor'],
    ['Lucy', 'Hart', 'Script', 'Script Supervisor'],
    ['Ava', 'Stone', 'Cast', 'Lead'], ['Chris', 'Doyle', 'Cast', 'Lead'], ['Nora', 'Quinn', 'Cast', 'Supporting'],
    ['Mia', 'Torres', 'Cast', 'Supporting'], ['Jonah', 'Price', 'Cast', 'Day Player'], ['Iris', 'Vega', 'Cast', 'Day Player'],
  ];
  const ids = [];
  let n = 101;
  for (const [first, last, dept, position] of people) {
    const id = (await a.personSave({ first, last, phone: `570-555-0${n++}`, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`, jobs: [{ dept, position }] })).id;
    ids.push({ id, first, last, dept, position });
  }
  const names = Object.keys(projects);
  // Everyone has worked on two or three of the productions.
  ids.forEach((p, i) => {
    const on = [names[i % 4], names[(i + 1) % 4]].concat(i % 3 === 0 ? [names[(i + 2) % 4]] : []);
    p.on = on;
  });
  for (const p of ids)
    await a.historyAddMany({ personId: p.id, productionIds: p.on.map((x) => projects[x]), jobs: [{ dept: p.dept, position: p.position }] });
  // Credit titles filled in, so nothing on Home is a guess.
  const DB = require(path.join((process.env.KOMANDA_REPO || '/home/claude/ef-komanda'), 'src/db'));
  for (const p of ids) for (const pid of p.on.map((x) => projects[x])) {
    const D = require(path.join((process.env.KOMANDA_REPO || '/home/claude/ef-komanda'), 'src/data'));
    for (const h of D.personGet(p.id).history || []) await a.creditSet(h.id, { creditTitle: h.position || p.position });
  }


  // Pay rates (private, shown on the Pay tab) by department.
  const RATE = { Camera: 650, Electric: 500, Grip: 475, Sound: 550, Art: 450, 'Hair & Makeup': 400, Wardrobe: 425, Production: 300, Post: 400, Script: 375, Cast: 350 };
  {
    const D = require(path.join((process.env.KOMANDA_REPO || '/home/claude/ef-komanda'), 'src/data'));
    for (const p of ids) for (const h of D.personGet(p.id).history || [])
      await a.historyUpdate(h.id, { pay: { type: 'daily', amount: (RATE[p.dept] || 300) + (p.position.startsWith('Key') || p.position.includes('Director') || p.position === 'Gaffer' ? 150 : 0) } });
    // Location fees and permits on Black Friday.
    const DB = require(path.join((process.env.KOMANDA_REPO || '/home/claude/ef-komanda'), 'src/db'));
    const { q } = { q: (sql, ...v) => t.core && t.core.db ? t.core.db.prepare(sql).all(...v) : [] };
  }
  // Location contacts (made-up people).
  await a.contactAdd({ locationId: locs['Steamtown National Historic Site'], personId: ids.find((p) => p.first === 'Ruth').id, label: 'Location scout' });
  await a.contactAdd({ locationId: locs['Electric City Trolley Museum'], personId: ids.find((p) => p.first === 'Kevin').id, label: 'Set contact' });
  // A likely double: the same phone as Chris Doyle.
  const chris = ids.find((p) => p.first === 'Chris');
  const D2 = require(path.join((process.env.KOMANDA_REPO || '/home/claude/ef-komanda'), 'src/data'));
  await a.personSave({ first: 'Christopher', last: 'Doyle', phone: D2.personGet(chris.id).phone, email: 'c.doyle@example.com', jobs: [{ dept: 'Cast', position: 'Lead' }] });
  // Two archived people.
  for (const [first, last, dept, position] of [['Paul', 'Grant', 'Grip', 'Grip'], ['Dana', 'Wells', 'Production', 'Production Assistant']]) {
    const id = (await a.personSave({ first, last, phone: `570-555-0${n++}`, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`, jobs: [{ dept, position }] })).id;
    await a.personArchive(id, true);
  }

  // Shoot days: Black Friday is next, the others later this month and into January.
  const BF = projects['Black Friday'];
  const plan = [
    [BF, [2, 3, 4, 7, 8]], [projects['ICONOCAUST - Devil to Believe'], [10, 11, 14]],
    [projects['Lost Point - Hollywood Girl'], [17, 18, 30]], [projects['Phazed - Ragnarok'], [-6, -5, 24]],
  ];
  for (const [pid, days] of plan) for (const d of days) await a.dayAdd(pid, local(d), 'Typed');
  await a.projectPlaceAdd(BF, locs['Steamtown National Historic Site'], 1);
  await a.projectPlaceAdd(BF, locs['Electric City Trolley Museum'], 1);
  await a.projectPlaceAdd(projects['ICONOCAUST - Devil to Believe'], locs['Lackawanna Coal Mine Tour'], 1);
  await a.projectPlaceAdd(projects['Lost Point - Hollywood Girl'], locs['Nay Aug Park'], 1);

  // Location fees and permits on Black Friday (private, shown on the project's Locations and Pay tabs).
  {
    const proj = await a.projectGet(BF);
    const pls = proj.places || proj.locations || [];
    const fees = { 'Steamtown National Historic Site': { fee: 750, perDay: true, permit: 150 }, 'Electric City Trolley Museum': { fee: 400, perDay: true, permit: 0 } };
    for (const pl of pls) { const f = fees[pl.name]; if (f) await a.placeCostSet(pl.id, f); }
    if (process.env.DEBUG_SEED) console.log('project keys', Object.keys(proj), JSON.stringify(pls).slice(0, 300));
  }
  // Call sheets for the Black Friday days, the next one filled in.
  const ICO = projects['ICONOCAUST - Devil to Believe'];
  for (const [pid, d] of [[BF, 2], [BF, 3], [BF, 4], [BF, 7], [BF, 8], [ICO, 10], [ICO, 11]]) {
    const date = local(d);
    const cs = await a.csGet(pid, date);
    cs.times = { ...(cs.times || {}), crew_call: '07:00', shoot_call: '08:30' };
    cs.auto = { ...(cs.auto || {}), sunrise: '07:14', sunset: '16:37', weather: 'Partly cloudy, 41°F / 29°F' };
    cs.crew = (cs.crew || []).map((r, i) => ({ ...r, call: i < 6 ? '06:30' : '07:00' }));
    cs.cast = (cs.cast || []).map((r, i) => ({ ...r, call: i < 2 ? '07:30' : '09:00' }));
    await a.csSave(pid, date, cs);
  }
  // Somewhere to keep backups, and a fresh copy there.
  const bdir = path.join(t.dir, 'backups');
  fs.mkdirSync(bdir, { recursive: true });
  t.B.placeAdd('Backup drive', bdir);
  t.B.forgetOverview();
  await a.backupNow();
};
