'use strict';
// ═══════════════════════════════════════════════════════════════════════════════
// electron/services/editor-bridge.js
//
// Named Pipe client — ForgeMapToolkit ↔ FAF Map Editor Live Bridge.
// Runs entirely in the Main Process. The Renderer never touches net directly.
//
// State machine:
//   disconnected → connecting → (mismatch | live)
//                      ↓ ↑
//                   waiting      editor not reachable; retried every 2 s
//   any → disconnected           only on bridge-disconnect
//
// While connected, the handshake is repeated every 3 s: the editor has no way
// to announce that it loaded another map, so this is how the state follows it.
//
// Map names match without their version suffix when one side has none:
// "Tartaron" matches the editor's "Tartaron.v0006".
//
// IPC channels exposed (registered at bottom, called from preload allowlist):
//   INVOKE  'bridge-connect'          { mapName } → void   (start / restart)
//   INVOKE  'bridge-disconnect'       ()          → void
//   INVOKE  'bridge-send-snapshot'    { payload } → void
//   LISTEN  'bridge-state-changed'    { state, loadedMap? }
// ═══════════════════════════════════════════════════════════════════════════════

const net      = require('net');
const { ipcMain } = require('electron');
const { broadcast } = require('../infra/events');
const { log } = require('../infra/logger');

const PIPE_PATH      = '\\\\.\\pipe\\ForgeMapToolkit.EditorBridge';
const RECONNECT_MS   = 2000;
const REHANDSHAKE_MS = 3000;
const MAX_MSG_BYTES  = 1_048_576; // 1 MB sanity cap

// ── State ────────────────────────────────────────────────────────────────────

/** @type {'disconnected'|'connecting'|'waiting'|'mismatch'|'live'} */
let state        = 'disconnected';
let currentMap   = '';          // mapName sent with bridge-connect
let loadedMap    = '';          // mapName the Editor reports
let socket       = null;        // active net.Socket
let reconnTimer  = null;        // setTimeout handle for reconnect loop
let intentional  = false;       // true when bridge-disconnect was called
let rehandshake  = null;        // setInterval handle while connected
let lastError    = '';          // last socket error code, to log a repeat only once
let attempts     = 0;           // connect attempts since the last success

// Framing state
let recvBuf      = Buffer.alloc(0);

// ── Helpers ──────────────────────────────────────────────────────────────────

let lastBroadcast = '';
function setState(next, extra = {}) {
  state = next;
  const msg = { state, loadedMap: extra.loadedMap ?? loadedMap, attempts };
  // The repeated handshake would otherwise re-announce the same state every 3 s.
  const key = `${msg.state}|${msg.loadedMap}|${state === 'waiting' ? '' : attempts}`;
  if (key === lastBroadcast) return;
  lastBroadcast = key;
  broadcast('bridge-state-changed', msg);
}

const stripVersion = (name) => String(name || '').replace(/\.v\d+$/i, '');
const hasVersion = (name) => /\.v\d+$/i.test(String(name || ''));
/** Same map, allowing the version suffix to be left out on either side. */
function sameMap(wanted, loaded) {
  if (!wanted || !loaded) return false;
  const a = String(wanted).toLowerCase(), b = String(loaded).toLowerCase();
  if (a === b) return true;
  if (!hasVersion(a) || !hasVersion(b)) return stripVersion(a) === stripVersion(b);
  return false;
}

// ── Framing — encode ─────────────────────────────────────────────────────────

function encodeMessage(obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const prefix = Buffer.allocUnsafe(4);
  prefix.writeUInt32LE(body.length, 0);
  return Buffer.concat([prefix, body]);
}

// ── Framing — decode (streaming) ────────────────────────────────────────────
// Called each time socket emits 'data'. Appends to recvBuf and dispatches
// every complete message. Handles fragmentation and message coalescing.

function onData(chunk) {
  recvBuf = Buffer.concat([recvBuf, chunk]);

  while (recvBuf.length >= 4) {
    const msgLen = recvBuf.readUInt32LE(0);

    if (msgLen === 0 || msgLen > MAX_MSG_BYTES) {
      log.error('[EditorBridge] Implausible message length', msgLen, '— resetting connection');
      cleanup(false);
      scheduleReconnect();
      return;
    }

    if (recvBuf.length < 4 + msgLen) break; // wait for more data

    const body = recvBuf.slice(4, 4 + msgLen).toString('utf8');
    recvBuf    = recvBuf.slice(4 + msgLen);

    try {
      dispatchMessage(JSON.parse(body));
    } catch (e) {
      log.error('[EditorBridge] Failed to parse message:', e.message);
    }
  }
}

// ── Message dispatch ─────────────────────────────────────────────────────────

let lastLoggedMap = '';

function dispatchMessage(msg) {
  log.debug('[EditorBridge] Received message:', JSON.stringify(msg));

  switch (msg.type) {
    case 'handshake.response': {
      loadedMap = msg.loadedMap ?? '';
      // Older editor builds compare names exactly, so check here as well.
      const ok = msg.ok || sameMap(currentMap, loadedMap);
      const next = ok ? 'live' : 'mismatch';
      if (next !== state || loadedMap !== lastLoggedMap) {
        if (ok) log.info('[EditorBridge] Live — editor has', loadedMap);
        else log.warn('[EditorBridge] Map mismatch — editor has', JSON.stringify(loadedMap), 'expected', JSON.stringify(currentMap));
        lastLoggedMap = loadedMap;
      }
      setState(next, { loadedMap });
      break;
    }

    case 'map.mismatch':
      // Sent by the editor right before a failed handshake.response; the
      // response decides the state.
      break;

    default:
      log.warn('[EditorBridge] Unknown message type:', msg.type, '— full payload:', JSON.stringify(msg));
  }
}

// ── Connect ──────────────────────────────────────────────────────────────────

function connect(mapName) {
  if (socket) cleanup(false); // drop existing socket before reconnecting

  const fresh = mapName !== currentMap || state === 'disconnected';
  currentMap  = mapName;
  intentional = false;
  loadedMap   = '';
  attempts++;
  // Retries while the editor is away stay in 'waiting' instead of flickering
  // between connecting and disconnected every two seconds.
  if (fresh || state !== 'waiting') setState('connecting');
  if (fresh) log.info('[EditorBridge] Connecting for map', JSON.stringify(mapName));

  const s = net.connect(PIPE_PATH);
  socket = s;

  s.on('connect', () => {
    log.debug('[EditorBridge] Pipe connected, sending handshake.request');
    recvBuf = Buffer.alloc(0);
    attempts = 0;
    lastError = '';
    handshake();
    clearInterval(rehandshake);
    rehandshake = setInterval(handshake, REHANDSHAKE_MS);
  });

  s.on('data', chunk => {
    onData(chunk);
  });

  const lost = (err) => {
    cleanup(false);
    if (intentional) return;
    if (err) {
      // ENOENT: no pipe, the editor is not running or has no bridge. Said once,
      // not every two seconds.
      if (err.code !== lastError) {
        if (err.code === 'ENOENT') log.info('[EditorBridge] Editor not reachable (no pipe) — retrying every', RECONNECT_MS / 1000, 's');
        else log.warn('[EditorBridge] Socket error:', err.code, '|', err.message);
        lastError = err.code;
      }
    } else {
      log.info('[EditorBridge] Editor closed the connection — retrying');
    }
    loadedMap = '';
    setState('waiting');
    scheduleReconnect();
  };
  s.on('error', lost);
  s.on('close', () => lost(null));
}

function handshake() {
  send({ type: 'handshake.request', mapName: currentMap });
}

// ── Send ─────────────────────────────────────────────────────────────────────

function send(obj) {
  if (!socket || socket.destroyed) return;
  try {
    socket.write(encodeMessage(obj));
  } catch (e) {
    log.error('[EditorBridge] Send failed:', e.message);
  }
}

// ── Cleanup / Disconnect ─────────────────────────────────────────────────────

function cleanup(setDisconnected = true) {
  clearTimeout(reconnTimer);
  reconnTimer = null;
  clearInterval(rehandshake);
  rehandshake = null;

  if (socket) {
    socket.removeAllListeners();
    socket.destroy();
    socket = null;
  }

  recvBuf = Buffer.alloc(0);

  if (setDisconnected) {
    loadedMap = '';
    attempts = 0;
    lastError = '';
    setState('disconnected');
  }
}

function scheduleReconnect() {
  if (intentional || reconnTimer) return;
  reconnTimer = setTimeout(() => {
    reconnTimer = null;
    if (!intentional && currentMap) connect(currentMap);
  }, RECONNECT_MS);
}

// ── IPC Registration ─────────────────────────────────────────────────────────

function register() {
  // Start / restart the bridge for a given mapName
  ipcMain.handle('bridge-connect', (_event, { mapName } = {}) => {
    log.debug('[EditorBridge] bridge-connect IPC received, mapName =', mapName);
    if (!mapName) return;
    intentional = false;
    connect(mapName);
  });

  // Graceful disconnect — stops reconnect loop
  ipcMain.handle('bridge-disconnect', () => {
    log.debug('[EditorBridge] bridge-disconnect IPC received');
    intentional = true;
    cleanup(true);
  });

  // Push a skybox snapshot to the Editor (only when live)
  ipcMain.handle('bridge-send-snapshot', (_event, { mapName, payload } = {}) => {
    if (state !== 'live') return;
    send({ type: 'skybox.snapshot', mapName, payload });
  });
}

module.exports = { register, _test: { sameMap } };
