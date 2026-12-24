/**
 * terrain.glsl.js — GLSL ports of Forged Alliance's terrain shaders.
 *
 * Ported by hand from FAForever/fa effects/terrain.fx as of pull request
 * #7344 (dec3cc530), which adds the Terrain4xx shaders; develop's file is the
 * same minus those (see SHADER_PORTS in electron/domain/game-shaders.js).
 *
 *   TTerrain            TerrainNormalsPS + TerrainPS
 *   TTerrainXP          TerrainNormalsXP + TerrainAlbedoXP
 *   Terrain200..252     Terrain200NormalsPS + Terrain200AlbedoPS (25x: halfRange)
 *   Terrain200T..252T   Terrain200TNormalsPS + Terrain200TAlbedoPS (triplanar Stratum2/3)
 *   Terrain400..402T    Terrain400NormalsPS + Terrain400AlbedoPS
 *   Terrain301          Terrain301NormalsPS + Terrain301AlbedoPS (compatibility)
 *
 * and the glue between its passes from effects/frame.fx (BasisPS).
 *
 * The shading code is the game's, line for line. What differs:
 *
 *  - The game renders a technique's Normals pass and the terrain basis into a
 *    screen buffer, composes them with frame.fx's BasisPS and lets the albedo
 *    pass read the result. Here all three run in one fragment, in that order.
 *    Same normal, minus the 8 bits of the buffer. The base normal comes from
 *    the heightmap mesh (the engine filters its normal texture bicubically).
 *  - WebGL guarantees 16 samplers, the shaders use 23. The ten albedo and nine
 *    normal slots are therefore layers of two array textures (ALB / NRM below),
 *    every layer at one common size. The sampling is unchanged.
 *  - Space: the scene stores FA's left-handed world with z negated; the vertex
 *    shader turns it back, so mTexWT is the engine's (x, z, height).
 *  - The shadow map holds the props only, as the game's holds the meshes
 *    (scene3d/sunShadow.js). The terrain decals run inside this
 *    shader rather than as patches of their own (decals.js).
 */
import { DECALS_GLSL } from './decals.js';
import { SUN_SHADOW_GLSL } from '../scene3d/sunShadow.js';

// ── shared declarations and helpers ─────────────────────────────────────────
const PRELUDE = /* glsl */ `
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray AlbedoArray;   // 0 Lower, 1-8 Stratum0-7, 9 Upper
uniform sampler2DArray NormalArray;   // 0 Lower, 1-8 Stratum0-7
uniform sampler2D UtilitySamplerA;
uniform sampler2D UtilitySamplerB;
uniform sampler2D UtilitySamplerC;
uniform sampler2D WaterRampSampler;

uniform float AlbedoTile[10];        // map width / albedo scale
uniform float NormalTile[9];         // map width / normal scale
uniform float TerrainScale;          // 1 / map width
uniform float TerrainScaleZ;         // 1 / map height
// The map-wide textures (masks, water map, map normal) span a rectangular map
// on both axes; the tiled ones repeat square, so they keep TerrainScale.
#define MAP_UV (vFa.xz * vec2(TerrainScale, TerrainScaleZ))

uniform vec3  CameraPosition;        // FA space
uniform float LightingMultiplier;
uniform vec3  SunDirection;
uniform vec3  SunAmbience;
uniform vec3  SunColor;
uniform vec3  ShadowFillColor;
uniform vec4  SpecularColor;
uniform float WaterElevation;
uniform bool  refractionPass;        // under-water parts get alpha 0 (see terrainScene.js)
uniform bool  OverlayOn;             // a tab's layer over the map (setOverlay), not the game's
uniform sampler2D OverlaySampler;
uniform vec3  OverlayRect;           // x, z of its top left corner and its size, in map units
uniform bool  PlayableOn;            // darken what lies outside the playable area
uniform vec4  PlayableRect;          // x1, z1, x2, z2 of _save.lua's area

varying vec3 vFa;                    // FA world position
varying vec3 vGeoNormal;             // FA space, from the heightmap
${SUN_SHADOW_GLSL}
// ComputeShadow: the props' shadow map where the view draws one (sunShadow.js)
float sunShadow() { return sunShadowAt(vec3(vFa.x, vFa.y, -vFa.z)); }

#define LOWER 0
#define UPPER 9
#define ALB(i, uv) texture(AlbedoArray, vec3((uv), float(i)))
#define NRM(i, uv) texture(NormalArray, vec3((uv), float(i)))

const float PI = 3.14159265359;
float saturate(float x) { return clamp(x, 0.0, 1.0); }
vec2  saturate(vec2 x)  { return clamp(x, 0.0, 1.0); }
vec3  saturate(vec3 x)  { return clamp(x, 0.0, 1.0); }
vec4  saturate(vec4 x)  { return clamp(x, 0.0, 1.0); }

bool ShaderUsesTerrainInfoTexture() { return AlbedoTile[8] < 1.0; }
bool UseMapNormalFromTexture()      { return NormalTile[8] < 1.0; }
bool MapUsesAdvancedWater()         { return LightingMultiplier > 2.1; }

// HLSL mul(p, M) and mul(M, v) for M = float2x2(float2(c, -s), float2(s, c))
vec2 mulRow(vec2 p, float c, float s) { return vec2(p.x * c + p.y * s, -p.x * s + p.y * c); }
vec2 mulCol(float c, float s, vec2 v) { return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

vec3 ApplyWaterColor(vec3 viewDirection, float terrainHeight, float waterDepth, vec3 color) {
  if (waterDepth > 0.0) {
    float opacity = saturate(smoothstep(10.0, 200.0, CameraPosition.y - WaterElevation) + step(terrainHeight, WaterElevation));
    if (MapUsesAdvancedWater()) {
      vec3 up = vec3(0.0, 1.0, 0.0);
      float oneOverCosV = 1.0 / max(dot(up, normalize(viewDirection)), 0.0001);
      float waterAbsorption = 1.0 - exp(-waterDepth * (2.0 + oneOverCosV));
      color *= 1.0 - waterAbsorption * opacity;
      vec4 waterColor = texture(WaterRampSampler, vec2(waterAbsorption, 0.5));
      color = mix(color, waterColor.rgb, waterAbsorption * opacity);
    } else {
      vec4 waterColor = texture(WaterRampSampler, vec2(waterDepth, 0.5));
      color = mix(color, waterColor.rgb, waterColor.a * opacity);
    }
  }
  return color;
}

// legacy lighting (TTerrain)
vec4 CalculateLighting(vec3 inNormal, vec3 worldTerrain, vec3 inAlbedo, float specAmount, float waterDepth) {
  vec4 color = vec4(0.0);
  float shadow = sunShadow();
  float ambientOcclusion = 1.0;
  if (ShaderUsesTerrainInfoTexture()) {
    vec3 position = TerrainScale * worldTerrain;
    vec4 terrainInfo = ALB(8, MAP_UV);
    shadow *= terrainInfo.a;
    ambientOcclusion = terrainInfo.g;
  }
  vec3 viewDirection = normalize(worldTerrain.xzy - CameraPosition);
  float SunDotNormal = dot(SunDirection, inNormal);
  vec3 R = SunDirection - 2.0 * SunDotNormal * inNormal;
  float specular = pow(saturate(dot(R, viewDirection)), 80.0) * SpecularColor.x * specAmount;
  vec3 light = SunColor * saturate(SunDotNormal) * shadow + SunAmbience * ambientOcclusion + specular;
  light = LightingMultiplier * light + ShadowFillColor * (1.0 - light);
  color.rgb = light * inAlbedo;
  color.rgb = ApplyWaterColor(-viewDirection, worldTerrain.z, waterDepth, color.rgb);
  color.a = 0.01 + (specular * SpecularColor.w);
  return color;
}

vec3 FresnelSchlick(float hDotN, vec3 F0) { return F0 + (1.0 - F0) * pow(1.0 - hDotN, 5.0); }

float NormalDistribution(vec3 n, vec3 h, float roughness) {
  float a2 = roughness * roughness;
  float nDotH = max(dot(n, h), 0.0);
  float nDotH2 = nDotH * nDotH;
  float num = a2;
  float denom = nDotH2 * (a2 - 1.0) + 1.0;
  denom = PI * denom * denom;
  return num / denom;
}

float GeometrySchlick(float nDotV, float roughness) {
  float r = (roughness + 1.0);
  float k = (r * r) / 8.0;
  return nDotV / (nDotV * (1.0 - k) + k);
}

float GeometrySmith(vec3 n, float nDotV, vec3 l, float roughness) {
  float nDotL = max(dot(n, l), 0.0);
  return GeometrySchlick(nDotL, roughness) * GeometrySchlick(nDotV, roughness);
}

vec3 viewDir() { return normalize(vFa - CameraPosition); }   // inV.mViewDirection

vec3 PBR(vec3 albedo, vec3 n, float roughness, float waterDepth) {
  float shadow = sunShadow();
  float ambientOcclusion = 1.0;
  if (ShaderUsesTerrainInfoTexture()) {
    vec4 terrainInfo = ALB(8, MAP_UV);
    shadow *= terrainInfo.a;
    ambientOcclusion = terrainInfo.g;
  }
  float facingSpecular = 0.04;
  float underwater = mix(step(vFa.y, WaterElevation), saturate(waterDepth * 20.0), smoothstep(10.0, 200.0, CameraPosition.y - WaterElevation));
  facingSpecular *= 1.0 - 0.9 * underwater;

  vec3 v = normalize(-viewDir());
  vec3 F0 = vec3(facingSpecular);
  vec3 l = SunDirection;
  vec3 h = normalize(v + l);
  float nDotL = max(dot(n, l), 0.0);
  float nDotV = abs(dot(n, v)) + 0.001;
  vec3 sunLight = SunColor * LightingMultiplier * shadow;

  vec3 F = FresnelSchlick(max(dot(h, v), 0.0), F0);
  float NDF = NormalDistribution(n, h, roughness);
  float G = GeometrySmith(n, nDotV, l, roughness);
  vec3 numerator = PI * NDF * G * F;
  float denominator = 4.0 * nDotV * nDotL + 0.0001;
  vec3 reflected = numerator / denominator;

  vec3 kD = vec3(1.0) - F;
  vec3 refracted = kD * albedo;
  vec3 irradiance = sunLight * nDotL;
  vec3 color = (refracted + reflected) * irradiance;

  vec3 shadowColor = (1.0 - (SunColor * shadow * nDotL + SunAmbience)) * ShadowFillColor;
  vec3 ambient = SunAmbience * ambientOcclusion * LightingMultiplier + shadowColor;
  color += albedo * ambient;
  return color;
}

vec3 applyPbrShading(float waterDepth, vec4 albedo, vec3 normal, float roughnessVariation) {
  float roughness = saturate(albedo.a * roughnessVariation * 2.0 + 0.01);
  vec3 color = PBR(albedo.rgb, normal, roughness, waterDepth);
  color = ApplyWaterColor(-1.0 * viewDir(), vFa.y, waterDepth, color);
  return color;
}

// ── Terrain200 helpers ──
vec4 splatLerp(vec4 t1, vec4 t2, float t2height, float opacity, float blurriness) {
  t2height = mix(t2height, 0.5, blurriness);
  t2height = (1.0 + SpecularColor.g) * t2height - 0.5 * SpecularColor.g;
  float factor = 0.0;
  if (opacity > 0.0) {
    factor = (opacity >= 1.0) ? 1.0 : saturate((t2height + opacity - 1.0 + 0.5 * blurriness) / blurriness);
  }
  return mix(t1, t2, factor);
}

vec3 splatBlendNormal(vec3 n1, vec3 n2, float t2height, float opacity, float blurriness) {
  t2height = mix(t2height, 0.5, blurriness);
  t2height = (1.0 + SpecularColor.g) * t2height - 0.5 * SpecularColor.g;
  float factor = 0.0;
  if (opacity > 0.0) {
    factor = (opacity >= 1.0) ? 1.0 : saturate((t2height + opacity - 1.0 + 0.5 * blurriness) / blurriness);
  }
  float factormodified = pow(factor, 0.6);
  return normalize(vec3((n1.xy * (1.0 - factormodified) + n2.xy * factormodified), n1.z));
}

vec4 atlas2D(vec2 uv, vec2 offset) {
  vec2 uv_ddx = dFdx(uv) / 8.0;
  vec2 uv_ddy = dFdy(uv) / 8.0;
  uv.x = fract(uv.x) / 4.0 + offset.x + 0.125;
  uv.y = fract(uv.y) / 4.0 + offset.y + 0.125;
  return textureGrad(AlbedoArray, vec3(uv, float(UPPER)), uv_ddx, uv_ddy);
}

vec4 sampleAlbedo(int layer, vec2 position, float scale, vec2 offset, bool firstBatch) {
  vec4 albedo = ALB(layer, position * scale);
  if (firstBatch) albedo.a = atlas2D(position * scale, offset).x;
  else            albedo.a = atlas2D(position * scale, offset).z;
  return albedo;
}

float sampleHeight(vec2 position, float nearScale, float farScale, vec2 offset, bool firstBatch) {
  float heightNear, heightFar;
  if (firstBatch) {
    heightNear = atlas2D(position * nearScale, offset).y;
    heightFar  = atlas2D(position * farScale, offset).y;
  } else {
    heightNear = atlas2D(position * nearScale, offset).w;
    heightFar  = atlas2D(position * farScale, offset).w;
  }
  return (heightNear + heightFar) / 2.0;
}

vec3 blendMacrotexture(vec2 position, int macrotextureblend, vec3 albedo) {
  if (macrotextureblend == 1) {
    vec4 macrotexture = ALB(LOWER, position.xy * AlbedoTile[0]);
    albedo = mix(albedo, macrotexture.rgb, macrotexture.a);
  } else if (macrotextureblend == 2) {
    vec4 macrotexture = ALB(LOWER, position.xy * AlbedoTile[0]);
    albedo = mix(albedo, 2.0 * macrotexture.rgb * albedo, macrotexture.a);
  }
  return albedo;
}

vec3 blendMacrotexture4(vec2 position, int macrotextureblend, vec3 albedo, float uncovered) {
  vec4 macrotexture = ALB(LOWER, position.xy * AlbedoTile[0]);
  float opacity = macrotexture.a * (1.0 - uncovered);
  if (macrotextureblend == 1) albedo = mix(albedo, macrotexture.rgb, opacity);
  else if (macrotextureblend == 2) albedo = mix(albedo, 2.0 * macrotexture.rgb * albedo, opacity);
  return albedo;
}

// ── triplanar (2xxT, 4xxT) ──
struct TriplanarSelection { vec4 sideUV; vec2 weights; float topSecond; };

TriplanarSelection selectTriplanarProjections(vec3 position) {
  vec2 terrainNormal = texture(NormalArray, vec3(position.xy, 8.0), 2.0).ag * 2.0 - 1.0;
  vec2 side = abs(terrainNormal);
  float up = sqrt(saturate(1.0 - dot(terrainNormal, terrainNormal)));
  float sideMax = max(side.x, side.y);
  float sideMin = min(side.x, side.y);
  float minorTop = step(up, sideMin);
  float minorYZ = step(side.x, side.y);
  TriplanarSelection selection;
  selection.sideUV.xy = mix(position.yz, position.xz, minorYZ);
  selection.sideUV.zw = mix(position.xz, position.yz, minorYZ);
  selection.weights = max(vec2(sideMax, mix(up, sideMin, minorTop)) - 0.5773, 0.0);
  selection.weights = selection.weights / (selection.weights.x + selection.weights.y);
  selection.topSecond = 1.0 - minorTop;
  return selection;
}

vec2 secondTriplanarUV(TriplanarSelection selection, vec2 topUV) {
  return mix(selection.sideUV.zw, topUV, selection.topSecond);
}
`;

// ── per family: normals (tangent space) and albedo ──────────────────────────
const FAMILIES = {
  // TTerrain
  TTERRAIN: /* glsl */ `
vec3 normalsPS() {
  vec2 p = vFa.xz * TerrainScale;
  vec4 mask = saturate(texture(UtilitySamplerA, MAP_UV));
  vec4 lowerNormal    = normalize(NRM(0, p * NormalTile[0]) * 2.0 - 1.0);
  vec4 stratum0Normal = normalize(NRM(1, p * NormalTile[1]) * 2.0 - 1.0);
  vec4 stratum1Normal = normalize(NRM(2, p * NormalTile[2]) * 2.0 - 1.0);
  vec4 stratum2Normal = normalize(NRM(3, p * NormalTile[3]) * 2.0 - 1.0);
  vec4 stratum3Normal = normalize(NRM(4, p * NormalTile[4]) * 2.0 - 1.0);
  vec4 normal = lowerNormal;
  normal = mix(normal, stratum0Normal, mask.x);
  normal = mix(normal, stratum1Normal, mask.y);
  normal = mix(normal, stratum2Normal, mask.z);
  normal = mix(normal, stratum3Normal, mask.w);
  return normalize(normal.xyz);
}
vec4 albedoPS(vec3 normal) {
  vec2 p = vFa.xz * TerrainScale;
  vec4 mask = saturate(texture(UtilitySamplerA, MAP_UV) * 2.0 - 1.0);
  vec4 upperAlbedo    = ALB(9, p * AlbedoTile[9]);
  vec4 lowerAlbedo    = ALB(0, p * AlbedoTile[0]);
  vec4 stratum0Albedo = ALB(1, p * AlbedoTile[1]);
  vec4 stratum1Albedo = ALB(2, p * AlbedoTile[2]);
  vec4 stratum2Albedo = ALB(3, p * AlbedoTile[3]);
  vec4 stratum3Albedo = ALB(4, p * AlbedoTile[4]);
  vec4 albedo = lowerAlbedo;
  albedo = mix(albedo, stratum0Albedo, mask.x);
  albedo = mix(albedo, stratum1Albedo, mask.y);
  albedo = mix(albedo, stratum2Albedo, mask.z);
  albedo = mix(albedo, stratum3Albedo, mask.w);
  albedo.xyz = mix(albedo.xyz, upperAlbedo.xyz, upperAlbedo.w);
  float waterDepth = texture(UtilitySamplerC, MAP_UV).g;
  vec3 worldTerrain = vec3(vFa.x, vFa.z, vFa.y);
  return CalculateLighting(normal, worldTerrain, albedo.xyz, 1.0 - albedo.w, waterDepth);
}
`,

  // TTerrainXP
  TTERRAINXP: /* glsl */ `
vec3 normalsPS() {
  vec2 p = vFa.xz * TerrainScale;
  vec4 mask0 = saturate(texture(UtilitySamplerA, MAP_UV));
  vec4 mask1 = saturate(texture(UtilitySamplerB, MAP_UV));
  vec4 normal = normalize(NRM(0, p * NormalTile[0]) * 2.0 - 1.0);
  normal = mix(normal, normalize(NRM(1, p * NormalTile[1]) * 2.0 - 1.0), mask0.x);
  normal = mix(normal, normalize(NRM(2, p * NormalTile[2]) * 2.0 - 1.0), mask0.y);
  normal = mix(normal, normalize(NRM(3, p * NormalTile[3]) * 2.0 - 1.0), mask0.z);
  normal = mix(normal, normalize(NRM(4, p * NormalTile[4]) * 2.0 - 1.0), mask0.w);
  normal = mix(normal, normalize(NRM(5, p * NormalTile[5]) * 2.0 - 1.0), mask1.x);
  normal = mix(normal, normalize(NRM(6, p * NormalTile[6]) * 2.0 - 1.0), mask1.y);
  normal = mix(normal, normalize(NRM(7, p * NormalTile[7]) * 2.0 - 1.0), mask1.z);
  normal = mix(normal, normalize(NRM(8, p * NormalTile[8]) * 2.0 - 1.0), mask1.w);
  return normalize(normal.xyz);
}
vec4 albedoPS(vec3 normal) {
  vec2 position = vFa.xz * TerrainScale;
  vec4 mask0 = saturate(texture(UtilitySamplerA, MAP_UV) * 2.0 - 1.0);
  vec4 mask1 = saturate(texture(UtilitySamplerB, MAP_UV) * 2.0 - 1.0);
  vec4 albedo = ALB(0, position * AlbedoTile[0]);
  albedo = mix(albedo, ALB(1, position * AlbedoTile[1]), mask0.x);
  albedo = mix(albedo, ALB(2, position * AlbedoTile[2]), mask0.y);
  albedo = mix(albedo, ALB(3, position * AlbedoTile[3]), mask0.z);
  albedo = mix(albedo, ALB(4, position * AlbedoTile[4]), mask0.w);
  albedo = mix(albedo, ALB(5, position * AlbedoTile[5]), mask1.x);
  albedo = mix(albedo, ALB(6, position * AlbedoTile[6]), mask1.y);
  albedo = mix(albedo, ALB(7, position * AlbedoTile[7]), mask1.z);
  albedo = mix(albedo, ALB(8, position * AlbedoTile[8]), mask1.w);
  vec4 upperAlbedo = ALB(9, position * AlbedoTile[9]);
  albedo.rgb = mix(albedo.xyz, upperAlbedo.xyz, upperAlbedo.w);

  vec3 r = reflect(viewDir(), normal);
  vec3 specular = pow(saturate(dot(r, SunDirection)), 80.0) * albedo.aaa * SpecularColor.a * SpecularColor.rgb;
  float dotSunNormal = dot(SunDirection, normal);
  float shadow = sunShadow();
  vec3 light = SunColor * saturate(dotSunNormal) * shadow + SunAmbience;
  light = LightingMultiplier * light + ShadowFillColor * (1.0 - light);
  albedo.rgb = light * (albedo.rgb + specular.rgb);
  float waterDepth = texture(UtilitySamplerC, MAP_UV).g;
  albedo.rgb = ApplyWaterColor(-viewDir(), vFa.y, waterDepth, albedo.rgb);
  return vec4(albedo.rgb, 0.01);
}
`,

  // Terrain200..252 and 200T..252T (TRIPLANAR), HALF_RANGE for 25x, MACRO 0|1|2
  T200: /* glsl */ `
vec3 normalsPS() {
  vec3 position = TerrainScale * vec3(vFa.x, vFa.z, vFa.y);
  float c = SpecularColor.b, s = SpecularColor.a;   // 30° rotation
  vec2 rotated_pos = mulRow(position.xy, c, s);
  vec4 mask0 = texture(UtilitySamplerA, MAP_UV);
  vec4 mask1 = texture(UtilitySamplerB, MAP_UV);
#ifdef HALF_RANGE
  mask0 = saturate(mask0 * 2.0 - 1.0);
  mask1 = saturate(mask1 * 2.0 - 1.0);
#endif
  vec3 lowerNormal    = normalize(NRM(0, position.xy * NormalTile[0]).rgb * 2.0 - 1.0);
  vec3 stratum0Normal = normalize(NRM(1, rotated_pos * AlbedoTile[1]).rgb * 2.0 - 1.0);
  vec3 stratum1Normal = normalize(NRM(2, position.xy * AlbedoTile[2]).rgb * 2.0 - 1.0);
  vec3 stratum4Normal = normalize(NRM(5, rotated_pos * AlbedoTile[5]).rgb * 2.0 - 1.0);
  vec3 stratum5Normal = normalize(NRM(6, position.xy * AlbedoTile[6]).rgb * 2.0 - 1.0);
  vec3 stratum6Normal = normalize(NRM(7, rotated_pos * AlbedoTile[7]).rgb * 2.0 - 1.0);
  stratum0Normal.xy = mulCol(c, s, stratum0Normal.xy);
  stratum4Normal.xy = mulCol(c, s, stratum4Normal.xy);
  stratum6Normal.xy = mulCol(c, s, stratum6Normal.xy);
  float stratum0Height = sampleHeight(rotated_pos, AlbedoTile[1], NormalTile[1], vec2(0.5, 0.0), true);
  float stratum1Height = sampleHeight(position.xy, AlbedoTile[2], NormalTile[2], vec2(0.0, 0.5), true);
  float stratum4Height = sampleHeight(rotated_pos, AlbedoTile[5], NormalTile[5], vec2(0.5, 0.0), false);
  float stratum5Height = sampleHeight(position.xy, AlbedoTile[6], NormalTile[6], vec2(0.0, 0.5), false);
  float stratum6Height = sampleHeight(rotated_pos, AlbedoTile[7], NormalTile[7], vec2(0.5, 0.5), false);
#ifdef TRIPLANAR
  TriplanarSelection triplanar = selectTriplanarProjections(position);
  vec2 stratum2UV = secondTriplanarUV(triplanar, rotated_pos);
  vec2 stratum3UV = secondTriplanarUV(triplanar, position.xy);
  vec3 stratum2NormalA = normalize(NRM(3, triplanar.sideUV.xy * AlbedoTile[3]).rgb * 2.0 - 1.0);
  vec3 stratum2NormalB = normalize(NRM(3, stratum2UV * AlbedoTile[3]).rgb * 2.0 - 1.0);
  stratum2NormalB.xy = mix(stratum2NormalB.xy, mulCol(c, s, stratum2NormalB.xy), triplanar.topSecond);
  vec3 stratum2Normal = stratum2NormalA * triplanar.weights.x + stratum2NormalB * triplanar.weights.y;
  vec3 stratum3NormalA = normalize(NRM(4, triplanar.sideUV.xy * AlbedoTile[4]).rgb * 2.0 - 1.0);
  vec3 stratum3NormalB = normalize(NRM(4, stratum3UV * AlbedoTile[4]).rgb * 2.0 - 1.0);
  vec3 stratum3Normal = stratum3NormalA * triplanar.weights.x + stratum3NormalB * triplanar.weights.y;
  float stratum2Height = triplanar.weights.x * sampleHeight(triplanar.sideUV.xy, AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true)
                       + triplanar.weights.y * sampleHeight(stratum2UV,          AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true);
  float stratum3Height = triplanar.weights.x * sampleHeight(triplanar.sideUV.xy, AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false)
                       + triplanar.weights.y * sampleHeight(stratum3UV,          AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false);
#else
  vec3 stratum2Normal = normalize(NRM(3, rotated_pos * AlbedoTile[3]).rgb * 2.0 - 1.0);
  vec3 stratum3Normal = normalize(NRM(4, position.xy * AlbedoTile[4]).rgb * 2.0 - 1.0);
  stratum2Normal.xy = mulCol(c, s, stratum2Normal.xy);
  float stratum2Height = sampleHeight(rotated_pos, AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true);
  float stratum3Height = sampleHeight(position.xy, AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false);
#endif
  vec3 normal = lowerNormal;
  normal = splatBlendNormal(normal, stratum0Normal, stratum0Height, mask0.x, SpecularColor.r);
  normal = splatBlendNormal(normal, stratum1Normal, stratum1Height, mask0.y, SpecularColor.r);
  normal = splatBlendNormal(normal, stratum2Normal, stratum2Height, mask0.z, SpecularColor.r);
  normal = splatBlendNormal(normal, stratum3Normal, stratum3Height, mask0.w, SpecularColor.r);
  normal = splatBlendNormal(normal, stratum4Normal, stratum4Height, mask1.x, SpecularColor.r);
  normal = splatBlendNormal(normal, stratum5Normal, stratum5Height, mask1.y, SpecularColor.r);
  normal = splatBlendNormal(normal, stratum6Normal, stratum6Height, mask1.z, SpecularColor.r);
  return normal;
}
vec4 albedoPS(vec3 normal) {
  vec3 position = TerrainScale * vec3(vFa.x, vFa.z, vFa.y);
  float c = SpecularColor.b, s = SpecularColor.a;
  vec2 rotated_pos = mulRow(position.xy, c, s);
  vec4 mask0 = texture(UtilitySamplerA, MAP_UV);
  vec4 mask1 = texture(UtilitySamplerB, MAP_UV);
#ifdef HALF_RANGE
  mask0 = saturate(mask0 * 2.0 - 1.0);
  mask1.xyz = saturate(mask1.xyz * 2.0 - 1.0);   // don't touch the roughness mask
#endif
  vec4 lowerAlbedo    = sampleAlbedo(0, position.xy, AlbedoTile[0], vec2(0.0, 0.0), true);
  vec4 stratum0Albedo = sampleAlbedo(1, rotated_pos, AlbedoTile[1], vec2(0.5, 0.0), true);
  vec4 stratum1Albedo = sampleAlbedo(2, position.xy, AlbedoTile[2], vec2(0.0, 0.5), true);
  vec4 stratum4Albedo = sampleAlbedo(5, rotated_pos, AlbedoTile[5], vec2(0.5, 0.0), false);
  vec4 stratum5Albedo = sampleAlbedo(6, position.xy, AlbedoTile[6], vec2(0.0, 0.5), false);
  vec4 stratum6Albedo = sampleAlbedo(7, rotated_pos, AlbedoTile[7], vec2(0.5, 0.5), false);
  float stratum0Height = sampleHeight(rotated_pos, AlbedoTile[1], NormalTile[1], vec2(0.5, 0.0), true);
  float stratum1Height = sampleHeight(position.xy, AlbedoTile[2], NormalTile[2], vec2(0.0, 0.5), true);
  float stratum4Height = sampleHeight(rotated_pos, AlbedoTile[5], NormalTile[5], vec2(0.5, 0.0), false);
  float stratum5Height = sampleHeight(position.xy, AlbedoTile[6], NormalTile[6], vec2(0.0, 0.5), false);
  float stratum6Height = sampleHeight(rotated_pos, AlbedoTile[7], NormalTile[7], vec2(0.5, 0.5), false);
#ifdef TRIPLANAR
  TriplanarSelection triplanar = selectTriplanarProjections(position);
  vec2 stratum2UV = secondTriplanarUV(triplanar, rotated_pos);
  vec2 stratum3UV = secondTriplanarUV(triplanar, position.xy);
  vec4 stratum2Albedo = sampleAlbedo(3, triplanar.sideUV.xy, AlbedoTile[3], vec2(0.5, 0.5), true) * triplanar.weights.x
                      + sampleAlbedo(3, stratum2UV,          AlbedoTile[3], vec2(0.5, 0.5), true) * triplanar.weights.y;
  vec4 stratum3Albedo = sampleAlbedo(4, triplanar.sideUV.xy, AlbedoTile[4], vec2(0.0, 0.0), false) * triplanar.weights.x
                      + sampleAlbedo(4, stratum3UV,          AlbedoTile[4], vec2(0.0, 0.0), false) * triplanar.weights.y;
  float stratum2Height = triplanar.weights.x * sampleHeight(triplanar.sideUV.xy, AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true)
                       + triplanar.weights.y * sampleHeight(stratum2UV,          AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true);
  float stratum3Height = triplanar.weights.x * sampleHeight(triplanar.sideUV.xy, AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false)
                       + triplanar.weights.y * sampleHeight(stratum3UV,          AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false);
  float waterDepth = ALB(8, MAP_UV).r;
#else
  vec4 stratum2Albedo = sampleAlbedo(3, rotated_pos, AlbedoTile[3], vec2(0.5, 0.5), true);
  vec4 stratum3Albedo = sampleAlbedo(4, position.xy, AlbedoTile[4], vec2(0.0, 0.0), false);
  float stratum2Height = sampleHeight(rotated_pos, AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true);
  float stratum3Height = sampleHeight(position.xy, AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false);
  float waterDepth = texture(UtilitySamplerC, MAP_UV).g;
#endif
  vec4 albedo = lowerAlbedo;
  albedo = splatLerp(albedo, stratum0Albedo, stratum0Height, mask0.x, SpecularColor.r);
  albedo = splatLerp(albedo, stratum1Albedo, stratum1Height, mask0.y, SpecularColor.r);
  albedo = splatLerp(albedo, stratum2Albedo, stratum2Height, mask0.z, SpecularColor.r);
  albedo = splatLerp(albedo, stratum3Albedo, stratum3Height, mask0.w, SpecularColor.r);
  albedo = splatLerp(albedo, stratum4Albedo, stratum4Height, mask1.x, SpecularColor.r);
  albedo = splatLerp(albedo, stratum5Albedo, stratum5Height, mask1.y, SpecularColor.r);
  albedo = splatLerp(albedo, stratum6Albedo, stratum6Height, mask1.z, SpecularColor.r);
  albedo.rgb = blendMacrotexture(position.xy, MACRO, albedo.rgb);
  return vec4(applyPbrShading(waterDepth, albedo, normal, mask1.w), 0.01);
}
`,

  // Terrain400..402T (TRIPLANAR), MACRO 0|1|2
  T400: /* glsl */ `
vec2 layerAtlas(vec2 uv, vec2 offset, bool firstBatch) {
  // the top mip only (MipFilter NONE)
  vec4 r = textureLod(AlbedoArray, vec3(fract(uv) / 4.0 + offset + 0.125, float(UPPER)), 0.0);
  return firstBatch ? r.xy : r.zw;
}
void terrain400Weights(vec4 mask0, vec4 mask1, out vec4 weightsA, out vec4 weightsB) {
  float summedWeight = dot(mask0, vec4(1.0)) + dot(mask1.xyz, vec3(1.0));
  float scale = 1.0 / max(summedWeight, 1.0);
  weightsA = vec4(saturate(1.0 - summedWeight), mask0.xyz * scale);
  weightsB = vec4(mask0.w, mask1.xyz) * scale;
}
void terrain400HeightBlend(vec4 heightsA, vec4 heightsB, inout vec4 weightsA, inout vec4 weightsB) {
  vec4 weightedA = heightsA * weightsA;
  vec4 weightedB = heightsB * weightsB;
  vec4 highest4 = max(weightedA, weightedB);
  float highest = max(max(highest4.x, highest4.y), max(highest4.z, highest4.w));
  float transition = max(SpecularColor.r, 0.001);
  weightsA = (max(weightedA + transition - highest, 0.0) + 0.01 * transition) * weightsA;
  weightsB = (max(weightedB + transition - highest, 0.0) + 0.01 * transition) * weightsB;
  float sum = dot(weightsA, vec4(1.0)) + dot(weightsB, vec4(1.0));
  weightsA = weightsA / sum;
  weightsB = weightsB / sum;
}
vec4 stratumN(int layer, vec2 position, float scale, TriplanarSelection selection, vec2 secondUV, bool triplanar) {
  if (triplanar) return NRM(layer, selection.sideUV.xy * scale) * selection.weights.x + NRM(layer, secondUV * scale) * selection.weights.y;
  return NRM(layer, position * scale);
}
vec4 stratumA(int layer, vec2 position, float scale, TriplanarSelection selection, vec2 secondUV, bool triplanar) {
  if (triplanar) return ALB(layer, selection.sideUV.xy * scale) * selection.weights.x + ALB(layer, secondUV * scale) * selection.weights.y;
  return ALB(layer, position * scale);
}
#ifdef TRIPLANAR
const bool USE_TRIPLANAR = true;
#else
const bool USE_TRIPLANAR = false;
#endif
vec3 normalsPS() {
  vec3 position = TerrainScale * vec3(vFa.x, vFa.z, vFa.y);
  vec4 mask0 = texture(UtilitySamplerA, MAP_UV);
  vec4 mask1 = texture(UtilitySamplerB, MAP_UV);
  TriplanarSelection selection = selectTriplanarProjections(position);
  vec2 secondUV = secondTriplanarUV(selection, position.xy);
  vec4 lowerNormal    = NRM(0, position.xy * NormalTile[0]);
  vec4 stratum0Normal = NRM(1, position.xy * AlbedoTile[1]);
  vec4 stratum1Normal = NRM(2, position.xy * AlbedoTile[2]);
  vec4 stratum2Normal = stratumN(3, position.xy, AlbedoTile[3], selection, secondUV, USE_TRIPLANAR);
  vec4 stratum3Normal = stratumN(4, position.xy, AlbedoTile[4], selection, secondUV, USE_TRIPLANAR);
  vec4 stratum4Normal = NRM(5, position.xy * AlbedoTile[5]);
  vec4 stratum5Normal = NRM(6, position.xy * AlbedoTile[6]);
  vec4 stratum6Normal = NRM(7, position.xy * AlbedoTile[7]);
  vec4 weightsA, weightsB;
  terrain400Weights(mask0, mask1, weightsA, weightsB);
  terrain400HeightBlend(vec4(0.5, stratum0Normal.a, stratum1Normal.a, stratum2Normal.a),
                        vec4(stratum3Normal.a, stratum4Normal.a, stratum5Normal.a, stratum6Normal.a), weightsA, weightsB);
  vec3 packed = lowerNormal.rgb * weightsA.x + stratum0Normal.rgb * weightsA.y
              + stratum1Normal.rgb * weightsA.z + stratum2Normal.rgb * weightsA.w
              + stratum3Normal.rgb * weightsB.x + stratum4Normal.rgb * weightsB.y
              + stratum5Normal.rgb * weightsB.z + stratum6Normal.rgb * weightsB.w;
  return normalize(packed * 2.0 - 1.0);
}
vec4 albedoPS(vec3 normal) {
  vec3 position = TerrainScale * vec3(vFa.x, vFa.z, vFa.y);
  vec4 mask0 = texture(UtilitySamplerA, MAP_UV);
  vec4 mask1 = texture(UtilitySamplerB, MAP_UV);
  TriplanarSelection selection = selectTriplanarProjections(position);
  vec2 secondUV = secondTriplanarUV(selection, position.xy);
  vec4 lowerAlbedo    = ALB(0, position.xy * AlbedoTile[0]);
  vec4 stratum0Albedo = ALB(1, position.xy * AlbedoTile[1]);
  vec4 stratum1Albedo = ALB(2, position.xy * AlbedoTile[2]);
  vec4 stratum2Albedo = stratumA(3, position.xy, AlbedoTile[3], selection, secondUV, USE_TRIPLANAR);
  vec4 stratum3Albedo = stratumA(4, position.xy, AlbedoTile[4], selection, secondUV, USE_TRIPLANAR);
  vec4 stratum4Albedo = ALB(5, position.xy * AlbedoTile[5]);
  vec4 stratum5Albedo = ALB(6, position.xy * AlbedoTile[6]);
  vec4 stratum6Albedo = ALB(7, position.xy * AlbedoTile[7]);
  vec4 weightsA, weightsB;
  terrain400Weights(mask0, mask1, weightsA, weightsB);
  terrain400HeightBlend(vec4(0.5, stratum0Albedo.a, stratum1Albedo.a, stratum2Albedo.a),
                        vec4(stratum3Albedo.a, stratum4Albedo.a, stratum5Albedo.a, stratum6Albedo.a), weightsA, weightsB);
  vec4 albedo;
  albedo.rgb = lowerAlbedo.rgb * weightsA.x + stratum0Albedo.rgb * weightsA.y + stratum1Albedo.rgb * weightsA.z + stratum2Albedo.rgb * weightsA.w
             + stratum3Albedo.rgb * weightsB.x + stratum4Albedo.rgb * weightsB.y + stratum5Albedo.rgb * weightsB.z + stratum6Albedo.rgb * weightsB.w;
  vec2 atlas = weightsA.x * layerAtlas(position.xy * AlbedoTile[0], vec2(0.0, 0.0), true)
             + weightsA.y * layerAtlas(position.xy * AlbedoTile[1], vec2(0.5, 0.0), true)
             + weightsA.z * layerAtlas(position.xy * AlbedoTile[2], vec2(0.0, 0.5), true)
             + weightsA.w * layerAtlas(position.xy * AlbedoTile[3], vec2(0.5, 0.5), true)
             + weightsB.x * layerAtlas(position.xy * AlbedoTile[4], vec2(0.0, 0.0), false)
             + weightsB.y * layerAtlas(position.xy * AlbedoTile[5], vec2(0.5, 0.0), false)
             + weightsB.z * layerAtlas(position.xy * AlbedoTile[6], vec2(0.0, 0.5), false)
             + weightsB.w * layerAtlas(position.xy * AlbedoTile[7], vec2(0.5, 0.5), false);
  albedo.a = atlas.x;
  albedo.rgb = blendMacrotexture4(position.xy, MACRO, albedo.rgb, atlas.y);
  float waterDepth = ALB(8, MAP_UV).r;
  return vec4(applyPbrShading(waterDepth, albedo, normal, mask1.w), 0.01);
}
`,

  // Terrain301 (compatibility, map generator 1.11-1.14)
  T301: /* glsl */ `
vec4 splatLerp_old(vec4 t1, vec4 t2, float t2height, float opacity, float blurriness) {
  float height1 = 1.0;
  float height2 = t2height * (1.0 - 2.0 * blurriness) + blurriness + opacity;
  float ma = max(height1, height2) - blurriness;
  float factor1 = max(height1 - ma, 0.0);
  float factor2 = max(height2 - ma, 0.0);
  return (t1 * factor1 + t2 * factor2) / (factor1 + factor2);
}
vec3 splatBlendNormal_old(vec3 n1, vec3 n2, float t2height, float opacity, float blurriness) {
  float height1 = 1.0;
  float height2 = t2height * (1.0 - 2.0 * blurriness) + blurriness + opacity;
  float ma = max(height1, height2) - blurriness;
  float factor1 = max(height1 - ma, 0.0);
  float factor2 = max(height2 - ma, 0.0);
  float factor1modified = pow(factor1 / (factor1 + factor2), 0.6);
  float factor2modified = pow(factor2 / (factor1 + factor2), 0.6);
  return normalize(vec3((n1.xy * factor1modified + n2.xy * factor2modified), n1.z));
}
vec4 atlas2D_old(vec2 uv, vec2 offset) {   // the atlas in the Stratum7 normal slot
  vec2 uv_ddx = dFdx(uv) / 4.0;
  vec2 uv_ddy = dFdy(uv) / 4.0;
  uv.x = fract(uv.x) / 4.0 + offset.x + 0.125;
  uv.y = fract(uv.y) / 4.0 + offset.y + 0.125;
  return textureGrad(NormalArray, vec3(uv, 8.0), uv_ddx, uv_ddy);
}
vec4 sampleAlbedo_old(int layer, vec2 position, float scale, vec2 offset, bool firstBatch) {
  vec4 albedo = ALB(layer, position * scale);
  if (firstBatch) albedo.a = atlas2D_old(position * scale, offset).y;
  else            albedo.a = atlas2D_old(position * scale, offset).w;
  return albedo;
}
float sampleHeight_old(vec2 position, float nearScale, float farScale, vec2 offset, bool firstBatch) {
  float heightNear, heightFar;
  if (firstBatch) {
    heightNear = atlas2D_old(position * nearScale, offset).x;
    heightFar  = atlas2D_old(position * farScale, offset).x;
  } else {
    heightNear = atlas2D_old(position * nearScale, offset).z;
    heightFar  = atlas2D_old(position * farScale, offset).z;
  }
  return (heightNear + heightFar) / 2.0;
}
vec3 PBR_old(vec3 albedo, vec3 n, float roughness, float waterDepth) {
  float shadow = sunShadow();
  float terrainShadow = ALB(9, MAP_UV).w;
  shadow *= terrainShadow;
  float facingSpecular = 0.04;
  float underwater = mix(step(vFa.y, WaterElevation), saturate(waterDepth * 20.0), smoothstep(10.0, 200.0, CameraPosition.y - WaterElevation));
  facingSpecular *= 1.0 - 0.9 * underwater;
  vec3 v = normalize(-viewDir());
  vec3 F0 = vec3(facingSpecular);
  vec3 l = SunDirection;
  vec3 h = normalize(v + l);
  float nDotL = max(dot(n, l), 0.0);
  float nDotV = abs(dot(n, v)) + 0.001;
  vec3 sunLight = SunColor * LightingMultiplier * shadow;
  vec3 F = FresnelSchlick(max(dot(h, v), 0.0), F0);
  float NDF = NormalDistribution(n, h, roughness);
  float G = GeometrySmith(n, nDotV, l, roughness);
  vec3 reflected = (PI * NDF * G * F) / (4.0 * nDotV * nDotL + 0.0001);
  vec3 kD = vec3(1.0) - F;
  vec3 color = (kD * albedo + reflected) * (sunLight * nDotL);
  vec3 shadowColor = (1.0 - (SunColor * shadow * nDotL + SunAmbience)) * ShadowFillColor;
  vec3 ambient = SunAmbience * LightingMultiplier + shadowColor;
  color += albedo * ambient;
  return color;
}
vec3 normalsPS() {
  vec4 position = vec4(TerrainScale * vFa.xz, 0.0, 0.0);
  position.zw = mulRow(position.xy, 0.866, 0.5);
  vec4 mask0 = saturate(texture(UtilitySamplerA, MAP_UV) * 2.0 - 1.0);
  vec4 mask1 = saturate(texture(UtilitySamplerB, MAP_UV) * 2.0 - 1.0);
  vec3 lowerNormal    = normalize(NRM(0, position.xy * AlbedoTile[0]).rgb * 2.0 - 1.0);
  vec3 stratum0Normal = normalize(NRM(1, position.zw * AlbedoTile[1]).rgb * 2.0 - 1.0);
  vec3 stratum1Normal = normalize(NRM(2, position.xy * AlbedoTile[2]).rgb * 2.0 - 1.0);
  vec3 stratum2Normal = normalize(NRM(3, position.zw * AlbedoTile[3]).rgb * 2.0 - 1.0);
  vec3 stratum3Normal = normalize(NRM(4, position.xy * AlbedoTile[4]).rgb * 2.0 - 1.0);
  vec3 stratum4Normal = normalize(NRM(5, position.zw * AlbedoTile[5]).rgb * 2.0 - 1.0);
  vec3 stratum5Normal = normalize(NRM(6, position.xy * AlbedoTile[6]).rgb * 2.0 - 1.0);
  vec3 stratum6Normal = normalize(NRM(7, position.zw * AlbedoTile[7]).rgb * 2.0 - 1.0);
  vec3 normal = lowerNormal;
  normal = splatBlendNormal_old(normal, stratum0Normal, sampleHeight_old(position.zw, AlbedoTile[1], NormalTile[1], vec2(0.5, 0.0), true),  mask0.x, SpecularColor.r);
  normal = splatBlendNormal_old(normal, stratum1Normal, sampleHeight_old(position.xy, AlbedoTile[2], NormalTile[2], vec2(0.0, 0.5), true),  mask0.y, SpecularColor.r);
  normal = splatBlendNormal_old(normal, stratum2Normal, sampleHeight_old(position.zw, AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true),  mask0.z, SpecularColor.r);
  normal = splatBlendNormal_old(normal, stratum3Normal, sampleHeight_old(position.xy, AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false), mask0.w, SpecularColor.r);
  normal = splatBlendNormal_old(normal, stratum4Normal, sampleHeight_old(position.zw, AlbedoTile[5], NormalTile[5], vec2(0.5, 0.0), false), mask1.x, SpecularColor.r);
  normal = splatBlendNormal_old(normal, stratum5Normal, sampleHeight_old(position.xy, AlbedoTile[6], NormalTile[6], vec2(0.0, 0.5), false), mask1.y, SpecularColor.r);
  normal = splatBlendNormal_old(normal, stratum6Normal, sampleHeight_old(position.zw, AlbedoTile[7], NormalTile[7], vec2(0.5, 0.5), false), mask1.z, SpecularColor.r);
  return normal;
}
vec4 albedoPS(vec3 normal) {
  vec4 position = vec4(TerrainScale * vFa.xz, 0.0, 0.0);
  position.zw = mulRow(position.xy, 0.866, 0.5);
  vec4 mask0 = saturate(texture(UtilitySamplerA, MAP_UV) * 2.0 - 1.0);
  vec4 mask1 = saturate(texture(UtilitySamplerB, MAP_UV) * 2.0 - 1.0);
  vec4 albedo = sampleAlbedo_old(0, position.xy, AlbedoTile[0], vec2(0.0, 0.0), true);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(1, position.zw, AlbedoTile[1], vec2(0.5, 0.0), true),  sampleHeight_old(position.zw, AlbedoTile[1], NormalTile[1], vec2(0.5, 0.0), true),  mask0.x, SpecularColor.r);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(2, position.xy, AlbedoTile[2], vec2(0.0, 0.5), true),  sampleHeight_old(position.xy, AlbedoTile[2], NormalTile[2], vec2(0.0, 0.5), true),  mask0.y, SpecularColor.r);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(3, position.zw, AlbedoTile[3], vec2(0.5, 0.5), true),  sampleHeight_old(position.zw, AlbedoTile[3], NormalTile[3], vec2(0.5, 0.5), true),  mask0.z, SpecularColor.r);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(4, position.xy, AlbedoTile[4], vec2(0.0, 0.0), false), sampleHeight_old(position.xy, AlbedoTile[4], NormalTile[4], vec2(0.0, 0.0), false), mask0.w, SpecularColor.r);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(5, position.zw, AlbedoTile[5], vec2(0.5, 0.0), false), sampleHeight_old(position.zw, AlbedoTile[5], NormalTile[5], vec2(0.5, 0.0), false), mask1.x, SpecularColor.r);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(6, position.xy, AlbedoTile[6], vec2(0.0, 0.5), false), sampleHeight_old(position.xy, AlbedoTile[6], NormalTile[6], vec2(0.0, 0.5), false), mask1.y, SpecularColor.r);
  albedo = splatLerp_old(albedo, sampleAlbedo_old(7, position.zw, AlbedoTile[7], vec2(0.5, 0.5), false), sampleHeight_old(position.zw, AlbedoTile[7], NormalTile[7], vec2(0.5, 0.5), false), mask1.z, SpecularColor.r);
  vec4 mapwide = ALB(8, MAP_UV);
  albedo.rgb = mix(albedo.rgb, mapwide.rgb, mapwide.a);
  float roughness = saturate(albedo.a * mask1.w * 2.0 + 0.01);
  float waterDepth = ALB(9, MAP_UV).b;
  vec3 color = PBR_old(albedo.rgb, normal, roughness, waterDepth);
  color = ApplyWaterColor(-1.0 * viewDir(), vFa.y, waterDepth, color);
  return vec4(color, 0.01);
}
`,
};

// ── the engine glue: frame.fx BasisPS, then the albedo pass ─────────────────
// The normals technique writes only red and green (AlphaBlend_Disable_Write_RG),
// TerrainBasisPSBiCubic the base normal's x and z into blue and alpha, and
// frame.fx's BasisPS turns the pair into the world normal the albedo pass reads.
const MAIN = /* glsl */ `
vec3 basisPS(vec2 tangentXY) {
  // the base normal: the map-wide normal in Stratum7 where the map has one,
  // else the heightmap's
  vec2 baseXZ = normalize(vGeoNormal).xz;
  if (UseMapNormalFromTexture()) baseXZ = NRM(8, MAP_UV).ag * 2.0 - 1.0;

  // x,y is actually xz
  vec3 screenNormal = vec3(tangentXY, 0.0);
  screenNormal.z = sqrt(max(1.0 - screenNormal.x * screenNormal.x - screenNormal.y * screenNormal.y, 0.0));
  // swizzle screen normal so y is up
  screenNormal = screenNormal.xzy;

  vec3 baseNormal;
  baseNormal.xz = baseXZ;
  baseNormal.y = sqrt(max(1.0 - baseNormal.x * baseNormal.x - baseNormal.z * baseNormal.z, 0.0));

  // construct our basis from the base normal (tangent and bitangent)
  vec3 h = normalize(baseNormal + vec3(0.0, 1.0, 0.0));
  vec3 x_ = h.xxx * h.xyz;
  vec3 z_ = h.zzz * h.xyz;
  vec3 mterm = vec3(-2.0, 2.0, -2.0);
  vec3 aterm = vec3(1.0, 0.0, 0.0);
  vec3 xaxis = x_ * mterm + aterm;
  vec3 yaxis = baseNormal;
  vec3 zaxis = z_ * mterm + aterm.zyx;

  // rotate normal to conform with base normal
  return normalize(vec3(dot(screenNormal, xaxis), dot(screenNormal, yaxis), dot(screenNormal, zaxis)));
}

void main() {
  vec2 tangent = normalsPS().xy;
#ifdef DECALS
  tangent = normalDecals(tangent);      // TDecalsNormals, into the normal buffer
#endif
  vec3 normal = basisPS(tangent);
  vec4 color = albedoPS(normal);
#ifdef DECALS
  color.rgb = albedoDecals(color.rgb, normal);   // TDecals, over the terrain
#endif
  if (OverlayOn) {
    vec2 ouv = (vFa.xz - OverlayRect.xy) / OverlayRect.z;
    if (ouv.x >= 0.0 && ouv.y >= 0.0 && ouv.x <= 1.0 && ouv.y <= 1.0) {
      vec4 o = texture(OverlaySampler, ouv);
      color.rgb = mix(color.rgb, o.rgb, o.a);
    }
  }
  if (PlayableOn && (vFa.x < PlayableRect.x || vFa.z < PlayableRect.y || vFa.x > PlayableRect.z || vFa.z > PlayableRect.w)) {
    color.rgb *= 0.35;
  }
  float alpha = refractionPass ? (vFa.y > WaterElevation ? 0.01 : 0.0) : 1.0;
  gl_FragColor = vec4(color.rgb, alpha);
}
`;

export const TERRAIN_VERTEX = /* glsl */ `
attribute vec3 geoNormal;            // FA space
varying vec3 vFa;
varying vec3 vGeoNormal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vFa = vec3(world.x, world.y, -world.z);
  vGeoNormal = geoNormal;
  // calculateHomogenousCoordinate: the terrain drops a little with distance
  // so that it does not intersect the water plane (TerrainErrorScale)
  vec4 viewSpace = viewMatrix * world;
  viewSpace.xyz *= 1.0005;
  gl_Position = projectionMatrix * viewSpace;
}
`;

/**
 * The technique a map names, as the family and defines of this port.
 * Unknown names fall back to TTerrainXP and say so.
 */
export function techniqueFor(name) {
  const n = String(name || '').trim();
  if (n === 'TTerrain') return { family: 'TTERRAIN', defines: {}, exact: true };
  if (n === 'TTerrainXP') return { family: 'TTERRAINXP', defines: {}, exact: true };
  let m = /^Terrain(2)([05])([0-2])(T?)$/.exec(n);
  if (m) {
    const defines = { MACRO: Number(m[3]) };
    if (m[2] === '5') defines.HALF_RANGE = 1;
    if (m[4]) defines.TRIPLANAR = 1;
    return { family: 'T200', defines, exact: true };
  }
  m = /^Terrain40([0-2])(T?)$/.exec(n);
  if (m) {
    const defines = { MACRO: Number(m[1]) };
    if (m[2]) defines.TRIPLANAR = 1;
    return { family: 'T400', defines, exact: true };
  }
  if (n === 'Terrain301') return { family: 'T301', defines: {}, exact: true };
  return { family: 'TTERRAINXP', defines: {}, exact: false };
}

export function terrainFragment(family) {
  return PRELUDE + FAMILIES[family] + DECALS_GLSL + MAIN;
}
