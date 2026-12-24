# ForgeMapToolkit

Electron + React + Vite desktop tool for **Supreme Commander: Forged Alliance** map
authoring. Not a file manager: it parses FA's binary `.scmap` format, runs Poisson disk
sampling and FFT ocean simulation, composites textures through a WebGL node graph, and
talks to GitHub for community assets.

Renderer = React UI. Main process = all filesystem, binary and network work, reached over
the channels listed in `electron/ipc/contract.js`. How the layers fit together:
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).


## Claude-Code-Referenz (bei Fragen zu Claude Code selbst)

Bevor du zu Claude-Code-Features (Skills, Hooks, Subagents, Commands, Context-Management, Settings)
aus allgemeinem Wissen antwortest, prüfe zuerst diese Dateien in
D:\Repos\claude-code-best-practice

Das ist ein **maschinenlokaler Pfad des Maintainers und nicht Teil dieses Repos.**
Fehlt der Ordner, überspringe diesen Abschnitt und nutze direkt die offizielle Doku
(code.claude.com/docs).

1. best-practice/claude-skills.md — Skill-Aufbau, inkl. "Skills for Mono-repos"-Report
   (relevant für FMT: großer Codebase, viele Tabs/Editoren)
2. best-practice/claude-hooks.md — Hook-Setup (PreToolUse etc.), inkl. bekannter Windows/PowerShell-Fallstricke
3. best-practice/claude-subagents.md — wann Subagents statt einem großen Kontext sinnvoll sind
4. best-practice/claude-memory.md — CLAUDE.md-Konventionen, Rules-Ordner, Auto-Memory
5. best-practice/claude-mcp.md — MCP-Server-Einrichtung (z.B. für graphify-MCP)
6. tips/ — kuratierte Tipps von Boris Cherny (Claude-Code-Creator) zu Planning, Debugging, Git/PR-Workflow

Bei Windows-spezifischen Problemen (PowerShell-Parser-Limits, Pfad-Fehler etc.) zuerst
best-practice/claude-hooks.md und die dortigen Windows-Hinweise checken.

Nutze diese Dateien als primäre Quelle, nicht als einzige — bei Widersprüchen zur offiziellen
Doku (code.claude.com/docs) hat die offizielle Doku Vorrang.


## Commands

pnpm only (through Corepack: `corepack enable` once). `npm install` would ignore
`pnpm-lock.yaml` and the build-script allowlist in `pnpm-workspace.yaml`.

```bash
pnpm install
pnpm run electron:dev         # dev: vite + electron, HMR (scripts/dev.mjs)
pnpm run build                # CSP hashes, then vite build → dist/
pnpm run dist                 # the packaged app → release/win-unpacked; released by tag, .github/workflows/release.yml
pnpm run lint                 # eslint — zero errors; keep it that way
pnpm run lint:design          # enforces docs/TAB_UI_CONTRACT.md — see below
pnpm run check:architecture   # enforces docs/ARCHITECTURE.md
pnpm run gen:ipc              # after editing electron/ipc/contract.js
```

`pnpm run lint:design <TabName>` filters to one tab. It exits 1 on ORPHAN or FOREIGN
findings; BOXED and LITERAL are reported but non-fatal.

## Read before writing code

Documentation lives in [`docs/`](docs/README.md), each document owning one
question. `docs/README.md` is the index. The short version:

| Task | Read first |
|---|---|
| build or migrate a tab | `docs/TAB_CONTRACT.md`, then `docs/TAB_UI_CONTRACT.md` |
| any visual/CSS decision | `docs/TAB_UI_CONTRACT.md` (binding) |
| a case the rules don't cover | `docs/UI_PHILOSOPHY.md` |
| layout shell / `TabLayout` props | `docs/LAYOUTS.md` |
| where code goes, what may import what | `docs/ARCHITECTURE.md` |
| add or change an IPC channel | `docs/IPC.md` + `TAB_CONTRACT.md §8` |
| find a file, or check if code is dead | `docs/PROJECT_STRUCTURE.md` |

**No plans or roadmaps in `docs/`.** They rot and get deleted. Status belongs in git.

## Non-negotiable conventions

- **Styling goes through tokens.** No hex, no magic px in tab CSS. Tab accent is always
  `var(--tab-color)`, mapped from the registry in
  `src/design-system/tokens.css` §11. Light mode exists and collapses
  per-tab hues — never reference a specific tab's hue variable directly.
- **`src/features/` mirrors the in-app category structure.** The folders
  (`emitter`, `scenery`, `skybox`, `textures`, `map-file`, `transform`, `checks`, `system`,
  `community`) are the
  categories from `src/app/home/data/toolRegistry.js`. Moving a tool between categories means
  moving its folder too. A feature never imports another feature: shared code goes to
  `src/shared/`.
- **Adding a tab touches exactly three places**, and the `id` must match in all three:
  `tokens.css` §11 (accent block), `src/app/home/data/toolRegistry.js` (nav metadata),
  `src/app/tabRoutes.jsx` (render wiring).
- **A new IPC channel needs three things**, not one: the handler, a `withPathGuard` wrapper
  if it takes a path, and an entry in `electron/ipc/contract.js` followed by
  `pnpm run gen:ipc`. Never edit the allowlists in `electron/preload.js` by hand.
  `check:architecture` fails when the three disagree; before it existed, three features
  failed silently on a missing allowlist entry.
- **The renderer reaches the main process through `electronAPI()` from `src/ipc`**,
  never `window.electronAPI`, and removes a listener with the function `on()` returns.
- **Logic comes from `src/shared/map-logic`** — `usePersistentState`, `useMapInfo`,
  `useScmapPreview`, `mapFrame`, `scmapIO`, `mapGeometry`. Don't re-implement map-info reading, preview
  loading, or scmap IO inside a tab.

## Traps in this repo

- **Imports must name files with their exact case.** Windows resolves `./Shared/` to
  `./shared/`; Linux and macOS do not, and Vite bundles the two spellings as two modules.
  Folders are kebab-case, files keep their names. `check:architecture` catches a wrong case.
- **Route ids are not labels and must not be "corrected".** `node-editor` is the Texture
  Editor's route id, its token prefix and its IPC prefix; it is also a persisted value in
  user settings. Same for `treemap` (label *TreeMap*, folder `scenery/trees`).
- **Code that is not reachable on purpose:** the guide editor
  (`src/features/community/guides/`, `electron/services/guides*.js`) is v2; the Guides tab
  shows a placeholder and `main.js` does not load its services. Its channels are
  `planned` in the contract. Check `tabRoutes.jsx` before assuming a tab is live.
- **`pnpm run dist` builds an unsigned portable folder** (`electron-builder`, target `dir`).
  `build/skip-sign.js` is the no-op signing hook; it is the one file under `build/` that is
  committed.
- **Help is `HelpPanel` only.** Every tab with help has its own `Help.jsx` on
  `src/design-system/components/help-panel`; the old help modals are gone. Don't reintroduce them.

## Writing docs in this repo

Concrete claims — paths, counts, prop defaults — must be verifiable from the repo. State
at the top of a document when it was last checked and against what. Rule-bearing documents
keep a changelog; a rule change without an entry is a bug.
