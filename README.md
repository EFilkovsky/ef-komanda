# EF Komanda

A free crew book for film and video crews. Keep your people, projects and
locations in one place, build a call sheet for any shoot day, send it out, and
make an end credits roll. Part of EF Tools, free Windows apps for film crews and
photographers, at [eyalf.com](https://www.eyalf.com).

Windows. Your book is kept on your computer, in one file in your EF Tools
folder. There is no account. The app collects no usage data and runs no
analytics. Addresses, maps and call sheet weather are looked up on the
internet; [PRIVACY.md](PRIVACY.md) says exactly what is sent.

## Getting it

- **Microsoft Store** — the easiest way, and it keeps itself up to date.
  Windows 10 or 11.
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

Each release is built from a tagged commit of this repository. The automatic
checks must pass first. The Windows installer is signed with Microsoft Artifact
Signing, and Windows' own signature check is run on every signed file before a
release is published.

## Code signing

From version 1.7.4, the direct-download installer is signed by Eyal Filkovsky
with Microsoft Artifact Signing. Earlier versions are not signed. The Microsoft
Store version is checked by Microsoft. See
[CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

## Privacy

Your work stays on your computer. See [PRIVACY.md](PRIVACY.md).

## License

MIT. See [LICENSE](LICENSE).

## Credit

If you share this app or build on its code, please give visible credit to Eyal
Filkovsky and EF Tools. This is a request, not a condition of the license.
