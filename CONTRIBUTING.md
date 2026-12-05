# Working on EF Komanda

## One-time setup

```sh
npm ci                            # everything, including the formatter, linter and type checker
npx playwright install chromium   # the browser the screen tests drive; once per machine
```

A change to `package.json` and the matching change to `package-lock.json` always go into the
same commit. Without that, `npm ci` fails in the build workflow.

## Before a release

```sh
npm run check         # format check, lint, type check, tests
```

Or individually:

| Command             | What it does                                                                                                                                                                                                                |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`          | Runs the tests in `test/`. No Electron needed. New test file? Add it to the `test` script in `package.json` - the file names are listed one by one on purpose: that works the same on every version of Node and on Windows. |
| `npm run lint`      | ESLint.                                                                                                                                                                                                                     |
| `npm run typecheck` | TypeScript checking plain JavaScript, via `jsconfig.json`.                                                                                                                                                                  |
| `npm run format`    | Prettier, rewriting files in place.                                                                                                                                                                                         |

## How the code is laid out

- `main.js` — everything Electron: windows, dialogs, menus, the updater and the jump list.
- `preload.js` — the only bridge between the renderer and the main process.
- `src/` — all the logic. **Nothing in here imports Electron.** Anything that needs the operating
  system (a file dialog, a folder picker, printing) arrives through the `ui` object injected into
  `build(ui)`. That is what lets the tests drive the whole data layer from plain Node, and it is
  what will let the same code run on a server later. Please keep it that way.
- `renderer/` — the screens. Plain HTML, CSS and vanilla JavaScript, no framework.
- `test/` — tests, using Node's built-in runner. `test/fixes.test.js` has one test per fix from
  the December 2026 audit, named after the fix. `test/ui/` opens the real screens in headless
  Chromium with `window.komanda` wired to the real `src/` code: `npm run test:ui`. It needs
  Playwright (`npm install -D playwright`, then `npx playwright install chromium`) and skips
  itself without it, except in CI. `test/app/` starts the whole app on Electron, on an empty
  book in a temporary folder, and goes through every page: `npm run test:app`. It needs
  version 13 or later of the database module, which loads in Node and in Electron alike.
- One exception to "src stands alone": `src/io.js` loads `renderer/caps.js`, so an import
  tidies capitals by exactly the rules the screens use. It is the only file both sides load.

## Type checking

`jsconfig.json` turns on `checkJs`, and files opt in one at a time with `// @ts-check` at the top.
It reads ordinary JSDoc comments, so you annotate as you go rather than converting anything.

It is useful but it is not a safety net for everything. It does **not**, for example, catch
spreading a Promise into an object literal — the bug that made the backup schedule silently
report success. Tests caught that one.
