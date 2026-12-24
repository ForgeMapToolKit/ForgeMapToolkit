/**
 * orbit.js — pointer-driven orbit camera, hand-rolled.
 *
 * three ships OrbitControls under `three/examples/jsm/`, but pulling an addon
 * in adds a second module path to the Vite bundle and therefore a second set of
 * CSP hashes to keep in step with `utils/generate-csp-hashes.js`. What we need
 * is a hundred lines of spherical arithmetic, so it lives here instead.
 *
 * The camera is described in spherical coordinates around a target point:
 * azimuth (around Y), elevation (from the horizon), distance. Y is up, matching
 * both three and the .scm coordinate system.
 *
 *   const orbit = createOrbit(canvas, camera, () => engine.requestRender());
 *   orbit.frame(center, radius);   // fit an object, keeping the current angles
 *   orbit.dispose();
 *
 * The wheel zooms to the cursor: `pickPoint(clientX, clientY)` says which
 * world point lies under it (null over nothing), and that point stays there.
 *
 * Bindings follow Blender, because that is the tool this viewer is modelled on:
 * middle-drag orbits, shift+middle (or shift+left) pans, the wheel zooms. Plain
 * left-drag also orbits — the tab has no other use for it, and a viewer whose
 * primary button does nothing feels broken.
 */

import * as THREE from 'three';

// Stop just short of the poles: at exactly ±90° the up vector and the view
// direction are parallel and the camera's roll becomes undefined, which reads
// as a sudden spin.
const MAX_ELEVATION = Math.PI / 2 - 0.01;
const MIN_ELEVATION = -MAX_ELEVATION;

const ORBIT_SPEED = 0.008;   // radians per pixel
const PAN_SPEED   = 0.0016;  // fraction of distance per pixel
const ZOOM_STEP   = 0.0011;  // per wheel unit

/** Where the camera sits before anything is loaded — Blender's user-persp angle. */
const HOME_AZIMUTH   = Math.PI * 0.25;
const HOME_ELEVATION = Math.PI * 0.18;

export function createOrbit(element, camera, onChange, { pickPoint = null } = {}) {
  const target = new THREE.Vector3(0, 0, 0);
  let azimuth   = HOME_AZIMUTH;
  let elevation = HOME_ELEVATION;
  let distance  = 10;
  let minDistance = 0.05;
  let maxDistance = 500;
  let framedDistance = 10;   // what the last frame() chose: the zoom's slowest pace

  let dragging = null;      // 'orbit' | 'pan' | null
  let lastX = 0, lastY = 0;

  // `notify` is false only for the constructor's own initial placement below:
  // the caller's `const orbit = createOrbit(...)` hasn't finished assigning
  // yet at that point, and its onChange (engine.js's onCameraChange) reads
  // `orbit` from that same binding — calling it any earlier is a temporal
  // dead zone crash, not a stale-value bug. `frame()`, called right after
  // construction, fires the real first notify once `orbit` exists.
  function apply(notify = true) {
    const cosE = Math.cos(elevation);
    camera.position.set(
      target.x + distance * cosE * Math.sin(azimuth),
      target.y + distance * Math.sin(elevation),
      target.z + distance * cosE * Math.cos(azimuth),
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (notify) onChange();
  }

  // Pan moves the target across the camera's own screen plane, so dragging
  // right always moves the scene right regardless of where we orbited to.
  const right = new THREE.Vector3();
  const up    = new THREE.Vector3();
  function pan(dx, dy) {
    camera.matrixWorld.extractBasis(right, up, new THREE.Vector3());
    const k = distance * PAN_SPEED;
    target.addScaledVector(right, -dx * k);
    target.addScaledVector(up, dy * k);
  }

  // The world point the wheel holds under the cursor. One turn of the wheel
  // sends many events with the pointer at rest: they share one lookup, until
  // the pointer or the camera moves some other way.
  const ray = new THREE.Ray();
  const forward = new THREE.Vector3();
  let anchor = null;        // { x, y, point }
  function anchorAt(clientX, clientY) {
    if (anchor && anchor.x === clientX && anchor.y === clientY) return anchor.point;
    const picked = pickPoint?.(clientX, clientY);
    camera.getWorldDirection(forward);
    let point = null;
    if (picked) {
      // Take up the picked point's depth: the way left to go is the way to
      // what the cursor is on, and the view then turns around that depth.
      const depth = forward.dot(picked.clone().sub(camera.position));
      if (depth > camera.near) {
        distance = depth;
        target.copy(camera.position).addScaledVector(forward, depth);
        point = picked.clone();
      }
    }
    if (!point) {
      // Nothing there: the point at the target's depth.
      const r = element.getBoundingClientRect();
      ray.origin.copy(camera.position);
      ray.direction.set(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2, 0.5)
        .unproject(camera).sub(camera.position).normalize();
      point = ray.at(distance / ray.direction.dot(forward), new THREE.Vector3());
    }
    anchor = { x: clientX, y: clientY, point };
    return point;
  }

  function onPointerDown(e) {
    anchor = null;
    if (e.button === 2) return;                       // right-click stays free
    dragging = e.shiftKey ? 'pan' : 'orbit';
    lastX = e.clientX; lastY = e.clientY;
    element.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragging) return;
    anchor = null;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;

    if (dragging === 'pan') {
      pan(dx, dy);
    } else {
      azimuth  -= dx * ORBIT_SPEED;
      elevation = Math.min(MAX_ELEVATION, Math.max(MIN_ELEVATION, elevation + dy * ORBIT_SPEED));
    }
    apply();
  }

  function onPointerUp(e) {
    dragging = null;
    try { element.releasePointerCapture(e.pointerId); } catch (_) {}
  }

  // Exponential far out, so a wheel click covers the same proportion of the
  // distance whether you look at a fence post or a factory; but never slower
  // than at half the framed distance, so closing in on a detail keeps its
  // pace instead of crawling to a stop in front of it.
  // Camera and target move towards the point under the cursor by the same
  // share, so the view keeps its angle and that point its place on screen.
  function onWheel(e) {
    e.preventDefault();
    const point = anchorAt(e.clientX, e.clientY);
    const pace = Math.max(distance, framedDistance * 0.5);
    const next = distance + pace * (Math.exp(e.deltaY * ZOOM_STEP) - 1);
    // a point already nearer than the limit (or farther) is no reason to jump
    const lo = Math.min(minDistance, distance), hi = Math.max(maxDistance, distance);
    const clamped = Math.min(hi, Math.max(lo, next));
    target.sub(point).multiplyScalar(clamped / distance).add(point);
    distance = clamped;
    apply();
  }

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerUp);
  element.addEventListener('wheel', onWheel, { passive: false });

  apply(false);

  return {
    /**
     * Fit a sphere in view and re-derive sensible zoom limits from its size.
     *
     * The viewing angles are deliberately **kept**, the way Blender's View
     * Selected does: framing answers "where is it", not "which side of it am I
     * looking at". Snapping back to the home angle on every load meant every
     * added object silently threw away the orientation you had just found.
     * `reset: true` asks for the home angle explicitly.
     */
    frame(center, radius, { reset = false, elevation: at = null, distance: far = 3.2 } = {}) {
      const r = Math.max(radius, 0.01);
      anchor = null;
      target.copy(center);
      distance    = r * far;
      framedDistance = distance;
      // Floored at a multiple of the near plane: a small object's `r * 0.05`
      // can fall below `camera.near`, which puts the orbit target — and every
      // bit of floor grid around it — inside the near-clip volume, so both the
      // object and the grid vanish once you zoom in that far.
      minDistance = Math.max(r * 0.05, camera.near * 4);
      maxDistance = r * 200;
      if (reset) { azimuth = HOME_AZIMUTH; elevation = HOME_ELEVATION; }
      if (at != null) elevation = Math.min(MAX_ELEVATION, Math.max(MIN_ELEVATION, at));
      apply();
    },
    /** Turn around the target by `da` radians: an auto-turning view, whose
     *  own loop calls this, so it does not notify. */
    turn(da) { anchor = null; azimuth += da; apply(false); },
    get distance() { return distance; },
    get target() { return target; },
    dispose() {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('pointercancel', onPointerUp);
      element.removeEventListener('wheel', onWheel);
    },
  };
}
