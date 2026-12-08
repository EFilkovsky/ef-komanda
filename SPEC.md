# EF Komanda: Product Spec (draft v1.8)

Free, donation-based Windows app for film and video crews. Part of the EF tools line on eyalf.com. A production-aware contact book that works with EF Call Sheet Studio and EF Wrangler, keeps a searchable database of people, remembers every project each person has been on, and drafts cast and crew credits.

Name: EF Komanda (checked and approved by Eyal 2026-11-28).

App text rule: simple words, fifth-grade reading level. Wording rule: use "production" or "project", never "show". The app screens say "Project"; this spec says "production" in older sections and "project" in section 18. They mean the same thing.

Status: spec plus mockups 1 to 33 (section 18). No code yet. IMDb rules checked 2026-11-28 (section 8). Spec reviewed 2026-11-28. One shared database decided 2026-11-28 (section 2). The four questions from that review are settled (section 15). All mockups are approved. Final read done 2026-11-29. Open items settled 2026-11-29 (section 18.9). Where an older section (1 to 17) and section 18 differ, section 18 wins (the mockups were approved last).

## 1. Goals

1. One master book of every person Eyal has worked with, plus a view for each production.
2. Far more detail per person than the other EF apps carry.
3. A searchable database that can also answer plain questions.
4. Automatic memory of which productions each person was on, filled in by the other EF apps, plus manual entry for older productions.
5. A draft of full cast and crew credits in IMDb style, plus an end-credits roll version.
6. Works alone, and works together with EF Call Sheet Studio and EF Wrangler when they are installed.

## 2. One shared database (changed 2026-11-28)

Eyal's decision: EF Call Sheet Studio, EF Wrangler and EF Komanda share ONE database, instead of writing files for each other, syncing, or passing imports and exports. Import and export stay in all three apps as an option (section 10). This replaces the earlier plan of a shared contacts file, a shared production list, a shared locations file and history notes.

### 2.1 The file

- One database file, `ef-tools.db`, in `%USERPROFILE%\EF Tools\` (the user's own folder; `%APPDATA%\EF Tools\` up to 1.7.2, moved on first start of 1.7.3; a note, `location.json`, is kept in both places so older EF apps follow). Not in AppData, because Windows gives a Microsoft Store app a private copy of what it writes there. SQLite-style, so all three apps can open it at the same time on one PC.
- Whichever EF app is installed first creates it. If only one app is installed, it uses the database alone. Installing another app later uses the same database. Nothing to set up, and no buttons.
- Every app carries the same small shared data module built in, so all three read and write in the same way. There is no helper to install and nothing to run in the background. Decided by Eyal 2026-11-28.
- The data folder belongs to no app. Uninstalling any EF app never deletes it. The uninstaller says "Your saved people and productions stay on this computer," and offers no delete option for the shared database.
- Any one app, or any two, work fine without the others. Features that need another app (for example an Open button) only show a link to install it.
- Changes to the database layout only add things (new tables or new fields), never rename or remove. An older app keeps working and sees only what it knows. Unknown fields and tables are left alone.
- Every app writes its own version number and a "needs at least" layout number into the database. Before opening, an app compares its layout number with the database's. If the app is too old to be safe, it does not open the data. It opens a window: "This app must be updated to open your saved people and productions." with a Get the update button and a Not now button. Get the update opens that app's page on eyalf.com in the web browser (a new tab). Not now closes the window and leaves the app unable to change the data. The window uses the correct app name and page link (section 13).
- A changed layout is made once in the shared data module and shipped in every app. Apps that have not been updated yet follow the rule above.

### 2.2 What is in it

Shared part (all three apps read and write it):

- People: permanent ID, one Name, one Phone, one Email, and a list of jobs (each job is a Department and Position pair). This is what the old shared contacts file held.
- Productions: permanent ID, name, dates and which apps use it (section 3b).
- Locations: name, address, notes and location contacts (section 3c).
- Production history: which person held which job on which production, and on which call sheet dates. The apps write these rows directly when a call sheet or project is saved. There are no separate history notes.
- Unknown fields and tables are kept and left alone, so a newer app can add things without breaking an older one.

Private part (only Komanda opens it):

- Extra contact details, safety info, business info, credit info, photos, private notes and tags, rates, and credit drafts.
- Linked to the shared part by each person's permanent ID.
- Encrypted, never plain text. The key comes from the Komanda app password (section 2.7). Call Sheet Studio and Wrangler do not have the password or the key and never ask for it, and their code has no way to read the private part. Another Windows user, or someone who copies the file, cannot read it.
- Honest limit: while Komanda is open and unlocked, or while Remember me is on, a hostile program already running as the same Windows user could reach the key. The lock stops other Windows users, copied files, and the other EF apps by design.

### 2.3 Several apps at once

- Two apps can be open together. The database handles two apps saving at the same time without damage.
- Each person, production and location has a change number. If an app tries to save an old copy that another app already changed, it does not overwrite. It shows the "Same person, two versions" screen (EF Wrangler Spec section 2b.3) and the user decides. The same rules cover jobs: if one app added or removed a job, offer "Keep both" or a choice per job.
- Possible duplicates are offered for merging, never merged automatically.
- The database has a format version. An older app that sees a newer database opens it read-only and says "Update this app to change contacts."
- One user, one PC for version 1. The database must not be put on a network drive or a synced folder, because two PCs writing to it can damage it. Backups go to those places instead (section 10b).

### 2.7 App password and Remember me (decided 2026-11-28, replaces the Windows-login lock)

- What it locks: Komanda's private part only. The shared people, productions and locations are not locked, so Call Sheet Studio and Wrangler never ask for a password.
- First run in Komanda: the user makes the Komanda app password. Komanda shows a strength hint, asks for it twice, and does not accept very short or very common passwords. The same step makes the recovery key (2.8). One password and one recovery key cover both the private part and the backups (section 10b.3).
- The key for the private part is made from the password, with a slow method that makes guessing hard. The password itself is never saved. Backups use a separate backup key pair (section 10b.3), so they do not need the password.
- Unlock screen: password box, a Remember me box, and a Forgot password link. Remember me has a choice: this session only, 7 days, 30 days (default) or until I turn it off.
- How Remember me works: Komanda saves the unlock key on this PC, locked to the Windows login, and removes it when the time is up. After that, Komanda asks for the password again. A Turn off Remember me button in Settings removes it at once. Remember me never saves the password itself.
- Lock now button, and an optional Lock after N minutes idle setting (off by default).
- Wrong passwords: Komanda slows down after five wrong tries in a row (a short wait, longer each time). It never wipes data because of wrong tries.
- Change password: needs the old password or the recovery key. Changing it makes a new recovery key.
- If the user presses Skip for now, Komanda still opens the shared part (people, productions, locations) with the private fields hidden behind a lock icon.
- Because the key no longer comes from Windows, a reset Windows profile does not make the private part unreadable. A restored backup plus the password or the recovery key does.

### 2.8 Recovery key

- Shown once when the password is made: a long code the user prints, saves or copies, with the wording set by Eyal: "EF Komanda has no server, so it can't reset a password. If both the password and the key are lost, the backup can't be opened."
- The recovery key also opens the private part if the password is lost (Forgot password link), then asks for a new password and makes a new recovery key.
- Setup cannot finish until the user ticks "I saved my recovery key." No security questions.

### 2.4 Backup and restore

- The backup file (.komanda) is a locked copy of the whole database, shared and private parts together. It is made with the database's own safe-copy method so it is consistent even while other apps are open.
- Restoring replaces the data for all three apps, so the restore screen says so and keeps a safety copy first (section 10b.7).
- The old Wrangler and Call Sheet Studio data files stay readable for moving old data in once (see 2.5).

### 2.5 Moving in existing data

- First run in each app: if it has its own older saved people, productions or locations, it offers "Move your saved people into the shared database." Preview first, nothing deleted from the old files, duplicates offered for merging.

### 2.6 Import and export (kept in all three apps)

- Always available, in all three apps: Contacts > Import and Contacts > Export, same wording (section 10). Used for other people, other computers, spreadsheets, phones and Outlook.

If another EF app deletes a person, Komanda keeps that person's private record and history as Archived and tells the user, so nothing private is lost by accident.

If Komanda has a person who is not shared yet, they live in the database like anyone else. All people are in the shared part.

## 3. Master book and production views

- Master book: everyone, with search and filters.
- Production view: one production, listing its cast and crew, each with their jobs on that production. Opening a production view filters the master book. It is not a separate copy of the people.
- A person appears once in the master book and in every production view they belong to.
- Locations used: shown on a production's page, from the shared locations list (section 3c).
- Creating a production in Komanda is optional. Productions also appear on their own when Call Sheet Studio or Wrangler reports them.

## 3b. Shared productions (settled 2026-11-28)

- Productions are a table in the shared database (section 2). Each production has a permanent ID, a name, dates, and a list of which apps know it.
- Any EF app that starts a production adds it to the list. Other apps pick from the list, so a production is never guessed.
- When a user starts a production in any app, they can pick one from the list or add a new one.
- Automatic detection: if an app is about to save a name that is close to one already on the list (for example "Black Friday Short" and "Black Friday"), it stops and asks. The question names the apps each name came from. Choices:
  1. Rename the existing production to the new wording, in all the apps that use it (the app names are listed).
  2. Use the name that is already saved, in the apps that have it (the app names are listed).
  3. Create a new, separate production using the current wording, and allow the user to edit the name first.
- Nothing is renamed, merged or created until the user chooses. The question never blocks the rest of the app.
- Renames change the name only. The production ID, history and credits stay linked.
- Komanda also uses this list. It can add a production by hand, and it can suggest merges for lookalike names found in older history.

## 3c. Shared locations list (added 2026-11-28)

Settled by Eyal: saved shoot locations are shared by all three apps through the shared database.

- Locations are a table in the shared database (section 2). Call Sheet Studio, Komanda and (later, if needed) Wrangler read and write it. Same safe-saving, backup, version number, unknown-field and conflict rules as the rest of the database.
- Each location has: a permanent ID, a name, an address, notes (free text, as long as the user wants) and a list of location contacts.
- Call Sheet Studio's saved locations move into the shared database. Its existing location fields stay as they are, and the new notes and contacts are added. The exact current fields must be read from Call Sheet Studio before building. (Cross-app to-do.)
- Locations are never tied to a person's job. They are tied to productions through the call sheets that used them, so a production's page can list "locations used."

### Location contacts

- Each location has a contact person, and a second one, with an "Add another" button for more. There is no fixed limit.
- Each location contact has: the person, a label for why they matter at that place (for example Owner, Manager, Neighbor, Security, Permit office, or typed text) and a short note for that contact.
- Location contacts are people from the same shared people table. They carry the label "Location contact" and are kept apart from cast and crew in lists and filters. A Location contact is not cast or crew unless they also hold a job.
- If a location contact is also cast or crew on a production (they hold a job), they show up in the cast and crew list too, with their job. In the contacts list they show both labels, for example "Crew: Producer" and "Location contact: Owner, Main Street Studio". Nothing is copied. It is one person with two roles, found by the person ID.
- Adding a location contact searches the contacts list first ("Is this person already in your book?") and only makes a new person when the user says so.
- A location contact who is not cast or crew has no job. Only the label tells them apart.
- Removing a location contact from a location does not delete the person. Deleting the person asks first and warns which locations use them.
- Search: finding a location contact by name works in the master book, and filtering by label "Location contact" lists only those people. Questions like "who is the contact for <location name>" are understood offline.

### Privacy

- Location notes and contacts are in the shared part of the database, so they are not private. Private details (rates, safety info, private notes) never go in the shared part. Printing on call sheets is the user's choice per call sheet (question 17).

### Screens

Mocked up and approved (mockups 17, 18 and 19, section 18.5).

## 4. What each person holds

Shared part: Name, Phone, Email, jobs (Department and Position).

Contact extras: extra phones and emails, mailing address, website, social links, preferred contact method.

Set and safety info: emergency contact, dietary needs, allergies, union status, work permit or travel notes.

Business info: company, agent or rep, gear owned, availability notes. Rates are described in section 5.

Credit info: name as it should appear in credits, pronouns, short bio, photo, link to their IMDb page.

Private notes and tags: free notes (examples: do not hire, hire again, always late, always brings coffee) plus optional tags to search by.

Fields are fixed for version 1 as listed here. Custom fields are not in version 1.

## 5. Jobs and rates

- A person can have several jobs. Each job is a Department and Position pair (for example Director, and Producer).
- Each job can have its own rate. One person can have a different rate for each job title.
- Rates can also be job based, meaning tied to a particular job on a particular production. A production entry records the rate for that job on that production, and it can differ from the person's usual rate for that job.
- Each rate records: the amount, the rate type (hourly, daily, weekly, flat fee), overtime (a simple rule, such as time and a half after a set number of hours), kit fee (a separate fee for gear the person brings) and per diem (daily meal or travel money). Currency is US dollars in version 1.
- The person's usual rate for a job is a suggestion. The rate on a production entry is the record of what was agreed or paid.
- Rates are private. They never go to the other apps and are left out of exports unless the user ticks a box.

## 6. Production history

- A project page has five tabs: People, Days and apps, Pay and costs (private, with a cost breakdown by department), Credits and Places (section 18.7).
- Each history entry has: production name, production dates, the job or jobs the person held (Department and Position), the rate for that job on that production, credit title for that production, and a source.
- Source is "Call Sheet Studio", "EF Wrangler" or "Entered by hand".
- Automatic: when Call Sheet Studio or Wrangler saves a call sheet or project, it writes the production, the dates, the person and the job straight into the shared database. Komanda reads them. There are no separate history notes and nothing to import. Call Sheet Studio also writes the date of each call sheet a person is on, so days worked can be counted (question 14).
- Manual: the user can add, change or delete history entries by hand, for older productions made before these apps.
- History from the apps never overwrites a hand-edited entry. If they disagree, Komanda flags it as a conflict for the user to settle.
- Matching history to a person uses the person ID, so no guessing is needed.

## 7. Search and questions

- One search box looks across names, jobs, notes, tags and productions.
- Filters: department, position, production, union status, availability, tags, and "worked with me N or more times."
- Plain questions, typed in everyday words, for example: "gaffers I've used more than twice", "who worked on <production name>". The app turns the question into the same filters and shows the result list, with the filters it used so the user can adjust them.
- Questions run on the user's computer. No data is sent anywhere.
- Search results can be saved as a named list.
- Search never shows private notes or rates in any other app.

## 8. Credits

### 8.1 Outputs

- Output 1: an IMDb-style cast and crew list, in IMDb's category order and wording (8.2 to 8.5), shown on screen to copy and paste, and saved as a Word, PDF or text file.
- Output 2: an end-credits roll version, laid out card by card for an editor. Here the user can order everything freely, because IMDb's rules do not apply to it.
- A review step comes first, before anything is built: the user can change any title or spelling, drag the order where allowed, leave a person out, or add a credit by hand.
- Titles come from the jobs people held on that production, as reported by the other apps or entered by hand. Credit name, pronouns and photo come from the person's credit info.
- The app never sends anything to IMDb. Credits are a draft.

### 8.2 What IMDb does (checked 2026-11-28 against IMDb Help)

- IMDb lists credits as they appear in the most complete on-screen credits, usually the end credits. A draft made before the end credits exist is a working copy. IMDb needs strong evidence, such as the full on-screen credits, before it accepts credits. The draft is a starting point for the user's own submission.
- Cast and writers can be put in on-screen order. Most other crew sections cannot be ordered and show in alphabetical order. So "drag the order" in the IMDb draft applies to cast and writers only.
- Do not give an order number to someone who is uncredited.
- Crew job titles are written in lowercase (for example "d.i.t (digital imaging technician)"), apart from names, characters, countries and companies. Words are spelled out: "assistant" not "asst.", "1st assistant camera" not "1st ac", "co-producer" not "co producer".
- Character names: use a slash only between two different characters played by one actor, no commas, and capitalize like a title (for example "Woman with Dog"). Use singular for group names. Do not give away plot surprises in character names.

### 8.3 IMDb category order used by the draft

Cast first (Cast and Self performers), then crew in this order: Directors, Writers, Producers, Composers, Cinematographers, Editors, Accessibility, Animation Department, Art Department, Art Directors, Assistant Director or Second Unit Directors, Camera and Electrical Department, Casting Department, Casting Directors, Choreography, Color Department, Costume Designers, Costume and Wardrobe Department, Craft Services, Dancers, Editorial Department, Health and Safety Department, Intimacy Coordination, Legal Department, Location Managers, Makeup Department, Music Department, Performance and Motion Capture, Production Department, Production Designers, Production Finance and Accounting, Production Managers, Property Department, Publicity, Puppetry, Script and Continuity Department, Set Decorators, Sound Department, Special Effects, Stunts, Thanks, Transportation Department, Visual Effects Department, Additional Crew.

- Empty categories are left out.
- IMDb may change this list. Keep it in one editable file inside the app, not in the code, and recheck it before each release.

### 8.4 Mapping jobs to IMDb categories

- Every Department and Position pair must map to one IMDb category. The app suggests a category (for example "Gaffer" to Camera and Electrical Department) and the user can change it in the review step.
- Pairs the app cannot place go to Additional Crew, and are flagged for review.
- A job that has its own IMDb category goes there, not in Additional Crew (for example producer credits all go to Producers).
- The mapping table is part of the database and can be edited. (Question 13 in section 15.)

### 8.5 Cast, uncredited, and thanks

- Cast: character name and billing order, as settled. A person who plays two characters is listed once with the names joined by a slash.
- Uncredited cast is not a separate IMDb section. IMDb lists such a person in the cast with the attribute "(uncredited)". It must have a character name or description (for example "Woman with Dog"), not "extra" or "background".
- IMDb does not accept background or crowd extras as uncredited cast. The draft therefore keeps the app's group "Also in the cast / uncredited" for the user's own records and the end-credits roll, and marks crowd and extras as "not eligible for IMDb". Uncredited roles with a real character description are marked "(uncredited)" in the IMDb draft.
- Thanks: a Thanks category for special thanks and dedications, for people and specific groups. Companies do not go here. IMDb no longer accepts uncredited thanks, so only thanks that appear in the credits belong in the IMDb draft.
- People playing themselves go in Self. Reenactors in documentaries go in Cast.
- Credit only: a person credited on screen who did not appear gets the attribute "(credit only)".

## 9. Privacy rules

- Private by default. Notes, rates, safety info and business info stay in the private part (encrypted).
- Export asks which groups of information to include, with private groups unticked by default.
- The Call Sheet Studio and Wrangler never read the private part.
- A person's allergies, emergency contact and notes appear on screen only inside Komanda.

## 10. Import, export and backup

Same menu and words as the other two apps: Contacts > Import, Contacts > Export.

- CSV: opens in Excel and Google Sheets. A person with two jobs exports as two rows.
- vCard (.vcf): for phones and Outlook.
- EF backup file (.efcontacts): for the shared basics, to send to another EF user. (The .komanda file below holds everything.)
- Komanda backup file (.komanda): everything, including private data, locked with the Komanda app password (and openable with the recovery key). Used to move to a new PC or to keep a safe copy. If the password and the recovery key are both lost, it cannot be opened.
- Every import shows a preview first. Nothing is saved until the user presses Import.
- Export of private groups needs a ticked box each time.
- Plus the credits files in section 8.
- Automatic backups replace the monthly reminder. See section 10b.

## 10b. Backup places and automatic backups (added 2026-11-28)

Goal: the user's whole database is safely copied to places away from the PC, with no command-line steps. A dead drive loses everything not backed up, so this matters.

### 10b.1 What is backed up

- The full Komanda backup file (.komanda, section 10): everything, including private data, locked so that only the app password or the recovery key opens it. Only this file is ever copied to a backup place.
- Nothing is ever copied in plain text. Backup places never see names, notes or rates.

### 10b.2 Backup places

- The user picks a folder. Komanda does not sign in to any online service. Examples: a folder that Google Drive, Dropbox, OneDrive or SharePoint already syncs on this PC, a NAS, a mapped network drive or a network path, a USB drive, or any other folder. This also covers "set up your own connection," because anything the PC can open as a folder works.
- The user can add several places. Each place gets every backup.
- Each place is named by the user (for example "Google Drive" or "Office NAS") and has a Test button that writes and removes a small test file.
- Network and NAS places are remembered by path. If a place needs a Windows sign-in, Windows handles it and Komanda never sees that password.
- For cloud places the sync app must be running for the file to upload. Komanda says so on screen, and shows "Saved in the folder" and not "Uploaded."

### 10b.3 Password and recovery key

- The backup password is the Komanda app password (section 2.7). One password, one recovery key (section 2.8). Eyal's decision 2026-11-28.
- Automatic backups run even when Komanda is locked or closed (Eyal's decision 2026-11-28). They do not need the password.
- How: when the password is made, Komanda also makes a backup key pair. The public half can only lock files, so it is kept on the PC and a backup can be written without a password. The private half, which opens backups, is locked by the app password and by the recovery key. So a backup can be written without the password, but it opens only with the password or the recovery key.
- What runs it: a small backup task registered with Windows Task Scheduler, run as the user, with no admin rights. It runs at the chosen time if Komanda is closed, locked or open. It never shows the private part and never needs the password.
- Limit: Windows can only run the task while the user is signed in to Windows (a locked screen is fine) and the PC is on. If the PC is off or the user is signed out, the backup runs the next time the user signs in. Running with nobody signed in would need the user's Windows password or admin rights, which Komanda will not ask for.
- A backup opens with the password or the recovery key. The user can make a new password with a new recovery key at any time. Backups made before the change still open with the old password or the old key.
- Wording on the recovery key screen: "EF Komanda has no server, so it can't reset a password. If both the password and the key are lost, the backup can't be opened."

### 10b.4 Schedule

- Automatic: daily or weekly (the user picks, default daily), and once when the app closes if anything changed since the last backup. Runs whether Komanda is open, locked or closed.
- A Back up now button always works.
- If the PC was off or the user was signed out at the scheduled time, the backup runs when the user next signs in to Windows, and does not wait for Komanda to be opened.
- Nothing is backed up if nothing changed.

### 10b.5 Keeping backups

- Each place keeps the newest 10 backups plus one per month for the last 12 months. Older Komanda backups in that place are removed.
- Komanda only removes files it made itself, recognized by its own file name pattern, for example Komanda_Backup_2026-11-28_1705.komanda. It never deletes any other file in the folder.
- Backups are written to a temporary name first and renamed when complete, so a half-copied file is never mistaken for a good backup.
- After each copy, Komanda reads the file back and checks a fingerprint, the same way EF Wrangler checks copies.

### 10b.6 When a place is not reachable

- If a place is missing, full or offline (for example the NAS is off), Komanda tries again later, and tells the user in plain words after two missed backups in a row. It never blocks the rest of the app, and never loses a backup meant for another place.
- A small status line shows each place and the time of its last good backup. It turns amber after a week and red after a month without a good backup.

### 10b.7 Restoring

- Restore from backup: the user picks a place, picks a backup from the list (date and size) or any .komanda file, and enters the password or recovery key.
- Restore never overwrites silently. Komanda first keeps a safety copy of the current database, then shows a preview (how many people, productions and credits) and asks the user to confirm.
- This is also how the user moves to a new PC.

### 10b.8 Screens (all mocked up and approved)

1. First-run backup setup (places, password, recovery key).
2. Backup places list with status and Test button.
3. Recovery key screen (shown once, with the "I saved my recovery key" box).
4. Schedule and keeping rules.
5. Restore screen with preview.

All text at a fifth-grade reading level.

## 10c. Open the other EF apps (added 2026-11-28)

- The main screen has two buttons: Open EF Call Sheet Studio and Open EF Wrangler. Each shows that app's own icon (Call Sheet Studio: green badge with a sheet of paper; Wrangler: gold badge with an SD card and check mark), so they match the icons on the desktop.
- If the app is installed, the button opens it. If it is already open, the button brings it to the front.
- If the app is not installed, a window opens: "EF Call Sheet Studio is not on this computer. Do you want to install it?" with the buttons "Get EF Call Sheet Studio" and "Not now" (final wording from mockup 23, section 18.6). Yes opens that app's page on eyalf.com in the user's web browser (a new tab, never inside Komanda). Not now closes the window. The window never opens by itself, only after the user presses a button.
- The window uses the same wording for EF Wrangler. App text stays at a fifth-grade reading level.
- Komanda finds an installed app by checking where Windows installed it, not by guessing. The check runs when the button is pressed, so installing an app later needs no restart of Komanda.
- Opening an app from Komanda can also open it to a chosen production, once the apps support that. (Not in version 1 unless the other apps are ready.)
- Links: Call Sheet Studio opens https://www.eyalf.com/efcallsheet.html. EF Wrangler has no page yet, so its window opens https://www.eyalf.com until the page exists, then that link is swapped in.
- Both screens are mocked up and approved (mockups 5 and 23).

## 11. Look and branding

- Same three themes as EF Wrangler: Eyal's Theme (default), Light, Dark. The colors, fonts and window background must match the Themes section of the EF Wrangler spec exactly (confirmed 2026-11-29).
- Fonts bundled inside the app so it works offline.
- Own icon in the EF style: dark rounded square, gas-mask logo, round badge at the bottom right in a color unique to the app. Badge: red, with a small open address book (exact red picked at icon time).
- Free, with the About and support page and the donation box (PayPal, Venmo, Cash App) used in EF Wrangler. Opens in the web browser. The app never sees payment details.
- Thin line at the bottom of the main screen, never over the work area.

## 12. Stack

- Electron and JavaScript, Windows first, like the other EF apps.
- Encrypted local database, SQLite-style, with the key made from the Komanda password (section 2.7). Must stay fast with thousands of people.
- Engine for storage, search and credits kept separate from the screens so a Mac version is possible later.

## 13. Cross-app changes needed

- All three apps: use the shared data module and `ef-tools.db` (section 2). One module, one set of tests, shipped to all three apps together.
- EF Call Sheet Studio: read and write people, productions and locations in the shared database. Write production history and each call sheet's date for the people on it. Add location notes and location contacts, with print tick boxes and a Hide phone option per location contact. First read its current saved-data fields and its import preview style. Keep its own import and export.
- EF Wrangler: read and write people (crew library), productions and history in the shared database. Keep its own import and export. Update EF Wrangler Spec section 2b to match (done in v0.3).
- Both apps: keep any extra fields they do not know. Jobs are lists. First-run option to move older saved data in (2.5).
- Website: each EF app needs its own page with a stable link, for the Open-app buttons (section 10c). Live now: Call Sheet Studio at https://www.eyalf.com/efcallsheet.html and EF Image Tool at https://www.eyalf.com/efimagetool.html. EF Wrangler has no page yet (checked 2026-11-28), so its install window links to https://www.eyalf.com until the page exists.

## 14. Earlier open questions (all settled)

1. (Settled, see section 3b.)
2. (Settled: a rate records rate type, overtime, kit fee and per diem. See section 5.)
3. (Settled: photos are resized small and stored inside the encrypted database, so they travel with the backup.)
4. (Decided by the builder, no question needed for Eyal: an encrypted local SQLite-style database, with the key made from the Komanda password (section 2.7), which replaced the earlier plan to protect it with Windows. Must stay fast with thousands of people. To be confirmed when building.)
5. (Settled: built-in question patterns that work offline. No online AI, so no cost and no data sent anywhere. The app lists the kinds of questions it understands, and shows the filters it used so the user can adjust them.)
6. (Settled: each cast member has a character name and a draggable billing order. Unbilled roles can be marked and go in their own group. Call Sheet Studio already carries a Character column for cast.)
7. (Settled: IMDb order and wording checked on 2026-11-28 and written into section 8. The draft keeps the user's four sections, adjusted to IMDb's real rules: uncredited cast is marked inside the cast, and extras are not eligible.)
8. (Settled: Komanda works fully on its own. The other apps only add automatic history.)
9. (Settled: deleting asks. The default is Archive: the person is hidden from lists but stays on past productions and credits. The other choice, Delete for good, removes them everywhere. It shows a warning that the person will no longer appear in past productions or credits, and the button stays off until the user ticks "I understand". Archived people can be restored.)
10. (Settled: red badge with a small open address book. Exact red to be picked at icon time.)
11. (Settled: a project page has five tabs: People, Days and apps, Pay and costs (private), Credits and Places. Settled in mockups 15 and 29 to 33, section 18.)
12. (Settled: same rules as EF Wrangler section 2b.3. Possible duplicates, meaning the same email or the same name and phone, are offered for merging with "These look like the same person. Merge?" Nothing merges automatically. Komanda remembers a "Not the same" answer. When merging, the user picks which details to keep, and history and private data from both records are combined.)

## 15. New questions from the spec review (to settle before mockups)

13. (Settled: Komanda starts with a built-in table of common film jobs matched to IMDb categories. The user can change any match, and Komanda remembers the changes. Unknown jobs go to Additional Crew and are flagged.)
14. (Settled: days worked are counted from the call sheets a person is on, one day per call sheet. The user can fix any day by hand and can type hours or half days. Call Sheet Studio therefore writes the date of each call sheet the person is on, not just the production dates. Running totals use the rate for that job on that production.)
15. (Settled: availability is a free-text note plus blocked date ranges. Search can filter to people who are free on a chosen date or range.)
16. (Settled: union status is a pick list (SAG-AFTRA, IATSE, DGA, WGA, Teamsters, non-union) with an Other box, plus a member number field.)

17. (Settled: each call sheet has tick boxes, Print location notes and Print location contacts. Nothing prints unless ticked. Each location contact has a Hide phone option, like crew. This is a Call Sheet Studio change.)

## 16. Review notes (2026-11-28)

- To define before building: the database layout (tables for people, jobs, productions, locations, history and the private part), its format version, and how changes to it are shipped to all three apps together.
- Risk to plan for: because all three apps use one database, a bug in the shared data module affects all three. It needs its own tests, and an update to the layout must be released in all three apps at once.
- One user, one PC for version 1. No sharing the private database between people or over a network.
- Emergency contacts and allergies are about other people, and health-related. Keep them private by default and out of exports unless ticked (already in section 9).
- The IMDb draft is limited by what IMDb accepts. It cannot promise a credit will be accepted.

## 17. Decisions of 2026-11-28 (evening)

- Sharing without all three apps: each app carries the data code, the data folder belongs to no app, layout changes only add things, and an app that is too old shows an "app must be updated" window with a link to the correct app page (2.1).
- Security: an app password with Remember me (this session, 7 days, 30 days default, or until turned off) replaces the Windows-login lock. It locks Komanda's private part only. One password, one recovery key for the private part and the backups (2.7, 2.8, 10b.3).
- Wrangler is still in development. Wrangler's install and update windows link to https://www.eyalf.com until its page exists.
- Open for later: wording of the unlock screen and the "app must be updated" window, to be settled in mockups.
- Backups run without the password, even when Komanda is locked or closed, using a backup key pair and a Windows Task Scheduler task (10b.3). Limit: needs the PC on and the user signed in to Windows.

## 18. Decisions from the mockups (2026-11-28 to 2026-11-29)

Mockups 1 to 13 are approved unless marked open. The look matches EF Wrangler's Eyal's Theme (section 11).

### 18.1 First-run setup (4 steps, each fits one window with no scrolling)

1. Make a password, with a strength bar (red, amber, green) and "Skip for now".
2. Save the recovery key. Shown once, with Print, Save and Copy. The user must tick "I saved my recovery key".
3. Set up backups. Starts with ONE backup place (Change, Test) and an "Add another place" button. Daily at 9:00 PM. Keeps the newest 10, plus one a month for a year. Runs when the app is closed or locked.
4. Bring in your people. Finds Call Sheet Studio and Wrangler data, or a CSV, vCard or backup file. Shows a preview (for example 58 new, 6 maybe the same, 7 projects). Nothing is deleted.

### 18.2 Main window

- Left list: People, Projects, Locations, Credits, Backups, Settings. At the bottom, "Open EF Call Sheet Studio" and "Open EF Wrangler" buttons with the real app icons, plus "Backed up today" and "Private info is unlocked".
- The window can be resized and maximized, and remembers its size and position. A thin donation line sits at the bottom.
- People list: search box ("Search name, job, project, city, state or ZIP"), the plain-question line, filter chips (Job, Project, Union, Free on a date, Tags), a Columns button, and one long list that keeps scrolling with a fixed heading row.
- Every column can be dragged to a new place, clicked to sort (click again to reverse), and resized by dragging the line between headings. Columns menu: Name (always on), Jobs, Last project, Phone, Email, City, State, ZIP code, Union, Day rate (private), Days worked, Tags. "Back to normal columns" resets. Choices, order and widths are remembered.
- Every row has a Details link that opens the profile. Locations work the same way.
- Job filter: tick boxes by department and position with counts, a "Find a job" box, a live count, and a chip such as "Job: Camera, Grip". Sorting by Jobs sorts by department, then title, using the first job.
- Phone numbers always show as xxx-xxx-xxxx, and typed numbers are reformatted. City, State and ZIP code are fields, columns, filters and searchable.

### 18.3 Locking

- Unlock screen: password, "Remember me on this PC" (ticked), remember for This session, 7 days, 30 days (default) or Until I turn it off, Unlock, "I forgot my password", "Open without private info". Slow-down after 5 wrong tries. Note: "Your backups keep running while EF Komanda is locked."
- Forgot password: recovery key plus new password twice. Exact warning: "EF Komanda has no server, so it can't reset a password. If both the password and the key are lost, the backup can't be opened." After a reset, Komanda makes and shows a NEW recovery key. The old key stops working.

### 18.4 Person page

- Header: photo or initials, name, jobs line, private tags, Edit, "Add to a project". Tabs: Overview, Jobs and rates, Projects, Credits, Private notes.
- Photo: click the photo square to add, change or remove it. A window lets the user drag the picture and zoom with a slider inside a square frame, with a preview of the page size and list size. The original file is not changed. Komanda keeps a small cropped copy in the database, so it goes into backups. Photos are not private and are shared with the other apps. Locations get the same window (mockup 13).
- Overview cards: Contact (shared), More contact (private: other phone, city, state, ZIP, website), Jobs (each with its own union status, "Add another job"), Good to know (days worked, last project, not-free dates), Safety (private), Private notes (private).
- Private notes tab: private tags (quick picks such as hire again, do not hire, always late, always brings coffee, plus custom tags) and free notes. Tags show at the top of the profile and can be searched, filtered and shown as a column. Address rule (decided 2026-11-29): a person's city, state and ZIP stay private. A location's address is shared with the other apps. Locations only, never cast or crew.
- Jobs and rates tab: one pay card per job with how the person is paid (by the day or by the hour), pay, normal day length, pay after that (times 1.5), gear fee, and food money. Plain words stand in for rate type, overtime, kit fee and per diem. Rates are private and never sent to the other apps. Adding a person to a project fills in the matching job's pay, which can be changed for that project.
- Projects tab: one row per project with the number of days worked, a short pattern label (such as Weeknights, Weekends, or 4 days in a row), the pay used, and the app it came from. "Show days" lists the exact dates. Projects are NOT stored as one start and end range. Days can be in a row, on nights and weekends, or spread over a year. Days come from call sheets and can be added or removed by hand. Free-on-a-date and not-free dates use real days.
- Credits tab: one tick box per ROLE labeled "Include in final credits". A person can have many roles on one project, and each role is its own line in the credits. Each role has Change and a small gray trash icon (red on hover). Unticking never deletes. A "Name in credits" line allows a different spelling. Credits are not private.

### 18.5 Projects, Locations and contacts (mockups 14 to 19, approved 2026-11-29)

Projects list (14):

- Columns: Project, Type, Shooting days, People, Details link. Shooting days are a count of real days, not a range.
- Search: "Search project, person, place or year". Filters: Type, Year, Used in (which app), Location. Question line: "Which projects did Maria Alvarez work on?". Button: "+ Add project".
- Project types: Short film, Feature, Music video, Commercial, Documentary, Interview (decided 2026-11-29; the user can still type their own).

Project page (15):

- Header: type, shooting days, people count, app tags (Call Sheet Studio in green, "Wrangler: not used" in gray), Edit, "+ Add person".
- Five tabs: People, Days and apps, Pay and costs (private), Credits, Places.
- People tab: search, filters (Department, Cast, Crew), Columns, and columns Name, Job, Days, Phone, Details. A person with two jobs shows twice (for example "22 people on 23 lines").

Locations list (16):

- Columns: Place, City and State, Contact, Last used. Search covers place, address, city, ZIP or contact. Filters: City, Project, Type, Tags. Question line: "Which places did we use for Night Train?". Button: "+ Add place".
- Note on screen: "A place contact is not a cast or crew person."

Location page (17):

- Name, address, tags, Edit, "Open map" (opens in a new tab).
- Contact cards, each with a label, phone, note, a Details link, and a small gray trash icon that removes the person from this place only. "+ Add another contact" has no limit.
- Notes box. "Used on" list with days per project. The place is shared, not private, and the page carries a "Shared with your other apps" label (decided 2026-11-29).

Add a location contact window (18):

- Step 1: "Is this person already in your book?" Search, then "Use this person" or "None of these. Make a new person named ...".
- Step 2: pick a label (Owner, Manager, Neighbor, Security, Permit office, or Type my own) and an optional short note. Buttons: Cancel, "Add contact".

People list with roles (19):

- Roles column with red-outlined Crew and Cast labels and green-outlined "Location contact: <label>" labels. A person with two roles shows both labels and is listed once (Joe Pruitt).
- A "Location contacts" filter chip. It lists ONLY people tied to at least one place. A person is a location contact only while tied to a place. Removing them from every place removes the label but keeps the person and any cast or crew roles.
- Place column: turns on automatically with the Location contacts filter and can be turned on any time in Columns. Shows the place name, or a dash for people with no place. Search includes place names ("Search name, job, project, place, city, state or ZIP"). A contact at two places shows both places in the Place column (decided 2026-11-29).

### 18.6 Credits, other-app windows, Backups, Settings and About (mockups 20 to 28, approved 2026-11-29)

Credits review (20 and 21). Opens from a project. Two tabs: IMDb-style list and End-credits roll. Header text: "Review first. Nothing is sent anywhere. You send it yourself." Buttons: Copy text and Save as file. A count line shows people, how many are left out, and how many to check.

- IMDb-style list: groups in IMDb order (Cast, Directors, Camera and electrical department, Additional crew, and so on). Only cast has drag handles. Crew groups are in ABC order and the screen says so. Job titles are written the IMDb way (lowercase, words spelled out). Each line has a tick box and a Change link. A person with two roles has two lines. A red "Check this" tag marks a job Komanda could not place in a group. "+ Add a credit by hand". Unticked lines stay in the list, dimmed, and are left out of the output.
- End-credits roll: a list of cards (Title card, Cast, Directed by, department cards, Also in the cast, Special thanks, Place thanks), each with a drag handle, tick box and Edit. The user can order cards freely, because IMDb rules do not apply. "Also in the cast" (no character name) is a card that can be left out. "+ Add a card". A preview shows the selected card on black. Shape options with icons: 16:9 Wide, 9:16 Tall, 1:1 Square, 4:5. The text re-lays itself for each shape. A "Safe area on" line keeps names inside the edges. Style choices: Cards, Scrolling, Names with roles. The card list scrolls when there are many cards.

Same person, two versions (22). A window over the person page when another app saved a change while the user was editing. For each differing detail (phone, email) the user picks Your version or the other app's version. A detail that is the same on both sides shows as plain text, with no choice. Jobs offer Keep both (default), Only mine, Only theirs. A line says private notes, rates and photo are not part of this. Buttons: Decide later, Save my choices. Nothing is lost until the user saves.

Not installed (23). Window: "EF Call Sheet Studio is not on this PC". Says Komanda could not find it, it is free, and Komanda still works without it. A box: "Already have it? Find it on this PC". Buttons: Not now, "Get EF Call Sheet Studio" (opens eyalf.com in a new tab). The same window serves EF Wrangler with its own icon and name.

App must be updated (24). Window: "EF Call Sheet Studio needs an update". Says the copy is too old to share the crew book, nothing was changed, and the book is safe. A box shows "You have" and "You need" versions (the real numbers come from the shared database version rules). Buttons: Not now, "Get the new version" (new tab). Same window for EF Wrangler.

Project name-match question (25). Window: "Is this a project you already have?" Says an app sent a project with a close name. Choices: "Yes, it is <existing project>" (shows type, shooting days and people; the app joins that project) or "No, make a new project". A ticked box "Remember my answer for this name". Buttons: Ask me later, Save my answer. Nothing merges without an answer.

Backups page (26). Header and "Back up now". Backup places list: a status dot (green good, amber not reachable, red after a month), name, folder path, status line ("Saved in the folder today, 9:00 PM" or "Not reachable. Last good copy 9 days ago"), Test, Change, and a small gray trash icon. "+ Add another place" with no limit. Note that a cloud sync app must be running. When: Every day or Every week, a time, and "Also when I close Komanda"; backups run even when Komanda is closed. Keeping: each place keeps the 10 newest copies and one a month for a year. Restore or move: Restore (preview first, safety copy kept), Open a file, Save a copy. Import and export stay available here and in Settings.

Settings (27). Changes save at once. Look: three picture cards, Eyal's Theme (default), Light, Dark, matching the Wrangler spec themes. Password and key: Change password, Make a new recovery key (the old key stops working). Your other apps: Found or Not found with a "Find it" link. A note that Backups have their own page. The Locking and Your book groups were dropped by Eyal (2026-11-29). Remember me and lock settings stay on the unlock screen, and Import and export stay on the Backups page.

About, support and donation (28). Logo, name, version, "By Eyal Filkovsky", Free, Check for updates. Say thanks: three donation cards like EF Wrangler's: PayPal paypal.me/filkove, Venmo @EyalF, Cash App $EyalF. Each has a brand-colored header, a white QR tile, amounts $3, $5, $10 and Other, and a "Give with ..." button. The QR code changes with the amount. Amount links: paypal.me/filkove/AMOUNT, venmo.com/u/EyalF?txn=pay&amount=AMOUNT, cash.app/$EyalF/AMOUNT. The QR codes were approved by Eyal on 2026-11-29. The real app must use the tested QR files from the EF Wrangler qr folder (tested by Eyal on a phone 2026-11-28). Help and More from EF rows (Call Sheet Studio, Wrangler, Image Tool). All links open in a new tab. Line: "Free, and always will be." Komanda has no server and never sees payment details. No support email is set yet.

### 18.7 Project page tabs and the remove-role window (mockups 29 to 33, approved 2026-11-29)

A project page has five tabs: People, Days and apps, Pay and costs, Credits, Places. The header shows the project name, type, shooting days, people, app tags (Call Sheet Studio, Wrangler) and Edit and "+ Add person" buttons.

Remove this role (29). A confirm window that names the role. It says the person and their other roles stay, and that pay and days for this role are removed. The other choice is to untick the role instead. Buttons: "Keep it" and a dark-red "Remove role".

Days and apps (30). Real dated days, each with a source tag ("Call Sheet" or "By hand") and a small gray trash icon. "+ Add a day". Days do not need to be in a row. A Call Sheet Studio card with "Open this project" and a Wrangler card with "Link a Wrangler project".

Pay and costs (31). Private. It shows only when private info is unlocked and is never sent to other apps.

- Header: Total cost with a split, People and Locations (example: $41,000, People $36,700, Locations $4,300), and a red "Private" label.
- A tree in one card with the columns Name, Count, % of total cost and Cost. Click a line to open it, down to the person who gets paid.
- Departments (Production, Camera, Grip and electric, Sound, Cast, Art) each show a percent bar with the percent number. The bar only appears on department rows.
- Department, then job, then person, then a math line (example: 18 days x $400 = $7,200, gear $50, food 18 x $25 = $450) with "Open <person>" and "Change pay" links.
- Locations is a top-level group. Place, then the contact who gets paid, then a math line (example: place fee 6 days x $300 = $1,800, permit $300) with "Open <contact>" and "Open <place>" links.
- The list scrolls when it is long. All numbers in the mockup are made-up examples.

Credits tab (32). One list of the roles in the project. Columns: Role, People, and "Include in final credits" (one tick box per role). Unticked roles are left out. A summary line gives roles and people in the credits and how many to check. A person with two roles is listed once for each role. A "Review the credits" button opens the credits review (section 18.6).

Places tab (33). Places used in the project. Columns: Place, City and state, Days, Contact, and a Details link to the place page. A place with no contact says "No contact yet". "+ Add a place". A note says place addresses are shared with the other apps and place costs are on the Pay and costs tab.

### 18.8 Mockups still to do

None planned. All screens in this spec have an approved mockup. The next step is a final read of the whole spec.

### 18.9 Open items settled (2026-11-29)

- QR codes on the About screen: approved.
- Settings: the Locking and Your book groups are dropped. Settings keeps Look, Password and key, and Your other apps.
- No open design questions remain. Next step: plan the build (order of work, shared data module first).

### 18.10 Build plan decisions (2026-11-29)

- Scope: build everything in this spec before Eyal tries it (no cut-down first version).
- Order: Komanda first, working alone. EF Call Sheet Studio and EF Wrangler are not changed until Komanda is tested. They keep working as they do now. The shared database is built so they can join later (section 13).
