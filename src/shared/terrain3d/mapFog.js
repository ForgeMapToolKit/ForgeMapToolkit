/**
 * mapFog.js — the game's distance fog in the 3D map view.
 *
 * What the engine does (faf-re, WRenViewport::FogOn @0x007F8A30 and
 * PipelineStateD3D9::SetFogState): D3D9 fixed-function fog, linear, per pixel
 * (D3DRS_FOGTABLEMODE = D3DFOG_LINEAR) on the view depth, with
 *
 *   colour  the scmap's fog colour (its first three floats, 0..1)
 *   start   FogStart + fog_OffsetMultiplier (1.01) × camera zoom
 *   end     FogEnd   + fog_OffsetMultiplier (1.01) × camera zoom
 *
 * so the fog sits behind the point the camera looks at and moves away when
 * the camera zooms out. It reaches what the engine draws between FogOn and
 * the sky: the terrain with its decals and the water (their pixel shaders are
 * ps_2_x, which fixed-function fog still reaches; terrain.fx: "If we use
 * ps_3_0 we lose the distance fog") and the meshes (FAF fogs its SM3 mesh
 * shaders with the same values). The sky is not fogged.
 *
 * Every map in the vault starts at 0 and ends between about 260 and 1000
 * (Cracked Basin: 0 and 300), so at the focus point the view is clear and
 * the fog closes over the next few hundred units behind it.
 *
 * Each material's own main() runs first, then the fog over its colour: the
 * shader is wrapped, not edited, so an early return still gets fogged.
 */
import * as THREE from 'three';

export const FOG_OFFSET_MULTIPLIER = 1.01;

const FOG_GLSL = /* glsl */ `
uniform bool  MapFogOn;
uniform vec3  MapFogColor;
uniform float MapFogStart;   // view depth, offset included
uniform float MapFogEnd;
uniform float MapFogNear;    // the camera's planes, to undo the depth buffer
uniform float MapFogFar;
vec3 mapFog(vec3 color) {
  if (!MapFogOn || MapFogEnd <= MapFogStart) return color;
  float z = gl_FragCoord.z * 2.0 - 1.0;
  float depth = 2.0 * MapFogNear * MapFogFar / (MapFogFar + MapFogNear - z * (MapFogFar - MapFogNear));
  float f = clamp((MapFogEnd - depth) / (MapFogEnd - MapFogStart), 0.0, 1.0);
  return mix(MapFogColor, color, f);
}
`;

/** A fragment shader with the fog over whatever its main() writes. */
export function withMapFog(fragmentShader) {
  const at = fragmentShader.search(/void\s+main\s*\(\s*\)/);
  if (at < 0) return fragmentShader;
  return `${fragmentShader.slice(0, at)}${FOG_GLSL}\n${fragmentShader.slice(at).replace(/void\s+main\s*\(\s*\)/, 'void mapFogMain()')}
void main() {
  mapFogMain();
  gl_FragColor.rgb = mapFog(gl_FragColor.rgb);
}
`;
}

/** The uniforms, shared by every fogged material, and their per-frame update. */
export function createMapFog() {
  const uniforms = {
    MapFogOn: { value: false },
    MapFogColor: { value: new THREE.Vector3(1, 1, 1) },
    MapFogStart: { value: 0 },
    MapFogEnd: { value: 1000 },
    MapFogNear: { value: 0.1 },
    MapFogFar: { value: 10000 },
  };
  let start = 0, end = 1000, on = true, mapHas = false;
  return {
    uniforms,
    /** The scmap's lighting block: fogColor, fogStart, fogEnd. */
    setLighting(l) {
      const c = Array.isArray(l?.fogColor) ? l.fogColor : null;
      mapHas = !!c && Number.isFinite(l.fogEnd);
      if (c) uniforms.MapFogColor.value.set(c[0], c[1], c[2]);
      start = Number(l?.fogStart) || 0;
      end = Number.isFinite(l?.fogEnd) ? l.fogEnd : 1000;
    },
    setOn(v) { on = !!v; },
    /** Each frame: the camera's planes and its distance to the point it looks at. */
    update(camera, zoom) {
      const offset = FOG_OFFSET_MULTIPLIER * (Number(zoom) || 0);
      uniforms.MapFogOn.value = on && mapHas;
      uniforms.MapFogStart.value = start + offset;
      uniforms.MapFogEnd.value = end + offset;
      uniforms.MapFogNear.value = camera.near;
      uniforms.MapFogFar.value = camera.far;
    },
  };
}
