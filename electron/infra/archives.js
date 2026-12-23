'use strict';
/**
 * infra/archives.js — reading entries out of ZIP archives on disk (.scd,
 * .nx2, .zip). The format work is in domain/zip.js; this is the file IO.
 *
 *   const zip = await openArchive(file);       // central directory only
 *   zip.entries                                // [{ name, dir, size, ... }] in archive order
 *   zip.get(name) / zip.find(name)             // exact / case-insensitive lookup
 *   await zip.read(entryOrName)                // Buffer
 *   await zip.readText(entryOrName)            // UTF-8 string
 *
 * Directories are cached per path, keyed on size and modification time, so
 * a second open of an unchanged archive costs one stat. No file handle is
 * kept between calls: Windows would refuse the FAF client permission to
 * replace a game archive the toolkit holds open. Each read opens, reads and
 * closes; withArchive() keeps one handle for a batch of reads.
 */

const fsp = require('fs/promises');
const zlib = require('zlib');
const { promisify } = require('util');
const zip = require('../domain/zip');

const inflateRaw = promisify(zlib.inflateRaw);

const MAX_CACHED = 64;
/** path -> { size, mtimeMs, entries, byName, byLower } */
const directories = new Map();

function remember(path, value) {
  directories.delete(path);
  directories.set(path, value);
  while (directories.size > MAX_CACHED) directories.delete(directories.keys().next().value);
}

async function readAt(handle, position, length) {
  const buf = Buffer.allocUnsafe(length);
  let done = 0;
  while (done < length) {
    const { bytesRead } = await handle.read(buf, done, length - done, position + done);
    if (bytesRead === 0) throw new zip.ZipFormatError('archive ends early');
    done += bytesRead;
  }
  return buf;
}

async function loadDirectory(handle, size) {
  const tailLength = Math.min(size, zip.EOCD_SEARCH);
  const tail = await readAt(handle, size - tailLength, tailLength);
  let eocd = zip.readEndOfCentralDirectory(tail, size);
  if (eocd.zip64RecordOffset !== undefined) {
    eocd = zip.readZip64EndOfCentralDirectory(await readAt(handle, eocd.zip64RecordOffset, 56));
  }
  const dir = eocd.offset >= size - tailLength
    ? tail.subarray(eocd.offset - (size - tailLength), eocd.offset - (size - tailLength) + eocd.size)
    : await readAt(handle, eocd.offset, eocd.size);
  return zip.readCentralDirectory(dir, eocd.entries);
}

const lookupName = (name) => String(name).replace(/\\/g, '/').toLowerCase();

class Archive {
  constructor(path, directory, handle = null) {
    this.path = path;
    this.entries = directory.entries;
    this._byName = directory.byName;
    this._byLower = directory.byLower;
    this._handle = handle;
  }

  /** The entry stored under exactly `name`, or undefined. */
  get(name) { return this._byName.get(name); }

  /** The entry under `name` in any letter case and with either slash, as FA reads paths. */
  find(name) { return this._byName.get(name) ?? this._byLower.get(lookupName(name)); }

  async read(entryOrName) {
    const entry = typeof entryOrName === 'string' ? this.get(entryOrName) : entryOrName;
    if (!entry) throw new Error(`${entryOrName} is not in ${this.path}`);
    zip.assertReadable(entry);
    const run = async (handle) => {
      const header = await readAt(handle, entry.localHeaderOffset, zip.LOCAL_HEADER_SIZE);
      const raw = entry.compressedSize === 0
        ? Buffer.alloc(0)
        : await readAt(handle, zip.dataOffset(entry, header), entry.compressedSize);
      // The directory says how large the entry is; more than that is a damaged
      // or crafted archive and must not fill the memory.
      return entry.method === zip.METHOD_STORE ? raw : inflateRaw(raw, { maxOutputLength: Math.max(1, entry.size) });
    };
    if (this._handle) return run(this._handle);
    const handle = await fsp.open(this.path, 'r');
    try { return await run(handle); } finally { await handle.close(); }
  }

  async readText(entryOrName) {
    return (await this.read(entryOrName)).toString('utf8');
  }
}

async function directoryOf(path, handle) {
  const stat = await (handle ? handle.stat() : fsp.stat(path));
  const cached = directories.get(path);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) return cached;
  const own = handle ?? await fsp.open(path, 'r');
  try {
    const entries = await loadDirectory(own, stat.size);
    const byName = new Map();
    const byLower = new Map();
    for (const e of entries) {
      if (!byName.has(e.name)) byName.set(e.name, e);
      const lower = lookupName(e.name);
      if (!byLower.has(lower)) byLower.set(lower, e);
    }
    const value = { size: stat.size, mtimeMs: stat.mtimeMs, entries, byName, byLower };
    remember(path, value);
    return value;
  } finally {
    if (!handle) await own.close();
  }
}

/** Opens `path` for lookups; reads open the file briefly each time. */
async function openArchive(path) {
  return new Archive(path, await directoryOf(path));
}

/** Runs `fn(archive)` with one file handle held open for all its reads. */
async function withArchive(path, fn) {
  const handle = await fsp.open(path, 'r');
  try {
    return await fn(new Archive(path, await directoryOf(path, handle), handle));
  } finally {
    await handle.close();
  }
}

/** Reads one entry (case-insensitive) or returns null when it is absent. */
async function readEntry(path, name) {
  const archive = await openArchive(path);
  const entry = archive.find(name);
  if (!entry || entry.dir) return null;
  return archive.read(entry);
}

function forgetArchives() { directories.clear(); }

module.exports = { openArchive, withArchive, readEntry, forgetArchives };
