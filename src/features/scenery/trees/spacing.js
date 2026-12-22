/**
 * spacing.js — TreeMap's minimum distance between props.
 *
 * The grid still decides where trees may stand and how dense: it samples the
 * Gaea masks cell by cell. This only removes candidates that stand too close
 * to one already kept, so clumps and grid rows thin out while the mask's
 * shape stays. Candidates are visited in an order shuffled from the seed: a
 * row-by-row pass would always keep the upper row and leave stripes.
 *
 * With a mirror, a kept point counts together with its mirror image, so the
 * mirrored half keeps the distance too, also across the axis.
 */

/** mulberry32: small, fast, and the same sequence for the same seed. */
function rng32(seed) {
  let a = (Math.floor(Math.abs(seed)) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {Array<{x:number,z:number}>} markers  in map units
 * @param {number} distance                    map units; 0 or less keeps all
 * @param {{ seed?: number, mirrorOf?: (m) => [number, number] | null, scaleOf?: (m) => number }} opts
 *   scaleOf: a marker's distance factor; two markers keep the mean of theirs
 * @returns the kept markers, in their original order
 */
export function thinByDistance(markers, distance, { seed = 1, mirrorOf = null, scaleOf = null } = {}) {
  const d = Number(distance);
  if (!(d > 0) || markers.length < 2) return markers;
  const n = markers.length;
  const order = Array.from({ length: n }, (_, i) => i);
  const rand = rng32(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const scales = markers.map((m) => { const k = scaleOf ? Number(scaleOf(m)) : 1; return k > 0 ? k : 1; });
  const kMax = Math.max(...scales);
  const d2 = d * d;
  const grid = new Map();
  const cell = d * kMax;
  const cellOf = (v) => Math.floor(v / cell);
  const near = (x, z, k) => {
    const cx = cellOf(x), cz = cellOf(z);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = grid.get(`${cx + ox},${cz + oz}`);
        if (!list) continue;
        for (let j = 0; j < list.length; j += 3) {
          const dx = list[j] - x, dz = list[j + 1] - z;
          const r = (k + list[j + 2]) / 2;
          if (dx * dx + dz * dz < d2 * r * r) return true;
        }
      }
    }
    return false;
  };
  const add = (x, z, k) => {
    const key = `${cellOf(x)},${cellOf(z)}`;
    const list = grid.get(key);
    if (list) list.push(x, z, k); else grid.set(key, [x, z, k]);
  };

  const keep = new Uint8Array(n);
  for (const i of order) {
    const m = markers[i];
    const k = scales[i];
    if (near(m.x, m.z, k)) continue;
    const mm = mirrorOf ? mirrorOf(m) : null;
    if (mm) {
      const dx = mm[0] - m.x, dz = mm[1] - m.z;
      if (dx * dx + dz * dz < d2 * k * k || near(mm[0], mm[1], k)) continue;
    }
    keep[i] = 1;
    add(m.x, m.z, k);
    if (mm) add(mm[0], mm[1], k);
  }
  return markers.filter((_, i) => keep[i]);
}
