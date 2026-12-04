# Reporting a security problem

Thank you for looking. If you have found a security problem in EF Komanda,
please report it privately rather than opening a public issue.

**Email:** eyal@eyalfilkovsky.com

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

Everything lives in one file on your own computer, shared with the other EF
tools. There is no account and no server. Pay and private notes are encrypted
with your password; the key is wrapped with that password and with a recovery
key, and neither is stored anywhere.

The one thing that leaves the computer is address lookup on the Locations
screen, which goes through the map service to Google Maps and carries nothing
identifying you. It can be turned off in Settings, Maps. See
[PRIVACY.md](PRIVACY.md).

## Known limits, by design

- A lost password **and** a lost recovery key means the book cannot be opened.
  There is no reset, because there is nobody holding a second key.
- Anyone with your Windows account and your password has your book. Komanda
  protects data at rest, not from somebody already signed in as you.
