/**
 * appActivity.js — whether the window is in front: focused and not hidden.
 *
 * Everything that moves on its own (the home haze, the film grain, the water
 * and clouds of the 3D views) pauses while the window is behind another one.
 * Chromium only throttles a hidden or minimised window; one that is merely
 * unfocused, beside the game or an editor, kept drawing at the screen's rate.
 *
 *   isAppActive()            → boolean, now
 *   onAppActivity(fn)        → fn(active) on every change; returns unsubscribe
 *   startGrainClock()        → the film grain's shift, two steps a second
 */

const listeners = new Set();
let active = typeof document === 'undefined' ? true : document.hasFocus() && !document.hidden;

function update() {
  const now = document.hasFocus() && !document.hidden;
  if (now === active) return;
  active = now;
  listeners.forEach(fn => fn(active));
}

if (typeof window !== 'undefined') {
  window.addEventListener('focus', update);
  window.addEventListener('blur', update);
  document.addEventListener('visibilitychange', update);
}

export const isAppActive = () => active;

export function onAppActivity(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * The film-grain layers (.surface-grain, .hs-grain, .bnr-grain) shift between
 * four offsets. As an infinite CSS animation that kept the compositor drawing
 * three screen-sized layers every frame; a data attribute stepped twice a
 * second costs two style updates a second, and none while the window is in
 * the background. Idempotent.
 */
let grainTimer = 0;
export function startGrainClock() {
  if (grainTimer || typeof document === 'undefined') return;
  let step = 0;
  const root = document.documentElement;
  const tick = () => { step = (step + 1) % 4; root.dataset.grain = String(step); };
  const run = (on) => {
    clearInterval(grainTimer);
    grainTimer = on ? setInterval(tick, 450) : -1;
  };
  onAppActivity(run);
  run(active);
}
