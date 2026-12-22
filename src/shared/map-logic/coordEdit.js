/**
 * coordEdit — move and delete several placed coordinates at once, for the
 * tabs that place points on the map preview (Emitter, Props, Wreckage).
 *
 * Every one of them keeps `{ x, z, isMirrored, mirrorPairId }` strings per
 * point; a mirrored pair shares a mirrorPairId. Moving one half of a pair
 * moves the other half to its mirror position, and deleting one half
 * deletes both, as a single click on the map already does.
 */
import { getMirroredCoords } from './mapGeometry.js';

const partnerOf = (coords, i) => {
  const id = coords[i]?.mirrorPairId;
  return id ? coords.findIndex((c, k) => k !== i && c.mirrorPairId === id) : -1;
};

/** Coordinates with `idxs` moved by dx/dz world units, kept on the map. */
export function moveCoords(coords, idxs, dx, dz, { mirrorMode = 'none', mapSize = 1024, offsetX = 0, offsetY = 0 } = {}) {
  const ms = parseFloat(mapSize) || 1024;
  const clamp = (v, o) => Math.min(o + ms, Math.max(o, v));
  const out = coords.map((c) => ({ ...c }));
  const moving = new Set(idxs);
  for (const i of moving) {
    const c = out[i];
    if (!c || c.x === '' || c.z === '') continue;
    const j = partnerOf(out, i);
    // Both halves picked: move the original, its mirror follows.
    if (c.isMirrored && j >= 0 && moving.has(j)) continue;
    const nx = clamp(parseFloat(c.x) + dx, offsetX);
    const nz = clamp(parseFloat(c.z) + dz, offsetY);
    c.x = nx.toFixed(2);
    c.z = nz.toFixed(2);
    if (j < 0 || mirrorMode === 'none') continue;
    const m = getMirroredCoords(nx, nz, ms, mirrorMode, offsetX);
    if (m) { out[j].x = m.x.toFixed(2); out[j].z = m.z.toFixed(2); }
  }
  return out;
}

/**
 * Coordinates without `idxs` and their mirror partners. With `keepOne`, an
 * emptied list keeps one blank entry, as the tabs' own delete does.
 */
export function removeCoords(coords, idxs, { keepOne = true } = {}) {
  const gone = new Set(idxs);
  for (const i of idxs) { const j = partnerOf(coords, i); if (j >= 0) gone.add(j); }
  const out = coords.filter((_, i) => !gone.has(i));
  if (out.length || !keepOne || !coords.length) return out;
  const blank = { ...coords[0], x: '', z: '', isMirrored: false, mirrorPairId: null };
  if ('y' in blank) blank.y = '';
  return [blank];
}

/**
 * Apply `fn(coordinates, coordIdxs)` to every entity that has markers in
 * `markers`; `entityKey` names the marker field holding the entity index.
 */
export function editMarkedCoords(entities, markers, entityKey, fn) {
  return entities.map((e, i) => {
    const idxs = markers.filter((m) => m[entityKey] === i).map((m) => m.coordIdx);
    return idxs.length ? { ...e, coordinates: fn(e.coordinates, idxs) } : e;
  });
}
