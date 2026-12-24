'use strict';
/**
 * preview.js — Map duplication and the adaptive map helper.
 *
 * Covers: mr-duplicate-map-version, make-map-adaptive.
 *
 * Exports:
 *   register(deps) — registers all IPC handlers in this module
 */

const path  = require('path');
const { pickScmap } = require('../domain/map-files');
const fs    = require('fs');
const { ipcMain } = require('electron');
const { duplicateMapVersion } = require('./map-resizer');
const { log } = require('../infra/logger');
const { readSettings, SCMAP_DIR } = require('./settings');
const scmapUtils = require('../infra/scmap-files');
const { withPathGuard: _withPathGuardBase } = require('../infra/security');
function withPathGuard(pathExtractor, handler) {
  return _withPathGuardBase(pathExtractor, handler, readSettings, log);
}

// ═══════════════════════════════════════════════════════════════════════════════
// IPC HANDLERS
// ═══════════════════════════════════════════════════════════════════════════════

// ── mr-duplicate-map-version ─────────────────────────────────────────────────
// Duplicates a map folder to the next available version number.
// e.g. Tartaron.v0006 → Tartaron.v0007 (skips existing versions)
//
// Args: { mapFolder }  — absolute path to the source map folder
// Returns: { success, newMapFolder, newVersionName } | { success: false, error }

ipcMain.handle('mr-duplicate-map-version', withPathGuard(
  ({ mapFolder }) => [mapFolder],
  async (event, { mapFolder }) => duplicateMapVersion(mapFolder),
));

// ── make-map-adaptive ─────────────────────────────────────────────────────────
// Renames a map folder and all its files/Lua references to include the
// "adaptive_" prefix required for FAF to recognise it as an Adaptive Map.
//
// e.g. tartaron.v0006 → adaptive_tartaron.v0006
//
// Args: { mapFolder }  — absolute path to the existing map folder
// Returns: { success, alreadyAdaptive?, newMapFolder, newFolderName,
//            renamedFiles, patchedFiles } | { success: false, error }

ipcMain.handle('make-map-adaptive', withPathGuard(({ mapFolder }) => [mapFolder], async (event, { mapFolder }) => {
  try {
    // ── 0. Validate input ────────────────────────────────────────────────────
    if (!mapFolder || !fs.existsSync(mapFolder)) {
      return { success: false, error: `Map folder not found: ${mapFolder}` };
    }

    const parent   = path.dirname(mapFolder);
    const basename = path.basename(mapFolder); // e.g. "tartaron.v0006"

    // ── 1. Parse folder name — old vault maps have no .vNNNN ("10 Seton") ────
    const [, rawMapName, versionSuffix = ''] = basename.match(/^(.+?)(\.v\d{4})?$/i);   // "tartaron", ".v0006"

    // ── 2. Already adaptive? Nothing to do ───────────────────────────────────
    if (rawMapName.toLowerCase().startsWith('adaptive_')) {
      log.info(`[make-map-adaptive] Already has adaptive_ prefix: ${basename}`);
      return { success: true, alreadyAdaptive: true, newMapFolder: mapFolder, renamedFiles: [], patchedFiles: [] };
    }

    const oldMapName    = rawMapName;                      // "tartaron"
    const newMapName    = 'adaptive_' + rawMapName;        // "adaptive_tartaron"
    const oldFolderName = basename;                        // "tartaron.v0006"
    const newFolderName = newMapName + versionSuffix;      // "adaptive_tartaron.v0006"
    const newMapFolder  = path.join(parent, newFolderName);

    log.info(`[make-map-adaptive] ${oldFolderName} → ${newFolderName}`);
    log.info(`[make-map-adaptive] map base: "${oldMapName}" → "${newMapName}"`);

    if (fs.existsSync(newMapFolder)) {
      return { success: false, error: `Target folder already exists: ${newMapFolder}` };
    }

    // Read the terrain before anything is renamed: its paths have to follow the
    // new name, and a damaged file cannot. A co-op placeholder has no paths.
    const scmapName = pickScmap(fs.readdirSync(mapFolder), mapFolder);
    if (scmapName) {
      const buf = fs.readFileSync(path.join(mapFolder, scmapName));
      if (!scmapUtils.describeNonMap(buf)) scmapUtils.readDatastream(buf);
    }

    // Escape for use in RegExp
    function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

    // Without a version the folder is called like the map, and only the path
    // pattern below can tell the two from ordinary text.
    const oldFolderRe = versionSuffix ? new RegExp(escRe(oldFolderName), 'gi') : /(?!)/g;

    // ── 3. Patch text content of every .lua file BEFORE renaming ─────────────
    const patchedFiles = [];

    // fileNameRe matches oldMapName when preceded by / ' " or whitespace,
    // but NOT when already preceded by 'adaptive_' (the new prefix) —
    // this prevents Step A's result from being double-prefixed by Step B.
    // We include 'adaptive_' as an optional negative lookahead via a two-pass
    // approach: capture 2 chars before the separator so we can inspect context.
    const fileNameRe = new RegExp('([/\'"\\s])(' + escRe(oldMapName) + ')', 'gi');

    function patchTextFile(full, lname) {
      let text   = fs.readFileSync(full, 'utf8');
      const orig = text;

      // Step A: replace folder-level references (includes version suffix)
      text = text.replace(oldFolderRe, newFolderName);

      // Step B: replace bare map-name prefixes after / or quote in paths.
      // After Step A, newMapName already appears wherever the old folder was.
      // To prevent double-prefixing ("adaptive_adaptive_Tartaron"), we temporarily
      // swap out all newMapName occurrences with a placeholder, run the replacement
      // on what remains (the truly un-prefixed oldMapName occurrences), then restore.
      const placeholder = '\x00ADAPTIVE_PLACEHOLDER\x00';
      const newNameRe   = new RegExp(escRe(newMapName), 'gi');
      text = text.replace(newNameRe, placeholder);
      text = text.replace(fileNameRe, (m, prefix, _name) => prefix + newMapName);
      // eslint-disable-next-line no-control-regex -- NUL delimits the placeholder, it never occurs in Lua
      text = text.replace(/\x00ADAPTIVE_PLACEHOLDER\x00/g, newMapName);

      // Step C: fix the display `name = "…"` field in _scenario.lua.
      // Result should be e.g. "Adaptive Tartaron" — capitalised, no underscore.
      // Always rewrite so that a previously partial patch ("adaptive_Tartaron")
      // also gets cleaned up.
      if (lname && lname.endsWith('_scenario.lua')) {
        text = text.replace(
          /(\bname\s*=\s*)(["'])([^"']+)\2/,
          (match, pre, q, displayName) => {
            const stripped = displayName
              .replace(/^adaptive[_\s]+/i, '') // remove any existing adaptive_ / "adaptive " prefix
              .replace(/_/g, ' ')              // replace remaining underscores with spaces
              .replace(/^\w/, c => c.toUpperCase()); // capitalise first letter
            return `${pre}${q}Adaptive ${stripped}${q}`;
          }
        );
        // Step D: ensure AdaptiveMap = true is present in ScenarioInfo
        if (!text.includes('AdaptiveMap')) {
          text = text.replace(
            /(map_version\s*=\s*\d+\s*,)/,
            '$1\n    AdaptiveMap = true,'
          );
        }
      }

      if (text !== orig) {
        fs.writeFileSync(full, text, 'utf8');
        patchedFiles.push(full);
        log.info(`[make-map-adaptive] patched: ${path.relative(mapFolder, full)}`);
      }
    }

    function patchAllFiles(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { patchAllFiles(full); continue; }
        const lname = entry.name.toLowerCase();
        // Patch .lua files everywhere in the map folder.
        // Also patch .bp files — these use Lua syntax and can contain map-specific
        // paths (e.g. RampTexture = '/maps/Tartaron.v0006/env/decals/...') that
        // cause missing-texture bugs if left unrenamed after an adaptive_ rename.
        if (lname.endsWith('.lua') || lname.endsWith('.bp')) {
          patchTextFile(full, lname);
        }
      }
    }

    patchAllFiles(mapFolder);
    log.info(`[make-map-adaptive] patched ${patchedFiles.length} file(s)`);

    // ── 3b. Patch path strings embedded in the .scmap binary ─────────────────
    // The .scmap format stores strings with a length-prefix (int32 LE).
    // A naive binary string-replace would leave the length-prefix pointing at the
    // old byte count, corrupting every offset that follows (ACCESS_VIOLATION on load).
    //
    // Correct approach: use scmapUtils to parse the binary into structured data,
    // do plain string replacements on the text fields inside that structure, then
    // serialise back to a valid .scmap with all length-prefixes recomputed.
    {
      const entries   = fs.readdirSync(mapFolder);
      const scmapFile = pickScmap(entries, mapFolder);
      if (scmapFile) {
        const scmapPath = path.join(mapFolder, scmapFile);
        try {
          // ── 1. Parse the binary into a JS data structure ──────────────────
          const rawBuf = fs.readFileSync(scmapPath);
          const data   = scmapUtils.readDatastream(rawBuf);

          // ── 2. Walk every string field and replace old name references ────
          let patchCount = 0;

          function patchString(s) {
            // Only paths into the maps folder: a map called "Sand" must not
            // rename the game's own /env/…/sand_albedo.dds.
            if (typeof s !== 'string' || !/^[\\/]?maps[\\/]/i.test(s)) return s;
            const before = s;
            let out = s.replace(oldFolderRe, newFolderName);
            out = out.replace(fileNameRe, (m, prefix, _name) => prefix + newMapName);
            if (out !== before) patchCount++;
            return out;
          }

          function walkAndPatch(obj) {
            if (obj === null || obj === undefined) return obj;
            if (typeof obj === 'string') return patchString(obj);
            if (Array.isArray(obj)) return obj.map(walkAndPatch);
            if (typeof obj === 'object') {
              for (const key of Object.keys(obj)) obj[key] = walkAndPatch(obj[key]);
              return obj;
            }
            return obj;
          }

          walkAndPatch(data);

          if (patchCount > 0) {
            // ── 3. Export patched data to a temp folder, then pack back ──────
            const tmpFolder = path.join(SCMAP_DIR, '__adaptive_patch_tmp__');
            if (fs.existsSync(tmpFolder)) {
              const rmRec = d => {
                for (const e of fs.readdirSync(d, { withFileTypes: true })) {
                  const f = path.join(d, e.name);
                  e.isDirectory() ? rmRec(f) : fs.unlinkSync(f);
                }
                fs.rmdirSync(d);
              };
              rmRec(tmpFolder);
            }
            fs.mkdirSync(tmpFolder, { recursive: true });
            scmapUtils.exportScmapData(data, tmpFolder, () => {});

            // ── 4. Serialise back — scmapUtils recomputes all length-prefixes
            const packedBuf = scmapUtils.writeDatastream(tmpFolder);
            fs.writeFileSync(scmapPath, packedBuf);

            try {
              const rmRec = d => {
                for (const e of fs.readdirSync(d, { withFileTypes: true })) {
                  const f = path.join(d, e.name);
                  e.isDirectory() ? rmRec(f) : fs.unlinkSync(f);
                }
                fs.rmdirSync(d);
              };
              rmRec(tmpFolder);
            } catch (_) { /* non-fatal */ }

            log.info(`[make-map-adaptive] patched .scmap via unpack/pack: ${patchCount} string(s) in ${scmapFile}`);
            patchedFiles.push(scmapPath);
          } else {
            log.debug(`[make-map-adaptive] .scmap: no path strings referencing ${oldFolderName} found`);
          }
        } catch (e) {
          log.warn(`[make-map-adaptive] .scmap structured patch failed (non-fatal): ${e.message}`);
        }
      }
    }

    // ── 4. Rename files inside the folder BEFORE renaming the folder ──────────
    const renamedFiles = [];

    function renameFilesInDir(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { renameFilesInDir(full); continue; }
        if (entry.name.toLowerCase().startsWith(oldMapName.toLowerCase())) {
          const newName = newMapName + entry.name.slice(oldMapName.length);
          const newFull = path.join(dir, newName);
          fs.renameSync(full, newFull);
          renamedFiles.push({ old: path.relative(mapFolder, full), new: path.relative(mapFolder, newFull) });
          log.info(`[make-map-adaptive] renamed file: ${entry.name} → ${newName}`);
        }
      }
    }

    renameFilesInDir(mapFolder);
    log.info(`[make-map-adaptive] renamed ${renamedFiles.length} file(s)`);

    // ── 5. Rename the map folder itself ──────────────────────────────────────
    // Windows can hold a transient handle on the directory (e.g. Explorer thumbnail
    // cache, recent file-reads) and return EPERM even when no file is explicitly open.
    // Retry up to 10x with 300 ms gaps before giving up.
    {
      let folderRenamed = false;
      let lastErr;
      for (let attempt = 0; attempt < 10; attempt++) {
        try {
          fs.renameSync(mapFolder, newMapFolder);
          folderRenamed = true;
          break;
        } catch (e) {
          lastErr = e;
          if ((e.code === 'EPERM' || e.code === 'EACCES') && attempt < 9) {
            log.warn(`[make-map-adaptive] folder rename attempt ${attempt + 1} failed (${e.code}), retrying in 300 ms...`);
            await new Promise(r => setTimeout(r, 300));
          } else {
            throw e;
          }
        }
      }
      if (!folderRenamed) throw lastErr;
    }
    log.info(`[make-map-adaptive] renamed folder: ${oldFolderName} → ${newFolderName}`);

    log.info(`[make-map-adaptive] Done → ${newMapFolder}`);
    return {
      success: true,
      alreadyAdaptive: false,
      newMapFolder,
      newFolderName,
      renamedFiles,
      patchedFiles: patchedFiles.map(f => {
        // After renaming, mapFolder no longer exists — use newMapFolder as base
        const base = fs.existsSync(newMapFolder) ? newMapFolder : mapFolder;
        return path.relative(base, f);
      }),
    };

  } catch (e) {
    log.error('[make-map-adaptive] failed:', e);
    return { success: false, error: e.message };
  }
}));

function register() {
  // handlers registered at module load time via ipcMain.handle above
}

module.exports = { register };
