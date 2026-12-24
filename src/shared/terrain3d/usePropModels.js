/**
 * usePropModels — the props a tab is about to write, as the terrain scene's
 * setProps() wants them: one group per blueprint, with its mesh, textures and
 * UniformScale, and every placement of it.
 *
 * Each blueprint is loaded once per map (scene3d/load.js) and kept until
 * another map is shown, as the terrain is (useMapTerrain.js): a regenerated
 * layout only re-places the copies, and a 2D/3D switch or another tab on the
 * same map loads nothing again. A blueprint that cannot be found is reported
 * in `missing` and left out.
 */
import { useEffect, useMemo, useState } from 'react';
import { loadAsset } from '../scene3d/load.js';

const cache = new Map();   // `${mapName}|${bp}` → Promise<asset | null>
let cachedMap = null;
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

function byBlueprint(markers) {
  const map = new Map();
  for (const m of markers || []) {
    if (!m?.blueprint) continue;
    if (!map.has(m.blueprint)) map.set(m.blueprint, []);
    map.get(m.blueprint).push(m.rot
      ? { x: m.x, y: m.y, z: m.z, rot: m.rot, scale: m.scale }
      : { x: m.x, z: m.z, heading: m.heading, scale: m.scale });
  }
  return map;
}

async function groupsOf(byBp, mapName) {
  const bps = [...byBp.keys()];
  const assets = await Promise.all(bps.map((bp) => assetFor(bp, mapName)));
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
  return { groups, missing };
}

/** The same groups outside a component (mapPreview.js). */
export const loadPropGroups = (markers, mapName) => groupsOf(byBlueprint(markers), mapName);

/**
 * markers: [{ x, z, heading, blueprint, scale? }] in map units, or a prop
 * already on the map: [{ x, y, z, rot: [9], scale: [3], blueprint }].
 */
export function usePropModels(markers, mapName) {
  const byBp = useMemo(() => byBlueprint(markers), [markers]);

  const [state, setState] = useState({ groups: [], missing: [], loading: false });
  useEffect(() => {
    let live = true;
    if (!byBp.size) { setState({ groups: [], missing: [], loading: false }); return undefined; }
    setState((s) => ({ ...s, loading: true }));
    groupsOf(byBp, mapName).then((r) => { if (live) setState({ ...r, loading: false }); });
    return () => { live = false; };
  }, [byBp, mapName]);
  return state;
}
