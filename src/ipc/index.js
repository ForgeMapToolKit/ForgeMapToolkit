// src/ipc — the renderer's one way to the main process.
//
// The preload (electron/preload.js) puts the bridge on window.electronAPI;
// in a plain browser (Vite preview) ./dev-shim.js puts a stand-in there.
// Everything else in src/ reaches it through electronAPI(), never through
// the global, so the channels the renderer uses can be checked in one place
// (scripts/check-architecture.mjs) against electron/ipc/contract.js.
//
// electronAPI() looks the bridge up at call time, exactly as reading the
// global did, so code that runs before the bridge exists still sees null.

/** @returns {{ invoke: Function, send: Function, on: Function, once: Function,
 *   removeAllListeners: Function, getPathForFile: Function } | null} */
export function electronAPI() {
  return (typeof window !== 'undefined' && window.electronAPI) || null;
}
