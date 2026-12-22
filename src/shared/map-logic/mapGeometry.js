// ── Pure map-geometry helpers shared by Emitter / Props / Wreckage tabs ──────────

/**
 * Mirror a world coordinate across the map's symmetry axis.
 * @param {number} x       world X
 * @param {number} z       world Z
 * @param {number|string} mapSize playable map size (defaults to 1024)
 * @param {string} mode    'diagonal' | 'horizontal' | 'vertical' | 'none'
 * @param {number} offsetX map origin offset, used to mirror around the playable centre
 * @returns {{x:number, z:number}|null}
 */
export const getMirroredCoords = (x, z, mapSize, mode, offsetX = 0) => {
  const ms  = parseFloat(mapSize) || 1024;
  const far = 2 * offsetX + ms;
  switch (mode) {
    case 'diagonal':   return { x: far - x, z: far - z };
    case 'horizontal': return { x,          z: far - z };
    case 'vertical':   return { x: far - x, z          };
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

/** Human-readable km label for a given map size, e.g. "20×20" or "10.0×10.0". */
export const kmLabel = (size) => {
  const kmPerUnit = 20 / 1024;
  const km = (parseFloat(size) || 1024) * kmPerUnit;
  return Number.isInteger(km) ? `${km}×${km}` : `${km.toFixed(1)}×${km.toFixed(1)}`;
};
