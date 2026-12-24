// ─── ROCK EROSION PLACEMENT ─────────────────────────────────────────────────
// Pure placement logic for the Rock Erosion tab. Two styles per rule:
//
//   rockfall  Broken-off rock below the cliffs. Each rockfall event starts on a
//             stretch of cliff in the real .scmap heightmap (slope above the
//             rule's cliff angle) and drops a handful of rocks; every rock rolls
//             down the steepest descent until the ground flattens, then runs out
//             further in its fall direction — farther for a higher drop and for a
//             heavier blueprint (big boulders roll farthest, rubble stays at the
//             foot). The Gaea masks act as a landing filter: Deposition marks
//             where Gaea's own erosion dropped sediment, which is exactly the
//             talus apron, Flow keeps rocks out of (or along) the runoff lines.
//
//   scatter   A field of rocks wherever the Gaea masks say so (boulder fields,
//             scree slopes, debris along flow lines): one jittered grid, each
//             cell kept with density × mask factors.
//
// Both styles share one spacing grid (rocks of all rules keep a size-based gap,
// so collision boxes do not overlap), keep clear of mexes and spawns, and with a
// mirror mode generate on one half of the map only: every rock gets its twin and
// the twin is spacing-checked as well, so the result is exactly symmetric and the
// density is the one that was set (not doubled by mirroring a full-map pass).

import { isKeptAway } from '../../../shared/map-logic/keepAway.js';

export const STYLE_OPTIONS = [
  { value: 'rockfall', label: 'Rockfall (below cliffs)' },
  { value: 'scatter',  label: 'Mask Scatter' },
];

export const PREF_KEYS = ['slope', 'flow', 'curvature', 'deposition'];

/**
 * Starting points for a rule: style, amounts and channels set for a typical
 * look. Picking one overwrites only these fields; the name, the blueprints
 * and the colour stay, and everything stays adjustable afterwards.
 * Channels a template leaves out are set to ignore.
 */
export const RULE_TEMPLATES = [
  { key: 'talus', label: 'Scree below cliffs', hint: 'Rockfall off the cliffs, in short fans at their feet.',
    rule: { style: 'rockfall', count: 200, cliffAngle: 35, runout: 40, clump: 8, spacing: 0.8 } },
  { key: 'boulderfield', label: 'Boulder field', hint: 'A loose field of rocks on gentle ground, where the slope mask is low.',
    rule: { style: 'scatter', density: 30, diffusion: 80, spacing: 1.5 }, prefs: { slope: { mode: 'preferLow', strength: 60 } } },
  { key: 'gully', label: 'Debris in gullies', hint: 'Rubble where water runs and settles: high flow and deposition.',
    rule: { style: 'scatter', density: 55, diffusion: 50, spacing: 0.8 },
    prefs: { flow: { mode: 'preferHigh', strength: 80 }, deposition: { mode: 'preferHigh', strength: 50 } } },
  { key: 'erratics', label: 'Lone boulders', hint: 'Single big rocks far apart, on flat ground.',
    rule: { style: 'scatter', density: 4, diffusion: 100, spacing: 12 }, prefs: { slope: { mode: 'preferLow', strength: 80 } } },
];

/**
 * A whole rule from an assistant's request over MCP (mcp-server.js checked
 * it): the template's fields, then its amount, count and blueprints.
 */
export function ruleFromSpec(spec, i = 0) {
  const t = RULE_TEMPLATES.find((x) => x.key === spec.template);
  const rule = {
    ...RULE_DEFAULTS,
    ...templateFields(spec.template),
    id: Date.now() + i + Math.random(),
    name: spec.name || t?.label || `Rule ${i + 1}`,
    color: `hsl(${(i * 67 + 20) % 360}, 70%, 60%)`,
    blueprintPaths: spec.blueprints?.length ? [...spec.blueprints] : [''],
  };
  if (Number.isFinite(spec.amount)) rule.amount = spec.amount;
  if (Number.isFinite(spec.count) && rule.style === 'rockfall') rule.count = spec.count;
  return rule;
}

/** The fields a template sets, channel preferences included. */
export function templateFields(key) {
  const t = RULE_TEMPLATES.find((x) => x.key === key);
  if (!t) return null;
  const channelPrefs = {};
  for (const k of PREF_KEYS) channelPrefs[k] = { ...DEFAULT_PREF, ...(t.prefs?.[k] || {}) };
  return { ...t.rule, channelPrefs };
}

const DEFAULT_PREF = { mode: 'ignore', strength: 100 };

export const RULE_DEFAULTS = {
  style: 'rockfall',
  count: 150,        // rockfall: rocks per side (total without a mirror)
  cliffAngle: 35,    // rockfall: degrees; steeper ground is a cliff that sheds rock
  runout: 50,        // rockfall: 0..100, how far rocks roll out past the cliff foot
  clump: 6,          // rockfall: rocks per rockfall event
  spacing: 1,        // both: minimum gap between rocks in world units (scaled by rock size)
  density: 100,      // scatter: % of grid cells kept where the masks allow it
  diffusion: 0,      // scatter: 0..100 random displacement from the cell
  alignToSlope: true, // both: tilt each rock onto the ground under it instead of standing it upright
  amount: 100,       // both: 0..100 % of the count / density, one slider for "more or fewer"
};

const amountOf = (rule) => Math.max(0, Math.min(100, Number.isFinite(+rule.amount) ? +rule.amount : 100)) / 100;

/** A rule with every field present — rules saved before a field existed get its default. */
export function withRuleDefaults(rule) {
  const prefs = {};
  for (const k of PREF_KEYS) prefs[k] = { ...DEFAULT_PREF, ...(rule.channelPrefs?.[k] || {}) };
  return { ...RULE_DEFAULTS, ...rule, channelPrefs: prefs };
}

const FLAT_DEG = 12;            // rockfall: a rolling rock stops falling below this slope
const MAX_REST_DEG = 25;        // no rock comes to rest on ground steeper than this

const num = (v, fallback) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * A props.lua rotation that stands a rock on sloped ground: rotationY (the
 * rock's up) is the terrain normal, rotationX the heading laid onto the slope,
 * rotationZ = X × Y. Returned flat as the columns X, Y, Z, the order the .scmap
 * and the 3D view use. Upright, it is the plain heading rotation.
 */
export function slopeRotation([gx, gz], heading) {
  let nx = -gx, ny = 1, nz = -gz;
  const nl = Math.hypot(nx, ny, nz);
  nx /= nl; ny /= nl; nz /= nl;
  let ax = Math.cos(heading), ay = 0, az = -Math.sin(heading);
  const d = ax * nx + ay * ny + az * nz;
  ax -= d * nx; ay -= d * ny; az -= d * nz;
  const al = Math.hypot(ax, ay, az) || 1;
  ax /= al; ay /= al; az /= al;
  // Z = X × Y
  const zx = ay * nz - az * ny, zy = az * nx - ax * nz, zz = ax * ny - ay * nx;
  return [ax, ay, az, nx, ny, nz, zx, zy, zz];
}

// Small, fast, seedable PRNG (mulberry32).
function makeRng(seed) {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function poisson(rng, mean) {
  const l = Math.exp(-mean);
  let k = 0, p = 1;
  do { k += 1; p *= rng(); } while (p > l && k < 100);
  return k - 1;
}

/**
 * A mask's pull on the probability, from Strength 0..100:
 *   0        no influence
 *   0..50    blends towards the mask value itself (50 = linear, black halves nothing — it zeroes)
 *   50..100  sharpens around mid-grey into a hard cut (100 = black/white mask at 50 %)
 */
export function channelFactor(pref, value) {
  if (!pref || pref.mode === 'ignore' || value == null) return 1;
  const d = pref.mode === 'preferLow' ? 1 - value : value;
  const s = clamp01(num(pref.strength, 100) / 100);
  if (s <= 0.5) return 1 + (d - 1) * (s / 0.5);
  const k = (s - 0.5) / 0.5;
  const w = 0.5 * (1 - k) + 0.02 * k;
  const t = clamp01((d - (0.5 - w)) / (2 * w));
  return t * t * (3 - 2 * t);
}

// Mirror geometry: the generated half and the twin of a point.
function mirrorFor(mode, area) {
  const { x1, z1, x2, z2 } = area;
  const w = x2 - x1, h = z2 - z1, farX = x1 + x2, farZ = z1 + z2;
  switch (mode) {
    case 'diagonal':   return { inHalf: (x, z) => (x - x1) / w + (z - z1) / h < 1, twin: (x, z) => [farX - x, farZ - z], headingTwin: a => a + Math.PI };
    case 'horizontal': return { inHalf: (x, z) => (z - z1) < h / 2,       twin: (x, z) => [x, farZ - z],          headingTwin: a => -a };
    case 'vertical':   return { inHalf: (x) => (x - x1) < w / 2,             twin: (x, z) => [farX - x, z],          headingTwin: a => Math.PI - a };
    default:           return null;
  }
}

// Uniform hash grid for the size-based minimum distance between rocks.
function makeSpacingGrid(cell) {
  const map = new Map();
  let maxR = 0;
  const key = (cx, cz) => `${cx},${cz}`;
  return {
    fits(x, z, r) {
      const reach = r + maxR;
      const c0x = Math.floor((x - reach) / cell), c1x = Math.floor((x + reach) / cell);
      const c0z = Math.floor((z - reach) / cell), c1z = Math.floor((z + reach) / cell);
      for (let cx = c0x; cx <= c1x; cx++) {
        for (let cz = c0z; cz <= c1z; cz++) {
          const list = map.get(key(cx, cz));
          if (!list) continue;
          for (const p of list) {
            if (Math.hypot(p.x - x, p.z - z) < p.r + r) return false;
          }
        }
      }
      return true;
    },
    add(x, z, r) {
      const k = key(Math.floor(x / cell), Math.floor(z / cell));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push({ x, z, r });
      if (r > maxR) maxR = r;
    },
  };
}

// The rule's blueprints with a pick weight (many small, few big) and a size rank 0..1 by reclaim mass.
function blueprintPool(paths, massOf) {
  const masses = paths.map(p => massOf(p));
  const known = masses.filter(m => m != null && m > 0);
  const lo = known.length ? Math.log(Math.min(...known)) : 0;
  const hi = known.length ? Math.log(Math.max(...known)) : 0;
  const entries = paths.map((path, i) => {
    const m = masses[i];
    const rank = m != null && m > 0 && hi > lo ? (Math.log(m) - lo) / (hi - lo) : 0;
    const weight = m != null && m > 0 ? 1 / Math.sqrt(m) : 1;
    return { path, mass: m, rank, weight };
  });
  const total = entries.reduce((s, e) => s + e.weight, 0);
  return (rng) => {
    let pick = rng() * total;
    for (const e of entries) { pick -= e.weight; if (pick <= 0) return e; }
    return entries[entries.length - 1];
  };
}

/**
 * @returns {{ markers: object[], warnings: string[] }}
 */
export function generateRockMarkers({
  rules, channels, terrainSampler, heightmap,
  area, mirrorMode = 'none',
  gridResolution = 128, seed = 1,
  massOf = () => null, energyOf = () => null,
  exclusions = [],
}) {
  // The playable area: rocks land in it, and the masks lie over it.
  const { x1, z1, x2, z2 } = area;
  const sizeX = x2 - x1, sizeZ = z2 - z1;
  const rng = makeRng(seed);
  const mirror = mirrorFor(mirrorMode, area);
  const inHalf = mirror ? mirror.inHalf : () => true;
  const spacing = makeSpacingGrid(4);
  const markers = [];
  const warnings = [];
  let nextId = 1;

  const inMap = (x, z) => x > x1 && z > z1 && x < x2 && z < z2;
  const height = (x, z) => (terrainSampler ? terrainSampler.sampleHeight(x, z) : 0);
  const slopeAt = (x, z) => (terrainSampler ? terrainSampler.sampleSlopeDegrees(x, z) : 0);
  const underwater = (x, z) => (terrainSampler ? terrainSampler.isUnderwater(x, z) : false);
  const gradient = (x, z) => {
    const e = 0.5;
    return [(height(x + e, z) - height(x - e, z)) / (2 * e), (height(x, z + e) - height(x, z - e)) / (2 * e)];
  };

  const sample = (key, x, z) => {
    const ch = channels[key];
    if (!ch) return null;
    const u = (x - x1) / sizeX, v = (z - z1) / sizeZ;
    const px = Math.min(ch.width - 1, Math.max(0, Math.round(u * ch.width)));
    const py = Math.min(ch.height - 1, Math.max(0, Math.round(v * ch.height)));
    const raw = ch.imageData.data[(py * ch.width + px) * 4] / 255;
    return ch.invert ? 1 - raw : raw;
  };
  // Gaea's slope export when uploaded, the real heightmap slope otherwise.
  const slopeValue = (x, z) => sample('slope', x, z) ?? (terrainSampler ? Math.min(1, slopeAt(x, z) / 90) : null);
  const maskFactor = (prefs, x, z) =>
    channelFactor(prefs.slope, slopeValue(x, z))
    * channelFactor(prefs.flow, sample('flow', x, z))
    * channelFactor(prefs.curvature, sample('curvature', x, z))
    * channelFactor(prefs.deposition, sample('deposition', x, z));

  const clear = (x, z, r) => {
    if (isKeptAway(x, z, exclusions, r)) return false;
    return true;
  };

  // Puts a rock and its twin down if both spots are free; returns whether it did.
  const place = (rule, x, z, r, entry, heading, scale) => {
    const spots = [[x, z, heading]];
    if (mirror) {
      const [tx, tz] = mirror.twin(x, z);
      if (Math.hypot(tx - x, tz - z) < 2 * r) return false;
      spots.push([tx, tz, mirror.headingTwin(heading)]);
    }
    for (const [sx, sz] of spots) {
      if (!inMap(sx, sz) || underwater(sx, sz) || !clear(sx, sz, r) || !spacing.fits(sx, sz, r)) return false;
    }
    spots.forEach(([sx, sz, h], i) => {
      spacing.add(sx, sz, r);
      const hh = ((h % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      markers.push({
        id: nextId++, x: sx, y: height(sx, sz), z: sz, heading: hh, blueprint: entry.path,
        ruleId: rule.id, ruleName: rule.name, color: rule.color,
        size: scale, mass: entry.mass, energy: energyOf(entry.path), isMirrored: i === 1,
        rot: rule.alignToSlope !== false && terrainSampler ? slopeRotation(gradient(sx, sz), hh) : null,
      });
    });
    return true;
  };

  const radiusOf = (rule, entry) => Math.max(0.3, num(rule.spacing, 1)) * (0.5 + 1.5 * entry.rank);

  // ── rockfall ──
  let cliffCache = null;
  const cliffCells = (angle) => {
    if (cliffCache && cliffCache.angle === angle) return cliffCache.cells;
    const step = Math.max(1, Math.max(sizeX, sizeZ) / 512);
    const cells = [];
    for (let z = z1 + step / 2; z < z2; z += step) {
      for (let x = x1 + step / 2; x < x2; x += step) {
        if (slopeAt(x, z) >= angle) cells.push([x, z]);
      }
    }
    cliffCache = { angle, cells, step };
    return cells;
  };

  const fall = (sx, sz, runoutMean) => {
    let x = sx, z = sz, dx = 0, dz = 0;
    const top = height(x, z);
    let flattened = false;
    for (let i = 0; i < 400; i++) {
      const [gx, gz] = gradient(x, z);
      const g = Math.hypot(gx, gz);
      if (g < 1e-6) break;
      dx = -gx / g; dz = -gz / g;
      x += dx * 0.5; z += dz * 0.5;
      if (!inMap(x, z)) return null;
      if (slopeAt(x, z) < FLAT_DEG) { flattened = true; break; }
    }
    if (!flattened || (dx === 0 && dz === 0)) return null;
    const drop = top - height(x, z);
    if (drop < 2) return null;
    const angle = Math.atan2(dz, dx) + gaussian(rng) * (25 * Math.PI / 180);
    dx = Math.cos(angle); dz = Math.sin(angle);
    const run = -Math.log(Math.max(1e-9, rng())) * runoutMean * drop;
    for (let t = 0; t < run; t += 0.5) {
      const nx = x + dx * 0.5, nz = z + dz * 0.5;
      if (!inMap(nx, nz) || height(nx, nz) > height(x, z) + 0.15) break;
      x = nx; z = nz;
    }
    return [x, z, angle];
  };

  const runRockfall = (rule, pick) => {
    if (!terrainSampler) {
      warnings.push(`${rule.name || 'Rockfall rule'}: needs the map's terrain — enter a map name whose .scmap can be read`);
      return;
    }
    const target = Math.max(0, Math.round(num(rule.count, 150) * amountOf(rule)));
    const cells = cliffCells(num(rule.cliffAngle, 35));
    if (cells.length === 0) {
      warnings.push(`${rule.name || 'Rockfall rule'}: no ground steeper than ${num(rule.cliffAngle, 35)}° — lower the cliff angle`);
      return;
    }
    const jitter = cliffCache.step;
    const runoutBase = clamp01(num(rule.runout, 50) / 100) * 2;
    const clump = Math.max(1, num(rule.clump, 6));
    let placed = 0;
    for (let event = 0; placed < target && event < target * 40 + 200; event++) {
      const [ex, ez] = cells[Math.floor(rng() * cells.length)];
      const rocks = 1 + poisson(rng, clump - 1);
      for (let n = 0; n < rocks && placed < target; n++) {
        let sx = ex, sz = ez, found = false;
        for (let k = 0; k < 10; k++) {          // a source on the same stretch of cliff
          sx = ex + gaussian(rng) * 4; sz = ez + gaussian(rng) * 4;
          if (inMap(sx, sz) && slopeAt(sx, sz) >= num(rule.cliffAngle, 35)) { found = true; break; }
        }
        if (!found) { sx = ex + (rng() - 0.5) * jitter; sz = ez + (rng() - 0.5) * jitter; }
        const entry = pick(rng);
        const landed = fall(sx, sz, runoutBase * (0.6 + entry.rank));
        if (!landed) continue;
        let [x, z, dir] = landed;
        if (mirror && !inHalf(x, z)) { [x, z] = mirror.twin(x, z); dir = mirror.headingTwin(dir); }
        if (slopeAt(x, z) > MAX_REST_DEG) continue;
        if (rng() > maskFactor(rule.channelPrefs, x, z)) continue;
        if (place(rule, x, z, radiusOf(rule, entry), entry, rng() * Math.PI * 2, 1)) placed++;
      }
    }
    if (placed < target) warnings.push(`${rule.name || 'Rockfall rule'}: placed ${placed} of ${target} — not enough free talus (spacing, masks or exclusions)`);
  };

  // ── mask scatter ──
  const downslope = (x, z) => {
    if (heightmap?.imageData) {
      const { imageData, width, height: h } = heightmap;
      const px = Math.min(width - 1, Math.max(0, Math.round(((x - x1) / sizeX) * width)));
      const py = Math.min(h - 1, Math.max(0, Math.round(((z - z1) / sizeZ) * h)));
      const at = (a, b) => (a < 0 || a >= width || b < 0 || b >= h) ? 0 : imageData.data[(b * width + a) * 4];
      return Math.atan2(-(at(px, py + 1) - at(px, py - 1)), -(at(px + 1, py) - at(px - 1, py)));
    }
    if (terrainSampler) {
      const [gx, gz] = gradient(x, z);
      return Math.atan2(-gz, -gx);
    }
    return rng() * Math.PI * 2;
  };

  const runScatter = (rule, pick) => {
    const res = Math.max(1, Math.round(num(gridResolution, 128)));
    const cellX = sizeX / res, cellZ = sizeZ / res;
    const density = clamp01(num(rule.density, 100) / 100 * amountOf(rule));
    const diffusion = clamp01(num(rule.diffusion, 0) / 100);
    for (let gz = 0; gz < res; gz++) {
      for (let gx = 0; gx < res; gx++) {
        let x = x1 + (gx + rng()) * cellX;
        let z = z1 + (gz + rng()) * cellZ;
        if (!inHalf(x, z)) continue;
        if (diffusion > 0) {
          x = x * (1 - diffusion) + (x1 + rng() * sizeX) * diffusion;
          z = z * (1 - diffusion) + (z1 + rng() * sizeZ) * diffusion;
          if (mirror && !inHalf(x, z)) [x, z] = mirror.twin(x, z);
        }
        if (rng() > density * maskFactor(rule.channelPrefs, x, z)) continue;
        if (terrainSampler && slopeAt(x, z) > MAX_REST_DEG + 20) continue;
        const entry = pick(rng);
        const dep = sample('deposition', x, z);
        const scale = dep != null ? 0.5 + dep * 1.25 : 1;
        const heading = downslope(x, z) + Math.PI / 2 + (rng() - 0.5) * (Math.PI / 3);
        place(rule, x, z, radiusOf(rule, entry) * scale, entry, heading, scale);
      }
    }
  };

  for (const raw of rules) {
    const rule = withRuleDefaults(raw);
    const paths = (rule.blueprintPaths || []).filter(p => p && p.trim());
    if (paths.length === 0) continue;
    const pick = blueprintPool(paths, massOf);
    if (rule.style === 'scatter') runScatter(rule, pick);
    else runRockfall(rule, pick);
  }

  return { markers, warnings };
}
