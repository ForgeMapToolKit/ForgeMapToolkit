'use strict';
/**
 * infra/events.js — the one way the main process pushes an event to the
 * renderer. Services call broadcast(channel, payload); the channel must be
 * an `events` entry of electron/ipc/contract.js, or the preload drops it.
 *
 * A reply to the window that asked (event.sender.send in a handler) is not
 * an event and does not go through here.
 *
 * Loads without Electron (the CLI and the autosave runner use the same
 * services from plain Node); broadcast is then a no-op.
 */
let BrowserWindow = null;
try { ({ BrowserWindow } = require('electron')); } catch (_) { /* plain Node */ }

function broadcast(channel, payload) {
  if (!BrowserWindow || typeof BrowserWindow.getAllWindows !== 'function') return;
  for (const win of BrowserWindow.getAllWindows()) {
    try { if (!win.isDestroyed()) win.webContents.send(channel, payload); } catch (_) { /* window closing */ }
  }
}

module.exports = { broadcast };
