/**
 * map-repoint.js — point a copied map folder at itself.
 *
 * A map names its own folder in absolute VFS paths, "/maps/<folder>/...":
 * the Lua files (save, script, map), the emitter and prop blueprints FMT
 * writes into env/, and the .scmap (strata, decals, water ramp). A copy that
 * keeps those paths still loads its textures and blueprints from the source
 * folder, and breaks as soon as that folder is gone. Hades_Dust.v0004 shipped
 * like that: its Lua had been repointed, 44 blueprints and the .scmap had not.
 *
 * Text files get a plain replace. The .scmap is binary: a same-length
 * replacement (a version bump, v0003 → v0004) is done on the bytes, since
 * nothing else in the file moves; any other length goes through the
 * datastream parser and writer, because decal texture names are
 * length-prefixed.
 */
const fs = require('fs');
const path = require('path');
const { readDatastream, writeDatastreamFromData } = require('../domain/scmap');

const TEXT_EXT = new Set(['.lua', '.bp', '.txt', '.json', '.md', '.xml', '.cfg', '.ini']);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out); else out.push(full);
  }
  return out;
}

function replaceInStrings(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((v) => replaceInStrings(v, fn));
  if (value && typeof value === 'object' && !Buffer.isBuffer(value) && !ArrayBuffer.isView(value)) {
    for (const k of Object.keys(value)) value[k] = replaceInStrings(value[k], fn);
  }
  return value;
}

/**
 * Rewrite "/maps/<fromFolder>/" to `toVfsDir` (e.g. "/maps/Name.v0004/") in
 * every text file and .scmap under `folder`. A path into another version of
 * the same map ("/maps/Name.v0003/..." in a v0004 that was copied without
 * this) is repointed too, but only where the file it names is in `folder`:
 * that is how an already broken copy gets mended by its next version.
 * Returns the number of files changed, by kind.
 */
function repointMapFolder(folder, fromFolder, toVfsDir) {
  const base = fromFolder.replace(/\.v\d{4}$/i, '');
  const sep = '[\\\\/]';   // Lua paths are sometimes written with backslashes
  const re = () => new RegExp(`${sep}maps${sep}(${escapeRe(base)}\\.v\\d{4}|${escapeRe(fromFolder)})${sep}([^'"\\0\\r\\n]*)`, 'gi');
  const fromLower = fromFolder.toLowerCase();
  const swap = (text) => text.replace(re(), (m, dir, rest) => {
    if (dir.toLowerCase() === fromLower) return toVfsDir + rest;
    // In the .scmap a length-prefixed name runs straight into the next
    // field, so the match may carry bytes past the file name: any prefix that
    // ends in an extension and exists counts. Only the folder part changes.
    const ends = [...rest.matchAll(/\.[A-Za-z0-9]{2,4}(?![A-Za-z0-9])/g)].map((x) => x.index + x[0].length);
    const found = ends.some((n) => fs.existsSync(path.join(folder, ...rest.slice(0, n).split(/[\\/]/))));
    return found ? toVfsDir + rest : m;
  });
  const counts = { text: 0, scmap: 0, files: [] };
  for (const file of walk(folder)) {
    const ext = path.extname(file).toLowerCase();
    if (ext === '.scmap') {
      const buf = fs.readFileSync(file);
      const raw = buf.toString('latin1');
      if (!re().test(raw)) continue;
      // Same length on every match: the bytes can be swapped in place.
      const sameLength = !raw.replace(re(), (m) => swap(m).length === m.length ? '' : '\u0001').includes('\u0001');
      const out = sameLength
        ? Buffer.from(swap(raw), 'latin1')
        : writeDatastreamFromData(replaceInStrings(readDatastream(buf), swap));
      if (!out.equals(buf)) { fs.writeFileSync(file, out); counts.scmap++; counts.files.push(file); }
    } else if (TEXT_EXT.has(ext)) {
      const text = fs.readFileSync(file, 'utf8');
      const next = swap(text);
      if (next !== text) { fs.writeFileSync(file, next, 'utf8'); counts.text++; counts.files.push(file); }
    }
  }
  return counts;
}

module.exports = { repointMapFolder };
