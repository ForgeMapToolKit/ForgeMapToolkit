/**
 * sunShadow.js — the sun's shadows in the 3D map view.
 *
 * In the game the shadow map holds the meshes (units and props; the terrain
 * casts none, its own shading is baked into the map), and terrain.fx and
 * mesh.fx read it where their lighting starts with the sun's share:
 * `shadow = ComputeShadow(...)`, before the terrain info texture's baked
 * shadow multiplies in. Props whose shader is a NoShadow one cast nothing.
 *
 * Here the props are drawn from the sun into a depth target around the point
 * the camera orbits, wide enough for what is in view near it, and the
 * terrain, its decals and the props look it up with a small filter. The game
 * blurs its shadow buffer; the 3×3 filter stands in for that. Beyond the
 * covered area the shadows fade out, as the game's do with distance.
 */
import * as THREE from 'three';

const SIZE = 2048;

/** The lookup, for shaders that work in scene space (z negated FA). */
export const SUN_SHADOW_GLSL = /* glsl */ `
#ifdef SUN_SHADOW
uniform sampler2D ShadowDepth;
uniform mat4 ShadowMatrix;    // scene space to 0..1 in x, y and depth
uniform bool ShadowOn;
uniform float ShadowTexel;    // 1 / the target's size
uniform float ShadowBias;     // in depth units
float sunShadowAt(vec3 scenePos) {
  if (!ShadowOn) return 1.0;
  vec4 p = ShadowMatrix * vec4(scenePos, 1.0);
  vec3 s = p.xyz / p.w;
  if (s.x <= 0.0 || s.y <= 0.0 || s.x >= 1.0 || s.y >= 1.0 || s.z >= 1.0) return 1.0;
  float lit = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float d = textureLod(ShadowDepth, s.xy + vec2(float(x), float(y)) * ShadowTexel, 0.0).r;   // no mips: no gradients in the loop
      lit += s.z - ShadowBias > d ? 0.0 : 1.0;
    }
  }
  float edge = smoothstep(0.0, 0.1, min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)));
  return mix(1.0, lit / 9.0, edge);
}
#else
float sunShadowAt(vec3 scenePos) { return 1.0; }
#endif
`;

/** What a caster writes: nothing but depth, with its material's alpha test. */
export const SHADOW_CASTER_FRAGMENT = /* glsl */ `
uniform sampler2D albedoSampler;
uniform float alphaRef;
varying vec4 vTexcoord0;
void main() {
  if (alphaRef >= 0.0 && !(texture2D(albedoSampler, vTexcoord0.xy).a * 255.0 > alphaRef)) discard;
  gl_FragColor = vec4(1.0);
}
`;

export function createSunShadow() {
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: true });
  target.depthTexture = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType);
  target.depthTexture.minFilter = target.depthTexture.magFilter = THREE.NearestFilter;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const uniforms = {
    ShadowDepth: { value: target.depthTexture },
    ShadowMatrix: { value: new THREE.Matrix4() },
    ShadowOn: { value: false },
    ShadowTexel: { value: 1 / SIZE },
    ShadowBias: { value: 0.001 },
  };
  const dir = new THREE.Vector3(), c = new THREE.Vector3(), up = new THREE.Vector3();
  let key = '';

  return {
    uniforms,
    /**
     * Draw the casters from the sun around `center` (scene space), `radius`
     * units each way; `span` is the height range the casters may take.
     * Nothing is drawn again while the inputs stay the same.
     */
    update(renderer, scene, casters, { center, radius, span, sun, version }) {
      if (!casters.length) { uniforms.ShadowOn.value = false; return; }
      // a texel's step, so a moving camera does not make the edges crawl
      const texel = (2 * radius) / SIZE;
      dir.set(sun[0], sun[1], -sun[2]).normalize();
      up.set(0, 1, 0);
      if (Math.abs(dir.y) > 0.999) up.set(0, 0, -1);
      cam.up.copy(up);
      cam.position.set(0, 0, 0);
      cam.lookAt(-dir.x, -dir.y, -dir.z);
      cam.updateMatrixWorld();
      // snap the centre in the light's own frame
      c.copy(center).applyMatrix4(cam.matrixWorldInverse);
      c.x = Math.round(c.x / texel) * texel;
      c.y = Math.round(c.y / texel) * texel;
      c.applyMatrix4(cam.matrixWorld);
      const k = `${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(3)},${radius.toFixed(2)},${dir.x},${dir.y},${dir.z},${version}`;
      uniforms.ShadowOn.value = true;
      if (k === key) return;
      key = k;
      const back = radius + span;
      cam.position.copy(c).addScaledVector(dir, back);
      cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
      cam.near = 0; cam.far = back * 2;
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      uniforms.ShadowMatrix.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // two texels in depth units: enough for a prop on its own surface
      uniforms.ShadowBias.value = (2 * texel) / cam.far;

      const shown = scene.children.map((o) => o.visible);
      const set = new Set(casters);
      scene.children.forEach((o) => { o.visible = set.has(o); });
      const mats = casters.map((m) => m.material);
      casters.forEach((m) => { m.material = m.userData.shadowMaterial; });
      const autoClear = renderer.autoClear;
      renderer.autoClear = true;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.autoClear = autoClear;
      casters.forEach((m, i) => { m.material = mats[i]; });
      scene.children.forEach((o, i) => { o.visible = shown[i]; });
    },
    off() { uniforms.ShadowOn.value = false; },
    /** The next update draws again (the casters changed). */
    invalidate() { key = ''; },
    dispose() { target.depthTexture.dispose(); target.dispose(); },
  };
}
