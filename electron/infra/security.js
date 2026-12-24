'use strict';
/**
 * security.js — Path allowlist + IPC guard helpers.
 *
 * Exports:
 *   isPathAllowed(targetPath)                  — returns true when path is in an allowed root
 *   withPathGuard(pathExtractor, handler)       — wraps an IPC handler with path validation
 */

const path = require('path');
let _app = null;
try { _app = require('electron').app; } catch (_) {}

function _buildStaticRoots() {
  if (!_app) return [];
  try {
    return [
      _app.getPath('userData'),
      _app.getPath('temp'),
      _app.getAppPath(),
    ];
  } catch (_) { return []; }
}
const _STATIC_ALLOWED_ROOTS = _buildStaticRoots();

/**
 * Returns true if `targetPath` is inside one of the allowed roots.
 *
 * Allowed roots:
 *   Static:  userData, temp, appPath (bundle root — for reading bundled assets like public/emitter/)
 *   Dynamic: mapsFolder, fafPath, faInstallPath, backupFolder,
 *            emitterBpFolder, autosavePath  (read fresh from settings each call)
 *
 * Path traversal (../../etc/passwd) is blocked because path.resolve()
 * normalises the path before the startsWith() check.
 *
 * @param {string} targetPath
 * @param {() => object} readSettingsFn  — zero-arg function that returns the current settings object
 * @returns {boolean}
 */
// Paths the user picked in a native open/folder dialog this session. The
// dialog is the user's own choice of where the app may work, so a folder
// picked there (and everything under it) or a file picked there is allowed
// until the app quits. Only the main process adds to it, from a dialog's
// result: the renderer cannot grant itself a path.
const _granted = new Set();
function grantPath(p) {
  if (p && typeof p === 'string') _granted.add(path.resolve(p));
}

// Windows takes C:\Users and c:\users for the same folder, and the scanners
// hand out lower-case paths, so the comparison ignores case there.
const _comparable = (p) => {
  const full = path.resolve(p);
  return process.platform === 'win32' ? full.toLowerCase() : full;
};

/** `target` (already comparable) is `root` or lies below it. */
function _isInside(target, root) {
  const base = _comparable(root);
  return target === base || target.startsWith(base.endsWith(path.sep) ? base : base + path.sep);
}

function isPathAllowed(targetPath, readSettingsFn) {
  if (!targetPath || typeof targetPath !== 'string') return false;
  const target = _comparable(targetPath);

  for (const root of _granted) {
    if (_isInside(target, root)) return true;
  }

  // Static roots
  for (const root of _STATIC_ALLOWED_ROOTS) {
    if (_isInside(target, root)) return true;
  }

  // Dynamic roots from settings (loaded fresh — settings may change at runtime)
  try {
    const s = readSettingsFn();
    const dynamicRoots = [
      s.mapsFolder,
      s.fafPath,
      s.faInstallPath,
      s.backupFolder,
      s.emitterBpFolder,
      s.autosavePath,
      s.customPropsFolder,
      s.skyboxFolderPath,
    ].filter(Boolean);

    for (const root of dynamicRoots) {
      if (_isInside(target, root)) return true;
    }
  } catch (_) {}

  return false;
}

/**
 * Wraps an IPC handler with path validation.
 *
 * Usage:
 *   ipcMain.handle('write-file', withPathGuard(
 *     ({ filePath }) => [filePath],
 *     async (event, { filePath, content }) => { ... }
 *   ));
 *
 * @param {(args: object) => string[]} pathExtractor  — extracts paths from IPC args
 * @param {Function}                  handler         — the actual IPC handler
 * @param {() => object}              readSettingsFn  — settings reader (injected)
 * @param {{ warn: Function }}        log             — logger (injected)
 * @returns {Function}
 */
function withPathGuard(pathExtractor, handler, readSettingsFn, log) {
  return async (event, args) => {
    const paths = pathExtractor(args).filter(Boolean);
    for (const p of paths) {
      if (!isPathAllowed(p, readSettingsFn)) {
        log.warn('[security] Blocked file operation on disallowed path:', p);
        return { success: false, error: `Access denied: path not in allowed roots — ${p}` };
      }
    }
    return handler(event, args);
  };
}

// ── Exports ───────────────────────────────────────────────────────────────────
module.exports = { isPathAllowed, withPathGuard, grantPath };
