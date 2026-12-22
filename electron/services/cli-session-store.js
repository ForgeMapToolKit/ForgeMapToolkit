'use strict';
/**
 * cli-session-store.js — persistence for saved CLI terminal sessions.
 *
 * Exposes:
 *   cli-session-list  {}              → [{ id, startedAt, endedAt, lineCount, preview }]  (newest first, no `lines`)
 *   cli-session-load  { id }          → { id, startedAt, endedAt, lineCount, preview, lines } | null
 *   cli-session-save  { meta, lines } → true
 *
 * Backs onto a single cli-sessions.json in app.getPath('userData'), capped
 * at MAX_SESSIONS entries (oldest dropped first). Same shape of module as
 * cli-runner.js: handlers register themselves at require-time, register()
 * is just the hook main.js's module loader calls.
 *
 * Every read-modify-write runs one after the other (queue below), and a
 * write goes to a temporary file that then replaces the real one: two saves
 * at once used to write into the same file, leaving the tail of the longer
 * one behind the shorter one, and the next read dropped every session.
 * A file that still does not parse is kept as cli-sessions.json.bad.
 */

const fs = require('fs/promises');
const path = require('path');
const { app, ipcMain } = require('electron');
const { log } = require('../infra/logger');

const MAX_SESSIONS = 50;
const filePath = () => path.join(app.getPath('userData'), 'cli-sessions.json');

// ── helpers ───────────────────────────────────────────────────────────────────

let queue = Promise.resolve();
/** Run fn after every store access before it; one at a time. */
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function readAll() {
  let raw;
  try {
    raw = await fs.readFile(filePath(), 'utf-8');
  } catch (e) {
    if (e.code !== 'ENOENT') log.error('[cli-session-store] read failed:', e);
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    log.error('[cli-session-store] cli-sessions.json does not parse, kept as .bad:', e.message);
    await fs.rename(filePath(), filePath() + '.bad').catch(() => {});
    return [];
  }
}

async function writeAll(sessions) {
  const tmp = filePath() + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(sessions, null, 2), 'utf-8');
  await fs.rename(tmp, filePath());
}

// ── cli-session-list ──────────────────────────────────────────────────────────

ipcMain.handle('cli-session-list', () => serial(async () => {
  const sessions = await readAll();
  return sessions
    .map(({ lines: _lines, ...meta }) => meta) // strip lines — the picker only needs metadata
    .sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt));
}));

// ── cli-session-load ──────────────────────────────────────────────────────────

ipcMain.handle('cli-session-load', (_event, { id }) => serial(async () => {
  const sessions = await readAll();
  return sessions.find(s => s.id === id) || null;
}));

// ── cli-session-save ──────────────────────────────────────────────────────────

ipcMain.handle('cli-session-save', (_event, { meta, lines }) => serial(async () => {
  try {
    const sessions = await readAll();
    const next = [{ ...meta, lines }, ...sessions.filter(s => s.id !== meta.id)]
      .sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt))
      .slice(0, MAX_SESSIONS);
    await writeAll(next);
    return true;
  } catch (e) {
    log.error('[cli-session-store] save failed:', e);
    return false;
  }
}));

function register() { /* handlers registered above at module load */ }
module.exports = { register };
