'use strict';
/**
 * scmapVersion.js — Rewrite a .scmap from one format version into another.
 *
 * The three versions that exist in shipped content are 53 (the 2007 GPG campaign
 * format), 56 (the bulk of community maps) and 60 (the current era). They are not
 * three dialects of one layout: 53 stores its strata interleaved and six at a
 * time, has no second texture mask, no minimap colour ramp and no skybox, while
 * 60 adds an imager offset and a whole skybox block on top of 56.
 *
 * Reading and writing both already live in utils/scmap.js, and this module owns
 * only the step between them: given the parsed map, reshape the fields the target
 * version stores differently, then let the existing writer emit it. There is no
 * second copy of the field order here — writeDatastreamFromData is the one that
 * knows it, which is why converting cannot drift out of step with parsing.
 *
 * Every conversion reports what it did in `notes`. Going up invents the blocks the
 * older format never stored; going down throws away the ones the older format has
 * nowhere to put. Neither is reversible, so the notes are the deliverable as much
 * as the bytes are — see planConversion(), which produces them without writing.
 *
 * Verified 2026-09-07 against the local corpus: of the 428 parseable maps, 426
 * round-trip byte-identically through read → write. The two that do not are
 * Ice_Floes (truncated on disk) and adaptive_metir, which stores integers in the
 * two float header lanes both parsers discard; the writer normalises them. That
 * is what makes a diff between two versions attributable to the conversion rather
 * than to the codec.
 */

const {
  readDatastream,
  writeDatastreamFromData,
} = require('./scmap');

// ═══════════════════════════════════════════════════════════════════════════
// VERSION FACTS
// ═══════════════════════════════════════════════════════════════════════════

// The versions this converter will read and write. The engine also gates on 51,
// 52, 54, 55, 57, 58 and 59, but no shipped file uses them and the parser refuses
// them, so they are not offered as targets either.
const CONVERTIBLE_VERSIONS = [53, 56, 60];

const VERSION_LABELS = {
  53: '2007 GPG campaign format',
  56: 'Forged Alliance / community',
  60: 'Current FAF era',
};

// Below 56 the layout is the old one throughout. The engine splits the individual
// blocks at 54 and 55, but 53 is the only sub-56 version that exists, so one flag
// covers every difference that can be verified against a real file.
const isLegacy = (v) => v < 56;

// ── Stratum slots ────────────────────────────────────────────────────────────
// v56+ stores 10 albedo records — Lower, Stratum0…7, Upper — and 9 normals, one
// for each of those but the Upper (which carries a macrotexture or an info sheet,
// not a tiling detail layer, so it has no tangent normal to pair with).
//
// v53 stores six interleaved {albedo, normal} records. Which six is written down
// nowhere; it was read off the corpus. In all 26 local v53 maps record 5 is a
// macrotexture at a scale of 26–128 with an empty normal — that is the Upper slot
// — and only a low mask exists, whose four channels address exactly four strata.
// So the six are Lower, Stratum0…3, Upper, and record 5 is the tenth albedo
// rather than the sixth.
const LEGACY_SLOT_TO_MODERN = [0, 1, 2, 3, 4, 9];

const MODERN_ALBEDO_SLOTS = 10;
const MODERN_NORMAL_SLOTS = 9;
const LEGACY_SLOTS        = 6;

const SLOT_NAMES = ['Lower', 'Stratum0', 'Stratum1', 'Stratum2', 'Stratum3',
                    'Stratum4', 'Stratum5', 'Stratum6', 'Stratum7', 'Upper'];

// ── Minimap ramp ─────────────────────────────────────────────────────────────
// v53 has no colour ramp: the engine hardcodes one. v56+ reads a contour interval
// and five colours, so converting upwards has to put something there. 151 of the
// 156 local v60 maps carry exactly these values, which makes them the editor's
// default rather than one map's taste.
const DEFAULT_MINIMAP = {
  contourInterval: 10,
  deepWaterColor:  'b58c47ff',
  contourColor:    '000000ff',
  shoreColor:      'e1c88dff',
  landStartColor:  '6c6577ff',
  landEndColor:    'b0ceceff',
};

// What a v53 map stores in place of that ramp.
const LEGACY_MINIMAP_STRING  = 'No Tileset';
const LEGACY_MINIMAP_UNKNOWN = 6;

// ── The stratum-mask count ───────────────────────────────────────────────────
// A v53 map writes an i32 count before its texture mask and the engine adopts
// index 0 for both mask sheets. Every local v53 map stores 1 there. utils/scmap.js
// reads the lane as an opaque `unknownAfterNormalMap`; the value below is what has
// to go back into it when writing a v53 file that was not one to begin with.
const LEGACY_MASK_COUNT_HEX = '01000000';

// v57+ stores a float imagerElevationOffset that older versions do not have. Zero
// is what every local v60 map carries.
const DEFAULT_IMAGER_OFFSET_HEX = '00000000';

// ── Default skybox (v58+, in practice v60) ───────────────────────────────────
// Below 58 the engine derives the dome from the world bounds, so a v53 or v56 map
// has no skybox to carry forward and one has to be supplied. 97 of the 156 local
// v60 maps share this block byte for byte, planets and cirrus layers included, at
// every map size — it is the FAF editor's default sky. Only `position` and `scale`
// track the map: position is its centre, and scale is the width times the constant
// below, which reproduces the stored value exactly at 256, 512, 1024, 2048 and 4096.
const SKYBOX_SCALE_PER_OGRID = 2.2882449626922607421875;

const DEFAULT_SKYBOX = {
  horizonHeight:       -42.5,
  subHeight:           1.2566369771957397,
  subDivAx:            16,
  subDivHeight:        6,
  zenithHeight:        293.507080078125,
  horizonColor:        [0.6485937237739563, 0.8204687237739563, 0.8399999737739563],
  zenithColor:         [0.21999996900558472, 0.4099999666213989, 0.7199999690055847],
  decalGlowMultiplier: 0.10000000149011612,
  albedo:              '/textures/environment/Decal_test_Albedo003.dds',
  glow:                '/textures/environment/Decal_test_Glow003.dds',
  planets: [
    { position: [2190.58056640625, 570.74267578125, -1020.002685546875],    rotation: -1.5847588777542114, scale: [183, 183], uv: [0, 0.5, 0.5, 0.5] },
    { position: [2759.315673828125, 206.27880859375, -118.42242431640625],  rotation: -1.7575465440750122, scale: [55, 55],   uv: [0, 0.5, 0.5, 0.5] },
    { position: [2756.078125, 646.0668334960938, 319.32708740234375],       rotation: 0, scale: [22, 22], uv: [0.5, 0, 0.5, 0.5] },
    { position: [1821.5467529296875, 802.55938720703125, 2281.57568359375],  rotation: 0, scale: [15, 15], uv: [0.5, 0, 0.5, 0.5] },
    { position: [2780.864990234375, 583.7109375, 467.8984069824219],        rotation: 0, scale: [10, 10], uv: [0.5, 0, 0.5, 0.5] },
    { position: [2812.304931640625, 423.06591796875, 370.4954528808594],    rotation: 0, scale: [7, 7],   uv: [0.5, 0, 0.5, 0.5] },
    { position: [-1591.350830078125, 318.7024230957031, 1494.22021484375],  rotation: 0, scale: [40, 40], uv: [0.5, 0, 0.5, 0.5] },
    { position: [-992.08740234375, 463.45172119140625, -1223.899169921875], rotation: 0, scale: [18, 18], uv: [0.5, 0, 0.5, 0.5] },
    { position: [-677.4599609375, 261.37286376953125, -1489.8193359375],    rotation: 0, scale: [10, 10], uv: [0.5, 0, 0.5, 0.5] },
  ],
  midColor:         [0, 0, 0],
  cirrusMultiplier: 1.7999999523162842,
  cirrusColor:      [1.159999966621399, 1.159999966621399, 1.2300000190734863],
  cirrusTexture:    '/textures/environment/cirrus000.dds',
  cirrusLayers: [
    { frequency: [0.00009999999747378752, 0.00009999999747378752], speed: 7.799999713897705,  direction: [0.43208569288253784, -0.9018325209617615] },
    { frequency: [0.0010108000133186579, 0.0031888000667095184],   speed: 1.2799999713897705, direction: [1, 0] },
    { frequency: [0.0006445000180974603, 0.0010108000133186579],   speed: 0,                  direction: [0.9499720931053162, 0.3123348653316498] },
    { frequency: [0.003367000026628375, 0.005911299958825111],     speed: 0.550000011920929,  direction: [0.9995598793029785, 0.029666190966963768] },
  ],
  clouds7: 0,
};

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════════

// An unused stratum record. The scale is not cosmetic even with no texture bound:
// terrain.fx divides the world position by it to get UVs, so a zero there is a
// division by zero waiting for someone to fill the slot in. 1401 of the 1426 empty
// records in the local corpus carry 4 — that is the convention, and it is also the
// only value that is safe.
const EMPTY_SCALE  = 4;
const EMPTY_RECORD = () => ({ path: '', scale: EMPTY_SCALE });

const filled = (rec) => !!(rec && typeof rec.path === 'string' && rec.path.trim() !== '');

function defaultSkyBox(width, height) {
  return {
    ...DEFAULT_SKYBOX,
    position: [width / 2, 0, height / 2],
    // Math.fround because the field is written as a float32: rounding here rather
    // than in the writer keeps a converted map's skybox scale bit-identical to the
    // one a native v60 map of the same size stores.
    scale:        Math.fround(width * SKYBOX_SCALE_PER_OGRID),
    planets:      DEFAULT_SKYBOX.planets.map(p => ({ ...p })),
    cirrusLayers: DEFAULT_SKYBOX.cirrusLayers.map(c => ({ ...c })),
  };
}

// A mask sheet of the same encoding and dimensions as `mask`, painted with
// nothing. v53 has no high mask, so converting upwards has to make one; copying
// the low mask's own header is what guarantees the result has the format, size and
// mip count the engine expects for this map, without this module having to know
// how to write a DDS.
function blankMaskLike(mask) {
  const DDS_HEADER = 128;
  const out = Buffer.from(mask.data);
  if (out.length > DDS_HEADER && out.slice(0, 4).toString('latin1') === 'DDS ') {
    out.fill(0, DDS_HEADER);
  } else {
    out.fill(0);
  }
  return { data: out, format: mask.format };
}

// ═══════════════════════════════════════════════════════════════════════════
// THE MIGRATION
// ═══════════════════════════════════════════════════════════════════════════

/**
 * One pass over everything that differs between two versions.
 *
 * Runs in two modes off the same code path so the preview a user approves and the
 * conversion that follows can never describe different things: with `apply` false
 * it only collects notes, with `apply` true it also reshapes `data` in place.
 *
 * Note levels: 'info' — something was carried over or defaulted; 'loss' — data the
 * target version cannot store was dropped.
 */
function migrate(data, target, apply) {
  const from  = data.version;
  const notes = [];
  const note  = (level, title, text) => notes.push({ level, title, text });

  if (!CONVERTIBLE_VERSIONS.includes(target)) {
    throw new Error(
      `Cannot convert to version ${target}: this tool writes ` +
      `${CONVERTIBLE_VERSIONS.join(', ')}, the only versions that occur in shipped content.`
    );
  }
  if (!CONVERTIBLE_VERSIONS.includes(from)) {
    throw new Error(
      `Cannot convert from version ${from}: this tool reads ${CONVERTIBLE_VERSIONS.join(', ')}.`
    );
  }
  if (from === target) {
    note('info', 'Nothing to convert', `The map is already version ${target}.`);
    return notes;
  }

  const wasLegacy = isLegacy(from);
  const nowLegacy = isLegacy(target);
  const width     = data.size[0];
  const height    = data.size[1];

  // ── Stratum records ────────────────────────────────────────────────────────
  if (wasLegacy && !nowLegacy) {
    const albedo = Array.from({ length: MODERN_ALBEDO_SLOTS }, EMPTY_RECORD);
    const normal = Array.from({ length: MODERN_NORMAL_SLOTS }, EMPTY_RECORD);
    let droppedUpperNormal = null;

    for (let i = 0; i < LEGACY_SLOTS; i++) {
      const slot = LEGACY_SLOT_TO_MODERN[i];
      if (data.textures[i]) albedo[slot] = { ...data.textures[i] };
      if (!data.normals[i]) continue;
      if (slot < MODERN_NORMAL_SLOTS) normal[slot] = { ...data.normals[i] };
      else if (filled(data.normals[i])) droppedUpperNormal = data.normals[i].path;
    }

    if (apply) { data.textures = albedo; data.normals = normal; }
    note('info', 'Stratum records rebuilt',
         `The six interleaved v53 records became ${MODERN_ALBEDO_SLOTS} albedo and ` +
         `${MODERN_NORMAL_SLOTS} normal records: Lower, Stratum0–3 and Upper keep their ` +
         `textures, Stratum4–7 are left empty for you to paint.`);
    if (droppedUpperNormal) {
      note('loss', 'Upper normal dropped',
           `v56 and later have no normal map for the Upper slot, so "${droppedUpperNormal}" ` +
           `could not be carried over.`);
    }
  } else if (!wasLegacy && nowLegacy) {
    const albedo = [];
    const normal = [];
    for (let i = 0; i < LEGACY_SLOTS; i++) {
      const slot = LEGACY_SLOT_TO_MODERN[i];
      albedo.push(data.textures[slot] ? { ...data.textures[slot] } : EMPTY_RECORD());
      // The Upper slot has no normal in v56+, so the legacy record pairing with it
      // is written empty — which is what every shipped v53 map has there.
      normal.push(slot < MODERN_NORMAL_SLOTS && data.normals[slot]
        ? { ...data.normals[slot] }
        : EMPTY_RECORD());
    }

    const lost = [];
    for (let slot = 5; slot <= 8; slot++) {
      if (filled(data.textures[slot]) || filled(data.normals[slot])) lost.push(SLOT_NAMES[slot]);
    }

    if (apply) { data.textures = albedo; data.normals = normal; }
    note('info', 'Stratum records collapsed',
         `v53 stores six interleaved records, so Lower, Stratum0–3 and Upper were kept and ` +
         `the layout rewritten around them.`);
    if (lost.length) {
      const many = lost.length > 1;
      note('loss', 'Upper strata dropped',
           `v53 has no slot for ${lost.join(', ')} — ${many ? 'those layers are' : 'that layer is'} ` +
           `removed from the map, and whatever the mask painted with ${many ? 'them' : 'it'} falls ` +
           `back to the layers below.`);
    }
  }

  // ── Second texture mask ────────────────────────────────────────────────────
  if (wasLegacy && !nowLegacy) {
    if (data.textureMaskLow) {
      if (apply) data.textureMaskHigh = blankMaskLike(data.textureMaskLow);
      note('info', 'High mask created',
           `v53 carries one mask sheet and the engine uses it for both. v56 wants two, so a blank ` +
           `one was made for Stratum4–7 at the size and encoding of the existing sheet.`);
    }
  } else if (!wasLegacy && nowLegacy) {
    if (data.textureMaskHigh) {
      if (apply) delete data.textureMaskHigh;
      note('loss', 'High mask dropped',
           `v53 stores a single mask sheet, so the one painting Stratum4–7 is gone. The low mask ` +
           `is kept and the engine reads it for both sheets.`);
    }
    if (apply) data.unknownAfterNormalMap = LEGACY_MASK_COUNT_HEX;
  }

  // ── Cube maps ──────────────────────────────────────────────────────────────
  if (!wasLegacy && nowLegacy && Array.isArray(data.cubeMaps) && data.cubeMaps.length > 1) {
    const kept    = data.cubeMaps[0];
    const dropped = data.cubeMaps.length - 1;
    if (apply) data.cubeMaps = [{ name: '<default>', path: kept.path }];
    note('loss', 'Extra cube maps dropped',
         `v53 stores one unnamed environment cube map. "${kept.path}" was kept; ` +
         `${dropped} other${dropped > 1 ? 's were' : ' was'} dropped.`);
  }

  // ── Minimap block ──────────────────────────────────────────────────────────
  if (wasLegacy && !nowLegacy) {
    if (apply) {
      data.miniMapContourInterval = DEFAULT_MINIMAP.contourInterval;
      data.miniMapDeepWaterColor  = DEFAULT_MINIMAP.deepWaterColor;
      data.miniMapContourColor    = DEFAULT_MINIMAP.contourColor;
      data.miniMapShoreColor      = DEFAULT_MINIMAP.shoreColor;
      data.miniMapLandStartColor  = DEFAULT_MINIMAP.landStartColor;
      data.miniMapLandEndColor    = DEFAULT_MINIMAP.landEndColor;
      delete data.miniMapString;
      delete data.miniMapUnknown;
    }
    note('info', 'Minimap ramp added',
         `v53 has no colour ramp — the engine hardcodes one. The editor's default ramp and a ` +
         `contour interval of ${DEFAULT_MINIMAP.contourInterval} were written instead, so the ` +
         `in-game minimap may look different from before.`);
  } else if (!wasLegacy && nowLegacy) {
    if (apply) {
      data.miniMapString  = LEGACY_MINIMAP_STRING;
      data.miniMapUnknown = LEGACY_MINIMAP_UNKNOWN;
      delete data.miniMapContourInterval;
      delete data.miniMapDeepWaterColor;
      delete data.miniMapContourColor;
      delete data.miniMapShoreColor;
      delete data.miniMapLandStartColor;
      delete data.miniMapLandEndColor;
    }
    note('loss', 'Minimap ramp dropped',
         `v53 stores a tileset name where v56 stores the contour interval and five colours. The ` +
         `ramp is gone and the engine falls back to its built-in one.`);
  }

  // ── Imager elevation offset (v57+) ─────────────────────────────────────────
  if (target > 56 && from <= 56) {
    if (apply) data.unknownFA = DEFAULT_IMAGER_OFFSET_HEX;
    note('info', 'Imager offset added',
         `v57 and later store a per-map imager elevation offset. It was set to 0, which is what ` +
         `every shipped v60 map carries.`);
  } else if (from > 56 && target <= 56) {
    if (apply) delete data.unknownFA;
    note('loss', 'Imager offset dropped',
         `v56 has nowhere to store the imager elevation offset, so it is gone.`);
  }

  // ── Skybox (v58+, in practice v60) ─────────────────────────────────────────
  if (target >= 60 && from < 60) {
    if (apply) data.skyBox = defaultSkyBox(width, height);
    note('info', 'Default skybox added',
         `Below v58 the engine derives the sky from the world bounds, so this map had no skybox ` +
         `block to carry over. The FAF editor's default sky was written, sized to ${width}×${height} ` +
         `— open the Skybox Generator if you want a different one.`);
  } else if (from >= 60 && target < 60) {
    if (apply) delete data.skyBox;
    note('loss', 'Skybox dropped',
         `v56 and v53 have no skybox block. The dome, its planets and the cirrus layers are gone; ` +
         `the engine falls back to deriving a sky from the map bounds.`);
  }

  // ── Legacy-only lanes ──────────────────────────────────────────────────────
  if (wasLegacy && !nowLegacy && apply) delete data.unknownAfterNormalMap;

  if (apply) data.version = target;
  return notes;
}

// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC API
// ═══════════════════════════════════════════════════════════════════════════

/**
 * What converting `data` to `target` would do, without doing it.
 * Returns { from, to, notes } — `notes` is what a caller shows before committing.
 */
function planConversion(data, target) {
  return { from: data.version, to: target, notes: migrate(data, target, false) };
}

/**
 * Convert a whole .scmap in memory.
 *
 * `buf` is the file as read; the return carries the file to write plus the notes
 * that say what changed. Nothing is written to disk here — the caller decides where
 * the result goes and whether the original is kept.
 */
function convertScmapBuffer(buf, target) {
  const data  = readDatastream(buf);
  const from  = data.version;
  const notes = migrate(data, target, true);

  if (from === target) {
    // Repacking a map into the version it already has is a no-op the caller should
    // not have to guard against, but it must not silently rewrite the file either.
    return { buffer: null, from, to: target, notes, unchanged: true,
             bytesBefore: buf.length, bytesAfter: buf.length,
             width: data.size[0], height: data.size[1] };
  }

  const out = writeDatastreamFromData(data);
  return { buffer: out, from, to: target, notes, unchanged: false,
           bytesBefore: buf.length, bytesAfter: out.length,
           width: data.size[0], height: data.size[1] };
}

/**
 * Give parsed map data a skybox block to write to: a v53 or v56 map becomes a
 * full v60 one, in place. Returns the version it had, or null when nothing changed.
 */
function ensureSkyboxVersion(data) {
  const from = data.version;
  if (from >= 60 || !CONVERTIBLE_VERSIONS.includes(from)) return null;
  migrate(data, 60, true);
  return from;
}

module.exports = {
  convertScmapBuffer,
  ensureSkyboxVersion,
  planConversion,
  migrate,
  defaultSkyBox,
  CONVERTIBLE_VERSIONS,
  VERSION_LABELS,
  DEFAULT_SKYBOX,
  DEFAULT_MINIMAP,
  LEGACY_SLOT_TO_MODERN,
};
