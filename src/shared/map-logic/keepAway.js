/**
 * keepAway — places a generator leaves free: start positions, mass points
 * and the props the map already has.
 *
 * TreeMap and Rock Erosion scatter thousands of props. Without this they
 * drop trees on a spawn, rocks into a mex and props on top of props the map
 * already carries. The zones come from the map's own files, read once per
 * map: markers from _save.lua, props from the .scmap (symmetry-read-map
 * reads both).
 *
 *   const zones = useKeepAwayZones({ mapName, mapsFolderPath, settings, options });
 *   if (isKeptAway(x, z, zones)) continue;
 */
import { useEffect, useState } from 'react';
import { electronAPI } from '../../ipc';
import { finalizeMapName } from './mapGeometry.js';

/** World units kept free: around a mass point, a spawn, an existing prop. */
export const KEEP_AWAY_DEFAULTS = {
  mex: true, mexRadius: 5,
  spawns: true, spawnRadius: 20,
  props: true, propRadius: 2,
};

/** Every option present; a state saved before the boxes were split had one
 *  "markers" switch for mass points and starts together. */
export function normalizeKeepAway(options) {
  const o = { ...KEEP_AWAY_DEFAULTS, ...(options || {}) };
  if (options && 'markers' in options && !('mex' in options)) o.mex = o.spawns = !!options.markers;
  delete o.markers;
  return o;
}

/** Circles { x, z, r } from a symmetry-read-map result. */
export function keepAwayZones(read, options = KEEP_AWAY_DEFAULTS) {
  const o = normalizeKeepAway(options);
  const out = [];
  if (!read) return out;
  for (const m of read.markers || []) {
    const [x, , z] = m.position || [];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    if (m.type === 'Mass') { if (o.mex) out.push({ x, z, r: Number(o.mexRadius) || 0, kind: 'mass' }); }
    else if (/^ARMY_\d+$/i.test(m.name || '')) { if (o.spawns) out.push({ x, z, r: Number(o.spawnRadius) || 0, kind: 'spawn' }); }
  }
  if (o.props) {
    const r = Number(o.propRadius) || 0;
    for (const p of read.props || []) {
      const pos = p.position;
      const x = Array.isArray(pos) ? pos[0] : pos?.x;
      const z = Array.isArray(pos) ? pos[2] : pos?.z;
      if (Number.isFinite(x) && Number.isFinite(z)) out.push({ x, z, r, kind: 'prop' });
    }
  }
  return out;
}

// A map carries thousands of props, and a generator tests tens of thousands
// of points: zones are bucketed on a coarse grid, built once per zone list.
const CELL = 32;
const grids = new WeakMap();
function gridOf(zones) {
  let g = grids.get(zones);
  if (g) return g;
  g = { cells: new Map(), maxR: 0 };
  for (const k of zones) {
    g.maxR = Math.max(g.maxR, k.r);
    const key = `${Math.floor(k.x / CELL)},${Math.floor(k.z / CELL)}`;
    if (!g.cells.has(key)) g.cells.set(key, []);
    g.cells.get(key).push(k);
  }
  grids.set(zones, g);
  return g;
}

/** True when (x, z) lies inside a zone; `pad` widens every zone. */
export function isKeptAway(x, z, zones, pad = 0) {
  if (!zones.length) return false;
  const g = gridOf(zones);
  const reach = Math.ceil((g.maxR + pad) / CELL);
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = cx - reach; i <= cx + reach; i++) {
    for (let j = cz - reach; j <= cz + reach; j++) {
      const list = g.cells.get(`${i},${j}`);
      if (!list) continue;
      for (const k of list) {
        const r = k.r + pad;
        const dx = x - k.x, dz = z - k.z;
        if (dx * dx + dz * dz < r * r) return true;
      }
    }
  }
  return false;
}

/** Reads the map once per name and folder; options only re-derive the zones. */
export function useKeepAwayZones({ mapName, mapsFolderPath, settings, options }) {
  const [read, setRead] = useState(null);
  const name = (mapName || '').trim();
  const folder = (mapsFolderPath || settings?.mapsFolder || '').trim();
  useEffect(() => {
    if (!name || !folder) { setRead(null); return undefined; }
    let cancelled = false;
    electronAPI().invoke('symmetry-read-map', { mapFolderPath: `${folder}\\${finalizeMapName(name)}`, includeMasks: false })
      .then((res) => { if (!cancelled) setRead(res?.success ? { markers: res.markers, props: res.props } : null); })
      .catch(() => { if (!cancelled) setRead(null); });
    return () => { cancelled = true; };
  }, [name, folder]);
  const [zones, setZones] = useState([]);
  const key = JSON.stringify(options || {});
  useEffect(() => { setZones(keepAwayZones(read, options)); }, [read, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return zones;
}
