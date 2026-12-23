# Bug hunt (from 2026-12-23)

One list for the whole app, so that "everything works" is a state we can check,
not a guess.

## How it runs

1. **Inventory.** `release-pass/tests/sweep.js` opens every tab and every rail
   section and lists what it finds there: switches, sliders, number fields,
   selects, option groups, buttons and commit actions. That listing is the
   inventory, per tab and section, and it is kept in the sweep reports below.
2. **Automated sweep.** The same script exercises each control: every switch
   on and back, every slider to min/max and back, number fields out of range
   and empty, every select option and option group. It runs every commit
   action into the run's copy of the maps folder. A finding is a console
   error or warning, an uncaught exception, a renderer crash, a main-log
   error, an IPC reply with `success: false`, an IPC call slower than 8 s, a
   switch that does not change, or an action whose status says error. Game
   launches, links, folder openers and destructive "reset all" buttons are
   never clicked; dialogs and shell calls are stubbed and recorded.
3. **Code pass.** Lint warnings that can hide a real bug (hook dependencies,
   unused handlers) are read one by one.
4. **His pass.** What a sweep cannot judge: does it feel right, does the
   result look right in the game. Notes from chat go into the table.
5. **Fixing order.** Wrong or lost data first, then broken functions, then
   UI consistency. Every fix gets a drive test in `release-pass/tests/`.

Run a category:

    timeout 1500 env DRIVE_DEADLINE=1400 DRIVE_MAPS=testdata/his-Cracked_Basin.v0002 \
      sh drive.sh "Cracked_Basin.v0002" tests/sweep-cat-<cat>.js tests/sweep.js

## Sweep 1 (2026-12-23, Cracked Basin, one fresh map copy per tab)

25 tabs, every rail section. No console error, uncaught exception, crash,
main-log error or failed IPC reply in any of them; every switch changed and
came back.

Write actions read back with the app's own .scmap reader
(`release-pass/tools/check-maps.cjs`, `check-rotate-biome.cjs`):

| Tab | Action | Result |
|---|---|---|
| Map Resizer | 512 → 128 | v0003, 128², heights scaled with the grid |
| Map Rotator | 180° | v0003; all 2000 height samples at (n−x, n−z); every marker and prop at (512−x, 512−z), prop rotation turned, map-local blueprint paths moved to v0003 |
| Version Converter | v60 → v53 | v0003 v53, strata 10 → 6 as the confirm says |
| Biome Changer | Autumn | v0003, strata swapped to the preset, props and decals kept |
| Adaptive Map Helper | Generate | renamed to adaptive_…, tables/options/script/README written |
| Symmetry Checker | Report | `_symmetry.txt` written |
| Floating Trees | Report | report written |
| Stars, Skybox Generator, Wave Normals | Generate / Export | files written |

Not run by the sweep, because they need content first (an emitter, a prop,
a card): Emitter, Wreckages, Props, Terrain Type, Custom Props, TreeMap,
Rock Erosion generate. Preview Image needs the map editor's path. These are
covered by the end-to-end flows e1–e15.

## Findings

Severity: **data** (wrong or lost output), **function** (something does not
work), **ui** (looks or behaves unlike the rest).

| # | Severity | Where | What | Status |
|---|---|---|---|---|
| 1 | data | Adaptive Map Helper | Assignments were keyed by number only; Mass 00 and Hydrocarbon 00 shared one entry, assigning one overwrote the other | fixed 11e1f4a |
| 2 | function | Unit Library | The solo filter did nothing: the unit list was only regrouped when the normal filters changed (`groupedUnits` memo deps) | fixed |
| 3 | function | Map Resizer, Map Rotator, Version Converter, Biome Changer (and CLI, MCP) | On an old vault map whose folder has no `.vNNNN` ("10 Seton") every one of them failed after the confirm with "Map folder has no version suffix". The new version is now `10 Seton.v0002` (counted on from the scenario's `map_version`), files keep their names, only the folder part of the paths changes | fixed; drive flows e8, e10 on 10 Seton |
| 4 | data | Props service: Props/Emitter libraries' map section, Custom Props generate | Same cause in the main process: a folder name without `.vNNNN` was always read as `<name>.v0001`, so an old vault map's own props and emitters were not found and Custom Props wrote into a folder that does not exist. One rule now (`mapFolderName`, as `finalizeMapName` in the renderer) | fixed; `t-unversioned-props.js`: 52 props, 7 emitters found |
| 5 | function | Unit Library | Sort overrides and the blacklist never loaded: both calls used `getIpcRenderer`, which no longer existed after the faction icons moved to plain files, and the error was swallowed | fixed; both go through `electronAPI()` |
| 6 | look | 3D Viewer, studio light | Aeon and Cybran units were near black: the studio colour decode left out the metal brightening of their shaders (Aeon `pow(albedo, 1 - metallic * 0.95)`, Cybran `albedo * 2.3` on metal) | fixed; Aeon silver as in game, Cybran stays dark (its albedo averages 0.02, the shape comes from reflections, which only the game shaders draw) |
| 7 | layout | Every tab with a second rail (Community Upload) | With the navigation rail pinned open it lay over the content, which kept only the collapsed rail's 52 px gutter, so the Prop/Skybox/Emitter/Texture rail was hidden under it | fixed; pinned, the rail pushes the content (`.workspace-body--pinned`) |
| 8 | performance | Emitter, Wreckage, Terrain Type: 3D placement | Every click and hover picked the terrain by raycasting the whole terrain mesh: about 1 s of main-thread work per placed point | fixed; a ray march over the heightfield with bisection, 0 ms of long tasks per click |
| 9 | performance | Props Library (also Skybox and Unit Library) | Opening it decoded every DDS preview at full size at once, 254 of them | fixed; previews load near the screen, at most three at a time, at 256 px: 22 of 254 at open. Two render passes of about 470 ms for the 368 cards remain |
| 10 | look | 3D Viewer, UEF ACU | The checker placeholder of the Shading pane was pushed onto the model in the first seconds, before its textures had loaded | fixed; only an edited material, and only once its textures are loaded, reaches the model |
| 11 | look | 3D Viewer | A black square behind the axis gizmo: its pass cleared the colour buffer | fixed; the gizmo draws with `autoClear` off |
| 12 | look | 3D views, sun shadows | Pixelated shadow edges at 1024 px with a single compare | fixed; 2048 px and a 6x6 weighted filter (25 bilinear taps) |
| 13 | layout | Community, Skybox upload | Its form row ran past the left column into the right one: grid tracks without `minmax(0, …)` grew with their content | fixed; `.ct-layout`, `.layout-z-grid` and the drop-zone grids |
| 14 | look | Biome Changer, Terrain200 maps | On helheim.v0004 Tropical changed almost nothing: the lower slot (a lava macro texture on that map) was reserved as map data, and the preset's Evergreen dirt matched the three dirt strata | fixed; a stock macro in the lower slot takes the preset's macro, Tropical uses the tropical folder's greens |
| 15 | function | Stars, exclusion zones | Zones kept stars out of the canvas square only: cluster stars scatter past ±spread, so a zone on the edge sent them just beyond it (a zone over the whole canvas still let all 3000 through). A drag past the left or top edge also made the zone wider than drawn | fixed; an edge on the canvas border runs on to infinity (shown as ∞), both drag corners are clamped. `t-stars-exclusion.js`: 0 of 2000 injected stars in the zone |

## End-to-end flows (e1–e15)

Run with `release-pass/run-e2e.sh`, every flow on fresh map copies. After the
fix for #3 every flow finishes with no console or main-log error. Checked by
hand from the results:

- Emitter, Props, Wreckages, Rock Erosion, TreeMap, Terrain Type: generate and
  write their files; Terrain Type rewrites terrainType.raw with the shares the
  confirm named.
- History: the generation is listed, its diff shows the added props1.lua, and
  "Restore previous state" removes it again.
- Stars on a v56 map refuses with the explanation to convert first; Skybox
  Generator injects. Intended.
- Wreckages stays "Not ready" without an emitter path, by design (e3 sets one).
- CLI unpack, Settings (backup count, autosave), Contributions open and work.

Not covered and left to the manual pass: Preview Image (needs the editor),
Custom Props generate, Texture Editor import of a real texture, MCP server
from an outside client.
