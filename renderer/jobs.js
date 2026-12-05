// Standard film and video jobs, grouped by department. Typing in a job box suggests from this list.
const JOB_TEXT = `
Direction: Director; Co-director; Second unit director; Assistant director; 1st assistant director; 2nd assistant director; 2nd 2nd assistant director; 3rd assistant director; Key set production assistant; Script supervisor; Director's assistant; Associate director; Stage manager; Segment director
Production: Executive producer; Producer; Co-producer; Associate producer; Line producer; Supervising producer; Production manager; Unit production manager; Production supervisor; Production coordinator; Assistant production coordinator; Production secretary; Production assistant; Office production assistant; Set production assistant; Production office assistant; Unit manager; Showrunner; Field producer; Segment producer; Story producer; Producer's assistant; Travel coordinator; Payroll coordinator
Camera: Director of photography; Cinematographer; Camera operator; 2nd unit director of photography; 1st assistant camera; 2nd assistant camera; Camera loader; Digital imaging technician; DIT; Digital utility; Steadicam operator; Drone pilot; Drone operator; Aerial camera operator; Underwater camera operator; Camera utility; Camera trainee; Still photographer; Video assistant; Video playback operator; Data wrangler; Technocrane operator; Focus puller; Camera technician; Camera production assistant
Grip: Key grip; Best boy grip; Dolly grip; Grip; Rigging grip; Key rigging grip; Grip trainee; Crane operator; Swing grip; Company grip
Electric: Gaffer; Best boy electric; Electrician; Lighting technician; Rigging gaffer; Rigging electrician; Generator operator; Lighting board operator; Lighting director; Electric trainee; Lamp operator; Chief lighting technician
Sound: Production sound mixer; Sound mixer; Boom operator; Sound utility; Sound assistant; Playback operator; Sound recordist; Sound designer; Supervising sound editor; Sound editor; Dialogue editor; ADR editor; Foley artist; Foley mixer; Re-recording mixer; Sound effects editor; ADR mixer; Music editor
Art: Production designer; Art director; Assistant art director; Art department coordinator; Art department assistant; Concept artist; Storyboard artist; Illustrator; Draftsman; Graphic designer; Set designer; Standby art director; Construction coordinator; Carpenter; Key carpenter; Scenic artist; Scenic painter; Painter; Sculptor; Greensman; Plasterer; Model maker; Construction foreman
Set decoration: Set decorator; Assistant set decorator; Lead person; Set dresser; Swing gang; On-set dresser; Buyer; Set decoration coordinator; Draper
Props: Property master; Assistant property master; Prop maker; Props assistant; Armorer; Weapons master; Prop buyer; Standby props; Prop stylist
Costume: Costume designer; Assistant costume designer; Costume supervisor; Wardrobe supervisor; Key costumer; Costumer; Set costumer; Costume coordinator; Costume cutter; Seamstress; Tailor; Wardrobe assistant; Costume buyer
Hair and makeup: Key makeup artist; Makeup artist; Makeup department head; Key hair stylist; Hair stylist; Hair department head; Special effects makeup artist; Prosthetics artist; Makeup assistant; Hair assistant; Body makeup artist
Script: Script supervisor; Continuity; Script coordinator
Locations: Location manager; Assistant location manager; Location scout; Location coordinator; Location assistant; Location production assistant; Key location assistant; Location security; Base camp manager
Transportation: Transportation coordinator; Transportation captain; Transportation co-captain; Driver; Truck driver; Picture car coordinator; Camera car driver; Honeywagon driver; Teamster; Shuttle driver; Production driver; Costume truck driver; Fleet manager
Stunts: Stunt coordinator; Stunt performer; Stunt double; Fight choreographer; Stunt rigger; Utility stunts; Second unit stunt coordinator; Precision driver
Special effects: Special effects supervisor; Special effects coordinator; Special effects technician; Pyrotechnician; Armourer; Animatronics technician; Rigging technician; Mechanical effects
Visual effects: Visual effects supervisor; Visual effects producer; Visual effects coordinator; Compositor; Matchmove artist; Rotoscope artist; 3D artist; Visual effects editor; Motion graphics artist; VFX artist; Paint and prep artist; Previs artist
Editorial: Editor; Assistant editor; First assistant editor; Second assistant editor; Apprentice editor; Post-production supervisor; Post-production coordinator; Post-production assistant; Colorist; Online editor; Offline editor; Trailer editor; Dailies colorist; Dailies technician; Conform editor; Title designer; Digital intermediate producer; Finishing artist
Music: Composer; Music supervisor; Music editor; Orchestrator; Conductor; Music producer; Music mixer; Song writer; Music coordinator; Music clearance
Casting: Casting director; Casting associate; Casting assistant; Extras casting director; Casting coordinator; Local casting
Cast: Actor; Actress; Lead actor; Supporting actor; Voice actor; Narrator; Extra; Background actor; Stand-in; Photo double; Body double; Child actor; Dancer; Host; Presenter; Musician; Singer; Self; Cameo; Day player; Principal
Catering and craft: Caterer; Chef; Craft services; Craft services assistant; Cook; Catering assistant; Kitchen assistant; Food stylist; Dining car operator
Safety and medical: Set medic; Medic; Nurse; Safety coordinator; Safety officer; Fire marshal; Fire safety officer; COVID compliance officer; Intimacy coordinator; Animal wrangler; Animal trainer; Water safety; Security guard; Set security; Studio teacher; Child wrangler; Child welfare worker; Security coordinator
Accounting: Production accountant; First assistant accountant; Second assistant accountant; Payroll accountant; Accounting clerk; Auditor; Cost reporter; Controller; Production finance executive; Payroll administrator
Publicity: Unit publicist; Publicist; Marketing coordinator; Social media manager; Behind-the-scenes videographer; EPK producer; Press coordinator; Still photographer; Marketing assistant; Trailer producer
Writing: Writer; Screenwriter; Story editor; Staff writer; Head writer; Script consultant; Script coordinator; Creator; Story by; Researcher; Story consultant; Showrunner writer
Animation: Animator; Lead animator; Character designer; Layout artist; Background artist; Rigger; Animation director; Storyboard supervisor; Inbetweener; Animation producer; Modeler; Texture artist; Lighting artist; FX artist
Technical: Stage hand; Stagehand; Studio manager; Live switcher; Technical director; Floor manager; Teleprompter operator; Graphics operator; Replay operator; Engineer in charge; Video engineer; Utility; Camera shader; Broadcast engineer; Lighting designer; Audio engineer; Livestream producer
Other: Intern; Assistant; Consultant; Fixer; Translator; Interpreter; Technical advisor; Historical advisor; Cultural consultant; Dialect coach; Acting coach; Choreographer; Dance captain; Craft assistant; Legal counsel; Clearance coordinator; Insurance coordinator; Completion bond representative; Studio executive
`;
const JOBS = [];
for (const line of JOB_TEXT.split('\n')) {
  const i = line.indexOf(':');
  if (i < 0) continue;
  const dept = line.slice(0, i).trim();
  for (const j of line.slice(i + 1).split(';')) if (j.trim()) JOBS.push({ dept, job: j.trim() });
}
const DEPTS = [...new Set(JOBS.map((x) => x.dept))];
