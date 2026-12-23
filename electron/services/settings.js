'use strict';
/**
 * settings.js — App settings, autosave, and their IPC handlers.
 *
 * Exports:
 *   SETTINGS_FILE, LIBRARIES_FILE, CIVILIANS_FILE, SCMAP_DIR, GITHUB_REPO
 *   readSettings(), writeSettings(s)
 *   scheduleAutosave(settings)
 *   syncAutosaveTask(settings), getGamedataPaths(settings)
 *   register(deps) — registers all settings + autosave IPC handlers
 *
 * Headless-compatible: wenn Electron nicht verfügbar ist, wird app.getPath('userData')
 * durch einen plattformspezifischen Fallback ersetzt. Explizit überschreibbar via
 * Umgebungsvariable FMT_USER_DATA.
 */

const path = require('path');
const fs   = require('fs');
const os   = require('os');
const { broadcast } = require('../infra/events');
const { grantPath } = require('../infra/security');
const { copyMapFolder, isAutosaveDue } = require('../infra/map-copy');
const { writeFileAtomic } = require('../infra/atomic-write');

// ═══════════════════════════════════════════════════════════════════════════════
// ELECTRON SHIM
// Lädt Electron-Deps nur wenn verfügbar. Im CLI-Kontext sind sie null.
// ═══════════════════════════════════════════════════════════════════════════════

let _app        = null;
let _ipcMain    = null;
let _dialog     = null;

try {
  const electron  = require('electron');
  _app            = electron.app;
  _ipcMain        = electron.ipcMain;
  _dialog         = electron.dialog;
} catch (_) {
  // Läuft headless — Electron nicht verfügbar
}

// userData-Pfad: explizite Env-Var > Electron > plattformspezifischer Fallback
function resolveUserDataPath() {
  if (process.env.FMT_USER_DATA) return process.env.FMT_USER_DATA;
  if (_app) {
    try { return _app.getPath('userData'); } catch (_) {}
  }
  // Plattform-Fallback (spiegelt Electrons Standardverhalten)
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'ForgeMapToolkit');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'ForgeMapToolkit');
  }
  return path.join(os.homedir(), '.config', 'ForgeMapToolkit');
}

const { log, LOG_LEVELS, setVerboseIpc } = require('../infra/logger');

// ═══════════════════════════════════════════════════════════════════════════════
// FILE PATHS
// ═══════════════════════════════════════════════════════════════════════════════

const USER_DATA      = resolveUserDataPath();
const SETTINGS_FILE  = path.join(USER_DATA, 'settings.json');
const LIBRARIES_FILE = path.join(USER_DATA, 'libraries.json');
const CIVILIANS_FILE = path.join(USER_DATA, 'civilians_custom_presets.json');
const SCMAP_DIR      = path.join(USER_DATA, 'scmap');
const GITHUB_REPO    = 'ForgeMapToolKit/ForgeMapToolkit';

// ═══════════════════════════════════════════════════════════════════════════════
// SETTINGS
// ═══════════════════════════════════════════════════════════════════════════════

const DEFAULT_SETTINGS = {
  faInstallPath:        '',
  fafPath:              '',
  mapsFolder:           '',
  mapName:              '',
  emitterBpFolder:      '',
  backupEnabled:        false,
  backupFolder:         '',
  maxBackups:           20,
  defaultMapSize:       '512',
  startTab:             null,
  defaultExportFormat:  'script',
  generateReadme:       true,
  defaultDecimalCoords: 2,
  defaultDecimalHeading:2,
  maxWorkers:           4,
  maxParallelFileReads: 2,
  verboseIpc:           false,
  hardwareAccel:        true,
  logLevel:             'info',
  devTools:             false,
  firstRun:             true,
  appVersion:           (_app ? _app.getVersion() : '0.0.0'),
  // Autosave
  autosaveEnabled:      false,
  autosaveInterval:     15,
  autosaveMapName:      '',
  autosavePath:         '',
  autosaveVersioned:    false,
  autosaveLastRun:      null,
  // MCP server (services/mcp-server.js): off until switched on
  mcpEnabled:           false,
  mcpPort:              39517,
  mcpAllowWrites:       false,
  // Interface and editing (renderer only)
  viewTexturePx:        1024,
  undoSteps:            100,
  mapPreviewView:       'last',
};

// Called with the new settings after every save (the MCP server listens).
const savedListeners = [];
function onSettingsSaved(fn) { savedListeners.push(fn); }

// The parsed file, kept until its size or time changes: the CLI and the
// autosave task write it from their own process. Callers get a copy.
let cached = null;   // { stamp, value }

function readSettings() {
  let stamp;
  try {
    const st = fs.statSync(SETTINGS_FILE);
    stamp = `${st.mtimeMs}|${st.size}`;
  } catch {
    return { ...DEFAULT_SETTINGS };   // no settings yet
  }
  if (cached?.stamp !== stamp) {
    let value = {};
    try {
      value = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      log.debug('Settings loaded from disk');
    } catch (e) {
      log.error('readSettings failed, using defaults:', e);
      // The next save replaces the file; what it held stays readable beside it.
      try { fs.copyFileSync(SETTINGS_FILE, `${SETTINGS_FILE}.unreadable`); } catch (_) {}
    }
    cached = { stamp, value };
  }
  return { ...DEFAULT_SETTINGS, ...structuredClone(cached.value) };
}

function writeSettings(s) {
  try {
    writeFileAtomic(SETTINGS_FILE, JSON.stringify(s, null, 2));
    cached = null;
    log.debug('Settings written to disk');
  } catch (e) {
    log.error('writeSettings failed:', e);
    throw e;
  }
}

const TEXT_SETTINGS = ['faInstallPath', 'fafPath', 'mapsFolder', 'emitterBpFolder', 'backupFolder',
  'autosavePath', 'autosaveMapName', 'editorPath'];

/** Throws on anything that would leave the app without usable settings. */
function checkSettings(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('Not a settings object');
  for (const key of TEXT_SETTINGS) {
    if (s[key] != null && typeof s[key] !== 'string') throw new Error(`Setting "${key}" must be text`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// AUTOSAVE
// ═══════════════════════════════════════════════════════════════════════════════

let _autosaveTimer = null;

async function runAutosave() {
  const s = readSettings();
  if (!s.autosaveEnabled || !s.mapsFolder || !s.autosaveMapName || !s.autosavePath) {
    log.debug('[autosave] skipped — not fully configured');
    return;
  }

  const src = path.join(s.mapsFolder, s.autosaveMapName);
  if (!fs.existsSync(src)) {
    log.warn(`[autosave] source folder not found: ${src}`);
    return;
  }

  try {
    const dest = copyMapFolder({
      mapsFolder: s.mapsFolder,
      mapName:    s.autosaveMapName,
      destFolder: s.autosavePath,
      versioned:  s.autosaveVersioned,
    });
    log.info(`[autosave] ${s.autosaveVersioned ? 'versioned copy' : 'copy'} → ${dest}`);

    const ts = new Date().toISOString();
    writeSettings({ ...readSettings(), autosaveLastRun: ts });
    notifyRenderer('autosave-complete', { success: true, ts });
  } catch (e) {
    log.error('[autosave] failed:', e);
    notifyRenderer('autosave-complete', { success: false, error: e.message });
    notifyRenderer('app-error', { title: 'Autosave Failed', message: e.message, type: 'error' });
  }
}

function scheduleAutosave(settings) {
  if (_autosaveTimer) { clearInterval(_autosaveTimer); _autosaveTimer = null; }
  if (!settings.autosaveEnabled || !settings.autosaveInterval) return;

  const intervalMs = settings.autosaveInterval * 60 * 1000;

  if (settings.autosaveLastRun) {
    const elapsed = Date.now() - new Date(settings.autosaveLastRun).getTime();
    if (elapsed >= intervalMs) {
      log.info(`[autosave] catch-up: ${Math.round(elapsed / 60000)} min since last run`);
      runAutosave();
    }
  }

  _autosaveTimer = setInterval(() => {
    // The scheduled task may have made the copy already.
    if (isAutosaveDue(readSettings())) runAutosave();
  }, intervalMs);

  log.info(`[autosave] scheduled every ${settings.autosaveInterval} min`);
}

// ── Windows Task Scheduler ────────────────────────────────────────────────────

const TASK_NAME = 'ForgeMapToolkit_Autosave';

// The task starts the toolkit itself with --autosave-run: main.js copies the
// map and quits before any window opens (services/autosave-runner.js). That
// needs no Node on the machine and works from inside app.asar.
function autosaveCommand() {
  const app = _app.isPackaged ? '' : ` "${_app.getAppPath()}"`;
  return `"${process.execPath}"${app} --autosave-run`;
}

async function syncAutosaveTask(settings) {
  if (!_app || process.platform !== 'win32') return;
  const { execFile }      = require('child_process');
  const { promisify }     = require('util');
  const execFileAsync     = promisify(execFile);

  const fullyConfigured = settings.autosaveEnabled
    && settings.mapsFolder
    && settings.autosaveMapName
    && settings.autosavePath;

  if (!fullyConfigured) {
    try {
      await execFileAsync('schtasks.exe', ['/Delete', '/TN', TASK_NAME, '/F'], { windowsHide: true });
      log.info('[autosave-task] removed');
    } catch (_) {}
    return;
  }

  const intervalMin = Math.max(1, Math.round(settings.autosaveInterval || 15));

  const args = [
    '/Create', '/F',
    '/TN', TASK_NAME,
    '/SC', 'MINUTE',
    '/MO', String(intervalMin),
    '/TR', autosaveCommand(),
  ];

  try {
    await execFileAsync('schtasks.exe', args, { windowsHide: true });
    log.info(`[autosave-task] registered — every ${intervalMin} min`);
  } catch (e) {
    log.error('[autosave-task] register failed:', e.message);
  }
}

// ── Helpers (werden von anderen Modulen genutzt) ──────────────────────────────

function getGamedataPaths(settings) {
  const paths = [];
  if (settings.faInstallPath) paths.push(settings.faInstallPath);
  if (settings.fafPath)       paths.push(settings.fafPath);
  return paths;
}

function notifyRenderer(channel, data) {
  broadcast(channel, data);
}

// ═══════════════════════════════════════════════════════════════════════════════
// IPC HANDLERS — nur registrieren wenn Electron verfügbar
// ═══════════════════════════════════════════════════════════════════════════════

function register(deps) {
  if (!_ipcMain) return; // headless — keine IPC-Handler registrieren

  _ipcMain.handle('settings-load', async () => readSettings());

  _ipcMain.handle('settings-save', async (event, newSettings) => {
    try {
      checkSettings(newSettings);
      const old = readSettings();
      writeSettings(newSettings);
      setVerboseIpc(newSettings.verboseIpc);

      if (newSettings.logLevel && LOG_LEVELS[newSettings.logLevel] !== undefined) {
        log.info(`Log level set to: ${newSettings.logLevel}`);
      }

      scheduleAutosave(newSettings);
      for (const fn of savedListeners) { try { fn(newSettings, old); } catch (e) { log.warn('[settings] listener failed:', e.message); } }
      syncAutosaveTask(newSettings).catch(e => log.warn('[autosave-task] sync failed:', e.message));

      const pathKeys     = ['faInstallPath', 'fafPath', 'emitterBpFolder'];
      const pathsChanged = pathKeys.some(k => old[k] !== newSettings[k]);
      const hasValidPath = newSettings.faInstallPath || newSettings.fafPath;

      if (deps && pathsChanged && hasValidPath) {
        log.info('Paths changed — triggering auto-scan');
        notifyRenderer('library-scan-started', {});
        const existing   = deps.readLibraries();
        const customTags = existing?.customEmitterTags || {};
        deps.runFullScan(newSettings, customTags)
          .then(libs => notifyRenderer('library-scan-complete', {
            success: true,
            counts: { emitters: libs.emitters.length, props: libs.props.length, units: libs.units.length },
          }))
          .catch(e => {
            log.error('Auto-scan failed:', e);
            notifyRenderer('library-scan-complete', { success: false, error: e.message });
          });
      }

      broadcast('settings-updated', newSettings);

      return { success: true };
    } catch (e) {
      log.error('settings-save failed:', e);
      return { success: false, error: e.message };
    }
  });

  _ipcMain.handle('settings-pick-folder', async (event, { title, defaultPath } = {}) => {
    const opts = { title: title || 'Select Folder', properties: ['openDirectory'] };
    if (defaultPath) opts.defaultPath = defaultPath;
    const { filePaths } = await _dialog.showOpenDialog(opts);
    if (filePaths?.length) { grantPath(filePaths[0]); return { success: true, path: filePaths[0] }; }
    return { success: false };
  });

  _ipcMain.handle('settings-get-version', async () => _app?.getVersion() ?? '0.0.0');

  _ipcMain.handle('autosave-run-now', async () => {
    await runAutosave();
    return { success: true };
  });

  _ipcMain.handle('autosave-get-status', async () => {
    const s = readSettings();
    return {
      enabled:   s.autosaveEnabled  || false,
      lastRun:   s.autosaveLastRun  || null,
      mapName:   s.autosaveMapName  || '',
      interval:  s.autosaveInterval || 15,
      versioned: s.autosaveVersioned || false,
    };
  });

  _ipcMain.handle('settings-pick-file', async (event, { title, filters }) => {
    const result = await _dialog.showOpenDialog({
      title:      title || 'Select File',
      filters:    filters || [{ name: 'All Files', extensions: ['*'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths.length) return { success: false };
    grantPath(result.filePaths[0]);
    return { success: true, path: result.filePaths[0] };
  });
}

module.exports = {
  SETTINGS_FILE,
  LIBRARIES_FILE,
  CIVILIANS_FILE,
  SCMAP_DIR,
  GITHUB_REPO,
  USER_DATA,
  readSettings,
  writeSettings,
  onSettingsSaved,
  scheduleAutosave,
  syncAutosaveTask,
  getGamedataPaths,
  register,
};
