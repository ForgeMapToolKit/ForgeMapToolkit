# ForgeMapToolkit — Project Structure

> **Regenerated 2026-12-24 from `git ls-files`**, after the move to the layered layout
> described in [`ARCHITECTURE.md`](ARCHITECTURE.md). That document says what each layer may
> do; this one says where things are.
>
> **This file rots.** If it looks off, trust `git ls-files` and update it.

---

## Tree

```
electron/
├── main.js            composition root: windows, CSP, lifecycle, loads the services
├── preload.js         the renderer's bridge — allowlists generated from ipc/contract.js
├── cli.js             the `fmt` commands (repack, resize, stars, preview, …), run by the CLI
│                      Terminal, the MCP server and a console
├── dev-server.js      DEV_PORT, shared by Vite, Electron and the dev CSP
├── splash.html  log-window.html  log-preload.js
├── ipc/contract.js    every IPC channel, by kind
├── domain/            pure formats: zip, png, image (BMP/GIF/TIFF), dds-decode, decode-tasks,
│                      scmap, scmap-version, scmap-summary, map-files, terrain-preview,
│                      game-shaders
├── infra/             archives, decode-pool, images, scmap-files, map-copy, map-repoint,
│                      map-editor, atomic-write, asset-folders, download, events, logger,
│                      security, window-guard, …
└── services/          29 modules, most of them one feature's IPC handlers (file-ipc, scmap,
                       props, scanner, map-resizer, mcp-server, …); a few are helpers of
                       others without channels (backup, gamefiles, prop-reclaim,
                       autosave-runner)

src/
├── main.jsx  index.css
├── ipc/               electronAPI() — the only code that touches window.electronAPI;
│                      dev-shim.js stands in for Electron in a plain browser
├── app/               the shell
│   ├── ForgeMapToolkit.jsx   root component: navigation, library state, scan events
│   ├── tabRoutes.jsx         route id → lazily loaded tab
│   ├── sharedState.js
│   ├── home/                 start screen; home/data/toolRegistry.js is the nav registry
│   ├── TabErrorBoundary.jsx  a tab that fails shows its error, the navigation stays
│   ├── navbar/  banner/  chrome/  shortcuts/
│   ├── automation/           windowControl.js: the MCP server's window_* tools
│   └── footer/               footer, article tab, footer article content
├── design-system/     tokens.css, tokens-light.css, layout.css, base.css, shared.css,
│   │                  trace.css, modals-root.css, primitives.css, ContentPrimitives.css
│   └── components/    help-panel, tab-layout, entity-panel, notifications, switch,
│                      map-name-field, layer-card, keep-away, advanced, color-picker, ansi
├── shared/            domain code used by more than one tab
│   ├── map-logic/     usePersistentState, useMapInfo, useScmapPreview, mapFrame, scmapIO, …;
│   │                  its maths is also used by electron/cli.js and packed with it
│   ├── libraries/     emitter, props, skybox, texture and unit libraries
│   ├── texture-graph/ the node graph engine and its UI (Texture Editor, 3D Viewer)
│   ├── prop-texture-editor/  (Custom Props, Props Library)
│   ├── scene3d/       the engine of the model views: orbit, floor grid, model shaders, shadows
│   ├── terrain3d/     MapView3D (a map in 3D), SkyView3D (its sky), the ported terrain shader
│   ├── water3d/       the ported water shader on a patch of open water
│   ├── ocean/         the FFT ocean simulation behind Wave Normals
│   ├── presets/  dds/
│   └── CliSessionStore.js  ScmapHistoryTracker.js  appActivity.js  readmeGenerator.js
└── features/<category>/<tab>/
    ├── emitter/       emitter · props · terrain-type · wreckage
    ├── scenery/       custom-props · rock-erosion · trees
    ├── skybox/        skybox-generator · stars
    ├── textures/      texture-editor · viewer3d · wave-normals
    ├── map-file/      scmap · adaptive-map-helper · preview-image
    ├── transform/     map-resizer · map-rotator · version-converter · biome-changer
    ├── checks/        symmetry-checker · floating-trees
    ├── system/        cli-terminal · history · settings
    └── community/     contributions · guides

scripts/
├── dev.mjs                    pnpm run electron:dev
├── check-architecture.mjs     pnpm run check:architecture
├── gen-ipc.mjs                pnpm run gen:ipc
├── design-lint.mjs            pnpm run lint:design
├── generate-csp-hashes.cjs    runs before every build
├── generate-terraintypes.cjs
├── require-pnpm.mjs           preinstall guard
└── ipc-count.mjs              pnpm run docs:ipc, the channel lists of docs/IPC.md
```

A tab folder holds the tab component (`<Tab>.jsx`), its stylesheet, its `Help.jsx` and
its section files (`Configuration.jsx`, `Output.jsx`, …). Section files carry no tab
prefix — see `TAB_CONTRACT.md §1`.

---

## Notes

### `features/` mirrors the in-app category structure

**This is a rule, not a coincidence.** Every folder directly under `src/features/` is one
of the categories in `src/app/home/data/toolRegistry.js`, and every tab sits in the
category it is shown under. **Moving a tool between categories means moving its folder
too.**

Folder names are kebab-case; files kept their names (`TextureEditor.jsx`,
`usePersistentState.js`). Imports must spell both exactly — `check:architecture` refuses a
path that resolves only on a case-insensitive file system.

Two names deliberately do **not** follow the label:

- **The route id `node-editor`** is the Texture Editor's route key *and* the saved
  start-tab value in user settings, so renaming it would silently break both. The token
  (`--node-editor-color`), the CSS class (`.node-editor-tab`) and the IPC prefix
  (`node-editor-*`) follow the id, not the label.
- **`scenery/trees/`** is labelled *TreeMap* (id `treemap`).

### Which tabs are live

`src/app/tabRoutes.jsx` is the authority. 25 routes render a tab:

`wreckages · props · customprops · treemap · rockerosion · wavenormals · terraintype ·
emitter · stars · skybox-generator · node-editor · viewer3d · scmaptool ·
adaptivemaphelper · history · mapresizer · maprotator · versionconverter · previewimage ·
biomechanger · symmetrychecker · floatingtrees · cliterminal · contributions · settings`

plus `guides`, which renders a placeholder (the guide editor in `features/community/guides/`
is v2 and not routed), and `footer:<slug>`, routed to one shared `FooterArticleTab`.

Every tab is its own chunk, loaded the first time it is opened; the app preloads the rest
once the start screen is idle.

### Tabs that do not use `TabLayout`

| Tab | Why |
|---|---|
| `system/settings` | self-contained settings shell (see LAYOUTS.md) |
| `system/cli-terminal` | terminal surface, own shell |
| `textures/texture-editor` | full-bleed graph canvas (TAB_UI_CONTRACT §11) |
| `textures/viewer3d` | full-bleed 3D viewport (TAB_UI_CONTRACT §12) |

Being *on* `TabLayout` is not the same as being compliant with `TAB_UI_CONTRACT` —
`pnpm run lint:design` is the measure of that.

### Where the registries live

Adding a tab touches exactly three places (TAB_CONTRACT §5), with the same `id` in all:

1. `src/design-system/tokens.css` §11 — one accent block (`--<id>-color/-glow/-glow-strong`)
2. `src/app/home/data/toolRegistry.js` — nav metadata
3. `src/app/tabRoutes.jsx` — a loader in `LOADERS` and a route in `TAB_ROUTES`

### Removed on 2026-12-22

- The Co-Op versioner tab (`tabs/CoOp/`, `electron/modules/coop-versioner.js`): it did not
  build and was not routed. The v2 work it belonged to is kept outside the repo in
  `FMT_v2/` (`CoopVersionerTab/`, `CoopVersioner_help.jsx`, an identical
  `coop-versioner.js`), next to the guides; bring it back from there.
- `electron/modules/footer-content.js`: its register function was never called;
  `file-ipc.js` serves `read-footer-article`.
- `src/App.js`, `src/index.js`: leftovers of the create-react-app template.
