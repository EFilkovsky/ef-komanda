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
  Windows 11 or later.
- **Direct download** — the `.exe` installer on the
  [releases page](https://github.com/EFilkovsky/ef-komanda/releases), for anyone
  who would rather not use the Store. Windows 10 or 11.

## Building it yourself

You need Windows 10 or 11, Node 22 and npm. (The tests also run on Linux and macOS.)

```
npm ci
npm test
```

To run the app while working on it:

```
npx electron .
```

Electron's own program is fetched the first time. Nothing has to be built: from
version 13 the database module comes with one ready-built file per system, and that
file serves Node and Electron alike. This is why `npmRebuild` is off in
`package.json`, why install scripts are off in `.npmrc` (nothing this app depends on
needs one, so `npm ci` needs no compiler), and why `npm test` and the app can be
used side by side.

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
