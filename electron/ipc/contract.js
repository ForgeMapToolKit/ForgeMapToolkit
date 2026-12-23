'use strict';
/**
 * electron/ipc/contract.js — every message between the main process and the
 * main window, in one place. Nothing crosses that boundary unless it is here:
 *
 *   invoke    renderer asks, main answers   (ipcRenderer.invoke / ipcMain.handle)
 *   send      renderer tells, no answer     (ipcRenderer.send   / ipcMain.on)
 *   events    main tells the renderer       (infra/events.broadcast / electronAPI.on)
 *   internal  handlers main registers that the main window may NOT call:
 *             nothing in the renderer uses them today
 *   planned   handlers of modules main.js does not load yet
 *
 * The preload's allowlist is generated from this file (pnpm run gen:ipc);
 * scripts/check-architecture.mjs fails the build when the preload, the
 * registered handlers or the renderer's calls disagree with it.
 *
 * The log window has its own four-channel bridge, electron/log-preload.js.
 */
module.exports = {
  invoke: [
    // biome
    'biome-apply',
    'biome-read-state',
    // cli-runner
    'cli-abort',
    'cli-exec',
    // cli-session-store
    'cli-session-list', // was missing from the allowlist: the call failed silently
    'cli-session-load', // was missing from the allowlist: the call failed silently
    'cli-session-save', // was missing from the allowlist: the call failed silently
    // community
    'clipboard-write-text',
    'contrib-download-asset',
    'contrib-load-github-data',
    'github-auth-logout',
    'github-auth-poll',
    'github-auth-start',
    'github-auth-status',
    'github-create-issue',
    'open-folder',
    'open-tool-window',
    'submit-contribution-pr',
    // dds
    'write-dds',
    // editor-bridge
    'bridge-connect',
    'bridge-disconnect',
    'bridge-get-state',
    'bridge-send-snapshot',
    'bridge-send-water',
    // game-shaders
    'game-shaders-check',
    'game-texture-rgba',
    'water-preview-load',
    'terrain-preview-load',
    'mesh-environment-load',
    // file-ipc: per-tab presets (TreeMap, Rock Erosion, Stars, Wave Normals)
    'presets-load',
    'presets-save',
    // scmap: a map's contents without unpacking it
    'scmap-inspect',
    // file-ipc
    'check-update',
    'copy-file',
    'delete-file',
    'ensure-dir',
    'list-dir',
    'open-external',
    'read-file',
    'read-footer-article',
    'read-guide',
    'read-map-info',
    'read-scenario-size',
    'resolve-prop-to-emit',
    // floating-props
    'floatprops-apply',
    'floatprops-relocate',
    'floatprops-scan',
    'floatprops-undo',
    // infra/logger
    'get-log-file-path',
    'open-log-window',
    // infra/security
    'write-file',
    // map-resizer
    'mr-copy-map-folder',
    'mr-find-scmap',
    'mr-refresh-checksums',
    'mr-scale-save-lua',
    'mr-scale-scmap',
    'mr-swap-placeholder-scmap',
    'mr-update-scenario-lua',
    // map-rotator
    'mrot-rotate-save-lua',
    'mrot-rotate-scmap',
    // mcp
    'mcp-new-token',
    'mcp-status',
    // mesh
    'viewer3d-load-mesh',
    'viewer3d-resolve-blueprint',
    // node-editor
    'node-editor-browse-texture-file',
    'node-editor-create-project',
    'node-editor-list-assets',
    'node-editor-list-projects',
    'node-editor-load-project',
    'node-editor-load-texture',
    'node-editor-read-skybox',
    'node-editor-save-graph',
    // preview
    'make-map-adaptive',
    'mr-duplicate-map-version',
    'preview-render',
    // props
    'dds-to-dataurl',
    'generate-prop-files',
    'resolve-lod-preview-urls', // was missing from the allowlist: the call failed silently
    'save-custom-prop',
    'save-custom-prop-folder',
    'scan-global-props',
    'scan-map-emitters',
    'scan-map-props',
    // scanner
    'library-load',
    'library-scan',
    // scmap
    'get-asset-base-url',
    'history-load',
    'history-save',
    'load-faction-icon',
    'png-to-preview-dds',
    'read-data-file', // was missing from the allowlist: the call failed silently
    'scmap-list',
    'scmap-pack',
    'scmap-patch-water',
    'scmap-read-terrain',
    'scmap-select-file',
    'scmap-snapshot-folder',
    'scmap-unpack',
    // scmap-convert
    'scmapv-convert',
    'scmapv-inspect',
    'scmapv-plan',
    // settings
    'autosave-run-now',
    'settings-get-version',
    'settings-load',
    'settings-pick-file',
    'settings-pick-folder',
    'settings-save',
    // skybox
    'skybox-library-fetch',
    'skybox-library-load',
    // symmetry
    'symmetry-read-map',
    // terraintype
    'resolve-stratum-albedos',
    'scmap-read-strata',
    'scmap-write-terraintype',
    // texture-scanner
    'texture-library-load',
    'texture-library-scan',
  ],

  send: [
    'set-log-level',
  ],

  events: [
    'app-error',
    'bridge-state-changed',
    'cli-output',
    'library-scan-complete',
    'library-scan-started',
    'mcp-prepare',
  ],

  internal: [
    // community
    'contrib-get-maintainer-token-status',
    'contrib-parse-scmskybox',
    'contrib-set-maintainer-token',
    // file-ipc
    'backup-file',
    'civilians-load-presets',
    'civilians-save-presets',
    'download-file',
    'load-config',
    'load-image',
    'read-file-base64',
    'save-blueprint',
    'save-config',
    'save-generated-file',
    // node-editor
    'node-editor-delete-graph',
    // preview
    'preview-image-step',
    'preview-replace-dds',
    // props
    'dds-url-to-dataurl',
    // scanner
    'library-invalidate',
    'library-set-custom-tags',
    // scmap
    'scmap-pack-folder',
    // settings
    'autosave-get-status',
    // texture-scanner
    'texture-extract',
  ],

  // Handlers in modules main.js does not load yet: the guide editor (the
  // Guides tab shows its v2 placeholder). Move them to invoke when it ships.
  planned: [
    // guides-downloads
    'guide-downloads-manifest',
    'guide-downloads-preview',
    'guide-downloads-save',
    // guides
    'guide-asset-cache-clear',
    'guide-asset-list',
    'read-guide-asset',
    'save-guide',
  ],
};
