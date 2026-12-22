'use strict';

/**
 * backup.js — Settings → Backup → "Backup before overwrite".
 *
 * Every handler that replaces or deletes a file of the user's calls
 * backupBeforeOverwrite(filePath) first. With the setting on and a backup
 * folder set, an existing file is copied there as <name>_<timestamp><ext>;
 * copies of that same file name beyond "Max Backups Kept" go, oldest first
 * (0 keeps all). The app's own working files under userData (unpacked maps,
 * caches) are not backed up.
 *
 * Never throws: a backup that fails is logged and the write goes ahead, as
 * every write did before backups were wired.
 */

const fs   = require('fs');
const path = require('path');
const { log } = require('../infra/logger');
const { readSettings, USER_DATA } = require('./settings');

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function backupSettings() {
  try {
    const s = readSettings();
    return s.backupEnabled && s.backupFolder ? s : null;
  } catch {
    return null;
  }
}

const isInside = (child, parent) => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

/** Write one backup copy (from a file, or from given content) and prune. */
function store(settings, sourcePath, write, sameAs) {
  const ext  = path.extname(sourcePath);
  const base = path.basename(sourcePath, ext);
  fs.mkdirSync(settings.backupFolder, { recursive: true });
  // Only copies of this file name: "<base>_<ISO stamp><ext>". A prefix
  // match would also count map_save.lua's copies as map.scmap's.
  const own = new RegExp(`^${escapeRe(base)}_\\d{4}-\\d{2}-\\d{2}T[\\d-]+Z${escapeRe(ext)}$`, 'i');
  const ownCopies = () => fs.readdirSync(settings.backupFolder).filter((f) => own.test(f)).sort();

  // The newest copy already holds these bytes: one tool run that rewrites
  // a file in two steps, or a second run on an unchanged file.
  const newest = ownCopies().pop();
  if (newest && sameAs && sameAs(path.join(settings.backupFolder, newest))) return null;

  const dest = path.join(settings.backupFolder, `${base}_${stamp()}${ext}`);
  write(dest);
  log.info('Backup created:', dest);

  const max = Number(settings.maxBackups) || 0;
  if (max > 0) {
    const files = ownCopies();
    while (files.length > max) {
      const removed = files.shift();
      fs.unlinkSync(path.join(settings.backupFolder, removed));
      log.debug('Old backup removed:', removed);
    }
  }
  return dest;
}

const sameBytes = (a, b) => {
  try {
    if (fs.statSync(a).size !== fs.statSync(b).size) return false;
    return fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
};

/**
 * Back up filePath if it exists and backups are on. Returns the backup's path,
 * or null when nothing was copied. With incomingPath (a copy about to land on
 * filePath) a file that already holds those bytes is not copied again: a
 * pack writes the map's .scmap and the tab then copies the same bytes over
 * it, and a second copy would only push a real backup out of the count.
 */
function backupBeforeOverwrite(filePath, incomingPath) {
  try {
    if (!filePath) return null;
    const settings = backupSettings();
    if (!settings) return null;
    if (isInside(filePath, USER_DATA) || isInside(filePath, settings.backupFolder)) return null;
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    if (incomingPath && sameBytes(filePath, incomingPath)) return null;
    return store(settings, filePath, (dest) => fs.copyFileSync(filePath, dest), (copy) => sameBytes(copy, filePath));
  } catch (e) {
    log.warn('Backup before overwrite failed (writing anyway):', filePath, e.message);
    return null;
  }
}

/** Back up a map folder's own .lua files (save, scenario, script) before a tool rewrites them. */
function backupMapLua(mapFolder) {
  try {
    if (!mapFolder || !backupSettings() || !fs.existsSync(mapFolder)) return [];
    return fs.readdirSync(mapFolder)
      .filter((f) => /_(save|scenario|script)\.lua$/i.test(f))
      .map((f) => backupBeforeOverwrite(path.join(mapFolder, f)))
      .filter(Boolean);
  } catch (e) {
    log.warn('Backup of map .lua files failed:', mapFolder, e.message);
    return [];
  }
}

/** The 'backup-file' channel: back up given content under sourcePath's name. */
function backupContent(sourcePath, content) {
  const settings = backupSettings();
  if (!settings) return { success: false, reason: 'disabled' };
  try {
    const dest = store(settings, sourcePath || 'backup.lua', (d) => fs.writeFileSync(d, content),
      (copy) => { try { return fs.readFileSync(copy).equals(Buffer.from(content)); } catch { return false; } });
    return { success: true, path: dest, unchanged: dest === null };
  } catch (e) {
    log.error('backup-file failed:', e);
    return { success: false, error: e.message };
  }
}

module.exports = { backupBeforeOverwrite, backupMapLua, backupContent };
