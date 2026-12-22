'use strict';
/**
 * domain/game-shaders.js — the game shaders the 3D views are ported from.
 *
 * Forged Alliance compiles its HLSL effects at every start from plain text in
 * the gamedata (FAF: effects.nx2). The toolkit's 3D views run hand-written
 * GLSL ports of them, and each port is pinned to the exact source it was made
 * from: the SHA-256 of that .fx file, line endings normalised to LF (the form
 * git stores and FAF ships).
 *
 * When FAF ships a different file, the port no longer matches the game. The
 * check says so in the view instead of guessing; the port itself only changes
 * with a toolkit release. Shader code is never loaded from the network.
 *
 * Bump an entry only together with the GLSL it describes.
 */

const crypto = require('crypto');

const SHADER_PORTS = {
  'water2.fx': {
    sha256: '7262435ea3106c7031e659559f1715f1893eb993e8d793d70ae26cbc7315c2df',
    source: 'FAForever/fa develop 5db76627a (2026-12-21), file last changed in afa3c44a5',
    ported: 'WaterVS, HighFidelityPS, calculateSunReflection',
  },
  'terrain.fx': {
    sha256: '44f7df1022ba8a0fbf18b49a2b7447a1a097c5787cf60e86b5ae401c3400fc07',
    // develop's terrain.fx is 047fccefa96e8a04…; the port also covers the
    // Terrain4xx shaders of the open pull request, so it is pinned to that.
    source: 'FAForever/fa pull request #7344 dec3cc530 (Terrain400/401/402, 400T-402T; triplanar 2xxT; 301)',
    alsoMatches: ['047fccefa96e8a049829ef999dda2048aa193119adc409d7676426b24c99d2b5'],
    ported: 'TTerrain, TTerrainXP, Terrain200-252, 200T-252T, 400-402, 400T-402T, 301 (Normals + Albedo PS), ' +
      'PBR, ApplyWaterColor, CalculateLighting',
  },
  'frame.fx': {
    sha256: '7e5f74b49498ba938cc726c112d5d0c87ea1ddb8c225e42a2138623a38358387',
    source: 'FAForever/fa develop 5db76627a (2026-12-21), file last changed in 01c2c0cfa',
    ported: 'BasisPS (the terrain normal composition)',
  },
  'sky.fx': {
    sha256: '0fc41df2c343b9bd3ff2dff515c8500e00883af79621b70ad270f399fbac935a',
    source: 'FAForever/fa 037b3e649 (2026-07-29), file last changed in a416588b3',
    ported: 'Atmosphere, Decal (albedo pass), Cirrus (src/shared/terrain3d/sky.js)',
  },
  'mesh.fx': {
    sha256: 'd9739a0941b4511fd186048076fff7369c3cd91d3d23c717b6547f7d6ddf8e54',
    source: 'FAForever/fa develop 5db76627a (2026-12-21), file last changed in 6d961481b',
    ported: 'NormalMappedAlpha(NoShadow), NormalMappedGlow, VertexNormal, Clutter (props, src/shared/scene3d/mesh.glsl.js)',
  },
};

function hashShaderText(text) {
  return crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n')).digest('hex');
}

/**
 * @param {string} file          e.g. 'water2.fx'
 * @param {string|null} text     the installed file, or null when none was found
 * @returns {{ file, ported, installed, state: 'match'|'compatible'|'differs'|'missing', source }}
 *   compatible: the installed file is one the port is known to agree with
 *   (terrain.fx of develop, which the pull request only adds techniques to)
 */
function compareShader(file, text) {
  const port = SHADER_PORTS[file];
  if (!port) return { file, state: 'unknown' };
  if (text == null) return { file, ported: port.sha256, installed: null, state: 'missing', source: port.source };
  const installed = hashShaderText(text);
  let state = 'differs';
  if (installed === port.sha256) state = 'match';
  else if ((port.alsoMatches || []).includes(installed)) state = 'compatible';
  return { file, ported: port.sha256, installed, state, source: port.source };
}

module.exports = { SHADER_PORTS, hashShaderText, compareShader };
