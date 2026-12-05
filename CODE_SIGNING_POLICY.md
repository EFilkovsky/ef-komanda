# Code signing policy

This policy covers the Windows installer published from this repository.

## Status

EF Komanda has applied to the SignPath Foundation open-source programme. Once
the application is approved, Windows release builds will carry:

> Free code signing provided by [SignPath.io](https://about.signpath.io/),
> certificate by [SignPath Foundation](https://signpath.org/).

Certificates under that programme name SignPath Foundation as the publisher, so
that is the name Windows shows.

The Microsoft Store version is signed by Microsoft as part of Store
certification and is not covered by this policy.

## What gets signed

Only the Windows installer built from this repository:

- `EF-Komanda-Setup-<version>.exe`

Nothing else is signed. Third-party open-source libraries bundled inside the
app are not EF Komanda's code and are not represented as such.

## Who does what

| Role     | Who                                                           | What they may do           |
| -------- | ------------------------------------------------------------- | -------------------------- |
| Author   | anyone                                                        | Open a pull request.       |
| Reviewer | Eyal Filkovsky ([@EFilkovsky](https://github.com/EFilkovsky)) | Review and merge changes.  |
| Approver | Eyal Filkovsky ([@EFilkovsky](https://github.com/EFilkovsky)) | Approve a signing request. |

The project has one maintainer. Multi-factor authentication is required on both
the GitHub account and the SignPath account.

## How a release is signed

1. A release starts from a tag (`v*`) on this repository.
2. GitHub Actions builds the installer on a GitHub-hosted runner. Nothing is
   built on a personal machine, and no unreviewed code reaches a release.
3. The build is submitted to SignPath for signing, and the signed installer is
   attached to the GitHub release.
4. Every signing request is approved by hand by the approver named above.

## Privacy

EF Komanda keeps your data on your own computer. There is no account, no
telemetry and no tracking. The app does use the internet for a few lookups:
addresses and maps, the sunrise, weather and nearest hospital on a call sheet,
and the check for a new version. These send an address or a map position and a
random install number, never anyone's name, phone number, pay or notes.
[PRIVACY.md](PRIVACY.md) lists each one and the service it goes to.

## Reporting a problem

Open an issue on this repository, or use Help, Report a problem inside the app.
