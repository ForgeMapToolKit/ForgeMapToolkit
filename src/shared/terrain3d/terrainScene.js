/**
 * terrainScene.js — a map's terrain and water in three.js, drawn with the
 * game's own shaders: the technique the .scmap names (terrain.glsl.js) on the
 * heightmap, then Water_HighFidelity (water3d) over it, refracting the terrain
 * the way the engine does, all under the map's sky (sky.js: sky.fx's dome,
 * planets and cirrus clouds).
 *
 *   const scene = createTerrainScene(mount);
 *   scene.setMap(res);          // the result of 'terrain-preview-load'
 *   scene.setWaterVisible(true); scene.setSpeed(1); scene.frame();
 *   scene.dispose();
 *
 * Units are FA world units (ogrids). Colour is not managed: the game writes
 * its shader output straight to an 8-bit back buffer, so this does too.
 */

import * as THREE from 'three';
import { createOrbit } from '../scene3d/orbit.js';
import { WATER_VERTEX, WATER_FRAGMENT } from '../water3d/water2.glsl.js';
import { SHADER_DEFAULTS } from '../water3d/waterScene.js';
import { TERRAIN_VERTEX, terrainFragment, techniqueFor } from './terrain.glsl.js';
import { MESH_VERTEX, MESH_FRAGMENT, meshTechniqueFor, TEAM_COLOR, envLodBias, brdfFallback } from '../scene3d/mesh.glsl.js';
import { createSky } from './sky.js';
import { createBloom, COVER_MATERIAL } from './bloom.js';
import { buildDecals } from './decals.js';
import { createSunShadow, SHADOW_CASTER_FRAGMENT } from '../scene3d/sunShadow.js';
import { createMapFog, withMapFog } from './mapFog.js';
import { isAppActive, onAppActivity, createFrameScheduler } from '../appActivity.js';

// Water, clouds and an auto-turning camera are drawn at most this often; the
// screen's 60 or 144 Hz buys nothing here and costs a frame's GPU and CPU each.
const ANIMATION_FPS = 30;

/** Heightmap vertices per side at most; larger maps are sampled every n-th sample. */
const MAX_GRID = 1024;

function dataTexture(rgba, width, height, { mips = true } = {}) {
  const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;   // terrain.fx: every sampler WRAP
  tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = mips;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

function arrayTexture({ size, layers, data }) {
  const tex = new THREE.DataArrayTexture(new Uint8Array(data), size, size, layers);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

function cubeTexture(cube, { mips = false } = {}) {
  const faces = cube.faces.map((data) => {
    const t = new THREE.DataTexture(new Uint8Array(data), cube.size, cube.size, THREE.RGBAFormat);
    t.flipY = false;
    return t;
  });
  const tex = new THREE.CubeTexture(faces);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  // The unit shaders read the props' cube at a roughness LOD; the water's
  // and the sky's stay as they were.
  tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = mips;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The heightmap as a grid in three space (z negated), with the geometric
 * normal in FA space as its own attribute: the base normal of BasisPS.
 */
export function buildTerrainGeometry(heightBytes, [w, h], heightScale) {
  const bytes = new Uint8Array(heightBytes);
  const hm = new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + (w + 1) * (h + 1) * 2));
  const W = w + 1;
  const height = (x, z) => hm[Math.min(h, Math.max(0, z)) * W + Math.min(w, Math.max(0, x))] * heightScale;
  const step = Math.max(1, Math.ceil(Math.max(w, h) / MAX_GRID));
  const nx = Math.floor(w / step) + 1;
  const nz = Math.floor(h / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const nrm = new Float32Array(nx * nz * 3);
  let minY = Infinity, maxY = -Infinity;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = i * step, z = j * step, k = (j * nx + i) * 3;
      const y = height(x, z);
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = -z;
      // central differences, one ogrid apart
      const dx = (height(x + 1, z) - height(x - 1, z)) / 2;
      const dz = (height(x, z + 1) - height(x, z - 1)) / 2;
      const l = Math.hypot(dx, 1, dz);
      nrm[k] = -dx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -dz / l;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let o = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      index[o++] = a; index[o++] = b; index[o++] = c;
      index[o++] = b; index[o++] = d; index[o++] = c;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('geoNormal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return { geometry: g, minY, maxY, step, height };
}

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

export function createTerrainScene(mount) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
  mount.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 20000);
  const scene = new THREE.Scene();
  const refraction = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
  });
  refraction.texture.colorSpace = THREE.NoColorSpace;

  // Every camera move restarts the loop; with nothing moving it stops.
  const orbit = createOrbit(renderer.domElement, camera, () => kick(), { pickPoint: (x, y) => surfaceAt(x, y) });
  const owned = [];          // textures and geometry of the current map
  let terrain = null;
  let water = null;
  let bloom = null;      // the game's bloom, once a sky with glow is shown
  let showDecals = true;
  let showShadows = true;
  // a tab's layer over the terrain (setOverlay): kept across map loads
  const overlayUniforms = {
    OverlayOn: { value: false },
    OverlaySampler: { value: null },
    OverlayRect: { value: new THREE.Vector3(0, 0, 1) },
    PlayableOn: { value: false },
    PlayableRect: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  let overlayTex = null;
  let mapHeightSpan = 0;
  const sunShadow = createSunShadow();
  // The scmap's distance fog, as the engine applies it (mapFog.js).
  const mapFog = createMapFog();
  const shadowOffset = { value: 0.1 };
  let decalCounts = { normal: 0, albedo: 0 };
  let sky = null;
  let mapSky = null;        // the sky the .scmap names (setMap)
  let skyOverride = null;   // a sky the Skybox tab is editing (setSky)
  let turnRate = 0;         // radians a second, for setTurn
  let lastDraw = 0;
  let terrainMat = null;
  let waterMat = null;
  // A tab's own wave set on the map's water (setWaves), and the map's own
  // samplers and motion to go back to: { slots, movement, repeat, crest }.
  let waveOverride = null;
  let waveTex = [null, null, null, null];
  let mapWaves = null;
  function applyWaves() {
    if (!waterMat) return;
    const u = waterMat.uniforms;
    if (!mapWaves) {
      mapWaves = {
        samplers: [0, 1, 2, 3].map((i) => u[`NormalSampler${i}`].value),
        movement: [1, 2, 3, 4].map((i) => u[`normal${i}Movement`].value.clone()),
        repeat: u.normalRepeatRate.value.clone(),
        crest: u.waveCrestThreshold.value,
      };
    }
    const o = waveOverride;
    for (let i = 0; i < 4; i++) {
      u[`NormalSampler${i}`].value = waveTex[i] || mapWaves.samplers[i];
      const m = o?.movement?.[i];
      if (m) u[`normal${i + 1}Movement`].value.set(m[0], m[1]);
      else u[`normal${i + 1}Movement`].value.copy(mapWaves.movement[i]);
    }
    if (o?.repeat?.length === 4) u.normalRepeatRate.value.set(...o.repeat);
    else u.normalRepeatRate.value.copy(mapWaves.repeat);
    u.waveCrestThreshold.value = o?.crest ?? mapWaves.crest;
  }
  let mapSize = [512, 512];
  let center = new THREE.Vector3(256, 0, -256);
  let showWater = true;
  // The terrain's own water: the game tints the ground under the water line
  // (depth map, ramp, elevation). With the water switched off the ground is
  // drawn as on a map without water, so what lies under it can be seen.
  let terrainWater = null;   // { map, blank, elevation } of a map with water
  function applyTerrainWater() {
    if (!terrainMat || !terrainWater) return;
    terrainMat.uniforms.UtilitySamplerC.value = showWater ? terrainWater.map : terrainWater.blank;
    terrainMat.uniforms.WaterElevation.value = showWater ? terrainWater.elevation : -10000;
  }
  let speed = 1;
  let time = 0;
  let last = null;
  const frames = createFrameScheduler((now) => tick(now));
  let visible = true;
  // Nothing moves on a map without water and clouds: draw only when the
  // camera or what is shown changes. `dirty` is that change; the last
  // camera matrices are the other.
  let dirty = true;
  const lastView = new THREE.Matrix4(), lastProj = new THREE.Matrix4();
  const touch = () => { dirty = true; kick(); };
  // Points a tab has placed, drawn as pins on the ground (setPins), and the
  // height lookup they stand on.
  let heightAt = () => 0;
  let terrainMinY = 0, terrainMaxY = 0;
  let pins = [];
  let pinGroup = null;
  // The map's own markers (setMarkers): mass, hydrocarbon and start
  // positions, drawn with the icons the flat previews use, at one size on
  // screen however far the camera is, and over the hills like the game's
  // strategic view.
  let markers = [];
  let markerGroup = null;
  const markerTextures = new Map();
  const ray = new THREE.Raycaster();
  // Props a tab is about to write (setProps), drawn with the game's prop
  // shaders (scene3d/mesh.glsl.js) in the map's light, one instanced mesh
  // per blueprint. propEnv is what setMap read for them.
  let propGroups = [];
  let propMeshes = [];
  let casters = [];          // the props that cast a shadow (not the NoShadow shaders)
  let propVersion = 0;       // changes whenever the props do, for the shadow map
  let propSpan = 0;          // the tallest prop, for the shadow camera's depth
  const propOwned = [];
  let propEnv = null;
  const propCam = new THREE.Vector3();
  let propStats = { drawn: 0, skipped: [] };

  // Albedo overrides: a blueprint (lower case) drawn with a canvas instead of
  // its own albedo, so an editor shows its edit on the map as it is made.
  const albedoOverrides = new Map();
  const overrideFor = (key) => albedoOverrides.get(String(key || '').toLowerCase()) || null;

  function dropProps() {
    propMeshes.forEach((m) => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.userData.shadowMaterial?.dispose(); });
    propMeshes = [];
    casters = [];
    propSpan = 0;
    propVersion++;
    propOwned.forEach((t) => t.dispose());
    propOwned.length = 0;
  }

  function aimRay(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    return ray.ray;
  }

  // The world point the zoom goes to: the ground under a screen point, or the
  // water over it while the water is shown. Null beside the map.
  function surfaceAt(clientX, clientY) {
    if (!terrain) return null;
    const { origin, direction } = aimRay(clientX, clientY);
    const hit = marchHeightfield(origin, direction);
    if (!hit) return null;
    const point = new THREE.Vector3(hit.x, groundAt(hit.x, hit.z), -hit.z);
    const level = showWater && terrainWater ? terrainWater.elevation : -Infinity;
    if (point.y < level && origin.y > level && direction.y < 0) {
      point.copy(origin).addScaledVector(direction, (level - origin.y) / direction.y);
    }
    return point;
  }

  // The first point where a ray meets the ground, { x, z } in map units, or
  // null. Walks the heightmap instead of raycasting the terrain mesh: the mesh
  // has hundreds of thousands of triangles and a three.js raycast tests every
  // one, some 60 ms on each click and on each mouse move over the view. The
  // walk takes half-unit steps across the map's box and bisects the step
  // that crosses the ground.
  function marchHeightfield(origin, dir) {
    const [w, h] = mapSize;
    // the box: x 0..w, world z -h..0 (map z negated), y terrainMinY..terrainMaxY
    const lo = [0, terrainMinY - 1, -h], hi = [w, terrainMaxY + 1, 0];
    const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
    let t0 = 0, t1 = Infinity;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-9) {
        if (o[k] < lo[k] || o[k] > hi[k]) return null;
        continue;
      }
      let a = (lo[k] - o[k]) / d[k], b = (hi[k] - o[k]) / d[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    const above = (t) => {
      const x = o[0] + d[0] * t, z = -(o[2] + d[2] * t);
      return o[1] + d[1] * t - groundAt(Math.min(w, Math.max(0, x)), Math.min(h, Math.max(0, z)));
    };
    const horiz = Math.hypot(d[0], d[2]) || 1e-9;
    const step = 0.5 / horiz;
    let prev = t0, fPrev = above(t0);
    if (fPrev < 0) return { x: o[0] + d[0] * t0, z: -(o[2] + d[2] * t0) };
    for (let t = t0 + step; t <= t1 + step; t += step) {
      const tc = Math.min(t, t1), f = above(tc);
      if (f <= 0) {
        let a = prev, b = tc;
        for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (above(m) > 0) a = m; else b = m; }
        return { x: o[0] + d[0] * b, z: -(o[2] + d[2] * b) };
      }
      prev = tc; fPrev = f;
      if (tc >= t1) break;
    }
    return null;
  }

  // Bilinear, in map units: a prop stands where the terrain is, not on the
  // nearest grid post.
  function groundAt(x, z) {
    const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
    const a = heightAt(x0, z0), b = heightAt(x0 + 1, z0), c = heightAt(x0, z0 + 1), d = heightAt(x0 + 1, z0 + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }

  function buildProps() {
    dropProps();
    propStats = { drawn: 0, skipped: [] };
    if (!terrain || !propEnv || !propGroups.length) return;
    const tex = (img) => {
      if (!img) return null;
      const t = dataTexture(img.data instanceof Uint8Array ? img.data : new Uint8Array(img.data), img.width, img.height);
      propOwned.push(t);
      return t;
    };
    const one = (rgba) => { const t = dataTexture(new Uint8Array(rgba), 1, 1, { mips: false }); propOwned.push(t); return t; };
    const white = one([255, 255, 255, 255]), black = one([0, 0, 0, 0]), flatNormal = one([128, 128, 128, 128]);
    const l = propEnv.lighting;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (const g of propGroups) {
      const d = g.mesh;
      // The game's prop shaders need the tangent frame and the second uv set.
      if (!d?.tangents || !d?.binormals || !d?.uvs1) { propStats.skipped.push(g.key); continue; }
      if (!g.instances?.length) continue;
      // UniformScale 0: the game draws nothing (the Wreckages tab's markers,
      // whose wreck the map script spawns).
      if (g.scale === 0) { propStats.hidden = (propStats.hidden || 0) + g.instances.length; continue; }
      const tech = meshTechniqueFor(g.shaderName) || { mode: 'NORMAL_MAPPED', alphaRef: 0x80, blend: false };
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(d.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(d.normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(d.uvs, 2));
      geo.setAttribute('tangent3', new THREE.BufferAttribute(d.tangents, 3));
      geo.setAttribute('binormal3', new THREE.BufferAttribute(d.binormals, 3));
      geo.setAttribute('uv1', new THREE.BufferAttribute(d.uvs1, 2));
      geo.setIndex(new THREE.BufferAttribute(d.indices, 1));
      const mat = new THREE.ShaderMaterial({
        vertexShader: MESH_VERTEX,
        fragmentShader: withMapFog(MESH_FRAGMENT),
        defines: { [tech.mode]: 1, GAME_SPACE: 1, SUN_SHADOW: 1 },
        transparent: !!tech.blend,
        side: THREE.DoubleSide,
        uniforms: {
          ...sunShadow.uniforms,
          ...mapFog.uniforms,
          ShadowOffset: shadowOffset,
          albedoSampler: { value: overrideFor(g.key) || tex(g.texture) || white },
          normalsSampler: { value: tex(g.normalTexture) || flatNormal },
          specularSampler: { value: tex(g.specTexture) || black },
          environmentSampler: { value: propEnv.cube },
          WaterRampSampler: { value: propEnv.ramp || black },
          anisotropicSampler: { value: propEnv.brdf },
          envLodBias: { value: propEnv.envLodBias },
          sunDirection: { value: v3(l.sunDirection ?? [0, 1, 0]) },
          sunDiffuse: { value: v3(l.sunColor ?? [1, 1, 1]) },
          sunAmbient: { value: v3(l.sunAmbience ?? [0.2, 0.2, 0.2]) },
          shadowFill: { value: v3(l.shadowFillColor ?? [0, 0, 0]) },
          lightMultiplier: { value: l.lightingMultiplier ?? 1.5 },
          surfaceElevation: { value: propEnv.surface },
          abyssElevation: { value: propEnv.abyss },
          alphaRef: { value: tech.alphaRef },
          teamColor: { value: v3(TEAM_COLOR) },
          cameraPos: { value: propCam },
        },
      });
      const inst = new THREE.InstancedMesh(geo, mat, g.instances.length);
      // The bounds are in game space, the camera looks at the mirrored map.
      inst.frustumCulled = false;
      g.instances.forEach((o, i) => {
        const k = Number.isFinite(g.scale) ? g.scale : 1;
        if (o.rot) {
          // A prop already on the map: the .scmap's own matrix, columns
          // rotationX/Y/Z, its scale and its height.
          const r = o.rot, sc = o.scale || [1, 1, 1];
          m.set(
            r[0] * sc[0] * k, r[3] * sc[1] * k, r[6] * sc[2] * k, o.x,
            r[1] * sc[0] * k, r[4] * sc[1] * k, r[7] * sc[2] * k, Number.isFinite(o.y) ? o.y : groundAt(o.x, o.z),
            r[2] * sc[0] * k, r[5] * sc[1] * k, r[8] * sc[2] * k, o.z,
            0, 0, 0, 1,
          );
        } else {
          const ks = k * (o.scale || 1);
          q.setFromAxisAngle(up, o.heading || 0);
          m.compose(p.set(o.x, groundAt(o.x, o.z), o.z), q, s.set(ks, ks, ks));
        }
        inst.setMatrixAt(i, m);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.userData.propKey = String(g.key || '').toLowerCase();
      propMeshes.push(inst);
      // mesh.fx's shadow pass: every prop but the NoShadow shaders
      if (!/NoShadow/i.test(g.shaderName || '')) {
        inst.userData.shadowMaterial = new THREE.ShaderMaterial({
          vertexShader: MESH_VERTEX,
          fragmentShader: SHADOW_CASTER_FRAGMENT,
          defines: { GAME_SPACE: 1 },
          side: THREE.DoubleSide,
          uniforms: {
            albedoSampler: mat.uniforms.albedoSampler,
            alphaRef: { value: tech.blend ? Math.max(tech.alphaRef, 0x80) : tech.alphaRef },
            surfaceElevation: mat.uniforms.surfaceElevation,
            cameraPos: mat.uniforms.cameraPos,
          },
        });
        casters.push(inst);
        geo.computeBoundingSphere();
        const r = geo.boundingSphere?.radius || 0;
        if (Number.isFinite(r)) propSpan = Math.max(propSpan, r * 2 * (Number.isFinite(g.scale) ? g.scale : 1));
      }
      propStats.drawn += g.instances.length;
      scene.add(inst);
    }
  }

  function dropPins() {
    if (!pinGroup) return;
    scene.remove(pinGroup);
    pinGroup.children.forEach((sp) => sp.material.dispose());
    pinGroup = null;
  }

  // A tab's point as the flat preview draws it (.ec-marker in EntityPanel.css):
  // a dot in its colour, a light rim (--ink-80, --ink-95 when selected) and a
  // glow in its colour. Screen-sized like the marker icons, so it reads the
  // same at every zoom; one texture per colour and state.
  const pinTextures = new Map();
  function pinTexture(color, state) {
    const key = `${color}|${state}`;
    let tex = pinTextures.get(key);
    if (tex) return tex;
    const dot = state === 'focus' ? 20 : state === 'selected' ? 14 : 12;
    const rim = state === 'normal' ? 2 : 3;
    const glow = state === 'normal' ? 7 : 10;
    const px = dot + glow * 2, k = 2;   // drawn at twice the size for a clean edge
    const cv = document.createElement('canvas');
    cv.width = cv.height = px * k;
    const g = cv.getContext('2d');
    g.scale(k, k);
    const c = px / 2;
    g.shadowColor = color; g.shadowBlur = glow;
    g.beginPath(); g.arc(c, c, dot / 2, 0, Math.PI * 2);
    g.fillStyle = color; g.fill();
    g.shadowBlur = 0;
    g.beginPath(); g.arc(c, c, dot / 2 - rim / 2, 0, Math.PI * 2);
    g.lineWidth = rim;
    g.strokeStyle = state === 'normal' ? 'rgba(255,255,255,0.80)' : 'rgba(255,255,255,0.95)';
    g.stroke();
    tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace;
    tex.userData.px = px;
    pinTextures.set(key, tex);
    return tex;
  }

  function buildPins() {
    dropPins();
    if (!pins.length || !terrain) return;
    pinGroup = new THREE.Group();
    for (const p of pins) {
      const state = p.focus || p.scale > 1 ? 'focus' : p.selected ? 'selected' : 'normal';
      const tex = pinTexture(p.color || '#ffffff', state);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true }));
      sp.renderOrder = 13;
      sp.userData.px = tex.userData.px;
      sp.position.set(p.x, groundAt(p.x, p.z) + 0.5, -p.z);
      pinGroup.add(sp);
    }
    fitMarkers();
    scene.add(pinGroup);
  }

  /** The icon a marker kind is drawn with: the files and the on-screen size
   *  the 2D previews use. Mass and hydro are --size-icon-sm, a spawn is the
   *  2D preview's 24 px army icon (MapCanvas armR; no token, docs/TOKEN_GAPS.md).
   *  A spawn is the grey ACU unless the marker asks for its army's colour
   *  (m.tinted: only where armies are assigned, the Adaptive Map Helper). */
  function markerIcon(m) {
    const iconPx = parseFloat(getComputedStyle(mount).getPropertyValue('--size-icon-sm')) || 14;
    if (m.kind === 'mass') return { url: 'assets/icons/Library/mass.png', px: iconPx, pixel: false };
    if (m.kind === 'hydro') return { url: 'assets/icons/Library/energy.png', px: iconPx, pixel: false };
    const n = /^ARMY_(\d+)$/i.exec(m.name || '')?.[1];
    const url = m.tinted && n && Number(n) <= 16 ? `assets/ACU/ARMY_${n}.png` : 'assets/ACU/ACU_Spawn.png';
    return { url, px: 24, pixel: true };
  }

  // A sprite without size attenuation is sized in clip space: its height on
  // screen is scale * projection[1][1] * viewHeight / 2 pixels. Solved for the
  // icon's pixel size, refitted whenever the view's height changes.
  function fitMarkers() {
    if (!markerGroup && !pinGroup) return;
    const h = mount.clientHeight, p11 = camera.projectionMatrix.elements[5];
    if (h < 1 || !p11) return;
    for (const sp of [...(markerGroup?.children || []), ...(pinGroup?.children || [])]) {
      const k = (2 * sp.userData.px) / (h * p11);
      sp.scale.set(k, k, 1);
    }
  }

  // The 2D canvas's assignment ring (MapCanvas.jsx): a circle round a mass
  // marker, a rounded square round a hydrocarbon, filled faintly with the
  // army's colour and outlined in it. White here, tinted by the material.
  const ringTextures = new Map();
  function ringTexture(kind) {
    let tex = ringTextures.get(kind);
    if (tex) return tex;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,0.3)';
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5;
    g.beginPath();
    if (kind === 'hydro') g.roundRect(4, 4, 56, 56, 8); else g.arc(32, 32, 28, 0, Math.PI * 2);
    g.fill(); g.stroke();
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    ringTextures.set(kind, tex);
    return tex;
  }

  function markerTexture(url, pixel) {
    let tex = markerTextures.get(url);
    if (tex) return tex;
    // The frame is written linear, untouched (outputColorSpace): the icon's
    // bytes go through as they are, like the pins' CSS colours.
    tex = new THREE.TextureLoader().load(url, () => touch());
    tex.colorSpace = THREE.NoColorSpace;
    // The army icons are 12-pixel art: blown up, not smeared.
    if (pixel) { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; }
    markerTextures.set(url, tex);
    return tex;
  }

  function dropMarkers() {
    if (!markerGroup) return;
    scene.remove(markerGroup);
    markerGroup.children.forEach((sp) => sp.material.dispose());
    markerGroup = null;
  }

  function buildMarkers() {
    dropMarkers();
    if (!markers.length || !terrain) return;
    markerGroup = new THREE.Group();
    markerGroup.renderOrder = 10;
    const materials = new Map();
    for (const m of markers) {
      const icon = markerIcon(m);
      let mat = materials.get(icon.url);
      if (!mat) {
        mat = new THREE.SpriteMaterial({ map: markerTexture(icon.url, icon.pixel), sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true });
        materials.set(icon.url, mat);
      }
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = m.kind === 'spawn' ? 12 : 11;
      sp.userData.px = icon.px;
      sp.position.set(m.x, groundAt(m.x, m.z) + 0.5, -m.z);
      markerGroup.add(sp);
      if (m.ring && m.kind !== 'spawn') {
        const rm = new THREE.SpriteMaterial({ map: ringTexture(m.kind), sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true });
        try { rm.color.setStyle(m.ring, THREE.LinearSRGBColorSpace); } catch { rm.color.set(0xffffff); }
        const ring = new THREE.Sprite(rm);
        ring.renderOrder = 10;
        // the 2D ring: RING (2 px) outside the icon on every side
        ring.userData.px = icon.px + 4;
        ring.position.copy(sp.position);
        markerGroup.add(ring);
      }
    }
    fitMarkers();
    scene.add(markerGroup);
  }

  function clearMap() {
    dropMarkers();
    dropPins();
    dropProps();
    propEnv = null;
    if (terrain) scene.remove(terrain);
    if (water) scene.remove(water);
    terrainMat?.dispose(); waterMat?.dispose();
    owned.forEach((o) => o.dispose());
    owned.length = 0;
    terrain = water = terrainMat = waterMat = null;
    sky?.dispose();
    sky = null;
  }

  // A hidden tab lays its mount out at 0 x 0: resizing the canvas to that
  // and back clears it, and the tab came back black for a frame. A size of
  // zero is no size; a real change resizes and draws at once, before the
  // browser shows the cleared canvas.
  let sized = '';
  let disposed = false;
  function resize() {
    const w = mount.clientWidth, h = mount.clientHeight;
    if (w < 1 || h < 1 || `${w}x${h}` === sized) return;
    sized = `${w}x${h}`;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitMarkers();
    const pr = renderer.getPixelRatio();
    refraction.setSize(Math.round(w * pr), Math.round(h * pr));
    touch();
    // a microtask still runs before the browser paints, and after the
    // scene's own setup when this is the first call from inside it
    queueMicrotask(() => {
      if (disposed) return;
      dirty = false;
      try { draw(performance.now()); } catch { dirty = true; kick(); }
    });
  }
  const ro = new ResizeObserver(resize);
  ro.observe(mount);
  resize();
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); });
  io.observe(mount);
  const offActivity = onAppActivity(() => kick());

  // What a frame through `cam` needs before it is drawn: the camera's place in
  // every shader, the props' shadow map around `focus`, the refraction map.
  function prepare(cam, focus, distance) {
    cam.updateMatrixWorld();
    const p = cam.position;
    const fa = new THREE.Vector3(p.x, p.y, -p.z);
    terrainMat.uniforms.CameraPosition.value.copy(fa);
    propCam.copy(fa);
    mapFog.update(cam, distance);
    // the props' shadow map, around the point the camera turns about
    if (showShadows && casters.length) {
      const [w, h] = mapSize;
      // The game's shadow volume reaches 3 × zoom into the view (ren_ShadowCoeff);
      // a box of 1.5 × the distance each side around the focus covers about that.
      const radius = Math.min(Math.max(distance * 1.5, 24), Math.max(w, h) * 0.75);
      sunShadow.update(renderer, scene, casters, {
        center: focus,
        radius,
        span: (mapHeightSpan || 100) + propSpan + 50,
        sun: terrainMat.uniforms.SunDirection.value.toArray(),
        version: propVersion,
      });
      // one and a half texels along the normal keeps a prop from shading itself
      shadowOffset.value = 1.5 * sunShadow.uniforms.ShadowTexel.value * 2 * radius;
    } else sunShadow.off();
    const withWater = showWater && water;
    if (withWater) {
      waterMat.uniforms.ViewPosition.value.copy(fa);
      waterMat.uniforms.Time.value = time;
      // 1. the refraction map: the terrain, alpha 0 under the water line
      water.visible = false;
      if (markerGroup) markerGroup.visible = false;
      terrainMat.uniforms.refractionPass.value = true;
      renderer.setRenderTarget(refraction);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, cam);
    }
    // 2. the frame: terrain, then the water over it
    terrainMat.uniforms.refractionPass.value = false;
    if (water) water.visible = !!withWater;
    if (markerGroup) markerGroup.visible = true;
  }

  function draw(now) {
    // The game clocks water in sim ticks, ten a second (FAF editor
    // FaWaterShader: _Time.y * 10); in seconds the waves crawl ten times slow.
    if (last != null) time += ((now - last) / 1000) * 10 * speed;
    if (last != null && turnRate) orbit.turn(((now - last) / 1000) * turnRate);
    last = now;
    lastDraw = now;
    renderer.setClearColor(0x0b0e12, 1);
    if (!terrain) { renderer.setRenderTarget(null); renderer.clear(); return; }
    prepare(camera, orbit.target, orbit.distance);
    renderer.setClearColor(0x0b0e12, 1);
    if (sky && sky.stats.glow) {
      // The game's bloom (bloom.js): the frame into a target, the decals'
      // glow into the mask with the terrain over it in black (what covers
      // the sky covers its glow), then copy, blur and add onto the canvas.
      bloom ||= createBloom(renderer);
      bloom.resize();
      renderer.setRenderTarget(bloom.frame);
      sky.render(renderer, camera, time);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.setRenderTarget(bloom.mask);
      renderer.autoClear = true;
      sky.renderGlow(renderer, camera);
      renderer.autoClear = false;
      renderer.clearDepth();
      const shown = scene.children.map((o) => o.visible);
      scene.children.forEach((o) => { o.visible = o === terrain; });
      terrain.material = COVER_MATERIAL;
      renderer.render(scene, camera);
      terrain.material = terrainMat;
      scene.children.forEach((o, i) => { o.visible = shown[i]; });
      renderer.autoClear = true;
      bloom.compose();
      return;
    }
    renderer.setRenderTarget(null);
    renderer.clear();
    if (sky) {
      sky.render(renderer, camera, time);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    } else {
      renderer.render(scene, camera);
    }
  }

  // Something moves on its own: water or clouds with the clock running, or
  // the camera turning, and only while the window is in front.
  const animating = () => isAppActive() && !!terrain
    && (!!turnRate || (speed > 0 && ((showWater && water) || sky?.stats?.cirrus > 0)));

  // The loop runs only while something changes: a still view costs nothing,
  // not even a callback a frame, and an animation only wakes the page for the
  // frames it draws. kick() restarts it.
  function tick(now) {
    if (!visible || document.hidden) { last = null; return; }
    camera.updateMatrixWorld();
    const animated = animating();
    const moved = !lastView.equals(camera.matrixWorld) || !lastProj.equals(camera.projectionMatrix);
    if (moved || dirty || (animated && now - lastDraw >= 800 / ANIMATION_FPS)) {
      dirty = false;
      draw(now);
      camera.updateMatrixWorld();
      lastView.copy(camera.matrixWorld);
      lastProj.copy(camera.projectionMatrix);
    } else if (!animated) {
      last = null;   // the water clock does not jump when it moves again
    }
    // a camera on the move draws on the next frame; water and clouds after a pause
    if (moved) frames.now();
    else if (animated) frames.after(lastDraw + 1000 / ANIMATION_FPS - performance.now() - 2);
  }
  function kick() { frames.now(); }
  kick();

  // The first frames after new textures and shaders come out empty while the
  // GPU process takes them in; a view that draws only on change would keep
  // that empty frame. A few more draws over the next second settle it.
  let settleTimer = 0;
  function settle() {
    clearTimeout(settleTimer);
    let n = 0;
    const step = () => { touch(); if (++n < 4) settleTimer = setTimeout(step, 300); };
    settleTimer = setTimeout(step, 120);
  }

  // horizon: low over the map, so the sky above it fills most of the view.
  function frameMap({ reset = false, horizon = false } = {}) {
    const r = Math.max(mapSize[0], mapSize[1]) * 0.42;
    if (horizon) orbit.frame(center, r, { elevation: 0.1, distance: 1.9 });
    else orbit.frame(center, r, { reset });
  }

  return {
    /** The result of 'terrain-preview-load'. Returns what the view should say about it. */
    setMap(res) {
      touch();
      clearMap();
      const [w, h] = res.size;
      mapSize = [w, h];
      const tech = techniqueFor(res.technique);
      const { geometry, minY, maxY, height } = buildTerrainGeometry(res.heightmap, res.size, res.heightmapScale);
      heightAt = height;
      terrainMinY = minY; terrainMaxY = maxY;
      owned.push(geometry);

      const albedo = arrayTexture(res.albedo);
      const normal = arrayTexture(res.normal);
      const blank = dataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, { mips: false });
      const tex = (img) => (img ? dataTexture(new Uint8Array(img.data), img.width, img.height) : blank);
      const maskA = tex(res.masks?.[0]);
      const maskB = tex(res.masks?.[1]);
      const waterMap = tex(res.waterMap);
      const rampImg = res.ramp;
      const ramp = rampImg
        // tex1D samples the first row; the file is a few identical rows
        ? dataTexture(new Uint8Array(rampImg.data.slice(0, rampImg.width * 4)), rampImg.width, 1, { mips: false })
        : dataTexture(new Uint8Array([0, 128, 160, 255]), 1, 1, { mips: false });
      ramp.wrapS = ramp.wrapT = THREE.ClampToEdgeWrapping;
      owned.push(albedo, normal, blank, maskA, maskB, waterMap, ramp);

      const l = res.lighting || {};
      mapFog.setLighting(l);
      const ws = { ...SHADER_DEFAULTS, ...(res.water || {}) };
      const elevation = ws.elevation;
      const hasWater = !!res.water?.waterPresent;
      const decals = buildDecals(res.decals, res.size);
      if (decals) owned.push(...decals.textures);
      decalCounts = decals ? decals.counts : { normal: 0, albedo: 0 };
      const decalDefines = decals ? { DECALS: 1, ...(tech.family === 'TTERRAINXP' ? { DECALS_XP: 1 } : {}) } : {};
      mapHeightSpan = maxY - minY;

      terrainMat = new THREE.ShaderMaterial({
        vertexShader: TERRAIN_VERTEX,
        fragmentShader: withMapFog(terrainFragment(tech.family)),
        defines: { MACRO: 0, ...tech.defines, ...decalDefines, SUN_SHADOW: 1 },
        uniforms: {
          ...(decals ? decals.uniforms : {}),
          ...sunShadow.uniforms,
          ...mapFog.uniforms,
          AlbedoArray: { value: albedo },
          NormalArray: { value: normal },
          UtilitySamplerA: { value: maskA },
          UtilitySamplerB: { value: maskB },
          // A map without water still stores the editor's depth map (from the
          // elevation it would have); the game draws no water colour there.
          UtilitySamplerC: { value: hasWater ? waterMap : blank },
          WaterRampSampler: { value: ramp },
          AlbedoTile: { value: res.albedoTile },
          NormalTile: { value: res.normalTile },
          TerrainScale: { value: 1 / w },
          TerrainScaleZ: { value: 1 / h },
          CameraPosition: { value: new THREE.Vector3() },
          LightingMultiplier: { value: l.lightingMultiplier ?? 1.5 },
          SunDirection: { value: v3(l.sunDirection ?? [0, 1, 0]) },
          SunAmbience: { value: v3(l.sunAmbience ?? [0.2, 0.2, 0.2]) },
          SunColor: { value: v3(l.sunColor ?? [1, 1, 1]) },
          ShadowFillColor: { value: v3(l.shadowFillColor ?? [0, 0, 0]) },
          SpecularColor: { value: new THREE.Vector4(...(l.specularColor ?? [0, 0, 0, 0])) },
          // without water, the engine's elevation is below everything
          WaterElevation: { value: hasWater ? elevation : -10000 },
          refractionPass: { value: false },
          OverlayOn: overlayUniforms.OverlayOn,
          OverlaySampler: overlayUniforms.OverlaySampler,
          OverlayRect: overlayUniforms.OverlayRect,
          PlayableOn: overlayUniforms.PlayableOn,
          PlayableRect: overlayUniforms.PlayableRect,
        },
      });
      terrain = new THREE.Mesh(geometry, terrainMat);
      scene.add(terrain);

      const envSrc = res.envCube || res.cube;
      const envCube = envSrc ? cubeTexture(envSrc, { mips: true }) : new THREE.CubeTexture();
      owned.push(envCube);
      const lut = res.brdf || brdfFallback();
      const brdf = dataTexture(new Uint8Array(lut.data), lut.width, lut.height, { mips: false });
      brdf.wrapS = brdf.wrapT = THREE.ClampToEdgeWrapping;
      owned.push(brdf);
      propEnv = {
        lighting: l, cube: envCube, ramp, brdf, envLodBias: envLodBias(envSrc?.size || 0),
        surface: hasWater ? elevation : 0,
        abyss: hasWater ? (ws.elevationAbyss ?? 0) : 0,
      };
      terrainWater = hasWater ? { map: waterMap, blank, elevation } : null;
      applyTerrainWater();

      if (hasWater) {
        const cube = res.cube ? cubeTexture(res.cube) : new THREE.CubeTexture();
        owned.push(cube);
        const flat = dataTexture(new Uint8Array([128, 128, 255, 0]), 1, 1);
        owned.push(flat);
        const waves = (res.waves || []).map((wv) => (wv ? dataTexture(new Uint8Array(wv.data), wv.width, wv.height) : flat));
        waves.forEach((t) => t !== flat && owned.push(t));
        const mv = (ws.waveTextures || []).map((t) => t.movement);
        const rr = ws.waveNormalRepeats ? [...ws.waveNormalRepeats] : [];
        waterMat = new THREE.ShaderMaterial({
          vertexShader: WATER_VERTEX,
          fragmentShader: withMapFog(WATER_FRAGMENT),
          defines: { UTILITY_TEXTURE: 1 },
          transparent: false,
          uniforms: {
            ...mapFog.uniforms,
            WaterElevation: { value: elevation },
            Time: { value: 0 },
            ViewPosition: { value: new THREE.Vector3() },
            TerrainScale: { value: new THREE.Vector2(1 / w, 1 / h) },
            normalRepeatRate: { value: rr.length === 4 ? new THREE.Vector4(...rr) : new THREE.Vector4(0.0009, 0.009, 0.05, 0.5) },
            normal1Movement: { value: new THREE.Vector2(...(mv[0] || [0.5, -0.95])) },
            normal2Movement: { value: new THREE.Vector2(...(mv[1] || [0.05, -0.095])) },
            normal3Movement: { value: new THREE.Vector2(...(mv[2] || [0.01, 0.03])) },
            normal4Movement: { value: new THREE.Vector2(...(mv[3] || [0.0005, 0.0009])) },
            SkySampler: { value: cube },
            NormalSampler0: { value: waves[0] || flat },
            NormalSampler1: { value: waves[1] || flat },
            NormalSampler2: { value: waves[2] || flat },
            NormalSampler3: { value: waves[3] || flat },
            RefractionSampler: { value: refraction.texture },
            UtilitySamplerC: { value: waterMap },
            waterColor: { value: v3(ws.surfaceColor) },
            waterLerp: { value: new THREE.Vector2(...ws.colorLerp) },
            refractionScale: { value: ws.refractionScale },
            skyreflectionAmount: { value: ws.skyReflection },
            waveCrestThreshold: { value: 1 },
            waveCrestColor: { value: new THREE.Vector3(1, 1, 1) },
            SunShininess: { value: ws.sunShininess },
            SunDirection: { value: v3(ws.sunDirection) },
            SunColor: { value: v3(ws.sunColor) },
          },
        });
        // the game draws water over the map only
        const plane = new THREE.PlaneGeometry(w, h, 1, 1);
        plane.rotateX(-Math.PI / 2);
        owned.push(plane);
        water = new THREE.Mesh(plane, waterMat);
        water.position.set(w / 2, 0, -h / 2);
        scene.add(water);
        mapWaves = null;
        applyWaves();
      }

      center = new THREE.Vector3(w / 2, (minY + maxY) / 2, -h / 2);
      camera.far = Math.max(w, h) * 12;
      camera.near = Math.max(0.5, Math.max(w, h) / 20000);
      camera.updateProjectionMatrix();
      frameMap({ reset: true });
      mapSky = res.sky || null;
      sky = createSky(skyOverride || mapSky);
      buildPins();
      buildMarkers();
      buildProps();
      settle();
      if (terrainMat.uniforms.DecalsOn) terrainMat.uniforms.DecalsOn.value = showDecals;
      return { technique: res.technique, family: tech.family, exact: tech.exact, hasWater, sky: sky?.stats || null, decals: decalCounts };
    },

    /** Props on the ground, one entry per blueprint: [{ mesh, texture,
     *  normalTexture, specTexture, shaderName, scale, instances: [{ x, z,
     *  heading, scale }] }], positions in map units (scene3d/load.js shapes). */
    setProps(groups) { touch(); propGroups = Array.isArray(groups) ? groups : []; buildProps(); settle(); return propStats; },

    /** What the last setProps drew, and the blueprints it could not. */
    propStats: () => propStats,

    /** The sky the map's .scmap names, with its decoded images, or null. */
    mapSkyObject: () => mapSky,

    /** Pins on the ground: [{ x, z, color, selected, focus }] in map units. */
    setPins(list) { touch(); pins = Array.isArray(list) ? list : []; buildPins(); },

    /** The map's markers, [{ kind: 'mass' | 'hydro' | 'spawn', name, x, z }] in map units. */
    setMarkers(list) { touch(); markers = Array.isArray(list) ? list : []; buildMarkers(); },

    /** The marker whose icon is nearest a screen point, within `px` pixels, or null. */
    markerAt(clientX, clientY, px = 10) {
      if (!markerGroup || !markers.length) return null;
      const r = renderer.domElement.getBoundingClientRect();
      camera.updateMatrixWorld();
      const v = new THREE.Vector3();
      let best = null, bestD = px;
      for (const m of markers) {
        v.set(m.x, groundAt(m.x, m.z) + 0.5, -m.z).project(camera);
        if (v.z > 1) continue;
        const d = Math.hypot(r.left + ((v.x + 1) / 2) * r.width - clientX, r.top + ((1 - v.y) / 2) * r.height - clientY);
        if (d <= bestD) { bestD = d; best = m; }
      }
      return best;
    },

    /** The map point under a screen point, { x, z } in map units, or null. */
    pick(clientX, clientY) {
      if (!terrain) return null;
      const { origin, direction } = aimRay(clientX, clientY);
      return marchHeightfield(origin, direction);
    },

    /** Draw this sky (the skyBox fields plus albedoImage / cirrusImage)
     *  instead of the map's own; null gives the map's back. */
    setSky(s) {
      skyOverride = s || null;
      sky?.dispose();
      sky = terrain ? createSky(skyOverride || mapSky) : null;
      settle();
      return sky?.stats || null;
    },
    /**
     * The whole map from straight above, `size` pixels square, as RGBA with
     * the top row first; the short side of a rectangular map ends in black.
     * No fog, sky, markers or pins. A camera far off with a narrow lens, so
     * hills do not lean and the shaders see the view they always get.
     */
    snapshot(size) {
      if (!terrain) return null;
      const half = Math.max(mapSize[0], mapSize[1]) / 2;
      const away = half * 40;
      const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(1 / 40)), 1, away * 0.9, away * 1.1);
      cam.up.set(0, 0, -1);
      cam.position.set(center.x, center.y + away, center.z);
      cam.lookAt(center);
      const target = new THREE.WebGLRenderTarget(size, size, { samples: size > 2048 ? 0 : 4 });
      const kept = [refraction.width, refraction.height];
      const shown = [markerGroup, pinGroup].filter(Boolean).map((g) => [g, g.visible]);
      const rgba = new Uint8Array(size * size * 4);
      try {
        refraction.setSize(size, size);
        shown.forEach(([g]) => { g.visible = false; });
        mapFog.setOn(false);
        prepare(cam, center, half * 2);
        shown.forEach(([g]) => { g.visible = false; });
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 1);
        renderer.clear();
        renderer.render(scene, cam);
        renderer.readRenderTargetPixels(target, 0, 0, size, size, rgba);
        // the shaders keep other things in alpha; a preview is opaque
        for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
      } finally {
        mapFog.setOn(true);
        shown.forEach(([g, on]) => { g.visible = on; });
        renderer.setRenderTarget(null);
        refraction.setSize(...kept);
        target.dispose();
        touch();
      }
      return rgba;
    },
    setWaterVisible(on) { touch(); showWater = !!on; applyTerrainWater(); },
    /**
     * The Wave Normals tab's bake on the map's water: { slots: [{ slot, rgba,
     * width, height }], movement: [[x, y] ×4], repeat: [r ×4], crest }, the
     * map's own waves for every part left out; null gives the map's back.
     */
    setWaves(w) {
      touch();
      waveTex.forEach((t) => t?.dispose());
      waveTex = [0, 1, 2, 3].map((s) => {
        const l = w?.slots?.find((x) => x && x.slot === s);
        return l ? dataTexture(new Uint8Array(l.rgba), l.width, l.height ?? l.width) : null;
      });
      waveOverride = w || null;
      applyWaves();
    },
    /**
     * A tab's layer over the terrain: a canvas (or { width, height, data }
     * RGBA) whose top left lies at map x, z and that covers `size` map units
     * square; its alpha says how much it covers. null takes it away.
     */
    setOverlay(image, rect = null) {
      overlayTex?.dispose();
      overlayTex = null;
      if (image) {
        if (typeof HTMLCanvasElement !== 'undefined' && image instanceof HTMLCanvasElement) {
          overlayTex = new THREE.CanvasTexture(image);
          overlayTex.colorSpace = THREE.NoColorSpace;
          overlayTex.flipY = false;
          overlayTex.generateMipmaps = false;
          overlayTex.minFilter = THREE.LinearFilter;
        } else if (image.data) {
          overlayTex = dataTexture(new Uint8Array(image.data), image.width, image.height, { mips: false });
        }
        if (overlayTex) overlayTex.wrapS = overlayTex.wrapT = THREE.ClampToEdgeWrapping;
      }
      const [w] = mapSize;
      overlayUniforms.OverlaySampler.value = overlayTex;
      overlayUniforms.OverlayRect.value.set(rect?.x ?? 0, rect?.z ?? 0, rect?.size > 0 ? rect.size : w);
      overlayUniforms.OverlayOn.value = !!overlayTex;
      touch();
    },
    /** Fly the camera to (x, z) in map units, close in, keeping its angles. */
    focusAt(x, z, radius = null) {
      if (!terrain || !Number.isFinite(x) || !Number.isFinite(z)) return;
      const r = radius > 0 ? radius : Math.max(24, Math.max(mapSize[0], mapSize[1]) * 0.05);
      orbit.frame(new THREE.Vector3(x, groundAt(x, z), -z), r);
      touch();
    },
    /** Darken the terrain outside { x1, y1, x2, y2 } (map units, _save.lua's
     *  area); null shows the whole map evenly. */
    setPlayable(rect) {
      const ok = rect && [rect.x1, rect.y1, rect.x2, rect.y2].every(Number.isFinite) && rect.x2 > rect.x1 && rect.y2 > rect.y1;
      overlayUniforms.PlayableOn.value = !!ok;
      if (ok) overlayUniforms.PlayableRect.value.set(rect.x1, rect.y1, rect.x2, rect.y2);
      touch();
    },
    /** The props' sun shadows on or off. */
    setShadowsVisible(on) { showShadows = !!on; touch(); },
    /** Draw `blueprint`'s props with `canvas` as their albedo (same layout as
     *  the DDS: top row first); a new canvas for the same blueprint updates
     *  it in place. No canvas gives the blueprint its own albedo back. */
    setAlbedoOverride(blueprint, canvas) {
      const key = String(blueprint || '').toLowerCase();
      if (!key || disposed) return;
      touch();
      let t = albedoOverrides.get(key);
      if (!canvas) {
        if (!t) return;
        albedoOverrides.delete(key);
        t.dispose();
        buildProps();
        settle();
        return;
      }
      if (t && t.image !== canvas) {
        // A new canvas of another size needs a new texture.
        if (t.image?.width !== canvas.width || t.image?.height !== canvas.height) { t.dispose(); t = null; albedoOverrides.delete(key); }
        else { t.image = canvas; t.needsUpdate = true; }
      }
      if (!t) {
        t = new THREE.CanvasTexture(canvas);
        t.colorSpace = THREE.NoColorSpace;
        t.flipY = false;
        t.premultiplyAlpha = false;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = true;
        albedoOverrides.set(key, t);
      }
      for (const m of propMeshes) {
        if (m.userData.propKey === key) m.material.uniforms.albedoSampler.value = t;
      }
      settle();
    },
    /** The map's distance fog on or off. */
    setFogVisible(on) { mapFog.setOn(on); touch(); },
    /** The map's terrain decals on or off. */
    setDecalsVisible(on) {
      showDecals = !!on;
      if (terrainMat?.uniforms.DecalsOn) { terrainMat.uniforms.DecalsOn.value = showDecals; touch(); }
    },
    /** The clock of the water and clouds: 0 stops it, 1 is the game's. */
    setSpeed(s) { speed = s; touch(); },
    /** Turn the camera around the map, radians a second; 0 stops. */
    setTurn(rate) { turnRate = Number(rate) || 0; touch(); },
    frame: (opts) => { touch(); frameMap(opts); },

    dispose() {
      disposed = true;
      waveTex.forEach((t) => t?.dispose());
      frames.cancel();
      clearTimeout(settleTimer);
      visible = false;
      ro.disconnect();
      io.disconnect();
      offActivity();
      orbit.dispose();
      clearMap();
      refraction.dispose();
      bloom?.dispose();
      sunShadow.dispose();
      albedoOverrides.forEach((t) => t.dispose());
      albedoOverrides.clear();
      overlayTex?.dispose();
      markerTextures.forEach((t) => t.dispose());
      pinTextures.forEach((t) => t.dispose());
      ringTextures.forEach((t) => t.dispose());
      renderer.dispose();
      // Give the GL context back now: Chromium keeps ~16 and drops the
      // oldest (the navbar haze) when a new one would pass the limit.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
