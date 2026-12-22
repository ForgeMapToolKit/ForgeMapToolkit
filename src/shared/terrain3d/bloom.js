/**
 * bloom.js — the game's bloom, from effects/frame.fx, with the engine's own
 * defaults (read from ForgedAlliance.exe's console variables):
 *
 *   ren_BloomGlowCopyScale    2     GlowCopyScale
 *   ren_BloomBlurKernelScale  1.5   BlurScale (FAF's "Bloom Intensity" 15 / 10)
 *   ren_BloomBlurCount        2     horizontal + vertical blur, twice
 *
 * The frame's alpha says what glows: sky.fx DecalGlowPS writes
 * decalGlowMultiplier × glow.a there, terrain and water leave it at their
 * minimum. TCopyGlowingStuff takes colour × saturate((a − MinimumGlow) ×
 * GlowCopyScale + GlowCopyAdd) into the smaller glow buffer, TBlurHorizontal
 * and TBlurVertical blur it with the 7-tap kernel, TFrameAdd adds it to the
 * frame. Two things the engine sets and no file holds are assumed here:
 * GlowCopyAdd 0 and a glow buffer a quarter of the frame.
 *
 * Here the alpha lives in its own small target (mask) instead of the frame's
 * alpha channel, which three cannot write on its own: the caller draws the
 * glow into it, then whatever covers the sky in black.
 */
import * as THREE from 'three';

export const BLOOM = {
  glowCopyScale: 2,
  glowCopyAdd: 0,
  minimumGlow: 0.02,
  blurScale: 1.5,
  blurCount: 2,
  bufferScale: 0.25,
};

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// TCopyGlowingStuff (CopyGlowingPS), the alpha from the mask
const COPY_FRAGMENT = /* glsl */ `
uniform sampler2D frameSampler;
uniform sampler2D maskSampler;
uniform float MinimumGlow;
uniform float GlowCopyScale;
uniform float GlowCopyAdd;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(frameSampler, vUv);
  float a = clamp((texture2D(maskSampler, vUv).a - MinimumGlow) * GlowCopyScale + GlowCopyAdd, 0.0, 1.0);
  gl_FragColor = vec4(c.rgb * a, a);
}
`;

// TBlurHorizontal / TBlurVertical: BlurKernel -3..3, BlurWeight as in frame.fx
const BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D frameSampler;
uniform vec2 texel;          // (1 / framewidth, 0) or (0, 1 / frameheight)
uniform float BlurScale;
varying vec2 vUv;
void main() {
  float w[7];
  w[0] = 0.102734; w[1] = 0.120985; w[2] = 0.176033; w[3] = 0.199471;
  w[4] = 0.176033; w[5] = 0.120985; w[6] = 0.102734;
  vec4 color = vec4(0.0);
  for (int i = 0; i < 7; i++) color += w[i] * texture2D(frameSampler, vUv + texel * float(i - 3));
  gl_FragColor = color * BlurScale;
}
`;

// TFrameAdd: the frame, the blurred glow added on top
const ADD_FRAGMENT = /* glsl */ `
uniform sampler2D frameSampler;
uniform sampler2D glowSampler;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(frameSampler, vUv).rgb + texture2D(glowSampler, vUv).rgb;
  gl_FragColor = vec4(c, 1.0);
}
`;

/**
 * A depth-tested stand-in that writes alpha 0: what covers the sky covers its
 * glow. (An opaque MeshBasicMaterial writes alpha 1, which would make the
 * whole terrain glow.)
 */
export const COVER_MATERIAL = new THREE.ShaderMaterial({
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
});

export function createBloom(renderer) {
  const linear = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const frame = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const mask = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const ping = new THREE.WebGLRenderTarget(1, 1, linear);
  const pong = new THREE.WebGLRenderTarget(1, 1, linear);

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false,
  });
  const copyMat = pass(COPY_FRAGMENT, {
    frameSampler: { value: frame.texture },
    maskSampler: { value: mask.texture },
    MinimumGlow: { value: BLOOM.minimumGlow },
    GlowCopyScale: { value: BLOOM.glowCopyScale },
    GlowCopyAdd: { value: BLOOM.glowCopyAdd },
  });
  const blurMat = pass(BLUR_FRAGMENT, {
    frameSampler: { value: null }, texel: { value: new THREE.Vector2() }, BlurScale: { value: BLOOM.blurScale },
  });
  const addMat = pass(ADD_FRAGMENT, { frameSampler: { value: frame.texture }, glowSampler: { value: ping.texture } });
  const quad = new THREE.Mesh(quadGeo, copyMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);

  const size = new THREE.Vector2();
  let gw = 1, gh = 1;
  const draw = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  };

  return {
    frame,
    mask,
    /** Match the targets to the canvas; call before drawing into them. */
    resize() {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(1, size.x), h = Math.max(1, size.y);
      if (frame.width !== w || frame.height !== h) frame.setSize(w, h);
      gw = Math.max(1, Math.round(w * BLOOM.bufferScale));
      gh = Math.max(1, Math.round(h * BLOOM.bufferScale));
      if (mask.width !== gw || mask.height !== gh) { mask.setSize(gw, gh); ping.setSize(gw, gh); pong.setSize(gw, gh); }
    },
    /** Copy, blur and add onto the canvas. */
    compose() {
      const autoClear = renderer.autoClear;
      renderer.autoClear = true;
      draw(copyMat, ping);
      for (let i = 0; i < BLOOM.blurCount; i++) {
        blurMat.uniforms.frameSampler.value = ping.texture;
        blurMat.uniforms.texel.value.set(1 / gw, 0);
        draw(blurMat, pong);
        blurMat.uniforms.frameSampler.value = pong.texture;
        blurMat.uniforms.texel.value.set(0, 1 / gh);
        draw(blurMat, ping);
      }
      draw(addMat, null);
      renderer.autoClear = autoClear;
    },
    dispose() {
      [frame, mask, ping, pong].forEach((t) => t.dispose());
      [copyMat, blurMat, addMat].forEach((m) => m.dispose());
      quadGeo.dispose();
    },
  };
}
