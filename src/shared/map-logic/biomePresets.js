/**
 * biomePresets — the biome library. **This is the file you fill in.**
 *
 * Nothing else needs touching to add a biome: drop another object into
 * BIOME_PRESETS and it appears in the tab, with its coverage measured and shown.
 *
 * ─── The one rule ────────────────────────────────────────────────────────────
 *
 * **Absent means "leave alone".** Every field at every depth is optional. A
 * preset holding nothing but `textures.rock` is valid and does exactly that — it
 * swaps rock and touches nothing else. So fill presets in passes: textures first,
 * water and lighting when you have values you like, props last.
 *
 * The flip side: an *unknown* key or a malformed value is an error, not a no-op.
 * `validatePreset()` reports those in the tab, and `electron/modules/biome.js`
 * rejects the patch — a typo must never read as success.
 *
 * ─── The fast way to fill one ─────────────────────────────────────────────────
 *
 * Don't type paths. Open a map whose look you want in the tab, read its biome,
 * check the guessed roles in the Layers section, then hit **Capture as preset**
 * in Configuration. You get a complete preset object as JSON on the clipboard —
 * paste it in here, give it an id, label, blurb and swatch, done.
 *
 * The built-in ones are composed, not captured. Captures were what they were at
 * first, and a stock map borrows freely between the env folders: the captured
 * presets shared their dirt, their water and their minimap, and on another map
 * most of them came out as the same brown. See the note above the list.
 *
 * ─── Schema ───────────────────────────────────────────────────────────────────
 *
 *   id       string   unique, kebab-case. The value persisted in user settings.
 *   label    string   what the user sees.
 *   blurb    string   one line, shown under the label.
 *   swatch   string[] 2–3 hex colours for the preset card. UI only, never written
 *                     to the map. Capture derives them from water/sun/fog.
 *
 *   textures { <role>: { albedo, normal, scale, normalScale }
 *                     | [ { … }, { … } ] }
 *     Keyed by ROLE, never by layer index — stratum 3 is rock on one map and sand
 *     on the next. Roles: base · grass · dirt · sand · gravel · rock · cliff ·
 *     snow · accent · macro  (see BIOME_ROLES in Shared/MapLogic/biomeLogic.js).
 *     A role may hold ONE object (every layer of that role gets it) or an ARRAY
 *     of variants (the nth layer of that role gets the nth entry, the last entry
 *     repeating). Real maps carry two or three subtly different grasses, and a
 *     single texture per role would flatten them — that is what variants are for.
 *     `macro` is textures[9], the map-wide overlay, and has no normal.
 *     `scale`/`normalScale` are the tiling the texture looks best with. "Keep this
 *     map's tiling" leaves the map its own, within half and double of these.
 *     Always give `base` a value: it is the layer that shows everywhere.
 *
 *   decals   { <kind>: [game path, …] }
 *     Kinds: stone · rubble · plant · ground · tracks · reef · scorch
 *     (biomeDecals.js). A colour decal of the map becomes the list's decal of the
 *     same shape and number, else one of the list by its number. A kind left out
 *     leaves those decals alone, except plant and reef, which take rubble.
 *
 *   water    { surfaceColor:[r,g,b], colorLerp:[a,b], refractionScale, fresnelBias,
 *              fresnelPower, unitReflection, skyReflection, sunShininess,
 *              sunStrength, sunDirection:[x,y,z], sunColor:[r,g,b], sunReflection,
 *              sunGlow, texPathCubeMap, texPathWaterRamp, waveNormalRepeats:[4],
 *              waveTextures:[{ path, movement:[u,v] } × 4] }
 *     Water *level* (elevation / elevationDeep / elevationAbyss) is not patchable
 *     — it is map geometry, and moving it would re-flood the terrain.
 *
 *   lighting { lightingMultiplier, sunDirection:[x,y,z], sunAmbience:[r,g,b],
 *              sunColor:[r,g,b], shadowFillColor:[r,g,b], specularColor:[4],
 *              bloom, fogColor:[r,g,b], fogStart, fogEnd }
 *     specularColor is only written to maps on the game's own shaders; on FAF's
 *     Terrain2xx/3xx/4xx the field holds the layers' blend settings (biomeLogic.js,
 *     lightingFor).
 *     Colour channels routinely exceed 1.0 in FA — that is intended, not a bug.
 *     Leave fogStart/fogEnd out unless you mean them: they scale with map size.
 *
 *   skybox   { horizonColor:[r,g,b], zenithColor:[r,g,b], midColor:[r,g,b],
 *              cirrusColor:[r,g,b], cirrusMultiplier, cirrusTexture, albedo,
 *              glow, decalGlowMultiplier }
 *     Needs a v60 map. Dome geometry is not patchable — it scales with map size.
 *
 *   env      { backgroundPath, skyCubePath }   the sky the terrain reflects
 *   minimap  { miniMapDeepWaterColor, miniMapContourColor, miniMapShoreColor,
 *              miniMapLandStartColor, miniMapLandEndColor }  — 8 hex digits, bbggrraa
 *
 *   props    { family, overrides }
 *     `family` is an env folder under /env/ that the prop scan found, i.e. one of
 *     crystalline · desert · evergreen · geothermal · lava · redrocks · swamp ·
 *     tropical · tundra. The swap maps tree→tree and rock→rock inside that family;
 *     it never invents assets, so a family with no trees is reported, not faked.
 *     `overrides: { '<source .bp path, lowercase>': '<target .bp path>' }` pins
 *     individual blueprints when the automatic match picks something you dislike.
 */

// ─── Shorthand ────────────────────────────────────────────────────────────────

/** 'tropical/trgrass002', 12, 'tropical/tr_grasshills_normal' → one texture entry. */
const T = (albedo, scale, normal, normalScale = scale) => {
  const [family, name] = albedo.split('/');
  const entry = { albedo: `/env/${family}/layers/${name}_albedo.dds`, scale };
  if (normal) {
    const [nf, nn] = normal.split('/');
    entry.normal = `/env/${nf}/layers/${nn}.dds`;
    entry.normalScale = normalScale;
  }
  return entry;
};

/** Decals of one family: D('desert', 'des_boulder005 des_boulder006') → game paths. */
const D = (family, names) => names.split(' ').map(n => `/env/${family}/decals/${n}_albedo.dds`);
/** The ten burn marks every family has. */
const SCORCH = (stem) => {
  const [family, name] = stem.split('/');
  return D(family, Array.from({ length: 10 }, (_, i) => `${name}_${String(i + 1).padStart(3, '0')}`).join(' '));
};

/** The .scmap stores the minimap colours as bbggrraa. */
const bgr = (hex) => `${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}ff`.toLowerCase();
const minimap = (deep, shore, low, high, contour = '#707070') => ({
  miniMapDeepWaterColor: bgr(deep), miniMapContourColor: bgr(contour), miniMapShoreColor: bgr(shore),
  miniMapLandStartColor: bgr(low), miniMapLandEndColor: bgr(high),
});

const SUN_ON_WATER = [0.0995, -0.9626, 0.2519];
const ENV = '/textures/environment/';
const RAMP = '/textures/engine/waterramp';

/** The two wave sets the stock maps use: a lagoon's ripple and an open sea. */
const CALM = {
  waveNormalRepeats: [0.05, 0.05, 0.1, 0.8],
  waveTextures: [
    { path: '/textures/engine/waves000.dds', movement: [-0.0052, 0.0295] },
    { path: '/textures/engine/waves.dds',    movement: [-0.0025, 0.0043] },
    { path: '/textures/engine/waves001.dds', movement: [0.0014, 0.0079] },
    { path: '/textures/engine/waves001.dds', movement: [0.0005, 0.0009] },
  ],
};
const OPEN = {
  waveNormalRepeats: [0.0009, 0.009, 0.05, 0.5],
  waveTextures: [
    { path: '/textures/engine/waves.dds', movement: [0.5, -0.95] },
    { path: '/textures/engine/waves.dds', movement: [0.05, -0.095] },
    { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
    { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
  ],
};
const water = (o) => ({
  refractionScale: 0.375, fresnelBias: 0.12, fresnelPower: 1.5, unitReflection: 0.5, skyReflection: 0.8,
  sunShininess: 60, sunStrength: 6, sunDirection: SUN_ON_WATER, sunReflection: 3, sunGlow: 0.12, ...o,
});
const sky = (o) => ({
  midColor: [0, 0, 0], cirrusMultiplier: 1.8, cirrusTexture: `${ENV}cirrus000.dds`,
  albedo: `${ENV}Decal_test_Albedo003.dds`, glow: `${ENV}Decal_test_Glow003.dds`, decalGlowMultiplier: 0.1, ...o,
});
const env = (cube) => ({ backgroundPath: `${ENV}blackbackground.dds`, skyCubePath: `${ENV}${cube}.dds` });

/** An overlay that covers nothing (alpha 0): the ground keeps its own colour. */
const NO_MACRO = T('common/none', 128);

export const BIOME_PRESETS = [
  // Every preset owns one part of the colour circle and one light. Within it the
  // roles step in brightness, so the layers of a map stay apart: base and sand
  // light, grass the biome's colour, dirt its darker or warmer neighbour, rock and
  // cliff the darkest. Most maps paint several layers of one kind, so grass, dirt,
  // rock and sand carry variants that differ on purpose.
  // The textures are ones that hold up tiled over a whole map; the game also ships
  // some with a stripe or a blot that shows at every repeat (sw_rocky, des_rock04) or
  // of one flat colour (cr_05_01). The tiling follows how visibly it repeats: 8 for a
  // plain sand up to 20 for a rock with strong shapes. The normals are the ones real
  // maps pair the texture with.
  // No two entries of a preset share albedo and normal: that is how a map's roles
  // are read back once a preset is on it (biomeLogic.js, rolesOfAppliedPreset).
  // evergreen's overlay macrotexture000/001 is olive: only the green biomes use it.
  {
    id: 'tropical',
    label: 'Tropical',
    blurb: 'Deep jungle green, wet black rock, coral shallows.',
    swatch: ['#1f6b2e', '#e4ddc4', '#12b4d6'],
    textures: {
      base: T('tropical/trop_sand', 8, 'desert/des_sandlight_normal'),
      sand: [
        T('tropical/trop_sand', 8, 'tropical/trop_sand_normal'),
        T('tropical/drysand002', 8, 'tundra/tund_sandlight_normal'),
        T('tropical/drysand001', 8, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('tropical/trbush_moss', 8, 'tropical/trbush_moss_normal'),
        T('tropical/trgrass002', 8, 'evergreen2/eg_grass002_normal'),
        T('tropical/trgrass006', 10, 'evergreen/rockmed_normals'),
        T('tropical/trgrass004', 8, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('tropical/trtrans003', 10, 'evergreen/dirt001_normals'),
        T('tropical/trrawground01', 12, 'tropical/drysand001_normals'),
        T('tropical/tr_ground001', 8, 'tropical/trbush_moss_normal'),
        T('tropical/trgrass006', 10, 'evergreen/dirt001_normals'),
      ],
      rock: [
        T('tropical/trrock003', 14, 'evergreen2/evrock006_normal'),
        T('tropical/trrock006', 20, 'tropical/trrock006_normal'),
        T('tropical/trrock002', 14, 'evergreen2/evrock006_normal'),
      ],
      cliff: T('tropical/trrock007', 20, 'tropical/trrock006_normal'),
      gravel: [
        T('tropical/tr_ground001', 8, 'evergreen/dirt001_normals'),
        T('tropical/drysand002', 8, 'tropical/drysand001_normals'),
      ],
      snow: T('tropical/drysand001', 8, 'tundra/tund_sandlight_normal'),
      accent: T('tropical/tr_reef_coral2', 16, 'tropical/tr_reef_coral_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('tropical', 'tr_boulder003 tr_boulder006 tr_boulder007 tr_boulder009 trrockage001 trrockage002 trrockage003 trrockage004 trrockage005 trrockage006')],
      rubble: [...D('evergreen2', 'eg_scatterstones001 eg_scatterstones002 eg_scatterstones003 eg_scatterstones004')],
      plant: [...D('tropical', 'trbush001 trbush002 trbush003 trbush004 trbush005 trbush006 trbush007 trbush008 trbush009 trbush010')],
      ground: [...D('tropical', 'trrawground01 trrawground02 trrawground03 trrawground04')],
      tracks: [...D('tropical', 'trtreads01 trtreads02 trtreads03')],
      reef: [...D('tropical', 'tr_coral002 choral02-b')],
      scorch: SCORCH('tropical/scorch_tropical'),
    },
    water: water({
      surfaceColor: [0.05, 0.75, 1.1], colorLerp: [0, 0.03], fresnelBias: 0.14, skyReflection: 0.68,
      sunShininess: 79, sunStrength: 3.9, sunColor: [0.52, 0.4741, 0.35], sunReflection: 2.02,
      texPathCubeMap: `${ENV}skycube_tropical01a.dds`, texPathWaterRamp: `${RAMP}_tropical02.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.6, sunDirection: [-0.6601, 0.7071, -0.2534],
      sunAmbience: [0.02, 0.05, 0.05], sunColor: [1.5, 1.42, 1.15], shadowFillColor: [0.2, 0.32, 0.36],
      specularColor: [0.39, 0.39, 0.39, 0], bloom: 0.03, fogColor: [0.55, 0.74, 0.76],
    },
    skybox: sky({ horizonColor: [0.62, 0.86, 0.86], zenithColor: [0, 0.45, 0.75], cirrusColor: [1.16, 1.16, 1.2] }),
    env: env('skycube_tropical01a'),
    minimap: minimap('#0b3f7a', '#35c4dc', '#1f5a2a', '#8fce7a'),
    props: { family: 'tropical' },
  },
  {
    id: 'paradise',
    label: 'Paradise',
    blurb: 'Bright meadow, white beaches, clear lagoon blue.',
    swatch: ['#7fae2a', '#f2ecd8', '#3fe0ea'],
    textures: {
      base: T('desert/des_sandmed01', 10, 'desert/des_sandlight_normal'),
      sand: [
        T('desert/des_sandmed01', 10, 'tundra/tund_sandlight_normal'),
        T('paradise/sandmed', 12, 'paradise/sandmed_normals'),
      ],
      grass: [
        T('evergreen2/evtrans03', 12, 'evergreen2/evtrans02_normals'),
        T('evergreen2/evtrans02', 12, 'evergreen2/evtrans01_normals'),
        T('evergreen2/evgrass008', 8, 'evergreen2/eg_grass002_normal'),
        T('evergreen2/evgrass004', 8, 'evergreen/grass001_normals'),
      ],
      dirt: [
        T('paradise/sand000', 8, 'paradise/sand000_normals'),
        T('paradise/dirt000', 10, 'paradise/dirt000_normals'),
        T('desert/des_sandmed01', 10, 'desert/des_rock_normal'),
        T('evergreen2/evtrans03', 12, 'evergreen/grass000_normals'),
      ],
      rock: [
        T('evergreen2/evrock008', 14, 'evergreen2/evrock007_normal'),
        T('evergreen/sandrock', 14, 'tundra/tund_sandlight_normal'),
        T('paradise/rock001', 14, 'evergreen2/evrock006_normal'),
      ],
      cliff: T('evergreen2/evrock007', 18, 'swamp/sw_rocky_01_normals'),
      gravel: [
        T('evergreen2/eg_gravel005', 12, 'tundra/tund_sandlight_normal'),
        T('evergreen/sandrock', 10, 'evergreen/dirt001_normals'),
      ],
      snow: T('paradise/sandmed', 12, 'paradise/sand000_normals'),
      accent: T('evergreen2/evhostas001', 8, 'evergreen2/eg_gravel2_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('evergreen2', 'eg_boulder001 eg_boulder002 eg_boulder003 eg_boulder006 eg_boulder007 eg_boulder008 eg_boulder009 eg_cliff01 eg_cliff02 eg_cliff03 eg_cliff04')],
      rubble: [...D('evergreen2', 'eg_scatterstones001 eg_scatterstones002 eg_scatterstones003 eg_scatterstones004')],
      plant: [...D('evergreen2', 'eg_patchwarm001 eg_trans002 eg_trans003 eg_trans005 eg_trans006 eg_patchcool001')],
      ground: [...D('tropical', 'trrawground03 trrawground05'), ...D('evergreen', 'p_bm004 e_dl002')],
      tracks: [...D('tropical', 'trtreads01 trtreads02 trtreads03')],
      reef: [...D('tropical', 'tr_coral002 choral02-b')],
      scorch: SCORCH('tropical/scorch_tropical'),
    },
    water: water({
      surfaceColor: [0.3, 1.2, 1.35], colorLerp: [0, 0.05], fresnelBias: 0.08, skyReflection: 0.6,
      sunShininess: 79, sunStrength: 3.9, sunColor: [0.52, 0.4741, 0.39], sunReflection: 2.02,
      texPathCubeMap: `${ENV}skycube_evergreen01a.dds`, texPathWaterRamp: `${RAMP}.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.7, sunDirection: [0.3522, 0.7, 0.6212],
      sunAmbience: [0.05, 0.05, 0.05], sunColor: [1.35, 1.3, 1.2], shadowFillColor: [0.39, 0.45, 0.6],
      specularColor: [0.3, 0, 0, 0], bloom: 0.06, fogColor: [0.72, 0.83, 0.9],
    },
    skybox: sky({ horizonColor: [0.75, 0.9, 0.95], zenithColor: [0.12, 0.45, 0.85], cirrusColor: [1.2, 1.2, 1.25] }),
    env: env('skycube_evergreen01a'),
    minimap: minimap('#1a6fb0', '#6fe6ee', '#6f9c2c', '#f2ecd0'),
    props: { family: 'tropical' },
  },
  {
    id: 'evergreen',
    label: 'Evergreen',
    blurb: 'Temperate forest floor, cool grey rock, dark lakes.',
    swatch: ['#3e5a24', '#8d8876', '#1d3f52'],
    textures: {
      base: T('evergreen2/ev_reef_sand', 12, 'tundra/tund_sandlight_normal'),
      sand: [
        T('evergreen2/ev_reef_sand', 12, 'evergreen2/eg_gravel_normal'),
        T('evergreen/sandlight', 8, 'evergreen/sandlight_normals'),
      ],
      grass: [
        T('evergreen2/evgrass004', 8, 'evergreen/grass001_normals'),
        T('evergreen2/evgrass003', 10, 'evergreen2/eg_grass002_normal'),
        T('evergreen2/evgrass005', 8, 'evergreen2/evtrans01_normals'),
        T('evergreen2/evgrass008', 8, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('evergreen2/eg_dirt003', 12, 'evergreen/sandlight002_normals'),
        T('evergreen2/eg_dirt001', 10, 'evergreen2/eg_gravel2_normal'),
        T('evergreen2/eg_gravel01', 12, 'evergreen2/eg_grass002_normal'),
        T('evergreen2/eg_dirt002', 10, 'evergreen2/eg_gravel2_normal'),
      ],
      rock: [
        T('evergreen2/evrock008', 14, 'evergreen2/evrock007_normal'),
        T('evergreen2/evrock007', 16, 'swamp/sw_rocky_01_normals'),
        T('evergreen2/evrock006', 20, 'evergreen2/evrock006_normal'),
      ],
      cliff: T('evergreen2/evrock006', 20, 'evergreen2/evrock007_normal'),
      gravel: [
        T('evergreen2/eg_gravel005', 12, 'tundra/tund_sandlight_normal'),
        T('evergreen2/eg_gravel', 12, 'evergreen2/evrock007_normal'),
      ],
      snow: T('evergreen/snow001', 10, 'evergreen/snow001_normals'),
      accent: T('evergreen2/evhostas001', 8, 'evergreen2/eg_gravel2_normal'),
      macro:  T('evergreen/macrotexture000', 128),
    },
    decals: {
      stone: [...D('evergreen2', 'eg_boulder001 eg_boulder002 eg_boulder003 eg_boulder004 eg_boulder005 eg_boulder006 eg_boulder007 eg_boulder008 eg_boulder009 eg_cliff01 eg_cliff02 eg_cliff03 eg_cliff04')],
      rubble: [...D('evergreen2', 'eg_scatterstones001 eg_scatterstones002 eg_scatterstones003 eg_scatterstones004')],
      plant: [...D('evergreen2', 'eg_bush008 eg_bush009 eg_bush010 eg_bush011 eg_bush008a eg_bush009a eg_bush010a eg_bush011a eg_trans001 eg_trans002 eg_trans003 eg_trans004 eg_trans005 eg_trans006 eg_patchcool001 eg_patchwarm001')],
      ground: [...D('evergreen2', 'eg_mudder01 eg_mudder02 eg_mudder03 eg_mudder04 eg_mudder05 eg_ground001 eg_ground002 eg_patchdry001 eg_patchdry002')],
      tracks: [...D('evergreen2', 'eg_tracks01 eg_tracks02 eg_tracks03 eg_tracks04 eg_tracks05 eg_tracks06')],
      reef: [...D('evergreen2', 'eg_kelp001 eg_kelp002 eg_kelp003')],
      scorch: SCORCH('evergreen/scorch_evergreen'),
    },
    water: water({
      surfaceColor: [0.05, 0.3, 0.5], colorLerp: [0.02, 0.15], skyReflection: 1.1,
      sunShininess: 50, sunStrength: 8, sunColor: [0.8, 0.65, 0.5], sunReflection: 4,
      texPathCubeMap: `${ENV}skycube_evergreen05a.dds`, texPathWaterRamp: `${RAMP}_eg.dds`, ...OPEN,
    }),
    lighting: {
      lightingMultiplier: 1.5, sunDirection: [-0.4, 0.68, 0.6144],
      sunAmbience: [0.03, 0.04, 0.05], sunColor: [1.4, 1.36, 1.28], shadowFillColor: [0.32, 0.36, 0.48],
      specularColor: [0.2, 0, 0, 0], bloom: 0.05, fogColor: [0.5, 0.57, 0.62],
    },
    skybox: sky({ horizonColor: [0.58, 0.68, 0.74], zenithColor: [0.14, 0.36, 0.62], cirrusColor: [0.97, 0.97, 0.97] }),
    env: env('skycube_evergreen05a'),
    minimap: minimap('#12304a', '#3d7f8c', '#3a5426', '#a5ad84'),
    props: { family: 'evergreen' },
  },
  {
    id: 'autumn',
    label: 'Autumn',
    blurb: 'Golden grass, rust-red leaf litter, low amber sun.',
    swatch: ['#c49a48', '#8a4426', '#33405e'],
    // No stock map ships an autumn; composed from the warm layers of five folders.
    textures: {
      base: T('paradise/sand000', 8, 'paradise/sand000_normals'),
      sand: [
        T('paradise/sand000', 8, 'red barrens/rb_sandwet_normal'),
        T('desert/des_sandmed02', 10, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('tundra/tund_grass', 10, 'tundra/tund_sandlight_normal'),
        T('evergreen/grass000', 8, 'evergreen/grass000_normals'),
        T('paradise/dirt001', 12, 'tundra/tund_sandlight_normal'),
        T('red barrens/rb_gravel01', 8, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('desert/des_sanddark02', 8, 'desert/des_sanddark_normal'),
        T('red barrens/rb_gravel01', 8, 'evergreen/dirt001_normals'),
        T('tundra/_tundradirt001', 12, 'evergreen2/evrock006_normal'),
        T('paradise/grass001', 8, 'evergreen/dirt001_normals'),
      ],
      rock: [
        T('evergreen2/evrock007c', 14, 'evergreen2/evrock007_normal'),
        T('evergreen2/evrock006c', 20, 'evergreen2/evrock006_normal'),
        T('evergreen/rocklight', 14, 'desert/des_rock03a_normal'),
      ],
      cliff: T('evergreen2/evrock006c', 20, 'evergreen2/evrock007_normal'),
      gravel: [
        T('tundra/_tundradirt001', 12, 'evergreen/dirt001_normals'),
        T('evergreen2/eg_gravel003', 12, 'evergreen/dirt001_normals'),
      ],
      snow: T('evergreen/snow001', 10, 'evergreen/snow001_normals'),
      accent: T('paradise/dirt001', 12, 'evergreen2/evrock006_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('evergreen2', 'eg_boulder007_2 eg_boulder008_2 eg_boulder009_2 eg_boulder008dk_2')],
      rubble: [...D('evergreen2', 'eg_scatterstones001 eg_scatterstones002 eg_scatterstones003 eg_scatterstones004')],
      plant: [...D('common', 'desbushes02 desbushes'), ...D('evergreen2', 'eg_ground001 eg_ground002 eg_patchdry001')],
      ground: [...D('evergreen', 'e_dl001'), ...D('evergreen2', 'eg_mudder03 eg_patchdry001 eg_mudder01 eg_patchdry002')],
      tracks: [...D('evergreen2', 'eg_tracks03 eg_tracks04 eg_tracks05 eg_tracks06')],
      reef: [...D('evergreen2', 'eg_kelp001 eg_kelp002 eg_kelp003')],
      scorch: SCORCH('evergreen/scorch_evergreen'),
    },
    water: water({
      surfaceColor: [0.16, 0.22, 0.4], colorLerp: [0.05, 0.2], skyReflection: 1,
      sunShininess: 40, sunStrength: 9, sunColor: [1, 0.6, 0.28], sunReflection: 5,
      texPathCubeMap: `${ENV}skycube_evergreen03a.dds`, texPathWaterRamp: `${RAMP}_evergreen02.dds`, ...OPEN,
    }),
    lighting: {
      lightingMultiplier: 1.5, sunDirection: [-0.6, 0.46, 0.6545],
      sunAmbience: [0.03, 0.02, 0.02], sunColor: [1.6, 1.36, 0.95], shadowFillColor: [0.38, 0.36, 0.5],
      specularColor: [0.2, 0, 0, 0], bloom: 0.08, fogColor: [0.78, 0.58, 0.4],
    },
    skybox: sky({ horizonColor: [0.86, 0.6, 0.36], zenithColor: [0.24, 0.32, 0.55], cirrusColor: [1.3, 0.9, 0.62] }),
    env: env('skycube_evergreen03a'),
    minimap: minimap('#1f2a4c', '#5a6690', '#7a3e20', '#e0a850'),
    // No /env/autumn in FA — evergreen carries the deciduous trees.
    props: { family: 'evergreen' },
  },
  {
    id: 'desert',
    label: 'Desert',
    blurb: 'Pale dunes, layered sandstone, green oasis water.',
    swatch: ['#e0c48c', '#a87a4a', '#1f5f5a'],
    textures: {
      base: T('desert/des_sandmed', 10, 'desert/des_sandlight_normal'),
      sand: [
        T('desert/des_sandmed', 10, 'desert/des_sandmed_normal'),
        T('desert/des_sanddark', 8, 'desert/des_sandlight_normal'),
        T('desert/des_sandlight', 8, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('desert/des_sandmed01', 10, 'desert/des_sandlight_normal'),
        T('desert/des_sandmed02', 10, 'desert/des_sandlight_normal'),
        T('desert/des_gravel01', 10, 'desert/des_gravel_normal'),
        T('desert/des_rock02', 12, 'desert/des_sandlight_normal'),
      ],
      dirt: [
        T('desert/des_sanddark', 8, 'desert/des_sanddark_normal'),
        T('desert/des_sanddark02', 8, 'desert/des_sanddark_normal'),
        T('desert/des_gravel', 12, 'desert/des_gravel_normal'),
        T('desert/des_rock06', 10, 'desert/des_rock_normal'),
      ],
      rock: [
        T('desert/des_rock05', 16, 'desert/des_rock_normal'),
        T('desert/des_rock06', 14, 'desert/des_rock03a_normal'),
        T('desert/des_rock01', 16, 'desert/des_rock_normal'),
      ],
      cliff: T('desert/des_rock05', 18, 'desert/des_rock03a_normal'),
      gravel: [
        T('desert/des_gravel01', 10, 'desert/des_sandlight_normal'),
        T('desert/des_gravel', 12, 'desert/des_rock03a_normal'),
      ],
      snow: T('desert/des_sandlight', 8, 'desert/des_sandmed_normal'),
      accent: T('desert/des_rock02', 12, 'evergreen2/evrock006_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('desert', 'des_boulder005 des_boulder006 des_boulder007 des_boulder008 des_boulder009 des_boulder011 des_cliff01 des_cliff02 des_cliff03')],
      rubble: [...D('desert', 'des_rockground des_rockground2 des_rockground3')],
      plant: [...D('common', 'desbushes desbushes02')],
      ground: [...D('desert', 'des_rock01 des_rock03 des_rock04')],
      tracks: [...D('desert', 'des_treadmarkcu01 des_treadmarkcu02 des_treadmarkcu03 des_treadmarknd01 des_treadmarknd02 des_treadmarknd03 des_treadmarkst01 des_treadmarkst02 des_treadmarkst03 des_treadmarkst04 des_treadmarkst05')],
      scorch: SCORCH('desert/scorch_desert'),
    },
    water: water({
      surfaceColor: [0.08, 0.42, 0.38], colorLerp: [0.02, 0.15], skyReflection: 0.9,
      sunShininess: 50, sunStrength: 7, sunColor: [0.9, 0.7, 0.45], sunReflection: 4,
      texPathCubeMap: `${ENV}skycube_desert01a.dds`, texPathWaterRamp: `${RAMP}_eg.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.45, sunDirection: [-0.5043, 0.5736, 0.6455],
      sunAmbience: [0, 0, 0], sunColor: [1.6, 1.46, 1.12], shadowFillColor: [0.32, 0.3, 0.48],
      specularColor: [0.3, 0, 0, 0], bloom: 0.06, fogColor: [0.86, 0.76, 0.58],
    },
    skybox: sky({ horizonColor: [0.9, 0.8, 0.62], zenithColor: [0.34, 0.56, 0.78], cirrusColor: [1.1, 0.95, 0.75] }),
    env: env('skycube_desert01a'),
    minimap: minimap('#123c40', '#3f9088', '#b0844c', '#f0dcae'),
    props: { family: 'desert' },
  },
  {
    id: 'redrocks',
    label: 'Red Barrens',
    blurb: 'Iron-red rock and orange cracked clay, black water, no green at all.',
    swatch: ['#a8401c', '#d9662a', '#1a1a24'],
    textures: {
      base: T('red barrens/rb_sand', 10, 'red barrens/rb_sand_normal'),
      sand: [
        T('red barrens/rb_sand', 10, 'desert/des_sandlight_normal'),
        T('red barrens/rb_sandwet01', 10, 'desert/des_sandlight_normal'),
        T('desert/des_rock02', 12, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('red barrens/rb_sand', 10, 'red barrens/rb_sandwet_normal'),
        T('red barrens/rb_redmud', 12, 'red barrens/rb_redmud_normal'),
        T('red barrens/rb_gravel01', 8, 'evergreen2/eg_grass002_normal'),
        T('red barrens/rb_cracked', 12, 'red barrens/rb_cracked_normal'),
      ],
      dirt: [
        T('red barrens/rb_cracked', 12, 'evergreen/grass001_normals'),
        T('red barrens/rb_sandwet', 8, 'evergreen/dirt001_normals'),
        T('red barrens/rb_cracked02', 8, 'red barrens/rb_cracked02_normal'),
        T('red barrens/rb_redmud', 12, 'red barrens/rb_cracked02_normal'),
      ],
      rock: [
        T('red barrens/rb_rock06', 14, 'red barrens/rb_rock_normal'),
        T('red barrens/rb_rock07', 16, 'red barrens/rb_rock_normal'),
        T('red barrens/rb_rock08', 14, 'red barrens/rb_rock_normal'),
      ],
      cliff: T('red barrens/rb_rock06', 18, 'red barrens/rb_rock06_normal'),
      gravel: [
        T('red barrens/rb_rock08', 10, 'red barrens/rb_rock09_normal'),
        T('red barrens/rb_gravel01', 8, 'evergreen/dirt001_normals'),
      ],
      snow: T('desert/des_rock02', 12, 'tundra/tund_snow_normal'),
      accent: T('red barrens/rb_cracked02', 8, 'red barrens/rb_redmud_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('red barrens', 'rb_cliff01 rb_cliff02 rb_cliff03 rb_rock02')],
      rubble: [...D('red barrens', 'rb_rockground rb_rockground2')],
      ground: [...D('red barrens', 'rb_rock01')],
      tracks: [...D('red barrens', 'rb_treadmarkcu01 rb_treadmarkcu02 rb_treadmarkcu03 rb_treadmarknd01 rb_treadmarknd02 rb_treadmarknd03 rb_treadmarkst01 rb_treadmarkst02 rb_treadmarkst03 rb_treadmarkst04 rb_treadmarkst05')],
      scorch: SCORCH('redrocks/scorch_redrocks'),
    },
    water: water({
      surfaceColor: [0.08, 0.07, 0.12], colorLerp: [0.05, 0.3], fresnelBias: 0.02, fresnelPower: 1.3, unitReflection: 1, skyReflection: 0.73,
      sunShininess: 20, sunStrength: 4, sunColor: [0.8, 0.5, 0.4], sunReflection: 1.83, sunGlow: 0.083,
      texPathCubeMap: `${ENV}skycube_redrocks08a.dds`, texPathWaterRamp: `${RAMP}_redrock01.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.6, sunDirection: [-0.6, 0.62, -0.5054],
      sunAmbience: [0.02, 0, 0], sunColor: [1.42, 1.16, 0.98], shadowFillColor: [0.4, 0.32, 0.42],
      specularColor: [0.15, 0, 0, 0], bloom: 0.04, fogColor: [0.68, 0.32, 0.2],
    },
    skybox: sky({ horizonColor: [0.82, 0.4, 0.26], zenithColor: [0.42, 0.14, 0.1], cirrusColor: [1.6, 0.9, 0.7] }),
    env: env('skycube_redrocks08a'),
    minimap: minimap('#14141e', '#4a4450', '#7a2812', '#e07a3c'),
    props: { family: 'redrocks' },
  },
  {
    id: 'tundra',
    label: 'Tundra',
    blurb: 'Snow patches on moss and brown thaw, thin pale sun.',
    swatch: ['#8c8a64', '#e2e2dc', '#3f7378'],
    textures: {
      base: T('evergreen/sandlight002', 10, 'evergreen/sandlight_normals'),
      sand: [
        T('evergreen/sandlight002', 10, 'evergreen/sandlight002_normals'),
        T('evergreen/sandlight', 8, 'evergreen/sandlight_normals'),
      ],
      grass: [
        T('evergreen2/evgrass007', 8, 'tropical/trop_rock_normal'),
        T('tundra/tund_sandlight2', 10, 'tundra/tund_sandlight_normal'),
        T('tundra/tund_grass', 10, 'tundra/tund_sandlight_normal'),
        T('tundra/tundratrans004b', 16, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('tundra/tund_melt003', 8, 'evergreen/dirt001_normals'),
        T('tundra/_tundradirt001', 12, 'evergreen2/evrock006_normal'),
        T('tundra/tund_melt002', 10, 'tundra/tund_sandlight_normal'),
        T('tundra/tund_sandlight2', 10, 'tundra/tund_sandlight2_normal'),
      ],
      rock: [
        T('evergreen2/evrock005', 20, 'evergreen2/evrock006_normal'),
        T('tundra/tund_rock03', 14, 'tundra/tund_ice003_normal'),
        T('tundra/tund_rock02', 14, 'evergreen2/evrock006_normal'),
      ],
      cliff: T('evergreen2/evrock005', 20, 'evergreen2/evrock007_normal'),
      gravel: [
        T('tundra/tund_gravil', 12, 'tundra/tund_rock_normal'),
        T('tundra/tund_ice003', 12, 'tundra/tund_ice003_normal'),
      ],
      snow: [
        T('tundra/tund_sandlight2', 10, 'tundra/tund_snow_normal'),
        T('tundra/tund_snow', 8, 'tundra/tund_rock_normal'),
        T('tundra/tund_ice001', 10, 'tropical/trop_rock_normal'),
      ],
      accent: T('tundra/tund_ice006', 10, 'tundra/tund_ice003_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('tundra', 'tund_rock002 tund_rock005 tund_rock009 tund_rock010 tund_rock016 tund_cliff002 tund_cliff003')],
      rubble: [...D('tundra', 'tund_rockground tund_rockground2 tund_rockground3')],
      plant: [...D('common', 'desbushes desbushes02')],
      ground: [...D('tundra', 'tund_rawground_01 tund_rawground_02')],
      tracks: [...D('evergreen2', 'eg_tracks04 eg_tracks05 eg_tracks06')],
      reef: [...D('tundra', 'tund_rawground_02')],
      scorch: SCORCH('tundra/scorch_tund'),
    },
    water: water({
      surfaceColor: [0.18, 0.36, 0.42], colorLerp: [0.02, 0.15], fresnelBias: 0.05, fresnelPower: 2,
      sunStrength: 10, sunColor: [0.75, 0.7, 0.8], sunReflection: 5,
      texPathCubeMap: `${ENV}skycube_tundra02a.dds`, texPathWaterRamp: `${RAMP}_tundra.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.4, sunDirection: [-0.4, 0.45, 0.7984],
      sunAmbience: [0.04, 0.05, 0.06], sunColor: [1.4, 1.26, 1.02], shadowFillColor: [0.42, 0.48, 0.6],
      specularColor: [0.22, 0, 0, 0], bloom: 0.05, fogColor: [0.66, 0.68, 0.68],
    },
    skybox: sky({ horizonColor: [0.74, 0.74, 0.7], zenithColor: [0.3, 0.42, 0.52], cirrusColor: [0.98, 0.94, 0.9] }),
    env: env('skycube_tundra02a'),
    minimap: minimap('#1c3c4c', '#5c9c9c', '#6c684c', '#e8e8e2'),
    props: { family: 'tundra' },
  },
  {
    id: 'arctic',
    label: 'Arctic',
    blurb: 'Deep snow, blue ice, black open water.',
    swatch: ['#eef4fb', '#7da4dc', '#0e1830'],
    textures: {
      base: T('evergreen/snow001', 10, 'evergreen/snow001_normals'),
      sand: [
        T('tundra/tund_snow', 8, 'tundra/tund_rock_normal'),
        T('paradise/snow001', 10, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('evergreen/snow001', 10, 'evergreen2/eg_grass002_normal'),
        T('tundra/tund_snow', 8, 'tundra/tund_sandlight_normal'),
        T('tundra/tund_ice001', 10, 'tropical/trop_rock_normal'),
        T('paradise/snow001', 10, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('tundra/tund_ice001', 10, 'tundra/tund_ice003_normal'),
        T('tundra/tund_ice006', 10, 'tundra/tund_ice003_normal'),
        T('tundra/tund_snow', 8, 'tundra/tund_snow03_normal'),
        T('tundra/tund_ice003', 12, 'tundra/tund_ice003_normal'),
      ],
      rock: [
        T('tundra/tund_rock03', 14, 'tundra/tund_ice003_normal'),
        T('tundra/tund_melt001', 20, 'tundra/tund_rock_normal'),
        T('evergreen2/evrock005', 20, 'evergreen2/evrock006_normal'),
      ],
      cliff: T('tundra/tund_rock03', 18, 'tundra/tund_sandlight_normal'),
      gravel: [
        T('tundra/tund_ice003', 12, 'evergreen/dirt001_normals'),
        T('tundra/tund_rock03', 12, 'tundra/tund_sandlight2_normal'),
      ],
      snow: [
        T('evergreen/snow001', 10, 'tundra/tund_snow_normal'),
        T('tundra/tund_snow', 8, 'tundra/tund_sanddark_normal'),
        T('tundra/tund_ice001', 10, 'tundra/tund_sandmed_normal'),
        T('tundra/tund_ice006', 10, 'tundra/tund_sandlight_normal'),
      ],
      accent: T('tundra/tund_ice002', 16, 'tundra/tund_snow02_normal'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('tundra', 'ice07 ice10 ice11 ice21 tund_rock011 tund_rock012 tund_rock014 tund_rock015')],
      rubble: [...D('tundra', 'tund_rockground tund_rockground2 tund_rockground3')],
      plant: [...D('tundra', 'tund_sandpatch_02 tund_tundra_02 tund_sandpatch')],
      ground: [...D('tundra', 'tund_sandpatch tund_sandpatch_02')],
      tracks: [...D('tundra', 'tund_treadmark_cu01 tund_treadmark_cu02 tund_treadmark_cu03 tund_treadmark_nd01 tund_treadmark_nd02 tund_treadmark_nd03 tund_treadmark_st01 tund_treadmark_st02 tund_treadmark_st03 tund_treadmark_st04 tund_treadmark_st05')],
      scorch: SCORCH('tundra/scorch_tund'),
    },
    water: water({
      surfaceColor: [0.04, 0.08, 0.2], colorLerp: [0.05, 0.35], skyReflection: 0.9,
      sunShininess: 50, sunStrength: 9, sunColor: [0.7, 0.75, 0.9], sunReflection: 4,
      texPathCubeMap: `${ENV}skycube_tundra03a.dds`, texPathWaterRamp: `${RAMP}_evergreen02.dds`, ...OPEN,
    }),
    lighting: {
      lightingMultiplier: 1.2, sunDirection: [0.5, 0.48, 0.7208],
      sunAmbience: [0.03, 0.05, 0.1], sunColor: [1.05, 1.1, 1.25], shadowFillColor: [0.4, 0.52, 0.8],
      specularColor: [0.17, 0, 0, 0], bloom: 0.05, fogColor: [0.7, 0.8, 0.92],
    },
    skybox: sky({ horizonColor: [0.72, 0.82, 0.94], zenithColor: [0.16, 0.28, 0.5], cirrusColor: [0.9, 0.95, 1.05] }),
    env: env('skycube_tundra03a'),
    minimap: minimap('#0a1226', '#4c78b8', '#8cacd8', '#ffffff'),
    // No /env/arctic — tundra is the closest prop set.
    props: { family: 'tundra' },
  },
  {
    id: 'lava',
    label: 'Lava',
    blurb: 'Black basalt and ash, glowing seams, molten lakes.',
    swatch: ['#2b2727', '#ff5a14', '#7a1a08'],
    textures: {
      base: T('lava/macrotexture000', 8, 'lava/lav_rock09_nornals'),
      sand: [
        T('lava/macrotexture000', 8, 'desert/des_sandlight_normal'),
        T('lava/macrotexture002b', 8, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('lava/lav_cracked02b', 8, 'lava/lav_cracked02_normals'),
        T('lava/macrotexture002', 8, 'evergreen2/eg_grass002_normal'),
        T('lava/lav_ribbon', 12, 'lava/lav_ribbon_normals'),
        T('lava/lav_macrotexture000b', 8, 'tropical/trop_sand_normal'),
      ],
      dirt: [
        T('lava/lav_gravel', 8, 'lava/lav_gravel_normals'),
        T('red barrens/rb_rock', 12, 'red barrens/rb_rock_normal'),
        T('lava/lav_macrotexture000', 8, 'evergreen/dirt001_normals'),
        T('lava/lav_cracked02', 8, 'red barrens/rb_cracked02_normal'),
      ],
      rock: [
        T('lava/lav_rock05', 14, 'evergreen2/evrock006_normal'),
        T('lava/lav_rock03b', 16, 'lava/lav_rock04_normals'),
        T('lava/lav_rock02b', 14, 'lava/lav_rock09_nornals'),
      ],
      cliff: T('lava/lav_rock04', 18, 'evergreen2/evrock006_normal'),
      gravel: [
        T('lava/lav_rock02b', 10, 'evergreen/dirt001_normals'),
        T('lava/lav_ribbon01', 10, 'lava/lav_ribbon_normals'),
      ],
      snow: T('lava/macrotexture002b', 8, 'tundra/tund_snow_normal'),
      accent: T('lava/lav_lava02', 20, 'lava/lav_ribbon_normals'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('lava', 'lav_lava_cracks01 lav_lava_cracks02 lav_lava_cracks03 lav_lava_cracks04 lav_lava_cracks05 lav_lavarock01 lav_lavarock02 lav_lavarock03 lav_lavarock04')],
      rubble: [...D('lava', 'lav_lavarock05 lav_lavarock06 lav_lavarock07')],
      plant: [...D('lava', 'lav_lavarock07 lav_lavarock06')],
      ground: [...D('lava', 'lav_lava_cracks15 lav_lava_cracks09')],
      tracks: [...D('lava', 'lav_treadmark_cu01 lav_treadmark_cu02 lav_treadmark_cu03 lav_treadmark_nd01 lav_treadmark_nd02 lav_treadmark_nd03 lav_treadmark_st01 lav_treadmark_st02 lav_treadmark_st03 lav_treadmark_st04 lav_treadmark_st05')],
      scorch: SCORCH('lava/scorch_lava'),
    },
    water: water({
      surfaceColor: [1, 0.24, 0.03], colorLerp: [0.12, 0.55], fresnelBias: 0, fresnelPower: 2, unitReflection: 0.3, skyReflection: 0.12,
      sunShininess: 16, sunStrength: 3, sunColor: [1, 0.5, 0.15], sunReflection: 3, sunGlow: 0.3,
      texPathCubeMap: `${ENV}skycube_lava01a.dds`, texPathWaterRamp: `${RAMP}_redrock.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.95, sunDirection: [0.2, 0.6157, -0.7622],
      sunAmbience: [0.1, 0.07, 0.06], sunColor: [1.6, 1.4, 1.28], shadowFillColor: [0.42, 0.26, 0.24],
      specularColor: [0.1, 0, 0, 0], bloom: 0.08, fogColor: [0.2, 0.07, 0.04],
    },
    skybox: sky({ horizonColor: [0.42, 0.14, 0.06], zenithColor: [0.05, 0.03, 0.04], cirrusColor: [0.9, 0.4, 0.25], cirrusTexture: `${ENV}cirrus001_512.dds` }),
    env: env('skycube_lava01a'),
    minimap: minimap('#8a1c06', '#ff6a1c', '#1c1a1c', '#6a6266', '#4a2a22'),
    props: { family: 'lava' },
  },
  {
    id: 'swamp',
    label: 'Swamp',
    blurb: 'Dark moss, peat and ferns, haze over green-brown water.',
    swatch: ['#3a4a1e', '#7d8a5a', '#2c3420'],
    textures: {
      base: T('tropical/trop_sand', 8, 'desert/des_sandlight_normal'),
      sand: [
        T('evergreen/sandwet', 8, 'evergreen/sandlight002_normals'),
        T('tropical/trop_sand', 8, 'tropical/trop_sand_normal'),
      ],
      grass: [
        T('swamp/sw_grass_02', 8, 'evergreen2/eg_grass002_normal'),
        T('swamp/sw_sphagnum_02', 8, 'evergreen2/eg_grass002_normal'),
        T('swamp/sw_grass_03', 8, 'swamp/sw_grass_03_normals'),
        T('swamp/sw_creeper_01', 12, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('swamp/sw_mudder_03', 8, 'evergreen/dirt001_normals'),
        T('evergreen2/eg_dirt002', 10, 'evergreen2/eg_gravel2_normal'),
        T('swamp/sw_sphagnum_03', 12, 'evergreen/dirt001_normals'),
        T('tropical/trgrass005', 8, 'evergreen/dirt001_normals'),
      ],
      rock: [
        T('evergreen2/evrock002', 14, 'evergreen2/evrock007_normal'),
        T('evergreen2/evrock006b', 16, 'evergreen2/evrock006_normal'),
        T('evergreen2/evrock003', 14, 'evergreen2/evtrans01_normals'),
      ],
      cliff: T('evergreen2/evrock006b', 18, 'tundra/tund_sandlight_normal'),
      gravel: [
        T('evergreen2/eg_gravel002', 10, 'evergreen2/eg_gravel2_normal'),
        T('evergreen2/eg_gravel01', 12, 'evergreen2/eg_grass002_normal'),
      ],
      snow: T('swamp/sw_grass_01', 8, 'tundra/tund_snow_normal'),
      accent: T('swamp/sw_ferns_01', 10, 'evergreen2/evrock006_normal'),
      macro:  T('paradise/macrotexture000', 128),
    },
    decals: {
      stone: [...D('evergreen2', 'eg_boulder002dk eg_boulder007dk eg_boulder008dk'), ...D('swamp', 'swcliff01 swcliff02 swcliff03')],
      rubble: [...D('evergreen2', 'eg_scatterstones001 eg_scatterstones002 eg_scatterstones003 eg_scatterstones004')],
      plant: [...D('swamp', 'plants001 plants002 plants003 sw_iris001 sw_iris002 sw_iris003 sw_iris004 sw_iris005')],
      ground: [...D('swamp', 'mudhole001 mudhole002 mudhole003 mudhole004 mudhole005 mudhole006 mudhole007')],
      tracks: [...D('evergreen2', 'eg_tracks04 eg_tracks05 eg_tracks06')],
      reef: [...D('evergreen2', 'eg_kelp001 eg_kelp002 eg_kelp003')],
      scorch: SCORCH('swamp/scorch_swamp'),
    },
    water: water({
      surfaceColor: [0.05, 0.08, 0.04], colorLerp: [0.1, 0.45], fresnelBias: 0.05, unitReflection: 0.15, skyReflection: 0.35,
      sunShininess: 79, sunStrength: 1.5, sunColor: [0.3, 0.3, 0.2], sunReflection: 1.5, sunGlow: 0.165,
      texPathCubeMap: `${ENV}skycube_evergreen01a.dds`, texPathWaterRamp: `${RAMP}swamp02.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.9, sunDirection: [0.3, 0.56, 0.7723],
      sunAmbience: [0.08, 0.11, 0.08], sunColor: [1.3, 1.24, 0.92], shadowFillColor: [0.36, 0.46, 0.4],
      specularColor: [0.35, 0, 0, 0], bloom: 0.04, fogColor: [0.44, 0.52, 0.4],
    },
    skybox: sky({ horizonColor: [0.58, 0.64, 0.5], zenithColor: [0.28, 0.4, 0.4], cirrusColor: [0.9, 0.95, 0.85] }),
    env: env('skycube_evergreen01a'),
    minimap: minimap('#1c2410', '#4c5a2e', '#26321a', '#8c9a58'),
    props: { family: 'swamp' },
  },
  {
    id: 'geothermal',
    label: 'Geothermal',
    blurb: 'Blue-grey stone stained with sulphur, acid-yellow pools.',
    swatch: ['#6d7690', '#c8b83c', '#5e8010'],
    textures: {
      base: T('geothermal/geo_dirt_01', 16, 'evergreen2/evtrans01_normals'),
      sand: [
        T('geothermal/geo_lavalt_01', 12, 'desert/des_sandlight_normal'),
        T('geothermal/geo_lavamd_03', 16, 'geothermal/geo_lavadk_01_normals'),
      ],
      grass: [
        T('geothermal/geo_lavamd_02', 12, 'desert/des_rock_normal'),
        T('geothermal/geo_lavalt_01', 12, 'evergreen2/eg_grass002_normal'),
        T('geothermal/geo_ashley_01', 12, 'desert/des_rock_normal'),
        T('geothermal/geo_lavamd_03', 16, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('geothermal/geo_lavadk_01', 8, 'evergreen/dirt001_normals'),
        T('geothermal/geo_dirt_01', 16, 'desert/des_rock_normal'),
        T('geothermal/geo_lavamd_01', 12, 'evergreen2/evtrans02_normals'),
        T('geothermal/geo_lavalt_01', 12, 'evergreen/dirt001_normals'),
      ],
      rock: [
        T('geothermal/geo_rock002', 14, 'tundra/tund_sandlight_normal'),
        T('geothermal/geo_rock001', 20, 'tropical/trop_rock_normal'),
        T('geothermal/geo_lavadk_01', 14, 'evergreen2/evrock006_normal'),
      ],
      cliff: T('geothermal/geo_rock001', 20, 'evergreen2/evrock007_normal'),
      gravel: [
        T('geothermal/geo_lavamd_03', 16, 'evergreen/dirt001_normals'),
        T('geothermal/geo_ashley_01', 12, 'evergreen/dirt001_normals'),
      ],
      snow: T('geothermal/geo_lavalt_01', 12, 'tundra/tund_snow_normal'),
      accent: T('evergreen/dirt001', 12, 'evergreen/dirt001_normals'),
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('crystalline', 'cr_boulder005 cr_boulder006 cr_boulder011 cryst_rock03 cryst_rock04')],
      rubble: [...D('crystalline', 'cr_rockground2 cryst_rockk07')],
      plant: [...D('geothermal', 'scum001 scum003')],
      ground: [...D('crystalline', 'cr_sand01 cr_sand04')],
      tracks: [...D('geothermal', 'geo_treadmark_cu01 geo_treadmark_cu02 geo_treadmark_cu03 geo_treadmark_nd01 geo_treadmark_nd02 geo_treadmark_nd03 geo_treadmark_st01 geo_treadmark_st02 geo_treadmark_st03 geo_treadmark_st04 geo_treadmark_st05')],
      scorch: SCORCH('geothermal/scorch_geothermal'),
    },
    water: water({
      surfaceColor: [0.75, 0.8, 0.05], colorLerp: [0.05, 0.4], refractionScale: 0.211, fresnelBias: 0.02, fresnelPower: 1.2, skyReflection: 0.42,
      sunShininess: 50, sunStrength: 6, sunColor: [0.5, 0.55, 0.4], sunReflection: 4,
      texPathCubeMap: `${ENV}skycube_geothermal02a.dds`, texPathWaterRamp: `${RAMP}_lava.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.6, sunDirection: [0.65, 0.5, 0.5723],
      sunAmbience: [0.05, 0.07, 0.05], sunColor: [1.4, 1.42, 1.16], shadowFillColor: [0.26, 0.34, 0.4],
      specularColor: [0.4, 0, 0, 0], bloom: 0.05, fogColor: [0.62, 0.62, 0.46],
    },
    skybox: sky({ horizonColor: [0.72, 0.7, 0.44], zenithColor: [0.2, 0.28, 0.3], cirrusColor: [1.05, 1, 0.7] }),
    env: env('skycube_geothermal02a'),
    minimap: minimap('#2c3a06', '#9cb81c', '#4a5268', '#c4c8d6'),
    props: { family: 'geothermal' },
  },
  {
    id: 'crystalline',
    label: 'Crystalline',
    blurb: 'Indigo and lavender mineral fields, turquoise crystal rock.',
    swatch: ['#3a34a8', '#b8a4e8', '#1fb0a8'],
    textures: {
      base: T('crystalline/cr_06_01', 10, 'desert/des_sandlight_normal'),
      sand: [
        T('crystalline/cr_06_01', 10, 'desert/des_sandmed_normal'),
        T('crystalline/cr_sandwet', 8, 'crystalline/cr_sandlight_normal'),
      ],
      grass: [
        T('crystalline/crystalwerk04', 10, 'evergreen2/eg_grass002_normal'),
        T('crystalline/crystalwerk06', 12, 'evergreen2/eg_grass002_normal'),
        T('crystalline/cr_01_01', 12, 'evergreen2/eg_grass002_normal'),
        T('crystalline/cr_sandwet', 8, 'red barrens/rb_cracked02_normal'),
      ],
      dirt: [
        T('crystalline/cr_01_01', 12, 'evergreen/dirt001_normals'),
        T('crystalline/crystalwerk06', 12, 'evergreen/dirt001_normals'),
        T('crystalline/cr_09_01', 16, 'evergreen/dirt001_normals'),
        T('crystalline/crystalwerk04_b', 10, 'evergreen/dirt001_normals'),
      ],
      rock: [
        T('crystalline/cr_rock002b', 16, 'crystalline/cr_rock002b_normal'),
        T('crystalline/cr_rock05', 16, 'evergreen2/eg_rock003_normal'),
        T('crystalline/cryst_rock01', 20, 'crystalline/cryst_rock01_normal'),
      ],
      cliff: T('crystalline/cr_rock002b', 18, 'evergreen2/evrock006_normal'),
      gravel: [
        T('crystalline/crystalwerk01', 8, 'red barrens/rb_cracked02_normal'),
        T('crystalline/crystalwerk04_b', 10, 'paradise/dirt000_normals'),
      ],
      snow: T('crystalline/crystalwerk06', 12, 'tundra/tund_snow_normal'),
      accent: [
        T('crystalline/cr_07_01b', 20, 'crystalline/cr_07_01b_normal'),
        T('crystalline/cr_03_01', 20, 'evergreen2/evrock006_normal'),
      ],
      macro:  NO_MACRO,
    },
    decals: {
      stone: [...D('crystalline', 'cryst_rock01b cryst_rock02 cryst_rock03 cryst_rock04 cr_boulder005 cr_boulder006 cr_boulder011')],
      rubble: [...D('crystalline', 'cr_rockground2 cryst_rockk07')],
      ground: [...D('crystalline', 'cr_sand01 cr_sand04')],
      tracks: [...D('geothermal', 'geo_treadmark_cu01 geo_treadmark_cu02 geo_treadmark_cu03 geo_treadmark_nd01 geo_treadmark_nd02 geo_treadmark_nd03 geo_treadmark_st01 geo_treadmark_st02 geo_treadmark_st03 geo_treadmark_st04 geo_treadmark_st05')],
      scorch: SCORCH('crystalline/scorch_crystal'),
    },
    water: water({
      surfaceColor: [0.1, 0.55, 0.62], colorLerp: [0.05, 0.4], refractionScale: 0.5, fresnelBias: 0.2, fresnelPower: 1.68, unitReflection: 0.257, skyReflection: 0.44,
      sunShininess: 100, sunStrength: 6.9, sunColor: [0.4, 0.5, 0.75], sunReflection: 1.5, sunGlow: 0.4,
      texPathCubeMap: `${ENV}skycube_scx1proto02.dds`, texPathWaterRamp: `${RAMP}_tundra.dds`, ...CALM,
    }),
    lighting: {
      lightingMultiplier: 1.6, sunDirection: [0.5504, 0.55, 0.6282],
      sunAmbience: [0.05, 0.04, 0.09], sunColor: [1.15, 1.1, 1.4], shadowFillColor: [0.4, 0.34, 0.62],
      specularColor: [0.6, 0, 0, 0], bloom: 0.06, fogColor: [0.3, 0.26, 0.46],
    },
    skybox: sky({ horizonColor: [0.46, 0.38, 0.68], zenithColor: [0.07, 0.07, 0.24], cirrusColor: [0.7, 0.65, 0.95] }),
    env: { backgroundPath: `${ENV}defaultbackground.dds`, skyCubePath: `${ENV}skycube_scx1proto02.dds` },
    minimap: minimap('#0c3c4c', '#2cb4b4', '#2c2878', '#c0b0ec'),
    props: { family: 'crystalline' },
  },
];

export const getPreset = (id) => BIOME_PRESETS.find(p => p.id === id) ?? null;

export default BIOME_PRESETS;
