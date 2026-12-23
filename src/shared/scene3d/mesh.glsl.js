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
 * and the faction unit techniques at high fidelity, FAF's PBR rewrite, which
 * is what a FAF player sees. Each faction reads its SpecTeam texture
 * differently, so each has its own decode in front of the shared PBR():
 *
 *   Unit       PBR_UEF_PS:     team = SpecTeam.a^0.6, metal where no team,
 *                              cockpit glass from SpecTeam.r, glow from .b
 *   Aeon       PBR_AeonPS:     metal from SpecTeam.r's two ranges, the
 *                              roughness curve of .g, team border from .a
 *   Insect     PBR_CybranPS:   metal from .r and .g, team from .a
 *   Seraphim   PBR_SeraphimPS: the albedo's own .bbg remapped, team from
 *                              ALBEDO.a with a view falloff, all metal
 *   AeonCZAR   PBR_AeonCZARPS without the scrolling secondary-texture glow
 *
 * PBR() samples the environment cube at a roughness LOD (texCUBEgrad there,
 * textureLod here) and reads the BRDF response from FAF's
 * anisotropiclookup.dds, the texture the engine binds as anisotropicTexture.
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
  if (/^Unit$/i.test(n)) return { mode: 'UNIT_UEF', alphaRef: -1, blend: false, exact: true, team: 'mask', pbr: true };
  if (/^Aeon$/i.test(n)) return { mode: 'UNIT_AEON', alphaRef: -1, blend: false, exact: true, team: 'mask', pbr: true };
  if (/^AeonCZAR$/i.test(n)) return { mode: 'UNIT_AEON_CZAR', alphaRef: -1, blend: false, exact: false, team: 'mask', pbr: true };
  if (/^Insect$/i.test(n)) return { mode: 'UNIT_INSECT', alphaRef: -1, blend: false, exact: true, team: 'mask', pbr: true };
  if (/^Seraphim$/i.test(n)) return { mode: 'UNIT_SERAPHIM', alphaRef: -1, blend: false, exact: true, team: 'add', pbr: true };
  return null;
}

/**
 * FAF's first army colour: what the team-coloured parts of a unit are drawn
 * in, here and in the studio look (see teamTintedAlbedo).
 */
export const TEAM_COLOR = [0x43 / 255, 0x6e / 255, 0xee / 255];

/**
 * A unit's base colour for the studio look, which has no shader of its own:
 * each faction stores different things in the same textures, so this is
 * the colour half of that faction's PBR decode (mesh.glsl.js below), with
 * the lighting left out —
 *
 *   Unit      team where SpecTeam.a^0.6, metal brightened
 *   Aeon      albedo scaled by SpecTeam.r, team where SpecTeam.a * 2.5
 *   Insect    albedo + SpecTeam.r / 10, team where SpecTeam.a
 *   Seraphim  the albedo's .bbg remapped, team where ALBEDO.a
 *
 * Returns null when nothing applies (no unit shader, or no SpecTeam where
 * the faction needs one).
 */
export function teamTintedAlbedo(texture, spec, shaderName) {
  const tech = meshTechniqueFor(shaderName);
  if (!tech?.team || !texture) return null;
  if (tech.team === 'mask' && !spec) return null;
  const { data, width, height } = texture;
  const out = new Uint8Array(data.length);
  const tc = TEAM_COLOR;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const mix = (a, b, t) => a + (b - a) * t;
  for (let y = 0; y < height; y++) {
    const sy = spec ? Math.min(spec.height - 1, Math.floor(y * spec.height / height)) : 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      let c;
      if (tech.mode === 'UNIT_SERAPHIM') {
        const t = data[i + 3] / 255;
        const base = [(a[2] + 0.4) * 0.8, (a[2] + 0.43) * 0.8, (a[1] + 0.47) * 0.8];
        c = base.map((v, k) => mix(v, tc[k], t));
      } else {
        const sx = Math.min(spec.width - 1, Math.floor(x * spec.width / width));
        const j = (sy * spec.width + sx) * 4;
        const r = spec.data[j] / 255, g = spec.data[j + 1] / 255, sa = spec.data[j + 3] / 255;
        if (tech.mode === 'UNIT_UEF') {
          const team = Math.min(Math.pow(sa * 1.1, 0.6), 1);
          const metal = Math.max(1 - team * 2.2, 0);
          c = a.map((v, k) => mix(mix(v, v * 1.9, metal), tc[k], team));
        } else if (tech.mode === 'UNIT_INSECT') {
          // PBR_Cybran: metal parts are brightened 2.3 times, capped at 0.9
          const metal = clamp01(r + clamp01(g - 0.1) * 0.87 - sa * 2.2);
          const boost = Math.pow(metal, 2.5);
          c = a.map((v, k) => mix(Math.min(mix(v + r * 0.1, (v + r * 0.1) * 2.3, boost), 0.9), tc[k], sa));
        } else {
          // PBR_Aeon: the dark albedo turns silver through pow(albedo, 1 - metallic * 0.95)
          const team = clamp01(sa * 2.5);
          let metal = r < 0.4
            ? clamp01((r - 0.2267) / (0.3643 - 0.2267))
            : Math.min(Math.max(1 - (r - 0.4129) / (0.5384 - 0.4129), 0.3), 1);
          metal = clamp01(metal - team);
          c = a.map((v, k) => mix(Math.pow(v * (r + 0.3) * 1.25, 1 - metal * 0.95), tc[k], team));
        }
      }
      for (let k = 0; k < 3; k++) out[i + k] = Math.round(clamp01(c[k]) * 255);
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
uniform sampler2D anisotropicSampler;   // FAF: the BRDF response, not the old insect ramp
uniform float envLodBias;               // log2(cube size / 512): texCUBEgrad's LOD for this cube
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

#if defined(UNIT_UEF) || defined(UNIT_AEON) || defined(UNIT_AEON_CZAR) || defined(UNIT_INSECT) || defined(UNIT_SERAPHIM)
#define UNIT_PBR 1
const float PI = 3.14159265359;

float mapRange(float value, float min1, float max1, float min2, float max2) {
  float perc = (value - min1) / (max1 - min1);
  return perc * (max2 - min2) + min2;
}
float logisticFn(float x, float x0, float k, float L, float m) {
  return L / (1.0 + pow(2.71828, -k * (m * x - x0)));
}
vec3 FresnelSchlick(float hDotN, vec3 F0) {
  return F0 + (1.0 - F0) * pow(1.0 - hDotN, 5.0);
}
vec3 FresnelSchlickRoughness(float cosTheta, vec3 F0, float roughness) {
  return F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}
float NormalDistribution(vec3 n, vec3 h, float roughness) {
  float a2 = roughness * roughness;
  float nDotH = max(dot(n, h), 0.0);
  float denom = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / (PI * denom * denom);
}
float GeometrySchlick(float nDotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return nDotV / (nDotV * (1.0 - k) + k);
}
float GeometrySmith(vec3 n, float nDotV, vec3 l, float roughness) {
  return GeometrySchlick(max(dot(n, l), 0.0), roughness) * GeometrySchlick(nDotV, roughness);
}
// texCUBEgrad(.., float3(scale/256, 0, 0), ..) with scale = exp2(lod)
vec3 envAt(vec3 dir, float lod) {
  return textureCubeLodEXT(environmentSampler, dir, max(lod + envLodBias, 0.0)).rgb;
}

vec3 PBR(vec3 albedo, float metallic, float roughness, vec3 n, float facingSpecular, float ao) {
  vec3 v = normalize(vViewDirection);
  vec3 reflection = reflect(-v, n);
  vec3 env_reflection = envAt(reflection, roughness * 10.0);
  vec3 env_irradiance = envAt(n, 5.0);
  vec2 envBRDFlookuptexture = texture2D(anisotropicSampler, vec2(dot(n, v), 1.0 - roughness)).rg;
  envBRDFlookuptexture.g *= 0.5;

  if (vDepth < 0.0) facingSpecular = facingSpecular * 0.05;
  vec3 F0 = mix(vec3(facingSpecular), albedo, metallic);
  vec3 l = sunDirection;
  vec3 h = normalize(v + l);
  float nDotL = max(dot(n, l), 0.0);
  float nDotV = abs(dot(n, v)) + 0.001;

  float shadow = sunShadow();
  vec3 sunLight = sunDiffuse * lightMultiplier * shadow;

  vec3 F = FresnelSchlick(max(dot(h, v), 0.0), F0);
  float NDF = NormalDistribution(n, h, roughness);
  float G = GeometrySmith(n, nDotV, l, roughness);
  vec3 numerator = PI * NDF * G * F;
  float denominator = 4.0 * nDotV * nDotL + 0.0001;
  vec3 reflected = numerator / denominator;
  vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
  vec3 refracted = kD * albedo;
  vec3 irradiance = sunLight * nDotL;
  vec3 color = (refracted + reflected) * irradiance;

  vec3 kS = FresnelSchlickRoughness(nDotV, F0, roughness);
  kD = (vec3(1.0) - kS) * (1.0 - metallic);
  vec3 shadowColor = (1.0 - (sunDiffuse * shadow * nDotL + sunAmbient)) * shadowFill;
  vec3 ambient = sunAmbient * lightMultiplier + shadowColor;
  float shadowCorrection = clamp((ambient.r + ambient.g + ambient.b) / 3.0, 0.0, 1.0);
  shadowCorrection = mix(shadowCorrection, 1.0, shadow * nDotL);
  env_irradiance *= shadowCorrection;
  env_reflection *= shadowCorrection;
  env_irradiance += ambient * 0.5;
  env_reflection += ambient * 0.15;
  vec3 diffuse = env_irradiance * albedo;
  vec3 specular = env_reflection * (kS * envBRDFlookuptexture.r + envBRDFlookuptexture.g);
  color += (kD * diffuse + specular) * ao;
  return color;
}
#endif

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
#elif defined(UNIT_PBR)
  vec3 normal = ComputeNormal(vTexcoord0.zw);
  vec4 specular = texture2D(specularSampler, vTexcoord0.xy);
  // teamColorFactor = 1: a finished unit
#if defined(UNIT_UEF)
  // PBR_UEF
  vec3 alb = albedo.rgb;
  float ao = 0.5 + logisticFn(length(alb) / sqrt(3.0), 0.1, 40.0, 0.5, 2.0);
  float teamcolor = min(pow(specular.a * 1.1, 0.6), 1.0);
  float metallic = max(1.0 - teamcolor * 2.2, 0.0);
  alb = mix(alb, alb * 1.9, metallic);
  alb = mix(alb, teamColor * 0.6, teamcolor);
  float planeCockpitMask = clamp((specular.r - 0.65) * 3.0, 0.0, 1.0);
  alb += planeCockpitMask;
  float roughness = specular.g * 0.6 + 0.35 + clamp(pow(specular.a * 3.7, 0.6), 0.0, 1.0) * 0.3;
  roughness += planeCockpitMask - specular.b * 3.0;
  roughness = clamp(1.0 - roughness, 0.0, 1.0);
  color = PBR(alb, metallic, roughness, normal, 0.04, ao);
  float emission = specular.b * 0.8;
  color = ApplyWaterColor(vDepth, vViewDirection, color, emission * alb);
#elif defined(UNIT_AEON) || defined(UNIT_AEON_CZAR)
#if defined(UNIT_AEON)
  // PBR_Aeon
  vec3 alb = albedo.rgb;
  float fullTeamColor = clamp(specular.a * 2.5, 0.0, 1.0);
  float metallic = specular.r < 0.4
    ? clamp(mapRange(specular.r, 0.2267, 0.3643, 0.0, 1.0), 0.0, 1.0)
    : min(max(mapRange(specular.r, 0.4129, 0.5384, 1.0, 0.0), 0.3), 1.0);
  metallic = clamp(metallic - fullTeamColor, 0.0, 1.0);
  float specG = specular.g < 0.45
    ? 0.022 * (exp(6.0 * specular.g) - 1.0) + 0.023 + specular.a * 0.2
    : 0.762 * specular.g - 0.014;
  float teamcolorBorder = clamp(mapRange(specular.a, 0.54, 0.6, 0.0, 1.0), 0.0, 1.0);
  float darkAreas = clamp(clamp(mapRange(specular.r, 0.3, 0.44, 1.0, 0.0), 0.0, 1.0) - length(alb), 0.0, 1.0);
  float roughness = mix(specG, 0.03, teamcolorBorder);
  roughness = clamp(roughness + darkAreas, 0.0, 1.0);
  alb *= (specular.r + 0.3) * 1.25;
  alb = pow(alb, vec3(1.0 - metallic * 0.95));
  alb = mix(alb, teamColor * specular.a * 0.4, fullTeamColor);
  float specularAmount = mix(0.08, 0.0, darkAreas);
  specularAmount = mix(specularAmount, 0.04, fullTeamColor);
  color = PBR(alb, metallic, roughness, normal, specularAmount, 1.0);
  vec3 emission = vec3(specular.b) + specular.a * teamColor * 0.5;
  color = ApplyWaterColor(vDepth, vViewDirection, color, emission);
#else
  // PBR_AeonCZARPS, without the secondary texture's scrolling glow
  vec3 alb = albedo.rgb;
  float metallic = clamp((specular.r - 0.02) * 4.0 - specular.a * 5.0, 0.0, 1.0);
  alb *= 1.0 + metallic;
  float x = alb.r;
  alb = (pow(x, 3.0) - 3.0 * pow(x, 2.0) + 3.0 * x) * alb;
  alb = mix(alb, teamColor * 0.8, specular.a);
  float specG = specular.g < 0.45
    ? 0.022 * (exp(6.0 * specular.g) - 1.0) + 0.023 + specular.a * 0.2
    : 0.762 * specular.g - 0.014;
  float teamcolorBorder = clamp(mapRange(specular.a, 0.54, 0.6, 0.0, 1.0), 0.0, 1.0);
  float darkAreas = specular.r < 0.18 ? clamp(0.7 - pow(specular.r, 0.6), 0.0, 1.0) : 0.0;
  float roughness = max(mix(specG, 0.03, teamcolorBorder), darkAreas);
  float specularAmount = mix(0.08, 0.0, darkAreas);
  specularAmount = mix(specularAmount, 0.04, clamp(specular.a * 3.0, 0.0, 1.0));
  color = PBR(alb, metallic, roughness, normal, specularAmount, 1.0);
  vec3 emission = (specular.b + pow(specular.a, 2.0) * 0.13) * alb;
  color = ApplyWaterColor(vDepth, vViewDirection, color, emission);
#endif
#elif defined(UNIT_INSECT)
  // PBR_Cybran
  vec3 alb = albedo.rgb;
  float metallic = clamp(specular.r + clamp(specular.g - 0.1, 0.0, 1.0) * 0.87 - specular.a * 2.2, 0.0, 1.0);
  float roughness = mix(0.8 * (1.0 - specular.g), mix(0.5, 0.25, specular.g), metallic);
  alb += specular.r * 0.1;
  alb = min(mix(alb, alb * 2.3, pow(metallic, 2.5)), vec3(0.9));
  alb = mix(alb, teamColor, specular.a);
  color = PBR(alb, metallic, roughness, normal, 0.04, 1.0);
  float emission = pow(max(specular.b - 0.04, 0.0), 0.5);
  color = ApplyWaterColor(vDepth, vViewDirection, color, emission * alb);
#else
  // PBR_Seraphim: the team mask is the ALBEDO's alpha, not SpecTeam's
  float NdotV = clamp(dot(normalize(vViewDirection), normal), 0.0, 1.0);
  NdotV = 2.0 * pow(NdotV, 6.0) - 2.0 * NdotV + 1.5;
  vec3 team = NdotV * teamColor;
  vec3 whiteness = clamp(albedo.rgb - vec3(0.4), 0.0, 1.0);
  vec3 alb = (albedo.bbg + vec3(0.4, 0.43, 0.47)) * 0.8;
  alb = mix(alb, team, albedo.a);
  float roughness = clamp((1.0 - pow(specular.g, 0.5) + 0.3) * 0.7, 0.0, 1.0);
  color = PBR(alb, 1.0, roughness, normal, 0.04, 1.0);
  color = mix(color, team * 0.5, albedo.a - 0.2);
  vec3 emission = vec3(clamp(specular.b - 0.1, 0.0, 1.0)) + team * albedo.a + whiteness * 1.5;
  float mask = clamp(clamp(specular.b * 2.0, 0.0, 1.0) - albedo.a, 0.0, 1.0);
  color = mix(color, vec3(specular.b * 2.0), mask);
  // emission * albedo: float3 * float4 in HLSL keeps the .rgb
  color = ApplyWaterColor(vDepth, vViewDirection, color, emission * alb);
#endif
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

/**
 * The environment cube's LOD offset for PBR(): texCUBEgrad's gradient of
 * exp2(lod)/256 is about exp2(lod) texels on a 512 cube face.
 */
export const envLodBias = (size) => (size > 0 ? Math.log2(size / 512) : 0);

/**
 * A stand-in for FAF's anisotropiclookup.dds when the install has none:
 * Karis' fit of the split-sum BRDF, laid out like the file — x is N·V,
 * row 0 is roughness 1 (the shader reads it at 1 - roughness).
 */
export function brdfFallback(size = 32) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const rough = 1 - (y + 0.5) / size;
    const r = [-rough + 1, -0.0275 * rough + 0.0425, -0.572 * rough + 1.04, 0.022 * rough - 0.04];
    for (let x = 0; x < size; x++) {
      const nv = (x + 0.5) / size;
      const a004 = Math.min(r[0] * r[0], Math.pow(2, -9.28 * nv)) * r[0] + r[1];
      const a = -1.04 * a004 + r[2], b = 1.04 * a004 + r[3];
      const i = (y * size + x) * 4;
      data[i] = Math.round(Math.min(1, Math.max(0, a)) * 255);
      data[i + 1] = Math.round(Math.min(1, Math.max(0, b)) * 255);
      data[i + 3] = 255;
    }
  }
  return { data, width: size, height: size };
}
