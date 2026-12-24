# ForgeMapToolkit

A Windows desktop app for advanced *Supreme Commander: Forged Alliance* maps, made for
[FAF](https://www.faforever.com). It does not replace the FAF Map Editor: terrain and basic
texturing stay there. FMT covers what comes on top of it — skyboxes, emitters, large-scale
prop placement, biomes, and checks and conversions for whole maps.

## Download

1. Take the newest `ForgeMapToolkit-…-win-x64.zip` from the
   [releases](https://github.com/ForgeMapToolKit/ForgeMapToolkit/releases) and unpack it.
2. Start `ForgeMapToolkit.exe`. The app is not signed, so Windows SmartScreen may warn on
   the first start: *More info → Run anyway*. The `.sha256` file beside the zip lets you
   check the download.
3. In **System → Settings**, set the Forged Alliance install, the FAForever data folder
   (usually `C:\ProgramData\FAForever`) and your maps folder, then press *Scan Libraries*.

You need 64-bit Windows, Forged Alliance and FAF. The game's textures, props and units are
read from your own installation.

## What it does

| Group | Tools |
|---|---|
| **Emitter** | Emitter, Wreckages and Props: place emitters and wrecks. Terrain Type: paint terrain types from the texture masks |
| **Scenery** | TreeMap and Rock Erosion: spread props by masks. Custom Props: recolour and rescale stock props for one map |
| **Skybox** | Skybox Generator, Stars |
| **Textures** | Texture Editor (node graph), Wave Normals, 3D Viewer |
| **Map File** | SCMAP Tool: unpack, edit, repack. Adaptive Map Helper. Preview Image: the picture the lobby shows |
| **Transform** | Map Resizer, Map Rotator, Version Converter (53, 56, 60), Biome Changer |
| **Checks** | Symmetry Checker, Floating Trees |
| **System** | History, CLI Terminal, Settings |
| **Community** | Contributions: browse and share props, skyboxes, emitters and textures |

Most tabs show the map in 2D and in 3D, drawn with ports of the game's own shaders. Every
tab has its own help under **HELP** at the right edge.

FMT writes into your map folders. Let it create a new map version where a tab offers that,
or switch on *Settings → Backup* to keep a copy of every file it overwrites.

## Build it yourself

Node 22 or newer; pnpm comes from Corepack, npm is not supported.

```
corepack enable pnpm
pnpm install
pnpm run electron:dev     # Vite and Electron with hot reload
pnpm run dist             # the packaged app in release/win-unpacked
```

`pnpm run lint`, `pnpm run check:architecture` and `pnpm run lint:design` are the checks.
The documentation starts at [docs/README.md](docs/README.md).

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE): free to use, change and share for any
noncommercial purpose. Code taken or derived from other projects is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The shared assets live in
[ForgeMapToolkit-Assets](https://github.com/ForgeMapToolKit/ForgeMapToolkit-Assets) under
CC BY-NC 4.0.

A fan project, not affiliated with or endorsed by the owners of Supreme Commander.
