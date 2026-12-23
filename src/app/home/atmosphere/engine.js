import * as THREE from 'three';
import { HAZE_VERT, HAZE_FRAG } from './haze.glsl.js';
import { isAppActive, onAppActivity, createFrameScheduler } from '../../../shared/appActivity.js';

/**
 * createAtmosphereEngine — the imperative core behind AtmosphereLayer.
 *
 * Owns the WebGL renderer, a single full-bleed quad carrying the haze
 * shader, and the render loop. Kept framework-free so React only has to
 * mount it, feed it state, and dispose it.
 *
 * ─── STAGE 2 (current) ───────────────────────────────────────────────
 * Renders the standby cold haze: a near-static, domain-warped fog pooled
 * in the lower-central gulf, composited additively over the existing
 * backdrop. setState() is wired but inert here — per-atmosphere grading
 * and transitions arrive in Stage 3.
 *
 *   const engine = createAtmosphereEngine(mount, { quality });
 *   engine.setState({ focusedToolId, commitToolId });
 *   engine.setQuality('performant');
 *   engine.dispose();
 */

// Standby grade — a cold neutral blue-grey. This is the rest colour the
// atmosphere lerps away from when a tool is focused (Stage 3).
const STANDBY_COLOR = [0.34, 0.40, 0.52];

// Per-layer additive gain. Back is the broad body behind the title; front
// is the sparse veil drifting in front of it (kept lower so it only suggests
// depth, never obscures the type).
const BACK_INTENSITY  = 0.95;
const FRONT_INTENSITY = 0.55;

// uTime advances in real seconds; the drift/churn speeds are tuned inside
// the shader. Kept slow so the motion reads as a subtle, living haze.
const TIME_SCALE = 1.0;
// The moving haze's resolution, a fraction of the window's CSS pixels.
const HAZE_SCALE = 0.5;

/**
 * One clock for every moving haze layer (the home screen has two): they draw
 * in the same frame, so the window is composed 30 times a second, not once
 * per layer per frame. A pause between frames, not a request on every screen
 * refresh: at 165 Hz that woke the page 165 times a second per layer to draw
 * 30. The drift is slow; 30 frames a second look the same as the screen's
 * rate. Behind another window, or idle, it stops (shared/appActivity.js).
 */
const HAZE_FRAME_MS = 1000 / 30;
const hazeClock = (() => {
  const layers = new Set();
  let last = 0;
  const frames = createFrameScheduler((now) => {
    if (!layers.size || !isAppActive()) { last = 0; return; }
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0; // clamp tab-switch spikes
    last = now;
    layers.forEach((l) => l.draw(dt));
    frames.after(now + HAZE_FRAME_MS - performance.now() - 1);
  });
  onAppActivity((on) => { if (on && layers.size) frames.now(); });
  return {
    add(l) { layers.add(l); frames.now(); },
    remove(l) { layers.delete(l); if (!layers.size) frames.cancel(); },
  };
})();

export function createAtmosphereEngine(mount, { quality = 'fast', layer = 'back', rightBias = 0, diagShift = 0, detailScale = 1, warp = 1, lean = 0 } = {}) {
  const isFront = layer === 'front';
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Fast quality (and reduced motion) → no drift, no continuous loop. The
  // haze renders on demand: once at setup, then on resize / colour change.
  const isStatic = quality === 'fast' || prefersReducedMotion;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: quality === 'performant' ? 'high-performance' : 'low-power',
      premultipliedAlpha: true,
    });
  } catch {
    return null; // no GL — caller runs without atmosphere
  }

  renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
  let host = mount; // attach() moves the canvas to another element
  host.appendChild(renderer.domElement);

  // Fullscreen quad: a 2×2 plane viewed through an ortho camera. Real 3D
  // bounds, so three's computeBoundingSphere is always valid (no NaN) and
  // the quad is never wrongly culled.
  const geometry = new THREE.PlaneGeometry(2, 2);

  // TEMP: flip to true to paint the quad solid red (pipeline probe).
  const DEBUG = false;

  const uniforms = {
    uTime:       { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uColorBase:  { value: new THREE.Vector3(...STANDBY_COLOR) },
    uIntensity:  { value: isFront ? FRONT_INTENSITY : BACK_INTENSITY },
    uFront:      { value: isFront ? 1 : 0 },
    uDebug:      { value: DEBUG ? 1 : 0 },
    uRightBias:  { value: rightBias },
    uDiagShift:  { value: diagShift },
    uDetailScale:{ value: detailScale },
    uWarp:       { value: warp },
    uLean:       { value: lean },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader:   HAZE_VERT,
    fragmentShader: HAZE_FRAG,
    uniforms,
    transparent: true,
    // Back adds light behind the title; front veils normally over it.
    blending:    isFront ? THREE.NormalBlending : THREE.AdditiveBlending,
    depthTest:   false,
    depthWrite:  false,
  });

  const scene  = new THREE.Scene();
  // Ortho camera framing the 2×2 plane exactly to the viewport.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad   = new THREE.Mesh(geometry, material);
  scene.add(quad);

  // The moving haze is drawn at half the window's resolution and stretched:
  // it is soft fog, where a quarter of the pixels looks the same and costs a
  // quarter of the GPU work (at 1.5x display scaling, a ninth). The still
  // navbar haze is drawn once, at full size.
  const pixelRatio = () => (isStatic ? Math.min(window.devicePixelRatio || 1, 1) : HAZE_SCALE);

  // setSize clears the canvas, so every resize paints a frame at once: the
  // moving haze would otherwise stay empty until its clock runs again, which
  // it does not while the window is unfocused or idle (a resize behind
  // another window, or a start without focus, left the home screen bare).
  let paint = () => renderer.render(scene, camera);
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    uniforms.uResolution.value.set(w, h);
    paint();
  };

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // ── Render loop ───────────────────────────────────────────────────
  // The grade eases toward this target; setState retargets it (standby
  // neutral, or the focused tool's hue).
  const targetColor = new THREE.Vector3(...STANDBY_COLOR);

  let running = true;

  const renderFrame = (dt) => {
    if (!isStatic) uniforms.uTime.value += dt * TIME_SCALE;
    // Ease toward the target hue — snap instantly when static.
    uniforms.uColorBase.value.lerp(targetColor, isStatic ? 1 : 1 - Math.exp(-dt * 6));
    renderer.render(scene, camera);
  };

  paint = () => renderFrame(0);
  const hazeLayer = { draw: renderFrame };
  renderFrame(0); // the first frame now, focused or not; the clock moves it on
  if (!isStatic) hazeClock.add(hazeLayer);

  // three rebuilds its state after a restored context; a static haze also
  // needs its one frame painted again.
  renderer.domElement.addEventListener('webglcontextrestored', () => { if (isStatic) renderFrame(0); });

  return {
    /**
     * Move the canvas into another element and size it to that one. The
     * navbar's haze is one engine for the app's lifetime, but the navbar is
     * mounted afresh every time a tab is opened from the home screen.
     */
    attach(el) {
      if (!el || el === host) return;
      ro.unobserve(host);
      host = el;
      host.appendChild(renderer.domElement);
      ro.observe(host);
      resize();
    },

    /** True once the browser took the GL context away (too many open). */
    isContextLost: () => renderer.getContext().isContextLost(),

    // Retarget the grade. `color` is an [r,g,b] (0..1) or null for standby.
    setState({ color } = {}) {
      const c = color || STANDBY_COLOR;
      targetColor.set(c[0], c[1], c[2]);
      if (isStatic) {
        uniforms.uColorBase.value.copy(targetColor);
        renderFrame(0); // re-paint the on-demand frame in the new hue
      }
    },

    setQuality() {
      resize();
    },

    // Navbar-only knob: 0 = home's left-leaning focus, 1 = fully right.
    setRightBias(v) {
      uniforms.uRightBias.value = Math.min(1, Math.max(0, v));
      if (isStatic) renderFrame(0);
    },

    // Navbar-only knob: lifts the haze centerY linearly from left→right.
    // 0 = flat band (home default, unaffected), ~0.5 follows the diagonal arc.
    setDiagShift(v) {
      uniforms.uDiagShift.value = Math.max(0, v);
      if (isStatic) renderFrame(0);
    },

    // Feature-density knob: 1 = default, >1 = finer internal structure.
    // Used to give the home's large canvas navbar-like sharpness. Live-
    // tunable from the console: engine.setDetailScale(2.4).
    setDetailScale(v) {
      uniforms.uDetailScale.value = Math.max(0.1, v);
      if (isStatic) renderFrame(0);
    },

    // Domain-warp strength: 1 = default, >1 = more billowing smoke curl
    // (less even-grain heat-shimmer). Live-tunable: engine.setWarp(1.8).
    setWarp(v) {
      uniforms.uWarp.value = Math.max(0, v);
      if (isStatic) renderFrame(0);
    },

    // Diagonal/right lean: 0 = none, ~0.35 = gentle up-right drift.
    // Live-tunable: engine.setLean(0.35).
    setLean(v) {
      uniforms.uLean.value = Math.max(0, v);
      if (isStatic) renderFrame(0);
    },

    dispose() {
      running = false;
      hazeClock.remove(hazeLayer);
      ro.disconnect();
      geometry.dispose();
      material.dispose();
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
