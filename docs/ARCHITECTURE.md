# Architecture

ForgeMapToolkit is an Electron app: a **main process** (Node) that owns every
file, archive and map on disk, and a **renderer** (React in Chromium) that owns
the UI. They talk over IPC and nothing else. The layout borrows its layering
from the FAF Rust client (`FAForeverRustClient/docs/ARCHITECTURE.md`): code is
sorted by what it is allowed to touch, and a script checks the rules in CI
instead of trusting reviewers to remember them.

```
pnpm run check:architecture
```

## The main process — `electron/`

```
electron/
├── main.js        composition root: windows, CSP, lifecycle; loads the services
├── preload.js     the renderer's bridge; its allowlists are generated
├── ipc/
│   └── contract.js   every channel, by kind — the single list of what may cross
├── domain/        pure: bytes in, values out
├── infra/         IO adapters
└── services/      one module per feature, registering its IPC handlers
```

| Layer | Holds | May use | May not use |
|---|---|---|---|
| `domain/` | file formats and algorithms: `zip`, `png`, `image` (BMP/GIF/TIFF), `dds-decode` and `decode-tasks` (what the decode workers run), `scmap`, `scmap-version`, `scmap-summary`, `map-files` (which .scmap a folder is about), `terrain-preview`, `game-shaders` (which shader versions the 3D views were ported from) | other domain modules, `zlib`, `path`, `crypto` | `fs`, `electron`, the network, child processes, `os`; anything in `infra/` or `services/` |
| `infra/` | the outside world: `archives` (SCD/ZIP reading with a directory cache), `decode-pool`/`decode-worker` (textures decoded on worker threads), `images` (picks a decoder; JPEG via Electron), `scmap-files` (maps on disk), `map-copy` and `map-repoint` (a map folder copied, its paths moved to the copy), `atomic-write` (temp file, then rename), `map-editor` (finds and starts the FAF map editor), `download`, `own-buffers`, `window-guard`, `events` (push to the renderer), `asset-folders` (bundled and user-saved props, emitters, …), `logger`, `security` (path guard) | `domain/`, Node, Electron | `services/` |
| `services/` | features: scanner, props, map resizer, rotator, the MCP server, … | `domain/`, `infra/`, each other | `webContents.send` — events go through `infra/events.broadcast` |

A service may still read and write files with `fs` directly. Routing all of
twenty thousand lines of IO through ports, the way the Rust client does, would
be a rewrite rather than a cleanup; the line drawn here is that *formats* are
pure and testable without a disk, and *pushing to windows* has one door.

### IPC — `electron/ipc/contract.js`

Every channel is listed once, under the kind it is:

| Kind | Direction | Main side | Renderer side |
|---|---|---|---|
| `invoke` | renderer asks, main answers | `ipcMain.handle` | `electronAPI().invoke` |
| `send` | renderer tells, no answer | `ipcMain.on` | `electronAPI().send` |
| `events` | main tells the renderer | `infra/events.broadcast` | `electronAPI().on` |
| `internal` | handler registered, not callable from the main window | `ipcMain.handle` | — |
| `planned` | handler in a module `main.js` does not load yet (the guide editor) | `ipcMain.handle` | — |

The preload runs sandboxed and cannot `require` a local file, so its three
allowlists are a generated copy of the contract:

```
pnpm run gen:ipc      # after editing contract.js
```

Adding a channel is therefore three edits — the handler, the contract entry,
the call — and `check:architecture` fails until all three agree. Before the
contract existed, three features called channels the allowlist did not
contain and failed silently: the Unit Library's overrides and blacklist
(`read-data-file`), Custom Props' LOD previews (`resolve-lod-preview-urls`) and
the CLI terminal's saved sessions (`cli-session-*`).

## The renderer — `src/`

```
src/
├── main.jsx          entry
├── index.css         global stylesheet entry
├── ipc/              the only code that touches window.electronAPI
├── app/              the shell: navbar, footer, home screen, tab routes
├── design-system/    tokens, primitives, base/shared/trace CSS, and reusable
│   └── components/   components: help panel, tab layout, notifications, …
├── shared/           domain UI shared by several tabs: libraries, map logic,
│                     ocean, the 3D views of maps, sky, water and models,
│                     texture graph, prop texture editor, presets
└── features/<category>/<tab>/   one folder per tab
```

Rules:

- **`src/ipc` is the way out.** Everything else calls `electronAPI()` from it;
  a bare `window.electronAPI` fails the check. Every channel the renderer names
  must be in the contract under the right kind.
- **A listener is removed with the function `on()` returned.**
  `removeAllListeners` drops every component's listener on that channel: the
  Wreckage tab used it on unmount and took the app shell's library-scan
  listener with it.
- **A feature imports no other feature.** When two tabs need the same code, it
  moves to `shared/` (the texture graph engine, used by the Texture Editor and
  the 3D Viewer, is the example).
- **`shared/` and `design-system/` import neither `app/` nor `features/`**, and
  `design-system/` does not import `shared/`.
- **Folder names are kebab-case and every import names a file with its exact
  case.** Windows does not care; Linux and macOS do. Before the move, 288 imports
  only resolved because of that, and Vite bundled the two spellings of a path as
  two separate modules.

Two things of the renderer are used outside it:

- **`shared/map-logic/` holds the maths the CLI and the MCP server share with the
  tabs** (symmetry, stars, biome, floating props). `electron/cli.js` imports those files
  as they are, so `package.json` packs the folder into the app beside `electron/`. What
  such a file imports must work without a DOM and without Vite.
- **`app/automation/windowControl.js` is the renderer half of the MCP server's
  `window_*` tools**: it lists, reads, fills and presses what a tab shows.

## What is deliberately not adopted from the Rust client

- **One state in the main process with a reducer and a mirrored store.** Tab
  state lives in the renderer, per tab (`usePersistentState`), as before.
  Moving it would change how every tab is written, for no problem the toolkit
  has today.
- **Ports for all IO.** See above.

## Checks

| Command | What it enforces |
|---|---|
| `pnpm run check:architecture` | the rules on this page — CI runs it on every push and pull request |
| `pnpm run gen:ipc -- --check` | the preload matches the contract (also part of the above) |
| `pnpm run docs:ipc` | reports when the channel lists in `docs/IPC.md` no longer match the code; not part of CI |
| `pnpm run lint:design` | `docs/TAB_UI_CONTRACT.md` |
| `pnpm run lint` | ESLint |
