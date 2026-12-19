# Reporting a security problem

Thank you for looking. If you have found a security problem in EF Komanda,
please report it privately rather than opening a public issue.

**Email:** eftoolssupport@eyalfilkovsky.com

Please include what you found, the steps to reproduce it, and the version of
Komanda you were using (Help, About). If you have a proof of concept, that
helps, but a clear description is enough.

You will get a reply within seven days. Once the problem is fixed, the release
notes will say what changed, and you will be credited unless you would rather
not be.

## What is in scope

The Windows application in this repository, its installer, and the map proxy
that ships with it.

## What EF Komanda does with your data

Everything lives in one file on your own computer, in your EF Tools book. There
is no account, and EF Komanda never uploads your book. A person's pay, home
address, union status, tags, private notes and safety details are encrypted
with your password; the key is wrapped with that password and with a recovery
key, and neither is stored anywhere. Names, phone numbers and emails are not
encrypted.

What leaves the computer is address and map lookups (through EF Komanda's map
service to Google Maps, or to OpenStreetMap services when Google maps are
off), the call sheet's sunrise, weather and hospital lookup, the check for a
new version, and email you send. Lookups carry an address and a random install
number, never a name, a phone number, pay or notes. See
[PRIVACY.md](PRIVACY.md) for exactly what goes where.

## Known limits, by design

- A lost password **and** a lost recovery key means the private part of the
  book (pay, private notes and backups) cannot be opened. There is no reset,
  because there is nobody holding a second key.
- Anyone with your Windows account and your password has your book. Komanda
  protects data at rest, not from somebody already signed in as you.
