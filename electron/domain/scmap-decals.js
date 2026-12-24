'use strict';
/**
 * scmap-decals.js — colour decals of a parsed map: count them, swap their texture.
 *
 * Only type 1 (albedo) takes part. Normal decals carry shape, no colour, and
 * water and glow decals are effects.
 */

const ALBEDO = 1;
const firstTexture = (d) => (Array.isArray(d?.textures) ? d.textures[0] : d?.textures?.[1]) || '';

/** { total, byPath: [{ path, count }] }, most used first. */
function countAlbedoDecals(decals) {
  const byPath = new Map();
  let total = 0;
  for (const d of decals || []) {
    const p = d?.type === ALBEDO ? firstTexture(d) : '';
    if (!p) continue;
    total++;
    const row = byPath.get(p.toLowerCase());
    if (row) row.count++;
    else byPath.set(p.toLowerCase(), { path: p, count: 1 });
  }
  return { total, byPath: [...byPath.values()].sort((a, b) => b.count - a.count) };
}

/** The decal with its texture from `remap` (keyed by lower-case path), or the
 *  same object. Its specular map belongs to the old texture and goes. */
function remapDecal(decal, remap) {
  if (decal?.type !== ALBEDO) return decal;
  const from = firstTexture(decal).toLowerCase();
  const to = Object.hasOwn(remap, from) ? remap[from] : null;
  if (!to || to.toLowerCase() === from) return decal;
  // an unpacked data file counts from 1, a parsed .scmap from 0
  return { ...decal, textures: Array.isArray(decal.textures) ? [to, ''] : { 1: to, 2: '' } };
}

module.exports = { countAlbedoDecals, remapDecal };
