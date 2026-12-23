/**
 * preload.js — Secure IPC bridge
 *
 * Replaces nodeIntegration:true + contextIsolation:false.
 * Exposes ONLY the channels the renderer actually uses, nothing more.
 *
 * Security fix #1 (Critical): XSS can no longer escalate to RCE because
 * the renderer has zero access to Node.js APIs directly.
 */

const { contextBridge, ipcRenderer, webUtils } = require('electron');

// ─── Allowed IPC channels ────────────────────────────────────────────────────
// Only channels listed here can be called from the renderer; any other call
// is refused with an error. The lists come from electron/ipc/contract.js.

// <generated from electron/ipc/contract.js by scripts/gen-ipc.mjs — do not edit>
const INVOKE_CHANNELS = new Set([
  'autosave-run-now',
  'biome-apply',
  'biome-read-state',
  'bridge-connect',
  'bridge-disconnect',
  'bridge-get-state',
  'bridge-send-snapshot',
  'bridge-send-water',
  'check-update',
  'cli-abort',
  'cli-exec',
  'cli-session-list',
  'cli-session-load',
  'cli-session-save',
  'clipboard-write-text',
  'contrib-download-asset',
  'contrib-load-github-data',
  'copy-file',
  'dds-to-dataurl',
  'delete-file',
  'ensure-dir',
  'floatprops-apply',
  'floatprops-relocate',
  'floatprops-scan',
  'floatprops-undo',
  'game-shaders-check',
  'game-texture-rgba',
  'generate-prop-files',
  'get-asset-base-url',
  'get-log-file-path',
  'github-auth-logout',
  'github-auth-poll',
  'github-auth-start',
  'github-auth-status',
  'github-create-issue',
  'history-load',
  'history-save',
  'library-load',
  'library-scan',
  'list-dir',
  'load-faction-icon',
  'make-map-adaptive',
  'mcp-new-token',
  'mcp-status',
  'mesh-environment-load',
  'mr-copy-map-folder',
  'mr-duplicate-map-version',
  'mr-find-scmap',
  'mr-refresh-checksums',
  'mr-scale-save-lua',
  'mr-scale-scmap',
  'mr-swap-placeholder-scmap',
  'mr-update-scenario-lua',
  'mrot-rotate-save-lua',
  'mrot-rotate-scmap',
  'node-editor-browse-texture-file',
  'node-editor-create-project',
  'node-editor-list-assets',
  'node-editor-list-projects',
  'node-editor-load-project',
  'node-editor-load-texture',
  'node-editor-read-skybox',
  'node-editor-save-graph',
  'open-external',
  'open-folder',
  'open-log-window',
  'open-tool-window',
  'png-to-preview-dds',
  'presets-load',
  'presets-save',
  'preview-render',
  'read-data-file',
  'read-file',
  'read-footer-article',
  'read-guide',
  'read-map-info',
  'read-scenario-size',
  'resolve-lod-preview-urls',
  'resolve-prop-to-emit',
  'resolve-stratum-albedos',
  'save-custom-prop',
  'save-custom-prop-folder',
  'scan-global-props',
  'scan-map-emitters',
  'scan-map-props',
  'scmap-inspect',
  'scmap-list',
  'scmap-pack',
  'scmap-patch-water',
  'scmap-read-strata',
  'scmap-read-terrain',
  'scmap-select-file',
  'scmap-snapshot-folder',
  'scmap-unpack',
  'scmap-write-terraintype',
  'scmapv-convert',
  'scmapv-inspect',
  'scmapv-plan',
  'settings-get-version',
  'settings-load',
  'settings-pick-file',
  'settings-pick-folder',
  'settings-save',
  'skybox-library-fetch',
  'skybox-library-load',
  'submit-contribution-pr',
  'symmetry-read-map',
  'terrain-preview-load',
  'texture-library-load',
  'texture-library-scan',
  'viewer3d-load-mesh',
  'viewer3d-resolve-blueprint',
  'water-preview-load',
  'write-dds',
  'write-file',
]);

const SEND_CHANNELS = new Set([
  'set-log-level',
]);

const LISTEN_CHANNELS = new Set([
  'app-error',
  'bridge-state-changed',
  'cli-output',
  'library-scan-complete',
  'library-scan-started',
  'mcp-prepare',
]);
// </generated>

// ─── Expose secure API to renderer ──────────────────────────────────────────
contextBridge.exposeInMainWorld('electronAPI', {
  /**
   * Invoke an IPC handler in the main process and await the result.
   * Only channels in INVOKE_CHANNELS are permitted.
   */
  invoke: (channel, ...args) => {
    if (!INVOKE_CHANNELS.has(channel)) {
      console.error(`[preload] Blocked invoke on unlisted channel: "${channel}"`);
      return Promise.reject(new Error(`Channel not allowed: ${channel}`));
    }
    return ipcRenderer.invoke(channel, ...args);
  },

  /**
   * Send a fire-and-forget message to the main process.
   * Only channels in SEND_CHANNELS are permitted.
   */
  send: (channel, ...args) => {
    if (!SEND_CHANNELS.has(channel)) {
      console.error(`[preload] Blocked send on unlisted channel: "${channel}"`);
      return;
    }
    ipcRenderer.send(channel, ...args);
  },

  /**
   * Subscribe to events pushed from the main process.
   * Only channels in LISTEN_CHANNELS are permitted.
   * Returns an unsubscribe function.
   */
  on: (channel, listener) => {
    if (!LISTEN_CHANNELS.has(channel)) {
      console.error(`[preload] Blocked on() for unlisted channel: "${channel}"`);
      return () => {};
    }
    const wrapped = (_event, ...args) => listener(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  },

  /**
   * Subscribe to a one-time event from the main process.
   */
  once: (channel, listener) => {
    if (!LISTEN_CHANNELS.has(channel)) {
      console.error(`[preload] Blocked once() for unlisted channel: "${channel}"`);
      return;
    }
    ipcRenderer.once(channel, (_event, ...args) => listener(...args));
  },

  /**
   * Remove all listeners for a channel (used during React cleanup).
   */
  removeAllListeners: (channel) => {
    if (!LISTEN_CHANNELS.has(channel)) return;
    ipcRenderer.removeAllListeners(channel);
  },

  /**
   * Get the file system path for a File object (used in drag-and-drop).
   */
  getPathForFile: (file) => webUtils.getPathForFile(file),
});