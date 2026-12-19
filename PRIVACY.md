# Privacy

Short version: EF Komanda keeps your work on your own computer. It needs no
account and shows no ads. The app collects no usage data and runs no analytics.

## What stays on your computer

Everything you put into Komanda — people, projects, locations, call sheets,
credits, pay, notes and photos — is stored in a single file on your own
computer, in your EF Tools book. EF Komanda never uploads that file. Only the
lookups listed below leave your computer. A person's pay, home address, union
status, tags, private notes and safety details are encrypted with your
password. Names, phone numbers and emails are not.

## What leaves your computer, and when

**Address and map lookups.** Looking up an address, drawing a map or measuring
a route sends that address, or those map coordinates, to EF Komanda's map
service, which passes them to Google Maps and returns the answer. This happens
when you type an address into a location, and by itself when the Locations
screen opens: addresses that are not on the map yet are looked up one at a
time.

Each request carries a random number that was made once on your computer. It
is used only to limit how many lookups one copy of the app can make, and it is
not linked to your name or to your book. The service also sees your IP address,
as any website does. The service keeps the answer for an address (the address
and its map position, nothing else) for 29 days, so that the same address is
not looked up twice. It does not store which copy of the app asked for it.

Komanda keeps each answer in your own book as well. A map position that came
from Google is kept for 29 days and is then looked up again when it is next
needed.

You can switch Google maps off in Settings, Maps. Lookups then go to free
services built on OpenStreetMap instead: Photon (photon.komoot.io) for
addresses, and OpenStreetMap for the map pictures. The same services are used
whenever the map service cannot be reached.

**Call sheet lookup.** Sunrise, sunset, weather and the nearest hospital on a
call sheet are filled in from the shoot location: the first time a location is
on the sheet, and whenever you press the button. The location's address (or
its name, when it has no address) goes to Nominatim (OpenStreetMap). The map
position that comes back goes to Open-Meteo, with the shoot date, and to the
Overpass service.

People's names, phone numbers, pay and notes are never part of any lookup.

**Update checks.** Komanda asks GitHub whether a newer version exists. That
request carries nothing from your book. As with any web request, GitHub can see
your internet address. It can be turned off in Settings, This computer.

**Email.** If you send a call sheet from Komanda, it goes through your own
email account, which you set up in Settings. Komanda does not relay mail
through anyone else's server.

The Microsoft Store version is updated by the Store, not by Komanda.

**Problem reports.** Help, Report a problem saves one file in your Downloads
folder. It holds the app's version, your Windows version, and Komanda's own log
of what it did and any errors. The log holds no file names, paths, people's
names or project names. Komanda then opens an email window for you to attach
the file to. Nothing is sent unless you attach the file and send the email.

## What is never collected

The app collects no usage data and runs no analytics. It has no crash reporting
and no advertising identifiers, and it never uploads your contact list. EF
Komanda never uploads your book. The only service it runs is the map service
described above.

## Children

EF Komanda is a tool for working film crews and is not directed at children.

## Questions

Open an issue at
<https://github.com/EFilkovsky/ef-komanda>, or use Help, Report a problem
inside the app.
