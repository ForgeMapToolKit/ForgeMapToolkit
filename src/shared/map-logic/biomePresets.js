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
 *     `scale`/`normalScale` are the tiling the texture is made for. The map keeps
 *     its own as long as that is within half and double of it; "adopt preset tile
 *     scales" takes exactly these values.
 *     Always give `base` a value: it is the layer that shows everywhere.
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
  // No two entries of a preset share albedo and normal: that is how a map's roles
  // are read back once a preset is on it (biomeLogic.js, rolesOfAppliedPreset).
  // evergreen's overlay macrotexture000/001 is olive: only the green biomes use it.
  {
    id: 'tropical',
    label: 'Tropical',
    blurb: 'Deep jungle green, wet black rock, coral shallows.',
    swatch: ['#1f6b2e', '#e4ddc4', '#12b4d6'],
    textures: {
      base: T('tropical/trop_sand01', 6, 'tropical/trop_sand_normal'),
      sand: [
        T('tropical/trop_sand01', 6, 'desert/des_sandmed_normal'),
        T('tropical/drysand001', 6, 'tropical/drysand001_normals'),
        T('tropical/trtrans004', 10, 'tropical/trtrans002_normal'),
      ],
      grass: [
        T('tropical/trgrass002', 8, 'tropical/tr_grasshills_normal', 10),
        T('tropical/trgrass004', 10, 'tropical/trop_grassjung_normal'),
        T('tropical/trbushy001', 8, 'tropical/trbush_moss_normal'),
        T('tropical/trgrass007', 10, 'tropical/tr_grasshills_normal'),
      ],
      dirt: [
        T('tropical/trbush_moss', 8, 'tropical/trbush_moss_normal'),
        T('tropical/trrawground01', 10, 'tropical/trop_sand_normal'),
        T('tropical/trtrans005', 10, 'tropical/trtrans002_normal'),
        T('tropical/trtrans002', 10, 'tropical/trtrans002_normal'),
      ],
      rock: [
        T('tropical/trrock002', 10, 'tropical/trop_rock_normal'),
        T('tropical/trrock003', 10, 'tropical/trop_rock_normal'),
        T('tropical/trrock007', 12, 'tropical/trrock006_normal'),
      ],
      cliff:  T('tropical/trrock007', 14, 'swamp/sw_rocky_01_normals'),
      gravel: [T('tropical/trtrans004', 10, 'evergreen2/eg_grass002_normal'), T('tropical/drysand002', 6, 'tropical/drysand001_normals')],
      snow:   T('tropical/drysand001', 6, 'desert/des_sanddark_normal'),
      accent: T('tropical/tr_reef_coral2', 12, 'tropical/tr_reef_coral_normal'),
      macro:  NO_MACRO,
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
      base: T('paradise/sand001', 6, 'paradise/sand000_normals'),
      sand: [
        T('paradise/sand001', 6, 'paradise/sandmed_normals'),
        T('desert/des_sandmed', 8, 'desert/des_sandmed_normal'),
      ],
      grass: [
        T('evergreen2/evtrans02', 8, 'evergreen2/evtrans02_normals'),
        T('evergreen2/evtrans03', 10, 'evergreen2/evtrans02_normals'),
        T('tropical/trgrass007', 8, 'tropical/tr_grasshills_normal'),
        T('evergreen2/evgrass008', 8, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('paradise/dirt001', 8, 'paradise/dirt000_normals'),
        T('evergreen2/evtrans03', 10, 'evergreen/dirt001_normals'),
        T('evergreen/dirt001', 10, 'evergreen/dirt001_normals'),
        T('desert/des_sandmed', 8, 'paradise/sand000_normals'),
      ],
      rock: [
        T('evergreen/sandrock', 10, 'paradise/rock001_normals'),
        T('desert/des_rock04', 12, 'desert/des_rock03a_normal'),
        T('evergreen2/evrock008', 10, 'evergreen2/evrock007_normal'),
      ],
      cliff:  T('desert/des_rock04', 14, 'desert/des_rock_normal'),
      gravel: [T('evergreen2/eg_gravel004', 8, 'evergreen2/eg_gravel_normal'), T('evergreen2/eg_gravel005', 8, 'evergreen2/eg_gravel_normal')],
      snow:   T('paradise/sand001', 5, 'evergreen/sandlight_normals'),
      accent: T('evergreen2/evhostas001', 6, 'evergreen2/eg_grass001_normal'),
      macro:  NO_MACRO,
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
      base: T('evergreen2/ev_reef_sand', 8, 'evergreen/sandlight_normals'),
      sand: [
        T('evergreen2/ev_reef_sand', 8, 'evergreen/sandlight002_normals'),
        T('evergreen/sandlight', 6, 'evergreen/sandlight_normals'),
      ],
      grass: [
        T('evergreen2/evgrass004', 8, 'evergreen2/eg_grass002_normal'),
        T('evergreen2/evgrass003', 10, 'evergreen2/eg_grass001_normal'),
        T('evergreen2/evtrans01', 8, 'evergreen2/evtrans01_normals'),
        T('evergreen2/evgrass008', 8, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('evergreen2/eg_dirt003', 6, 'evergreen/rocklight_normals'),
        T('evergreen2/evtrans01', 8, 'evergreen2/evtrans02_normals'),
        T('evergreen2/eg_dirt001', 6, 'evergreen/rocklight_normals'),
        T('evergreen2/eg_gravel003', 8, 'evergreen2/eg_gravel_normal'),
      ],
      rock: [
        T('evergreen2/evrock007', 12, 'evergreen2/evrock007_normal'),
        T('evergreen2/evrock006', 12, 'evergreen2/evrock006_normal'),
        T('evergreen2/evrock008', 10, 'evergreen2/evrock007_normal'),
      ],
      cliff:  T('evergreen2/evrock006', 14, 'evergreen2/evrock007_normal'),
      gravel: [T('evergreen2/eg_gravel005', 8, 'evergreen2/eg_gravel_normal'), T('evergreen2/eg_gravel01', 8, 'evergreen2/eg_gravel_normal')],
      snow:   T('evergreen/snow001', 6, 'evergreen2/eg_snow_normal'),
      accent: T('evergreen2/evhostas001', 6, 'evergreen2/eg_grass001_normal'),
      macro:  T('evergreen/macrotexture000', 128),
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
      base: T('paradise/dirt000', 8, 'paradise/dirt000_normals'),
      sand: [
        T('paradise/dirt000', 8, 'tropical/trtrans002_normal'),
        T('desert/des_sanddark02', 8, 'desert/des_sanddark_normal'),
      ],
      grass: [
        T('tundra/tund_grass', 8, 'paradise/grass000_normals'),
        T('evergreen/grass000', 8, 'evergreen/grass000_normals'),
        T('paradise/dirt001', 8, 'paradise/grass001_normals'),
        T('red barrens/rb_gravel01', 8, 'paradise/grass001_normals'),
      ],
      dirt: [
        T('paradise/dirt001', 8, 'paradise/dirt000_normals'),
        T('red barrens/rb_gravel01', 8, 'paradise/dirt000_normals'),
        T('paradise/grass001', 8, 'paradise/grass001_normals'),
        T('tundra/tund_grass', 8, 'paradise/grass001_normals'),
      ],
      rock: [
        T('evergreen2/evrock006c', 12, 'evergreen2/evrock006_normal'),
        T('evergreen2/evrock007c', 12, 'evergreen2/evrock007_normal'),
        T('evergreen/rocklight', 10, 'evergreen/rocklight_normals'),
      ],
      cliff:  T('evergreen2/evrock006c', 14, 'evergreen2/evrock007_normal'),
      gravel: [T('tundra/_tundradirt001', 8, 'evergreen2/eg_gravel_normal'), T('evergreen2/eg_gravel003', 8, 'evergreen2/eg_gravel_normal')],
      snow:   T('evergreen/snow001', 6, 'evergreen/snow001_normals'),
      accent: T('desert/des_rock', 8, 'desert/des_rock_normal'),
      macro:  NO_MACRO,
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
      base: T('desert/des_sandmed', 8, 'desert/des_sandmed_normal'),
      sand: [
        T('desert/des_sandmed', 8, 'paradise/sand000_normals'),
        T('desert/des_sanddark', 8, 'desert/des_sanddark_normal'),
        T('desert/des_sandlight', 8, 'desert/des_sandlight_normal'),
      ],
      grass: [
        T('desert/des_sandmed', 10, 'paradise/sandmed_normals'),
        T('desert/des_gravel01', 8, 'desert/des_gravel_normal'),
        T('desert/des_sanddark', 8, 'red barrens/rb_sand_normal'),
        T('desert/des_sanddark02', 8, 'desert/des_sanddark_normal'),
      ],
      dirt: [
        T('desert/des_sanddark02', 8, 'red barrens/rb_sand_normal'),
        T('desert/des_sanddark', 8, 'desert/des_sandwet_normal'),
        T('desert/des_gravel', 8, 'desert/des_gravel_normal'),
        T('desert/des_sandmed', 8, 'evergreen/sandlight_normals'),
      ],
      rock: [
        T('desert/des_rock03', 12, 'desert/des_rock03a_normal'),
        T('desert/des_rock01', 10, 'desert/des_rock01_normal'),
        T('desert/des_rock05', 10, 'desert/des_rock01_normal'),
      ],
      cliff:  T('desert/des_rock04', 14, 'desert/des_rock03a_normal'),
      gravel: [T('desert/des_gravel', 8, 'evergreen2/eg_gravel_normal'), T('desert/des_gravel01', 8, 'evergreen2/eg_gravel_normal')],
      snow:   T('desert/des_sandlight', 6, 'tropical/trop_sand_normal'),
      accent: T('desert/des_rock', 8, 'desert/des_rock_normal'),
      macro:  NO_MACRO,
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
      base: T('red barrens/rb_sand', 8, 'red barrens/rb_sand_normal'),
      sand: [
        T('red barrens/rb_sand', 8, 'desert/des_sandwet_normal'),
        T('red barrens/rb_sandwet01', 8, 'red barrens/rb_sandwet_normal'),
        T('desert/des_rock', 8, 'desert/des_rock_normal'),
      ],
      grass: [
        T('red barrens/rb_sand', 8, 'red barrens/rb_sandwet_normal'),
        T('red barrens/rb_redmud', 8, 'red barrens/rb_redmud_normal'),
        T('red barrens/rb_gravel01', 8, 'red barrens/rb_rock_normal'),
        T('red barrens/rb_cracked', 8, 'red barrens/rb_cracked_normal'),
      ],
      dirt: [
        T('red barrens/rb_sandwet01', 8, 'evergreen/sandwet_normals'),
        T('red barrens/rb_cracked02', 6, 'red barrens/rb_cracked02_normal'),
        T('red barrens/rb_redmud', 8, 'red barrens/rb_cracked_normal'),
        T('red barrens/rb_gravel01', 8, 'red barrens/rb_rock06_normal'),
      ],
      rock: [
        T('red barrens/rb_rock02', 12, 'red barrens/rb_rock06_normal'),
        T('red barrens/rb_rock08', 10, 'red barrens/rb_rock06_normal'),
        T('red barrens/rb_rock09', 10, 'red barrens/rb_rock09_normal'),
      ],
      cliff:  T('red barrens/rb_rock03', 14, 'red barrens/rb_rock06_normal'),
      gravel: [T('red barrens/rb_gravel01', 8, 'red barrens/rb_rock09_normal'), T('red barrens/rb_rock09', 8, 'red barrens/rb_redmud_normal')],
      snow:   T('desert/des_rock', 8, 'paradise/rock001_normals'),
      accent: T('red barrens/rb_rock07', 8, 'red barrens/rb_rock09_normal'),
      macro:  NO_MACRO,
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
      base: T('tundra/tundratrans004', 10, 'tundra/tundratrans004_normal'),
      sand: [
        T('evergreen/sandlight', 8, 'tundra/tund_sandlight_normal'),
        T('tundra/tund_sandlight2', 10, 'tundra/tund_sandlight2_normal'),
        T('tundra/tundratrans004b', 10, 'tundra/tundratrans004_normal'),
      ],
      grass: [
        T('tundra/tundratrans004b', 10, 'tundra/tund_snow_normal'),
        T('tundra/tundratrans004', 12, 'tundra/tund_snow_normal'),
        T('tundra/tund_grass', 8, 'evergreen/grass000_normals'),
        T('evergreen2/evgrass007', 8, 'evergreen2/eg_grass002_normal'),
      ],
      dirt: [
        T('tundra/tund_melt003', 8, 'tundra/tund_rock_normal'),
        T('tundra/tundratrans004', 10, 'tundra/tund_snow02_normal'),
        T('tundra/_tundradirt001', 8, 'tundra/tund_rock_normal'),
        T('tundra/tund_sandlight2', 10, 'tundra/tund_snow_normal'),
      ],
      rock: [
        T('tundra/tund_rock03', 10, 'tundra/tund_rock02_normal'),
        T('tundra/tund_rock02', 10, 'tundra/tund_rock02_normal'),
        T('tundra/tund_ice004a', 12, 'tundra/tund_ice003_normal'),
      ],
      cliff:  T('evergreen2/evrock005', 14, 'evergreen2/evrock007_normal'),
      gravel: [T('tundra/tund_gravil', 8, 'tundra/tund_rock02_normal'), T('tundra/tund_rock02', 8, 'tundra/tund_rock_normal')],
      snow: [
        T('tundra/tund_sandlight2', 10, 'tundra/tund_snow02_normal'),
        T('tundra/tund_ice004a', 12, 'tundra/tundratrans004_normal'),
        T('tundra/tund_ice003b', 8, 'tundra/tund_ice003_normal'),
      ],
      accent: T('tundra/tund_ice006', 10, 'tundra/tund_ice003_normal'),
      macro:  NO_MACRO,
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
      base: T('evergreen/snow001', 8, 'tundra/tund_snow03_normal'),
      snow: [
        T('evergreen/snow001', 8, 'tundra/tund_snow04_normal'),
        T('paradise/ice001', 10, 'paradise/ice001_normals'),
        T('tundra/tund_ice006', 10, 'tundra/tund_ice003_normal'),
        T('evergreen2/evsnow003', 10, 'evergreen2/eg_snow_normal'),
      ],
      grass: [
        T('evergreen/snow001', 10, 'tundra/tund_snow02_normal'),
        T('paradise/ice001', 10, 'paradise/ice002_normals'),
        T('tundra/tund_snow', 8, 'tundra/tund_snow03_normal'),
        T('evergreen2/evsnow003', 10, 'evergreen/snow001_normals'),
      ],
      dirt: [
        T('paradise/ice001', 10, 'tundra/tund_ice003_normal'),
        T('tundra/tund_snow', 8, 'tundra/tund_snow02_normal'),
        T('tundra/tund_ice006', 10, 'tundra/tundratrans004_normal'),
        T('evergreen/snow001', 8, 'evergreen2/eg_snow_normal'),
      ],
      sand: [
        T('tundra/tund_snow', 8, 'tundra/tund_snow_normal'),
        T('evergreen2/evsnow003', 10, 'paradise/snow001_normals'),
      ],
      rock: [
        T('tundra/tund_icerock', 12, 'tundra/tund_rock_normal'),
        T('tundra/tund_ice005', 12, 'tundra/tund_rock02_normal'),
        T('tundra/tund_melt001', 10, 'tundra/tund_rock02_normal'),
      ],
      cliff:  T('evergreen2/evrock004', 14, 'evergreen2/evrock006_normal'),
      gravel: [T('tundra/tund_ice003', 10, 'tundra/tund_ice003_normal'), T('tundra/tund_ice004', 10, 'tundra/tund_ice003_normal')],
      accent: T('tundra/tund_ice002', 10, 'paradise/ice002_normals'),
      macro:  NO_MACRO,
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
      base: T('lava/macrotexture000', 8, 'lava/lav_gravel_normals'),
      sand: [
        T('lava/macrotexture000', 8, 'lava/lav_cracked02_normals'),
        T('lava/lav_macrotexture000', 8, 'lava/lav_gravel_normals'),
      ],
      grass: [
        T('lava/lav_cracked02b', 8, 'lava/lav_cracked02_normals'),
        T('lava/macrotexture002', 8, 'lava/lav_gravel_normals'),
        T('lava/lav_ribbon', 12, 'lava/lav_ribbon_normals'),
        T('lava/lav_cracked', 8, 'lava/lav_cracked02_normals'),
      ],
      dirt: [
        T('lava/lav_cracked02b', 8, 'lava/lav_rock01_normals'),
        T('red barrens/rb_rock', 10, 'lava/lav_rock01_normals'),
        T('lava/macrotexture000', 8, 'lava/lav_rock01_normals'),
        T('lava/lav_gravel', 8, 'lava/lav_gravel_normals'),
      ],
      rock: [
        T('lava/lav_rock03', 12, 'lava/lav_rock04_normals'),
        T('lava/lav_rock08', 12, 'lava/lav_rock09_nornals'),
        T('lava/lav_rock01', 12, 'lava/lav_rock01_normals'),
      ],
      cliff:  T('lava/lav_rock04', 14, 'lava/lav_rock04_normals'),
      gravel: [T('red barrens/rb_rock', 10, 'lava/lav_rock04_normals'), T('lava/lav_gravel', 8, 'lava/lav_cracked02_normals')],
      snow:   T('lava/macrotexture002', 8, 'lava/lav_cracked02_normals'),
      accent: T('lava/lav_lava02', 10, 'lava/lav_rock01_normals'),
      macro:  NO_MACRO,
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
      base: T('swamp/sw_mudder_02', 8, 'swamp/sw_mudder_03_normals'),
      sand: [
        T('evergreen/sandwet', 8, 'evergreen/sandwet_normals'),
        T('swamp/sw_mudder_03', 8, 'swamp/sw_mudder_03_normals'),
      ],
      grass: [
        T('swamp/sw_grass_02', 8, 'swamp/sw_grass_03_normals'),
        T('swamp/sw_sphagnum_01', 8, 'swamp/sw_sphagnum_02_normals'),
        T('swamp/sw_creeper_01', 8, 'swamp/sw_grass_03_normals'),
        T('swamp/sw_mossy_01', 8, 'swamp/sw_sphagnum_02_normals'),
      ],
      dirt: [
        T('evergreen2/eg_dirt002', 8, 'swamp/sw_mudder_03_normals'),
        T('swamp/sw_mudder_03', 8, 'tropical/trbush_moss_normal'),
        T('swamp/sw_sphagnum_03', 8, 'swamp/sw_sphagnum_02_normals'),
        T('swamp/sw_mossy_01', 8, 'swamp/sw_mudder_03_normals'),
      ],
      rock: [
        T('swamp/sw_rocky_03', 10, 'swamp/sw_rocky_01_normals'),
        T('swamp/sw_rocky_01', 10, 'swamp/sw_rocky_01_normals'),
        T('evergreen2/evrock006b', 12, 'evergreen2/evrock006_normal'),
      ],
      cliff:  T('evergreen2/evrock006b', 14, 'evergreen2/evrock007_normal'),
      gravel: [T('evergreen2/eg_gravel002', 8, 'evergreen2/eg_gravel_normal'), T('swamp/sw_rocky_03', 8, 'tundra/tund_rock02_normal')],
      snow:   T('swamp/sw_grass_03', 8, 'swamp/sw_grass_03_normals'),
      accent: T('swamp/sw_ferns_01', 8, 'swamp/sw_grass_03_normals'),
      macro:  T('paradise/macrotexture000', 128),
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
      base: T('geothermal/geo_dirt_01', 8, 'geothermal/geo_lavadk_01_normals'),
      sand: [
        T('geothermal/geo_lavalt_01', 8, 'geothermal/geo_lavadk_01_normals'),
        T('geothermal/geo_dirt_01', 8, 'desert/des_rock_normal'),
      ],
      grass: [
        T('geothermal/geo_dirt_01', 10, 'evergreen/rocklight_normals'),
        T('geothermal/geo_lavamd_02', 8, 'geothermal/geo_lavadk_01_normals'),
        T('evergreen/dirt001', 10, 'evergreen/dirt001_normals'),
        T('geothermal/geo_lavalt_01', 8, 'desert/des_rock_normal'),
      ],
      dirt: [
        T('evergreen/grass000', 10, 'geothermal/geo_lavadk_01_normals'),
        T('common/wetrock001', 10, 'geothermal/geo_lavadk_01_normals'),
        T('evergreen/dirt001', 10, 'paradise/dirt000_normals'),
        T('geothermal/geo_lavalt_01', 8, 'evergreen/rocklight_normals'),
      ],
      rock: [
        T('geothermal/geo_rock001', 12, 'tropical/trop_rock_normal'),
        T('geothermal/geo_lavamd_01', 8, 'geothermal/geo_lavadk_01_normals'),
        T('tropical/trrock002b', 10, 'tropical/trop_rock_normal'),
      ],
      cliff:  T('geothermal/geo_rock001', 14, 'tropical/trrock006_normal'),
      gravel: [T('common/wetrock001', 8, 'desert/des_rock_normal'), T('geothermal/geo_lavadk_01', 8, 'geothermal/geo_lavadk_01_normals')],
      snow:   T('geothermal/geo_lavamd_03', 8, 'geothermal/geo_lavadk_01_normals'),
      accent: T('evergreen/dirt001', 8, 'tropical/trtrans002_normal'),
      macro:  NO_MACRO,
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
      base: T('crystalline/cr_06_01', 10, 'crystalline/cr_06_01_normal'),
      sand: [
        T('crystalline/cr_06_01', 10, 'crystalline/cr_08_01_normal'),
        T('crystalline/crystalwerk06', 8, 'crystalline/crystalwerk06_normal'),
      ],
      grass: [
        T('crystalline/cr_05_01', 10, 'crystalline/cr_05_01_normal'),
        T('crystalline/cr_01_01', 10, 'crystalline/cr_01_01_normal'),
        T('crystalline/cryst012', 10, 'crystalline/cr_05_01_normal'),
        T('crystalline/crystalwerk07', 10, 'crystalline/crystalwerk07_normal'),
      ],
      dirt: [
        T('crystalline/crystalwerk07', 10, 'crystalline/crystalwerk06_normal'),
        T('crystalline/cr_05_01', 10, 'crystalline/cr_06_01_normal'),
        T('crystalline/cr_06_01', 10, 'crystalline/cr_09_01_normal'),
        T('crystalline/cr_01_01', 10, 'crystalline/cr_02_01_normal'),
      ],
      rock: [
        T('crystalline/cr_rock001b', 10, 'crystalline/cr_rock002b_normal'),
        T('crystalline/cr_07_01', 10, 'crystalline/cr_07_01_normal'),
        T('crystalline/cryst_rock01', 10, 'crystalline/cryst_rock01_normal'),
      ],
      cliff:  T('crystalline/cr_rock001b', 14, 'crystalline/cryst_rock01_normal'),
      gravel: [T('crystalline/crystalwerk06', 8, 'crystalline/crystalwerk05_normal'), T('crystalline/crystalwerk04', 8, 'crystalline/crystalwerk04_normals')],
      snow:   T('crystalline/crystalwerk06', 8, 'crystalline/crystalwerk04_normals'),
      accent: [T('crystalline/cr_03_01', 12, 'crystalline/cr_03_01_normal'), T('crystalline/cr_07_01b', 10, 'crystalline/cr_07_01b_normal')],
      macro:  NO_MACRO,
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
