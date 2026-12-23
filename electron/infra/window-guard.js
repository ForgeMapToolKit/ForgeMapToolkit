'use strict';
/**
 * window-guard.js — keeps the app's windows on the app's own pages.
 *
 * Every window carries the preload bridge, so a page from elsewhere that gets
 * loaded into one could call the main process. Three things stop that: a
 * window cannot navigate away from the app, a link that opens a window goes
 * to the system browser, and an IPC call counts only when it comes from one
 * of the app's own pages (infra/logger.js asks isAppUrl for each).
 *
 * Exports:
 *   isAppUrl(url)          — a page of this app: the dev server or a file of the build
 *   openInBrowser(url)     — hands an http(s) address to the system browser, nothing else
 *   installWindowGuard()   — call once, before the first window
 */

const path = require('path');
const { fileURLToPath } = require('url');
const { app, session, shell } = require('electron');
const { DEV_ORIGIN } = require('../dev-server');
const { log } = require('./logger');

const APP_ROOT = path.resolve(__dirname, '..', '..');
const PAGE_DIRS = ['dist', 'electron'].map((d) => path.join(APP_ROOT, d) + path.sep);

function isAppUrl(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!app.isPackaged && u.origin === DEV_ORIGIN) return true;
  if (u.protocol !== 'file:') return false;
  try {
    const file = path.normalize(fileURLToPath(u)).toLowerCase();
    return PAGE_DIRS.some((d) => file.startsWith(d.toLowerCase()));
  } catch { return false; }   // file://host/… is no local file
}

function openInBrowser(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    log.warn('[window-guard] not opened, only http(s) addresses are:', u.protocol);
    return false;
  }
  shell.openExternal(u.href).catch((e) => log.warn('[window-guard] openExternal failed:', e.message));
  return true;
}

function installWindowGuard() {
  app.on('web-contents-created', (_event, contents) => {
    const stay = (event) => {
      if (event.isMainFrame === false || isAppUrl(event.url)) return;
      event.preventDefault();
      log.warn('[window-guard] navigation blocked:', event.url);
    };
    contents.on('will-navigate', stay);
    contents.on('will-redirect', stay);
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      openInBrowser(url);
      return { action: 'deny' };
    });
  });

  // Copying text is the only permission a page of the app asks for.
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write' && isAppUrl(contents?.getURL() || ''));
    });
  });
}

module.exports = { isAppUrl, openInBrowser, installWindowGuard };
