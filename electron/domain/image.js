'use strict';
/**
 * domain/image.js — decoders for the plain image formats a texture can be
 * imported from, all to { width, height, data } with 8-bit RGBA. Pure.
 *
 *   PNG   domain/png.js
 *   BMP   uncompressed 24/32-bit and 8-bit paletted, bottom-up or top-down
 *   GIF   first frame, with its transparency
 *   TIFF  strips or tiles; none, LZW, PackBits or Deflate; 8 or 16 bits;
 *         grey, grey+alpha, RGB, RGBA, palette. 16-bit samples keep their
 *         high byte, which is what a Gaea or World Machine export needs.
 *
 * JPEG needs a real IDCT decoder; infra/images.js hands it to Electron's
 * built-in one. WebP is not supported.
 */

const zlib = require('zlib');
const png = require('./png');

class ImageError extends Error {
  constructor(message) { super(message); this.name = 'ImageError'; }
}

const MAX_PIXELS = 1 << 28;
function canvas(width, height) {
  if (!(width > 0 && height > 0) || width * height > MAX_PIXELS) throw new ImageError(`implausible size ${width}x${height}`);
  return Buffer.alloc(width * height * 4);
}

function kindOf(buf) {
  if (png.isPng(buf)) return 'png';
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) return 'bmp';
  if (buf.length >= 6 && buf.toString('latin1', 0, 3) === 'GIF') return 'gif';
  if (buf.length >= 4 && ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 42) || (buf[0] === 0x4d && buf[1] === 0x4d && buf[3] === 42))) return 'tiff';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// ── BMP ────────────────────────────────────────────────────────────────────
function decodeBmp(buf) {
  const dataOffset = buf.readUInt32LE(10);
  const headerSize = buf.readUInt32LE(14);
  const width = buf.readInt32LE(18);
  const rawHeight = buf.readInt32LE(22);
  const bpp = buf.readUInt16LE(28);
  const compression = buf.readUInt32LE(30);
  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  if (compression !== 0 && compression !== 3) throw new ImageError('compressed BMP is not supported');
  const out = canvas(width, height);
  const stride = Math.ceil((width * bpp) / 32) * 4;
  let palette = null;
  if (bpp <= 8) {
    const colors = buf.readUInt32LE(46) || 1 << bpp;
    palette = buf.subarray(14 + headerSize, 14 + headerSize + colors * 4);
  }
  // BI_BITFIELDS 32-bit: only the usual BGRA/BGRX layout is handled
  const hasAlpha = bpp === 32 && compression === 3 && headerSize >= 56 && buf.readUInt32LE(66) !== 0;
  for (let y = 0; y < height; y++) {
    const row = dataOffset + (topDown ? y : height - 1 - y) * stride;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (bpp === 24 || bpp === 32) {
        const p = row + x * (bpp >> 3);
        out[o] = buf[p + 2]; out[o + 1] = buf[p + 1]; out[o + 2] = buf[p];
        out[o + 3] = bpp === 32 && hasAlpha ? buf[p + 3] : 255;
      } else if (palette) {
        const bit = x * bpp;
        const i = (buf[row + (bit >> 3)] >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
        out[o] = palette[i * 4 + 2]; out[o + 1] = palette[i * 4 + 1]; out[o + 2] = palette[i * 4]; out[o + 3] = 255;
      } else {
        throw new ImageError(`${bpp}-bit BMP is not supported`);
      }
    }
  }
  return { width, height, data: out };
}

// ── GIF (first frame) ──────────────────────────────────────────────────────
function lzwDecode(data, minCodeSize, pixelCount) {
  const out = Buffer.alloc(pixelCount);
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let size = minCodeSize + 1;
  let next = end + 1;
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const first = new Uint8Array(4096);
  const length = new Int32Array(4096);
  for (let i = 0; i < clear; i++) { suffix[i] = i; first[i] = i; length[i] = 1; prefix[i] = -1; }
  let prev = -1, bits = 0, acc = 0, o = 0;
  const emit = (code) => {
    const len = length[code];
    let p = o + len - 1;
    for (let c = code; c >= 0 && p >= o; c = prefix[c]) { if (p < pixelCount) out[p] = suffix[c]; p--; }
    o += len;
  };
  for (let i = 0; i < data.length && o < pixelCount; i++) {
    acc |= data[i] << bits;
    bits += 8;
    while (bits >= size && o < pixelCount) {
      const code = acc & ((1 << size) - 1);
      acc >>>= size;
      bits -= size;
      if (code === clear) { size = minCodeSize + 1; next = end + 1; prev = -1; continue; }
      if (code === end) return out;
      if (prev === -1) { emit(code); prev = code; continue; }
      if (code < next) {
        emit(code);
        if (next < 4096) { prefix[next] = prev; suffix[next] = first[code]; first[next] = first[prev]; length[next] = length[prev] + 1; next++; }
      } else {
        if (next < 4096) { prefix[next] = prev; suffix[next] = first[prev]; first[next] = first[prev]; length[next] = length[prev] + 1; next++; }
        emit(next - 1);
      }
      prev = code;
      if (next === 1 << size && size < 12) size++;
    }
  }
  return out;
}

function decodeGif(buf) {
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  const flags = buf[10];
  let p = 13;
  let globalTable = null;
  if (flags & 0x80) { const n = 3 * (1 << ((flags & 7) + 1)); globalTable = buf.subarray(p, p + n); p += n; }
  let transparent = -1;
  while (p < buf.length) {
    const block = buf[p++];
    if (block === 0x21) { // extension
      const label = buf[p++];
      if (label === 0xf9 && buf[p] >= 4 && buf[p + 1] & 1) transparent = buf[p + 4];
      while (buf[p] !== 0) p += buf[p] + 1;
      p++;
    } else if (block === 0x2c) { // image descriptor
      const left = buf.readUInt16LE(p), top = buf.readUInt16LE(p + 2);
      const w = buf.readUInt16LE(p + 4), h = buf.readUInt16LE(p + 6);
      const f = buf[p + 8];
      p += 9;
      let table = globalTable;
      if (f & 0x80) { const n = 3 * (1 << ((f & 7) + 1)); table = buf.subarray(p, p + n); p += n; }
      if (!table) throw new ImageError('GIF without a colour table');
      const minCode = buf[p++];
      const parts = [];
      while (buf[p] !== 0) { parts.push(buf.subarray(p + 1, p + 1 + buf[p])); p += buf[p] + 1; }
      const indices = lzwDecode(Buffer.concat(parts), minCode, w * h);
      const interlaced = (f & 0x40) !== 0;
      const rows = [];
      if (interlaced) for (const [s, d] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < h; y += d) rows.push(y);
      const out = canvas(width, height);
      for (let r = 0; r < h; r++) {
        const y = top + (interlaced ? rows[r] : r);
        for (let x = 0; x < w; x++) {
          const i = indices[r * w + x];
          if (y >= height || left + x >= width) continue;
          const o = (y * width + left + x) * 4;
          if (i === transparent) continue; // stays 0,0,0,0, as libvips returns it
          out[o] = table[i * 3]; out[o + 1] = table[i * 3 + 1]; out[o + 2] = table[i * 3 + 2]; out[o + 3] = 255;
        }
      }
      return { width, height, data: out };
    } else {
      break;
    }
  }
  throw new ImageError('GIF without an image');
}

// ── TIFF ───────────────────────────────────────────────────────────────────
function tiffLzw(data, expected) {
  const out = Buffer.alloc(expected);
  const table = [];
  const reset = () => { table.length = 0; for (let i = 0; i < 256; i++) table.push([i]); table.push(null, null); };
  reset();
  let size = 9, bitPos = 0, o = 0, prev = null;
  const read = () => {
    let v = 0;
    for (let i = 0; i < size; i++) {
      const byte = data[(bitPos + i) >> 3];
      v = (v << 1) | ((byte >> (7 - ((bitPos + i) & 7))) & 1);
    }
    bitPos += size;
    return v;
  };
  while ((bitPos + size) <= data.length * 8 && o < expected) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { reset(); size = 9; prev = null; continue; }
    let entry;
    if (code < table.length && table[code]) entry = table[code];
    else if (prev) entry = [...prev, prev[0]];
    else break;
    for (const b of entry) { if (o < expected) out[o++] = b; }
    if (prev) table.push([...prev, entry[0]]);
    prev = entry;
    if (table.length + 1 >= (1 << size) && size < 12) size++;
  }
  return out;
}

function packBits(data, expected) {
  const out = Buffer.alloc(expected);
  let i = 0, o = 0;
  while (i < data.length && o < expected) {
    const n = (data[i++] << 24) >> 24;
    if (n >= 0) { for (let k = 0; k <= n && o < expected; k++) out[o++] = data[i++]; }
    else if (n !== -128) { const v = data[i++]; for (let k = 0; k < 1 - n && o < expected; k++) out[o++] = v; }
  }
  return out;
}

function decodeTiff(buf) {
  const le = buf[0] === 0x49;
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const ifd = u32(4);
  const n = u16(ifd);
  const tags = {};
  const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
    const size = (SIZES[type] || 1) * count;
    const at = size <= 4 ? e + 8 : u32(e + 8);
    const values = [];
    for (let k = 0; k < Math.min(count, 1 << 20); k++) {
      if (type === 3) values.push(u16(at + k * 2));
      else if (type === 4) values.push(u32(at + k * 4));
      else values.push(buf[at + k]);
    }
    tags[tag] = values;
  }
  const width = tags[256]?.[0], height = tags[257]?.[0];
  const bits = tags[258]?.[0] ?? 1;
  const compression = tags[259]?.[0] ?? 1;
  const photometric = tags[262]?.[0] ?? 1;
  const spp = tags[277]?.[0] ?? 1;
  const planar = tags[284]?.[0] ?? 1;
  const predictor = tags[317]?.[0] ?? 1;
  const sampleFormat = tags[339]?.[0] ?? 1;
  const colormap = tags[320];
  if (bits !== 8 && bits !== 16) throw new ImageError(`${bits}-bit TIFF is not supported`);
  if (sampleFormat === 3) throw new ImageError('floating-point TIFF is not supported, export 8 or 16-bit integer');
  if (planar !== 1) throw new ImageError('planar TIFF is not supported');
  const bytes = bits >> 3;
  const tiled = !!tags[322];
  const tileW = tiled ? tags[322][0] : width;
  const tileH = tiled ? tags[323][0] : (tags[278]?.[0] ?? height);
  const offsets = tiled ? tags[324] : tags[273];
  const counts = tiled ? tags[325] : tags[279];
  if (!offsets) throw new ImageError('TIFF without image data');
  const across = Math.ceil(width / tileW);
  const segBytes = tileW * tileH * spp * bytes;
  const samples = Buffer.alloc(width * height * spp * bytes);
  offsets.forEach((off, s) => {
    const raw = buf.subarray(off, off + counts[s]);
    let seg = compression === 1 ? raw
      : compression === 5 ? tiffLzw(raw, segBytes)
        : compression === 32773 ? packBits(raw, segBytes)
          : compression === 8 || compression === 32946 ? zlib.inflateSync(raw)
            : null;
    if (!seg) throw new ImageError(`TIFF compression ${compression} is not supported`);
    const rowLen = tileW * spp * bytes;
    if (predictor === 2) { // horizontal differencing
      seg = Buffer.from(seg);
      for (let r = 0; r * rowLen < seg.length; r++) {
        for (let x = spp; x < tileW * spp; x++) {
          const i = r * rowLen + x * bytes, j = i - spp * bytes;
          if (bytes === 1) seg[i] = (seg[i] + seg[j]) & 0xff;
          else {
            const v = ((le ? seg.readUInt16LE(i) : seg.readUInt16BE(i)) + (le ? seg.readUInt16LE(j) : seg.readUInt16BE(j))) & 0xffff;
            if (le) seg.writeUInt16LE(v, i); else seg.writeUInt16BE(v, i);
          }
        }
      }
    }
    const tx = (s % across) * tileW, ty = Math.floor(s / across) * tileH;
    for (let r = 0; r < tileH && ty + r < height; r++) {
      const w = Math.min(tileW, width - tx);
      seg.copy(samples, ((ty + r) * width + tx) * spp * bytes, r * rowLen, r * rowLen + w * spp * bytes);
    }
  });
  const out = canvas(width, height);
  const get = (i) => (bytes === 1 ? samples[i] : (le ? samples.readUInt16LE(i * 2) : samples.readUInt16BE(i * 2)) >> 8);
  const getRaw = (i) => (bytes === 1 ? samples[i] : (le ? samples.readUInt16LE(i * 2) : samples.readUInt16BE(i * 2)));
  for (let p = 0; p < width * height; p++) {
    const o = p * 4, s = p * spp;
    if (photometric === 3 && colormap) {
      const i = getRaw(s), n3 = colormap.length / 3;
      out[o] = colormap[i] >> 8; out[o + 1] = colormap[n3 + i] >> 8; out[o + 2] = colormap[2 * n3 + i] >> 8; out[o + 3] = 255;
    } else if (photometric === 0 || photometric === 1) {
      let v = get(s);
      if (photometric === 0) v = 255 - v;
      out[o] = out[o + 1] = out[o + 2] = v;
      out[o + 3] = spp >= 2 ? get(s + 1) : 255;
    } else if (photometric === 2) {
      out[o] = get(s); out[o + 1] = get(s + 1); out[o + 2] = get(s + 2);
      out[o + 3] = spp >= 4 ? get(s + 3) : 255;
    } else {
      throw new ImageError(`TIFF photometric ${photometric} is not supported`);
    }
  }
  return { width, height, data: out };
}

/**
 * Decodes a PNG, BMP, GIF or TIFF buffer. Returns null for JPEG so the
 * caller can use its platform decoder; throws for anything else.
 */
async function decodeImage(buf) {
  const kind = kindOf(buf);
  if (kind === 'png') return png.decodeAsync(buf);
  if (kind === 'bmp') return decodeBmp(buf);
  if (kind === 'gif') return decodeGif(buf);
  if (kind === 'tiff') return decodeTiff(buf);
  if (kind === 'jpeg') return null;
  if (kind === 'webp') throw new ImageError('WebP images are not supported; export the texture as PNG instead');
  throw new ImageError('unrecognised image format');
}

module.exports = { ImageError, kindOf, decodeImage, decodeBmp, decodeGif, decodeTiff };
