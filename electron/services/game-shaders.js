'use strict';
/**
 * services/game-shaders.js — what the 3D views need from the game to draw like it.
 *
 *   INVOKE 'game-shaders-check'  ()                     → [{ file, state, ported, installed, source }]
 *   INVOKE 'water-preview-load'  { mapFolder, mapName } → { success, water, lighting, cube, ramp, shaders }
 *                                (no mapFolder: water2.fx's defaults, the stock sky cube and ramp)
 *   INVOKE 'game-texture-rgba'   { gamePath, mapName }  → { success, width, height, data }
 *
 * The shader check reads the .fx files FAF ships (gamedata/effects.nx2) and
 * compares them with the ones the GLSL ports were made from (domain/game-shaders.js).
 * Without a FAF install it falls back to the Steam install's effects.scd,
 * which is the vanilla shader and therefore reports a difference.
 */

const fs   = require('fs');
const path = require('path');
const { ipcMain } = require('electron');
const { log } = require('../infra/logger');
const { openArchive } = require('../infra/archives');
const { withPathGuard: guardBase } = require('../infra/security');
const { readSettings } = require('./settings');
const { resolveGameFile } = require('./gamefiles');
const { decodeDDSToRGBA, decodeDDSCube } = require('../domain/dds-decode');
const { SHADER_PORTS, compareShader } = require('../domain/game-shaders');
const scmapUtils = require('../infra/scmap-files');

const guard = (extract, handler) => guardBase(extract, handler, readSettings, log);

/** Without a map: the engine's stock textures; the values are water2.fx's own (renderer side). */
const NO_MAP_WATER = {
  texPathCubeMap: '/textures/environment/DefaultSkyCube.dds',
  texPathWaterRamp: '/textures/engine/waterramp.dds',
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

async function loadTexture(gamePath, settings, mapName) {
  if (!isGamePath(gamePath)) return null;
  return resolveGameFile(gamePath, settings, mapName, { prefer: ['textures.', 'env.'] });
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
      const img = decodeDDSToRGBA(buf);
      if (!img) return { success: false, error: `not a readable DDS: ${gamePath}` };
      return { success: true, width: img.width, height: img.height, data: img.data };
    } catch (e) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('water-preview-load', guard(
    ({ mapFolder }) => [mapFolder],
    async (_event, { mapFolder, mapName = null } = {}) => {
      try {
        const settings = readSettings();
        let scmap = null, water = NO_MAP_WATER, lighting = null, lowerPath = null, lowerScale = 0;
        if (mapFolder) {
          scmap = fs.readdirSync(mapFolder).find((f) => f.toLowerCase().endsWith('.scmap'));
          if (!scmap) return { success: false, error: `No .scmap in ${mapFolder}` };
          const data = scmapUtils.readDatastream(fs.readFileSync(path.join(mapFolder, scmap)));
          water = data.waterSettings;
          lighting = data.lightingSettings;
          lowerPath = data.textures?.[0]?.path || null;
          lowerScale = data.textures?.[0]?.scale || 0;
        }

        let cube = null;
        const cubeBuf = await loadTexture(water.texPathCubeMap, settings, mapName);
        if (cubeBuf) cube = decodeDDSCube(cubeBuf);
        let ramp = null;
        const rampBuf = await loadTexture(water.texPathWaterRamp, settings, mapName);
        if (rampBuf) ramp = decodeDDSToRGBA(rampBuf);

        // The sea floor's texture: the map's lowest stratum (LowerAlbedo).
        let lowerAlbedo = null;
        const lowerBuf = lowerPath && lowerScale > 0 ? await loadTexture(lowerPath, settings, mapName) : null;
        const lowerImg = lowerBuf && decodeDDSToRGBA(lowerBuf);
        if (lowerImg) lowerAlbedo = { width: lowerImg.width, height: lowerImg.height, data: lowerImg.data, scale: lowerScale, path: lowerPath };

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
