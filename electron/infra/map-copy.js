'use strict';
/**
 * map-copy.js — the autosave copy of a map folder, shared by the app
 * (services/settings.js) and the scheduled task (services/autosave-runner.js),
 * so both keep to the same rules: the map itself is never touched, and the
 * last copy goes only once the new one is complete.
 *
 * No electron here: the scheduled task runs in plain Node.
 *
 * Exports:
 *   copyMapFolder({ mapsFolder, mapName, destFolder, versioned }) → path of the copy
 *   isAutosaveDue(settings) → whether the last copy is an interval old
 */

const fs   = require('fs');
const path = require('path');

/** The real path, links resolved, also when its last parts do not exist yet. */
function realPath(p) {
  const full = path.resolve(p);
  try {
    return fs.realpathSync.native(full);
  } catch (e) {
    const parent = path.dirname(full);
    if (e.code !== 'ENOENT' || parent === full) throw e;
    return path.join(realPath(parent), path.basename(full));
  }
}

const comparable = (p) => (process.platform === 'win32' ? realPath(p).toLowerCase() : realPath(p));

/** True when `child` is `parent` or lies somewhere under it. */
function isSameOrInside(child, parent) {
  const rel = path.relative(comparable(parent), comparable(child));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

const isPlainName = (name) => name !== '.' && name !== '..' && path.basename(name) === name;

// Not fs.cpSync: it takes the whole process down on Windows when a path holds
// a character like "ü".
function copyInto(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyInto(a, b);
    else fs.copyFileSync(a, b);
  }
}

function copyMapFolder({ mapsFolder, mapName, destFolder, versioned }) {
  if (!isPlainName(mapName)) throw new Error(`Autosave needs the map's folder name, not a path: ${mapName}`);
  const src = path.join(mapsFolder, mapName);
  const stamp  = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const target = path.join(destFolder, versioned ? `${mapName}_${stamp}` : mapName);

  if (isSameOrInside(target, src) || isSameOrInside(src, target)) {
    throw new Error(`The autosave destination would overwrite the map itself (${src}). Choose another Destination in Settings → Autosave.`);
  }

  fs.mkdirSync(destFolder, { recursive: true });
  const work = fs.mkdtempSync(path.join(destFolder, '.fmt-autosave-'));
  const old  = path.join(work, 'old');
  try {
    const fresh = path.join(work, 'new');
    copyInto(src, fresh);
    const hadOld = fs.existsSync(target);
    if (hadOld) fs.renameSync(target, old);
    try {
      fs.renameSync(fresh, target);
    } catch (e) {
      if (hadOld) fs.renameSync(old, target);
      throw e;
    }
  } finally {
    // The last copy is still in here only if it could not be put back: keep it then.
    if (!fs.existsSync(old) || fs.existsSync(target)) fs.rmSync(work, { recursive: true, force: true });
  }
  return target;
}

/**
 * The open toolkit's timer and the scheduled task both ask before copying, so
 * together they make one copy per interval. Half a minute of slack: neither
 * fires to the second.
 */
function isAutosaveDue({ autosaveLastRun, autosaveInterval }) {
  const last = Date.parse(autosaveLastRun || '');
  const interval = Math.max(1, Number(autosaveInterval) || 15) * 60_000;
  return !(Date.now() - last < interval - 30_000);
}

module.exports = { copyMapFolder, isAutosaveDue };
