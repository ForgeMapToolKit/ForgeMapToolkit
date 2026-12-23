/**
 * scmap-summary.js — what a parsed .scmap holds, in a few lines: format,
 * size, terrain shader, strata, water, lighting, and how many decals, props
 * and wave generators it carries. Pure: takes readDatastream's result.
 */

const round = (v, n = 2) => (Number.isFinite(v) ? Number(v.toFixed(n)) : v);

function countBy(items, key, limit = 8) {
  const counts = new Map();
  for (const it of items || []) {
    const k = key(it);
    if (k) counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([name, count]) => ({ name, count }));
}

const STRATUM_NAMES = ['Lower', 'Stratum 1', 'Stratum 2', 'Stratum 3', 'Stratum 4', 'Stratum 5', 'Stratum 6', 'Stratum 7', 'Stratum 8', 'Upper'];

function summarizeScmap(d) {
  const blob = (b) => (b?.data ? b.data.length : 0);
  const w = d.waterSettings || {};
  const l = d.lightingSettings || {};
  return {
    version: d.version,
    size: d.size,
    heightmapScale: d.heightmapScale,
    shader: d.shaderPath,
    skyCube: d.skyCubePath,
    environmentCubes: (d.cubeMaps || []).map(c => ({ name: c.name, path: c.path })),
    strata: (d.textures || []).map((t, i) => ({
      slot: STRATUM_NAMES[i] || `Slot ${i}`,
      albedo: t?.path || '',
      albedoScale: round(t?.scale),
      normal: d.normals?.[i]?.path || '',
      normalScale: round(d.normals?.[i]?.scale),
    })).filter(s => s.albedo || s.normal),
    water: w.waterPresent
      ? { elevation: round(w.elevation), deep: round(w.elevationDeep), abyss: round(w.elevationAbyss) }
      : null,
    // the four wave layers: texture, scroll movement (x, z) and repeat. Every
    // .scmap stores them, with its water switched on or not.
    waves: (w.waveTextures || []).map((t, i) => ({
      path: t?.path || '',
      movement: [round(Number(t?.movement?.[0]) || 0, 6), round(Number(t?.movement?.[1]) || 0, 6)],
      repeat: round(Number(w.waveNormalRepeats?.[i]) || 0, 6),
    })),
    waveGenerators: (d.waveGenerators || []).length,
    lighting: {
      multiplier: round(l.lightingMultiplier),
      sunColor: (l.sunColor || []).map(v => round(v)),
      fog: l.fogStart != null ? [round(l.fogStart), round(l.fogEnd)] : null,
    },
    decals: (d.decals || []).length,
    decalGroups: (d.decalGroups || []).length,
    topDecals: countBy(d.decals, x => x.textures?.[0]?.split('/').pop(), 5),
    props: (d.props || []).length,
    topProps: countBy(d.props, x => x.path?.split('/').pop(), 8),
    masks: {
      normalMap: blob(d.normalMap) > 0,
      textureMaskLow: blob(d.textureMaskLow) > 0,
      textureMaskHigh: blob(d.textureMaskHigh) > 0,
      waterMap: blob(d.waterMap) > 0,
      terrainType: blob(d.terrainType) > 0,
    },
  };
}

module.exports = { summarizeScmap };
