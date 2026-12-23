/**
 * sky.js — the map's sky, ported from the game's effects/sky.fx.
 *
 *   Atmosphere  the dome, horizon colour to zenith colour   (DomeVS + AtmospherePS)
 *   Decal       planets, moons and nebulae: billboards cut from the
 *               skybox albedo atlas, turned to face the camera   (DecalVS + DecalAlbedoPS)
 *   Cirrus      four cloud layers drifting over the dome        (DomeVS + CirrusPS)
 *
 * Everything comes from the .scmap's skybox block (v60 maps; scmap.js
 * data.skyBox) and the two textures it names. The dome's shape is the one the
 * FAF map editor builds from the same numbers (ProceduralSkybox.cs).
 *
 * Two parts the engine supplies itself and no file holds: the dome mesh (the
 * editor's reconstruction is used) and horizonLookup, the ramp AtmospherePS
 * reads; it is replaced by the editor's smoothstep from horizon to zenith
 * height. Cumulus is not drawn: the .scmap carries no cumulus groups (sky.fx
 * has the technique, a map has nothing for it). The glow pass (DecalGlowPS)
 * writes decalGlowMultiplier × glow.a for the bloom: renderGlow() draws it
 * into the bloom's mask (bloom.js), which runs the game's frame.fx bloom.
 *
 * The sky is far away: it is drawn from the dome's centre with the view's
 * rotation, before the terrain and without depth, as the game draws it
 * (ZEnable false), so the orbit camera can go anywhere.
 */
import * as THREE from 'three';

const DOME_VERTEX = /* glsl */ `
uniform float tick;
uniform vec2 cirrusFrequency[4];
uniform float cirrusSpeed[4];
uniform vec2 cirrusDirection[4];
attribute vec3 faPosition;   // the dome vertex in FA world space
varying float vElevation;
varying vec4 vTex0;
varying vec4 vTex1;

vec2 computeCirrusCoord(float time, vec2 position, int i) {
  vec2 direction = normalize(cirrusDirection[i]);
  // HLSL mul(position, R) with R = ((d.x, d.y), (d.y, -d.x)), row vector
  position = vec2(position.x * direction.x + position.y * direction.y,
                  position.x * direction.y - position.y * direction.x);
  return cirrusFrequency[i] * (position - time * cirrusSpeed[i] * direction);
}

void main() {
  vTex0.xy = computeCirrusCoord(tick, faPosition.xz, 0);
  vTex0.zw = computeCirrusCoord(tick, faPosition.xz, 1);
  vTex1.xy = computeCirrusCoord(tick, faPosition.xz, 2);
  vTex1.zw = computeCirrusCoord(tick, faPosition.xz, 3);
  vElevation = faPosition.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
uniform float horizonBegin;
uniform float horizonEnd;
uniform vec3 horizonColor;
uniform vec3 skyColor;
varying float vElevation;
void main() {
  // sky.fx: t = horizonLookup(theta) * horizonLookup(tv), lerp(horizon, sky, 1 - t);
  // the lookup is the engine's, approximated as the editor does.
  float t = 1.0 - smoothstep(horizonBegin, horizonEnd, vElevation);
  gl_FragColor = vec4(mix(horizonColor, skyColor, 1.0 - t), 1.0);
}
`;

const CIRRUS_FRAGMENT = /* glsl */ `
uniform sampler2D cirrusSampler;
uniform float cirrusMultiplier;
uniform vec3 cirrusColor;
varying vec4 vTex0;
varying vec4 vTex1;
void main() {
  float c0 = texture2D(cirrusSampler, vTex0.xy).r;
  float c1 = texture2D(cirrusSampler, vTex0.zw).g;
  float c2 = texture2D(cirrusSampler, vTex1.xy).b;
  float c3 = texture2D(cirrusSampler, vTex1.zw).a;
  float alpha = cirrusMultiplier * c0 * c1 * c2 * c3;
  gl_FragColor = vec4(cirrusColor, clamp(alpha, 0.0, 1.0));
}
`;

const DECAL_VERTEX = /* glsl */ `
uniform vec3 viewRight;
uniform vec3 viewUp;
attribute vec2 corner;
attribute vec4 center;      // xyz: scene position, w: rotation
attribute vec2 size;
attribute vec4 texcoord;
varying vec2 vUv;
void main() {
  float sine = sin(center.w);
  float cosine = cos(center.w);
  vUv = texcoord.xy + 0.5 * texcoord.zw * (corner + vec2(1.0));
  vUv.y = 1.0 - vUv.y;
  vec2 c = size * corner;
  vec2 r = vec2(c.x * cosine - c.y * sine, c.x * sine + c.y * cosine);
  vec3 p = center.xyz + r.x * viewRight + r.y * viewUp;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const DECAL_FRAGMENT = /* glsl */ `
uniform sampler2D decalAlbedoSampler;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(decalAlbedoSampler, vUv); }
`;

// DecalGlowPS: float4(0, 0, 0, decalGlowMultiplier * texel.a), alpha only
const GLOW_FRAGMENT = /* glsl */ `
uniform sampler2D decalGlowSampler;
uniform float decalGlowMultiplier;
varying vec2 vUv;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, decalGlowMultiplier * texture2D(decalGlowSampler, vUv).a); }
`;

function clampTexture(img, wrap) {
  const tex = new THREE.DataTexture(new Uint8Array(img.data), img.width, img.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.wrapS = tex.wrapT = wrap;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** The dome as ProceduralSkybox.cs builds it, in FA world units. */
function domeGeometry(sb) {
  const ax = Math.max(3, sb.subDivAx | 0);
  const hs = Math.max(2, sb.subDivHeight | 0);
  const sphereLerp = 1 - (sb.subHeight * 2) / Math.PI;
  const profile = [];
  for (let h = 0; h < hs; h++) {
    const l = h / (hs - 1);
    const a = (l * Math.PI) / 2;
    profile.push([(1 - l) * (1 - sphereLerp) + Math.cos(a) * sphereLerp, Math.sin(a) * sphereLerp]);
  }
  const [cx, cy, cz] = sb.position;
  const base = cy + sb.horizonHeight;
  const fa = [], scene = [], index = [];
  for (let i = 0; i < ax; i++) {
    const ang = (i / ax) * Math.PI * 2;
    for (let h = 0; h < hs; h++) {
      const [r, y] = profile[h];
      const x = cx + Math.cos(ang) * r * sb.scale;
      const z = cz + Math.sin(ang) * r * sb.scale;
      const yy = base + y * sb.scale;
      fa.push(x, yy, z);
      scene.push(x, yy, -z);
    }
  }
  for (let i = 0; i < ax; i++) {
    const a0 = i * hs, a1 = ((i + 1) % ax) * hs;
    for (let h = 1; h < hs; h++) {
      index.push(a0 + h, a0 + h - 1, a1 + h - 1, a0 + h, a1 + h - 1, a1 + h);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(scene, 3));
  g.setAttribute('faPosition', new THREE.Float32BufferAttribute(fa, 3));
  g.setIndex(index);
  return g;
}

function decalGeometry(planets) {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const n = planets.length;
  const corner = new Float32Array(n * 8), center = new Float32Array(n * 16), size = new Float32Array(n * 8), uv = new Float32Array(n * 16);
  const index = [];
  planets.forEach((p, i) => {
    for (let k = 0; k < 4; k++) {
      const v = i * 4 + k;
      corner.set(corners[k], v * 2);
      center.set([p.position[0], p.position[1], -p.position[2], p.rotation || 0], v * 4);
      size.set([p.scale[0], p.scale[1]], v * 2);
      uv.set(p.uv, v * 4);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 12), 3));   // unused; three needs one
  g.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
  g.setAttribute('center', new THREE.BufferAttribute(center, 4));
  g.setAttribute('size', new THREE.BufferAttribute(size, 2));
  g.setAttribute('texcoord', new THREE.BufferAttribute(uv, 4));
  g.setIndex(index);
  return g;
}

/**
 * @param {object} sky  'terrain-preview-load' .sky: the skybox block plus
 *                      { albedoImage, cirrusImage } ({ width, height, data } or null)
 * @returns {{ render(renderer, camera, tick), dispose(), stats }} or null when the map has no sky
 */
export function createSky(sky) {
  if (!sky?.position || !(sky.scale > 0)) return null;
  const scene = new THREE.Scene();
  const owned = [];
  const cam = new THREE.PerspectiveCamera(45, 1, 1, 1e6);
  const at = new THREE.Vector3(sky.position[0], sky.position[1], -sky.position[2]);

  const dome = domeGeometry(sky);
  owned.push(dome);
  const layers = (sky.cirrusLayers || []).slice(0, 4);
  while (layers.length < 4) layers.push({ frequency: [0, 0], speed: 0, direction: [1, 0] });
  const cirrusUniforms = {
    tick: { value: 0 },
    cirrusFrequency: { value: layers.map((c) => new THREE.Vector2(...c.frequency)) },
    cirrusSpeed: { value: layers.map((c) => c.speed) },
    cirrusDirection: { value: layers.map((c) => new THREE.Vector2(...c.direction)) },
  };
  const side = THREE.DoubleSide;   // CullMode CW in D3D; the flip to GL space reverses the winding
  const atmosphere = new THREE.ShaderMaterial({
    vertexShader: DOME_VERTEX, fragmentShader: ATMOSPHERE_FRAGMENT, side, depthTest: false, depthWrite: false,
    uniforms: {
      ...cirrusUniforms,
      horizonBegin: { value: sky.position[1] + sky.horizonHeight },
      horizonEnd: { value: sky.position[1] + sky.zenithHeight },
      horizonColor: { value: new THREE.Vector3(...sky.horizonColor) },
      skyColor: { value: new THREE.Vector3(...sky.zenithColor) },
    },
  });
  owned.push(atmosphere);
  const domeMesh = new THREE.Mesh(dome, atmosphere);
  domeMesh.renderOrder = 0;
  domeMesh.frustumCulled = false;
  scene.add(domeMesh);

  let decals = 0;
  let glowScene = null;
  let decalGeo = null;
  if (sky.albedoImage && sky.planets?.length) {
    const tex = clampTexture(sky.albedoImage, THREE.ClampToEdgeWrapping);
    owned.push(tex);
    const geo = decalGeometry(sky.planets);
    owned.push(geo);
    decalGeo = geo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: DECAL_VERTEX, fragmentShader: DECAL_FRAGMENT, side, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { decalAlbedoSampler: { value: tex }, viewRight: { value: new THREE.Vector3() }, viewUp: { value: new THREE.Vector3() } },
    });
    owned.push(mat);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1;
    m.frustumCulled = false;
    scene.add(m);
    decals = sky.planets.length;
    // Pass P1 (AlphaBlend_Disable_Write_A): the same quads, the glow's alpha,
    // each over the last, into the bloom's mask.
    if (sky.glowImage && sky.decalGlowMultiplier > 0) {
      const glowTex = clampTexture(sky.glowImage, THREE.ClampToEdgeWrapping);
      owned.push(glowTex);
      const glowMat = new THREE.ShaderMaterial({
        vertexShader: DECAL_VERTEX, fragmentShader: GLOW_FRAGMENT, side, depthTest: false, depthWrite: false,
        uniforms: {
          decalGlowSampler: { value: glowTex },
          decalGlowMultiplier: { value: sky.decalGlowMultiplier },
          viewRight: mat.uniforms.viewRight, viewUp: mat.uniforms.viewUp,
        },
      });
      owned.push(glowMat);
      const g = new THREE.Mesh(geo, glowMat);
      g.frustumCulled = false;
      glowScene = new THREE.Scene();
      glowScene.add(g);
    }
  }

  let cirrus = false;
  if (sky.cirrusImage && sky.cirrusMultiplier > 0) {
    const tex = clampTexture(sky.cirrusImage, THREE.RepeatWrapping);
    owned.push(tex);
    const mat = new THREE.ShaderMaterial({
      vertexShader: DOME_VERTEX, fragmentShader: CIRRUS_FRAGMENT, side, transparent: true, depthTest: false, depthWrite: false,
      uniforms: {
        ...cirrusUniforms,
        cirrusSampler: { value: tex },
        cirrusMultiplier: { value: sky.cirrusMultiplier },
        cirrusColor: { value: new THREE.Vector3(...sky.cirrusColor) },
      },
    });
    owned.push(mat);
    const m = new THREE.Mesh(dome, mat);
    m.renderOrder = 2;
    m.frustumCulled = false;
    scene.add(m);
    cirrus = true;
  }

  const right = new THREE.Vector3(), up = new THREE.Vector3();
  const horizon = new THREE.Color(...sky.horizonColor);
  const aim = (camera, target, tick) => {
    cam.fov = camera.fov;
    cam.aspect = camera.aspect;
    cam.updateProjectionMatrix();
    cam.position.copy(at);
    cam.quaternion.copy(camera.quaternion);
    cam.updateMatrixWorld();
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    target.traverse((o) => {
      const u = o.material?.uniforms;
      if (!u) return;
      if (u.tick && tick != null) u.tick.value = tick;
      if (u.viewRight) { u.viewRight.value.copy(right); u.viewUp.value.copy(up); }
    });
  };
  return {
    stats: { decals, cirrus, glow: !!glowScene },
    /** Draws the sky into the current target with the view's rotation. */
    render(renderer, camera, tick) {
      // Below the dome's rim (past the map's edge) the game shows nothing but
      // the horizon; the orbit camera can look there, so it is horizon colour.
      renderer.setClearColor(horizon, 1);
      renderer.clear();
      aim(camera, scene, tick);
      renderer.render(scene, cam);
    },
    /** The planet whose centre is nearest (ndcX, ndcY), within `reach` (NDC),
     *  among the first `count`; -1 for none. Valid after a render. */
    planetAt(ndcX, ndcY, count, reach = 0.08) {
      if (!decalGeo) return -1;
      const c = decalGeo.getAttribute('center');
      const p = new THREE.Vector3();
      let best = -1, bestD = reach;
      for (let i = 0; i < Math.min(count, decals); i++) {
        p.set(c.getX(i * 4), c.getY(i * 4), c.getZ(i * 4)).project(cam);
        if (p.z > 1 || p.z < -1) continue;
        const d = Math.hypot(p.x - ndcX, (p.y - ndcY) / cam.aspect);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    },
    /** Moves planet i onto the view ray through (ndcX, ndcY), at its distance
     *  from the sky's centre. Returns its new position in .scmap order (x, y, z). */
    movePlanet(i, ndcX, ndcY) {
      if (!decalGeo || i < 0 || i >= decals) return null;
      const c = decalGeo.getAttribute('center');
      const old = new THREE.Vector3(c.getX(i * 4), c.getY(i * 4), c.getZ(i * 4));
      const dist = old.distanceTo(at);
      const dir = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(cam).sub(at).normalize();
      const p = at.clone().addScaledVector(dir, dist);
      for (let k = 0; k < 4; k++) c.setXYZ(i * 4 + k, p.x, p.y, p.z);
      c.needsUpdate = true;
      return [p.x, p.y, -p.z];
    },
    /** The decals' glow alpha into the current target (cleared to 0), as render() aims. */
    renderGlow(renderer, camera) {
      if (!glowScene) return;
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      aim(camera, glowScene, null);
      renderer.render(glowScene, cam);
    },
    dispose() { owned.forEach((o) => o.dispose()); },
  };
}
