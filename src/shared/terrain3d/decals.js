/**
 * decals.js — the map's terrain decals in the 3D view, as effects/terrain.fx
 * draws them:
 *
 *   TDecalsNormals / TDecalsNormalsAlpha  (types 2 and 7)  DecalsNormalsPS
 *     blend the decal's normal, turned by the decal (TangentMatrix), into the
 *     red and green of the normal buffer, before frame.fx's BasisPS
 *   TDecals  (type 1)  DecalsPS — TDecalsXP for TTerrainXP maps: DecalAlbedoXP
 *     the decal's albedo lit with that normal, over the terrain's colour
 *
 * The game draws each decal as a patch of terrain and blends it in file
 * order. Here the terrain's fragment shader does it: a grid over the map
 * lists, per cell, the decals that touch it in file order, and the shader
 * walks that list. Same order, same blending, no extra geometry or passes,
 * and the refraction pass sees the decals too.
 *
 * Placement is the FAF map editor's (OzoneDecal.cs): the stored position is
 * the decal's corner, x runs along the turned x axis for scale.x, z along the
 * turned z axis for scale.z, and the texture lies on it as on the map, top
 * row first. Two values the engine supplies are taken as 1: DecalAlpha (it
 * fades decals at their LOD cutoff; here a decal past its cutoff distance is
 * left out) and the DecalMaskTexture. Water and glow decals are not drawn.
 */
import * as THREE from 'three';

export const DECAL_MAX = 64;      // decals one point of the map can show
const GRID = 128;                 // cells across the longer side
const PARAM_ROW = 1024;           // decals per row of the parameter texture
const INDEX_WIDTH = 4096;

function floatTexture(data, width, height) {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The grid, the parameters and the texture array for 'terrain-preview-load'
 * .decals, or null when the map has none the view draws.
 * @returns {{ uniforms, textures: THREE.Texture[], counts: { normal, albedo } } | null}
 */
export function buildDecals(decals, [w, h]) {
  const list = decals?.list || [];
  if (!list.length || !decals.array) return null;
  const n = list.length;
  const rows = Math.ceil(n / PARAM_ROW);
  const params = new Float32Array(PARAM_ROW * 3 * rows * 4);
  const cellSize = Math.max(w, h) / GRID;
  const gx = Math.max(1, Math.ceil(w / cellSize)), gz = Math.max(1, Math.ceil(h / cellSize));
  const normalCells = Array.from({ length: gx * gz }, () => []);
  const albedoCells = Array.from({ length: gx * gz }, () => []);
  const counts = { normal: 0, albedo: 0 };

  list.forEach((d, i) => {
    const [px, py, pz] = d.position;
    const c = Math.cos(d.rotation), s = Math.sin(d.rotation);
    const [sx, sz] = d.scale;
    if (!(sx > 0) || !(sz > 0)) return;
    // u runs along (c, s), v along (-s, c), in FA x/z
    const corners = [[0, 0], [sx * c, sx * s], [-sz * s, sz * c], [sx * c - sz * s, sx * s + sz * c]];
    const xs = corners.map((k) => px + k[0]), zs = corners.map((k) => pz + k[1]);
    const o = ((Math.floor(i / PARAM_ROW) * PARAM_ROW * 3) + (i % PARAM_ROW) * 3) * 4;
    params.set([px, pz, c, s, 1 / sx, 1 / sz, d.tex, d.spec ?? -1,
      px + (sx * c - sz * s) / 2, py, pz + (sx * s + sz * c) / 2, d.cutoff > 0 ? d.cutoff : 1e9], o);
    const x0 = Math.max(0, Math.floor(Math.min(...xs) / cellSize)), x1 = Math.min(gx - 1, Math.floor(Math.max(...xs) / cellSize));
    const z0 = Math.max(0, Math.floor(Math.min(...zs) / cellSize)), z1 = Math.min(gz - 1, Math.floor(Math.max(...zs) / cellSize));
    if (x0 > x1 || z0 > z1) return;
    const cells = d.kind === 'albedo' ? albedoCells : normalCells;
    counts[d.kind === 'albedo' ? 'albedo' : 'normal']++;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * gx + x].push(i);
  });

  // per cell: where its normal and albedo lists start and how long they are;
  // past DECAL_MAX a cell keeps its last ones, which the game draws on top
  const cellData = new Float32Array(gx * gz * 4);
  const index = [];
  for (let k = 0; k < gx * gz; k++) {
    const nList = normalCells[k].slice(-DECAL_MAX), aList = albedoCells[k].slice(-DECAL_MAX);
    cellData.set([index.length, nList.length, index.length + nList.length, aList.length], k * 4);
    index.push(...nList, ...aList);
  }
  const indexRows = Math.max(1, Math.ceil(index.length / INDEX_WIDTH));
  const indexData = new Float32Array(INDEX_WIDTH * indexRows * 4);
  index.forEach((v, k) => { indexData[k * 4] = v; });

  const { size, layers, data } = decals.array;
  const array = new THREE.DataArrayTexture(new Uint8Array(data), size, size, layers);
  array.format = THREE.RGBAFormat;
  array.type = THREE.UnsignedByteType;
  array.colorSpace = THREE.NoColorSpace;
  array.flipY = false;
  array.wrapS = array.wrapT = THREE.ClampToEdgeWrapping;   // the game's decal samplers clamp
  array.minFilter = THREE.LinearMipmapLinearFilter;
  array.magFilter = THREE.LinearFilter;
  array.generateMipmaps = true;
  array.needsUpdate = true;

  const paramTex = floatTexture(params, PARAM_ROW * 3, rows);
  const cellTex = floatTexture(cellData, gx, gz);
  const indexTex = floatTexture(indexData, INDEX_WIDTH, indexRows);
  return {
    counts,
    textures: [array, paramTex, cellTex, indexTex],
    uniforms: {
      DecalArray: { value: array },
      DecalParams: { value: paramTex },
      DecalCells: { value: cellTex },
      DecalIndex: { value: indexTex },
      DecalGrid: { value: new THREE.Vector2(gx, gz) },
      DecalCellSize: { value: cellSize },
      DecalsOn: { value: true },
    },
  };
}

/** The shader side; compiled only with DECALS defined (and DECALS_XP for TTerrainXP). */
export const DECALS_GLSL = /* glsl */ `
#ifdef DECALS
uniform sampler2DArray DecalArray;
uniform sampler2D DecalParams;   // three texels a decal
uniform sampler2D DecalCells;    // normal list start, count, albedo list start, count
uniform sampler2D DecalIndex;    // decal numbers, file order within a cell
uniform vec2 DecalGrid;
uniform float DecalCellSize;
uniform bool DecalsOn;

struct Decal { vec2 pivot; vec2 rot; vec2 invScale; float tex; float spec; vec3 center; float cutoff; };

Decal decalAt(int i) {
  ivec2 b = ivec2((i % ${PARAM_ROW}) * 3, i / ${PARAM_ROW});
  vec4 a = texelFetch(DecalParams, b, 0);
  vec4 c = texelFetch(DecalParams, b + ivec2(1, 0), 0);
  vec4 d = texelFetch(DecalParams, b + ivec2(2, 0), 0);
  return Decal(a.xy, a.zw, c.xy, c.z, c.w, d.xyz, d.w);
}

int decalNumber(int k) { return int(texelFetch(DecalIndex, ivec2(k % ${INDEX_WIDTH}, k / ${INDEX_WIDTH}), 0).r); }

vec4 decalCell() {
  ivec2 c = clamp(ivec2(floor(vFa.xz / DecalCellSize)), ivec2(0), ivec2(DecalGrid) - 1);
  return texelFetch(DecalCells, c, 0);
}

// DecalMatrix: map x/z to the decal's 0..1, turned by its rotation about y
vec2 decalMap(Decal D, vec2 d) {
  return vec2(D.rot.x * d.x + D.rot.y * d.y, D.rot.x * d.y - D.rot.y * d.x) * D.invScale;
}

bool decalHere(Decal D, out vec2 uv) {
  uv = decalMap(D, vFa.xz - D.pivot);
  return uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0 && distance(CameraPosition, D.center) <= D.cutoff;
}

// DecalsNormalsPS, blended into the normal buffer's red and green
vec2 normalDecals(vec2 tangent) {
  if (!DecalsOn) return tangent;
  vec4 cell = decalCell();
  vec2 dx = dFdx(vFa.xz), dy = dFdy(vFa.xz);
  for (int k = 0; k < ${DECAL_MAX}; k++) {
    if (k >= int(cell.y)) break;
    Decal D = decalAt(decalNumber(int(cell.x) + k));
    vec2 uv;
    if (!decalHere(D, uv)) continue;
    vec4 raw = textureGrad(DecalArray, vec3(uv, D.tex), decalMap(D, dx), decalMap(D, dy));
    vec3 n;
    n.xz = raw.ag * 2.0 - 1.0;
    n.y = sqrt(max(1.0 - dot(n.xz, n.xz), 0.0));
    // TangentMatrix: from the decal's frame into the world's
    n = normalize(vec3(n.x * D.rot.x - n.z * D.rot.y, n.y, n.x * D.rot.y + n.z * D.rot.x));
    // the blend mask is in the red channel
    tangent = mix(tangent, n.xz, saturate(raw.r));
  }
  return tangent;
}

// DecalsPS (DecalAlbedoXP on TTerrainXP), over the terrain's colour
vec3 albedoDecals(vec3 color, vec3 normal) {
  if (!DecalsOn) return color;
  vec4 cell = decalCell();
  vec2 dx = dFdx(vFa.xz), dy = dFdy(vFa.xz);
  float waterDepth = texture(UtilitySamplerC, vFa.xz * TerrainScale).g;
  for (int k = 0; k < ${DECAL_MAX}; k++) {
    if (k >= int(cell.w)) break;
    Decal D = decalAt(decalNumber(int(cell.z) + k));
    vec2 uv;
    if (!decalHere(D, uv)) continue;
    vec2 gx = decalMap(D, dx), gy = decalMap(D, dy);
    vec4 albedo = textureGrad(DecalArray, vec3(uv, D.tex), gx, gy);
    vec4 spec = D.spec >= 0.0 ? textureGrad(DecalArray, vec3(uv, D.spec), gx, gy) : vec4(0.0);
    vec3 lit;
#ifdef DECALS_XP
    vec3 r = reflect(viewDir(), normal);
    vec3 specular = pow(saturate(dot(r, SunDirection)), 80.0) * spec.a * SpecularColor.a * SpecularColor.rgb;
    float dotSunNormal = dot(SunDirection, normal);
    vec3 light = SunColor * saturate(dotSunNormal) * sunShadow() + SunAmbience;
    light = LightingMultiplier * light + ShadowFillColor * (1.0 - light);
    lit = light * (albedo.rgb + specular);
    vec4 water = texture(WaterRampSampler, vec2(waterDepth, 0.5));
    lit = mix(lit, water.rgb, water.a);
#else
    if (AlbedoTile[UPPER] < 1.0) {   // ShaderUsesPbrRendering
      lit = PBR(albedo.rgb, normal, 0.9 * (1.0 - spec.r), waterDepth);
      lit = ApplyWaterColor(-1.0 * viewDir(), vFa.y, waterDepth, lit);
    } else {
      lit = CalculateLighting(normal, vec3(vFa.x, vFa.z, vFa.y), albedo.rgb, spec.r, waterDepth).rgb;
    }
#endif
    color = mix(color, lit, saturate(albedo.a));
  }
  return color;
}
#endif
`;
