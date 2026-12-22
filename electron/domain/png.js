'use strict';
/**
 * domain/png.js — PNG decode to 8-bit RGBA and encode from it. Pure: Buffers
 * in, Buffers out; zlib (part of Node) does the deflate.
 *
 * Decodes every PNG a texture pipeline meets: greyscale, RGB, palette,
 * greyscale+alpha and RGBA, at 1/2/4/8/16 bits, interlaced or not, with
 * tRNS transparency. Output is always { width, height, data } with four
 * bytes per pixel; 16-bit samples keep their high byte.
 *
 * Replaces `sharp` for PNG. sharp's raw output kept a greyscale image at
 * two channels and a 16-bit image at two bytes per sample, which the
 * callers read as 8-bit RGBA; for 8-bit RGB and RGBA files the pixels here
 * are identical to sharp's.
 */

const zlib = require('zlib');

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const ADAM7 = [
  [0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4],
  [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2],
]; // [x0, y0, dx, dy]
const MAX_PIXELS = 1 << 28; // 268M pixels: refuse absurd headers before allocating

class PngError extends Error {
  constructor(message) { super(message); this.name = 'PngError'; }
}

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  if (zlib.crc32) return zlib.crc32(buf);
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function isPng(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 8 && buf.subarray(0, 8).equals(SIGNATURE);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Reverses the per-row filters of one (sub)image in place; returns its rows. */
function unfilter(raw, offset, width, height, bpp, rowBytes) {
  const out = Buffer.alloc(rowBytes * height);
  let p = offset;
  for (let y = 0; y < height; y++) {
    const type = raw[p++];
    const row = y * rowBytes;
    const prev = row - rowBytes;
    const first = y === 0;
    // One loop per filter type: the switch stays out of the per-byte path.
    switch (type) {
      case 0:
        raw.copy(out, row, p, p + rowBytes);
        break;
      case 1:
        for (let x = 0; x < rowBytes; x++) out[row + x] = (raw[p + x] + (x >= bpp ? out[row + x - bpp] : 0)) & 0xff;
        break;
      case 2:
        if (first) raw.copy(out, row, p, p + rowBytes);
        else for (let x = 0; x < rowBytes; x++) out[row + x] = (raw[p + x] + out[prev + x]) & 0xff;
        break;
      case 3:
        for (let x = 0; x < rowBytes; x++) {
          const a = x >= bpp ? out[row + x - bpp] : 0;
          const b = first ? 0 : out[prev + x];
          out[row + x] = (raw[p + x] + ((a + b) >> 1)) & 0xff;
        }
        break;
      case 4:
        for (let x = 0; x < rowBytes; x++) {
          const a = x >= bpp ? out[row + x - bpp] : 0;
          const b = first ? 0 : out[prev + x];
          const c = x >= bpp && !first ? out[prev + x - bpp] : 0;
          out[row + x] = (raw[p + x] + paeth(a, b, c)) & 0xff;
        }
        break;
      default:
        throw new PngError(`unknown filter type ${type}`);
    }
    p += rowBytes;
  }
  return { rows: out, next: p };
}

/** Synchronous decode. */
function decode(buf) {
  const header = readChunks(buf);
  return pixels(header, zlib.inflateSync(header.compressed));
}

/** Same as decode(), with the inflate on zlib's thread pool. */
function decodeAsync(buf) {
  return new Promise((resolve, reject) => {
    let header;
    try { header = readChunks(buf); } catch (e) { reject(e); return; }
    zlib.inflate(header.compressed, (err, raw) => {
      if (err) { reject(err); return; }
      try { resolve(pixels(header, raw)); } catch (e) { reject(e); }
    });
  });
}

function readChunks(buf) {
  if (!isPng(buf)) throw new PngError('not a PNG file');
  let p = 8;
  let ihdr = null;
  let palette = null;
  let trns = null;
  const idat = [];
  while (p + 12 <= buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (body.length !== len) throw new PngError(`${type} chunk is truncated`);
    if (type === 'IHDR') {
      ihdr = {
        width: body.readUInt32BE(0), height: body.readUInt32BE(4),
        depth: body[8], colorType: body[9], interlace: body[12],
      };
    } else if (type === 'PLTE') palette = body;
    else if (type === 'tRNS') trns = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!ihdr) throw new PngError('no IHDR chunk');
  const { width, height, depth, colorType, interlace } = ihdr;
  if (interlace > 1) throw new PngError(`unknown interlace method ${interlace}`);
  const channels = CHANNELS[colorType];
  if (!channels) throw new PngError(`unsupported colour type ${colorType}`);
  if (![1, 2, 4, 8, 16].includes(depth)) throw new PngError(`unsupported bit depth ${depth}`);
  if (!width || !height || width * height > MAX_PIXELS) throw new PngError(`implausible size ${width}x${height}`);
  if (colorType === 3 && !palette) throw new PngError('palette image without PLTE');
  return { ...ihdr, channels, palette, trns, compressed: Buffer.concat(idat) };
}

function pixels({ width, height, depth, colorType, interlace, channels, palette, trns }, raw) {
  const bitsPerPixel = channels * depth;
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const out = Buffer.alloc(width * height * 4);

  // transparent key colour for greyscale / RGB (tRNS), in sample units
  const maxSample = (1 << depth) - 1;
  const key = trns && colorType === 0 ? [trns.readUInt16BE(0)]
    : trns && colorType === 2 ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]
      : null;
  const to8 = depth === 16 ? (v) => v >> 8 : depth === 8 ? (v) => v : (v) => Math.round((v * 255) / maxSample);

  const sample = (rows, rowStart, x, c) => {
    if (depth === 8) return rows[rowStart + x * channels + c];
    if (depth === 16) return rows.readUInt16BE(rowStart + (x * channels + c) * 2);
    const bit = (x * channels + c) * depth;
    return (rows[rowStart + (bit >> 3)] >> (8 - depth - (bit & 7))) & maxSample;
  };

  const put = (rows, rowStart, x, outIndex) => {
    let r, g, b, a = 255;
    if (colorType === 3) {
      const i = sample(rows, rowStart, x, 0);
      r = palette[i * 3]; g = palette[i * 3 + 1]; b = palette[i * 3 + 2];
      if (trns && i < trns.length) a = trns[i];
    } else if (colorType === 0 || colorType === 4) {
      const v = sample(rows, rowStart, x, 0);
      r = g = b = to8(v);
      if (colorType === 4) a = to8(sample(rows, rowStart, x, 1));
      else if (key && v === key[0]) a = 0;
    } else {
      const sr = sample(rows, rowStart, x, 0), sg = sample(rows, rowStart, x, 1), sb = sample(rows, rowStart, x, 2);
      r = to8(sr); g = to8(sg); b = to8(sb);
      if (colorType === 6) a = to8(sample(rows, rowStart, x, 3));
      else if (key && sr === key[0] && sg === key[1] && sb === key[2]) a = 0;
    }
    out[outIndex] = r; out[outIndex + 1] = g; out[outIndex + 2] = b; out[outIndex + 3] = a;
  };

  if (interlace === 0) {
    const rowBytes = Math.ceil((width * bitsPerPixel) / 8);
    const { rows } = unfilter(raw, 0, width, height, bpp, rowBytes);
    // The common texture cases, 8-bit RGBA and RGB, without per-pixel calls.
    if (depth === 8 && colorType === 6) return { width, height, data: rows };
    if (depth === 8 && colorType === 2 && !key) {
      for (let i = 0, o = 0; i < rows.length; i += 3, o += 4) {
        out[o] = rows[i]; out[o + 1] = rows[i + 1]; out[o + 2] = rows[i + 2]; out[o + 3] = 255;
      }
      return { width, height, data: out };
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) put(rows, y * rowBytes, x, (y * width + x) * 4);
    }
  } else {
    let offset = 0;
    for (const [x0, y0, dx, dy] of ADAM7) {
      const w = Math.ceil((width - x0) / dx);
      const h = Math.ceil((height - y0) / dy);
      if (w <= 0 || h <= 0) continue;
      const rowBytes = Math.ceil((w * bitsPerPixel) / 8);
      const { rows, next } = unfilter(raw, offset, w, h, bpp, rowBytes);
      offset = next;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) put(rows, y * rowBytes, x, ((y0 + y * dy) * width + x0 + x * dx) * 4);
      }
    }
  }
  return { width, height, data: out };
}

function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/**
 * Encodes 8-bit RGBA (`data`, width*height*4 bytes) as an RGBA PNG. Each
 * row takes the filter with the smallest sum of absolute values, as libpng
 * does, so files stay close to what sharp wrote.
 */
function encode(data, width, height, { level = 6 } = {}) {
  if (data.length < width * height * 4) throw new PngError('pixel buffer is smaller than width*height*4');
  const stride = width * 4;
  const filtered = Buffer.alloc((stride + 1) * height);
  const cand = [0, 1, 2, 3, 4].map(() => Buffer.alloc(stride));
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const prev = row - stride;
    let best = 0, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      const c = cand[f];
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const v = data[row + x];
        const a = x >= 4 ? data[row + x - 4] : 0;
        const b = y > 0 ? data[prev + x] : 0;
        const cc = x >= 4 && y > 0 ? data[prev + x - 4] : 0;
        const r = f === 0 ? v : f === 1 ? v - a : f === 2 ? v - b : f === 3 ? v - ((a + b) >> 1) : v - paeth(a, b, cc);
        c[x] = r & 0xff;
        sum += c[x] < 128 ? c[x] : 256 - c[x];
        if (sum >= bestSum) break;
      }
      if (sum < bestSum) { bestSum = sum; best = f; }
    }
    filtered[y * (stride + 1)] = best;
    // the winning candidate may have been cut short by the early exit; redo it
    const c = cand[best];
    for (let x = 0; x < stride; x++) {
      const v = data[row + x];
      const a = x >= 4 ? data[row + x - 4] : 0;
      const b = y > 0 ? data[prev + x] : 0;
      const cc = x >= 4 && y > 0 ? data[prev + x - 4] : 0;
      const r = best === 0 ? v : best === 1 ? v - a : best === 2 ? v - b : best === 3 ? v - ((a + b) >> 1) : v - paeth(a, b, cc);
      c[x] = r & 0xff;
    }
    c.copy(filtered, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(filtered, { level })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { PngError, isPng, decode, decodeAsync, encode };
