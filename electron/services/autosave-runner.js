/**
 * autosave-runner.js
 * ─────────────────────────────────────────────────────────────────────────────
 * One autosave without the app: the Windows Task Scheduler starts the toolkit
 * with --autosave-run (services/settings.js autosaveCommand), and main.js calls
 * run() and quits before a window opens. No Electron dependency.
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const { copyMapFolder, isAutosaveDue } = require('../infra/map-copy');
const { writeFileAtomic } = require('../infra/atomic-write');

/** Copies the map set in userDataDir/settings.json; returns the exit code. */
function run(userDataDir) {
  const SETTINGS_FILE = path.join(userDataDir, 'settings.json');
  const LOG_FILE      = path.join(userDataDir, 'autosave-runner.log');

  // ── Tiny logger ───────────────────────────────────────────────────────────────
  function log(msg) {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    try { fs.appendFileSync(LOG_FILE, line + '\n'); } catch (_) {}
  }

  // ── Read settings ─────────────────────────────────────────────────────────────
  let settings;
  try {
    settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch (e) {
    log(`ERROR: Could not read settings.json: ${e.message}`);
    return 1;
  }

  if (!settings.autosaveEnabled) {
    log('Autosave is disabled — nothing to do.');
    return 0;
  }
  if (!isAutosaveDue(settings)) return 0;   // the open toolkit made the copy

  const { mapsFolder, autosaveMapName, autosavePath, autosaveVersioned } = settings;

  if (!mapsFolder || !autosaveMapName || !autosavePath) {
    log('ERROR: Autosave not fully configured (missing mapsFolder, autosaveMapName, or autosavePath).');
    return 1;
  }

  const src = path.join(mapsFolder, autosaveMapName);
  if (!fs.existsSync(src)) {
    log(`ERROR: Source folder not found: ${src}`);
    return 1;
  }

  // ── Run ───────────────────────────────────────────────────────────────────────
  try {
    const dest = copyMapFolder({
      mapsFolder, mapName: autosaveMapName, destFolder: autosavePath, versioned: autosaveVersioned,
    });
    log(`${autosaveVersioned ? 'Versioned' : 'Overwrite'} copy → ${dest}`);

    // Write lastRun back to settings.json so the UI shows the correct time
    // (read again: the toolkit may have saved while the map was copied)
    const now = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    now.autosaveLastRun = new Date().toISOString();
    writeFileAtomic(SETTINGS_FILE, JSON.stringify(now, null, 2));
    log('Done — lastRun updated.');
    return 0;
  } catch (e) {
    log(`ERROR during copy: ${e.message}`);
    return 1;
  }
}

module.exports = { run };
