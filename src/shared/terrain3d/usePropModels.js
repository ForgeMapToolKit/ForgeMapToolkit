/**
 * usePropModels — the props a tab is about to write, as the terrain scene's
 * setProps() wants them: one group per blueprint, with its mesh, textures and
 * UniformScale, and every placement of it.
 *
 * Each blueprint is loaded once per map (scene3d/load.js) and kept while a
 * view shows it, so a regenerated layout only re-places the copies. A minute
 * after the last view closes the models are let go, as the main process lets
 * go of the terrain (services/game-shaders.js): coming back at once is quick,
 * an app left on another tab holds nothing. A blueprint that cannot be found
 * is reported in `missing` and left out.
 */
import { useEffect, useMemo, useState } from 'react';
import { loadAsset } from '../scene3d/load.js';

const cache = new Map();   // `${mapName}|${bp}` → Promise<asset | null>
let cachedMap = null;
const KEEP_MS = 60_000;
let users = 0;
let releaseTimer = 0;

function retain() {
  users += 1;
  clearTimeout(releaseTimer);
  releaseTimer = 0;
  return () => {
    users -= 1;
    if (users > 0) return;
    releaseTimer = setTimeout(() => {
      releaseTimer = 0;
      if (users === 0) { cache.clear(); cachedMap = null; }
    }, KEEP_MS);
  };
}

function assetFor(bp, mapName) {
  // Only the map in view keeps its models: another map drops the last one's,
  // meshes and textures alike, so the session never collects every map seen.
  if ((mapName || '') !== cachedMap) { cache.clear(); cachedMap = mapName || ''; }
  const key = `${mapName || ''}|${bp.toLowerCase()}`;
  if (!cache.has(key)) {
    cache.set(key, loadAsset(bp, { mapName }).catch(() => null));
  }
  return cache.get(key);
}

/**
 * markers: [{ x, z, heading, blueprint, scale? }] in map units, or a prop
 * already on the map: [{ x, y, z, rot: [9], scale: [3], blueprint }].
 */
export function usePropModels(markers, mapName) {
  const byBp = useMemo(() => {
    const map = new Map();
    for (const m of markers || []) {
      if (!m?.blueprint) continue;
      if (!map.has(m.blueprint)) map.set(m.blueprint, []);
      map.get(m.blueprint).push(m.rot
        ? { x: m.x, y: m.y, z: m.z, rot: m.rot, scale: m.scale }
        : { x: m.x, z: m.z, heading: m.heading, scale: m.scale });
    }
    return map;
  }, [markers]);

  const [state, setState] = useState({ groups: [], missing: [], loading: false });
  useEffect(() => retain(), []);
  useEffect(() => {
    let live = true;
    const bps = [...byBp.keys()];
    if (!bps.length) { setState({ groups: [], missing: [], loading: false }); return undefined; }
    setState((s) => ({ ...s, loading: true }));
    Promise.all(bps.map((bp) => assetFor(bp, mapName))).then((assets) => {
      if (!live) return;
      const groups = [];
      const missing = [];
      assets.forEach((a, i) => {
        if (!a) { missing.push(bps[i]); return; }
        groups.push({
          key: bps[i],
          mesh: a.mesh,
          texture: a.texture,
          normalTexture: a.normalTexture,
          specTexture: a.specTexture,
          shaderName: a.blueprint?.shaderName,
          scale: a.scale,
          instances: byBp.get(bps[i]),
        });
      });
      setState({ groups, missing, loading: false });
    });
    return () => { live = false; };
  }, [byBp, mapName]);
  return state;
}
