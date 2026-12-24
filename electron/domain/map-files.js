'use strict';

/**
 * The .scmap among a map folder's file names: the one named after the folder,
 * else the first. Some vault maps still carry the .scmap of the map they were
 * made from, and the game loads the one named after the folder. The renderer
 * picks the same way (findScmapEntry in src/shared/map-logic/mapGeometry.js).
 */
function pickScmap(names, mapFolder) {
  const files = names.filter((f) => f.toLowerCase().endsWith('.scmap'));
  const own = `${mapFolder.split(/[\\/]/).pop().replace(/\.v\d{4}$/i, '')}.scmap`.toLowerCase();
  return files.find((f) => f.toLowerCase() === own) || files[0] || null;
}

module.exports = { pickScmap };
