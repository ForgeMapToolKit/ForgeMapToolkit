// ── Pure map-geometry helpers shared by Emitter / Props / Wreckage tabs ──────────

/**
 * Mirror a map position around the middle of the playable area.
 * @param {number} x
 * @param {number} z
 * @param {{area:{x1:number,z1:number,x2:number,z2:number}}} frame  mapFrame.js
 * @param {string} mode 'none' | 'diagonal' | 'horizontal' | 'vertical'
 */
export const getMirroredCoords = (x, z, { area }, mode) => {
  const farX = area.x1 + area.x2, farZ = area.z1 + area.z2;
  switch (mode) {
    case 'diagonal':   return { x: farX - x, z: farZ - z };
    case 'horizontal': return { x,           z: farZ - z };
    case 'vertical':   return { x: farX - x, z           };
    default:           return null;
  }
};

// Folder names in the maps folder, lower-cased, as the app last listed them
// (see primeMapFolders in mapFolders.js).
let knownMapFolders = new Set();
export const setKnownMapFolders = (names) => {
  knownMapFolders = new Set((names || []).map((n) => String(n).toLowerCase()));
};

/**
 * The folder a typed map name means. A name with a `.vNNNN` suffix, or one
 * that names an existing folder (old vault maps have no suffix: "10 Seton"),
 * is used as it is; any other name means its first version, `.v0001`.
 */
export const finalizeMapName = (name) => {
  const n = (name || '').trim();
  if (/\.v\d{4}$/.test(n) || knownMapFolders.has(n.toLowerCase())) return n;
  return `${n}.v0001`;
};

/**
 * The map's .scmap among a map folder's list-dir entries: the one named after
 * the folder, else the first. Some vault maps still carry the .scmap of the map
 * they were made from, and the game loads the one named after the folder.
 * The main process picks the same way (electron/domain/map-files.js).
 */
export const findScmapEntry = (entries, mapFolderPath) => {
  const files = (entries || []).filter((e) => !e.isDirectory && e.name.toLowerCase().endsWith('.scmap'));
  const own = `${String(mapFolderPath).split(/[\\/]/).pop().replace(/\.v\d{4}$/i, '')}.scmap`.toLowerCase();
  return files.find((e) => e.name.toLowerCase() === own) || files[0];
};

/** Human-readable km label for a given map size, e.g. "20×20" or "10.0×10.0". */
export const kmLabel = (size) => {
  const kmPerUnit = 20 / 1024;
  const km = (parseFloat(size) || 1024) * kmPerUnit;
  return Number.isInteger(km) ? `${km}×${km}` : `${km.toFixed(1)}×${km.toFixed(1)}`;
};
