#!/usr/bin/env node
'use strict';
/**
 * fmt-cli.js — ForgeMapToolkit Headless CLI
 *
 * One-shot:  fmt <command> [args]
 * REPL:      fmt  (no arguments)
 *
 * Commands:
 *   unpack  <map-name> [--out <dir>]
 *   repack  <map-name> [--from <dir>] [--out <output.scmap>]
 *   resize  <map-name> <target-size> [options]
 *   preview <map-name> <resolution> [options]
 *   symmetry <map-name> [--mode auto|vertical|horizontal|point|diag-main|diag-anti|quad] [--tolerance 0.25]
 *   rotate   <map-name> <angle> [options]
 *   convert  <map-name> [53|56|60] [--plan]
 *   stars    <map-name> [options]
 *   biome    <map-name> <preset> [options]
 *
 * Tabs whose generators run only in the window (Skybox Generator, Wave
 * Normals, Trees, Rock Erosion, Custom Props, the emitter tabs, …) are worked
 * over MCP with the window_* tools instead (electron/services/mcp-server.js).
 *
 * Examples:
 *   fmt unpack blackstar.v0004
 *   fmt unpack blackstar.v0004 --out ./tmp/blackstar
 *   fmt repack blackstar.v0004
 *   fmt repack blackstar.v0004 --out ./custom/output.scmap
 *   fmt resize blackstar.v0004 1024
 *   fmt resize blackstar.v0004 1024 --no-new-version --no-props
 *   fmt preview blackstar.v0004 1024
 *   fmt preview blackstar.v0004 2048 --no-props --no-decals
 *
 * Environment:
 *   FMT_USER_DATA   Overrides the userData path (default: platform-specific)
 */

const path      = require('path');
const fs        = require('fs');
const readline  = require('readline');
const { execFile } = require('child_process');

const scmapUtils = require('./infra/scmap-files');
const { pickScmap } = require('./domain/map-files');
const { renderFlag, fillEditorPaths, isUnknownShaderRender, UNKNOWN_SHADER_MESSAGE } = require('./infra/map-editor');
const {
  findScmap,
  duplicateMapVersion,
  refreshChecksums,
  resizeError,
  scaleScmap,
  scaleSaveLua,
  updateScenarioLua,
} = require('./services/map-resizer');
const { ensureSkyboxVersion } = require('./domain/scmap-version');
const { SCMAP_DIR, readSettings } = require('./services/settings');

// ── Version ───────────────────────────────────────────────────────────────────
let _version = '1.0.0';   // fallback only: package.json is read below
try { _version = require('../package.json').version; } catch (_) {}

// ── Active-child registry ─────────────────────────────────────────────────────
// Lets a host (the in-app terminal) abort a long-running spawned process
// (currently only cmdPreview's editor launch) without owning the child itself.
let _activeChild = null;
function setActiveChild(child) { _activeChild = child; }
function getActiveChild()      { return _activeChild; }

// ── ANSI helpers ──────────────────────────────────────────────────────────────
const C = {
  reset:  '\x1b[0m',  bold:   '\x1b[1m',  dim:    '\x1b[2m',
  cyan:   '\x1b[36m', yellow: '\x1b[33m', green:  '\x1b[32m',
  red:    '\x1b[31m', gray:   '\x1b[90m', white:  '\x1b[37m',
};
const col  = (code, str) => `${code}${str}${C.reset}`;
const print = (msg)  => console.log(col(C.gray,  msg));
const ok    = (msg)  => console.log(col(C.green, '✔ ') + msg);
const warn  = (msg)  => console.log(col(C.yellow,'⚠ ') + msg);
const err   = (msg)  => console.error(col(C.red, '✖ ') + msg);

// ── Settings helpers ──────────────────────────────────────────────────────────

function getSettings() {
  const s = readSettings();
  return s;
}

/**
 * Resolve a map folder from a short name like "blackstar.v0004".
 * Adds .v0001 suffix if no version is present.
 * Returns { mapFolder, bareMapName, scmapPath, scenarioPath }
 */
function resolveMap(mapName) {
  const s          = getSettings();
  const mapsFolder = s.mapsFolder;

  // A path to a map folder or its .scmap works as well as a name.
  let mapFolder;
  if (path.isAbsolute(mapName)) {
    // A path is taken as it is: joined onto the maps folder and given a
    // .v0001 it only made the error name a path nobody typed.
    if (!fs.existsSync(mapName)) throw new Error(`Map not found: ${mapName}`);
    mapFolder = /\.scmap$/i.test(mapName) ? path.dirname(mapName) : mapName;
  } else {
    if (!mapsFolder) throw new Error('mapsFolder not configured. Set it in FMT Settings → Game Paths.');
    // A folder of that exact name is used as it is: old vault maps have no
    // version suffix ("10 Seton"). Otherwise a bare name means its .v0001.
    const asIs = path.join(mapsFolder, mapName);
    mapFolder = /\.v\d{4}$/.test(mapName) || fs.existsSync(asIs) ? asIs : path.join(mapsFolder, `${mapName}.v0001`);
  }
  if (!fs.existsSync(mapFolder)) throw new Error(`Map folder not found: ${mapFolder}`);

  const versionedName = path.basename(mapFolder);
  const bareMapName   = versionedName.replace(/\.v\d+$/, '');
  // Some vault maps name their files differently from their folder.
  const files        = fs.readdirSync(mapFolder);
  const scmapFile    = pickScmap(files, mapFolder);
  if (!scmapFile) throw new Error(`No .scmap found in: ${mapFolder}`);
  const scmapPath    = path.join(mapFolder, scmapFile);
  const ownScenario  = `${bareMapName}_scenario.lua`;
  const scenarioPath = path.join(mapFolder, files.find(f => f.toLowerCase() === ownScenario.toLowerCase())
    || files.find(f => f.toLowerCase().endsWith('_scenario.lua')) || ownScenario);

  return { mapFolder, bareMapName, scmapPath, scenarioPath, versionedName };
}

// ═══════════════════════════════════════════════════════════════════════════════
// ARG PARSER
// ═══════════════════════════════════════════════════════════════════════════════

function parseArgs(argv) {
  const args  = argv;
  const pos   = [];
  const flags = {};
  let cmd     = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (key.startsWith('no-')) {
        flags[key.slice(3)] = false;
      } else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
        flags[key] = args[++i];
      } else {
        flags[key] = true;
      }
    } else if (cmd === null) {
      cmd = a;
    } else {
      pos.push(a);
    }
  }

  return { cmd, pos, flags };
}

// ═══════════════════════════════════════════════════════════════════════════════
// COMMANDS
// ═══════════════════════════════════════════════════════════════════════════════

// ── UNPACK ────────────────────────────────────────────────────────────────────

async function cmdUnpack(pos, flags) {
  const mapName = pos[0];
  if (!mapName) throw new Error('Usage: unpack <map-name> [--out <dir>]');

  const { scmapPath, versionedName } = resolveMap(mapName);

  const outputDir = flags.out
    ? path.resolve(flags.out)
    : path.join(SCMAP_DIR, versionedName);

  print(`[unpack] ${scmapPath}`);
  print(`[unpack] → ${outputDir}`);

  // --out can name any folder, and what is there gets deleted: only an empty
  // folder or an earlier unpack may go.
  if (flags.out && fs.existsSync(outputDir)) {
    if (!fs.statSync(outputDir).isDirectory()) throw new Error(`--out is a file, not a folder: ${outputDir}`);
    if (fs.readdirSync(outputDir).length && !scmapUtils.isUnpackedFolder(outputDir)) {
      throw new Error(`--out already holds other files, nothing was changed: ${outputDir}\nUse a new or empty folder.`);
    }
  }

  const buf  = fs.readFileSync(scmapPath);
  const data = scmapUtils.readDatastream(buf);

  if (fs.existsSync(outputDir)) fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });
  scmapUtils.exportScmapData(data, outputDir, msg => process.stdout.write(`  ${msg}\n`));

  ok(`Unpacked → ${outputDir}`);
}

// ── REPACK ────────────────────────────────────────────────────────────────────

async function cmdRepack(pos, flags) {
  const mapName = pos[0];
  if (!mapName) throw new Error('Usage: repack <map-name> [--from <dir>] [--out <output.scmap>]');

  const { scmapPath, versionedName } = resolveMap(mapName);

  const unpackDir = flags.from
    ? path.resolve(flags.from)
    : path.join(SCMAP_DIR, versionedName);

  if (!fs.existsSync(unpackDir)) throw new Error(`Unpack dir not found: ${unpackDir}\nRun 'unpack ${mapName}' first.`);

  const absOut = flags.out ? path.resolve(flags.out) : scmapPath;
  if (!/\.scmap$/i.test(absOut)) throw new Error(`--out must name a .scmap file: ${absOut}`);

  print(`[repack] ${unpackDir}`);
  print(`[repack] → ${absOut}`);

  const outBuf = scmapUtils.writeDatastream(unpackDir);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, outBuf);

  ok(`Repacked — ${(outBuf.length / 1024).toFixed(1)} KB → ${absOut}`);
}

// ── RESIZE ────────────────────────────────────────────────────────────────────

const VALID_SIZES = new Set([128, 256, 512, 1024, 2048, 4096]);

async function cmdResize(pos, flags) {
  const mapName    = pos[0];
  const targetSize = parseInt(pos[1], 10);

  if (!mapName || isNaN(targetSize))
    throw new Error('Usage: resize <map-name> <target-size> [options]');
  if (!VALID_SIZES.has(targetSize))
    throw new Error(`Invalid target size: ${targetSize}. Valid: ${[...VALID_SIZES].join(', ')}`);

  const { mapFolder } = resolveMap(mapName);

  const opts = {
    newVersion:    flags['new-version'] !== false,
    scaleProps:    flags.props          !== false,
    scaleDecals:   flags.decals         !== false,
    scaleMarkers:  flags.markers        !== false,
    scaleAreas:    flags.areas          !== false,
    scaleTextures: flags.textures       !== false,
    scaleSkybox:   flags.skybox         !== false,
    scaleFog:      flags.fog            !== false,
  };

  print(`[resize] ${mapFolder}`);
  print(`[resize] target: ${targetSize}`);

  // The size is the longer side; a rectangular map keeps its proportions.
  const real = scmapUtils.readScmapSize(resolveMap(mapName).scmapPath);
  if (real.error) throw new Error(real.error);
  const fromSize = Math.max(real.width, real.height);
  if (fromSize === targetSize) throw new Error(`Map is already ${targetSize} — nothing to do.`);
  const sizeError = resizeError(real.width, real.height, targetSize);
  if (sizeError) throw new Error(sizeError);

  const factor = targetSize / fromSize;
  print(`[resize] ${fromSize} → ${targetSize} (×${factor})`);

  let activeFolder = mapFolder;
  if (opts.newVersion) {
    print('[resize] Creating new version…');
    const dupRes = await duplicateMapVersion(mapFolder);
    if (!dupRes.success) throw new Error(`Duplicate failed: ${dupRes.error}`);
    activeFolder = dupRes.newMapFolder;
    print(`[resize] New version: ${dupRes.newVersionName}`);
  }

  const findRes = await findScmap(activeFolder);
  if (!findRes.success) throw new Error(`Find scmap failed: ${findRes.error}`);

  const unpackDir = path.join(SCMAP_DIR, path.basename(activeFolder));
  print('[resize] Unpacking scmap…');
  if (fs.existsSync(unpackDir)) fs.rmSync(unpackDir, { recursive: true, force: true });
  fs.mkdirSync(unpackDir, { recursive: true });

  const buf  = fs.readFileSync(findRes.scmapPath);
  const data = scmapUtils.readDatastream(buf);
  scmapUtils.exportScmapData(data, unpackDir, () => {});

  print('[resize] Scaling scmap data…');
  const scaleRes = await scaleScmap({
    unpackFolder: unpackDir, fromSize, toSize: targetSize, factor,
    scaleProps: opts.scaleProps, scaleDecals: opts.scaleDecals,
    scaleTextures: opts.scaleTextures, scaleSkybox: opts.scaleSkybox, scaleFog: opts.scaleFog,
  });
  if (!scaleRes.success) throw new Error(`scaleScmap failed: ${scaleRes.error}`);

  print('[resize] Repacking scmap…');
  const outBuf = scmapUtils.writeDatastream(unpackDir);
  fs.writeFileSync(findRes.scmapPath, outBuf);

  print('[resize] Scaling save.lua…');
  const saveRes = await scaleSaveLua({
    mapFolder: activeFolder, factor, toSize: targetSize,
    scaleMarkers: opts.scaleMarkers, scaleAreas: opts.scaleAreas,
  });
  if (!saveRes.success) throw new Error(`scaleSaveLua failed: ${saveRes.error}`);

  print('[resize] Updating scenario.lua…');
  const scenRes = await updateScenarioLua({ mapFolder: activeFolder, width: scaleRes.width, height: scaleRes.height, factor });
  if (!scenRes.success) throw new Error(`updateScenarioLua failed: ${scenRes.error}`);

  ok(`Done — ${activeFolder}`);
  print(`  props scaled:   ${scaleRes.propsScaled}`);
  print(`  decals scaled:  ${scaleRes.decalsScaled}`);
  print(`  markers scaled: ${saveRes.markersScaled}`);
  print(`  areas scaled:   ${saveRes.areasScaled}`);
}

// ── PREVIEW ───────────────────────────────────────────────────────────────────

const VALID_PREVIEW_SIZES = new Set([512, 1024, 2048, 4096]);

async function cmdPreview(pos, flags) {
  const mapName    = pos[0];
  const resolution = parseInt(pos[1], 10);

  if (!mapName || isNaN(resolution))
    throw new Error('Usage: preview <map-name> <resolution> [--no-props --no-decals]');
  if (!VALID_PREVIEW_SIZES.has(resolution))
    throw new Error(`Invalid resolution: ${resolution}. Valid: ${[...VALID_PREVIEW_SIZES].join(', ')}`);

  const s = getSettings();
  if (!s.editorPath)          throw new Error('editorPath not configured. Set it in FMT Settings → Game Paths.');
  if (!fs.existsSync(s.editorPath)) throw new Error(`Editor not found: ${s.editorPath}`);

  const { scmapPath, scenarioPath, bareMapName } = resolveMap(mapName);
  const renderProps = flags.props !== false;

  fillEditorPaths(s, (line) => print(`[preview] ${line}`));

  // ── Step 1 — Unpack ───────────────────────────────────────────────────────────
  const unpackDir = path.join(SCMAP_DIR, bareMapName + '_preview_tmp');
  print('[preview] Unpacking scmap…');
  if (fs.existsSync(unpackDir)) fs.rmSync(unpackDir, { recursive: true, force: true });
  fs.mkdirSync(unpackDir, { recursive: true });

  const buf  = fs.readFileSync(scmapPath);
  const data = scmapUtils.readDatastream(buf);
  scmapUtils.exportScmapData(data, unpackDir, () => {});

  // ── Step 3 — Render ──────────────────────────────────────────────────────────
  // Correct CLI: -renderPreviewImage <width> <height> <scenarioPath> <outputPngPath>
  const editorDir = path.dirname(s.editorPath);
  const pngPath   = path.join(unpackDir, `preview_${resolution}x${resolution}.png`);
  const ddsPath   = path.join(unpackDir, 'previewImage.dds');

  if (fs.existsSync(pngPath)) { try { fs.unlinkSync(pngPath); } catch (_) {} }

  print(`[preview] Launching Map Editor (${resolution}×${resolution})…`);
  print('[preview] This may take 10–60 seconds…');

  let stopped = false;
  const finalPng = await new Promise(resolve => {
    const child = execFile(
      s.editorPath,
      [renderFlag({ props: renderProps, decals: flags.decals !== false }), String(resolution), String(resolution), scenarioPath, pngPath],
      { cwd: editorDir, windowsHide: true },
    );
    setActiveChild(child);
    child.stdout?.on('data', d => print(`  [editor] ${d.toString().trim()}`));
    child.stderr?.on('data', d => print(`  [editor] ${d.toString().trim()}`));

    let resolved = false;
    const done = p => {
      if (!resolved) {
        resolved = true;
        setActiveChild(null);
        clearInterval(poll);
        clearTimeout(hard);
        clearTimeout(postExit);
        resolve(p);
      }
    };

    const poll = setInterval(() => { if (fs.existsSync(pngPath)) { print('[preview] PNG detected'); done(pngPath); } }, 500);
    let postExit = null;
    child.on('close', code => {
      print(`[preview] Editor closed — code: ${code}`);
      if (resolved) return;
      // The host stopped it (cli-abort): no image will come.
      if (getActiveChild() !== child) { stopped = true; done(null); return; }
      postExit = setTimeout(() => { if (!resolved) { warn('[preview] PNG did not appear within 10 s after editor exit'); done(null); } }, 10_000);
    });
    child.on('error', e => { warn(`[preview] spawn error: ${e.message}`); done(null); });
    const hard = setTimeout(() => { warn('[preview] 120 s timeout'); try { child.kill(); } catch (_) {} done(null); }, 120_000);
  });

  if (!finalPng) {
    fs.rmSync(unpackDir, { recursive: true, force: true });
    if (stopped) throw new Error('Stopped. The map was not changed.');
    throw new Error(`Editor ran but PNG was not written.\nCheck editorPath / faInstallPath / fafPath in FMT Settings.`);
  }

  await new Promise(r => setTimeout(r, 300));
  if (isUnknownShaderRender(finalPng)) {
    fs.rmSync(unpackDir, { recursive: true, force: true });
    throw new Error(UNKNOWN_SHADER_MESSAGE);
  }

  // ── Step 4 — PNG → DDS ───────────────────────────────────────────────────────
  print('[preview] Converting PNG → DDS…');
  try {
    const { decode } = require('./domain/png');
    const img = decode(fs.readFileSync(finalPng));
    // The header declares A8R8G8B8, which is B, G, R, A in memory.
    const pixels = Buffer.alloc(img.data.length);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = img.data[i + 2]; pixels[i + 1] = img.data[i + 1]; pixels[i + 2] = img.data[i]; pixels[i + 3] = img.data[i + 3];
    }
    fs.writeFileSync(ddsPath, Buffer.concat([buildDdsHeader(img.width, img.height), pixels]));
    fs.unlinkSync(finalPng);
    print('[preview] PNG → DDS done');
  } catch (e) {
    fs.rmSync(unpackDir, { recursive: true, force: true });
    throw new Error(`PNG → DDS failed: ${e.message}`);
  }

  // ── Step 5 — Repack ──────────────────────────────────────────────────────────
  print('[preview] Repacking scmap…');
  const outBuf = scmapUtils.writeDatastream(unpackDir);
  fs.writeFileSync(scmapPath, outBuf);
  fs.rmSync(unpackDir, { recursive: true, force: true });

  ok(`Preview updated — ${scmapPath}`);
  print(`  Resolution: ${resolution}×${resolution}`);
  print(`  Props rendered: ${renderProps}`);
}

/**
 * Build a minimal uncompressed RGBA DDS header (128 bytes).
 */
function buildDdsHeader(width, height) {
  const buf = Buffer.alloc(128, 0);
  buf.writeUInt32LE(0x20534444, 0);  // magic 'DDS '
  buf.writeUInt32LE(124,         4);  // dwSize
  buf.writeUInt32LE(0x0002100F, 8);  // dwFlags: caps|height|width|pitch|pixelformat
  buf.writeUInt32LE(height,     12);
  buf.writeUInt32LE(width,      16);
  buf.writeUInt32LE(width * 4,  20);  // dwPitchOrLinearSize
  // pixel format at offset 76
  buf.writeUInt32LE(32,         76);  // pfSize
  buf.writeUInt32LE(0x41,       80);  // pfFlags: RGBA
  buf.writeUInt32LE(32,         88);  // pfRGBBitCount
  buf.writeUInt32LE(0x00FF0000, 92);  // R mask
  buf.writeUInt32LE(0x0000FF00, 96);  // G mask
  buf.writeUInt32LE(0x000000FF, 100); // B mask
  buf.writeUInt32LE(0xFF000000, 104); // A mask
  buf.writeUInt32LE(0x1000,     108); // dwCaps: TEXTURE
  return buf;
}

// ── SYMMETRY ──────────────────────────────────────────────────────────────────
// The Symmetry Checker's own logic (src/shared/map-logic/symmetryLogic.js,
// packaged for this), on the heightmap, terrain types and props: the same
// numbers the tab shows, read-only.
async function cmdSymmetry(pos, flags) {
  const [mapName] = pos;
  if (!mapName) throw new Error('Usage: symmetry <map-name> [--mode auto|vertical|horizontal|point|diag-main|diag-anti|quad] [--tolerance 0.25]');
  const { scmapPath } = resolveMap(mapName);
  const { pathToFileURL } = require('url');
  const L = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'shared', 'map-logic', 'symmetryLogic.js')).href);
  const data = scmapUtils.readDatastream(fs.readFileSync(scmapPath));
  const [w, h] = data.size;
  const scale = data.heightmapScale || 1 / 128;
  const tolUnits = flags.tolerance !== undefined ? Number(flags.tolerance) : 0.25;
  if (!Number.isFinite(tolUnits) || tolUnits < 0) throw new Error('--tolerance is a height in game units, 0 or more.');
  const heights = data.heightmap ? L.heightmapView(data.heightmap.data) : null;
  const terrain = data.terrainType ? new Uint8Array(data.terrainType.data) : null;
  const box = L.mirrorBox({ size: w, sizeZ: h });
  const props = (data.props || []).filter(p => p.position);

  const measure = (mode) => {
    const hr = heights ? L.compareGrid({ values: heights, n: w + 1, nz: h + 1, mode, tolerance: Math.round(tolUnits / scale) }) : null;
    const tr = terrain ? L.compareGrid({ values: terrain, n: w, nz: h, mode }) : null;
    const pr = props.length ? L.pairEntities({ items: props, mode, box, tolerance: 0.5, keyOf: it => (it.path || '').toLowerCase() }) : null;
    return { mode, hr, tr, pr, score: L.scoreSymmetryMode({ heightRatio: hr?.ratio, terrainRatio: tr?.ratio, propRatio: pr?.ratio }) };
  };
  const modes = L.SYMMETRY_MODES.map(m => m.id).filter(id => L.symmetryModeFits(id, w, h));
  const wanted = flags.mode && flags.mode !== 'auto' ? flags.mode : null;
  if (wanted && !L.SYMMETRY_MODES.some(m => m.id === wanted)) throw new Error(`--mode is auto or one of ${L.SYMMETRY_MODES.map(m => m.id).join(', ')}.`);
  if (wanted && !modes.includes(wanted)) throw new Error(`${wanted}: ${L.SYMMETRY_UNFIT_NOTE}.`);
  const ranked = (wanted ? [wanted] : modes).map(measure).sort((a, b) => b.score - a.score);
  const pct = (r) => (r ? `${(r.ratio * 100).toFixed(3)} %` : '—');
  const verdict = (r) => (r ? L.SYMMETRY_VERDICT_LABEL[L.symmetryVerdict(r.compared != null ? r : { compared: r.total, mismatched: r.unpaired.length })] : 'Not checked');

  print(`${path.basename(path.dirname(scmapPath))}  ${w} × ${h}  ·  height tolerance ${tolUnits} units  ·  ${props.length} props`);
  if (!wanted) {
    print('');
    print('mode         score   height off   terrain off   props unpaired');
    for (const r of ranked) {
      print(`${r.mode.padEnd(12)} ${r.score.toFixed(3)}   ${pct(r.hr).padStart(10)}   ${pct(r.tr).padStart(11)}   ${pct(r.pr).padStart(14)}`);
    }
  }
  const best = ranked[0];
  print('');
  ok(`${wanted ? 'Checked as' : 'Best fit'}: ${best.mode}`);
  print(`  heightmap   ${verdict(best.hr)}${best.hr ? ` — ${best.hr.mismatched} of ${best.hr.compared} samples off, worst ${(best.hr.maxDelta * scale).toFixed(3)} units` : ''}`);
  print(`  terrain     ${verdict(best.tr)}${best.tr ? ` — ${best.tr.mismatched} of ${best.tr.compared} cells differ` : ''}`);
  print(`  props       ${verdict(best.pr)}${best.pr ? ` — ${best.pr.unpaired.length} of ${best.pr.total} without a mirror partner` : ''}`);
}

// ── shared steps of the commands below ───────────────────────────────────────

// The tabs' own logic (src/shared/map-logic, packaged for this).
async function mapLogic(file) {
  const { pathToFileURL } = require('url');
  return import(pathToFileURL(path.join(__dirname, '..', 'src', 'shared', 'map-logic', file)).href);
}

/** The folder a command writes to: the next version, unless --no-new-version. */
async function workFolder(mapFolder, flags, tag) {
  if (flags['new-version'] === false) return { folder: mapFolder, created: null };
  const dup = await duplicateMapVersion(mapFolder);
  if (!dup.success) throw new Error(`New version failed: ${dup.error}`);
  print(`[${tag}] new version: ${dup.newVersionName}`);
  return { folder: dup.newMapFolder, created: dup.newVersionName };
}

/** Unpack the folder's .scmap, let `edit` change the unpacked files, pack it back. */
async function editScmap(folder, edit, { needsSkybox = false, keepOriginal = false } = {}) {
  const find = await findScmap(folder);
  if (!find.success) throw new Error(find.error);
  const unpackDir = path.join(SCMAP_DIR, path.basename(folder));
  if (fs.existsSync(unpackDir)) fs.rmSync(unpackDir, { recursive: true, force: true });
  fs.mkdirSync(unpackDir, { recursive: true });
  const data = scmapUtils.readDatastream(fs.readFileSync(find.scmapPath));
  const from = needsSkybox ? ensureSkyboxVersion(data) : null;
  if (from && keepOriginal) fs.copyFileSync(find.scmapPath, require('./services/scmap-convert').backupPathFor(find.scmapPath, from));
  if (from) print(`[scmap] version ${from} → 60, a skybox needs it`);
  scmapUtils.exportScmapData(data, unpackDir, () => {});
  const result = await edit(unpackDir, find.scmapPath);
  fs.writeFileSync(find.scmapPath, scmapUtils.writeDatastream(unpackDir));
  return result;
}


const onOff = (flags, key) => flags[key] !== false;

// ── ROTATE ────────────────────────────────────────────────────────────────────
// The Map Rotator's steps (MapRotator.jsx): new version, rotate the .scmap's
// terrain, props, decals and water, then the save.lua's markers, units and
// areas, then bring the checksums back in step.
async function cmdRotate(pos, flags) {
  const [mapName, angleArg] = pos;
  if (!mapName || angleArg === undefined) throw new Error('Usage: rotate <map-name> <angle> [--no-new-version --sun --no-props --no-decals --no-water --no-terrain --no-scripts --no-markers --no-units --no-areas]');
  const angle = ((Number(angleArg) % 360) + 360) % 360;
  if (!Number.isFinite(angle) || angle === 0) throw new Error('The angle is degrees clockwise, not 0: 90, 180, 270, or any other.');
  const { mapFolder, scmapPath } = resolveMap(mapName);
  const { width: w, height: h, error } = scmapUtils.readScmapSize(scmapPath);
  if (error) throw new Error(error);
  if (w !== h) throw new Error(`This map is ${w}×${h}. Only square maps can be rotated.`);
  if (angle % 90 !== 0) warn(`${angle}° is no quarter turn: the corners outside the frame are lost and the playable area grows to the rotated box.`);
  const { rotateScmap, rotateSaveLua } = require('./services/map-rotator');
  const { folder, created } = await workFolder(mapFolder, flags, 'rotate');
  print(`[rotate] ${path.basename(folder)}: ${angle}° clockwise`);
  await editScmap(folder, async (unpackFolder) => {
    const r = await rotateScmap({
      unpackFolder, size: w, angle,
      rotateProps: onOff(flags, 'props'), rotateDecals: onOff(flags, 'decals'), rotateWater: onOff(flags, 'water'),
      rotateTerrain: onOff(flags, 'terrain'), rotateSun: flags.sun === true, patchScripts: onOff(flags, 'scripts'),
    });
    if (!r.success) throw new Error(r.error);
  });
  const s = await rotateSaveLua({ mapFolder: folder, size: w, angle, rotateMarkers: onOff(flags, 'markers'), rotateUnits: onOff(flags, 'units'), rotateAreas: onOff(flags, 'areas') });
  if (!s.success) throw new Error(s.error);
  await refreshChecksums(folder);
  ok(`Rotated — ${created || path.basename(folder)}`);
}

// ── CONVERT ───────────────────────────────────────────────────────────────────
// The Version Converter: 53 (campaign), 56 (Forged Alliance), 60 (FAF).
async function cmdConvert(pos, flags) {
  const [mapName, versionArg] = pos;
  const { inspectScmap, planConvert, convertScmap } = require('./services/scmap-convert');
  if (!mapName) throw new Error('Usage: convert <map-name> [53|56|60] [--plan] [--no-new-version]');
  const { mapFolder, scmapPath } = resolveMap(mapName);
  const info = inspectScmap({ scmapPath });
  if (!info.success) throw new Error(info.error);
  if (versionArg === undefined) { ok(`${path.basename(mapFolder)} is a version ${info.version} map${info.convertible ? '' : ' (not convertible)'}.`); return; }
  const targetVersion = parseInt(versionArg, 10);
  if (![53, 56, 60].includes(targetVersion)) throw new Error('The version is 53, 56 or 60.');
  const plan = planConvert({ scmapPath, targetVersion });
  if (!plan.success) throw new Error(plan.error);
  if (plan.from === plan.to) { ok(`${path.basename(mapFolder)} already is version ${targetVersion}.`); return; }
  print(`[convert] ${plan.from} → ${plan.to}`);
  for (const n of plan.notes || []) print(typeof n === 'string' ? `  ${n}` : `  ${n.title}: ${n.text}`);
  if (flags.plan) return;
  const { folder, created } = await workFolder(mapFolder, flags, 'convert');
  const find = await findScmap(folder);
  if (!find.success) throw new Error(find.error);
  const res = convertScmap({ scmapPath: find.scmapPath, targetVersion, backup: !created });
  if (!res.success) throw new Error(res.error);
  await refreshChecksums(folder);
  ok(`Version ${targetVersion} — ${created || path.basename(folder)}${res.backupPath ? `  (backup ${path.basename(res.backupPath)})` : ''}`);
}

// ── STARS ─────────────────────────────────────────────────────────────────────
// The Stars tab's generator (starsLogic.js), written into the .scmap's
// skyBox.planets the way the tab's Inject does.
async function cmdStars(pos, flags) {
  const [mapName] = pos;
  if (!mapName) throw new Error('Usage: stars <map-name> [--count 50 --clusters 10 --spread 14000 --stddev 1800 --background 0.45 --scale-min 10 --scale-max 30 --y-mode flat|gaussian|disk_halo|curve --y-max 1500 --replace --json --no-new-version]');
  const L = await mapLogic('starsLogic.js');
  const D = L.DEFAULTS;
  const pick = (key, def) => (flags[key] !== undefined && flags[key] !== true ? String(flags[key]) : def);
  const cfg = {
    numStars: pick('count', D.numStars), numClusters: pick('clusters', D.numClusters),
    clusterSpread: pick('spread', D.clusterSpread), clusterStdDev: pick('stddev', D.clusterStdDev),
    backgroundRatio: pick('background', D.backgroundRatio),
    scaleMin: pick('scale-min', D.scaleMin), scaleMax: pick('scale-max', D.scaleMax),
    uvOptions: D.uvOptions, uvWeights: D.uvWeights,
    exclusionZones: [], exEnabled: false,
    yMode: pick('y-mode', 'flat'), yMax: pick('y-max', '1500'), yCenter: pick('y-center', '750'), yStdDev: pick('y-stddev', '300'),
    yLayers: '', diskCenter: '100', diskStdDev: '120', haloStdDev: '800', haloRatio: '0.15',
    curvePoints: L.DEFAULT_CURVE_POINTS, yClusterScatter: '200',
  };
  if (!L.Y_MODES.some(m => m.value === cfg.yMode)) throw new Error(`--y-mode is one of ${L.Y_MODES.map(m => m.value).join(', ')}.`);
  const stars = L.buildStars(cfg);
  const { mapFolder } = resolveMap(mapName);
  if (flags.json) {
    const out = path.join(mapFolder, 'planets.json');
    fs.writeFileSync(out, `"Planets": ${JSON.stringify(L.buildPlanetsJson(stars), null, 4)}`);
    ok(`${stars.length} stars → ${out}`);
    return;
  }
  const { folder, created } = await workFolder(mapFolder, flags, 'stars');
  const kept = await editScmap(folder, async (unpackFolder) => {
    const dataLuaPath = path.join(unpackFolder, 'data.lua');
    let lua = fs.readFileSync(dataLuaPath, 'utf8');
    const re = /(skyBox\s*=\s*\{[\s\S]*?planets\s*=\s*\{)([\s\S]*?)(\n {8}\},)/;
    if (!re.test(lua)) throw new Error('planets section not found in skyBox.');
    let before = 0;
    lua = lua.replace(re, (_, open, existing, close) => {
      before = (existing.match(/position\s*=/g) || []).length;
      return `${open}${flags.replace ? '\n' : existing}${L.buildPlanetLua(stars)}${close}`;
    });
    fs.writeFileSync(dataLuaPath, lua);
    return flags.replace ? 0 : before;
  }, { needsSkybox: true, keepOriginal: !created });
  await refreshChecksums(folder);
  ok(`${stars.length} stars written — ${created || path.basename(folder)}${kept ? `  (${kept} planets kept; --replace clears them)` : ''}`);
}

// ── BIOME ─────────────────────────────────────────────────────────────────────
// The Biome Changer: the roles it guesses for each layer, the preset's
// textures, water, lighting, sky and minimap, optionally its props.
async function cmdBiome(pos, flags) {
  const [mapName, presetId] = pos;
  const P = await mapLogic('biomePresets.js');
  const L = await mapLogic('biomeLogic.js');
  if (!mapName || !presetId) {
    throw new Error(`Usage: biome <map-name> <preset> [--plan --channels textures,decals,water,lighting,skybox,minimap,env,props --props keep|any-type|drop --keep-scales --no-new-version]\n  presets: ${P.BIOME_PRESETS.map(p => p.id).join(', ')}`);
  }
  const preset = P.getPreset(presetId);
  if (!preset) throw new Error(`No preset "${presetId}": ${P.BIOME_PRESETS.map(p => p.id).join(', ')}`);
  const { readBiomeState, applyBiomePatch } = require('./services/biome');
  const { mapFolder, scmapPath } = resolveMap(mapName);
  const state = await readBiomeState({ scmapPath });
  if (state.success === false) throw new Error(state.error);

  const channels = { ...L.DEFAULT_CHANNELS };
  if (typeof flags.channels === 'string') {
    const want = flags.channels.split(',').map(s => s.trim()).filter(Boolean);
    const bad = want.filter(c => !(c in channels));
    if (bad.length) throw new Error(`Unknown channel ${bad.join(', ')}: ${Object.keys(channels).join(', ')}`);
    for (const k of Object.keys(channels)) channels[k] = want.includes(k);
  }
  if (!state.skybox) channels.skybox = false;
  const policy = typeof flags.props === 'string' ? flags.props : 'keep';
  if (!L.PROP_POLICIES.some(p => p.id === policy)) throw new Error(`--props is one of ${L.PROP_POLICIES.map(p => p.id).join(', ')}.`);
  if (typeof flags.props === 'string') channels.props = true;

  let library = [];
  try {
    const { USER_DATA } = require('./services/settings');
    library = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'libraries.json'), 'utf8')).props || [];
  } catch (_) { if (channels.props) warn('No scanned game library: props stay as they are (scan it in the app, Settings).'); }

  const roleBySlot = L.guessRoles(state);
  const common = { state, preset, roleBySlot, textureBySlot: {}, adoptScales: flags['keep-scales'] !== true, fillMissing: true };
  const rows = L.planTextureSwap(common);
  const propPlan = L.planPropSwap({ state, library, preset, policy, matchReclaim: false });
  const patch = L.buildBiomePatch({ ...common, channels, propPlan });

  print(`[biome] ${path.basename(mapFolder)} → ${preset.label}   channels: ${Object.keys(channels).filter(k => channels[k]).join(', ')}`);
  for (const r of rows) {
    const name = (p) => (p ? path.basename(p).replace(/_albedo\.dds$/i, '') : '—');
    print(`  ${String(r.label || r.slot).padEnd(14)} ${String(r.role || '—').padEnd(7)} ${r.skip ? `skip: ${r.skip}` : r.changed ? `${name(r.fromAlbedo)} → ${name(r.toAlbedo)}` : 'identical'}`);
  }
  if (patch.decals) print(`  decals         ${L.describePatch(patch, propPlan, state).find(r => r.id === 'decals').detail}`);
  if (channels.props) print(`  props          ${propPlan.changedInstances || 0} instance(s) change`);
  if (L.patchIsEmpty(patch)) { warn('Nothing to change: the map already looks like this preset.'); return; }
  if (flags.plan) return;

  const { folder, created } = await workFolder(mapFolder, flags, 'biome');
  const res = await editScmap(folder, async (unpackFolder) => {
    const r = await applyBiomePatch({ unpackFolder, patch });
    if (!r.success) throw new Error(r.error);
    return r;
  });
  await refreshChecksums(folder);
  ok(`${created || path.basename(folder)} is now ${preset.label} — ${res.touched} field group(s) rewritten`
    + (res.report?.props?.remapped ? `, ${res.report.props.remapped} prop(s) remapped` : '')
    + (res.report?.props?.dropped ? `, ${res.report.props.dropped} prop(s) removed` : ''));
}

// ═══════════════════════════════════════════════════════════════════════════════
// HELP
// ═══════════════════════════════════════════════════════════════════════════════

/** `inApp`: the terminal tab has a session list and nothing to exit. */
function printHelp({ inApp = false } = {}) {
  const h = s => col(C.cyan + C.bold, s);
  const f = s => col(C.yellow, s);
  const d = s => col(C.gray, s);

  console.log(`
${h('MAP NAMES')}

  <map-name> is the folder's name in your maps folder: blackstar.v0004.
  "blackstar" alone means blackstar.v0001, unless a folder has exactly that
  name. A full path to a map folder or its .scmap works as well. Put names
  with spaces in quotes, and options after the names.

${h('COMMANDS')}

  ${f('unpack')} <map-name> [--out <dir>]
      Extract a map's .scmap file into its components.
      Default output: FMT userData/scmap/<mapname>/; an earlier unpack there
      is deleted first.

  ${f('repack')} <map-name> [--from <dir>] [--out <output.scmap>]
      Pack extracted components back into the map's .scmap.
      Default: overwrites the original .scmap in the map folder.
      ${d('Options:')}
        --from <dir>        Folder unpacked with --out
        --out <file>        Write another .scmap instead

  ${f('resize')} <map-name> <size> [options]
      Scale a map to a new size (128 / 256 / 512 / 1024 / 2048 / 4096).
      On a rectangular map that is the longer side; the other keeps its share
      and cannot get shorter than 128.
      ${d('Options (all enabled by default):')}
        --no-new-version    Overwrite the map instead of a new version
        --no-props          Skip prop scaling
        --no-decals         Skip decal scaling
        --no-markers        Skip marker scaling
        --no-areas          Skip area scaling
        --no-textures       Skip terrain texture scaling
        --no-skybox         Skip skybox scaling
        --no-fog            Skip fog-of-war scaling

  ${f('preview')} <map-name> <resolution> [options]
      Have the FAF Map Editor render a preview image and write it into the
      map's own .scmap; no new version is made.
      Resolutions: 512 / 1024 / 2048 / 4096
      ${d('Options:')}
        --no-props          Render without props
        --no-decals         Render without decals

  ${f('symmetry')} <map-name> [options]
      Check a map's symmetry, read-only: heightmap, terrain types and props,
      the way the Symmetry Checker tab does.
      ${d('Options:')}
        --mode <mode>       auto (default: score every mode), vertical, horizontal,
                            point, diag-main, diag-anti, quad
        --tolerance <u>     Height still counted as equal, in game units (0.25)

  ${f('rotate')} <map-name> <angle> [options]
      Turn a map clockwise, as the Map Rotator does: terrain, props, decals,
      water, markers, units and areas. Square maps only.
      ${d('Options:')}
        --no-new-version    Rotate in place instead of a new version
        --sun               Turn the sun with the map
        --no-props --no-decals --no-water --no-terrain --no-scripts
        --no-markers --no-units --no-areas

  ${f('convert')} <map-name> [53|56|60] [options]
      Without a version: say which version the map is. With one: convert it,
      as the Version Converter does (60 adds the standard FAF skybox).
      ${d('Options:')}
        --plan              Only say what would change
        --no-new-version    Convert in place (a .bak of the old file is kept)

  ${f('stars')} <map-name> [options]
      Draw stars with the Stars tab's generator and add them to the map's sky.
      A v53 or v56 map becomes v60, which adds the standard FAF skybox.
      ${d('Options:')}
        --count <n> (50)  --clusters <n> (10)  --spread <u> (14000)
        --stddev <u> (1800)  --background <0..1> (0.45)
        --scale-min <n> (10)  --scale-max <n> (30)
        --y-mode flat|gaussian|disk_halo|curve  --y-max <u> (1500)
        --y-center <u> (750)  --y-stddev <u> (300)   for gaussian
        --replace           Remove the sky's planets first
        --json              Write planets.json into the map folder instead
        --no-new-version    Write in place

  ${f('biome')} <map-name> <preset> [options]
      Restyle a map with a Biome Changer preset: layer textures by the roles
      the tab guesses, water, lighting, sky, minimap; props on request.
      Presets: tropical, autumn, desert, paradise, tundra, arctic, evergreen,
      lava, swamp, redrocks, geothermal, crystalline
      ${d('Options:')}
        --plan              Only list what would change
        --channels <list>   textures,decals,water,lighting,skybox,minimap,
                            env,props (all but env and props)
        --props <policy>    keep | any-type | drop (turns the props channel on)
        --keep-scales       Keep the map's own tiling
        --no-new-version    Write in place

${h('MCP')}

  With the MCP server on (Settings → MCP Server), an assistant runs these
  commands through run_cli and works every tab of the window, generators
  included, through window_open, window_read, window_set and window_click.

${h('TERMINAL')}

  ${f('/help')}              Show this help
${inApp ? `  ${f('/clear')}             Clear the screen and start a new session
  ${f('/session-list')}      Open an earlier session
  Tab completes commands, map names, sizes and options.` : `  ${f('/clear')}             Clear the terminal
  ${f('/exit')}  ${f('/quit')}      Exit

${h('ENVIRONMENT')}

  FMT_USER_DATA   Override the userData path (default: platform-specific)`}

${h('NOTES')}

  mapsFolder and editorPath are read from your FMT settings automatically.
  Configure them in the app under ${d('Settings → Game Paths')}.
`);
}

// ═══════════════════════════════════════════════════════════════════════════════
// DISPATCH
// ═══════════════════════════════════════════════════════════════════════════════

async function dispatch(cmd, pos, flags) {
  switch (cmd) {
    case 'unpack':  await cmdUnpack(pos, flags);  break;
    case 'repack':  await cmdRepack(pos, flags);  break;
    case 'resize':  await cmdResize(pos, flags);  break;
    case 'preview': await cmdPreview(pos, flags); break;
    case 'symmetry': await cmdSymmetry(pos, flags); break;
    case 'rotate':  await cmdRotate(pos, flags);  break;
    case 'convert': await cmdConvert(pos, flags); break;
    case 'stars':   await cmdStars(pos, flags);   break;
    case 'biome':   await cmdBiome(pos, flags);   break;
    default: throw new Error(`Unknown command: "${cmd}"  —  type /help for valid commands`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// REPL
// ═══════════════════════════════════════════════════════════════════════════════

function printBanner() {
  const line = '─'.repeat(44);
  console.log(col(C.cyan,  `╭${line}╮`));
  console.log(col(C.cyan,  '│') + col(C.bold, `   ForgeMapToolkit  CLI  v${_version}`.padEnd(44)) + col(C.cyan, '│'));
  console.log(col(C.cyan,  `╰${line}╯`));
  console.log(col(C.gray,  '  Type /help for available commands.\n'));
}

async function startRepl() {
  printBanner();

  const rl = readline.createInterface({
    input:  process.stdin,
    output: process.stdout,
    prompt: col(C.cyan, 'fmt') + col(C.gray, ' › '),
  });

  rl.prompt();

  rl.on('line', async line => {
    const input = line.trim();
    if (!input) { rl.prompt(); return; }

    if (input === '/exit' || input === '/quit') {
      console.log(col(C.gray, 'Goodbye.'));
      rl.close(); process.exit(0);
    }
    if (input === '/help')  { printHelp();                              rl.prompt(); return; }
    if (input === '/clear') { process.stdout.write('\x1b[2J\x1b[0f'); printBanner(); rl.prompt(); return; }

    const tokens   = input.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
    const unquoted = tokens.map(t => t.replace(/^"|"$/g, ''));
    const { cmd, pos, flags } = parseArgs(unquoted);

    if (!cmd) { rl.prompt(); return; }

    try   { await dispatch(cmd, pos, flags); }
    catch (e) { err(e.message); }

    rl.prompt();
  });

  rl.on('close', () => process.exit(0));
}

// ═══════════════════════════════════════════════════════════════════════════════
// ENTRY POINT
// ═══════════════════════════════════════════════════════════════════════════════

async function main() {
  const { cmd, pos, flags } = parseArgs(process.argv.slice(2));

  if (cmd) {
    if (flags.help || flags.h) { printHelp(); process.exit(0); }
    try   { await dispatch(cmd, pos, flags); }
    catch (e) { err(e.message); process.exit(1); }
    return;
  }

  if (flags.help || flags.h) { printHelp(); process.exit(0); }

  startRepl();
}

// Only auto-run the REPL/one-shot entry point when invoked directly
// (`node cli.js ...`) — not when required as a module by the in-app
// terminal (electron/services/cli-runner.js), which drives dispatch() itself.
if (require.main === module) {
  main();
}

module.exports = { parseArgs, dispatch, printHelp, setActiveChild, getActiveChild };
