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
 * paste it in here, give it an id, label, blurb and swatch, done. The `tropical`
 * entry below was made exactly that way (from the stock map X1MP_010), and is the
 * reference for what a filled preset looks like — its grass, dirt, gravel and
 * rock since moved to the tropical family's own textures (see there).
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
 *     `scale`/`normalScale` are only applied when the user enables "adopt preset
 *     tile scales" — off by default, because tiling is authored per map.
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
 *              miniMapLandStartColor, miniMapLandEndColor }  — 8 hex digits, rrggbbaa
 *
 *   props    { family, overrides }
 *     `family` is an env folder under /env/ that the prop scan found, i.e. one of
 *     crystalline · desert · evergreen · geothermal · lava · redrocks · swamp ·
 *     tropical · tundra. The swap maps tree→tree and rock→rock inside that family;
 *     it never invents assets, so a family with no trees is reported, not faked.
 *     `overrides: { '<source .bp path, lowercase>': '<target .bp path>' }` pins
 *     individual blueprints when the automatic match picks something you dislike.
 */

export const BIOME_PRESETS = [
  // ══ FILLED — the reference. Captured from the stock map X1MP_010 (v60,
  //    TTerrainXP), floats rounded to four decimals for legibility. Its
  //    grass, dirt, gravel and rock are no longer the capture's: X1MP_010
  //    borrows Evergreen's grey dirt and dull grasses, and on a map whose
  //    strata are mostly dirt (helheim) the preset turned it into dirt, not
  //    a jungle. They are the tropical folder's greens now, picked by mean
  //    colour (trgrass002–006 are the greenest stock grasses). ══════════════
  {
    id: 'tropical',
    label: 'Tropical',
    blurb: 'Coral shallows, humid haze, hard equatorial sun.',
    swatch: ['#1cffff', '#ffff8c', '#9cb2c7'],

    textures: {
      base:   { albedo: '/env/tropical/layers/trop_sand_albedo.dds',        scale: 5,  normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 4 },
      // Identical to `base` on purpose: the source map's lower layer *is* its sand,
      // normal included. Pairing an albedo with a normal from a different layer
      // would make applying this preset to its own map a change instead of a no-op.
      sand:   { albedo: '/env/tropical/layers/trop_sand_albedo.dds',        scale: 5,  normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 4 },
      accent: { albedo: '/env/tropical/layers/tr_reef_coral2_albedo.dds',   scale: 13, normal: '/env/tropical/layers/tr_reef_coral_normal.dds', normalScale: 8 },
      // wet shore pebbles instead of Evergreen's grey gravel
      gravel: { albedo: '/env/tropical/layers/wetsand002_albedo.dds',       scale: 6,  normal: '/env/tropical/layers/trop_sand_normal.dds',   normalScale: 4 },
      // jungle floor, moss and its transition, instead of grey-brown dirt
      dirt: [
        { albedo: '/env/tropical/layers/trbush_moss_albedo.dds', scale: 8, normal: '/env/tropical/layers/trbush_moss_normal.dds', normalScale: 7.3 },
        { albedo: '/env/tropical/layers/trtrans005_albedo.dds',  scale: 8, normal: '/env/tropical/layers/trtrans002_normal.dds',  normalScale: 8 },
      ],
      rock:   { albedo: '/env/tropical/layers/trrock002_albedo.dds',        scale: 10, normal: '/env/tropical/layers/trrock006_normal.dds',   normalScale: 12 },
      // Four variants, so a map with several grass layers keeps them apart.
      grass: [
        { albedo: '/env/tropical/layers/trgrass004_albedo.dds', scale: 10, normal: '/env/tropical/layers/trop_grassjung_normal.dds', normalScale: 10 },
        { albedo: '/env/tropical/layers/trgrass002_albedo.dds', scale: 12, normal: '/env/tropical/layers/tr_grasshills_normal.dds',  normalScale: 10 },
        { albedo: '/env/tropical/layers/trgrass006_albedo.dds', scale: 12, normal: '/env/tropical/layers/trop_grassjung_normal.dds', normalScale: 10 },
        { albedo: '/env/tropical/layers/trgrass003_albedo.dds', scale: 15, normal: '/env/tropical/layers/tr_grasshills_normal.dds',  normalScale: 10 },
      ],
      macro:  { albedo: '/env/evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      cliff: { albedo: '/env/tropical/layers/trrock006_albedo.dds', scale: 10, normal: '/env/tropical/layers/trrock006_normal.dds', normalScale: 10 },
      snow:  { albedo: '/env/tropical/layers/drysand001_albedo.dds', scale: 6, normal: '/env/tropical/layers/drysand001_normals.dds', normalScale: 6 },
    },

    water: {
      surfaceColor:      [0.11, 1.03, 2.0],
      colorLerp:         [0.0, 0.0],
      refractionScale:   0.386,
      fresnelBias:       0.14,
      fresnelPower:      1.5,
      unitReflection:    0.5,
      skyReflection:     0.678,
      sunShininess:      78.9,
      sunStrength:       3.9,
      sunDirection:      [0.0995, -0.9626, 0.2519],
      sunColor:          [0.52, 0.4741, 0.35],
      sunReflection:     2.02,
      sunGlow:           0.165,
      texPathCubeMap:    '/textures/environment/skycube_evergreen01a.dds',
      texPathWaterRamp:  '/textures/engine/waterramp_tropical02.dds',
      waveNormalRepeats: [0.05, 0.05, 0.1, 0.8],
      waveTextures: [
        { path: '/textures/engine/waves000.dds', movement: [-0.0052, 0.0295] },
        { path: '/textures/engine/waves.dds',    movement: [-0.0025, 0.0043] },
        { path: '/textures/engine/waves001.dds', movement: [0.0014, 0.0079] },
        { path: '/textures/engine/waves001.dds', movement: [0.0005, 0.0009] },
      ],
    },

    lighting: {
      lightingMultiplier: 1.5,
      sunDirection:    [-0.6601, 0.7071, -0.2534],
      sunAmbience:     [0.0, 0.0, 0.0],
      sunColor:        [1.53, 1.51, 1.38],
      shadowFillColor: [0.24, 0.24, 0.28],
      // [0..2] is terrain specular; [3] is the shader blurriness field, which the
      // source map left as denormal noise — written as a clean 0.
      specularColor:   [0.39, 0.39, 0.39, 0],
      bloom:           0.005,
      fogColor:        [0.61, 0.7, 0.78],
      // fogStart/fogEnd omitted on purpose — they scale with map size.
    },

    skybox: {
      horizonColor:        [0.6486, 0.8205, 0.84],
      zenithColor:         [0.0, 0.5, 0.75],
      midColor:            [0, 0, 0],
      cirrusColor:         [1.16, 1.16, 1.23],
      cirrusMultiplier:    1.8,
      cirrusTexture:       '/textures/environment/cirrus000.dds',
      albedo:              '/textures/environment/Decal_test_Albedo003.dds',
      glow:                '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },

    env: {
      backgroundPath: '/textures/environment/blackbackground.dds',
      skyCubePath:    '/textures/environment/defaultskycube.dds',
    },

    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor:   '707070ff',
      miniMapShoreColor:     'e0c98cff',
      miniMapLandStartColor: '6b6375ff',
      miniMapLandEndColor:   'b0ceceff',
    },

    props: { family: 'tropical' },
  },

  // ══ CAPTURED — each from the map named in its comment, through the tab's own
  //    Capture (roles guessed by guessRoles). fogStart/fogEnd are left out: they
  //    scale with map size. ═══════════════════════════════════════════════════
  //
  // `family` values are the env folders the prop scan actually found in this
  // install: crystalline · desert · evergreen · geothermal · lava · redrocks ·
  // swamp · tropical · tundra. Biomes without a folder of their own (autumn,
  // paradise, arctic) borrow the closest one — noted per entry.

  {
    id: 'autumn',
    label: 'Autumn',
    blurb: 'Rust and ochre ground, low amber sun, cold water.',
    swatch: ['#8a5a2b', '#ffd39c', '#5c6b78'],
    // Composed: no map ships an autumn biome on stock textures. The warmest stock layers by mean colour, over the Evergreen water and sky with the sun, fog and minimap moved to amber.
    textures: {
      base: { albedo: '/env/paradise/layers/dirt000_albedo.dds', scale: 8, normal: '/env/paradise/layers/dirt000_normals.dds', normalScale: 8 },
      dirt: { albedo: '/env/paradise/layers/dirt001_albedo.dds', scale: 6, normal: '/env/paradise/layers/dirt000_normals.dds', normalScale: 6 },
      grass: [
        { albedo: '/env/paradise/layers/grass001_albedo.dds', scale: 8, normal: '/env/paradise/layers/grass001_normals.dds', normalScale: 8 },
        { albedo: '/env/tundra/layers/tund_grass_albedo.dds', scale: 10, normal: '/env/paradise/layers/grass000_normals.dds', normalScale: 8 },
      ],
      gravel: { albedo: '/env/evergreen2/layers/eg_gravel005_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 4 },
      rock: { albedo: '/env/evergreen2/layers/evrock006c_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 8 },
      sand: { albedo: '/env/desert/layers/des_rock03_albedo.dds', scale: 6, normal: '/env/paradise/layers/sand000_normals.dds', normalScale: 6 },
      macro: { albedo: '/env/evergreen/layers/macrotexture001_albedo.dds', scale: 8.75 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      cliff:  { albedo: '/env/evergreen2/layers/evrock007_albedo.dds', scale: 12, normal: '/env/evergreen2/layers/evrock007_normal.dds', normalScale: 12 },
      snow:   { albedo: '/env/evergreen/layers/snow001_albedo.dds', scale: 6, normal: '/env/evergreen/layers/snow001_normals.dds', normalScale: 6 },
      accent: { albedo: '/env/evergreen2/layers/evhostas001_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_grass002_normal.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0.2, 0.55, 0.8],
      colorLerp: [0.064, 0.119],
      refractionScale: 0.375,
      fresnelBias: 0.15,
      fresnelPower: 1.5,
      unitReflection: 0.5,
      skyReflection: 1.5,
      sunShininess: 50,
      sunStrength: 10,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.9, 0.6, 0.35],
      sunReflection: 5,
      sunGlow: 0.1,
      texPathCubeMap: '/textures/engine/waterCubemap.dds',
      texPathWaterRamp: '/textures/engine/waterramp.dds',
      waveNormalRepeats: [0.0009, 0.009, 0.05, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0.5, -0.95] },
        { path: '/textures/engine/waves.dds', movement: [0.05, -0.095] },
        { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
        { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.5,
      sunDirection: [-0.0984, 0.7071, 0.7002],
      sunAmbience: [0, 0, 0],
      sunColor: [1.55, 1.25, 0.85],
      shadowFillColor: [0.3, 0.26, 0.3],
      specularColor: [0.04, 0.04, 0.04, 0],
      bloom: 0.08,
      fogColor: [0.7, 0.55, 0.4],
    },
    skybox: {
      horizonColor: [0.75, 0.55, 0.35],
      zenithColor: [0.14, 0.39, 0.64],
      midColor: [0, 0, 0],
      cirrusColor: [1.2, 0.95, 0.7],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/defaultskycube.dds' },
    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor: '707070ff',
      miniMapShoreColor: 'e0c98cff',
      miniMapLandStartColor: '6b4a2bff',
      miniMapLandEndColor: 'c8a06aff',
    },
    // No /env/autumn in FA — evergreen carries the deciduous trees.
    props: { family: 'evergreen' },
  },
  {
    id: 'desert',
    label: 'Desert',
    blurb: 'Bleached sand, hard shadows, shallow turquoise water.',
    swatch: ['#c8a96b', '#fff0c4', '#3fa9a0'],
    // Captured from the stock map X1MP_007, floats rounded to four decimals.
    textures: {
      sand: [
        { albedo: '/env/desert/layers/des_sandmed02_albedo.dds', scale: 10, normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 4 },
        { albedo: '/env/desert/layers/des_sanddark02_albedo.dds', scale: 4, normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 6 },
        { albedo: '/env/desert/layers/des_sandmed02_albedo.dds', scale: 4, normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 4.5 },
        { albedo: '/env/desert/layers/des_sanddark02_albedo.dds', scale: 4 },
      ],
      rock: [
        { albedo: '/env/desert/layers/des_rock05_albedo.dds', scale: 7, normal: '/env/desert/layers/des_rock03a_normal.dds', normalScale: 6 },
        { albedo: '/env/desert/layers/des_rock05_albedo.dds', scale: 4, normal: '/env/desert/layers/des_rock03a_normal.dds', normalScale: 6 },
        { albedo: '/env/desert/layers/des_rock01_albedo.dds', scale: 6, normal: '/env/swamp/layers/sw_rocky_01_normals.dds', normalScale: 2 },
        { albedo: '/env/desert/layers/des_rock05_albedo.dds', scale: 1, normal: '/env/desert/layers/des_rock_normal.dds', normalScale: 4 },
      ],
      macro: { albedo: '/env/evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      base: { albedo: '/env/desert/layers/des_sandmed02_albedo.dds', scale: 10, normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 4 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      grass:  { albedo: '/env/desert/layers/des_sandlight_albedo.dds', scale: 6, normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 6 },
      dirt:   { albedo: '/env/desert/layers/des_sanddark_albedo.dds', scale: 6, normal: '/env/desert/layers/des_sanddark_normal.dds', normalScale: 6 },
      gravel: { albedo: '/env/desert/layers/des_gravel_albedo.dds', scale: 6, normal: '/env/desert/layers/des_gravel_normal.dds', normalScale: 6 },
      cliff:  { albedo: '/env/desert/layers/des_rock03_albedo.dds', scale: 8, normal: '/env/desert/layers/des_rock03a_normal.dds', normalScale: 8 },
      snow:   { albedo: '/env/desert/layers/des_sandlight_albedo.dds', scale: 4, normal: '/env/desert/layers/des_sandlight_normal.dds', normalScale: 4 },
      accent: { albedo: '/env/desert/layers/des_sandwet_albedo.dds', scale: 6, normal: '/env/desert/layers/des_sandwet_normal.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0, 0.7, 1.5],
      colorLerp: [0.064, 0.119],
      refractionScale: 0.375,
      fresnelBias: 0.15,
      fresnelPower: 1.5,
      unitReflection: 0.5,
      skyReflection: 1.5,
      sunShininess: 50,
      sunStrength: 10,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.8127, 0.4741, 0.3386],
      sunReflection: 5,
      sunGlow: 0.1,
      texPathCubeMap: '/textures/engine/waterCubemap.dds',
      texPathWaterRamp: '/textures/engine/waterramp.dds',
      waveNormalRepeats: [0.0009, 0.009, 0.05, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0.5, -0.95] },
        { path: '/textures/engine/waves.dds', movement: [0.05, -0.095] },
        { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
        { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.4,
      sunDirection: [-0.5043, 0.5736, 0.6455],
      sunAmbience: [0, 0, 0],
      sunColor: [1.52, 1.38, 1.04],
      shadowFillColor: [0.32, 0.3, 0.52],
      specularColor: [0.3, 0, 0, 0],
      bloom: 0.08,
      fogColor: [0.72, 0.6, 0.47],
    },
    skybox: {
      horizonColor: [0.5292, 0.4277, 0.33],
      zenithColor: [0.6406, 0.7734, 0.7227],
      midColor: [0, 0, 0],
      cirrusColor: [1, 0.75, 0.44],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/defaultskycube.dds' },
    minimap: {
      miniMapDeepWaterColor: 'ff3e0eff',
      miniMapContourColor: 'ff5c21ff',
      miniMapShoreColor: 'ff8547ff',
      miniMapLandStartColor: '329d4cff',
      miniMapLandEndColor: 'ffffffff',
    },
    props: { family: 'desert' },
  },
  {
    id: 'paradise',
    label: 'Paradise',
    blurb: 'Saturated green, white sand, clear lagoon blue.',
    swatch: ['#2fb84f', '#f2e6c8', '#27b6d8'],
    // Captured from the stock map X1MP_005, floats rounded to four decimals.
    textures: {
      sand: [
        { albedo: '/env/paradise/layers/sandmed_albedo.dds', scale: 4, normal: '/env/paradise/layers/sandmed_normals.dds', normalScale: 4 },
        { albedo: '/env/tropical/layers/trop_sand_albedo.dds', scale: 4, normal: '/env/paradise/layers/sand000_normals.dds', normalScale: 4 },
      ],
      grass: [
        { albedo: '/env/evergreen2/layers/evgrass005_albedo.dds', scale: 6, normal: '/env/evergreen/layers/grass001_normals.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/eg_grass002b_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_grass002_normal.dds', normalScale: 6 },
      ],
      dirt: [
        { albedo: '/env/evergreen2/layers/evtrans01_albedo.dds', scale: 4, normal: '/env/evergreen/layers/Dirt001_normals.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/eg_dirt003_albedo.dds', scale: 5, normal: '/env/evergreen/layers/snow001_normals.dds', normalScale: 4 },
      ],
      rock: [
        { albedo: '/env/evergreen2/layers/evrock008_albedo.dds', scale: 16.8, normal: '/env/evergreen2/layers/eg_rock004_normal.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/evrock002b_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/evrock007_normal.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/evrock006_albedo.dds', scale: 9, normal: '/env/evergreen2/layers/evrock007_normal.dds', normalScale: 8.8 },
      ],
      macro: { albedo: '/env/evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      base: { albedo: '/env/paradise/layers/sandmed_albedo.dds', scale: 4, normal: '/env/paradise/layers/sandmed_normals.dds', normalScale: 4 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      gravel: { albedo: '/env/evergreen2/layers/eg_gravel002_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_gravel_normal.dds', normalScale: 6 },
      cliff:  { albedo: '/env/paradise/layers/rock001_albedo.dds', scale: 10, normal: '/env/paradise/layers/rock001_normals.dds', normalScale: 10 },
      snow:   { albedo: '/env/paradise/layers/snow001_albedo.dds', scale: 6, normal: '/env/paradise/layers/snow001_normals.dds', normalScale: 6 },
      accent: { albedo: '/env/paradise/layers/grassjung_albedo.dds', scale: 6, normal: '/env/paradise/layers/grass000_normals.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [1.33, 1.16, 1.89],
      colorLerp: [0, 0.005],
      refractionScale: 0.386,
      fresnelBias: 0.14,
      fresnelPower: 1.5,
      unitReflection: 0.5,
      skyReflection: 0.678,
      sunShininess: 78.9,
      sunStrength: 3.9,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.52, 0.4741, 0.39],
      sunReflection: 2.02,
      sunGlow: 0.165,
      texPathCubeMap: '/textures/environment/skycube_evergreen01a.dds',
      texPathWaterRamp: '/textures/engine/waterramp_eg.dds',
      waveNormalRepeats: [0.05, 0.05, 0.1, 0.8],
      waveTextures: [
        { path: '/textures/engine/waves000.dds', movement: [-0.0052, 0.0295] },
        { path: '/textures/engine/waves.dds', movement: [-0.0025, 0.0043] },
        { path: '/textures/engine/waves001.dds', movement: [0.0014, 0.0079] },
        { path: '/textures/engine/waves001.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.6,
      sunDirection: [0.3522, 0.5, 0.7912],
      sunAmbience: [0, 0, 0],
      sunColor: [1.09, 0.97, 1.16],
      shadowFillColor: [0.39, 0.41, 0.57],
      specularColor: [0.6, 2, 0, 0],
      bloom: 0.08,
      fogColor: [0.41, 0.49, 0.5],
    },
    skybox: {
      horizonColor: [0.6486, 0.8205, 0.84],
      zenithColor: [0.25, 0.5, 0.62],
      midColor: [0, 0, 0],
      cirrusColor: [1.16, 1.16, 1.23],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/defaultskycube.dds' },
    minimap: {
      miniMapDeepWaterColor: 'ff3e0eff',
      miniMapContourColor: 'ff5c21ff',
      miniMapShoreColor: 'ff8547ff',
      miniMapLandStartColor: '329d4cff',
      miniMapLandEndColor: 'ffffffff',
    },
    props: { family: 'tropical' },
  },
  {
    id: 'tundra',
    label: 'Tundra',
    blurb: 'Frozen gravel and lichen, thin pale light.',
    swatch: ['#8a9099', '#dfe6ec', '#4a5a6b'],
    // Captured from the stock map X1MP_008, floats rounded to four decimals.
    textures: {
      sand: [
        { albedo: '/env/tundra/layers/tund_sandlight2_albedo.dds', scale: 11, normal: '/env/tundra/layers/tund_sandlight2_normal.dds', normalScale: 8 },
        { albedo: '/env/tundra/layers/tund_sandlight2_albedo.dds', scale: 11, normal: '/env/evergreen2/layers/eg_snow_normal.dds', normalScale: 10 },
        { albedo: '/env/tundra/layers/tund_sandlight2_albedo.dds', scale: 4, normal: '/env/tundra/layers/tund_sandlight_normal.dds', normalScale: 7.3 },
      ],
      snow: [
        { albedo: '/env/tundra/layers/tund_ice004a_albedo.dds', scale: 12, normal: '/env/tundra/layers/tund_ice003_normal.dds', normalScale: 5 },
        { albedo: '/env/tundra/layers/tund_ice003b_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_ice003_normal.dds', normalScale: 6 },
        { albedo: '/env/tundra/layers/tund_ice004a_albedo.dds', scale: 15, normal: '/env/tundra/layers/tund_ice003_normal.dds', normalScale: 11 },
      ],
      rock: { albedo: '/env/tundra/layers/tund_rock03_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_ice003_normal.dds', normalScale: 4 },
      dirt: { albedo: '/env/evergreen2/layers/eg_dirt001_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 6 },
      grass: { albedo: '/env/evergreen2/layers/evgrass007_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 6 },
      macro: { albedo: '/env/common/layers/none_albedo.dds', scale: 73 },
      base: { albedo: '/env/tundra/layers/tund_sandlight2_albedo.dds', scale: 11, normal: '/env/tundra/layers/tund_sandlight2_normal.dds', normalScale: 8 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      gravel: { albedo: '/env/tundra/layers/tund_gravil_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_rock02_normal.dds', normalScale: 6 },
      cliff:  { albedo: '/env/tundra/layers/tund_rock02_albedo.dds', scale: 10, normal: '/env/tundra/layers/tund_rock02_normal.dds', normalScale: 10 },
      accent: { albedo: '/env/tundra/layers/tund_icerock_albedo.dds', scale: 8, normal: '/env/tundra/layers/tund_ice003_normal.dds', normalScale: 8 },
    },
    water: {
      surfaceColor: [0.51, 0.51, 0.77],
      colorLerp: [0.2, 0.128],
      refractionScale: 0.375,
      fresnelBias: 0.01,
      fresnelPower: 2,
      unitReflection: 0.5,
      skyReflection: 0.752,
      sunShininess: 60.6,
      sunStrength: 12.375,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.65, 0.61, 1.01],
      sunReflection: 6.87,
      sunGlow: 0.1,
      texPathCubeMap: '/textures/environment/skycube_tundra02a.dds',
      texPathWaterRamp: '/textures/engine/waterramp_tundra.dds',
      waveNormalRepeats: [0.009, 0.009, 0.05, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0.0419, -0.0796] },
        { path: '/textures/engine/waves.dds', movement: [0.0466, -0.0885] },
        { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
        { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.1,
      sunDirection: [-0.3319, 0.2419, 0.9118],
      sunAmbience: [0, 0, 0],
      sunColor: [1.06, 0.83, 0.51],
      shadowFillColor: [0.44, 0.5, 0.62],
      specularColor: [0.22, 0, 0, 0],
      bloom: 0.1063,
      fogColor: [0.61, 0.61, 0.61],
    },
    skybox: {
      horizonColor: [0.68, 0.68, 0.68],
      zenithColor: [0.2216, 0.2763, 0.37],
      midColor: [0, 0, 0],
      cirrusColor: [0.94, 0.9, 0.88],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '',
      glow: '',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/defaultskycube.dds' },
    minimap: {
      miniMapDeepWaterColor: 'ff3e0eff',
      miniMapContourColor: 'ff5c21ff',
      miniMapShoreColor: 'ff8547ff',
      miniMapLandStartColor: '329d4cff',
      miniMapLandEndColor: 'ffffffff',
    },
    props: { family: 'tundra' },
  },
  {
    id: 'arctic',
    label: 'Arctic',
    blurb: 'Deep snow, blue shadow, black open water.',
    swatch: ['#e8f1f7', '#9fc0dd', '#16283a'],
    // Captured from the stock map SCMP_022, floats rounded to four decimals.
    textures: {
      snow: [
        { albedo: '/env/tundra/layers/tund_snow_albedo.dds', scale: 4, normal: '/env/tundra/layers/tund_snow03_normal.dds', normalScale: 8 },
        { albedo: '/env/tundra/layers/tund_snow_albedo.dds', scale: 4, normal: '/env/tundra/layers/tund_sanddark_normal.dds', normalScale: 2.5 },
        { albedo: '/env/tundra/layers/tund_ice001_albedo.dds', scale: 6.8, normal: '/env/tundra/layers/tund_none_normal.dds', normalScale: 4 },
        { albedo: '/env/tundra/layers/tund_ice004a_albedo.dds', scale: 6.8, normal: '/env/tundra/layers/tund_rock02_normal.dds', normalScale: 6.8 },
        { albedo: '/env/tundra/layers/tund_ice004_albedo.dds', scale: 8, normal: '/env/tundra/layers/tund_rock02_normal.dds', normalScale: 5.25 },
      ],
      macro: { albedo: '/env/tundra/layers/macroice_albedo.dds', scale: 48.5 },
      base: { albedo: '/env/tundra/layers/tund_snow_albedo.dds', scale: 4, normal: '/env/tundra/layers/tund_snow03_normal.dds', normalScale: 8 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      grass:  { albedo: '/env/tundra/layers/tund_snow_albedo.dds', scale: 4, normal: '/env/tundra/layers/tund_snow02_normal.dds', normalScale: 4 },
      dirt:   { albedo: '/env/tundra/layers/tund_melt001_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_sandmed_normal.dds', normalScale: 6 },
      sand:   { albedo: '/env/tundra/layers/tund_sandlight2_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_sandlight2_normal.dds', normalScale: 6 },
      gravel: { albedo: '/env/tundra/layers/tund_gravil_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_rock02_normal.dds', normalScale: 6 },
      rock:   { albedo: '/env/tundra/layers/tund_icerock_albedo.dds', scale: 8, normal: '/env/tundra/layers/tund_rock_normal.dds', normalScale: 8 },
      cliff:  { albedo: '/env/tundra/layers/tund_rock02_albedo.dds', scale: 10, normal: '/env/tundra/layers/tund_rock02_normal.dds', normalScale: 10 },
      accent: { albedo: '/env/tundra/layers/tund_ice002_albedo.dds', scale: 6, normal: '/env/tundra/layers/tund_ice003_normal.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0, 0.7, 1.5],
      colorLerp: [0.064, 0.119],
      refractionScale: 0.375,
      fresnelBias: 0.15,
      fresnelPower: 1.5,
      unitReflection: 0.5,
      skyReflection: 1.5,
      sunShininess: 50,
      sunStrength: 10,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.8127, 0.4741, 0.3386],
      sunReflection: 5,
      sunGlow: 0.1,
      texPathCubeMap: '/textures/engine/waterCubemap.dds',
      texPathWaterRamp: '/textures/engine/waterramp.dds',
      waveNormalRepeats: [0.0009, 0.009, 0.05, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0.5, -0.95] },
        { path: '/textures/engine/waves.dds', movement: [0.05, -0.095] },
        { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
        { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.3,
      sunDirection: [0.4555, 0.2419, 0.8567],
      sunAmbience: [0.17, 0.08, 0],
      sunColor: [0.85, 0.63, 0.72],
      shadowFillColor: [0.44, 0.5, 0.62],
      specularColor: [0.17, 0, 0, 0],
      bloom: 0.055,
      fogColor: [0.61, 0.61, 0.61],
    },
    skybox: {
      horizonColor: [0.4953, 0.468, 0.55],
      zenithColor: [0.27, 0.27, 0.31],
      midColor: [0, 0, 0],
      cirrusColor: [0.94, 0.9, 0.88],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/skycube_tundra03a.dds' },
    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor: '707070ff',
      miniMapShoreColor: 'e0c98cff',
      miniMapLandStartColor: '6b6375ff',
      miniMapLandEndColor: 'b0ceceff',
    },
    // No /env/arctic — tundra is the closest prop set.
    props: { family: 'tundra' },
  },
  {
    id: 'evergreen',
    label: 'Evergreen',
    blurb: 'The stock temperate look — grass, dirt, grey rock.',
    swatch: ['#4a7a3a', '#d8d2b8', '#3b5a6b'],
    // Captured from the stock map X1MP_002, floats rounded to four decimals.
    textures: {
      gravel: [
        { albedo: '/env/evergreen2/layers/eg_gravel005_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/eg_gravel01_albedo.dds', scale: 4, normal: '/env/evergreen2/layers/eg_gravel2_normal.dds', normalScale: 4 },
      ],
      grass: [
        { albedo: '/env/evergreen2/layers/evgrass010_albedo.dds', scale: 8, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/evgrass010a_albedo.dds', scale: 8, normal: '/env/evergreen2/layers/eg_grass002_normal.dds', normalScale: 8 },
      ],
      dirt: { albedo: '/env/evergreen2/layers/eg_dirt003_albedo.dds', scale: 3, normal: '/env/evergreen2/layers/evrock007_normal.dds', normalScale: 3 },
      rock: [
        { albedo: '/env/evergreen2/layers/evrock007_albedo.dds', scale: 14.5, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 14 },
        { albedo: '/env/evergreen2/layers/evrock006_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 8 },
        { albedo: '/env/evergreen2/layers/evrock002_albedo.dds', scale: 7, normal: '/env/evergreen2/layers/evrock007_normal.dds', normalScale: 4 },
        { albedo: '/env/evergreen2/layers/evrock006_albedo.dds', scale: 4, normal: '/env/evergreen2/layers/evrock007_normal.dds', normalScale: 4 },
      ],
      macro: { albedo: '/env/evergreen/layers/macrotexture001_albedo.dds', scale: 8.75 },
      base: { albedo: '/env/evergreen2/layers/eg_gravel005_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/eg_rock_normal.dds', normalScale: 4 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      sand:   { albedo: '/env/evergreen/layers/sandlight_albedo.dds', scale: 6, normal: '/env/evergreen/layers/sandlight_normals.dds', normalScale: 6 },
      cliff:  { albedo: '/env/evergreen2/layers/evrock006c_albedo.dds', scale: 10, normal: '/env/evergreen2/layers/evrock006_normal.dds', normalScale: 10 },
      snow:   { albedo: '/env/evergreen2/layers/eg_snow_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_snow_normal.dds', normalScale: 6 },
      accent: { albedo: '/env/evergreen2/layers/evhostas001_albedo.dds', scale: 6, normal: '/env/evergreen2/layers/eg_grass001_normal.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0, 0.7, 1.5],
      colorLerp: [0.064, 0.119],
      refractionScale: 0.375,
      fresnelBias: 0.15,
      fresnelPower: 1.5,
      unitReflection: 0.5,
      skyReflection: 1.5,
      sunShininess: 50,
      sunStrength: 10,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.8127, 0.4741, 0.3386],
      sunReflection: 5,
      sunGlow: 0.1,
      texPathCubeMap: '/textures/engine/waterCubemap.dds',
      texPathWaterRamp: '/textures/engine/waterramp.dds',
      waveNormalRepeats: [0.0009, 0.009, 0.05, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0.5, -0.95] },
        { path: '/textures/engine/waves.dds', movement: [0.05, -0.095] },
        { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
        { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.5,
      sunDirection: [-0.0984, 0.7071, 0.7002],
      sunAmbience: [0, 0, 0],
      sunColor: [1.39, 1.3, 1.52],
      shadowFillColor: [0.31, 0.31, 0.45],
      specularColor: [0.04, 0.04, 0.04, 0],
      bloom: 0.08,
      fogColor: [0.47, 0.52, 0.58],
    },
    skybox: {
      horizonColor: [0.5559, 0.6653, 0.72],
      zenithColor: [0.14, 0.39, 0.64],
      midColor: [0, 0, 0],
      cirrusColor: [0.97, 0.97, 0.97],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/defaultskycube.dds' },
    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor: '707070ff',
      miniMapShoreColor: 'e0c98cff',
      miniMapLandStartColor: '6b6375ff',
      miniMapLandEndColor: 'b0ceceff',
    },
    props: { family: 'evergreen' },
  },
  {
    id: 'lava',
    label: 'Lava',
    blurb: 'Black basalt, ash drift, molten glow from below.',
    swatch: ['#2a2320', '#ff6a1e', '#8a2b12'],
    // Captured from the stock map X1MP_004, floats rounded to four decimals.
    textures: {
      sand: { albedo: '/env/lava/layers/lav_macrotexture000b_albedo.dds', scale: 4, normal: '/env/tropical/layers/trop_sand_normal.dds', normalScale: 4 },
      rock: [
        { albedo: '/env/lava/layers/lav_rock07b_albedo.dds', scale: 8, normal: '/env/lava/layers/lav_rock09_nornals.dds', normalScale: 4 },
        { albedo: '/env/lava/layers/lav_rock02b_albedo.dds', scale: 8, normal: '/env/lava/layers/lav_rock09_nornals.dds', normalScale: 4 },
        { albedo: '/env/lava/layers/lav_rock10_albedo.dds', scale: 5, normal: '/env/lava/layers/lav_rock10_nornals.dds', normalScale: 5 },
        { albedo: '/env/lava/layers/lav_rock03b_albedo.dds', scale: 6, normal: '/env/lava/layers/lav_rock04_normals.dds', normalScale: 6 },
        { albedo: '/env/lava/layers/lav_rock09b_albedo.dds', scale: 6, normal: '/env/lava/layers/lav_rock09_nornals.dds', normalScale: 6 },
        { albedo: '/env/lava/layers/lav_rock09b_albedo.dds', scale: 9, normal: '/env/lava/layers/lav_rock09_nornals.dds', normalScale: 7 },
      ],
      dirt: { albedo: '/env/lava/layers/lav_cracked02b_albedo.dds', scale: 8, normal: '/env/tropical/layers/trop_none_normal.dds', normalScale: 8 },
      accent: { albedo: '/env/lava/layers/lav_lava02_albedo.dds', scale: 9, normal: '/env/tropical/layers/trop_none_normal.dds', normalScale: 7 },
      macro: { albedo: '/env/evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      base: { albedo: '/env/lava/layers/lav_macrotexture000b_albedo.dds', scale: 4, normal: '/env/tropical/layers/trop_sand_normal.dds', normalScale: 4 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      grass:  { albedo: '/env/lava/layers/lav_cracked_albedo.dds', scale: 6, normal: '/env/lava/layers/lav_cracked02_normals.dds', normalScale: 6 },
      gravel: { albedo: '/env/lava/layers/lav_gravel_albedo.dds', scale: 6, normal: '/env/lava/layers/lav_gravel_normals.dds', normalScale: 6 },
      cliff:  { albedo: '/env/lava/layers/lav_rock04_albedo.dds', scale: 8, normal: '/env/lava/layers/lav_rock04_normals.dds', normalScale: 8 },
      snow:   { albedo: '/env/lava/layers/lav_ribbon01_albedo.dds', scale: 6, normal: '/env/lava/layers/lav_ribbon_normals.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0.72, 0.97, 1.16],
      colorLerp: [0, 0],
      refractionScale: 0.386,
      fresnelBias: 0,
      fresnelPower: 1.86,
      unitReflection: 0.67,
      skyReflection: 0.348,
      sunShininess: 16.5,
      sunStrength: 7.35,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.52, 0.61, 0.9],
      sunReflection: 10,
      sunGlow: 0.11,
      texPathCubeMap: '/textures/engine/watercubemap.dds',
      texPathWaterRamp: '/textures/engine/waterramp_redrock03.dds',
      waveNormalRepeats: [0.05, 0.05, 0.1, 0.8],
      waveTextures: [
        { path: '/textures/engine/waves000.dds', movement: [-0.0052, 0.0295] },
        { path: '/textures/engine/waves.dds', movement: [-0.0025, 0.0043] },
        { path: '/textures/engine/waves001.dds', movement: [0.0014, 0.0079] },
        { path: '/textures/engine/waves001.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.3,
      sunDirection: [0, 0.6157, -0.788],
      sunAmbience: [0.09, 0.18, 0.35],
      sunColor: [1.12, 1.12, 1.12],
      shadowFillColor: [0.29, 0.31, 0.55],
      specularColor: [0, 0, 0, 0],
      bloom: 0.08,
      fogColor: [0, 0, 0],
    },
    skybox: {
      horizonColor: [0.1292, 0.1527, 0.18],
      zenithColor: [0, 0, 0],
      midColor: [0, 0, 0],
      cirrusColor: [0.39, 0.62, 0.68],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus001_512.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/skycube_evergreen03.dds' },
    minimap: {
      miniMapDeepWaterColor: 'ff3e0eff',
      miniMapContourColor: 'ff5c21ff',
      miniMapShoreColor: 'ff8547ff',
      miniMapLandStartColor: '329d4cff',
      miniMapLandEndColor: 'ffffffff',
    },
    props: { family: 'lava' },
  },
  {
    id: 'swamp',
    label: 'Swamp',
    blurb: 'Wet moss and silt, heavy green haze, brown water.',
    swatch: ['#3d4a2b', '#7a8a5c', '#4a4028' ],
    // Captured from the community map windy_swamp.v0021 (no stock map uses the swamp layers), floats rounded to four decimals.
    textures: {
      dirt: [
        { albedo: '/env/Swamp/layers/Sw_Mudder_01_albedo.dds', scale: 8, normal: '/env/Swamp/layers/Nun_normal.dds', normalScale: 0 },
        { albedo: '/env/Swamp/layers/Sw_Mudder_04_albedo.dds', scale: 8, normal: '/env/Swamp/layers/Nun_normal.dds', normalScale: 8 },
        { albedo: '/env/Evergreen2/Layers/Eg_Dirt003_albedo.dds', scale: 8, normal: '/env/Evergreen2/Layers/EG_Grass002_normal.dds', normalScale: 8 },
        { albedo: '/env/Swamp/layers/Sw_Mudder_04_albedo.dds', scale: 8, normal: '/env/Swamp/layers/Sw_Mudder_03_normals.dds', normalScale: 8 },
      ],
      rock: [
        { albedo: '/env/Swamp/layers/Sw_Rocky_03_albedo.dds', scale: 8, normal: '/env/Swamp/layers/Sw_Sphagnum_02_normals.dds', normalScale: 8 },
        { albedo: '/env/Evergreen2/Layers/EvRock008_albedo.dds', scale: 8, normal: '/env/Evergreen2/Layers/EvRock006_normal.dds', normalScale: 8 },
        { albedo: '/env/Swamp/layers/Sw_Rocky_03_albedo.dds', scale: 8, normal: '/env/Tundra/Layers/Tund_sandLight_normal.dds', normalScale: 8 },
      ],
      grass: { albedo: '/env/Swamp/layers/Sw_Mossy_01_albedo.dds', scale: 8, normal: '/env/Swamp/layers/Sw_Mudder_03_normals.dds', normalScale: 8 },
      gravel: { albedo: '/env/Evergreen2/Layers/EG_Gravel002_albedo.DDS', scale: 8, normal: '/env/Tundra/Layers/Tund_sandLight_normal.dds', normalScale: 8 },
      macro: { albedo: '/env/Evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      base: { albedo: '/env/Swamp/layers/Sw_Mudder_01_albedo.dds', scale: 8, normal: '/env/Swamp/layers/Nun_normal.dds', normalScale: 0 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      sand:   { albedo: '/env/swamp/layers/sw_mudder_02_albedo.dds', scale: 6, normal: '/env/swamp/layers/sw_mudder_03_normals.dds', normalScale: 6 },
      cliff:  { albedo: '/env/swamp/layers/sw_rocky_01_albedo.dds', scale: 8, normal: '/env/swamp/layers/sw_rocky_01_normals.dds', normalScale: 8 },
      snow:   { albedo: '/env/swamp/layers/sw_sphagnum_01_albedo.dds', scale: 6, normal: '/env/swamp/layers/sw_sphagnum_02_normals.dds', normalScale: 6 },
      accent: { albedo: '/env/swamp/layers/sw_ferns_01_albedo.dds', scale: 6, normal: '/env/swamp/layers/sw_grass_03_normals.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0.5123, 0.6806, 0],
      colorLerp: [0.18, 0.3],
      refractionScale: 0.38,
      fresnelBias: 1,
      fresnelPower: 1.5,
      unitReflection: 0.1,
      skyReflection: 0,
      sunShininess: 78.9,
      sunStrength: 1,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0, 0, 0],
      sunReflection: 2.02,
      sunGlow: 0.165,
      texPathCubeMap: '/textures/environment/skycube_evergreen01a.dds',
      texPathWaterRamp: '/textures/engine/waterramp.dds',
      waveNormalRepeats: [0.08, 0.009, 0.06, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0, 0.01] },
        { path: '/textures/engine/waves.dds', movement: [-0.0866, 0.05] },
        { path: '/textures/engine/waves001.dds', movement: [0.0013, 0.0149] },
        { path: '/textures/engine/waves001.dds', movement: [0.0049, 0.0049] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.92,
      sunDirection: [0.0551, 0.4787, 0.8763],
      sunAmbience: [0.031, 0.2095, 0.2018],
      sunColor: [1.5197, 1.3676, 0.9693],
      shadowFillColor: [0.4779, 0.5167, 0.7639],
      specularColor: [0.1858, 0, 0, 0],
      bloom: 0.03,
      fogColor: [0.3002, 0.5909, 0.4888],
    },
    skybox: {
      horizonColor: [0.6486, 0.8205, 0.84],
      zenithColor: [0.22, 0.41, 0.72],
      midColor: [0, 0, 0],
      cirrusColor: [1.16, 1.16, 1.23],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/skycube_evergreen01a.dds' },
    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor: '000000ff',
      miniMapShoreColor: 'e1c88dff',
      miniMapLandStartColor: '6c6577ff',
      miniMapLandEndColor: 'b0ceceff',
    },
    props: { family: 'swamp' },
  },
  {
    id: 'redrocks',
    label: 'Red Barrens',
    blurb: 'Iron-red rock and dust, dry light, no green at all.',
    swatch: ['#8a3a20', '#d98a5c', '#5a2a18'],
    // Captured from the stock map SCMP_014, floats rounded to four decimals.
    textures: {
      sand: { albedo: '/env/red barrens/layers/rb_sand_albedo.dds', scale: 4, normal: '/env/red barrens/layers/rb_sandwet_normal.dds', normalScale: 6.75 },
      rock: [
        { albedo: '/env/red barrens/layers/rb_redmud_albedo.dds', scale: 4, normal: '/env/red barrens/layers/rb_rock_normal.dds', normalScale: 13.75 },
        { albedo: '/env/red barrens/layers/rb_rock07_albedo.dds', scale: 6, normal: '/env/red barrens/layers/rb_rock_normal.dds', normalScale: 4 },
        { albedo: '/env/red barrens/layers/rb_rock06_albedo.dds', scale: 15.75, normal: '/env/red barrens/layers/rb_rock_normal.dds', normalScale: 29.5 },
      ],
      dirt: { albedo: '/env/red barrens/layers/rb_cracked02_albedo.dds', scale: 2, normal: '/env/red barrens/layers/rb_cracked02_normal.dds', normalScale: 2 },
      macro: { albedo: '/env/red barrens/layers/macrotexture001_albedo.dds', scale: 128 },
      base: { albedo: '/env/red barrens/layers/rb_sand_albedo.dds', scale: 4, normal: '/env/red barrens/layers/rb_sandwet_normal.dds', normalScale: 6.75 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      grass:  { albedo: '/env/red barrens/layers/rb_cracked_albedo.dds', scale: 4, normal: '/env/red barrens/layers/rb_cracked_normal.dds', normalScale: 4 },
      gravel: { albedo: '/env/red barrens/layers/rb_gravel01_albedo.dds', scale: 4, normal: '/env/red barrens/layers/rb_rock_normal.dds', normalScale: 4 },
      cliff:  { albedo: '/env/red barrens/layers/rb_rock09_albedo.dds', scale: 8, normal: '/env/red barrens/layers/rb_rock09_normal.dds', normalScale: 8 },
      snow:   { albedo: '/env/red barrens/layers/rb_sandwet01_albedo.dds', scale: 4, normal: '/env/red barrens/layers/rb_sandwet_normal.dds', normalScale: 4 },
      accent: { albedo: '/env/red barrens/layers/rb_rock03_albedo.dds', scale: 6, normal: '/env/red barrens/layers/rb_rock06_normal.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0.44, 0.13, 0.04],
      colorLerp: [0.6, 0],
      refractionScale: 0.375,
      fresnelBias: 0,
      fresnelPower: 1.3,
      unitReflection: 1,
      skyReflection: 0.734,
      sunShininess: 11,
      sunStrength: 4.125,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.42, 0.51, 0.83],
      sunReflection: 1.83,
      sunGlow: 0.083,
      texPathCubeMap: '/textures/environment/skycube_redrocks08a.dds',
      texPathWaterRamp: '/textures/engine/waterramp_redrock01.dds',
      waveNormalRepeats: [0.05, 0.05, 0.1, 0.8],
      waveTextures: [
        { path: '/textures/engine/waves000.dds', movement: [-0.0052, 0.0295] },
        { path: '/textures/engine/waves.dds', movement: [-0.0025, 0.0043] },
        { path: '/textures/engine/waves001.dds', movement: [0.0014, 0.0079] },
        { path: '/textures/engine/waves001.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.6,
      sunDirection: [-0.752, 0.6428, -0.1462],
      sunAmbience: [0, 0, 0],
      sunColor: [1.33, 0.77, 0.64],
      shadowFillColor: [0.58, 0.46, 0.46],
      specularColor: [0, 0, 0.19, 0],
      bloom: 0,
      fogColor: [0.72, 0.24, 0.12],
    },
    skybox: {
      horizonColor: [0.67, 0.17, 0.17],
      zenithColor: [0.6361, 0.14, 0],
      midColor: [0, 0, 0],
      cirrusColor: [1.76, 0.94, 0.75],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/skycube_redrocks08a.dds' },
    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor: '707070ff',
      miniMapShoreColor: 'e0c98cff',
      miniMapLandStartColor: '6b6375ff',
      miniMapLandEndColor: 'b0ceceff',
    },
    props: { family: 'redrocks' },
  },
  {
    id: 'geothermal',
    label: 'Geothermal',
    blurb: 'Grey stone, sulphur staining, steam-lit sky.',
    swatch: ['#6b6b66', '#c8b45c', '#8a9aa8'],
    // Captured from the stock map X1MP_006, floats rounded to four decimals.
    textures: {
      dirt: [
        { albedo: '/env/geothermal/layers/geo_dirt_01_albedo.dds', scale: 6, normal: '/env/desert/layers/des_rock_normal.dds', normalScale: 15.75 },
        { albedo: '/env/geothermal/layers/geo_dirt_01_albedo.dds', scale: 10.25, normal: '/env/evergreen2/layers/evtrans01_normals.dds', normalScale: 11 },
        { albedo: '/env/geothermal/layers/geo_dirt_01_albedo.dds', scale: 6.75, normal: '/env/evergreen2/layers/evtrans01_normals.dds', normalScale: 6.75 },
      ],
      accent: [
        { albedo: '/env/geothermal/layers/geo_lavamd_02_albedo.dds', scale: 4, normal: '/env/desert/layers/des_rock_normal.dds', normalScale: 4 },
        {
          albedo: '/env/geothermal/layers/geo_lavalt_01_albedo.dds',
          scale: 6.75,
          normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds',
          normalScale: 6.75,
        },
        {
          albedo: '/env/geothermal/layers/geo_lavamd_03_albedo.dds',
          scale: 4.5,
          normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds',
          normalScale: 11.5,
        },
      ],
      rock: [
        { albedo: '/env/geothermal/layers/geo_ashley_01_albedo.dds', scale: 3, normal: '/env/desert/layers/des_rock_normal.dds', normalScale: 8 },
        { albedo: '/env/geothermal/layers/geo_rock001_albedo.dds', scale: 7.25, normal: '/env/tropical/layers/trop_rock_normal.dds', normalScale: 6.75 },
      ],
      macro: { albedo: '/env/evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      base: { albedo: '/env/geothermal/layers/geo_dirt_01_albedo.dds', scale: 6, normal: '/env/desert/layers/des_rock_normal.dds', normalScale: 15.75 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      grass:  { albedo: '/env/geothermal/layers/geo_ashley_01_albedo.dds', scale: 6, normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds', normalScale: 6 },
      sand:   { albedo: '/env/geothermal/layers/geo_ashley_01_albedo.dds', scale: 4, normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds', normalScale: 4 },
      gravel: { albedo: '/env/geothermal/layers/geo_rock002_albedo.dds', scale: 6, normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds', normalScale: 6 },
      cliff:  { albedo: '/env/geothermal/layers/geo_rock002_albedo.dds', scale: 9, normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds', normalScale: 9 },
      snow:   { albedo: '/env/geothermal/layers/geo_lavalt_01_albedo.dds', scale: 6, normal: '/env/geothermal/layers/geo_lavadk_01_normals.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [1.03, 1.03, 0],
      colorLerp: [0, 0.165],
      refractionScale: 0.211,
      fresnelBias: 0.02,
      fresnelPower: 1.16,
      unitReflection: 0.5,
      skyReflection: 0.422,
      sunShininess: 50,
      sunStrength: 10,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.22, 0.26, 0.33],
      sunReflection: 5.5,
      sunGlow: 0.1,
      texPathCubeMap: '/textures/environment/skycube_geothermal02a.dds',
      texPathWaterRamp: '/textures/engine/waterramp.dds',
      waveNormalRepeats: [0.0009, 0.009, 0.05, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves.dds', movement: [0.5, -0.95] },
        { path: '/textures/engine/waves.dds', movement: [0.05, -0.095] },
        { path: '/textures/engine/waves.dds', movement: [0.01, 0.03] },
        { path: '/textures/engine/waves.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.2,
      sunDirection: [0.689, 0.3746, 0.6204],
      sunAmbience: [0.04, 0.06, 0.04],
      sunColor: [1.33, 1.49, 1.19],
      shadowFillColor: [0.15, 0.21, 0.29],
      specularColor: [0, 2, 0, 0],
      bloom: 0.05,
      fogColor: [0.58, 0.37, 0.26],
    },
    skybox: {
      horizonColor: [0.5292, 0.4277, 0.33],
      zenithColor: [0.11, 0.1608, 0.11],
      midColor: [0, 0, 0],
      cirrusColor: [1, 0.75, 0.44],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/blackbackground.dds', skyCubePath: '/textures/environment/skycube_geothermal02a.dds' },
    minimap: {
      miniMapDeepWaterColor: 'b58c47ff',
      miniMapContourColor: '707070ff',
      miniMapShoreColor: 'e0c98cff',
      miniMapLandStartColor: '6b6375ff',
      miniMapLandEndColor: 'b0ceceff',
    },
    props: { family: 'geothermal' },
  },
  {
    id: 'crystalline',
    label: 'Crystalline',
    blurb: 'Alien violet mineral fields with hard specular light.',
    swatch: ['#7a5ca8', '#c8a8ff', '#2b2340'],
    // Captured from the stock map X1MP_009, floats rounded to four decimals.
    textures: {
      accent: [
        { albedo: '/env/crystalline/layers/crystalwerk01_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_04_01_normal.dds', normalScale: 15 },
        { albedo: '/env/crystalline/layers/crystalwerk04_b_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_01_01_normal.dds', normalScale: 6 },
        { albedo: '/env/crystalline/layers/crystalwerk02b_albedo.dds', scale: 6, normal: '/env/crystalline/layers/crystalwerk02b_normal.dds', normalScale: 6 },
      ],
      sand: { albedo: '/env/crystalline/layers/cr_sandwet_albedo.dds', scale: 3, normal: '/env/red barrens/layers/rb_cracked02_normal.dds', normalScale: 10 },
      rock: [
        { albedo: '/env/crystalline/layers/cr_rock05_albedo.dds', scale: 10, normal: '/env/crystalline/layers/cr_09_01_normal.dds', normalScale: 10 },
        { albedo: '/env/crystalline/layers/cr_rock002b_albedo.dds', scale: 8, normal: '/env/crystalline/layers/cr_rock002b_normal.dds', normalScale: 8 },
        { albedo: '/env/crystalline/layers/cryst_rock01_albedo.dds', scale: 7, normal: '/env/crystalline/layers/cryst_rock01_normal.dds', normalScale: 7 },
        { albedo: '/env/crystalline/layers/cr_rock001_albedo.dds', scale: 12, normal: '/env/crystalline/layers/cr_07_01b_normal.dds', normalScale: 8 },
      ],
      macro: { albedo: '/env/evergreen/layers/macrotexture000_albedo.dds', scale: 128 },
      base: { albedo: '/env/crystalline/layers/crystalwerk01_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_04_01_normal.dds', normalScale: 15 },
      // Roles the source map did not have, from the same family, so every
      // layer gets a texture of its own instead of a neighbour role's.
      grass:  { albedo: '/env/crystalline/layers/cr_02_01_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_02_01_normal.dds', normalScale: 6 },
      dirt:   { albedo: '/env/crystalline/layers/cr_03_01_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_03_01_normal.dds', normalScale: 6 },
      gravel: { albedo: '/env/crystalline/layers/cr_05_01_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_05_01_normal.dds', normalScale: 6 },
      cliff:  { albedo: '/env/crystalline/layers/cr_rock004_albedo.dds', scale: 10, normal: '/env/crystalline/layers/cr_rock002b_normal.dds', normalScale: 10 },
      snow:   { albedo: '/env/crystalline/layers/cr_08_01_albedo.dds', scale: 6, normal: '/env/crystalline/layers/cr_08_01_normal.dds', normalScale: 6 },
    },
    water: {
      surfaceColor: [0.29, 0.28, 0.81],
      colorLerp: [0.128, 0.679],
      refractionScale: 0.5,
      fresnelBias: 0.34,
      fresnelPower: 1.68,
      unitReflection: 0.257,
      skyReflection: 0.44,
      sunShininess: 100,
      sunStrength: 6.875,
      sunDirection: [0.0995, -0.9626, 0.2519],
      sunColor: [0.29, 0.39, 0.62],
      sunReflection: 0.64,
      sunGlow: 0.789,
      texPathCubeMap: '/textures/environment/envcube_scx1proto02.dds',
      texPathWaterRamp: '/textures/engine/waterramp_lava.dds',
      waveNormalRepeats: [0.05, 0.05, 0.1, 0.5],
      waveTextures: [
        { path: '/textures/engine/waves000.dds', movement: [-0.0052, 0.0295] },
        { path: '/textures/engine/waves.dds', movement: [-0.0003, 0.0004] },
        { path: '/textures/engine/waves001.dds', movement: [0.0014, 0.0079] },
        { path: '/textures/engine/waves001.dds', movement: [0.0005, 0.0009] },
      ],
    },
    lighting: {
      lightingMultiplier: 1.16,
      sunDirection: [0.5504, 0.4848, 0.6797],
      sunAmbience: [0, 0, 0],
      sunColor: [0.94, 1.01, 1.3],
      shadowFillColor: [0.36, 0.36, 0.51],
      specularColor: [0.18, 1.14, 2, 0],
      bloom: 0,
      fogColor: [0.2, 0.2, 0.22],
    },
    skybox: {
      horizonColor: [0.2461, 0.2773, 0.3047],
      zenithColor: [0, 0.25, 0.5],
      midColor: [0, 0, 0],
      cirrusColor: [0.55, 0.61, 0.72],
      cirrusMultiplier: 1.8,
      cirrusTexture: '/textures/environment/cirrus000.dds',
      albedo: '/textures/environment/Decal_test_Albedo003.dds',
      glow: '/textures/environment/Decal_test_Glow003.dds',
      decalGlowMultiplier: 0.1,
    },
    env: { backgroundPath: '/textures/environment/defaultbackground.dds', skyCubePath: '/textures/environment/skycube_scx1proto02.dds' },
    minimap: {
      miniMapDeepWaterColor: 'ff3e0eff',
      miniMapContourColor: 'ff5c21ff',
      miniMapShoreColor: 'ff8547ff',
      miniMapLandStartColor: '329d4cff',
      miniMapLandEndColor: 'ffffffff',
    },
    props: { family: 'crystalline' },
  },
];

export const getPreset = (id) => BIOME_PRESETS.find(p => p.id === id) ?? null;

export default BIOME_PRESETS;
