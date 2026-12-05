# EF Komanda

A free crew book for film and video crews. Keep your people, projects and
locations in one place, build a call sheet for any shoot day, send it out, and
make an end credits roll. Part of the EF tools line at [eyalf.com](https://www.eyalf.com).

Windows. Your data stays on your computer in one file, which the other EF apps
share. There is no account, and no server holds your book. Addresses, maps and
call sheet weather are looked up on the internet; [PRIVACY.md](PRIVACY.md) says
exactly what is sent.

## Getting it

- **Microsoft Store** — the easiest way, and it keeps itself up to date.
- **Direct download** — the `.exe` installer on the
  [releases page](https://github.com/EFilkovsky/ef-komanda/releases), for anyone
  who would rather not use the Store.

## Building it yourself

You need Windows 10 or 11, Node 20 and npm. (The tests also run on Linux and macOS.)

```
npm ci
npm test
```

To run the app while working on it:

```
npx electron-builder install-app-deps
npx electron .
```

The first of those two builds the database module for Electron. After it,
`npm test` fails until `npm rebuild better-sqlite3` builds it for Node again.

To build an installer into `dist/`:

```
npx electron-builder --win
```

`npm run test:ui` opens the real screens in a headless browser. `npm run test:app`
starts the whole app on Electron and goes through every page. Both need
Playwright; see [CONTRIBUTING.md](CONTRIBUTING.md).

Released installers are built only by GitHub Actions from a tag on this
repository, never on anyone's own machine. See
[`.github/workflows/release.yml`](.github/workflows/release.yml).

## Code signing

EF Komanda has applied to the SignPath Foundation open-source programme. Once
approved, the Windows installer will carry:

> Free code signing provided by [SignPath.io](https://about.signpath.io/),
> certificate by [SignPath Foundation](https://signpath.org/).

See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

## Privacy

Your work stays on your computer. See [PRIVACY.md](PRIVACY.md).

## Licence

MIT. See [LICENSE](LICENSE).
