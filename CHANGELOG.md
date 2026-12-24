# What has changed

Versions people can install. The app has a shorter list of the same changes
under Help, What is new.

## 1.8.1 — unreleased

- **Narrator reads each list as a table:** People, Projects, Locations and a
  project's crew. It reads each column heading, how the list is sorted, and
  each row. Before, a heading read only "No item in view".
- **Narrator reads each message,** such as "Deleted.", and its Undo can be
  reached with the Tab key. Before, the first message was shown and not read.
- **Suggestions under a field close when a box opens,** so they no longer
  cover the box's buttons, such as Save on "Save your changes?".
- **Setup says "Your backups go to the folder below."** once it has picked a
  folder.
- **After Finish on setup, Home is on screen at once,** with no empty moment
  before it.
- Settings, Look, and What is new no longer say the look is for every EF app:
  EF Image Tool 1.0.4 keeps its own.

## 1.8.0 — December 20, 2026

- **Four looks.** Pick Eyal's Theme, Light, Dark or Match Windows in
  Settings. Match Windows follows Windows' own light or dark setting.
- **A new icon.** A thin line across the top of the window and a badge on the
  mask mark show which EF app you are in.
- **The splash stays still.** It shows the app's name and version, in the look
  you picked, and closes the moment the window is ready.
- **Sort by more than one column.** Press a heading to sort A to Z, again for
  Z to A, and again to go back. Hold Shift and press another heading to sort by
  up to three. Dates start newest first. The headings work from the keyboard
  too.
- **The menu bar stays out of the way.** Press Alt to show it. Every shortcut
  works as before.
- **A click beside a box no longer closes it**, so nothing you typed in it is
  lost. Esc, Cancel or Close closes it.
- **Calm animations is off at first.** If Windows is set to reduce motion,
  Komanda follows it and says so in Settings.
- **Donate has a new page.** Pick an amount, then PayPal, Venmo or Cash App. A
  donation unlocks nothing.
- **Report a problem saves one file.** It holds the app's version, your Windows
  version and Komanda's own log, with no file names, paths, people's names or
  project names. Komanda shows the file and opens an email for you to attach it
  to.
- **The list of other apps has round icons**, and says which ones are not
  installed.
- **The installer picks Everyone on this PC first.** An update keeps the way
  Komanda was first installed. Uninstalling asks whether to also delete your
  book and settings, and No keeps them. Uninstalling for everyone now leaves no
  empty folder behind.
- **One word for check boxes:** "selected", the same in every EF app.
- **Text links are no longer red.**
- **Clearer words about your book and your privacy.** Only EF Komanda changes
  your book. The app collects no usage data and runs no analytics.
- **Windows lists the app as "EF Komanda"**, without the version in the name,
  and Installed apps shows the folder it is in. An update over 1.7.4 replaces
  the old entry.
- **Uninstalling leaves no copy of the installer behind.** Version 1.7.4 left
  one of about 216 MB in your AppData folder. An update keeps it, as it should.
- **Answering No when uninstalling keeps only what is yours:** your book, your
  settings, the window's size and your saved views. The files the app made for
  itself go.
- **Lock now asks for your password**, also right after you make one in setup.
  Before, it could open the book again without it.
- **The splash shows only once it is drawn**, so there is no empty box at the
  start.
- **Setup says which backup folder it picked** in your Documents, once it has
  picked it, or that it could not.
- **One message for each delete or archive**, with Undo. Taking someone out of
  the archive has Undo too.
- **After Report a problem saves its file**, it shows the support address each
  time, with Copy the address. Its log now counts backups, and people,
  projects and locations added, deleted and archived, with no names.
- **Make a password opens Settings, Password from every page.** Suggestions
  under a field close when you change page.
- **Dates show the weekday, month and day**, and the year only when it is not
  this year. Address suggestions show the city. Scroll bars follow the Light
  look.
- **The example in Quick add** uses a made-up person at a real public address.

## 1.7.4 — December 14, 2026

- **Uninstalling no longer deletes other EF apps' files.** Answering No to
  "Keep your EF Komanda book?" now removes only the files Komanda made: the
  book, its safety copies, the saved sign-in and the note saying where the book
  is, plus Komanda's own settings. The shared EF Tools folder goes only when
  nothing else is left in it. A book moved to a folder of your own is not
  touched, as before.
- **Boxes that delete something, or cannot be undone, start on Cancel.** Enter
  and Esc cancel. A click on the button still does it.
- **The list of your other EF apps is up to date.**
- Some lines in About, on the Donate page and in the Move your book box were
  taken out.

## 1.7.3 — December 8, 2026

- **The book has a new usual place: an "EF Tools" folder in your own Windows
  user folder** (`C:\Users\<you>\EF Tools`). It used to be hidden in AppData.
  The first time 1.7.3 starts, it copies your book there by itself, with your
  saved sign-in and safety copies, checks the copy, and points the other EF
  apps at it. The old file is kept, renamed, never deleted. A book you had
  moved somewhere else stays where you put it. If the book is still open in
  another EF app, Komanda asks you to close it first.
- **Microsoft Store version runs on Windows 10 and 11.** With the book out of
  AppData, the Store version needs no special access from Windows.

## 1.7.2 — December 5, 2026

- **Redo.** Undo was a one-way door. Ctrl+Shift+Z or Ctrl+Y, or the Redo
  button on the message that appears after an undo.
- **An eye on every password box**, so a long password can be checked before
  you press Enter.
- **Drag a finished file out** of Komanda onto the desktop or into an email,
  from Settings, This computer, Recent files.
- **Windows tells you if a scheduled backup could not finish**, instead of it
  going unnoticed in a log file.
- **Capitals are tidied as you type**, by the ordinary American rules.
  Deliberate capitals like McDonald and van Beethoven are left alone.
- **Search finds a name you only half remember.** Ortaga finds Ortega.
- **A phone number typed without its dashes** now finds the person.
- **Something on screen while the app opens**, if opening takes a moment.
- Dim text and the box you are typing in both meet the accessibility standard.
- Fixed: double-clicking Save added the same person twice.
- Fixed: a damaged note about where the book is kept quietly opened an empty
  book instead of saying something was wrong.
- Fixed: a damaged backup file gave a technical error, and sometimes blamed
  the password.
- Fixed: a half-written setting left the Call Sheet screen blank for good.
- Fixed: a failed safety copy made Undo disappear with nothing said.
- **Deleting a project can be undone**, and so can an import and a rename
  across a list. Deleting a project now takes its call sheets with it.
- **A damaged book no longer stops Komanda from opening.** It is set aside
  and you are offered a backup to open.
- **Uninstalling removes the nightly backup task** and the start-up entry.
- Fixed: on a call sheet, "Pick from People" offers your people again.
- Fixed: clicking into a pay box and out again set the rate to $0, and a
  rate typed quickly into the next box was cut short.
- Fixed: Ctrl+Z after an Undo put the change back. Ctrl+Shift+Z does that.
- Fixed: Home said "No backup yet" straight after a backup, and greeted
  everyone as Eyal.
- Fixed: "Open the call sheet" on Home could open a different project.
- Fixed: an email could be sent without its call sheet attached if the PDF
  could not be made. It now stops and says so.
- Fixed: "Starred only" in Import / Export always found nobody.
- Fixed: "Maria de la Cruz" became "Maria de LA Cruz", and a city such as
  Montréal lost its accent as it was typed.
- Fixed: "today" was taken from London time, so late in the evening Home
  could show tomorrow's shoot as today's.
- Fixed: a list imported from a file is brought in whole or not at all, and
  dates typed as 10/9/2026 or kept as real Excel dates are read.
- Fixed: buttons that look like links can be reached with Tab and pressed
  with Enter, and a list row opens with Enter.
- Safer: the saved email password is only ever sent to the email company it
  was saved for, and always over an encrypted connection.
- Safer: only Komanda's own window can ask it to do anything, and it only
  opens files you picked.
- The privacy page and About now list every lookup Komanda makes on the
  internet. A map position that came from Google is kept for 29 days and
  then looked up again, as Google's terms require.

## 1.7.1

The first version sent to the Microsoft Store.

- **A Microsoft Store version.** The same app, packaged for the Store, which
  keeps it up to date.
- Restore and Undo swap the book safely, and the backup schedule says whether
  it was really set.
- Backups notice an edit that changes a row without changing how many rows
  there are.
- Saved files are named by one rule everywhere.

## 1.7.0

- Create Call Sheet and Create Credits built in. Make a call sheet for any
  shoot day, save it as PDF or Word, and send it from the app.
- Send to cast and crew from Komanda, with a copy to you. My profile and
  signatures in Settings.
- Credits you can play, style, save as a picture, or hand to an editor as a
  file.

## 1.6.1

- Undo for deletes, merges, bulk changes and saves, even with no backup place.
- Shoot days typed in plain words, like "next fri to sun". A crew filled bar.
  Shoot days added to your calendar as .ics.
- Move your book to another folder. If an EF app cannot find the book it asks
  where it is, and never starts an empty one.
- Save everything to a folder, column matching when importing from Google or
  Outlook, recent searches, "?" help, and unsaved work comes back after a
  surprise close.

## 1.6.0

- Names split into First, MI and Last, so Komanda can tell that
  "Eyal Filkovsky" and "Eyal M Filkovsky" may be the same person.
- Tick boxes on People, Projects and Locations: edit, archive, delete or
  export many at once. Undo brings archived ones back.

## 1.5.1

First public release.
