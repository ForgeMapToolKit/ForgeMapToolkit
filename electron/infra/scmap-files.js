'use strict';
/**
 * infra/scmap-files.js — the .scmap format (domain/scmap.js) on disk: read a
 * map's size from its header, unpack a map into a folder of editable files,
 * and pack such a folder back into a .scmap.
 */
const fs   = require('fs');
const path = require('path');
const scmap = require('../domain/scmap');
const { describeNonMap, emitDatastream, folderBlobs, parseLuaDataFile, luaSerialize, arrayToLuaObj, toArray, indexLuaToBin } = scmap;

// ── readScmapSize ────────────────────────────────────────────────────────────
// The map's true dimensions, read from the header alone. A full readDatastream
// on a 1024 map allocates hundreds of megabytes to answer a question that lives
// in the first few bytes, so callers that only need the size use this instead.
//
// The size in the header is a measurement of the terrain that follows it — the
// heightmap is (size+1)² shorts, the masks (size/2)² bytes — which is what makes
// it authoritative. `size = {W, H}` in _scenario.lua is a separate claim written
// by the map's author, and the two do disagree in shipped maps.
//
// Reports the dimensions as they are, including the rectangular maps that exist in
// the wild (Balmy is 512×256, adaptive_islet 2048×1024) — deciding what to do about
// a non-square map belongs to the caller, not here.
//
// Returns { size, width, height, square, version } or { error } — never throws for a
// file that merely is not a map. `size` is the width, and meaningful only when
// `square` is true.
function readScmapSize(scmapPath) {
  let fd;
  try { fd = fs.openSync(scmapPath, 'r'); }
  catch (e) { return { error: `Cannot open ${path.basename(scmapPath)}: ${e.message}` }; }

  try {
    // 16B magic | f32 width | f32 height | 6B padding | i32 previewLen + preview
    // | i32 version | i32 sizeX | i32 sizeY
    // 64 bytes because describeNonMap needs that much to tell a placeholder from a
    // damaged header; the size field itself lives in the first 34.
    const head  = Buffer.alloc(64);
    const bytes = fs.readSync(fd, head, 0, 64, 0);

    const notMap = describeNonMap(head.subarray(0, bytes));
    if (notMap) return { error: notMap };

    const previewLen = head.readInt32LE(30);
    // A corrupt length would seek past the end and read nothing; bound it rather
    // than trusting the file to be honest about its own preview.
    if (previewLen < 0 || previewLen > 64 * 1024 * 1024) {
      return { error: `Invalid preview length ${previewLen} in ${path.basename(scmapPath)}.` };
    }

    const tail = Buffer.alloc(12);
    if (fs.readSync(fd, tail, 0, 12, 34 + previewLen) < 12) {
      return { error: `${path.basename(scmapPath)} ends before its size field — truncated file.` };
    }

    const version = tail.readInt32LE(0);
    const width   = tail.readInt32LE(4);
    const height  = tail.readInt32LE(8);

    // Guards the arithmetic downstream: every resample derives buffer offsets from
    // these numbers, so a nonsensical one has to stop here rather than surface as an
    // out-of-range Buffer error three steps later.
    const sane = (n) => Number.isInteger(n) && n > 0 && n <= 65536;
    if (!sane(width) || !sane(height)) {
      return { error: `${path.basename(scmapPath)} reports a size of ${width}×${height}, ` +
                      `which cannot be a map — the file is damaged or not a .scmap.` };
    }

    return { size: width, width, height, square: width === height, version };
  } catch (e) {
    return { error: `Cannot read the header of ${path.basename(scmapPath)}: ${e.message}` };
  } finally {
    try { fs.closeSync(fd); } catch (_) {}
  }
}


function exportScmapData(data, folderPath, onProgress) {
  fs.mkdirSync(folderPath, { recursive: true });
  const progress = onProgress || (() => {});

  // Write binary blobs that have __format
  const blobKeys = ['previewImage','heightmap','textureMaskLow','textureMaskHigh',
                    'waterMap','waterFoamMask','waterFlatness','waterDepthBiasMask',
                    'terrainType','normalMap'];

  for (const k of blobKeys) {
    if (!data[k]) continue;
    progress(`Writing ${k}`);
    const entry = data[k];
    fs.writeFileSync(path.join(folderPath, `${k}.${entry.format}`), entry.data);
    delete data[k];
  }

  // arbitrary / utilityTextures sub-folders
  for (const folderName of ['arbitrary','utilityTextures']) {
    if (!data[folderName]) continue;
    const subDir = path.join(folderPath, folderName);
    fs.mkdirSync(subDir, { recursive: true });
    for (const file of data[folderName]) {
      const filename = file.filename ||
        `_utilityc${data[folderName].indexOf(file)}.${file.format}`;
      progress(`Writing ${folderName}/${filename}`);
      fs.writeFileSync(path.join(subDir, filename), file.data);
    }
    delete data[folderName];
  }

  // Split large arrays (waveGenerators, decals, props) just like BrewMapTool
  const LIMITS = { waveGenerators: 750, decals: 920, props: 870 };
  for (const [set, limit] of Object.entries(LIMITS)) {
    if (!data[set]) continue;
    const arr   = toArray(data[set]); // normalise Lua obj → JS array
    const count = arr.length;
if (count > 0 && count <= limit) {
  progress(`Writing ${set}.lua`);
  fs.writeFileSync(
    path.join(folderPath, `${set}.lua`),
    luaSerialize(arrayToLuaObj(arr))
  );
  delete data[set];
} else if (count > limit) {
      const chunks = Math.ceil(count / limit);
      for (let k = 0; k < chunks; k++) {
        const subset = arr.slice(k*limit, (k+1)*limit);
        progress(`Writing ${set}${k+1}.lua`);
        fs.writeFileSync(
          path.join(folderPath, `${set}${k+1}.lua`),
          luaSerialize(arrayToLuaObj(subset))
        );
      }
      delete data[set];
    }
  }

  // Write main data.lua
  progress('Writing data.lua');
  fs.writeFileSync(path.join(folderPath, 'data.lua'), luaSerialize(data));

  progress('Done');
}


// What exportScmapData above writes into a folder.
const UNPACKED_FILE = /^(data|(waveGenerators|decals|props)\d*)\.lua$|^(previewImage|heightmap|textureMaskLow|textureMaskHigh|waterMap|waterFoamMask|waterFlatness|waterDepthBiasMask|terrainType|normalMap)\.\w+$/;
const UNPACKED_DIRS = new Set(['arbitrary', 'utilityTextures']);

/** True for a folder that holds an unpacked .scmap and nothing else. */
function isUnpackedFolder(folderPath) {
  const entries = fs.readdirSync(folderPath, { withFileTypes: true });
  return entries.some(e => e.name === 'data.lua')
    && entries.every(e => (e.isDirectory() ? UNPACKED_DIRS.has(e.name) : UNPACKED_FILE.test(e.name)));
}


function readFolderFiles(folderPath) {
  const files = {};
  const entries = fs.readdirSync(folderPath);

  // Required binary blobs
  const blobNames = [
    'heightmap.raw', 'previewImage', 'terrainType.raw',
    'textureMaskHigh', 'textureMaskLow',
    'waterDepthBiasMask.raw', 'waterFlatness.raw', 'waterFoamMask.raw',
  ];
  const optionalBlobs = ['normalMap', 'waterMap'];

  for (const entry of entries) {
    const full     = path.join(folderPath, entry);
    const baseName = entry.replace(/\.[^.]+$/, '');
    const ext      = entry.split('.').pop().toLowerCase();

    // data.lua and split variants
    if (entry === 'data.lua') {
      files['data.lua'] = parseLuaDataFile(fs.readFileSync(full, 'utf8'));
      continue;
    }

    // Split data files (waveGenerators1.lua, props2.lua, etc.)
    const splitMatch = entry.match(/^([a-zA-Z]+)(\d+)\.lua$/);
    if (splitMatch) {
      const key = splitMatch[1];
      const idx = parseInt(splitMatch[2]);
      if (!files._splits) files._splits = {};
      if (!files._splits[key]) files._splits[key] = {};
      files._splits[key][idx] = parseLuaDataFile(fs.readFileSync(full, 'utf8'));
      continue;
    }

    // Single split file (waveGenerators.lua, props.lua, decals.lua)
    if (ext === 'lua' && ['waveGenerators','props','decals'].includes(baseName)) {
      files[baseName] = parseLuaDataFile(fs.readFileSync(full, 'utf8'));
      continue;
    }

    // Binary blobs — match by base or full name
    const isRequired = blobNames.some(b => b === entry || b.startsWith(baseName));
    const isOptional = optionalBlobs.some(b => entry.startsWith(b));
    if (isRequired || isOptional) {
      files[entry] = fs.readFileSync(full);
      continue;
    }
  }

  // Merge splits back into data.lua
  // Split files (props1.lua, props2.lua, …) REPLACE data.lua[key] entirely —
  // they are the authoritative source; data.lua[key] is only used when no
  // split files exist at all.
  if (files._splits && files['data.lua']) {
    for (const [key, chunks] of Object.entries(files._splits)) {
      const sorted = Object.keys(chunks).map(Number).sort((a, b) => a - b);
      const merged = [];
      for (const i of sorted) {
        merged.push(...toArray(chunks[i]));
      }
      // REPLACE — do not append to data.lua[key]
      files['data.lua'][key] = merged;
    }
    delete files._splits;
  }

  // Also handle single split files (waveGenerators.lua, props.lua, decals.lua)
  // These REPLACE data.lua[key] — but only if no numbered splits (props1.lua etc.)
  // already handled this key. Splits take priority over the single file.
  for (const key of ['waveGenerators', 'props', 'decals']) {
    if (files[key]) {
      if (!files['data.lua']) throw new Error('data.lua missing');
      // Only apply if splits didn't already populate this key
      if (!Array.isArray(files['data.lua'][key]) || files['data.lua'][key].length === 0) {
        files['data.lua'][key] = toArray(files[key]);
      } else {
        // Splits exist — append single file entries to them (props.lua = original,
        // props1.lua+ = toolkit additions; all should end up in the scmap)
        files['data.lua'][key] = [...toArray(files[key]), ...files['data.lua'][key]];
      }
      delete files[key];
    }
  }

  // arbitrary and utilityTextures sub-folders
  for (const subName of ['arbitrary','utilityTextures']) {
    const subDir = path.join(folderPath, subName);
    if (fs.existsSync(subDir)) {
      const subEntries = fs.readdirSync(subDir).sort();
      files[subName] = [];

      // Check for index.lua
      let index = null;
      const indexFile = subEntries.find(e => e === 'index.lua');
      if (indexFile) {
        index = parseLuaDataFile(fs.readFileSync(path.join(subDir, indexFile), 'utf8'));
      }

      if (index) {
        // Write index as binary first
        const idxArr = Object.keys(index).map(Number).sort((a,b)=>a-b).map(k=>index[k]);
        files[subName].push(indexLuaToBin(idxArr));
      }

      for (const e of subEntries) {
        if (e === 'index.lua') continue;
        files[subName].push(fs.readFileSync(path.join(subDir, e)));
      }
    }
  }

  return files;
}


// Pack an unpacked folder back into a .scmap Buffer.
function writeDatastream(folderPath) {
  const files = readFolderFiles(folderPath);
  const data  = files['data.lua'];
  if (!data) throw new Error('data.lua not found in folder');
  return emitDatastream(data, folderBlobs(files));
}

// The whole format API plus the IO, so a service needs one require.
module.exports = { ...scmap, readScmapSize, exportScmapData, isUnpackedFolder, readFolderFiles, writeDatastream };
