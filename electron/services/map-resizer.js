'use strict';
/**
 * map-resizer.js — Map scaling, Lua patching, economy data IPC handlers.
 *
 * Covers: mr-find-scmap, mr-scale-scmap, mr-scale-save-lua,
 *         mr-update-scenario-lua, mr-duplicate-map-version,
 *         read-economy-data, settings-pick-file.
 *
 * Exports (headless-nutzbar):
 *   findScmap(mapFolder)
 *   duplicateMapVersion(mapFolder)
 *   scaleScmap({ unpackFolder, fromSize, toSize, factor, scaleProps, scaleDecals, scaleTextures, scaleSkybox, scaleFog })
 *   scaleSaveLua({ mapFolder, factor, toSize, scaleMarkers, scaleAreas })
 *   updateScenarioLua({ mapFolder, width, height, factor })
 *
 *   register() — registriert alle IPC-Handler (nur im Electron-Kontext)
 */

const path  = require('path');
const { pickScmap } = require('../domain/map-files');
const fs    = require('fs');
const { log } = require('../infra/logger');
const { readSettings } = require('./settings');
const { repointMapFolder } = require('../infra/map-repoint');
const { backupMapLua } = require('./backup');
const scmapUtils = require('../domain/scmap');

// Electron-Deps nur laden wenn verfügbar
let _ipcMain = null;
let _dialog  = null;
try {
  const electron = require('electron');
  _ipcMain       = electron.ipcMain;
  _dialog        = electron.dialog;
} catch (_) {}

const { withPathGuard: _withPathGuardBase } = require('../infra/security');
function withPathGuard(pathExtractor, handler) {
  return _withPathGuardBase(pathExtractor, handler, readSettings, log);
}

// ═══════════════════════════════════════════════════════════════════════════
// KERN-FUNKTIONEN (headless-nutzbar, kein IPC/Electron)
// ═══════════════════════════════════════════════════════════════════════════

// ── describeScmapFile ────────────────────────────────────────────────────────
// Plain-language reason why `scmapPath` is not a map, or null when it is. Reads
// the header only — a real .scmap runs to hundreds of megabytes.
function describeScmapFile(scmapPath) {
  const head = Buffer.alloc(64);
  const fd   = fs.openSync(scmapPath, 'r');
  let bytes  = 0;
  try { bytes = fs.readSync(fd, head, 0, 64, 0); } finally { fs.closeSync(fd); }
  return scmapUtils.describeNonMap(head.subarray(0, bytes));
}

// ── findScmap ────────────────────────────────────────────────────────────────
async function findScmap(mapFolder) {
  if (!fs.existsSync(mapFolder)) {
    return { success: false, error: `Map folder not found: ${mapFolder}` };
  }
  const scmapFile = pickScmap(fs.readdirSync(mapFolder), mapFolder);
  if (!scmapFile) {
    return { success: false, error: `No .scmap found in: ${mapFolder}` };
  }
  const scmapPath = path.join(mapFolder, scmapFile);

  // A path that exists is not yet a map. FAF ships 18-byte placeholder .scmap
  // files for co-op missions whose real map data lives in the game archives, and
  // callers copy a whole map version on the strength of this result — so a non-map
  // has to fail here rather than three steps later.
  const notMap = describeScmapFile(scmapPath);
  if (notMap) {
    log.warn(`[mr] Unusable .scmap ${scmapPath}: ${notMap}`);
    // notMap distinguishes "this file is not a map" from "nothing is there", so a
    // caller can offer the co-op workspace path instead of just reporting a failure.
    return { success: false, error: notMap, notMap: true };
  }

  log.info(`[mr] Found .scmap: ${scmapPath}`);
  return { success: true, scmapPath };
}

// ── resolveScenarioScmap ─────────────────────────────────────────────────────
// A co-op mission owns its _save.lua and _script.lua but not its terrain: the
// ground it plays on is named by `map = '/maps/<folder>/<name>.scmap'` in its
// _scenario.lua and ships with the campaign, while the .scmap sitting in the
// mission folder is an 18-byte stub. This resolves that VFS path to a real file.
//
// The renderer never supplies the source path — it comes from the scenario file
// and the configured install root — so it is resolved here rather than crossing
// the IPC boundary, where it would have to be guarded against the caller.
function resolveScenarioScmap(mapFolder) {
  const entries  = fs.readdirSync(mapFolder);
  const scenario = entries.find(f => f.toLowerCase().endsWith('_scenario.lua'));
  if (!scenario) {
    return { error: 'No _scenario.lua in this folder, so nothing names the terrain it uses.' };
  }

  const lua = fs.readFileSync(path.join(mapFolder, scenario), 'utf8');
  const m   = lua.match(/\bmap\s*=\s*['"]([^'"]+\.scmap)['"]/i);
  if (!m) return { error: `No map = '…scmap' entry in ${scenario}.` };

  // "/maps/X1CA_001/X1CA_001.scmap" → "X1CA_001/X1CA_001.scmap"
  const vfs = m[1].replace(/\\/g, '/').replace(/^\/+/, '');
  const rel = vfs.replace(/^maps\//i, '');

  const st    = readSettings();
  const roots = [];
  if (st.mapsFolder) roots.push(st.mapsFolder);
  if (st.faInstallPath) {
    // faInstallPath is meant to be the installation root (terraintype.js joins
    // 'gamedata' onto it). A hand-edited settings.json often points at gamedata
    // itself, so its parent is tried too rather than failing on a stale setting.
    roots.push(path.join(st.faInstallPath, 'maps'));
    roots.push(path.join(path.dirname(st.faInstallPath), 'maps'));
  }

  for (const root of roots) {
    const candidate = path.join(root, rel);
    if (fs.existsSync(candidate)) return { scmapPath: candidate, vfsPath: '/' + vfs, scenarioFile: scenario };
  }
  return { error: `The terrain this mission uses (/${vfs}) is not under the maps folder or the ` +
                  `FA install. Check faInstallPath in Settings — it must be the installation ` +
                  `root, not its gamedata folder.` };
}

// ── copyMapFolder ────────────────────────────────────────────────────────────
// Recursive copy inside the maps tree, for callers that want a working copy at a
// name of their own choosing rather than at the next version number. Refuses to
// write into an existing folder: a workspace is created once, and a second run
// must not quietly eat the edits made in the first.
//
// A map folder names itself in its own Lua — `save`, `script` and the rest are
// absolute VFS paths carrying the folder name. Copied verbatim they would still
// address the *source* folder, so the copy would load the original's save.lua and
// every edit made here would be invisible. So they are repointed at the copy.
// `mr-duplicate-map-version` does the same thing for a version bump; this covers
// the case where the copy lands somewhere else instead.
async function copyMapFolder(srcFolder, destFolder) {
  try {
    if (!fs.existsSync(srcFolder)) return { success: false, error: `Map folder not found: ${srcFolder}` };
    if (fs.existsSync(destFolder)) return { success: false, error: `Already exists: ${destFolder}` };

    const copyDir = (src, dst) => {
      fs.mkdirSync(dst, { recursive: true });
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const a = path.join(src, entry.name);
        const b = path.join(dst, entry.name);
        if (entry.isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
      }
    };
    copyDir(srcFolder, destFolder);

    // "/maps/<source folder>/" → "/maps/<copy, relative to the maps root>/"
    const st      = readSettings();
    const srcBase = path.basename(srcFolder);
    let   rel     = null;
    if (st.mapsFolder) {
      const r = path.relative(st.mapsFolder, destFolder);
      if (r && !r.startsWith('..') && !path.isAbsolute(r)) rel = r;
    }
    const destVfs = '/maps/' + (rel ?? path.basename(destFolder)).replace(/\\/g, '/') + '/';
    const srcVfs  = new RegExp('/maps/' + srcBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/', 'gi');

    let patched = 0;
    const repoint = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { repoint(full); continue; }
        if (!entry.name.toLowerCase().endsWith('.lua')) continue;
        const text = fs.readFileSync(full, 'utf8');
        const next = text.replace(srcVfs, destVfs);
        if (next !== text) { fs.writeFileSync(full, next, 'utf8'); patched++; }
      }
    };
    repoint(destFolder);
    // Blueprints and the .scmap name the folder too.
    const rest = repointMapFolder(destFolder, srcBase, destVfs);
    patched += rest.text;

    log.info(`[mr] Copied ${srcFolder} → ${destFolder} (repointed ${patched} text file(s) and ${rest.scmap} .scmap at ${destVfs})`);
    return { success: true, destFolder, vfsDir: destVfs, luaPatched: patched };
  } catch (err) {
    log.error('[mr] copyMapFolder failed:', err);
    return { success: false, error: err.message };
  }
}

// ── refreshChecksums ─────────────────────────────────────────────────────────
// A map folder that ships a checksums.md5 carries a manifest of its own files.
// Editing the map leaves that manifest describing files that no longer exist in
// that form — after a rotation, three of Fort Clarke's fifteen entries no longer
// match. This rewrites it so the folder agrees with itself again.
//
// Only ever rewrites a manifest that is already there; a map without one does not
// get one, because its absence is part of how that map is shipped.
async function refreshChecksums(mapFolder) {
  try {
    const manifest = path.join(mapFolder, 'checksums.md5');
    if (!fs.existsSync(manifest)) return { success: true, skipped: true, entries: 0 };

    const crypto = require('crypto');
    const lines  = [];
    for (const name of fs.readdirSync(mapFolder).sort()) {
      if (name.toLowerCase() === 'checksums.md5') continue;
      const full = path.join(mapFolder, name);
      if (!fs.statSync(full).isFile()) continue;
      const hash = crypto.createHash('md5').update(fs.readFileSync(full)).digest('hex');
      lines.push(`${hash}  ${name}`);
    }
    fs.writeFileSync(manifest, lines.join('\r\n') + '\r\n', 'utf8');
    log.info(`[mr] checksums.md5 rewritten for ${mapFolder} (${lines.length} entries)`);
    return { success: true, skipped: false, entries: lines.length };
  } catch (err) {
    log.error('[mr] refreshChecksums failed:', err);
    return { success: false, error: err.message };
  }
}

// ── swapPlaceholderScmap ─────────────────────────────────────────────────────
// Makes a co-op mission folder editable, by replacing its placeholder .scmap
// with the campaign terrain its _scenario.lua points at, and then pointing that
// scenario at the copy it just made.
//
// Run this on a *copy*. It touches neither the original mission folder nor the
// campaign map — those keep every byte and every path they had.
//
// Inside the copy, one line does change: `map =`. It has to. Leaving it on
// /maps/X1CA_001/X1CA_001.scmap would mean the copy's own terrain is never the
// terrain the game loads, so editing it — rotating, resizing, repainting — would
// have no effect whatsoever. The copy exists to be worked on, and a mission that
// reads its terrain from somewhere else cannot be. Only that one assignment is
// rewritten; the `<LOC X1CA_002_description>` string keys elsewhere in a mission
// look like paths and are not, so nothing else is touched.
async function swapPlaceholderScmap(mapFolder) {
  try {
    if (!fs.existsSync(mapFolder)) return { success: false, error: `Map folder not found: ${mapFolder}` };

    const scmapFile = pickScmap(fs.readdirSync(mapFolder), mapFolder);
    if (!scmapFile) return { success: false, error: `No .scmap found in: ${mapFolder}` };
    const targetPath = path.join(mapFolder, scmapFile);

    // Only ever overwrite a placeholder. Running this on a map that has its own
    // terrain would destroy it, so a real header is a refusal, not a no-op.
    if (!describeScmapFile(targetPath)) {
      return { success: false, error: 'This map already has real terrain — there is no placeholder to replace.' };
    }

    const resolved = resolveScenarioScmap(mapFolder);
    if (resolved.error) return { success: false, error: resolved.error };

    const sourceNotMap = describeScmapFile(resolved.scmapPath);
    if (sourceNotMap) {
      return { success: false, error: `${resolved.vfsPath} is not a map either — ${sourceNotMap}` };
    }

    fs.copyFileSync(resolved.scmapPath, targetPath);
    const bytes = fs.statSync(targetPath).size;
    log.info(`[mr] Placeholder replaced: ${targetPath} ← ${resolved.scmapPath} (${bytes} bytes)`);

    // Point the scenario at the terrain now sitting in this folder. The VFS path
    // is the folder's position under the maps root, so a copy nested in
    // maps/coop/ addresses as /maps/coop/<name>/<file>.scmap.
    const st  = readSettings();
    let rel   = null;
    if (st.mapsFolder) {
      const r = path.relative(st.mapsFolder, mapFolder);
      if (r && !r.startsWith('..') && !path.isAbsolute(r)) rel = r;
    }
    const mapLine = '/maps/' + (rel ?? path.basename(mapFolder)).replace(/\\/g, '/') + '/' + scmapFile;

    const scenarioPath = path.join(mapFolder, resolved.scenarioFile);
    const lua     = fs.readFileSync(scenarioPath, 'utf8');
    const patched = lua.replace(/(\bmap\s*=\s*)(['"])[^'"]+\.scmap\2/i, `$1$2${mapLine}$2`);
    if (patched === lua) {
      return { success: false, error: `Could not rewrite the map = line in ${resolved.scenarioFile}. ` +
                                      `The terrain was copied in, but the mission would still load ` +
                                      `${resolved.vfsPath}, so editing it would have no effect.` };
    }
    fs.writeFileSync(scenarioPath, patched, 'utf8');
    log.info(`[mr] ${resolved.scenarioFile}: map = ${resolved.vfsPath} → ${mapLine}`);

    return { success: true, source: resolved.scmapPath, vfsPath: resolved.vfsPath, bytes, mapLine };
  } catch (err) {
    log.error('[mr] swapPlaceholderScmap failed:', err);
    return { success: false, error: err.message };
  }
}

// The map_version a folder's _scenario.lua states, 1 when it states none.
function scenarioMapVersion(mapFolder) {
  try {
    const file = fs.readdirSync(mapFolder).find((f) => /_scenario\.lua$/i.test(f));
    const m = file && /\bmap_version\s*=\s*(\d+)/.exec(fs.readFileSync(path.join(mapFolder, file), 'utf8'));
    return m ? Math.max(1, parseInt(m[1], 10)) : 1;
  } catch { return 1; }
}

// ── duplicateMapVersion ───────────────────────────────────────────────────────
// Findet die nächste freie vNNNN-Version und kopiert den Ordner.
async function duplicateMapVersion(mapFolder) {
  try {
    const parent  = path.dirname(mapFolder);
    if (!fs.existsSync(mapFolder)) return { success: false, error: `Map folder not found: ${mapFolder}` };
    const base    = path.basename(mapFolder);

    // Read the terrain before copying: every caller unpacks it next, and a
    // damaged file would leave a useless new version behind. A co-op
    // placeholder may be copied, the Map Rotator swaps its terrain in.
    const found = await findScmap(mapFolder);
    if (!found.success && !found.notMap) return found;
    if (found.success) scmapUtils.readDatastream(fs.readFileSync(found.scmapPath));

    // Versionsnummer aus Ordnername extrahieren: map.v0003 → 3. An old vault
    // map has none in its folder name ("10 Seton"): its next version gets
    // one, counted on from the scenario's map_version (1 when it has none).
    // Its files keep their names; only the folder part of the paths changes.
    const vMatch  = base.match(/\.v(\d{4})$/);
    const currentVersion = vMatch ? parseInt(vMatch[1], 10) : scenarioMapVersion(mapFolder);
    const named = (v) => (vMatch
      ? base.replace(/\.v\d{4}$/, `.v${String(v).padStart(4, '0')}`)
      : `${base}.v${String(v).padStart(4, '0')}`);

    // Nächste freie Version finden
    let nextVersion = currentVersion + 1;
    let newFolderName, newMapFolder;
    for (let attempts = 0; attempts < 100; attempts++) {
      newFolderName = named(nextVersion);
      newMapFolder  = path.join(parent, newFolderName);
      if (!fs.existsSync(newMapFolder)) break;
      nextVersion++;
    }

    if (fs.existsSync(newMapFolder)) {
      return { success: false, error: 'Could not find a free version slot (v0001–v9999 all taken)' };
    }

    // Ordner rekursiv kopieren
    const copyDir = (src, dst) => {
      fs.mkdirSync(dst, { recursive: true });
      for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const s = path.join(src, entry.name);
        const d = path.join(dst, entry.name);
        if (entry.isDirectory()) copyDir(s, d);
        else fs.copyFileSync(s, d);
      }
    };
    copyDir(mapFolder, newMapFolder);

    // As the editor's "Save as new version": map_version goes up and the Lua
    // names the new folder. repointMapFolder then does the same for the
    // blueprints and the .scmap, which the editor leaves alone.
    const tagRe = new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const patchLua = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { patchLua(full); continue; }
        const lower = entry.name.toLowerCase();
        if (!lower.endsWith('.lua')) continue;
        let text = fs.readFileSync(full, 'utf8');
        const before = text;
        // An unversioned folder's name is also its files' prefix
        // ("/maps/10 Seton/10 Seton_save.lua"): there only repointMapFolder
        // below changes the paths, folder part only.
        if (vMatch) text = text.replace(tagRe, newFolderName);
        if (lower.endsWith('_scenario.lua')) text = text.replace(/(\bmap_version\s*=\s*)(\d+)/, (m, pre) => `${pre}${nextVersion}`);
        if (text !== before) fs.writeFileSync(full, text, 'utf8');
      }
    };
    patchLua(newMapFolder);
    const repointed = repointMapFolder(newMapFolder, base, `/maps/${newFolderName}/`);

    log.info(`[mr] Duplicated ${base} → ${newFolderName}, map_version ${nextVersion}, repointed ${repointed.text} text file(s) and ${repointed.scmap} .scmap`);
    return { success: true, newMapFolder, newVersionName: newFolderName };
  } catch (err) {
    log.error('[mr] duplicateMapVersion failed:', err);
    return { success: false, error: err.message };
  }
}

// Why a map cannot take this size, or null. No shipped map has a side under 128.
const MIN_SIDE = 128;
function resizeError(width, height, toSize) {
  const factor = toSize / Math.max(width, height);
  if (Math.min(width, height) * factor >= MIN_SIDE) return null;
  return `At ${toSize} this ${width}×${height} map would be ${width * factor}×${height * factor}, and a side cannot be shorter than ${MIN_SIDE}. Nothing was changed.`;
}

// ── scaleScmap ───────────────────────────────────────────────────────────────
// fromSize and toSize are the longer side. The shorter one follows by the same
// factor, so a rectangular map keeps its proportions.
async function scaleScmap({ unpackFolder, fromSize, toSize, factor, scaleProps, scaleDecals, scaleTextures, scaleSkybox, scaleFog }) {
  try {
    log.info(`[mr] Scaling scmap data ×${factor} in ${unpackFolder}`);

    const dataLuaPath = path.join(unpackFolder, 'data.lua');
    if (!fs.existsSync(dataLuaPath)) throw new Error('data.lua not found in unpacked folder');

    const rawLua = fs.readFileSync(dataLuaPath, 'utf8');
    const data   = scmapUtils.parseLuaDataFile(rawLua);

    // ── Verify the source size before any of it is used as a buffer index ─────
    // `fromSize` and `factor` are computed in the renderer and arrive over IPC.
    // Every resample below turns `fromSize` into offsets into heightmap.raw and
    // the masks, so a wrong one does not merely produce a wrong map:
    //
    //   too large  → reads past the end of the buffer. A map whose save.lua drew
    //                RECTANGLE(0.5, 0.5, 1024.5, 1024.5) used to yield fromSize
    //                1025, and the heightmap pass died with "The value of
    //                'offset' is out of range … Received 2103300".
    //   zero       → srcW-1 is -1, so the nearest-neighbour copy asks for source
    //                offset -1: "The value of 'sourceStart' is out of range …
    //                Received -1". Any map with RECTANGLE(0,0,0,0) did this.
    //   too small  → no error at all. It resamples a corner of the map and writes
    //                it out as the whole thing, which is the worst of the three.
    //
    // The unpacked folder knows the real answer twice over — data.size came out of
    // the .scmap header, and heightmap.raw is (size+1)² shorts on disk — so the
    // claim is checked against the file rather than trusted.
    const declaredSize = luaObjToArray(data.size).map(Number);
    let srcW = declaredSize[0];
    let srcH = declaredSize[1];

    const hmPathCheck = path.join(unpackFolder, 'heightmap.raw');
    if (fs.existsSync(hmPathCheck)) {
      const samples  = fs.statSync(hmPathCheck).size / 2;
      const measured = Math.sqrt(samples) - 1;
      if ((srcW + 1) * (srcH + 1) !== samples && Number.isInteger(measured) && measured > 0) {
        if (srcW !== measured || srcH !== measured) {
          // A square heightmap outranks data.size: it is the buffer being indexed.
          if (srcW !== srcH) {
            log.warn(`[mr] data.lua says ${srcW}×${srcH} but heightmap.raw measures ${measured}²`);
          }
          srcW = srcH = measured;
        }
      }
    }

    if (!Number.isInteger(srcW) || srcW <= 0 || !Number.isInteger(srcH) || srcH <= 0) {
      throw new Error(
        `Could not determine the source size of this map: the unpacked data.lua reports ` +
        `${JSON.stringify(declaredSize)} and heightmap.raw does not settle it. Nothing was changed.`
      );
    }

    if (Math.max(srcW, srcH) !== fromSize) {
      throw new Error(
        `Source size mismatch: the resize was set up for a map of size ${fromSize}, but ` +
        `this .scmap is ${srcW}×${srcH}. Re-read the map info and try again — resizing on the ` +
        `wrong source size corrupts the terrain. Nothing was changed.`
      );
    }

    // factor is applied to props, decals, markers and heights in steps that run
    // outside this function, so a factor that disagrees with the sizes would scale
    // the terrain and its contents by different amounts.
    const expectedFactor = toSize / fromSize;
    if (!Number.isFinite(factor) || Math.abs(factor - expectedFactor) > 1e-9) {
      throw new Error(
        `Scale factor mismatch: ${fromSize} → ${toSize} is ×${expectedFactor}, but the resize ` +
        `was set up with ×${factor}. Nothing was changed.`
      );
    }

    const sizeError = resizeError(srcW, srcH, toSize);
    if (sizeError) throw new Error(sizeError);
    const dstW = srcW * factor, dstH = srcH * factor;

    log.info(`[mr] source verified: ${srcW}×${srcH} → ${dstW}×${dstH} (×${factor})`);

    data.size = [dstW, dstH];

    let propsScaled  = 0;
    let decalsScaled = 0;

    function luaObjToArray(val) {
      if (!val) return [];
      if (Array.isArray(val)) return val;
      if (typeof val === 'object') {
        const keys = Object.keys(val).map(Number).filter(n => Number.isInteger(n) && n >= 1);
        if (!keys.length) return [];
        return keys.sort((a, b) => a - b).map(k => val[k]);
      }
      return [];
    }

    function serializeLuaArray(arr) {
      return scmapUtils.luaSerialize(
        arr.reduce((obj, v, i) => { obj[i + 1] = v; return obj; }, {})
      );
    }

    // ── Props ─────────────────────────────────────────────────────────────────
    if (scaleProps) {
      const allFiles   = fs.readdirSync(unpackFolder);
      const propsFiles = allFiles.filter(f => f === 'props.lua' || /^props\d+\.lua$/.test(f));

      if (propsFiles.length === 0) {
        if (data.props) {
          const arr = luaObjToArray(data.props);
          for (const p of arr) {
            if (p.position) {
              p.position[1] = (p.position[1] || 0) * factor;
              p.position[2] = (p.position[2] || 0) * factor;
              p.position[3] = (p.position[3] || 0) * factor;
            }
            propsScaled++;
          }
          data.props = arr.reduce((obj, v, i) => { obj[i + 1] = v; return obj; }, {});
        }
      } else {
        for (const fname of propsFiles) {
          const fpath  = path.join(unpackFolder, fname);
          const parsed = scmapUtils.parseLuaDataFile(fs.readFileSync(fpath, 'utf8'));
          const arr    = luaObjToArray(parsed);
          for (const p of arr) {
            if (p.position) {
              p.position[1] = (p.position[1] || 0) * factor;
              p.position[2] = (p.position[2] || 0) * factor;
              p.position[3] = (p.position[3] || 0) * factor;
            }
            propsScaled++;
          }
          fs.writeFileSync(fpath, serializeLuaArray(arr), 'utf8');
          log.info(`[mr] ${fname}: ${arr.length} props scaled`);
        }
      }
    }

    // ── Prop script.lua coordinate patching ──────────────────────────────────
    {
      const settings   = readSettings();
      const mapsFolder = (settings.mapsFolder || '').replace(/\\/g, '/').replace(/\/$/, '');

      if (mapsFolder) {
        const allPropFiles = fs.readdirSync(unpackFolder)
          .filter(f => f === 'props.lua' || /^props\d+\.lua$/.test(f));

        const scriptsPatched = [];
        const scriptsSeen    = new Set();

        for (const fname of allPropFiles) {
          const fpath  = path.join(unpackFolder, fname);
          const parsed = scmapUtils.parseLuaDataFile(fs.readFileSync(fpath, 'utf8'));
          const arr    = luaObjToArray(parsed);

          for (const p of arr) {
            const propPath = p.path || '';
            if (!/_prop\.bp$/i.test(propPath)) continue;

            const scriptMapPath = propPath.replace(/_prop\.bp$/i, '_script.lua');
            const rel           = scriptMapPath.replace(/^\/maps\//i, '');
            const absScript     = path.join(mapsFolder, rel);

            if (scriptsSeen.has(absScript)) continue;
            scriptsSeen.add(absScript);
            if (!fs.existsSync(absScript)) continue;

            let src     = fs.readFileSync(absScript, 'utf8');
            let changed = false;

            src = src.replace(
              /(CreateUnitHPR\s*\([^,]+,[^,]+,\s*)([\d.eE+-]+)(\s*,\s*)([\d.eE+-]+)(\s*,\s*)([\d.eE+-]+)/g,
              (m, pre, x, s1, y, s2, z) => {
                changed = true;
                return `${pre}${(parseFloat(x) * factor).toFixed(5)}${s1}${(parseFloat(y) * factor).toFixed(5)}${s2}${(parseFloat(z) * factor).toFixed(5)}`;
              }
            );

            src = src.replace(
              /(CreatePropHPR\s*\([^,]+,\s*)([\d.eE+-]+)(\s*,\s*)([\d.eE+-]+)(\s*,\s*)([\d.eE+-]+)/g,
              (m, pre, x, s1, y, s2, z) => {
                changed = true;
                return `${pre}${(parseFloat(x) * factor).toFixed(5)}${s1}${(parseFloat(y) * factor).toFixed(5)}${s2}${(parseFloat(z) * factor).toFixed(5)}`;
              }
            );

            if (changed) {
              fs.writeFileSync(absScript, src, 'utf8');
              scriptsPatched.push(path.basename(absScript));
              log.info(`[mr] script.lua patched ×${factor}: ${absScript}`);
            }
          }
        }

        if (scriptsPatched.length > 0) {
          log.info(`[mr] ${scriptsPatched.length} _script.lua file(s) patched: ${scriptsPatched.join(', ')}`);
        }
      } else {
        log.warn('[mr] mapsFolder not set — skipping _script.lua coordinate patching');
      }
    }

    // ── Decals ────────────────────────────────────────────────────────────────
    if (scaleDecals) {
      const allFiles2   = fs.readdirSync(unpackFolder);
      const decalsFiles = allFiles2.filter(f => f === 'decals.lua' || /^decals\d+\.lua$/.test(f));

      if (decalsFiles.length === 0) {
        if (data.decals) {
          const arr = luaObjToArray(data.decals);
          for (const d of arr) {
            if (d.position) {
              d.position[1] = (d.position[1] || 0) * factor;
              d.position[2] = (d.position[2] || 0) * factor;
              d.position[3] = (d.position[3] || 0) * factor;
            }
            if (d.scale) {
              d.scale[1] = (d.scale[1] || 0) * factor;
              d.scale[3] = (d.scale[3] || 0) * factor;
            }
            decalsScaled++;
          }
          data.decals = arr.reduce((obj, v, i) => { obj[i + 1] = v; return obj; }, {});
        }
      } else {
        for (const fname of decalsFiles) {
          const fpath  = path.join(unpackFolder, fname);
          const parsed = scmapUtils.parseLuaDataFile(fs.readFileSync(fpath, 'utf8'));
          const arr    = luaObjToArray(parsed);
          for (const d of arr) {
            if (d.position) {
              d.position[1] = (d.position[1] || 0) * factor;
              d.position[2] = (d.position[2] || 0) * factor;
              d.position[3] = (d.position[3] || 0) * factor;
            }
            if (d.scale) {
              d.scale[1] = (d.scale[1] || 0) * factor;
              d.scale[3] = (d.scale[3] || 0) * factor;
            }
            decalsScaled++;
          }
          fs.writeFileSync(fpath, serializeLuaArray(arr), 'utf8');
          log.info(`[mr] ${fname}: ${arr.length} decals scaled`);
        }
      }
    }

    // ── Wave generators ───────────────────────────────────────────────────────
    // Scaled unconditionally, like the water elevation further down and unlike the
    // toggled layers: a wave generator is not decoration sitting on the map, it is
    // the water surface itself. Its y IS the elevation the water sits at, so when
    // the elevation is halved and the generator is not, every wave in the map stays
    // behind at the old sea level — half the old elevation above the new surface,
    // which in game reads as waves hanging in the air. x and z scale for the same
    // reason props do, and the velocity with them, so waves keep crossing the map at
    // the same relative speed instead of twice as fast.
    let wavesScaled = 0;
    {
      const scaleVec = (v) => {
        if (!v) return;
        v[1] = (v[1] || 0) * factor;
        v[2] = (v[2] || 0) * factor;
        v[3] = (v[3] || 0) * factor;
      };
      const scaleOne = (wg) => { scaleVec(wg.position); scaleVec(wg.velocity); wavesScaled++; };

      const waveFiles = fs.readdirSync(unpackFolder)
        .filter(f => /^waveGenerators\d*\.lua$/i.test(f));

      if (waveFiles.length) {
        for (const fname of waveFiles) {
          const fpath = path.join(unpackFolder, fname);
          const arr   = luaObjToArray(scmapUtils.parseLuaDataFile(fs.readFileSync(fpath, 'utf8')));
          arr.forEach(scaleOne);
          fs.writeFileSync(fpath, serializeLuaArray(arr), 'utf8');
          log.info(`[mr] ${fname}: ${arr.length} wave generators scaled`);
        }
      } else if (data.waveGenerators) {
        const arr = luaObjToArray(data.waveGenerators);
        arr.forEach(scaleOne);
        data.waveGenerators = arr.reduce((obj, v, i) => { obj[i + 1] = v; return obj; }, {});
        log.info(`[mr] data.lua: ${arr.length} wave generators scaled`);
      }
    }

    // ── Textures / Normals ────────────────────────────────────────────────────
    let texturesScaled = 0;
    let normalsScaled  = 0;
    if (scaleTextures) {
      const scaleBlock = (src, blockName) => {
        const blockRe = new RegExp(`(${blockName}\\s*=\\s*\\{)([\\s\\S]*?)(\\n    \\})`, 'g');
        return src.replace(blockRe, (full, open, inner, close) => {
          const scaled = inner.replace(
            /(\bscale\s*=\s*)([\d.eE+-]+)/g,
            (m, prefix, val) => {
              const n = parseFloat(val);
              if (isNaN(n) || n === 0) return m;
              if (blockName === 'normals') normalsScaled++;
              else texturesScaled++;
              return `${prefix}${parseFloat((n * factor).toPrecision(7))}`;
            }
          );
          return open + scaled + close;
        });
      };

      const baseLua = scmapUtils.luaSerialize(data);
      const patched = scaleBlock(scaleBlock(baseLua, 'normals'), 'textures');
      fs.writeFileSync(dataLuaPath, patched, 'utf8');
      log.info(`[mr] textures/normals scaled — normals: ${normalsScaled}, textures: ${texturesScaled}`);
    } else {
      fs.writeFileSync(dataLuaPath, scmapUtils.luaSerialize(data), 'utf8');
    }

    // ── Skybox ────────────────────────────────────────────────────────────────
    if (scaleSkybox && data.skyBox) {
      const sb = data.skyBox;
      sb.position = [dstW / 2, 0, dstH / 2];
      sb.scale    = toSize * 2.288245;

      if (sb.horizonHeight != null) sb.horizonHeight = parseFloat((sb.horizonHeight * factor).toFixed(4));
      if (sb.zenithHeight  != null) sb.zenithHeight  = parseFloat((sb.zenithHeight  * factor).toFixed(4));

      if (Array.isArray(sb.cirrusLayers)) {
        for (const cl of sb.cirrusLayers) {
          if (cl.frequency) {
            cl.frequency[0] = parseFloat((cl.frequency[0] / factor).toPrecision(5));
            cl.frequency[1] = parseFloat((cl.frequency[1] / factor).toPrecision(5));
          }
          if (cl.speed != null) cl.speed = parseFloat((cl.speed * factor).toPrecision(5));
        }
      } else if (sb.cirrusLayers && typeof sb.cirrusLayers === 'object') {
        for (const k of Object.keys(sb.cirrusLayers)) {
          const cl = sb.cirrusLayers[k];
          if (cl?.frequency) {
            cl.frequency[1] = parseFloat((cl.frequency[1] / factor).toPrecision(5));
            cl.frequency[2] = parseFloat((cl.frequency[2] / factor).toPrecision(5));
          }
          if (cl?.speed != null) cl.speed = parseFloat((cl.speed * factor).toPrecision(5));
        }
      }

      {
        let src = fs.readFileSync(dataLuaPath, 'utf8');

        src = src.replace(
          /(skyBox\s*=\s*\{[\s\S]*)\bposition\s*=\s*\{[^}]*\}([\s\S]*?\n\s*\},?\s*\n\s*skyCubePath)/,
          (m, before, after) => `${before}position = { ${dstW / 2}, 0, ${dstH / 2} }${after}`
        );
        src = src.replace(
          /(skyBox\s*=\s*\{[\s\S]*?\n)([ \t]*scale\s*=\s*)([\d.eE+-]+)(\s*,?\s*\n[\s\S]*?skyCubePath)/,
          (m, before, pre, _old, after) => `${before}${pre}${parseFloat((toSize * 2.288245).toFixed(4))}${after}`
        );
        if (sb.horizonHeight != null) {
          src = src.replace(
            /(\bhorizonHeight\s*=\s*)([\d.eE+-]+)/g,
            (m, pre, val) => `${pre}${parseFloat((parseFloat(val) * factor).toFixed(4))}`
          );
        }
        if (sb.zenithHeight != null) {
          src = src.replace(
            /(\bzenithHeight\s*=\s*)([\d.eE+-]+)/g,
            (m, pre, val) => `${pre}${parseFloat((parseFloat(val) * factor).toFixed(4))}`
          );
        }
        src = src.replace(
          /(\bfrequency\s*=\s*\{)\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*(\})/g,
          (m, open, f0, f1, close) =>
            `${open} ${parseFloat((parseFloat(f0) / factor).toPrecision(5))}, ${parseFloat((parseFloat(f1) / factor).toPrecision(5))} ${close}`
        );
        src = src.replace(
          /(\bspeed\s*=\s*)([\d.eE+-]+)/g,
          (m, pre, val) => `${pre}${parseFloat((parseFloat(val) * factor).toPrecision(5))}`
        );

        fs.writeFileSync(dataLuaPath, src, 'utf8');
      }

      log.info(`[mr] skyBox updated — position=[${sb.position}], scale=${sb.scale.toFixed(3)}`);
    }

    log.info(`[mr] data.lua updated — props: ${propsScaled}, decals: ${decalsScaled}`);

    // ── Bilinear resampler (pure JS) ──────────────────────────────────────────
    const resampleRaw = (buf, srcW, srcH, dstW, dstH, bytesPerPixel, nearest) => {
      const dst = Buffer.allocUnsafe(dstW * dstH * bytesPerPixel);
      for (let dy = 0; dy < dstH; dy++) {
        for (let dx = 0; dx < dstW; dx++) {
          const sx = dstW > 1 ? (dx / (dstW - 1)) * (srcW - 1) : 0;
          const sy = dstH > 1 ? (dy / (dstH - 1)) * (srcH - 1) : 0;
          const dstOff = (dy * dstW + dx) * bytesPerPixel;

          if (nearest) {
            const px     = Math.min(Math.round(sx), srcW - 1);
            const py     = Math.min(Math.round(sy), srcH - 1);
            const srcOff = (py * srcW + px) * bytesPerPixel;
            buf.copy(dst, dstOff, srcOff, srcOff + bytesPerPixel);
          } else if (bytesPerPixel === 2) {
            const x0 = Math.min(Math.floor(sx), srcW - 1);
            const y0 = Math.min(Math.floor(sy), srcH - 1);
            const x1 = Math.min(x0 + 1, srcW - 1);
            const y1 = Math.min(y0 + 1, srcH - 1);
            const fx = sx - x0, fy = sy - y0;
            const tl = buf.readUInt16LE((y0 * srcW + x0) * 2);
            const tr = buf.readUInt16LE((y0 * srcW + x1) * 2);
            const bl = buf.readUInt16LE((y1 * srcW + x0) * 2);
            const br = buf.readUInt16LE((y1 * srcW + x1) * 2);
            const v  = tl*(1-fx)*(1-fy) + tr*fx*(1-fy) + bl*(1-fx)*fy + br*fx*fy;
            dst.writeUInt16LE(Math.round(v), dstOff);
          } else {
            const x0 = Math.min(Math.floor(sx), srcW - 1);
            const y0 = Math.min(Math.floor(sy), srcH - 1);
            const x1 = Math.min(x0 + 1, srcW - 1);
            const y1 = Math.min(y0 + 1, srcH - 1);
            const fx = sx - x0, fy = sy - y0;
            for (let c = 0; c < bytesPerPixel; c++) {
              const tl = buf[(y0 * srcW + x0) * bytesPerPixel + c];
              const tr = buf[(y0 * srcW + x1) * bytesPerPixel + c];
              const bl = buf[(y1 * srcW + x0) * bytesPerPixel + c];
              const br = buf[(y1 * srcW + x1) * bytesPerPixel + c];
              dst[dstOff + c] = Math.round(tl*(1-fx)*(1-fy) + tr*fx*(1-fy) + bl*(1-fx)*fy + br*fx*fy);
            }
          }
        }
      }
      return dst;
    };

    // ── heightmap.raw ─────────────────────────────────────────────────────────
    const hmPath = path.join(unpackFolder, 'heightmap.raw');
    if (fs.existsSync(hmPath)) {
      const hmBuf = fs.readFileSync(hmPath);
      const dstCount = (dstW + 1) * (dstH + 1);
      const resampled = resampleRaw(hmBuf, srcW + 1, srcH + 1, dstW + 1, dstH + 1, 2, false);
      if (factor !== 1) {
        let clipped = 0;
        for (let i = 0; i < dstCount; i++) {
          const off    = i * 2;
          const scaled = resampled.readUInt16LE(off) * factor;
          if (scaled > 65535) clipped++;
          resampled.writeUInt16LE(Math.min(65535, Math.round(scaled)), off);
        }
        if (clipped > 0) log.warn(`[mr] heightmap: ${clipped} pixel(s) clamped to 65535`);
        else log.info(`[mr] heightmap height values scaled ×${factor} — no clipping`);
      }
      fs.writeFileSync(hmPath, resampled);
      log.info(`[mr] heightmap resampled: ${srcW + 1}×${srcH + 1} → ${dstW + 1}×${dstH + 1}`);
    } else {
      log.warn('[mr] heightmap.raw not found — skipping');
    }

    // ── uint8 Masks (halbe Auflösung) ─────────────────────────────────────────
    for (const name of ['waterFoamMask.raw', 'waterFlatness.raw', 'waterDepthBiasMask.raw']) {
      const p = path.join(unpackFolder, name);
      if (!fs.existsSync(p)) { log.warn(`[mr] ${name} not found — skipping`); continue; }
      const buf = fs.readFileSync(p);
      fs.writeFileSync(p, resampleRaw(buf, srcW / 2, srcH / 2, dstW / 2, dstH / 2, 1, false));
      log.info(`[mr] ${name} resampled: ${srcW / 2}×${srcH / 2} → ${dstW / 2}×${dstH / 2}`);
    }

    // ── terrainType.raw (nearest neighbour) ───────────────────────────────────
    const ttPath = path.join(unpackFolder, 'terrainType.raw');
    if (fs.existsSync(ttPath)) {
      const buf = fs.readFileSync(ttPath);
      fs.writeFileSync(ttPath, resampleRaw(buf, srcW, srcH, dstW, dstH, 1, true));
      log.info(`[mr] terrainType.raw resampled: ${srcW}×${srcH} → ${dstW}×${dstH}`);
    }

    // ── DDS-Files ─────────────────────────────────────────────────────────────
    // Maps store these at a quarter to four times their own size, so each one
    // grows from what it is: a fixed size would halve most normal maps.
    for (const name of ['textureMaskLow.dds', 'textureMaskHigh.dds', 'normalMap.dds', 'waterMap.dds']) {
      const ddsp = path.join(unpackFolder, name);
      if (!fs.existsSync(ddsp)) { log.debug(`[mr] ${name} not found — skipping`); continue; }

      const buf = fs.readFileSync(ddsp);
      if (buf.length < 128) { log.warn(`[mr] ${name} too small — skipping`); continue; }

      const actualH = buf.readUInt32LE(12);
      const actualW = buf.readUInt32LE(16);

      const scaled = (n) => Math.max(1, Math.round(n * factor));
      _ddsJsFallback(ddsp, buf, actualW, actualH, scaled(actualW), scaled(actualH), name, resampleRaw);
    }

    // ── Fog of War ────────────────────────────────────────────────────────────
    let fogScaled = false;
    if (scaleFog) {
      let src = fs.readFileSync(dataLuaPath, 'utf8');
      let changed = false;
      src = src.replace(/(\bfogStart\s*=\s*)([\d.eE+-]+)/g, (m, pre, val) => {
        changed = true;
        return `${pre}${parseFloat((parseFloat(val) * factor).toFixed(4))}`;
      });
      src = src.replace(/(\bfogEnd\s*=\s*)([\d.eE+-]+)/g, (m, pre, val) => {
        changed = true;
        return `${pre}${parseFloat((parseFloat(val) * factor).toFixed(4))}`;
      });
      if (changed) { fs.writeFileSync(dataLuaPath, src, 'utf8'); fogScaled = true; }
      log.info(`[mr] data.lua fog scaled ×${factor}`);
    }

    // ── Water elevation ───────────────────────────────────────────────────────
    let waterScaled = false;
    {
      let src = fs.readFileSync(dataLuaPath, 'utf8');
      let changed = false;
      for (const key of ['elevation', 'elevationAbyss', 'elevationDeep']) {
        const re = new RegExp(`(\\b${key}\\s*=\\s*)([\\d.eE+\\-]+)`, 'g');
        src = src.replace(re, (m, pre, val) => {
          changed = true;
          return `${pre}${parseFloat((parseFloat(val) * factor).toFixed(4))}`;
        });
      }
      if (changed) { fs.writeFileSync(dataLuaPath, src, 'utf8'); waterScaled = true; }
      log.info(`[mr] data.lua water elevation scaled ×${factor}`);
    }

    log.info('[mr] Scale-scmap complete');
    return { success: true, width: dstW, height: dstH, propsScaled, decalsScaled, normalsScaled, texturesScaled, fogScaled, waterScaled, wavesScaled };

  } catch (err) {
    log.error('[mr] scaleScmap failed:', err);
    return { success: false, error: err.message };
  }
}

// Box-filters RGBA8 down by two; odd sizes keep their last row/column.
function _halveRgba(src, w, h) {
  const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
  const out = Buffer.alloc(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const y0 = Math.min(h - 1, y * 2), y1 = Math.min(h - 1, y * 2 + 1);
    for (let x = 0; x < nw; x++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1);
      for (let c = 0; c < 4; c++) {
        out[(y * nw + x) * 4 + c] = (src[(y0 * w + x0) * 4 + c] + src[(y0 * w + x1) * 4 + c]
          + src[(y1 * w + x0) * 4 + c] + src[(y1 * w + x1) * 4 + c] + 2) >> 2;
      }
    }
  }
  return { width: nw, height: nh, data: out };
}

// DDS resampling for the scale step. (sharp used to be tried first, but
// libvips has no DDS loader, so this was always the path that ran.)
function _ddsJsFallback(ddsp, buf, actualW, actualH, dstW, dstH, name, resampleRaw) {
  try {
    const pixData = buf.slice(128);
    const totalPx = actualW * actualH;
    if (totalPx === 0) { log.warn(`[mr] ${name} zero pixels — skipping`); return; }
    const bpp = pixData.length / totalPx;
    const ch  = Math.round(bpp);
    // A fourCC means block-compressed: DXT5 is exactly one byte per pixel, so
    // the size test alone would take it for a one-channel raw image.
    const blockCompressed = buf.readUInt32LE(84) !== 0;
    if (blockCompressed || ch < 1 || ch > 4 || Math.abs(bpp - ch) > 0.01) {
      // Block-compressed (the normal map usually is DXT5) or carrying a mip
      // chain: decode level 0, resample it, and write it back in the same
      // family with a fresh mip chain. This used to patch only the header
      // dimensions, which left the pixels unreadable.
      const { decodeDDSToRGBA } = require('../domain/dds-decode');
      const { encodeDDS } = require('./dds');
      const img = decodeDDSToRGBA(buf);
      if (!img?.data) throw new Error('unsupported DDS format');
      const compressed = blockCompressed;
      const hadMips = (buf.readUInt32LE(8) & 0x20000) !== 0 && buf.readUInt32LE(28) > 1;
      const levels = [{ width: dstW, height: dstH, data: resampleRaw(img.data, img.width, img.height, dstW, dstH, 4, false) }];
      while (hadMips && (levels.at(-1).width > 1 || levels.at(-1).height > 1)) {
        const last = levels.at(-1);
        levels.push(_halveRgba(last.data, last.width, last.height));
      }
      fs.writeFileSync(ddsp, encodeDDS(levels, compressed ? 'DXT5' : 'RGBA'));
      log.info(`[mr] ${name} decoded + resampled: ${actualW}×${actualH} → ${dstW}×${dstH} (${compressed ? 'DXT5' : 'A8R8G8B8'}, ${levels.length} level(s))`);
    } else {
      const resampled = resampleRaw(pixData, actualW, actualH, dstW, dstH, ch, false);
      const newBuf    = Buffer.alloc(128 + resampled.length);
      buf.copy(newBuf, 0, 0, 128);
      newBuf.writeUInt32LE(dstH, 12); newBuf.writeUInt32LE(dstW, 16);
      resampled.copy(newBuf, 128);
      fs.writeFileSync(ddsp, newBuf);
      log.info(`[mr] ${name} JS-resampled: ${actualW}×${actualH} → ${dstW}×${dstH}`);
    }
  } catch (e) {
    log.warn(`[mr] ${name} JS resample failed (${e.message}) — skipping`);
  }
}

// ── scaleSaveLua ──────────────────────────────────────────────────────────────
async function scaleSaveLua({ mapFolder, factor, scaleMarkers, scaleAreas }) {
  try {
    const files    = fs.readdirSync(mapFolder);
    const saveName = files.find(f => f.toLowerCase().endsWith('_save.lua'));
    if (!saveName) throw new Error('_save.lua not found in map folder');

    const savePath = path.join(mapFolder, saveName);
    let   src      = fs.readFileSync(savePath, 'utf8');
    let   markersScaled = 0, areasScaled = 0, unitsScaled = 0;

    if (scaleMarkers) {
      src = src.replace(
        /\['position'\]\s*=\s*VECTOR3\(\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*\)/g,
        (match, x, y, z) => {
          markersScaled++;
          const snapToHalf = v => Math.floor(v) + 0.5;
          const nx = snapToHalf(parseFloat(x) * factor);
          const ny = parseFloat(y) * factor;
          const nz = snapToHalf(parseFloat(z) * factor);
          return `['position'] = VECTOR3( ${nx.toFixed(5)}, ${ny.toFixed(5)}, ${nz.toFixed(5)} )`;
        }
      );

      src = src.replace(
        /(\bPosition\s*=\s*\{\s*)([\d.eE+-]+)(\s*,\s*)([\d.eE+-]+)(\s*,\s*)([\d.eE+-]+)(\s*\})/g,
        (match, open, x, sep1, y, sep2, z, close) => {
          unitsScaled++;
          return `${open}${(parseFloat(x)*factor).toFixed(5)}${sep1}${(parseFloat(y)*factor).toFixed(5)}${sep2}${(parseFloat(z)*factor).toFixed(5)}${close}`;
        }
      );
    }

    if (scaleAreas) {
      src = src.replace(
        /RECTANGLE\(\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*,\s*([\d.eE+-]+)\s*\)/g,
        (match, x1, y1, x2, y2) => {
          areasScaled++;
          return `RECTANGLE( ${(parseFloat(x1)*factor).toFixed(2)}, ${(parseFloat(y1)*factor).toFixed(2)}, ${(parseFloat(x2)*factor).toFixed(2)}, ${(parseFloat(y2)*factor).toFixed(2)} )`;
        }
      );
    }

    fs.writeFileSync(savePath, src, 'utf8');
    log.info(`[mr] save.lua scaled — markers: ${markersScaled}, areas: ${areasScaled}, units: ${unitsScaled}`);
    return { success: true, markersScaled, areasScaled, unitsScaled };

  } catch (err) {
    log.error('[mr] scaleSaveLua failed:', err);
    return { success: false, error: err.message };
  }
}

// ── updateScenarioLua ─────────────────────────────────────────────────────────
async function updateScenarioLua({ mapFolder, width, height, factor }) {
  try {
    const files        = fs.readdirSync(mapFolder);
    const scenarioName = files.find(f => f.toLowerCase().endsWith('_scenario.lua'));
    if (!scenarioName) throw new Error('_scenario.lua not found in map folder');

    const scenarioPath = path.join(mapFolder, scenarioName);
    let src = fs.readFileSync(scenarioPath, 'utf8');

    src = src.replace(
      /size\s*=\s*\{\s*\d+\s*,\s*\d+\s*\}/,
      `size = { ${width}, ${height} }`
    );
    src = src.replace(
      /norushradius\s*=\s*([\d.eE+-]+)/g,
      (match, val) => `norushradius = ${Math.round(parseFloat(val) * factor * 100) / 100}`
    );

    fs.writeFileSync(scenarioPath, src, 'utf8');
    log.info(`[mr] scenario.lua updated — size: ${width}×${height}, factor: ${factor}`);
    return { success: true };

  } catch (err) {
    log.error('[mr] updateScenarioLua failed:', err);
    return { success: false, error: err.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// IPC HANDLER REGISTRATION (nur im Electron-Kontext)
// ═══════════════════════════════════════════════════════════════════════════

function register() {
  if (!_ipcMain) return;

  _ipcMain.handle('mr-find-scmap', withPathGuard(
    ({ mapFolder }) => [mapFolder],
    async (event, { mapFolder }) => findScmap(mapFolder)
  ));

  // 'mr-duplicate-map-version' is registered in preview.js, which calls
  // duplicateMapVersion() above. Registering it here too would throw
  // "Attempted to register a second handler" once both modules are required.

  _ipcMain.handle('mr-copy-map-folder', withPathGuard(
    ({ srcFolder, destFolder }) => [srcFolder, destFolder],
    async (event, { srcFolder, destFolder }) => copyMapFolder(srcFolder, destFolder)
  ));

  _ipcMain.handle('mr-refresh-checksums', withPathGuard(
    ({ mapFolder }) => [mapFolder],
    async (event, { mapFolder }) => refreshChecksums(mapFolder)
  ));

  _ipcMain.handle('mr-swap-placeholder-scmap', withPathGuard(
    ({ mapFolder }) => [mapFolder],
    async (event, { mapFolder }) => swapPlaceholderScmap(mapFolder)
  ));

  _ipcMain.handle('mr-scale-scmap', withPathGuard(
    ({ unpackFolder }) => [unpackFolder],
    async (event, args) => scaleScmap(args)
  ));

  _ipcMain.handle('mr-scale-save-lua', withPathGuard(
    ({ mapFolder }) => [mapFolder],
    async (event, args) => { backupMapLua(args?.mapFolder); return scaleSaveLua(args); }
  ));

  _ipcMain.handle('mr-update-scenario-lua', withPathGuard(
    ({ mapFolder }) => [mapFolder],
    async (event, args) => { backupMapLua(args?.mapFolder); return updateScenarioLua(args); }
  ));

  // 'settings-pick-file' is NOT registered here — settings.js already owns
  // this channel (it's a generic file-picker dialog, not map-resizer-specific).
}

module.exports = {
  register,
  // Headless-API
  findScmap,
  describeScmapFile,
  resolveScenarioScmap,
  copyMapFolder,
  refreshChecksums,
  swapPlaceholderScmap,
  duplicateMapVersion,
  resizeError,
  scaleScmap,
  scaleSaveLua,
  updateScenarioLua,
};
