/**
 * appActivity.js — whether anyone is looking: the window in front and in use.
 *
 * Everything that moves on its own (the home haze, the film grain, the
 * blinking cursors, the water and clouds of the 3D views) pauses while the
 * window is behind another one, and after IDLE_MS with no mouse, wheel or
 * key in it (the idle state): the last frame stays, the first input brings
 * it back at once. Chromium only throttles a hidden or minimised window; one
 * that is merely unfocused, beside the game or an editor, kept drawing at the
 * screen's rate.
 *
 * While inactive the root element carries data-still, which the stylesheets
 * use to stop their decorative animations (layout.css).
 *
 *   isAppActive()              → boolean, now
 *   onAppActivity(fn)          → fn(active) on every change; returns unsubscribe
 *   startGrainClock()          → the film grain's shift and the cursors' blink
 *   createFrameScheduler(tick) → one animation frame now, or one after a pause
 */

const IDLE_MS = 45_000;

const listeners = new Set();
let idle = false;
let lastInput = typeof performance === 'undefined' ? 0 : performance.now();
const focused = () => document.hasFocus() && !document.hidden;
let active = typeof document === 'undefined' ? true : focused();

function update() {
  const now = focused() && !idle;
  if (now === active) return;
  active = now;
  document.documentElement.toggleAttribute('data-still', !active);
  listeners.forEach(fn => fn(active));
}

function onInput() {
  lastInput = performance.now();
  if (idle) { idle = false; update(); }
}

if (typeof window !== 'undefined') {
  window.addEventListener('focus', update);
  window.addEventListener('blur', update);
  document.addEventListener('visibilitychange', update);
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart']) {
    window.addEventListener(type, onInput, { capture: true, passive: true });
  }
  // Idle is checked every few seconds, not timed from every pointer move.
  setInterval(() => {
    if (!idle && performance.now() - lastInput > IDLE_MS) { idle = true; update(); }
  }, 5000);
  document.documentElement.toggleAttribute('data-still', !active);
}

export const isAppActive = () => active;

export function onAppActivity(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * The film-grain layers (.surface-grain, .hs-grain, .bnr-grain) shift between
 * four offsets, and the blinking cursors (.hs-standby-cursor, .standby-cursor)
 * show on steps 0–1 and hide on 2–3. As infinite CSS animations they kept the
 * compositor producing a frame at the screen's rate, compositing every
 * screen-sized layer each time; a data attribute stepped twice a second costs
 * two style updates a second, and none while inactive. Idempotent.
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

/**
 * A loop's next frame: `now()` asks for the next animation frame (a camera
 * move, a change), `after(ms)` for one after a pause (an animation that only
 * needs 30 frames a second). A request for the next animation frame on every
 * screen refresh wakes the page 60 to 165 times a second even when it draws
 * far fewer; a pause between frames does not. `now()` overrides a waiting
 * `after()`.
 *
 *   const frames = createFrameScheduler(tick);
 *   frames.now();  frames.after(33);  frames.cancel();
 */
export function createFrameScheduler(tick) {
  let raf = 0, timer = 0;
  const run = (t) => { raf = 0; tick(t); };
  return {
    now() {
      if (raf) return;
      clearTimeout(timer); timer = 0;
      raf = requestAnimationFrame(run);
    },
    after(ms) {
      if (raf || timer) return;
      timer = setTimeout(() => { timer = 0; raf = requestAnimationFrame(run); }, Math.max(0, ms));
    },
    cancel() {
      clearTimeout(timer); timer = 0;
      cancelAnimationFrame(raf); raf = 0;
    },
    get pending() { return !!(raf || timer); },
  };
}
