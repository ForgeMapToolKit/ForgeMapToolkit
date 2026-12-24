'use strict';
/**
 * services/game-shaders.js — what the 3D views need from the game to draw like it.
 *
 *   INVOKE 'game-shaders-check'  ()                     → [{ file, state, ported, installed, source }]
 *   INVOKE 'water-preview-load'  { mapFolder, mapName } → { success, water, lighting, cube, ramp, shaders }
 *                                (no mapFolder: water2.fx's defaults, the stock sky cube and ramp)
 *   INVOKE 'game-texture-rgba'   { gamePath, mapName }  → { success, width, height, data }
 *   INVOKE 'mesh-environment-load' { mapFolder, mapName } → { success, scmap, lighting, cube, water, ramp }
 *                                (no mapFolder: Seton's Clutch's sun and environment cube)
 *   INVOKE 'terrain-preview-load' { mapFolder, mapName } → { success, scmap, technique, size, heightmap,
 *                                albedo, normal, tiles, masks, waterMap, lighting, water, cube, ramp, sky, shaders }
 *
 * The shader check reads the .fx files FAF ships (gamedata/effects.nx2) and
 * compares them with the ones the GLSL ports were made from (domain/game-shaders.js).
 * Without a FAF install it falls back to the Steam install's effects.scd,
 * which is the vanilla shader and therefore reports a difference.
 */

const fs   = require('fs');
const { remapDecal } = require('../domain/scmap-decals');
const { pickScmap } = require('../domain/map-files');
const path = require('path');
const { ipcMain } = require('electron');
const { log } = require('../infra/logger');
const { openArchive } = require('../infra/archives');
const { withPathGuard: guardBase } = require('../infra/security');
const { readSettings } = require('./settings');
const { resolveGameFile } = require('./gamefiles');
const { decode } = require('../infra/decode-pool');
const { SHADER_PORTS, compareShader } = require('../domain/game-shaders');
const terrainPreview = require('../domain/terrain-preview');
const scmapUtils = require('../infra/scmap-files');
const { parseSaveLua, extractMarkers, extractPlayable } = require('./symmetry');

const guard = (extract, handler) => guardBase(extract, handler, readSettings, log);

/** The BRDF lookup FAF's unit shaders read (mesh.fx anisotropicSampler). */
const BRDF_LOOKUP = '/textures/engine/anisotropiclookup.dds';

/** Without a map: the engine's stock textures; the values are water2.fx's own (renderer side). */
const NO_MAP_WATER = {
  texPathCubeMap: '/textures/environment/DefaultSkyCube.dds',
  texPathWaterRamp: '/textures/engine/waterramp.dds',
};

/** Without a map the props are lit like on Seton's Clutch (SCMP_009), a stock map. */
const STOCK_ENVIRONMENT = {
  lighting: {
    lightingMultiplier: 1.54,
    sunDirection: [-0.687303, 0.559193, -0.463592],
    sunAmbience: [0, 0, 0],
    sunColor: [1.38, 1.29, 1.14],
    shadowFillColor: [0.54, 0.54, 0.7],
  },
  cube: '/textures/environment/envcube_evergreen01a.dds',
};

/** effects archives to read the shaders from, FAF first. */
function effectsArchives(settings) {
  const out = [];
  if (settings.fafPath) {
    for (const name of ['effects.nx2', 'effects.nx5']) {
      const p = path.join(settings.fafPath, 'gamedata', name);
      if (fs.existsSync(p)) out.push(p);
    }
  }
  if (settings.faInstallPath) {
    const root = fs.existsSync(path.join(settings.faInstallPath, 'gamedata'))
      ? path.join(settings.faInstallPath, 'gamedata') : settings.faInstallPath;
    const p = path.join(root, 'effects.scd');
    if (fs.existsSync(p)) out.push(p);
  }
  return out;
}

async function checkShaders(files = Object.keys(SHADER_PORTS)) {
  const settings = readSettings();
  const archives = effectsArchives(settings);
  const results = [];
  for (const file of files) {
    let text = null, from = null;
    for (const archive of archives) {
      try {
        const zip = await openArchive(archive);
        const entry = zip.find(`effects/${file}`);
        if (entry) { text = (await zip.read(entry)).toString('utf8'); from = path.basename(archive); break; }
      } catch (e) {
        log.warn(`[game-shaders] unreadable ${path.basename(archive)}: ${e.message}`);
      }
    }
    results.push({ ...compareShader(file, text), archive: from });
  }
  return results;
}

/** A game path only: '/textures/…'. Disk paths go through the path guard elsewhere. */
function isGamePath(p) {
  const s = String(p || '').replace(/\\/g, '/');
  return s.startsWith('/') && !s.startsWith('//') && !s.split('/').includes('..');
}

async function loadTexture(gamePath, settings, mapName, mapFolder = null) {
  if (!isGamePath(gamePath)) return null;
  // '/maps/<this folder>/…' is the map's own file: read it from the folder the
  // user opened, wherever that is (the guard has already checked it).
  if (mapFolder) {
    const m = /^\/maps\/([^/]+)\/(.+)$/i.exec(String(gamePath).replace(/\\/g, '/'));
    if (m && m[1].toLowerCase() === path.basename(mapFolder).toLowerCase()) {
      const local = path.join(mapFolder, ...m[2].split('/'));
      if (fs.existsSync(local)) return fs.readFileSync(local);
    }
  }
  return resolveGameFile(gamePath, settings, mapName, { prefer: ['textures.', 'env.'] });
}

/**
 * One stratum slot as RGBA, or null when it is empty or unreadable.
 * maxSize: decode from the first mip level that fits, for an image that is
 * shrunk to that size anyway (an 8192² map-wide albedo took 6 s in full).
 */
async function loadSlot(slot, settings, mapName, mapFolder, missing, maxSize = 0) {
  const [img] = await loadSlots([slot], settings, mapName, mapFolder, missing, maxSize);
  return img;
}

/** Several slots at once. A texture that more than one of them names is decoded once. */
async function loadSlots(slots, settings, mapName, mapFolder, missing, maxSize = 0) {
  const read = async (gamePath) => {
    const buf = await loadTexture(gamePath, settings, mapName, mapFolder).catch(() => null);
    return buf && decode('rgba', { bytes: buf, maxSize });
  };
  const byPath = new Map();
  const images = await Promise.all(slots.map((slot) => {
    if (!slot?.path) return null;
    const key = slot.path.toLowerCase();
    if (!byPath.has(key)) byPath.set(key, read(slot.path));
    return byPath.get(key);
  }));
  images.forEach((image, i) => { if (!image && slots[i]?.path) missing.push(slots[i].path); });
  return images;
}

/** The slots' images as one array texture's layers of size × size. */
async function packLayers(images, size, empty) {
  const fitted = new Map();
  const layers = await Promise.all(images.map((image) => {
    if (!image) return null;
    if (image.width === size && image.height === size) return image.data;
    if (!fitted.has(image)) {
      fitted.set(image, decode('fit', { bytes: image.data, width: image.width, height: image.height, size }));
    }
    return fitted.get(image);
  }));
  return terrainPreview.packLayers(layers, size, empty);
}

/** The texture under a game path, decoded by `task` ('rgba' or 'cube'), or null. */
async function loadImage(task, gamePath, settings, mapName, mapFolder) {
  const buf = gamePath ? await loadTexture(gamePath, settings, mapName, mapFolder).catch(() => null) : null;
  return buf ? decode(task, { bytes: buf }) : null;
}

const blobImage = async (blob) => (blob?.data?.length ? decode('rgba', { bytes: blob.data }) : null);
const img = (i) => i && { width: i.width, height: i.height, data: i.data };

// The map layers the 3D views share (MapView3D.jsx): the resource markers and
// start positions of _save.lua, and its playable area. A map without a
// _save.lua, or one that does not parse, simply has none.
function readSaveLayers(mapFolder) {
  try {
    const file = fs.readdirSync(mapFolder).find((f) => f.toLowerCase().endsWith('_save.lua'));
    if (!file) return { markers: [], playable: null };
    const parsed = parseSaveLua(fs.readFileSync(path.join(mapFolder, file), 'utf8'));
    const scenario = parsed.Scenario || parsed;
    const markers = [];
    for (const m of extractMarkers(scenario)) {
      const kind = m.type === 'Mass' ? 'mass' : m.type === 'Hydrocarbon' ? 'hydro' : /^ARMY_\d+$/i.test(m.name) ? 'spawn' : null;
      if (kind) markers.push({ kind, name: m.name, x: m.position[0], z: m.position[2] });
    }
    return { markers, playable: extractPlayable(scenario) };
  } catch (e) {
    log.warn(`[game-shaders] map layers of ${mapFolder}: ${e.message}`);
    return { markers: [], playable: null };
  }
}

// The decals the 3D view draws (src/shared/terrain3d/decals.js): albedo (1),
// normals (2) and normals with alpha (7); water and glow decals are not drawn.
// Every texture once, in one array at a common size.
const DECAL_KINDS = { 1: 'albedo', 2: 'normal', 7: 'normal' };
const DECAL_LAYER_CAP = 512;

async function loadDecals(list, settings, mapName, mapFolder, missing) {
  const paths = [], layerOf = new Map();
  const layer = (p) => {
    const key = String(p || '').trim().toLowerCase();
    if (!key) return -1;
    if (!layerOf.has(key)) { layerOf.set(key, paths.length); paths.push(String(p).trim()); }
    return layerOf.get(key);
  };
  const picked = [];
  for (const d of list || []) {
    const kind = DECAL_KINDS[d.type];
    if (!kind) continue;
    const tex = layer(d.textures?.[0]);
    if (tex < 0) continue;
    picked.push({
      kind, tex, spec: kind === 'albedo' ? layer(d.textures?.[1]) : -1,
      position: d.position, rotation: d.rotation?.[1] || 0, scale: [d.scale[0], d.scale[2]], cutoff: d.LODCutoff,
    });
  }
  if (!picked.length) return null;
  const images = await loadSlots(paths.map((p) => ({ path: p })), settings, mapName, mapFolder, missing, DECAL_LAYER_CAP);
  const found = picked.filter((d) => images[d.tex]).map((d) => (d.spec >= 0 && !images[d.spec] ? { ...d, spec: -1 } : d));
  if (!found.length) return null;
  const size = terrainPreview.layerSize(images, DECAL_LAYER_CAP);
  return { list: found, array: { size, layers: images.length, data: await packLayers(images, size, terrainPreview.EMPTY_ALBEDO) } };
}

/** Everything the terrain shaders read, from the .scmap and the textures it names. */
/** Lay a Biome Changer patch over the .scmap: { textures, normals: [{ index,
 *  path?, scale? }], water, lighting, skybox, decals: { remap } }, as biome.js would write them: a
 *  preview of the result without touching the file. */
function applyOverride(data, override) {
  const lay = (target, values) => {
    if (!target || !values || typeof values !== 'object') return target;
    const out = { ...target };
    for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined && k in target) out[k] = v;
    return out;
  };
  data.lightingSettings = lay(data.lightingSettings, override?.lighting);
  data.waterSettings = lay(data.waterSettings, override?.water);
  data.skyBox = lay(data.skyBox, override?.skybox);
  const remap = override?.decals?.remap;
  if (remap && typeof remap === 'object') {
    const paths = Object.fromEntries(Object.entries(remap).filter(([, to]) => typeof to === 'string'));
    data.decals = (data.decals || []).map((d) => remapDecal(d, paths));
  }
  for (const [key, list] of [['textures', override?.textures], ['normals', override?.normals]]) {
    for (const o of Array.isArray(list) ? list : []) {
      if (!Number.isInteger(o?.index) || !data[key]?.[o.index]) continue;
      const slot = { ...data[key][o.index] };
      if (typeof o.path === 'string') slot.path = o.path;
      if (Number.isFinite(o.scale)) slot.scale = o.scale;
      data[key][o.index] = slot;
    }
  }
}

async function loadTerrain(mapFolder, mapName, override = null) {
  const settings = readSettings();
  const scmap = pickScmap(fs.readdirSync(mapFolder), mapFolder);
  if (!scmap) return { success: false, error: `No .scmap in ${mapFolder}` };
  const data = scmapUtils.readDatastream(fs.readFileSync(path.join(mapFolder, scmap)));
  if (override) applyOverride(data, override);
  const [w, h] = data.size;
  const missing = [];

  // slot order: albedo 0 Lower, 1-8 Stratum0-7, 9 Upper; normal 0 Lower, 1-8 Stratum0-7
  const albedoSlots = Array.from({ length: 10 }, (_, i) => data.textures[i] || null);
  const normalSlots = Array.from({ length: 9 }, (_, i) => data.normals[i] || null);
  const albedoImgs = await loadSlots(albedoSlots, settings, mapName, mapFolder, missing, terrainPreview.LAYER_CAP);
  const normalImgs = await loadSlots(normalSlots, settings, mapName, mapFolder, missing, terrainPreview.LAYER_CAP);
  const albedoSize = terrainPreview.layerSize(albedoImgs);
  const normalSize = terrainPreview.layerSize(normalImgs);

  const [maskA, maskHigh, waterImg] = await Promise.all([data.textureMaskLow, data.textureMaskHigh, data.waterMap].map(blobImage));
  const maskB = maskHigh || maskA;   // pre-56: the engine uses the low mask twice

  const water = data.waterSettings;
  // The props' and units' environmentSampler is the map's own environment
  // cube (its <default> entry), not the water's; and their BRDF lookup.
  const envPath = (data.cubeMaps || []).find((c) => c.name === '<default>')?.path || data.cubeMaps?.[0]?.path || null;
  const [cube, ramp, envCube, brdf] = await Promise.all([
    loadImage('cube', water.texPathCubeMap, settings, mapName, mapFolder),
    loadImage('rgba', water.texPathWaterRamp, settings, mapName, mapFolder),
    loadImage('cube', envPath !== water.texPathCubeMap ? envPath : null, settings, mapName, mapFolder),
    loadImage('rgba', BRDF_LOOKUP, settings, mapName, mapFolder),
  ]);
  if (!cube) missing.push(water.texPathCubeMap);
  if (!ramp) missing.push(water.texPathWaterRamp);

  // the four wave normal maps the map names
  const waves = await loadSlots(water.waveTextures || [], settings, mapName, mapFolder, missing);

  // the sky (v60 maps): the dome's numbers, the planet atlas and the cirrus texture
  let sky = null;
  if (data.skyBox) {
    const sb = data.skyBox;
    const albedoImage = sb.albedo ? await loadSlot({ path: sb.albedo }, settings, mapName, mapFolder, missing) : null;
    const cirrusImage = sb.cirrusTexture ? await loadSlot({ path: sb.cirrusTexture }, settings, mapName, mapFolder, missing) : null;
    // the decals' glow, for the bloom; nothing to load when it adds nothing
    const glowImage = sb.glow && sb.decalGlowMultiplier > 0 ? await loadSlot({ path: sb.glow }, settings, mapName, mapFolder, missing) : null;
    sky = { ...sb, albedoImage: img(albedoImage), cirrusImage: img(cirrusImage), glowImage: img(glowImage) };
  }

  const decals = await loadDecals(data.decals, settings, mapName, mapFolder, missing);
  const save = readSaveLayers(mapFolder);

  const shaders = await checkShaders(['terrain.fx', 'frame.fx', 'water2.fx', 'sky.fx']);
  log.info(`[game-shaders] terrain preview for ${scmap}: ${w}x${h} ${data.shaderPath}, albedo ${albedoSize}, normal ${normalSize}, ` +
    `${decals ? decals.list.length : 0} decals, ${missing.length} missing, ` + shaders.map((s) => `${s.file} ${s.state}`).join(', '));
  return {
    success: true,
    scmap,
    technique: data.shaderPath,
    size: [w, h],
    heightmapScale: data.heightmapScale,
    heightmap: data.heightmap.data,
    albedo: { size: albedoSize, layers: 10, data: await packLayers(albedoImgs, albedoSize, terrainPreview.EMPTY_ALBEDO) },
    normal: { size: normalSize, layers: 9, data: await packLayers(normalImgs, normalSize, terrainPreview.EMPTY_NORMAL) },
    albedoTile: terrainPreview.tiles(albedoSlots, w),
    normalTile: terrainPreview.tiles(normalSlots, w),
    slots: { albedo: albedoSlots.map((s) => s?.path || ''), normal: normalSlots.map((s) => s?.path || '') },
    masks: [img(maskA), img(maskB)],
    waterMap: img(waterImg),
    lighting: data.lightingSettings,
    water,
    cube: cube && { size: cube.size, faces: cube.faces },
    envCube: envCube && { size: envCube.size, faces: envCube.faces },
    brdf: brdf && { width: brdf.width, height: brdf.height, data: brdf.data },
    ramp: ramp && { width: ramp.width, height: ramp.height, data: ramp.data },
    waves: waves.map(img),
    sky,
    props: mapProps(data.props),
    decals,
    markers: save.markers,
    playable: save.playable,
    missing,
    shaders,
  };
}

// The map's own props, as the 3D view places them: blueprint, position, the
// rotation matrix's three columns and the scale, exactly as the .scmap
// stores them. Rounded, because a large map carries tens of thousands.
function mapProps(props) {
  const r = (v) => Math.round(v * 1e4) / 1e4;
  const out = [];
  for (const p of props || []) {
    if (!p?.path) continue;
    const [x, y, z] = p.position;
    out.push({
      blueprint: p.path,
      x: r(x), y: r(y), z: r(z),
      rot: [...p.rotationX, ...p.rotationY, ...p.rotationZ].map(r),
      scale: p.scale.map(r),
    });
  }
  return out;
}

// The last terrain loaded. The renderer keeps the reply itself (about
// 150 MB for a 10 km map) and sends back the fingerprint it was given; while
// the files still match it, the answer is only { unchanged }, so a 2D/3D
// switch or another tab on the same map neither decodes nor copies anything.
// Here only the paths the fingerprint reads are kept. The fingerprint is the
// .scmap's, the _save.lua's and every map-local texture's size and time, plus
// the archives read, so a save from the editor, a marker the Adaptive Map
// Helper wrote or a repainted stratum loads afresh.
let lastTerrain = null;   // { folder, mapName, fp, paths }

function fingerprintPaths(result) {
  return {
    scmap: result.scmap,
    slots: { albedo: [...(result.slots?.albedo || [])], normal: [...(result.slots?.normal || [])] },
    water: {
      texPathCubeMap: result.water?.texPathCubeMap, texPathWaterRamp: result.water?.texPathWaterRamp,
      waveTextures: (result.water?.waveTextures || []).map((t) => ({ path: t?.path })),
    },
    sky: { albedo: result.sky?.albedo, cirrusTexture: result.sky?.cirrusTexture },
  };
}

function terrainFingerprint(mapFolder, result) {
  const stamp = (p) => { try { const st = fs.statSync(p); return `${st.size}:${st.mtimeMs}`; } catch { return '-'; } };
  const folder = path.basename(mapFolder).toLowerCase();
  const paths = [
    ...(result.slots?.albedo || []), ...(result.slots?.normal || []),
    result.water?.texPathCubeMap, result.water?.texPathWaterRamp,
    ...(result.water?.waveTextures || []).map((t) => t?.path),
    result.sky?.albedo, result.sky?.cirrusTexture,
  ];
  const local = paths.map((p) => /^\/maps\/([^/]+)\/(.+)$/i.exec(String(p || '').replace(/\\/g, '/')))
    .filter((m) => m && m[1].toLowerCase() === folder)
    .map((m) => stamp(path.join(mapFolder, ...m[2].split('/'))));
  let lua = [];
  try { lua = fs.readdirSync(mapFolder).filter((f) => /_(save|scenario)\.lua$/i.test(f)).sort().map((f) => stamp(path.join(mapFolder, f))); } catch { /* folder gone: the stamps differ */ }
  return [stamp(path.join(mapFolder, result.scmap)), ...lua, ...local, JSON.stringify(effectsArchives(readSettings()))].join('|');
}

async function loadTerrainCached(mapFolder, mapName, override = null, known = null) {
  // an overridden preview is a one-off: not cached, and the cache stays the file's
  if (override && Object.keys(override).length) return loadTerrain(mapFolder, mapName, override);
  const hit = lastTerrain;
  if (known && hit && hit.folder === mapFolder && hit.mapName === mapName && hit.fp === known
    && terrainFingerprint(mapFolder, hit.paths) === known) return { success: true, unchanged: true, fp: known };
  const result = await loadTerrain(mapFolder, mapName);
  lastTerrain = null;
  if (!result.success) return result;
  const paths = fingerprintPaths(result);
  const fp = terrainFingerprint(mapFolder, paths);
  lastTerrain = { folder: mapFolder, mapName, fp, paths };
  return { ...result, fp };
}

function register() {
  ipcMain.handle('game-shaders-check', async () => {
    try { return await checkShaders(); }
    catch (e) { log.error('[game-shaders] check failed:', e.message); return []; }
  });

  ipcMain.handle('game-texture-rgba', async (_event, { gamePath, mapName = null } = {}) => {
    try {
      const buf = await loadTexture(gamePath, readSettings(), mapName);
      if (!buf) return { success: false, error: `not found: ${gamePath}` };
      const img = await decode('rgba', { bytes: buf });
      if (!img) return { success: false, error: `not a readable DDS: ${gamePath}` };
      return { success: true, width: img.width, height: img.height, data: img.data };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('mesh-environment-load', guard(
    ({ mapFolder }) => (mapFolder ? [mapFolder] : []),
    async (_event, { mapFolder = null, mapName = null } = {}) => {
      try {
        const settings = readSettings();
        let scmap = null, lighting = STOCK_ENVIRONMENT.lighting, cubePath = STOCK_ENVIRONMENT.cube, water = null, rampPath = null;
        if (mapFolder) {
          scmap = pickScmap(fs.readdirSync(mapFolder), mapFolder);
          if (!scmap) return { success: false, error: `No .scmap in ${mapFolder}` };
          const data = scmapUtils.readDatastream(fs.readFileSync(path.join(mapFolder, scmap)));
          lighting = data.lightingSettings;
          cubePath = (data.cubeMaps || []).find((c) => c.name === '<default>')?.path || data.cubeMaps?.[0]?.path || cubePath;
          if (data.waterSettings?.waterPresent) {
            water = { elevation: data.waterSettings.elevation, abyss: data.waterSettings.elevationAbyss };
            rampPath = data.waterSettings.texPathWaterRamp;
          }
        }
        // FAF binds its BRDF response as anisotropicTexture (mesh.fx PBR());
        // vanilla's file of that name is the old insect ramp, so the FAF
        // archives must win here, which the resolver's order sees to.
        const [cube, ramp, brdf] = await Promise.all([
          loadImage('cube', cubePath, settings, mapName, mapFolder),
          loadImage('rgba', rampPath, settings, mapName, mapFolder),
          loadImage('rgba', BRDF_LOOKUP, settings, mapName, mapFolder),
        ]);
        const [shader] = await checkShaders(['mesh.fx']);
        return {
          success: true, scmap, lighting, water, shader,
          cubePath, cube: cube && { size: cube.size, faces: cube.faces },
          ramp: ramp && { width: ramp.width, height: ramp.height, data: ramp.data },
          brdf: brdf && { width: brdf.width, height: brdf.height, data: brdf.data },
        };
      } catch (e) {
        log.error('[game-shaders] mesh-environment-load failed:', e.message);
        return { success: false, error: e.message };
      }
    },
  ));

  ipcMain.handle('terrain-preview-load', guard(
    ({ mapFolder }) => [mapFolder],
    async (_event, { mapFolder, mapName = null, override = null, known = null } = {}) => {
      try { return await loadTerrainCached(mapFolder, mapName, override, known); }
      catch (e) {
        log.error('[game-shaders] terrain-preview-load failed:', e.message);
        return { success: false, error: e.message };
      }
    },
  ));

  ipcMain.handle('water-preview-load', guard(
    ({ mapFolder }) => [mapFolder],
    async (_event, { mapFolder, mapName = null } = {}) => {
      try {
        const settings = readSettings();
        let scmap = null, water = NO_MAP_WATER, lighting = null, lowerPath = null, lowerScale = 0;
        if (mapFolder) {
          scmap = pickScmap(fs.readdirSync(mapFolder), mapFolder);
          if (!scmap) return { success: false, error: `No .scmap in ${mapFolder}` };
          const data = scmapUtils.readDatastream(fs.readFileSync(path.join(mapFolder, scmap)));
          water = data.waterSettings;
          lighting = data.lightingSettings;
          // TerrainPS's lower stratum. Terrain 2xx, 301 and 4xx keep the map-wide
          // albedo in slot 0 (one image over the whole map, scale = map size):
          // tiled under an open sea it made a kaleidoscope of the map. Their
          // first tiled stratum is slot 1.
          const lower = /^Terrain(2\d\d|301|40\d)T?$/.test(String(data.shaderPath || '').trim()) ? 1 : 0;
          lowerPath = data.textures?.[lower]?.path || null;
          lowerScale = data.textures?.[lower]?.scale || 0;
        }

        // The sea floor's texture: the map's lowest stratum (LowerAlbedo).
        const [cube, ramp, lowerImg] = await Promise.all([
          loadImage('cube', water.texPathCubeMap, settings, mapName),
          loadImage('rgba', water.texPathWaterRamp, settings, mapName),
          loadImage('rgba', lowerScale > 0 ? lowerPath : null, settings, mapName),
        ]);
        const lowerAlbedo = lowerImg && { width: lowerImg.width, height: lowerImg.height, data: lowerImg.data, scale: lowerScale, path: lowerPath };

        const shaders = await checkShaders(['water2.fx', 'terrain.fx']);
        log.info(`[game-shaders] water preview for ${scmap || 'no map'}: cube ${cube ? cube.size : 'missing'}, ramp ${ramp ? ramp.width : 'missing'}, ` +
          shaders.map((s) => `${s.file} ${s.state}`).join(', '));
        return {
          success: true,
          scmap,
          water: scmap ? water : null, lighting,
          cube: cube && { size: cube.size, faces: cube.faces },
          ramp: ramp && { width: ramp.width, height: ramp.height, data: ramp.data },
          lowerAlbedo,
          missing: [!cube && water.texPathCubeMap, !ramp && water.texPathWaterRamp].filter(Boolean),
          shaders,
        };
      } catch (e) {
        log.error('[game-shaders] water-preview-load failed:', e.message);
        return { success: false, error: e.message };
      }
    },
  ));
}

module.exports = { register, checkShaders, _test: { isGamePath } };
