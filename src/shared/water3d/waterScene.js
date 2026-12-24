/**
 * waterScene.js — Forged Alliance's water in three.js, drawn the way the game
 * draws it: the sea floor first, into a refraction map, then the water surface
 * on top with the ported Water_HighFidelity shader (water2.glsl.js).
 *
 *   const scene = createWaterScene(mount);
 *   scene.setEnvironment({ water, lighting, cube, ramp });   // from 'water-preview-load'
 *   scene.setLayers([{ slot, rgba, width, height }, …]);     // the four normal maps
 *   scene.setMotion({ movement: [[x,y]×4], repeat: [r×4] });
 *   scene.setDepth(0.5);  scene.setSpeed(1);
 *   scene.dispose();
 *
 * Units are FA world units (ogrids), the same ones the map's repeat rates and
 * movement vectors are written in. Time runs in seconds, as the engine's does.
 *
 * Colour is not managed: the game writes its shader output straight to an
 * 8-bit back buffer, so this does too (no sRGB conversion, no tone mapping).
 */

import * as THREE from 'three';
import { createOrbit } from '../scene3d/orbit.js';
import { isAppActive, onAppActivity, createFrameScheduler } from '../appActivity.js';

// The waves move slowly: 30 frames a second look the same as the screen's rate.
const ANIMATION_FPS = 30;
import { WATER_VERTEX, WATER_FRAGMENT, FLOOR_VERTEX, FLOOR_FRAGMENT } from './water2.glsl.js';

/** Edge of the water and floor planes, in world units: past the horizon of any view. */
const PLANE = 16384;

/** water2.fx's own defaults, used until a map's settings arrive. */
export const SHADER_DEFAULTS = {
  surfaceColor: [0, 0.7, 1.5],
  colorLerp: [0.3, 0.3],
  refractionScale: 0.015,
  skyReflection: 1.5,
  sunShininess: 50,
  sunDirection: [0.09955, -0.96268, 0.25187],  // normalize(0.1, -0.967, 0.253)
  sunColor: [0.8127, 0.4741, 0.3386],          // normalize(1.2, 0.7, 0.5)
  elevation: 25,
  elevationAbyss: 0,
};

function dataTexture(rgba, width, height, { repeat = false } = {}) {
  const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    // water2.fx: MIN/MAG/MIP LINEAR, no anisotropy
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
  } else {
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
  }
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

/** A flat normal (0.5, 0.5, 1) with no crest: what an empty slot contributes. */
function flatNormal() {
  return dataTexture(new Uint8Array([128, 128, 255, 0]), 1, 1, { repeat: true });
}

const vec3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

export function createWaterScene(mount) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x0b0e12, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
  mount.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 20000);
  const scene = new THREE.Scene();
  const refraction = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  refraction.texture.colorSpace = THREE.NoColorSpace;

  const placeholderCube = new THREE.CubeTexture();
  const rampFallback = dataTexture(new Uint8Array([0, 128, 160, 255]), 1, 1);

  const floorMat = new THREE.ShaderMaterial({
    vertexShader: FLOOR_VERTEX,
    fragmentShader: FLOOR_FRAGMENT,
    uniforms: {
      CameraPosition: { value: new THREE.Vector3() },
      WaterElevation: { value: SHADER_DEFAULTS.elevation },
      LightingMultiplier: { value: 1.5 },
      SunDirection: { value: new THREE.Vector3(0.6, 0.7, 0.3).normalize() },
      SunColor: { value: new THREE.Vector3(1.1, 1.0, 0.9) },
      SunAmbience: { value: new THREE.Vector3(0.2, 0.2, 0.2) },
      ShadowFillColor: { value: new THREE.Vector3(0.1, 0.1, 0.1) },
      SpecularColor: { value: new THREE.Vector4(0, 0, 0, 0) },
      WaterRampSampler: { value: rampFallback },
      LowerAlbedoSampler: { value: rampFallback },
      LowerAlbedoScale: { value: 4 },
      hasLowerAlbedo: { value: false },
      waterDepth: { value: 0.5 },
      albedo: { value: new THREE.Vector3(0.42, 0.38, 0.3) },
      floorAlpha: { value: 0 },
    },
  });

  const flat = flatNormal();
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms: {
      WaterElevation: { value: SHADER_DEFAULTS.elevation },
      Time: { value: 0 },
      ViewPosition: { value: new THREE.Vector3() },
      normalRepeatRate: { value: new THREE.Vector4(0.0009, 0.009, 0.05, 0.5) },
      normal1Movement: { value: new THREE.Vector2(0.5, -0.95) },
      normal2Movement: { value: new THREE.Vector2(0.05, -0.095) },
      normal3Movement: { value: new THREE.Vector2(0.01, 0.03) },
      normal4Movement: { value: new THREE.Vector2(0.0005, 0.0009) },
      SkySampler: { value: placeholderCube },
      NormalSampler0: { value: flat },
      NormalSampler1: { value: flat },
      NormalSampler2: { value: flat },
      NormalSampler3: { value: flat },
      RefractionSampler: { value: refraction.texture },
      UtilityC: { value: new THREE.Vector4(1, 0.5, 0, 0) },
      waterColor: { value: vec3(SHADER_DEFAULTS.surfaceColor) },
      waterLerp: { value: new THREE.Vector2(...SHADER_DEFAULTS.colorLerp) },
      refractionScale: { value: SHADER_DEFAULTS.refractionScale },
      skyreflectionAmount: { value: SHADER_DEFAULTS.skyReflection },
      waveCrestThreshold: { value: 1 },
      waveCrestColor: { value: new THREE.Vector3(1, 1, 1) },
      SunShininess: { value: SHADER_DEFAULTS.sunShininess },
      SunDirection: { value: vec3(SHADER_DEFAULTS.sunDirection) },
      SunColor: { value: vec3(SHADER_DEFAULTS.sunColor) },
    },
  });

  const geometry = new THREE.PlaneGeometry(PLANE, PLANE, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(geometry, floorMat);
  const water = new THREE.Mesh(geometry, waterMat);
  scene.add(floor);
  scene.add(water);

  let elevation = SHADER_DEFAULTS.elevation;
  let abyss = SHADER_DEFAULTS.elevationAbyss;
  let depth = 0.5;
  let speed = 1;
  let time = 0;
  let last = null;
  let lastDraw = 0;
  const frames = createFrameScheduler((now) => tick(now));
  let visible = true;
  let cubeTex = null;
  let rampTex = null;
  let albedoTex = null;
  const layerTex = [null, null, null, null];

  function placeFloor() {
    // UtilityTextureC.g is the engine's depth, 0 at the surface; the floor is
    // put where that depth would be, between the water and the abyss level.
    floor.position.y = elevation - depth * Math.max(1, elevation - abyss);
  }

  // a camera move draws on the next frame instead of waiting for the wave clock
  const orbit = createOrbit(renderer.domElement, camera, () => loop(), {
    pickPoint(clientX, clientY) {
      const r = renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
      return ray.intersectObject(water, false)[0]?.point || null;
    },
  });
  orbit.frame(new THREE.Vector3(0, elevation, 0), 70, { reset: true });

  function resize() {
    const w = Math.max(1, mount.clientWidth);
    const h = Math.max(1, mount.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    refraction.setSize(Math.round(w * pr), Math.round(h * pr));
  }
  const ro = new ResizeObserver(resize);
  ro.observe(mount);
  resize();

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); });
  const offActivity = onAppActivity((on) => { if (on && visible) loop(); });
  io.observe(mount);

  function draw(now) {
    // The game clocks water in sim ticks, ten a second (FAF editor
    // FaWaterShader: _Time.y * 10); in seconds the waves crawl ten times slow.
    if (last != null) time += ((now - last) / 1000) * 10 * speed;
    last = now;
    camera.updateMatrixWorld();
    const p = camera.position;
    const fa = new THREE.Vector3(p.x, p.y, -p.z);
    waterMat.uniforms.ViewPosition.value.copy(fa);
    floorMat.uniforms.CameraPosition.value.copy(fa);
    waterMat.uniforms.Time.value = time;

    // 1. the refraction map: the floor alone, alpha 0 where it is under water
    water.visible = false;
    floorMat.uniforms.floorAlpha.value = 0;
    renderer.setRenderTarget(refraction);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. the frame: floor, then the water over it
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x0b0e12, 1);
    water.visible = true;
    floorMat.uniforms.floorAlpha.value = 1;
    renderer.render(scene, camera);
  }

  function tick(now) {
    if (!visible || document.hidden) { last = null; return; }
    draw(now);
    lastDraw = now;
    // behind another window, or idle, the last frame stays; onAppActivity resumes
    if (!isAppActive()) { last = null; return; }
    frames.after(lastDraw + 1000 / ANIMATION_FPS - performance.now() - 2);
  }
  function loop() { frames.now(); }
  loop();

  return {
    /** Map water and lighting, sky cube and water ramp from 'water-preview-load'. */
    setEnvironment({ water: w = {}, lighting: l = null, cube = null, ramp = null, lowerAlbedo = null } = {}) {
      const s = { ...SHADER_DEFAULTS, ...w };
      const u = waterMat.uniforms;
      u.waterColor.value.set(...s.surfaceColor);
      u.waterLerp.value.set(...s.colorLerp);
      u.refractionScale.value = s.refractionScale;
      u.skyreflectionAmount.value = s.skyReflection;
      u.SunShininess.value = s.sunShininess;
      u.SunDirection.value.set(...s.sunDirection);
      u.SunColor.value.set(...s.sunColor);
      elevation = s.elevation;
      abyss = Math.min(s.elevationAbyss ?? 0, elevation - 1);
      u.WaterElevation.value = elevation;
      floorMat.uniforms.WaterElevation.value = elevation;
      placeFloor();
      orbit.frame(new THREE.Vector3(0, elevation, 0), 70);

      if (l) {
        const f = floorMat.uniforms;
        f.LightingMultiplier.value = l.lightingMultiplier;
        f.SunDirection.value.set(...l.sunDirection);
        f.SunColor.value.set(...l.sunColor);
        f.SunAmbience.value.set(...l.sunAmbience);
        f.ShadowFillColor.value.set(...l.shadowFillColor);
        f.SpecularColor.value.set(...l.specularColor);
      }

      if (cube) {
        cubeTex?.dispose();
        const faces = cube.faces.map((data) => {
          const t = new THREE.DataTexture(new Uint8Array(data), cube.size, cube.size, THREE.RGBAFormat);
          t.flipY = false;
          return t;
        });
        cubeTex = new THREE.CubeTexture(faces);
        cubeTex.colorSpace = THREE.NoColorSpace;
        cubeTex.flipY = false;
        cubeTex.minFilter = THREE.LinearFilter;   // the stock cubes carry one level
        cubeTex.magFilter = THREE.LinearFilter;
        cubeTex.generateMipmaps = false;
        cubeTex.needsUpdate = true;
        u.SkySampler.value = cubeTex;
      }
      if (ramp) {
        rampTex?.dispose();
        // tex1D samples the first row; the file is a few identical rows
        rampTex = dataTexture(new Uint8Array(ramp.data.slice(0, ramp.width * 4)), ramp.width, 1);
        floorMat.uniforms.WaterRampSampler.value = rampTex;
      }
      albedoTex?.dispose();
      albedoTex = null;
      if (lowerAlbedo) {
        albedoTex = dataTexture(new Uint8Array(lowerAlbedo.data), lowerAlbedo.width, lowerAlbedo.height, { repeat: true });
        floorMat.uniforms.LowerAlbedoSampler.value = albedoTex;
        floorMat.uniforms.LowerAlbedoScale.value = lowerAlbedo.scale;
      }
      floorMat.uniforms.hasLowerAlbedo.value = !!lowerAlbedo;
    },

    /** The four normal maps, by slot. A missing slot contributes a flat normal. */
    setLayers(layers = []) {
      for (let s = 0; s < 4; s++) {
        const l = layers.find((x) => x && x.slot === s);
        layerTex[s]?.dispose();
        layerTex[s] = l ? dataTexture(new Uint8Array(l.rgba), l.width, l.height ?? l.width, { repeat: true }) : null;
        waterMat.uniforms[`NormalSampler${s}`].value = layerTex[s] ?? flat;
      }
    },

    setMotion({ movement = [], repeat = [] } = {}) {
      const u = waterMat.uniforms;
      movement.forEach((m, i) => u[`normal${i + 1}Movement`].value.set(m[0], m[1]));
      if (repeat.length === 4) u.normalRepeatRate.value.set(...repeat);
    },

    setCrest(threshold, color = [1, 1, 1]) {
      waterMat.uniforms.waveCrestThreshold.value = threshold;
      waterMat.uniforms.waveCrestColor.value.set(...color);
    },

    setDepth(d) {
      depth = Math.min(1, Math.max(0, d));
      waterMat.uniforms.UtilityC.value.y = depth;
      floorMat.uniforms.waterDepth.value = depth;
      placeFloor();
    },

    setSpeed(s) { speed = s; },

    dispose() {
      frames.cancel();
      offActivity();
      visible = false;
      ro.disconnect();
      io.disconnect();
      orbit.dispose();
      geometry.dispose();
      floorMat.dispose();
      waterMat.dispose();
      refraction.dispose();
      flat.dispose();
      rampFallback.dispose();
      cubeTex?.dispose();
      rampTex?.dispose();
      albedoTex?.dispose();
      layerTex.forEach((t) => t?.dispose());
      renderer.dispose();
      // Give the GL context back now: Chromium keeps ~16 and drops the
      // oldest (the navbar haze) when a new one would pass the limit.
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
