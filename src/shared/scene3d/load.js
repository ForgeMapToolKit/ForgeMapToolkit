import { electronAPI } from '../../ipc';
/**
 * load.js — turning a blueprint into something the scene can hold.
 *
 * Pure functions over IPC; no React, no three. The tab calls `loadAsset()` and
 * gets back everything `Scene3D`'s `setMesh` wants, plus the numbers the readout
 * shows.
 *
 * Three channels are involved and none of them is new work per asset:
 *   viewer3d-resolve-blueprint  bp → UniformScale + per-LOD asset paths
 *   viewer3d-load-mesh          .scm → vertex/index arrays
 *   node-editor-load-texture    .dds → RGBA  (general-purpose despite the name)
 */

const ipc = () => electronAPI();

/**
 * Does this shader treat the albedo's alpha as a cutout mask?
 *
 * FA puts two unrelated things in that channel and the shader name is what
 * decides which. Measured across the vanilla prop set:
 *
 *   Unit / Aeon / Seraphim        team-colour mask — Aeon_Bus is 100% below
 *                                 alpha 16. Cutting on it erases the mesh.
 *   TMeshAlpha / *Clutter /       genuine cutout — ferns, branches, grass sit
 *   *NormalMappedAlpha / TreeFull between 55% and 87% transparent.
 *   VertexNormal / NormalMapped-  fully opaque alpha; the test is harmless
 *   Terrain / TMeshNoNormals      either way, so it stays off.
 *
 * Statistics alone cannot separate these — a dead tree reads 87/7 transparent
 * to opaque and a Seraphim car 83/11 — so the name is the signal and the
 * texture is only consulted when there is no blueprint at all.
 */
export function shaderCutsAlpha(shaderName) {
  return /alpha|clutter|tree/i.test(String(shaderName || ''));
}

function toBase64(bytes) {
  let s = '';
  // Chunked — spreading a multi-megabyte array into String.fromCharCode blows
  // the argument limit.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** Read a dropped File as base64, which is what both loaders accept. */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload  = () => resolve(toBase64(new Uint8Array(r.result)));
    r.onerror = reject;
    r.readAsArrayBuffer(file);
  });
}

// One load per mesh, however many blueprints name it: a map's emitter props all
// point at the same marker mesh, which was read some 650 times for one view.
// The game's own meshes are kept, oldest first out; one of the map's own files
// is shared only while it loads, as a generator may be about to replace it.
const meshCache = new Map();   // key → Promise
const MESH_CACHE_MAX = 200;

function loadMesh(args) {
  if (args.meshBytes) return readMesh(args);
  const key = `${args.mapName || ''}|${String(args.meshPath).toLowerCase()}`;
  if (meshCache.has(key)) return meshCache.get(key);
  const p = readMesh(args);
  meshCache.set(key, p);
  if (meshCache.size > MESH_CACHE_MAX) meshCache.delete(meshCache.keys().next().value);
  const drop = () => { if (meshCache.get(key) === p) meshCache.delete(key); };
  p.then((mesh) => { if (!mesh.stock) drop(); }, drop);
  return p;
}

async function readMesh(args) {
  const res = await ipc().invoke('viewer3d-load-mesh', args);
  if (!res?.success) throw new Error(res?.error || 'mesh load failed');
  return res;
}

/**
 * The largest texture a 3D view asks for. A prop's albedo can be 4096²
 * (FMT-made maps share one across a dozen rocks); the views never show it
 * larger than this on screen, and the DDS's own mip level of this size is
 * what the game samples at that distance anyway.
 */
export const VIEW_TEXTURE_PX = 1024;
// Settings → Performance → 3D Texture Size; the app sets it when settings load.
let viewTexturePx = VIEW_TEXTURE_PX;
export const setViewTexturePx = (px) => {
  const n = Number(px);
  viewTexturePx = [512, 1024, 2048, 4096].includes(n) ? n : VIEW_TEXTURE_PX;
};
export const getViewTexturePx = () => viewTexturePx;

// One decode per texture, however many blueprints name it: path → Promise.
// Bounded, oldest first out, so a long session does not keep every map's.
const textureCache = new Map();
const TEXTURE_CACHE_MAX = 48;

/** Returns null rather than throwing — a missing albedo is a grey mesh, not a failure. */
async function loadTexture(args) {
  const cacheable = !args.textureBytes && args.texturePath;
  const key = cacheable ? `${args.mapName || ''}|${String(args.texturePath).toLowerCase()}|${args.maxSize || 0}` : null;
  if (key && textureCache.has(key)) return textureCache.get(key);
  const p = (async () => {
    try {
      const res = await ipc().invoke('node-editor-load-texture', args);
      if (!res?.success) return null;
      return {
        data: res.rgba, width: res.width, height: res.height,
        sourceWidth: res.sourceWidth || res.width, sourceHeight: res.sourceHeight || res.height,
      };
    } catch { return null; }
  })();
  if (key) {
    textureCache.set(key, p);
    if (textureCache.size > TEXTURE_CACHE_MAX) textureCache.delete(textureCache.keys().next().value);
  }
  return p;
}

/**
 * Load a prop or unit from its blueprint.
 *
 * @param {string} bpPath  in-game path to a `_prop.bp` / `_unit.bp`
 * @param {{prefer?: string[], mapName?: string, lod?: number, maxTexture?: number}} opts
 *   maxTexture: the largest texture side to decode (0 = the file's own)
 * @returns {Promise<{mesh, texture, scale, blueprint, lod}>}
 */
export async function loadAsset(bpPath, { prefer = [], mapName = null, lod = 0, maxTexture = viewTexturePx } = {}) {
  const bp = await ipc().invoke('viewer3d-resolve-blueprint', { bpPath, mapName, prefer });
  if (!bp?.success) throw new Error(bp?.error || 'blueprint not found');

  const entry = bp.lods[lod] || bp.lods[0];
  if (!entry) throw new Error('blueprint declares no LODs');

  const mesh = await loadMesh({ meshPath: entry.meshPath, mapName, prefer });

  // Declared name first, then the engine's naming convention — units name
  // their LOD0 albedo nowhere and expect it to be found by that convention.
  let texture = null;
  let albedoPath = null;
  for (const candidate of entry.albedoCandidates || []) {
    texture = await loadTexture({ texturePath: candidate, mapName, maxSize: maxTexture });
    if (texture) { albedoPath = candidate; break; }
  }

  // The game shaders also read the normal map and the specular/team map: the
  // declared ones, else the engine's names beside the albedo.
  const sibling = (suffix) => (albedoPath && /_albedo\.dds$/i.test(albedoPath)
    ? albedoPath.replace(/_albedo\.dds$/i, suffix) : null);
  const firstTexture = async (paths) => {
    for (const p of paths.filter(Boolean)) {
      const t = await loadTexture({ texturePath: p, mapName, maxSize: maxTexture });
      if (t) return t;
    }
    return null;
  };
  const normalTexture = await firstTexture([entry.normalPath, sibling('_NormalsTS.dds')]);
  const specTexture = await firstTexture([entry.specPath, sibling('_SpecTeam.dds')]);

  return {
    mesh,
    texture,
    normalTexture,
    specTexture,
    // A blueprint without UniformScale would render twenty times too big; the
    // engine defaults it to 1 in that case, and the readout flags it.
    scale: bp.uniformScale ?? 1,
    alphaCutout: shaderCutsAlpha(entry.shaderName),
    blueprint: {
      name: bp.name,
      uniformScale: bp.uniformScale,
      declaredSize: bp.declaredSize,
      shaderName: entry.shaderName,
      lodCount: bp.lods.length,
      albedoPath,
      meshPath: entry.meshPath,
    },
    lod,
  };
}

/**
 * Load a loose `.scm` (+ optional `.dds`) dropped onto the tab.
 *
 * There is no blueprint here, so there is no UniformScale either — the caller
 * supplies one. That is not a detail the UI can hide: an unscaled prop mesh is
 * roughly twenty times its in-game size.
 */
export async function loadLooseMesh(scmFile, ddsFile, scale) {
  const mesh = await loadMesh({ meshBytes: await fileToBase64(scmFile) });
  const texture = ddsFile
    ? await loadTexture({ texturePath: ddsFile.name, textureBytes: await fileToBase64(ddsFile) })
    : null;
  return {
    mesh,
    texture,
    scale,
    // No shader name to go on — the engine falls back to reading the texture.
    alphaCutout: null,
    blueprint: {
      name: scmFile.name.replace(/\.scm$/i, ''),
      uniformScale: null,
      declaredSize: { x: null, y: null, z: null },
      shaderName: null,
      lodCount: 1,
      albedoPath: ddsFile ? ddsFile.name : null,
      meshPath: scmFile.name,
    },
    lod: 0,
  };
}
