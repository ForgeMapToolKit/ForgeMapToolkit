'use strict';
/**
 * floating-props.js — Floating Trees: find props whose geometry does not sit on
 * the ground it was placed on.
 *
 *   floatprops-scan   Reads a map folder's .scmap, resolves every distinct prop
 *                     blueprint to its LOD0 mesh, splits each mesh into the
 *                     objects it holds, and measures each object's base against
 *                     the terrain under *that object* — not under the prop.
 *   floatprops-relocate  Plans, without writing, the nearest spot where each
 *                     flagged prop would pass the same measurement.
 *   floatprops-apply  Writes such a plan into the .scmap, keeping the original
 *                     beside it as <name>.scmap.floatfix.bak.
 *   floatprops-undo   Puts that backup back.
 *
 * ── Why this is a real defect class ────────────────────────────────────────────
 *
 * The editor places a prop by snapping **one** point to the terrain: the prop's
 * origin. Verified on real maps — `P.y − terrain(P.xz)` over 12 597 props on
 * `dualgap_adaptive` has a median of 0.004 world units, so the stored Y *is* the
 * terrain height at the origin, to within rounding.
 *
 * A tree *group* is a single prop holding a dozen or more trees, and all of them
 * are authored on one flat local plane (median spread of per-tree `baseY` within
 * a group: 0.001 units). Snapping the origin therefore snaps the whole slab. On
 * flat ground that is invisible and correct. Over a cliff, a ramp or a crater
 * rim, the outer trees keep the origin's elevation while the ground beneath them
 * does not — and they hang in the air, or sink into the hill.
 *
 * ── What is measured ───────────────────────────────────────────────────────────
 *
 * For each object in each prop, the base footprint is transformed into world
 * space and the terrain is sampled under it:
 *
 *   trunkBase = P.y + baseY · uniformScale · propScale.y
 *   airGap    = trunkBase − min(terrain over the footprint)   → FLOATING
 *   sink      = max(terrain over the footprint) − P.y         → BURIED
 *   lift      = P.y − terrain(object centre)                  → the terrain effect alone
 *
 * `airGap` is what a player sees, and it has to include `baseY`: artists
 * routinely author a trunk reaching *below* the group plane so its roots stay
 * buried on uneven ground. `Dead01_Group2` sinks three of its twelve trunks by
 * up to 0.33 units this way, and ignoring that reported all twelve as defects on
 * a perfectly fine map. `sink` and `lift` deliberately drop `baseY` for the
 * mirror-image reason — how deep the artist buried a trunk is not the mapper's
 * problem, so measuring "buried" against the group plane keeps the artist's
 * intent out of the verdict.
 *
 * The footprint is sampled at its centre plus a ring, rather than at one point:
 * a trunk standing on a step shows air on its low side while its centre reads
 * clean.
 *
 * ── Split of responsibility ────────────────────────────────────────────────────
 *
 * This module is geometry and I/O; it never decides what counts as too much.
 * Tolerance lives renderer-side (`Shared/MapLogic/floatingPropsLogic.js`) so the
 * slider re-judges a scanned map without touching disk. To keep that possible
 * without shipping 100 000 object records, only objects at or above `floor` are
 * returned — the renderer clamps its tolerance to `floor` so a count can never
 * silently miss an object that was filtered out here.
 *
 * ── One known indeterminacy ────────────────────────────────────────────────────
 *
 * Whether .scm local X/Z map onto world X/Z unmirrored is not provable from the
 * data: all four mirror variants score within 2 % of each other on mean |gap|
 * across three maps, because the residual is dominated by terrain roughness. The
 * plain reading (the rotation vectors are the basis' columns) is used, which is
 * the mathematically natural one and the one that makes a group's centre object
 * read ≈ 0.00. A mirror would reshuffle which object in a group is named, never
 * whether the prop has a problem.
 *
 * Exports: register() — no-op; the handler registers at module load.
 */

const path = require('path');
const { pickScmap } = require('../domain/map-files');
const fs   = require('fs');
const { execFile } = require('child_process');
const { ipcMain } = require('electron');
const { log } = require('../infra/logger');
const { readSettings } = require('./settings');
const { withPathGuard: _withPathGuardBase } = require('../infra/security');
const { resolveGameFile } = require('./gamefiles');
const { boneClusters, parseBlueprint } = require('./mesh');
const { parseSaveLua, extractMarkers, extractPlayable } = require('./symmetry');
const scmapUtils = require('../domain/scmap');

function withPathGuard(pathExtractor, handler) {
  return _withPathGuardBase(pathExtractor, handler, readSettings, log);
}

// Props live in env.scd; naming it first turns a scan of every archive into one
// hit. A hint, never a filter — see gamefiles.js.
const PROP_ARCHIVES = ['env.'];

// Ring samples around a footprint centre. Six is enough to catch a step under a
// trunk and keeps a 100 k-object map at well under a second.
const RING_SAMPLES = 6;

// A footprint smaller than this reads as a point sample; below it the ring would
// sit inside one heightmap texel and measure nothing.
const MIN_FOOTPRINT = 0.15;

// Hard cap on returned prop records, so a wrecked map cannot produce a payload
// that stalls the renderer. Never silent — the response says how many were cut.
const MAX_PROPS = 4000;

/**
 * Bilinear world-height sampler over a .scmap heightmap.
 *
 * One heightmap texel = one world unit, grid anchored at the world origin — the
 * same convention `Shared/MapLogic/terrainSampler.js` documents renderer-side
 * and `map-resizer.js` relies on when resampling `heightmap.raw`.
 */
function createSampler(data) {
  const [sizeX, sizeZ] = data.size;
  const w = sizeX + 1;
  const scale = data.heightmapScale;
  const raw = data.heightmap.data;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const at = (gx, gz) => view.getUint16((gz * w + gx) * 2, true);

  return (worldX, worldZ) => {
    const fx = Math.min(Math.max(worldX, 0), sizeX);
    const fz = Math.min(Math.max(worldZ, 0), sizeZ);
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const x1 = Math.min(x0 + 1, sizeX), z1 = Math.min(z0 + 1, sizeZ);
    const tx = fx - x0, tz = fz - z0;
    return (
      at(x0, z0) * (1 - tx) * (1 - tz) + at(x1, z0) * tx * (1 - tz) +
      at(x0, z1) * (1 - tx) * tz       + at(x1, z1) * tx * tz
    ) * scale;
  };
}

/** Where one object of a prop stands, in world X/Z, and how wide its base is. */
function footprintOf(c, s, prop, px, pz) {
  const rx = prop.rotationX, rz = prop.rotationZ, ps = prop.scale;
  const lx = c.x * s * ps[0];
  const lz = c.z * s * ps[2];
  return {
    wx: px + rx[0] * lx + rz[0] * lz,
    wz: pz + rx[2] * lx + rz[2] * lz,
    r: Math.max(c.radius * s * Math.max(ps[0], ps[2]), MIN_FOOTPRINT),
  };
}

/**
 * One object of one prop, measured against the terrain under it — the single
 * definition of "floating" and "buried" that both the scan and the relocation
 * search use, so a prop the search calls grounded is one the scan agrees with.
 *
 * `px/py/pz` is the prop origin to measure at; the rotation and scale are the
 * prop's own. Local base centroid → world: the three rotation vectors are the
 * basis' columns, so a local offset is their weighted sum.
 */
function measureObject(c, s, prop, px, py, pz, height) {
  const { wx, wz, r } = footprintOf(c, s, prop, px, pz);
  const centre = height(wx, wz);
  let tMin = centre, tMax = centre;
  for (let k = 0; k < RING_SAMPLES; k++) {
    const a = (k / RING_SAMPLES) * Math.PI * 2;
    const t = height(wx + Math.cos(a) * r, wz + Math.sin(a) * r);
    if (t < tMin) tMin = t;
    if (t > tMax) tMax = t;
  }

  const trunkBase = py + c.baseY * s * prop.scale[1];
  return { wx, wz, r, centre, airGap: trunkBase - tMin, sink: tMax - py };
}

/**
 * Resolve one prop blueprint to the geometry the scan needs.
 * Cached per scan: a map references 7–80 distinct blueprints for thousands of
 * placements, so the .scd reads happen once each.
 */
async function resolveModel(bpPath, settings, mapName) {
  const bpBuf = await resolveGameFile(bpPath, settings, mapName, { prefer: PROP_ARCHIVES });
  if (!bpBuf) return { error: 'blueprint not found' };

  const bp = parseBlueprint(bpBuf.toString('utf8'), bpPath);
  const meshPath = bp.lods[0]?.meshPath;
  if (!meshPath) return { error: 'blueprint declares no LODs' };

  const meshBuf = await resolveGameFile(meshPath, settings, mapName, { prefer: PROP_ARCHIVES });
  if (!meshBuf) return { error: `mesh not found: ${meshPath}` };

  let split;
  try {
    split = boneClusters(meshBuf);
  } catch (err) {
    return { error: `mesh unreadable: ${err.message}` };
  }

  return {
    name: bp.name,
    meshPath,
    // A missing UniformScale means 1 in the engine. No vanilla prop omits it,
    // and a custom prop that does is almost certainly authored at world scale.
    uniformScale: bp.uniformScale ?? 1,
    clusters: split.clusters,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// floatprops-scan
// ═══════════════════════════════════════════════════════════════════════════
ipcMain.handle('floatprops-scan', withPathGuard(
  ({ mapFolderPath }) => [mapFolderPath],
  async (event, { mapFolderPath, floor = 0.2 } = {}) => {
    try {
      let entries;
      try { entries = fs.readdirSync(mapFolderPath); }
      catch (_) { return { success: false, error: `Map folder not found: ${mapFolderPath}` }; }

      const scmapName = pickScmap(entries, mapFolderPath);
      if (!scmapName) return { success: false, error: `No .scmap in ${mapFolderPath}` };

      const data = scmapUtils.readDatastream(fs.readFileSync(path.join(mapFolderPath, scmapName)));
      if (!data.heightmap?.data) return { success: false, error: 'the .scmap carries no heightmap' };

      const settings = readSettings();
      const mapName  = path.basename(mapFolderPath);
      const height   = createSampler(data);
      const water    = data.waterSettings?.waterPresent ? data.waterSettings.elevation : null;
      const cut      = Math.max(Number(floor) || 0, 0.01);

      const models = new Map();   // lowercased bp path -> resolved model | { error }
      const props  = [];
      let objectTotal = 0, truncated = 0;

      for (let i = 0; i < data.props.length; i++) {
        const prop = data.props[i];
        const bpPath = String(prop.path || '');
        if (!bpPath) continue;

        const key = bpPath.toLowerCase();
        let model = models.get(key);
        if (!model) {
          model = await resolveModel(bpPath, settings, mapName);
          model.path = bpPath;
          model.count = 0;
          models.set(key, model);
        }
        model.count++;
        if (model.error) continue;

        const [px, py, pz] = prop.position;
        const rx = prop.rotationX;
        const ps = prop.scale;
        const s  = model.uniformScale;

        const offenders = [];
        for (const c of model.clusters) {
          objectTotal++;

          const m = measureObject(c, s, prop, px, py, pz, height);
          if (m.airGap < cut && m.sink < cut) continue;

          offenders.push({
            name: c.name,
            x: m.wx, z: m.wz,
            dist: Math.hypot(m.wx - px, m.wz - pz),
            airGap: m.airGap, sink: m.sink,
            lift: py - m.centre,
            radius: m.r,
            height: c.height * s * ps[1],
            underwater: water != null && m.centre < water,
          });
        }

        if (!offenders.length) continue;
        if (props.length >= MAX_PROPS) { truncated++; continue; }

        offenders.sort((a, b) => b.airGap - a.airGap);
        props.push({
          index: i,
          path: bpPath,
          name: model.name,
          position: [px, py, pz],
          heading: Math.atan2(rx[2], rx[0]) * (180 / Math.PI),
          objectCount: model.clusters.length,
          anchorOffset: py - height(px, pz),
          objects: offenders,
        });
      }

      const modelList = [...models.values()].map(m => ({
        path: m.path,
        name: m.name ?? null,
        count: m.count,
        objectCount: m.clusters?.length ?? 0,
        uniformScale: m.uniformScale ?? null,
        meshPath: m.meshPath ?? null,
        error: m.error ?? null,
      })).sort((a, b) => b.count - a.count);

      const unresolved = modelList.filter(m => m.error);
      log.info(`[floatprops] ${scmapName} — ${data.props.length} props, ${objectTotal} objects, ` +
               `${props.length} flagged at floor ${cut}${truncated ? `, ${truncated} cut` : ''}` +
               `${unresolved.length ? `, ${unresolved.length} blueprint(s) unresolved` : ''}`);

      return {
        success: true,
        scmapName,
        version: data.version,
        size: data.size,
        heightmapScale: data.heightmapScale,
        water: { present: !!data.waterSettings?.waterPresent, elevation: water },
        propTotal: data.props.length,
        objectTotal,
        floor: cut,
        models: modelList,
        props,
        truncated,
      };
    } catch (err) {
      log.error('[floatprops] floatprops-scan failed:', err);
      return { success: false, error: err.message };
    }
  },
));

// ═══════════════════════════════════════════════════════════════════════════
// floatprops-relocate · floatprops-apply · floatprops-undo
// ═══════════════════════════════════════════════════════════════════════════
//
// The one place this tab writes to a map, split so nothing reaches the .scmap
// unasked:
//
//   floatprops-relocate  read-only: plans a new spot for each flagged prop
//   floatprops-apply     writes that plan into the .scmap, original kept as .bak
//   floatprops-undo      puts the .bak back
//
// A prop is moved, never reshaped. Rotation and scale stay; X/Z go to the
// nearest spot that passes the verdict's own test, and Y becomes the terrain
// height there, which is the snap the editor would have made. That snap also
// zeroes the origin offset, so a prop flagged for anchor drift alone is fixed
// by the very first candidate: its own spot, re-dropped.

// How far a prop may travel. Past this it is no longer "the same tree, a little
// further over" but a different placement, and that is the mapper's call.
const RELOCATE_MAX_DIST = 32;

// Ring spacing of the search, in world units. Half a texel: the sampler is
// bilinear, so a finer step finds spots a whole-texel grid steps over.
const RELOCATE_STEP = 0.5;

// Footprint assumed for a prop whose blueprint could not be read. It still
// stands somewhere, and nothing should be moved onto it.
const UNMEASURED_FOOTPRINT = 0.5;

// Ground a marker keeps clear, in world units from the marker to a trunk's
// edge. A resource marker needs room for its extractor; a spawn needs room for
// the ACU that walks out onto it.
const MARKER_CLEARANCE = { 'Mass': 1.5, 'Hydrocarbon': 2.5, 'Blank Marker': 4 };

// The FAF map editor keeps the whole map in memory, so a write made while it is
// open is undone by its next save. Only the process can be checked, not which
// map it holds, so any running editor refuses the write.
const MAP_EDITOR_EXE = 'FAForeverMapEditor.exe';

const BACKUP_RE = /\.floatfix(\.\d+)?\.bak$/i;

// Candidate offsets, nearest first: the prop's own spot, then rings of
// RELOCATE_STEP spacing. Built once; every prop walks the same list.
const RELOCATE_OFFSETS = (() => {
  const out = [[0, 0, 0]];
  const rings = Math.round(RELOCATE_MAX_DIST / RELOCATE_STEP);
  for (let i = 1; i <= rings; i++) {
    const d = i * RELOCATE_STEP;
    const n = Math.max(6, Math.round((2 * Math.PI * d) / RELOCATE_STEP));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      out.push([Math.cos(a) * d, Math.sin(a) * d, d]);
    }
  }
  return out;
})();

function readMap(mapFolderPath) {
  let entries;
  try { entries = fs.readdirSync(mapFolderPath); }
  catch (_) { return { error: `Map folder not found: ${mapFolderPath}` }; }

  const scmapName = pickScmap(entries, mapFolderPath);
  if (!scmapName) return { error: `No .scmap in ${mapFolderPath}` };

  const scmapPath = path.join(mapFolderPath, scmapName);
  const buf  = fs.readFileSync(scmapPath);
  const data = scmapUtils.readDatastream(buf);
  if (!data.heightmap?.data) return { error: 'the .scmap carries no heightmap' };

  const saveName = entries.find(f => f.toLowerCase().endsWith('_save.lua')) || null;
  return { scmapName, scmapPath, saveName, buf, data };
}

/** One resolved model per placement, aligned with `props`; null where unreadable. */
async function loadModels(props, settings, mapName) {
  const cache = new Map();
  const out = new Array(props.length).fill(null);
  for (let i = 0; i < props.length; i++) {
    const bpPath = String(props[i].path || '');
    if (!bpPath) continue;
    const key = bpPath.toLowerCase();
    if (!cache.has(key)) cache.set(key, await resolveModel(bpPath, settings, mapName));
    const model = cache.get(key);
    if (!model.error) out[i] = model;
  }
  return out;
}

/**
 * Every trunk on the map as a circle, bucketed so "is this spot taken" asks a
 * few cells instead of every prop. Owners are prop indices, so a prop never
 * blocks itself and can be lifted out and set down again when it moves.
 */
function createFootprintGrid(cell = 2) {
  const cells = new Map();
  const byOwner = new Map();
  let maxR = 0;
  // Numeric keys: this sits in the innermost loop of the search.
  const keyOf = (cx, cz) => (cx + 8192) * 32768 + (cz + 8192);

  return {
    add(owner, x, z, r) {
      const key = keyOf(Math.floor(x / cell), Math.floor(z / cell));
      const e = { owner, x, z, r, key };
      let bucket = cells.get(key);
      if (!bucket) { bucket = []; cells.set(key, bucket); }
      bucket.push(e);
      let own = byOwner.get(owner);
      if (!own) { own = []; byOwner.set(owner, own); }
      own.push(e);
      if (r > maxR) maxR = r;
    },
    removeOwner(owner) {
      for (const e of byOwner.get(owner) || []) {
        const bucket = cells.get(e.key);
        const at = bucket ? bucket.indexOf(e) : -1;
        if (at >= 0) bucket.splice(at, 1);
      }
      byOwner.delete(owner);
    },
    taken(x, z, r, owner) {
      const reach = r + maxR;
      const cx0 = Math.floor((x - reach) / cell), cx1 = Math.floor((x + reach) / cell);
      const cz0 = Math.floor((z - reach) / cell), cz1 = Math.floor((z + reach) / cell);
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const bucket = cells.get(keyOf(cx, cz));
          if (!bucket) continue;
          for (const e of bucket) {
            if (e.owner !== owner && Math.hypot(e.x - x, e.z - z) < e.r + r) return true;
          }
        }
      }
      return false;
    },
  };
}

function addFootprints(grid, index, prop, model, at) {
  if (!model) { grid.add(index, at[0], at[2], UNMEASURED_FOOTPRINT); return; }
  for (const c of model.clusters) {
    const f = footprintOf(c, model.uniformScale, prop, at[0], at[2]);
    grid.add(index, f.wx, f.wz, f.r);
  }
}

/**
 * The playable rectangle and the markers that keep ground clear, from
 * _save.lua. Best effort: a map without one, or with one this parser cannot
 * read, is searched over the whole terrain with no markers, and says so.
 */
function readSiteLimits(mapFolderPath, saveName, data) {
  const whole = { x1: 0, z1: 0, x2: data.size[0], z2: data.size[1] };
  if (!saveName) return { bounds: whole, blockers: [], saveError: 'No _save.lua, so markers were not kept clear' };
  try {
    const parsed   = parseSaveLua(fs.readFileSync(path.join(mapFolderPath, saveName), 'utf8'));
    const scenario = parsed.Scenario || parsed;
    const rect     = extractPlayable(scenario);
    const blockers = extractMarkers(scenario)
      .filter(m => MARKER_CLEARANCE[m.type] != null)
      .map(m => ({ x: m.position[0], z: m.position[2], clear: MARKER_CLEARANCE[m.type] }));
    return {
      bounds: rect ? { x1: rect.x1, z1: rect.y1, x2: rect.x2, z2: rect.y2 } : whole,
      blockers,
      saveError: null,
    };
  } catch (err) {
    return { bounds: whole, blockers: [],
             saveError: `${saveName} unreadable (${err.message}), so markers were not kept clear` };
  }
}

/**
 * Would this prop, set down at (x, z) and snapped to the terrain, be clean?
 *
 * The ground test is the verdict's (`judgeFloatingProps`): an object fails at
 * `airGap >= tol` or `sink >= tol`. Water is refused outright rather than
 * excused the way the verdict's underwater toggle excuses it, so every object
 * the test sees is one the verdict counts, whichever way that toggle is set.
 */
function spotIsClean(index, prop, model, x, z, height, tol, site) {
  const y = height(x, z);
  const s = model.uniformScale;
  const { bounds, blockers, grid, water } = site;
  for (const c of model.clusters) {
    const m = measureObject(c, s, prop, x, y, z, height);
    if (m.airGap >= tol || m.sink >= tol) return false;
    if (m.wx - m.r < bounds.x1 || m.wx + m.r > bounds.x2 ||
        m.wz - m.r < bounds.z1 || m.wz + m.r > bounds.z2) return false;
    if (water != null && m.centre < water) return false;
    for (const b of blockers) {
      if (Math.hypot(b.x - m.wx, b.z - m.wz) < b.clear + m.r) return false;
    }
    if (grid.taken(m.wx, m.wz, m.r, index)) return false;
  }
  return true;
}

function mapEditorRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', `IMAGENAME eq ${MAP_EDITOR_EXE}`, '/NH', '/FO', 'CSV'],
      { windowsHide: true },
      // An unanswered tasklist proves nothing either way, so it does not block.
      (err, stdout) => resolve(!err && String(stdout).toLowerCase().includes(MAP_EDITOR_EXE.toLowerCase())));
  });
}

const EDITOR_OPEN_MESSAGE =
  'The FAF Map Editor is running. Close it first: it holds the map in memory, ' +
  'and its next save would put every prop back where it was.';

/**
 * Byte offset of every prop's position in the file.
 *
 * Props are the last section of an .scmap, so the section starts exactly its
 * own length before the end of the file. That is verified record by record
 * (the count, every path, every position), and anything that does not line up
 * returns null, so a layout this reader does not expect is never patched.
 */
function propPositionOffsets(buf, props) {
  let len = 4;
  for (const p of props) len += Buffer.byteLength(p.path || '', 'latin1') + 1 + 60;
  let off = buf.length - len;
  if (off < 0 || buf.readInt32LE(off) !== props.length) return null;
  off += 4;

  const offsets = new Array(props.length);
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const name = Buffer.from(p.path || '', 'latin1');
    if (!buf.subarray(off, off + name.length).equals(name) || buf[off + name.length] !== 0) return null;
    off += name.length + 1;
    for (let k = 0; k < 3; k++) {
      if (buf.readFloatLE(off + k * 4) !== p.position[k]) return null;
    }
    offsets[i] = off;
    off += 60;
  }
  return off === buf.length ? offsets : null;
}

// "Cracked_Basin.scmap" → "Cracked_Basin.scmap.floatfix.bak", numbered if one is
// already there: a second run must not eat the copy the first one made.
function backupPathFor(scmapPath) {
  const base = `${scmapPath}.floatfix.bak`;
  if (!fs.existsSync(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const numbered = `${scmapPath}.floatfix.${i}.bak`;
    if (!fs.existsSync(numbered)) return numbered;
  }
  throw new Error(`Cannot make a backup beside ${path.basename(scmapPath)}: 999 already exist.`);
}

// Written beside the target and renamed over it, so a failed write leaves the
// map as it was.
function replaceFile(target, buffer) {
  const tmp = `${target}.floatfix-writing`;
  try {
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, target);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw err;
  }
}

ipcMain.handle('floatprops-relocate', withPathGuard(
  ({ mapFolderPath }) => [mapFolderPath],
  async (event, { mapFolderPath, indices = [], tolerance = 0.5 } = {}) => {
    try {
      const tol = Number(tolerance);
      if (!(tol > 0)) return { success: false, error: `Invalid tolerance: ${tolerance}` };

      const map = readMap(mapFolderPath);
      if (map.error) return { success: false, error: map.error };
      const { data } = map;

      const models = await loadModels(data.props, readSettings(), path.basename(mapFolderPath));
      const height = createSampler(data);
      const grid   = createFootprintGrid();
      data.props.forEach((p, i) => addFootprints(grid, i, p, models[i], p.position));

      const { bounds, blockers, saveError } = readSiteLimits(mapFolderPath, map.saveName, data);
      const water = data.waterSettings?.waterPresent ? data.waterSettings.elevation : null;
      const site  = { bounds, blockers, grid, water };

      const wanted = [...new Set(indices.map(Number))]
        .filter(i => Number.isInteger(i) && i >= 0 && i < data.props.length);

      const t0 = Date.now();
      const moves = [], unplaced = [];
      for (const i of wanted) {
        const prop  = data.props[i];
        const model = models[i];
        const base  = { index: i, path: prop.path, name: model?.name ?? null, position: prop.position };
        if (!model) { unplaced.push({ ...base, reason: 'blueprint not measured' }); continue; }

        const [ox, , oz] = prop.position;
        let spot = null;
        for (const [dx, dz, d] of RELOCATE_OFFSETS) {
          if (spotIsClean(i, prop, model, ox + dx, oz + dz, height, tol, site)) {
            spot = { x: ox + dx, z: oz + dz, d };
            break;
          }
        }
        if (!spot) {
          unplaced.push({ ...base, reason: `no grounded, free spot within ${RELOCATE_MAX_DIST} units` });
          continue;
        }

        const to = [spot.x, height(spot.x, spot.z), spot.z];
        // Set down at once, so the next prop's search sees this one standing here.
        grid.removeOwner(i);
        addFootprints(grid, i, prop, model, to);
        moves.push({ ...base, from: prop.position, to, dist: spot.d });
      }

      log.info(`[floatprops] relocate ${map.scmapName}: ${moves.length} moved, ${unplaced.length} without a spot, ` +
               `tolerance ${tol}, ${blockers.length} marker(s) kept clear, ${Date.now() - t0} ms`);

      return {
        success: true,
        scmapName: map.scmapName,
        tolerance: tol,
        maxDist: RELOCATE_MAX_DIST,
        markers: blockers.length,
        bounds,
        saveError,
        moves,
        unplaced,
      };
    } catch (err) {
      log.error('[floatprops] floatprops-relocate failed:', err);
      return { success: false, error: err.message };
    }
  },
));

ipcMain.handle('floatprops-apply', withPathGuard(
  ({ mapFolderPath }) => [mapFolderPath],
  async (event, { mapFolderPath, moves = [] } = {}) => {
    try {
      if (!Array.isArray(moves) || !moves.length) return { success: false, error: 'Nothing to move.' };
      if (await mapEditorRunning()) return { success: false, editorOpen: true, error: EDITOR_OPEN_MESSAGE };

      const map = readMap(mapFolderPath);
      if (map.error) return { success: false, error: map.error };
      const { data, buf } = map;

      // The plan has to still describe the file: if the map was saved since,
      // writing it would move whatever stands at those indices now.
      for (const mv of moves) {
        const p = data.props[mv.index];
        const same = p && p.path === mv.path &&
          p.position.every((v, k) => Math.abs(v - mv.from[k]) < 1e-4);
        if (!same) {
          return { success: false, stale: true,
                   error: 'The map changed since these moves were planned. Plan them again.' };
        }
        if (!mv.to?.every?.(Number.isFinite)) return { success: false, error: `Bad target for prop #${mv.index}` };
      }

      const offsets = propPositionOffsets(buf, data.props);
      if (!offsets) {
        return { success: false,
                 error: 'The props section of this .scmap is not laid out as expected. Nothing was written.' };
      }

      const out = Buffer.from(buf);
      for (const mv of moves) {
        for (let k = 0; k < 3; k++) out.writeFloatLE(mv.to[k], offsets[mv.index] + k * 4);
      }

      // Read back before anything touches disk: the patched file must parse and
      // carry exactly the planned positions, and nothing else may have moved.
      const check = scmapUtils.readDatastream(out);
      const moved = new Map(moves.map(mv => [mv.index, mv.to]));
      const intact = check.props.length === data.props.length && check.props.every((p, i) => {
        const want = moved.get(i) || data.props[i].position;
        return p.path === data.props[i].path &&
               p.position.every((v, k) => v === Math.fround(want[k]));
      });
      if (!intact) return { success: false, error: 'The patched map did not read back as planned. Nothing was written.' };

      const backupPath = backupPathFor(map.scmapPath);
      fs.copyFileSync(map.scmapPath, backupPath);
      replaceFile(map.scmapPath, out);

      log.info(`[floatprops] apply ${map.scmapName}: ${moves.length} prop(s) moved, ` +
               `original kept as ${path.basename(backupPath)}`);
      return { success: true, scmapName: map.scmapName, moved: moves.length, backupPath };
    } catch (err) {
      log.error('[floatprops] floatprops-apply failed:', err);
      return { success: false, error: err.message };
    }
  },
));

ipcMain.handle('floatprops-undo', withPathGuard(
  ({ mapFolderPath, backupPath }) => [mapFolderPath, backupPath],
  async (event, { mapFolderPath, backupPath } = {}) => {
    try {
      // Only a backup this module made, beside the map it was made from.
      if (!backupPath || !BACKUP_RE.test(path.basename(backupPath)) ||
          path.resolve(path.dirname(backupPath)).toLowerCase() !== path.resolve(mapFolderPath).toLowerCase()) {
        return { success: false, error: 'Not a Floating Trees backup of this map.' };
      }
      if (!fs.existsSync(backupPath)) return { success: false, error: `The backup is gone: ${backupPath}` };
      if (await mapEditorRunning()) return { success: false, editorOpen: true, error: EDITOR_OPEN_MESSAGE };

      const scmapPath = backupPath.replace(BACKUP_RE, '');
      const original  = fs.readFileSync(backupPath);
      scmapUtils.readDatastream(original);   // throws on a damaged backup, before the map is touched
      replaceFile(scmapPath, original);

      // The backup stays: undoing is no reason to lose the only other copy.
      log.info(`[floatprops] undo ${path.basename(scmapPath)}: restored from ${path.basename(backupPath)}`);
      return { success: true, scmapName: path.basename(scmapPath), backupPath };
    } catch (err) {
      log.error('[floatprops] floatprops-undo failed:', err);
      return { success: false, error: err.message };
    }
  },
));

function register() {
  // handlers registered at module load via ipcMain.handle above
}

module.exports = { register, createSampler, measureObject, propPositionOffsets };
