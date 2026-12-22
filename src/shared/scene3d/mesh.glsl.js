/**
 * mesh.glsl.js — GLSL ports of the prop techniques of Forged Alliance's
 * mesh.fx (FAForever/fa; pinned in electron/domain/game-shaders.js).
 *
 *   NormalMappedAlpha(_NoShadow)  NormalMappedVS + NormalMappedPS, alpha test > 0x80
 *   UndulatingNormalMappedAlpha   the same, without the vertex shader's sway
 *   NormalMappedGlow              the same pixel shader with glow (colour unchanged)
 *   VertexNormal                  VertexNormalVS + VertexNormalPS_HighFidelity,
 *                                 alpha blended, alpha test > 0x23
 *   Clutter, UndulatingClutter    ClutterVS + ClutterPS, alpha test > 0x70
 *                                 (the undulation itself is not animated)
 *
 * and the faction unit techniques at medium fidelity (the high one is FAF's
 * PBR rewrite and needs the shadow and reflection passes this viewer has not):
 *
 *   Unit       NormalMappedPS(maskAlbedo, glow): team colour where SpecTeam.a
 *   Aeon       AeonPS
 *   Insect     NormalMappedInsectPS, the anisotropic lookup texture
 *              approximated by a power of the reflection term
 *   Seraphim   UnitFalloffPS, the falloff ramp's alpha taken as 1
 *
 * Unit alpha is glow for the bloom pass, not coverage, so units draw opaque.
 *
 * Props are not team coloured (vertex colour white) and fully built
 * (material.g = 1); without SUN_SHADOW there is no shadow map
 * (ComputeShadow = 1), and there is no dissolve. Lighting comes from a map, or from Seton's Clutch without one.
 * The objects stand on the viewer's floor, not on the map, so the water
 * colouring stays off (surfaceElevation 0, as on a map without water).
 *
 * On a map (terrain3d/terrainScene.js setProps) the same shaders draw many
 * copies at once: USE_INSTANCING takes each copy's place from three's
 * instanceMatrix, in game coordinates, and GAME_SPACE mirrors z only for
 * the projection, because that scene stores the map with z negated. The
 * lighting stays in game space, where the map's sun direction is given.
 * There SUN_SHADOW also reads the props' shadow map (sunShadow.js).
 */
import { SUN_SHADOW_GLSL } from './sunShadow.js';

/** Blueprint ShaderName → the ported technique, or null for the studio look. */
export function meshTechniqueFor(shaderName) {
  const n = String(shaderName || '');
  if (/^(NormalMappedAlpha|NormalMappedAlphaNoShadow)$/i.test(n)) return { mode: 'NORMAL_MAPPED', alphaRef: 0x80, blend: false, exact: true };
  // UndulatingNormalMappedVS sways the mesh; the pixel shader is the same
  if (/^UndulatingNormalMappedAlpha$/i.test(n)) return { mode: 'NORMAL_MAPPED', alphaRef: 0x80, blend: false, exact: false };
  if (/^NormalMappedGlow$/i.test(n)) return { mode: 'NORMAL_MAPPED', alphaRef: 0x80, blend: false, glow: true, exact: true };
  if (/^VertexNormal$/i.test(n)) return { mode: 'VERTEX_NORMAL', alphaRef: 0x23, blend: true, exact: true };
  if (/^(Clutter|UndulatingClutter|UnderwaterClutter|UnderwaterUndulatingClutter)$/i.test(n)) return { mode: 'CLUTTER', alphaRef: 0x70, blend: false, exact: /^Clutter$/i.test(n) };
  if (/^Unit$/i.test(n)) return { mode: 'UNIT_UEF', alphaRef: -1, blend: false, exact: true, team: 'mask' };
  if (/^(Aeon|AeonCZAR)$/i.test(n)) return { mode: 'UNIT_AEON', alphaRef: -1, blend: false, exact: /^Aeon$/i.test(n), team: 'mask' };
  if (/^Insect$/i.test(n)) return { mode: 'UNIT_INSECT', alphaRef: -1, blend: false, exact: false, team: 'mask' };
  if (/^Seraphim$/i.test(n)) return { mode: 'UNIT_SERAPHIM', alphaRef: -1, blend: false, exact: false, team: 'add' };
  return null;
}

/**
 * FAF's first army colour: what the team-coloured parts of a unit are drawn
 * in, here and in the studio look (see teamTintedAlbedo).
 */
export const TEAM_COLOR = [0x43 / 255, 0x6e / 255, 0xee / 255];

/**
 * A unit's albedo with the team colour put in, for the studio look, which has
 * no shader of its own to do it: Unit/Aeon/Insect lerp to the colour by
 * SpecTeam.a, Seraphim adds it by albedo.a. Returns null when nothing applies.
 */
export function teamTintedAlbedo(texture, spec, shaderName) {
  const tech = meshTechniqueFor(shaderName);
  if (!tech?.team || !texture) return null;
  if (tech.team === 'mask' && !spec) return null;
  const { data, width, height } = texture;
  const out = new Uint8Array(data.length);
  const tc = TEAM_COLOR.map(c => c * 255);
  for (let y = 0; y < height; y++) {
    const sy = spec ? Math.min(spec.height - 1, Math.floor(y * spec.height / height)) : 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (tech.team === 'mask') {
        const sx = Math.min(spec.width - 1, Math.floor(x * spec.width / width));
        const t = spec.data[(sy * spec.width + sx) * 4 + 3] / 255;
        for (let c = 0; c < 3; c++) out[i + c] = tc[c] * t + data[i + c] * (1 - t);
      } else {
        const a = data[i + 3] / 255;
        for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, data[i + c] + tc[c] * a);
      }
      out[i + 3] = 255;
    }
  }
  return { data: out, width, height };
}

export const MESH_VERTEX = /* glsl */ `
attribute vec3 tangent3;
attribute vec3 binormal3;
attribute vec2 uv1;
uniform vec3 cameraPos;
uniform float surfaceElevation;
varying vec3 vNormal;
varying vec3 vTangent;
varying vec3 vBinormal;
varying vec4 vTexcoord0;     // xy uv0, zw uv1
varying vec3 vViewDirection;
varying float vDepth;
#ifdef SUN_SHADOW
uniform float ShadowOffset;   // world units along the normal, against self-shadowing
varying vec3 vScenePos;
#endif
void main() {
#ifdef USE_INSTANCING
  mat4 placed = modelMatrix * instanceMatrix;
#else
  mat4 placed = modelMatrix;
#endif
  vec4 world = placed * vec4(position, 1.0);
  vDepth = world.y - surfaceElevation;
  // mesh.fx: -mul(viewMatrix, mul(position, viewMatrix)), which is the
  // direction from the vertex to the camera
  vViewDirection = normalize(cameraPos - world.xyz);
  vTexcoord0 = vec4(uv, uv1);
  mat3 rotationMatrix = mat3(placed);
#ifdef VERTEX_NORMAL
  vNormal = normalize(rotationMatrix * normal);
#else
  vNormal = rotationMatrix * normal;
#endif
  vTangent = rotationMatrix * tangent3;
  vBinormal = rotationMatrix * binormal3;
#ifdef SUN_SHADOW
  vec3 lifted = world.xyz + normalize(vNormal) * ShadowOffset;
#ifdef GAME_SPACE
  vScenePos = vec3(lifted.x, lifted.y, -lifted.z);
#else
  vScenePos = lifted;
#endif
#endif
#ifdef GAME_SPACE
  gl_Position = projectionMatrix * viewMatrix * vec4(world.x, world.y, -world.z, 1.0);
#else
  gl_Position = projectionMatrix * viewMatrix * world;
#endif
}
`;

export const MESH_FRAGMENT = /* glsl */ `
uniform sampler2D albedoSampler;
uniform sampler2D normalsSampler;
uniform sampler2D specularSampler;
uniform samplerCube environmentSampler;
uniform sampler2D WaterRampSampler;
uniform vec3  sunDirection;
uniform vec3  sunDiffuse;
uniform vec3  sunAmbient;
uniform vec3  shadowFill;
uniform float lightMultiplier;
uniform float surfaceElevation;
uniform float abyssElevation;
uniform float alphaRef;
uniform vec3  teamColor;

varying vec3 vNormal;
varying vec3 vTangent;
varying vec3 vBinormal;
varying vec4 vTexcoord0;
varying vec3 vViewDirection;
varying float vDepth;
#ifdef SUN_SHADOW
varying vec3 vScenePos;
#endif
${SUN_SHADOW_GLSL}
// mesh.fx ComputeShadow: the sun's share; 1 without a shadow map
float sunShadow() {
#ifdef SUN_SHADOW
  return sunShadowAt(vScenePos);
#else
  return 1.0;
#endif
}

const vec3 NormalMappedPhongCoeff = vec3(0.6, 0.80, 0.90);
const vec3 AeonPhongCoeff = vec3(0.8, 0.85, 1.10);
const float glowMultiplier = 2.000;

bool MapUsesAdvancedWater() { return lightMultiplier > 2.1; }

vec3 ComputeLight(float dotLightNormal, float attenuation) {
  vec3 light = sunDiffuse * clamp(dotLightNormal, 0.0, 1.0) * attenuation + sunAmbient;
  return lightMultiplier * light + (1.0 - light) * shadowFill;
}

vec3 ComputeNormal(vec2 uv) {
  vec3 normal = 2.0 * texture2D(normalsSampler, uv).gaa - 1.0;
  normal.z = sqrt(max(1.0 - normal.x * normal.x - normal.y * normal.y, 0.0));
  // mul(normal, float3x3(binormal, tangent, normal)): rows times the vector
  return normalize(normal.x * vBinormal + normal.y * vTangent + normal.z * vNormal);
}

vec3 ApplyWaterColor(float depth, vec3 viewDirection, vec3 color, vec3 emission) {
  if (surfaceElevation > 0.0) {
    if (MapUsesAdvancedWater()) {
      float scaledDepth = clamp(-depth / (surfaceElevation - abyssElevation), 0.0, 1.0);
      vec3 up = vec3(0.0, 1.0, 0.0);
      float oneOverCosV = 1.0 / max(dot(up, normalize(viewDirection)), 0.0001);
      float inAttenuation = exp(-scaledDepth * 2.0);
      float outAttenuation = exp(-scaledDepth * oneOverCosV);
      float waterAbsorption = 1.0 - inAttenuation * outAttenuation;
      color *= inAttenuation;
      color += emission;
      color *= outAttenuation;
      vec4 waterColor = texture2D(WaterRampSampler, vec2(waterAbsorption, 0.5));
      color = mix(color, waterColor.rgb, waterAbsorption);
    } else {
      color += emission;
      vec4 waterColor = texture2D(WaterRampSampler, vec2(-depth / (surfaceElevation - abyssElevation), 0.5));
      color = mix(color, waterColor.rgb, waterColor.w);
    }
  } else {
    color += emission;
  }
  return color;
}

void main() {
  vec4 albedo = texture2D(albedoSampler, vTexcoord0.xy);
  float alpha;
  vec3 color;
#if defined(NORMAL_MAPPED)
  vec3 normal = ComputeNormal(vTexcoord0.zw);
  float dotLightNormal = dot(sunDirection, normal);
  vec4 specular = texture2D(specularSampler, vTexcoord0.xy);
  vec3 environment = textureCube(environmentSampler, reflect(-vViewDirection, normal)).rgb;
  // albedo.rgb * vertex.color.rgb: white for props
  float phongAmount = clamp(dot(reflect(sunDirection, normal), -vViewDirection), 0.0, 1.0);
  vec3 phongAdditive = NormalMappedPhongCoeff * pow(phongAmount, 2.0) * specular.g;
  vec3 phongMultiplicative = vec3(2.0 * environment * specular.r);
  vec3 light = ComputeLight(dotLightNormal, sunShadow());
  float emissive = glowMultiplier * specular.b;
  color = albedo.rgb * (emissive + light + phongMultiplicative) + phongAdditive;
  color = ApplyWaterColor(vDepth, vViewDirection, color, vec3(0.0));
  alpha = albedo.a;   // vertex.material.g * albedo.a
#elif defined(UNIT_UEF) || defined(UNIT_AEON) || defined(UNIT_INSECT) || defined(UNIT_SERAPHIM)
  vec3 normal = ComputeNormal(vTexcoord0.zw);
  float dotLightNormal = dot(sunDirection, normal);
  vec4 specular = texture2D(specularSampler, vTexcoord0.xy);
  vec3 environment = textureCube(environmentSampler, reflect(-vViewDirection, normal)).rgb;
  float emissive = glowMultiplier * specular.b;
  float phongAmount = clamp(dot(reflect(sunDirection, normal), -vViewDirection), 0.0, 1.0);
#if defined(UNIT_UEF)
  albedo.rgb = mix(teamColor, albedo.rgb, 1.0 - specular.a);
  vec3 phongAdditive = NormalMappedPhongCoeff * pow(phongAmount, 2.0) * specular.g;
  vec3 phongMultiplicative = vec3(2.0 * environment * specular.r);
  color = albedo.rgb * (emissive + ComputeLight(dotLightNormal, sunShadow()) + phongMultiplicative) + phongAdditive;
#elif defined(UNIT_AEON)
  albedo.rgb = mix(teamColor, albedo.rgb, 1.0 - specular.a);
  vec3 phongAdditive = AeonPhongCoeff * pow(phongAmount, 3.0) * specular.g;
  vec3 phongMultiplicative = specular.r * environment;
  vec3 light = sunDiffuse * clamp(dotLightNormal, 0.0, 1.0) * sunShadow() + sunAmbient;
  light = 0.6 * lightMultiplier * light + (1.0 - light) * shadowFill;
  color = albedo.rgb * (emissive + light + phongMultiplicative) + phongAdditive;
#elif defined(UNIT_INSECT)
  albedo.rgb = mix(teamColor, albedo.rgb, 1.0 - specular.a);
  // insectSampler at (reflection . view, light . normal): a soft highlight
  vec3 anisoAmount = vec3(pow(phongAmount, 4.0) * clamp(dotLightNormal, 0.0, 1.0));
  vec3 phongAdditive = (anisoAmount * specular.g + 0.05 * specular.r * environment) * (1.0 - specular.a);
  vec3 light = 2.0 * sunDiffuse * clamp(dotLightNormal, 0.0, 1.0) * sunShadow() + sunAmbient;
  light = lightMultiplier * light + (1.0 - light) * shadowFill;
  color = albedo.rgb * (emissive + light) + phongAdditive;
#else
  float NdotV = pow(1.0 - clamp(dot(normalize(vViewDirection), normal), 0.0, 1.0), 0.6);
  vec3 phongAdditive = vec3(0.5, 0.6, 0.7) * pow(phongAmount, 9.0) * specular.g;
  environment *= specular.r;            // * fallOff.a
  vec3 light = sunAmbient;              // UnitFalloffPS: shadow = 0
  light = light + (1.0 - light) * shadowFill;
  NdotV = 2.0 * pow(NdotV, 6.0) - 2.0 * NdotV + 1.5;
  color = albedo.rgb * light + environment + phongAdditive + NdotV * teamColor * albedo.a;
#endif
  color = ApplyWaterColor(vDepth, vViewDirection, color, vec3(0.0));
  alpha = 1.0;
#elif defined(VERTEX_NORMAL)
  float dotLightNormal = dot(sunDirection, vNormal);
  vec3 light = ComputeLight(dotLightNormal, sunShadow());
  alpha = albedo.a;
  color = albedo.rgb * light;
  color = ApplyWaterColor(vDepth, vViewDirection, color, vec3(0.0));
#else
  // ClutterPS
  vec3 normal = ComputeNormal(vTexcoord0.zw);
  float dotLightNormal = dot(sunDirection, normal);
  vec3 light = ComputeLight(dotLightNormal, sunShadow());
  alpha = albedo.a;   // dissolve 1
  color = albedo.rgb * light;
#endif
  // the technique's alpha test: AlphaFunc Greater, AlphaRef
  if (!(alpha * 255.0 > alphaRef)) discard;
  gl_FragColor = vec4(color, alpha);
}
`;
