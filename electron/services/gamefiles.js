'use strict';
/**
 * gamefiles.js — one way to read a file out of a Supreme Commander installation.
 *
 * A game path (`/env/Evergreen/props/Rock01_lod0.scm`) can live in three places,
 * and which one wins depends on context: a map's own folder shadows the stock
 * asset of the same name, and the stock asset itself sits inside a `.scd` — a
 * plain ZIP — rather than loose on disk.
 *
 *   resolveGameFile('/units/UEL0201/UEL0201_lod0.scm', settings, null,
 *                   { prefer: ['units.'] })   → Buffer | null
 *
 * `prefer` only reorders the archive search. Props live in `env.scd`, units in
 * `units.scd`, textures in `textures.scd`; naming the likely one first turns a
 * scan of every archive into a single hit. It is a hint, never a filter — an
 * asset that has been moved is still found, just later.
 *
 * Every service that reads game assets goes through here.
 */

const path  = require('path');
const fs    = require('fs');
const { openArchive } = require('../infra/archives');
const { log } = require('../infra/logger');
const { SCMAP_DIR, getGamedataPaths } = require('./settings');

const isAbsolute = (p) => /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('\\\\');

// infra/archives keeps each archive's directory keyed on size + mtime, so a
// re-scan after the user patches their install picks the new file up
// without a restart.
const loadZip = (file) => openArchive(file);

/**
 * A game path without its leading slash and with '..' resolved: grouped props
 * name '/env/x/Groups/../y.dds'. Null when it points above the root: joined
 * onto a folder, it would leave that folder.
 */
function relativeGamePath(p) {
  const rel = path.posix.normalize(String(p || '').replace(/\\/g, '/').replace(/^\/+/, ''));
  return !rel || rel === '.' || rel === '..' || rel.startsWith('../') || rel.includes(':') ? null : rel;
}
const isFolderName = (name) => !!name && name !== '.' && name !== '..' && !/[\\/:]/.test(name);

/** The gamedata archives of one install root, likely candidates first. */
function archivesIn(installRoot, prefer) {
  const dir = fs.existsSync(path.join(installRoot, 'gamedata'))
    ? path.join(installRoot, 'gamedata')
    : installRoot;
  let files = [];
  try {
    files = fs.readdirSync(dir).filter(f => /\.(scd|zip|nx2)$/i.test(f));
  } catch (_) { return []; }

  const isPreferred = (f) => prefer.some(p => f.toLowerCase().startsWith(p.toLowerCase()));
  return [
    ...files.filter(isPreferred),
    ...files.filter(f => !isPreferred(f)),
  ].map(f => path.join(dir, f));
}

const loose = (file) => ({ bytes: fs.readFileSync(file), stock: false });

/**
 * Read a game asset by its in-game path.
 *
 * @param {string} filePath   `/env/…/x.scm`, or an absolute path on disk
 * @param {object} settings   the settings object (for mapsFolder + install roots)
 * @param {string|null} mapName  when set, that map's folder is searched first
 * @param {{prefer?: string[]}} opts  archive-name prefixes to try first
 * @returns {Promise<{bytes: Buffer, stock: boolean}|null>}  null when the asset is
 *   nowhere to be found; stock: read from the game's archives, so it stays the
 *   same for the session, unlike a file of the map being worked on
 */
async function findGameFile(filePath, settings, mapName = null, opts = {}) {
  const prefer = opts.prefer || [];
  const p = String(filePath || '').replace(/\\/g, '/').trim();
  if (!p) return null;

  if (isAbsolute(p)) {
    try { return fs.existsSync(p) ? loose(p) : null; } catch (_) { return null; }
  }

  const rel = relativeGamePath(p);
  if (!rel) return null;

  // 1. Loose on disk, next to a map. `/maps/<name>/…` names its own map;
  //    otherwise the caller's current map is the one that may shadow.
  const candidates = [];
  const mapsMatch = /^maps\/([^/]+)\/(.+)$/i.exec(rel);
  if (mapsMatch) {
    const [, mName, rest] = mapsMatch;
    candidates.push(path.join(SCMAP_DIR, mName, rest));
    if (settings.mapsFolder) candidates.push(path.join(settings.mapsFolder, mName, rest));
  }
  if (isFolderName(mapName)) {
    candidates.push(path.join(SCMAP_DIR, mapName, rel));
    if (settings.mapsFolder) candidates.push(path.join(settings.mapsFolder, mapName, rel));
  }
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return loose(c); } catch (_) {}
  }

  // 2. Loose on disk inside the install (modded/unpacked installs).
  for (const root of getGamedataPaths(settings)) {
    const file = path.join(root, rel);
    try { if (fs.existsSync(file)) return loose(file); } catch (_) {}
  }

  // 3. The gamedata archives.
  for (const root of getGamedataPaths(settings)) {
    for (const archive of archivesIn(root, prefer)) {
      try {
        const zip = await loadZip(archive);
        const entry = zip.find(rel);
        if (entry && !entry.dir) return { bytes: await zip.read(entry), stock: true };
      } catch (e) {
        log.warn(`[gamefiles] unreadable archive ${path.basename(archive)}: ${e.message}`);
      }
    }
  }

  return null;
}

/** findGameFile's bytes alone: Buffer, or null. */
const resolveGameFile = async (...args) => (await findGameFile(...args))?.bytes ?? null;

module.exports = { resolveGameFile, findGameFile, isAbsolute, relativeGamePath, isFolderName };
