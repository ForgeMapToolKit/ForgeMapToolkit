// ── TerrainType auto-paint: the dominance model ───────────────────────────────
// Given a map's two stratum masks, decide which ground layer is *visually
// dominant* at each terrainType cell, then translate that to the byte the game
// reads from terrainType.raw.
//
// The blend is FA's ordered lerp chain (FaTerrainShader.shader):
//   albedo = lower; albedo = lerp(albedo, stratumN, maskN) for N = 0..7
// so a later stratum with a high mask overdraws earlier ones. The fraction each
// layer contributes to the final pixel is therefore
//   w_i     = mask_i * PROD_{j>i} (1 - mask_j)     // stratum 0..7
//   w_lower = PROD_j (1 - mask_j)                  // base
// and argmax over those nine weights is the dominant layer. See
// docs/TERRAINTYPE_PLAN.md for the full derivation and why this is the correct
// *expected* label even for the height-splat shaders (Terrain1xx/2xx).

// Slot 0 = Lower (base), slots 1..8 = Stratum 0..7. `mask`/`ch` say where each
// stratum's opacity lives: maskLow (textureMaskLow) RGBA = strata 0-3,
// maskHigh (textureMaskHigh) RGBA = strata 4-7. `texIndex` is the scmap
// textures[] slot for the albedo thumbnail (0 = lower, 9 = upper macro).
export const STRATUM_SLOTS = [
  { slot: 0, key: 'lower',    label: 'Lower (Base)', texIndex: 0, mask: null,   ch: -1 },
  { slot: 1, key: 'stratum0', label: 'Stratum 0',    texIndex: 1, mask: 'low',  ch: 0 },
  { slot: 2, key: 'stratum1', label: 'Stratum 1',    texIndex: 2, mask: 'low',  ch: 1 },
  { slot: 3, key: 'stratum2', label: 'Stratum 2',    texIndex: 3, mask: 'low',  ch: 2 },
  { slot: 4, key: 'stratum3', label: 'Stratum 3',    texIndex: 4, mask: 'low',  ch: 3 },
  { slot: 5, key: 'stratum4', label: 'Stratum 4',    texIndex: 5, mask: 'high', ch: 0 },
  { slot: 6, key: 'stratum5', label: 'Stratum 5',    texIndex: 6, mask: 'high', ch: 1 },
  { slot: 7, key: 'stratum6', label: 'Stratum 6',    texIndex: 7, mask: 'high', ch: 2 },
  { slot: 8, key: 'stratum7', label: 'Stratum 7',    texIndex: 8, mask: 'high', ch: 3 },
];

/**
 * How a terrain technique blends its strata, read from FAF's terrain.fx:
 * - halfRange: the masks go through saturate(2m - 1) first. FAF's TerrainNMM
 *   techniques pass it as a uniform: true where the middle digit is 5
 *   (Terrain050, 150, 250, ...), false where it is 0 (Terrain000, 100, 200).
 *   TTerrainXP remaps, the original TTerrain does not.
 * - splat: Terrain2xx and later blend with splatLerp(), a height-aware lerp
 *   whose edge width is SpecularColor.r (the "blurriness"); the older ones
 *   with a plain lerp.
 * - strata: how many strata are albedo layers. FAF's TerrainNMM techniques
 *   lerp strata 0-6 only; mask1.w (Stratum 7) is roughness or a map-wide
 *   layer there, never ground the player sees.
 * - sum: Terrain4xx (FAF #7344) blends by weight instead of in order:
 *   terrain400Weights() gives each stratum mask / max(sum, 1) and the lower
 *   layer saturate(1 - sum), then a height blend sharpens towards the
 *   heaviest; at equal heights the heaviest weight is the one seen.
 * Unknown names keep the TTerrainXP convention: halfRange, lerp, 8 strata.
 */
export function terrainBlendModel(shaderPath) {
  const name = String(shaderPath || '').trim();
  const m = /^Terrain(\d)(\d)\d/i.exec(name);
  if (m && m[1] === '4') return { halfRange: false, splat: false, sum: true, strata: 7, known: true };
  if (m) return { halfRange: m[2] === '5', splat: Number(m[1]) >= 2, sum: false, strata: 7, known: true };
  if (/^TTerrainXP/i.test(name)) return { halfRange: true, splat: false, sum: false, strata: 8, known: true };
  if (/^TTerrain/i.test(name)) return { halfRange: false, splat: false, sum: false, strata: 8, known: true };
  return { halfRange: true, splat: false, sum: false, strata: 8, known: false };
}

export function shaderUsesHalfRange(shaderPath) {
  return terrainBlendModel(shaderPath).halfRange;
}

/**
 * splatLerp()'s blend factor for one stratum (terrain.fx), at the stratum's
 * mean height 0.5: the terrainType grid is coarser than the height texture's
 * detail, so the expected value is what decides a cell. At height 0.5 the
 * contrast term (SpecularColor.g) cancels, and the factor is
 *   saturate((opacity - 0.5 + 0.5 * blurriness) / blurriness)
 * with 0 for opacity 0 and 1 for opacity 1, as in the shader.
 */
export function splatFactor(opacity, blurriness) {
  if (opacity <= 0) return 0;
  if (opacity >= 1) return 1;
  const b = Math.max(1e-4, blurriness);
  const f = (opacity - 0.5 + 0.5 * b) / b;
  return f < 0 ? 0 : f > 1 ? 1 : f;
}

/**
 * A terrain type for a stratum texture, guessed from its path: the file name
 * says what the ground is (evergreen dirt, desert sand, tundra snow), the
 * env folder breaks the ties (desert dirt is beige, geothermal rock green).
 * 0 when the name says nothing, or names a layer that is not ground (a
 * normal map, a macro texture).
 */
export function guessTerrainType(texturePath) {
  const path = String(texturePath || '').toLowerCase().replace(/\\/g, '/');
  const file = path.split('/').pop() || '';
  if (!file || /normal|macro|mapwide|_n\.dds$/.test(file)) return 0;
  const biome = (/\/env\/([^/]+)\//.exec(path) || [])[1] || '';
  const has = (re) => re.test(file);
  if (has(/lava|magma|volcan/)) return 157;          // Dark Lava Rock
  if (has(/ice|frozen/)) return 200;                 // Snowy, hard ice
  if (has(/snow|frost/)) return 201;                 // Snowy, snow pack
  if (has(/crystal/)) return 164;                    // Blue Crystal
  if (has(/concrete|tarmac|asphalt|paved|road|metal|plate/)) return 151;   // Concrete
  if (has(/sand|dune|beach/)) return has(/grass/) ? 41 : 40;              // Sand Grassy / White sand
  if (has(/grass|veg|moss|fern|forest|leaf|leaves|meadow|jungle/)) return has(/rock|stone/) ? 81 : 80;
  if (has(/rock|cliff|stone|boulder|gravel|pebble|crag|scree/)) {
    if (biome === 'geothermal') return 161;
    if (biome === 'lava') return 157;
    if (biome === 'desert') return 155;              // Beige dusty rock
    if (biome === 'redrocks' || biome === 'red barrens') return 154;      // Red rock
    return 150;                                      // Default Rocky
  }
  if (has(/dirt|mud|soil|earth|ground|dust|clay|grime|bleak|ash/)) {
    if (biome === 'desert') return 7;                // White/Beige Desert
    if (biome === 'redrocks' || biome === 'red barrens') return 5;        // Red earth
    return 2;                                        // Default Dirt
  }
  return 0;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Compute the dominant stratum slot for every terrainType cell.
 *
 * @param {Uint8Array} maskLow  RGBA, length size*size*4, at terrainType resolution
 * @param {Uint8Array} maskHigh RGBA, length size*size*4, at terrainType resolution
 * @param {number} size         terrainType grid edge (cells per side)
 * @param {{halfRange?:boolean, ignoreStrata?:number[], splat?:boolean, blurriness?:number, strata?:number}} opts
 *   splat/blurriness: blend through splatLerp() with that edge width
 *   (Terrain2xx and later); strata: how many strata are albedo layers.
 *   ignoreStrata: stratum indices 0..7 to drop from the blend entirely (mask
 *   forced to 0). Use for a stratum repurposed as a global normal/overlay whose
 *   mask covers the whole map (commonly Stratum 7) — otherwise it wins every
 *   cell AND its full mask starves every other layer's weight via the ordered
 *   lerp, collapsing the result to Default.
 * @returns {{ slot: Uint8Array, coverage: Float32Array }}
 *   slot[i] ∈ 0..8 (0 = lower), coverage[i] = the winning weight ∈ [0,1]
 */
export function computeDominantStratum(maskLow, maskHigh, size, {
  halfRange = true, ignoreStrata = [], splat = false, blurriness = 0.06, strata = 8, sum = false,
} = {}) {
  const n = size * size;
  const slot = new Uint8Array(n);
  const coverage = new Float32Array(n);
  const m = new Float64Array(8);
  const ignore = new Set(ignoreStrata);

  for (let i = 0; i < n; i++) {
    const b = i * 4;
    m[0] = maskLow[b]     / 255; m[1] = maskLow[b + 1] / 255;
    m[2] = maskLow[b + 2] / 255; m[3] = maskLow[b + 3] / 255;
    m[4] = maskHigh[b]    / 255; m[5] = maskHigh[b + 1] / 255;
    m[6] = maskHigh[b + 2] / 255; m[7] = maskHigh[b + 3] / 255;

    if (halfRange) for (let k = 0; k < 8; k++) m[k] = clamp01(2 * m[k] - 1);
    if (splat) for (let k = 0; k < 8; k++) m[k] = splatFactor(m[k], blurriness);
    for (let k = strata; k < 8; k++) m[k] = 0;
    if (ignore.size) for (let k = 0; k < 8; k++) if (ignore.has(k)) m[k] = 0;

    // suffix product: after visiting stratum k downward, `suffix` holds
    // PROD_{j>k}(1-m_j); w_k = m_k * suffix; final suffix = w_lower.
    let bestSlot = 0;      // lower until beaten
    let bestW = 0;         // filled in after we know w_lower
    let suffix = 1;
    const w = new Float64Array(8);
    let wLower;
    if (sum) {
      let total = 0;
      for (let k = 0; k < 8; k++) total += m[k];
      const scale = 1 / Math.max(total, 1);
      for (let k = 0; k < 8; k++) w[k] = m[k] * scale;
      wLower = clamp01(1 - total);
    } else {
      for (let k = 7; k >= 0; k--) {
        w[k] = m[k] * suffix;
        suffix *= (1 - m[k]);
      }
      wLower = suffix;
    }
    bestW = wLower; bestSlot = 0;
    for (let k = 0; k < 8; k++) {
      if (w[k] > bestW) { bestW = w[k]; bestSlot = k + 1; }
    }
    slot[i] = bestSlot;
    coverage[i] = bestW;
  }

  return { slot, coverage };
}

/**
 * Translate dominant slots into the terrainType.raw byte array.
 *
 * @param {{slot:Uint8Array, coverage:Float32Array}} dominance
 * @param {number[]} slotToId  slotToId[0..8] = terrain-type byte for that slot
 *                             (0 / null / undefined = "leave as default")
 * @param {{defaultId?:number, threshold?:number|((slot:number)=>number)}} opts  threshold: one
 *                             for all layers, or each slot's own
 * @returns {Uint8Array} length size*size, one terrainType byte per cell
 */
export function buildTerrainTypeBytes({ slot, coverage }, slotToId, { defaultId = 1, threshold = 0 } = {}) {
  const n = slot.length;
  const out = new Uint8Array(n);
  // one threshold for all layers, or a function of the layer's slot
  const thresholdOf = typeof threshold === 'function' ? threshold : () => threshold;
  for (let i = 0; i < n; i++) {
    let id = defaultId;
    if (coverage[i] >= thresholdOf(slot[i])) {
      const mapped = slotToId[slot[i]];
      if (mapped != null && mapped > 0) id = mapped;
    }
    out[i] = id;
  }
  return out;
}
