# Code signing policy

This policy covers the Windows installer published from this repository.

## Status

From version 1.7.4, the direct-download installer is signed by Eyal Filkovsky
with Microsoft Artifact Signing. Earlier versions are not signed. The Microsoft
Store version is checked by Microsoft and is not covered by this policy.

## What gets signed

The program (`EF Komanda.exe`), its uninstaller and the installer
(`EF-Komanda-Setup-<version>.exe`). Third-party open-source libraries bundled
inside the app are not EF Komanda's code and are not represented as such.

## Who does what

The project has one maintainer, Eyal Filkovsky
([@EFilkovsky](https://github.com/EFilkovsky)). He reviews, merges, builds and
signs.

## How a release is signed

1. A release starts from a tagged commit of this repository.
2. The automatic checks must pass first.
3. The program, its uninstaller and the installer are signed by Eyal Filkovsky
   with Microsoft Artifact Signing.
4. Windows' own signature check runs on each signed file. A release is
   published only when every file reports Valid.
5. The installer's SHA-256 checksum is published on eyalf.com.

## Privacy

EF Komanda keeps your data on your own computer. There is no account. The app
collects no usage data and runs no analytics. The app does use the internet for
a few lookups: addresses and maps, the sunrise, weather and nearest hospital on
a call sheet, and the check for a new version. These send an address or a map
position and a random install number, never anyone's name, phone number, pay or
notes. [PRIVACY.md](PRIVACY.md) lists each one and the service it goes to.

## Reporting a problem

Open an issue on this repository, or use Help, Report a problem inside the app.
