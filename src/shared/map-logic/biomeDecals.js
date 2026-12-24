/**
 * Which decals belong to a biome, and what they become in another one.
 *
 * A map carries hundreds to thousands of colour decals: bushes, boulders, mud,
 * scattered stones. They lie over the ground textures, so a map whose layers
 * turned to sand kept its green bushes and grey boulders and looked wrong
 * whatever the preset. Each stock decal is one of the kinds below, by its file
 * name, and takes the preset's decal of the same kind. Position, rotation and
 * size stay.
 *
 * Left alone: normal decals (they carry shape, no colour), the map's own decals,
 * tarmacs and roads, and anything whose name says nothing.
 *
 * Pure: no React, no IPC. Also read by electron/cli.js.
 */

export const DECAL_KINDS = [
  { id: 'scorch', patterns: [/scorch/] },
  { id: 'tracks', patterns: [/tread/, /track/, /tatr\d/] },
  { id: 'rubble', patterns: [/scatterstone/, /rockground/, /splat/, /rockk?07/, /lavarock0[5-7]/, /cryst_rock0[56]/, /tund_crack/, /crystcrack/] },
  { id: 'plant',  patterns: [/bush/, /eg_trans/, /plants/, /iris/, /thatch/, /fern/, /ground003/, /patch(cool|warm)/, /eg_path/, /p_bs/, /crys_surface/, /crev/, /cryst00/, /scum/] },
  { id: 'reef',   patterns: [/kelp/, /coral/, /choral/, /greef/, /lill?ypad/] },
  { id: 'ground', patterns: [/ground/, /mud/, /patch/, /e_dl\d/, /p_bm\d/, /sand/, /melt/, /ashedge/, /des_rock0[1345]/, /rb_rock01/, /tund_tundra/] },
  { id: 'stone',  patterns: [/boulder/, /cliff/, /rock/, /slide/, /lava_crack/, /eg_reef/, /^ice\d*$/] },
];
export const DECAL_KIND_IDS = DECAL_KINDS.map(k => k.id);

/** A preset without its own decals of a kind takes these instead. */
const FALLBACK = { reef: 'rubble', plant: 'rubble' };

const stemOf = (p) => String(p || '').toLowerCase().split('/').pop().replace(/(_albedo)?\.dds$/, '');

/** The kind of a stock colour decal, or null when it is not a biome's. */
export function decalKind(gamePath) {
  const p = String(gamePath || '').toLowerCase();
  const stem = stemOf(p);
  // common holds the units' tarmacs and burn marks; only its bushes and rock are a biome's
  if (!/^\/env\/[^/]+\/decals\//.test(p)) return null;
  if (/^\/env\/common\//.test(p) && !/bushes|desrock/.test(stem)) return null;
  return DECAL_KINDS.find(k => k.patterns.some(rx => rx.test(stem)))?.id || null;
}

/** 'eg_boulder009_2' → { name: 'boulder', n: 9 }: the families number the same shapes alike. */
function shapeOf(gamePath) {
  const m = /([a-z]+)_?(\d+)/.exec(stemOf(gamePath).replace(/^(eg|ev|e|tr|des|rb|tund|lav|sw|cr|geo|p)_/, ''));
  return { name: m?.[1] || '', n: Number(m?.[2] || 0) };
}

/** What one decal becomes: itself if it is already the preset's, its own shape in the target family, else one by number. */
export function decalTarget(gamePath, decals) {
  const kind = decalKind(gamePath);
  if (!kind) return null;
  const list = [decals?.[kind], decals?.[FALLBACK[kind]]].find(l => l?.length);
  if (!list) return null;
  const from = String(gamePath).toLowerCase();
  if (DECAL_KIND_IDS.some(k => decals[k]?.some(p => p.toLowerCase() === from))) return null;
  const shape = shapeOf(gamePath);
  return list.find(p => { const s = shapeOf(p); return s.name === shape.name && s.n === shape.n; })
    || list[Math.max(0, shape.n - 1) % list.length];
}

/** Every colour decal of the map the preset changes: { remap: { fromLower: to }, changed, total }. */
export function planDecalSwap({ state, preset }) {
  const remap = {};
  let changed = 0;
  for (const { path, count } of state?.decals?.byPath || []) {
    const to = isObject(preset?.decals) ? decalTarget(path, preset.decals) : null;
    if (!to) continue;
    remap[path.toLowerCase()] = to;
    changed += count;
  }
  return { remap, changed, total: state?.decals?.total || 0 };
}

const isObject = (v) => !!v && typeof v === 'object';
