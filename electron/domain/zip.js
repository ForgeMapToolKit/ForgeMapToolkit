'use strict';
/**
 * domain/zip.js — the ZIP container format, read side only. Pure: works on
 * Buffers handed in by the caller and never touches a file or the network.
 *
 * Forged Alliance keeps its game data in ZIP archives (.scd, .nx2, .zip).
 * What the toolkit needs from them is the central directory (which entries
 * exist, where they sit) and the bytes of a few entries at a time, so this
 * module parses exactly that: the end-of-central-directory record (ZIP64
 * included), the central directory, and a local header. Inflating is left to
 * zlib, which is part of Node.
 *
 * Replaces the `jszip` package for reading. JSZip read every archive whole
 * into memory before listing it; infra/archives.js reads only the directory
 * at the end of the file and then the entries asked for.
 */

const EOCD_SIG          = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG    = 0x06064b50;
const CENTRAL_SIG       = 0x02014b50;
const LOCAL_SIG         = 0x04034b50;

const EOCD_MIN = 22;
/** The EOCD record plus the longest possible archive comment. */
const EOCD_SEARCH = EOCD_MIN + 0xffff;
const ZIP64_LOCATOR_SIZE = 20;
const LOCAL_HEADER_SIZE = 30;

const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

class ZipFormatError extends Error {
  constructor(message) { super(message); this.name = 'ZipFormatError'; }
}

/**
 * Finds the end-of-central-directory record in `tail`, the last bytes of an
 * archive of `fileSize` bytes (at most EOCD_SEARCH of them). Returns where
 * the central directory is, or what to read next for a ZIP64 archive.
 */
function readEndOfCentralDirectory(tail, fileSize) {
  for (let i = tail.length - EOCD_MIN; i >= 0; i--) {
    if (tail.readUInt32LE(i) !== EOCD_SIG) continue;
    const commentLength = tail.readUInt16LE(i + 20);
    if (i + EOCD_MIN + commentLength !== tail.length) continue; // a signature inside the comment
    const entries = tail.readUInt16LE(i + 10);
    const size = tail.readUInt32LE(i + 12);
    const offset = tail.readUInt32LE(i + 16);
    const tailStart = fileSize - tail.length;
    if (entries === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
      const loc = i - ZIP64_LOCATOR_SIZE;
      if (loc < 0 || tail.readUInt32LE(loc) !== ZIP64_LOCATOR_SIG) {
        throw new ZipFormatError('ZIP64 archive without a ZIP64 locator');
      }
      return { zip64RecordOffset: Number(tail.readBigUInt64LE(loc + 8)), tailStart };
    }
    return { entries, size, offset, tailStart };
  }
  throw new ZipFormatError('not a ZIP archive (no end-of-central-directory record)');
}

/** Reads the ZIP64 end-of-central-directory record. */
function readZip64EndOfCentralDirectory(record) {
  if (record.readUInt32LE(0) !== ZIP64_EOCD_SIG) throw new ZipFormatError('bad ZIP64 end-of-central-directory record');
  return {
    entries: Number(record.readBigUInt64LE(32)),
    size: Number(record.readBigUInt64LE(40)),
    offset: Number(record.readBigUInt64LE(48)),
  };
}

/**
 * Parses `count` central-directory headers from `dir`. Each entry:
 *   { name, dir, method, flags, compressedSize, size, localHeaderOffset }
 * in archive order. Names are decoded as UTF-8, which is what JSZip did.
 */
function readCentralDirectory(dir, count) {
  const entries = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > dir.length || dir.readUInt32LE(p) !== CENTRAL_SIG) {
      throw new ZipFormatError(`central directory entry ${n} is damaged`);
    }
    const flags = dir.readUInt16LE(p + 8);
    const method = dir.readUInt16LE(p + 10);
    let compressedSize = dir.readUInt32LE(p + 20);
    let size = dir.readUInt32LE(p + 24);
    const nameLength = dir.readUInt16LE(p + 28);
    const extraLength = dir.readUInt16LE(p + 30);
    const commentLength = dir.readUInt16LE(p + 32);
    const externalAttributes = dir.readUInt32LE(p + 38);
    let localHeaderOffset = dir.readUInt32LE(p + 42);
    const name = dir.toString('utf8', p + 46, p + 46 + nameLength);

    // ZIP64 extended information: the 64-bit values, in this order, for
    // exactly the fields that hold 0xFFFFFFFF above.
    let e = p + 46 + nameLength;
    const extraEnd = e + extraLength;
    while (e + 4 <= extraEnd) {
      const id = dir.readUInt16LE(e);
      const len = dir.readUInt16LE(e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (size === 0xffffffff) { size = Number(dir.readBigUInt64LE(q)); q += 8; }
        if (compressedSize === 0xffffffff) { compressedSize = Number(dir.readBigUInt64LE(q)); q += 8; }
        if (localHeaderOffset === 0xffffffff) { localHeaderOffset = Number(dir.readBigUInt64LE(q)); }
      }
      e += 4 + len;
    }

    entries.push({
      name,
      dir: name.endsWith('/') || (externalAttributes & 0x10) !== 0,
      method,
      flags,
      compressedSize,
      size,
      localHeaderOffset,
    });
    p = extraEnd + commentLength;
  }
  return entries;
}

/**
 * Given the 30-byte local header of `entry`, returns the offset of its data.
 * The local header's own name and extra lengths can differ from the central
 * directory's, so they are read here rather than reused.
 */
function dataOffset(entry, localHeader) {
  if (localHeader.length < LOCAL_HEADER_SIZE || localHeader.readUInt32LE(0) !== LOCAL_SIG) {
    throw new ZipFormatError(`local header of ${entry.name} is damaged`);
  }
  return entry.localHeaderOffset + LOCAL_HEADER_SIZE + localHeader.readUInt16LE(26) + localHeader.readUInt16LE(28);
}

/** Throws unless the entry is stored or deflated and not encrypted. */
function assertReadable(entry) {
  if (entry.flags & 0x1) throw new ZipFormatError(`${entry.name} is encrypted`);
  if (entry.method !== METHOD_STORE && entry.method !== METHOD_DEFLATE) {
    throw new ZipFormatError(`${entry.name} uses compression method ${entry.method}, only stored and deflated entries are supported`);
  }
}

module.exports = {
  ZipFormatError,
  EOCD_SEARCH,
  LOCAL_HEADER_SIZE,
  METHOD_STORE,
  METHOD_DEFLATE,
  readEndOfCentralDirectory,
  readZip64EndOfCentralDirectory,
  readCentralDirectory,
  dataOffset,
  assertReadable,
};
