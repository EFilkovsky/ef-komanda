# Working on EF Komanda

## One-time setup

```sh
npm install
npm run format        # reformats every file once; commit this on its own
```

The reformat is a large, mechanical diff. Commit it by itself, with a message saying it is
formatting only, so it never gets mixed into a real change and `git blame` stays useful.

## Before a release

```sh
npm run check         # format check, lint, type check, tests
```

Or individually:

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests in `test/`. No Electron needed. |
| `npm run lint` | ESLint. |
| `npm run typecheck` | TypeScript checking plain JavaScript, via `jsconfig.json`. |
| `npm run format` | Prettier, rewriting files in place. |

## How the code is laid out

- `main.js` — everything Electron: windows, dialogs, menus, the updater, the tray and jump list.
- `preload.js` — the only bridge between the renderer and the main process.
- `src/` — all the logic. **Nothing in here imports Electron.** Anything that needs the operating
  system (a file dialog, a folder picker, printing) arrives through the `ui` object injected into
  `build(ui)`. That is what lets the tests drive the whole data layer from plain Node, and it is
  what will let the same code run on a server later. Please keep it that way.
- `renderer/` — the screens. Plain HTML, CSS and vanilla JavaScript, no framework.
- `test/` — tests, using Node's built-in runner.

## Type checking

`jsconfig.json` turns on `checkJs`, and files opt in one at a time with `// @ts-check` at the top.
It reads ordinary JSDoc comments, so you annotate as you go rather than converting anything.

It is useful but it is not a safety net for everything. It does **not**, for example, catch
spreading a Promise into an object literal — the bug that made the backup schedule silently
report success. Tests caught that one.
