'use strict';
/**
 * scmap-convert.js — Rewrite a map's .scmap into another format version.
 *
 * Covers: scmapv-inspect, scmapv-plan, scmapv-convert
 *
 * The format work is entirely in utils/scmapVersion.js, which knows what the three
 * shipped versions store differently; this module is the part that touches disk —
 * finding the file, deciding whether the result may overwrite it, and keeping a
 * copy of what was there before.
 *
 * Unlike the resizer and the rotator this does NOT go through unpack → patch →
 * pack. Those two rewrite the unpacked products (heightmap.raw, data.lua) and need
 * a folder to work in; a version conversion changes the *layout* of the binary and
 * nothing inside it, so it reads the file, reshapes the parsed map and writes it
 * straight back. Round-tripping it through an unpacked folder would add a Lua
 * serialise/parse cycle to every field for no gain.
 *
 * Exports (headless-nutzbar):
 *   inspectScmap({ scmapPath })
 *   planConvert({ scmapPath, targetVersion })
 *   convertScmap({ scmapPath, targetVersion, backup })
 *
 *   register() — registriert alle IPC-Handler (nur im Electron-Kontext)
 */

const path = require('path');
const fs   = require('fs');
const { log } = require('../infra/logger');
const { readSettings } = require('./settings');
const scmapUtils   = require('../infra/scmap-files');
const scmapVersion = require('../domain/scmap-version');

// Electron-Deps nur laden wenn verfügbar
let _ipcMain = null;
try { _ipcMain = require('electron').ipcMain; } catch (_) {}

const { withPathGuard: _withPathGuardBase } = require('../infra/security');
function withPathGuard(pathExtractor, handler) {
  return _withPathGuardBase(pathExtractor, handler, readSettings, log);
}

// ═══════════════════════════════════════════════════════════════════════════
// KERN-FUNKTIONEN (headless-nutzbar, kein IPC/Electron)
// ═══════════════════════════════════════════════════════════════════════════

// ── inspectScmap ─────────────────────────────────────────────────────────────
// What version this file is, read from its header alone. A 1024 map runs to
// fifteen megabytes and the tab asks this on every keystroke of the map name, so
// it must not parse the whole thing.
function inspectScmap({ scmapPath }) {
  if (!scmapPath || !fs.existsSync(scmapPath)) {
    return { success: false, error: `No .scmap at: ${scmapPath}` };
  }

  const info = scmapUtils.readScmapSize(scmapPath);
  if (info.error) return { success: false, error: info.error };

  const convertible = scmapVersion.CONVERTIBLE_VERSIONS.includes(info.version);
  return {
    success: true,
    version:  info.version,
    width:    info.width,
    height:   info.height,
    square:   info.square,
    fileSize: fs.statSync(scmapPath).size,
    convertible,
    // A version outside the three is not a corrupt file, it is one this toolkit has
    // never been able to read — say which so the tab can explain rather than fail.
    error: convertible ? undefined
      : `This map is version ${info.version}. The toolkit reads ` +
        `${scmapVersion.CONVERTIBLE_VERSIONS.join(', ')} — the only versions that occur in ` +
        `shipped content — so there is nothing it can convert.`,
  };
}

// ── planConvert ──────────────────────────────────────────────────────────────
// Everything the conversion would change, without changing it. Parses the map for
// real: which fields are lost depends on what this map has in them, so a plan
// derived from the version numbers alone would be a guess.
function planConvert({ scmapPath, targetVersion }) {
  try {
    if (!scmapPath || !fs.existsSync(scmapPath)) {
      return { success: false, error: `No .scmap at: ${scmapPath}` };
    }
    const data = scmapUtils.readDatastream(fs.readFileSync(scmapPath));
    const plan = scmapVersion.planConversion(data, targetVersion);
    return {
      success: true,
      from:   plan.from,
      to:     plan.to,
      notes:  plan.notes,
      width:  data.size[0],
      height: data.size[1],
    };
  } catch (err) {
    log.warn(`[scmapv] Plan failed for ${scmapPath}: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// ── backupPathFor ────────────────────────────────────────────────────────────
// "Hades_Dust.scmap" converted away from v56 is kept as "Hades_Dust.v56.scmap.bak".
// Numbered if one is already there: a second conversion must not eat the copy of
// the original that the first one made.
function backupPathFor(scmapPath, fromVersion) {
  const base = `${scmapPath}.v${fromVersion}.bak`;
  if (!fs.existsSync(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const numbered = `${scmapPath}.v${fromVersion}.${i}.bak`;
    if (!fs.existsSync(numbered)) return numbered;
  }
  throw new Error(`Cannot make a backup beside ${path.basename(scmapPath)} — 999 already exist.`);
}

// ── convertScmap ─────────────────────────────────────────────────────────────
// Rewrite the file in place at the target version.
//
// The map folder is not versioned here and no Lua is touched: the caller decides
// whether this runs on the map itself or on a duplicate it made first, which is
// the same split the rotator uses. What this does guarantee is that the file on
// disk is never a half-written one — the result goes to a temp file beside it and
// is renamed over the original, so a failure mid-write leaves the map as it was.
function convertScmap({ scmapPath, targetVersion, backup = true }) {
  try {
    if (!scmapPath || !fs.existsSync(scmapPath)) {
      return { success: false, error: `No .scmap at: ${scmapPath}` };
    }

    const src = fs.readFileSync(scmapPath);
    const res = scmapVersion.convertScmapBuffer(src, targetVersion);

    if (res.unchanged) {
      return { success: false, error: `The map is already version ${targetVersion}.`,
               from: res.from, to: res.to, notes: res.notes };
    }

    let backupPath = null;
    if (backup) {
      backupPath = backupPathFor(scmapPath, res.from);
      fs.copyFileSync(scmapPath, backupPath);
    }

    const tmp = `${scmapPath}.converting`;
    fs.writeFileSync(tmp, res.buffer);
    fs.renameSync(tmp, scmapPath);

    log.info(`[scmapv] ${path.basename(scmapPath)}: v${res.from} -> v${res.to} ` +
             `(${res.bytesBefore} -> ${res.bytesAfter} bytes)` +
             (backupPath ? `, original kept as ${path.basename(backupPath)}` : ''));

    return {
      success: true,
      from: res.from, to: res.to,
      notes: res.notes,
      bytesBefore: res.bytesBefore,
      bytesAfter:  res.bytesAfter,
      width: res.width, height: res.height,
      backupPath,
      scmapPath,
    };
  } catch (err) {
    log.warn(`[scmapv] Convert failed for ${scmapPath}: ${err.message}`);
    // A failed write leaves the temp file behind; it is not the map, so it goes.
    try { fs.unlinkSync(`${scmapPath}.converting`); } catch (_) {}
    return { success: false, error: err.message };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// IPC HANDLER REGISTRATION (nur im Electron-Kontext)
// ═══════════════════════════════════════════════════════════════════════════

function register() {
  if (!_ipcMain) return;

  _ipcMain.handle('scmapv-inspect', withPathGuard(
    ({ scmapPath }) => [scmapPath],
    async (event, args) => inspectScmap(args)
  ));

  _ipcMain.handle('scmapv-plan', withPathGuard(
    ({ scmapPath }) => [scmapPath],
    async (event, args) => planConvert(args)
  ));

  _ipcMain.handle('scmapv-convert', withPathGuard(
    ({ scmapPath }) => [scmapPath],
    async (event, args) => convertScmap(args)
  ));
}

module.exports = {
  register,
  // Headless-API
  inspectScmap,
  planConvert,
  convertScmap,
  backupPathFor,
};
