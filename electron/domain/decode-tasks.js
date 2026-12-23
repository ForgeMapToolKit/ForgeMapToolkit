'use strict';
/**
 * decode-tasks.js — the image work infra/decode-pool.js hands to its workers,
 * by name. Every task takes bytes and returns bytes, or null when the bytes
 * are no image it reads.
 */
const { decodeDDSToRGBA, decodeDDSCube } = require('./dds-decode');
const { resampleRGBA } = require('./terrain-preview');
const png = require('./png');

module.exports = {
  /** A DDS as { width, height, data }, from the first mip level that fits maxSize (0 = the full image). */
  rgba: ({ bytes, maxSize = 0 }) => decodeDDSToRGBA(bytes, { maxSize }),
  /** A cube map as { size, faces }. */
  cube: ({ bytes }) => decodeDDSCube(bytes),
  /** A DDS as a PNG file. */
  png: async ({ bytes, maxSize = 0 }) => {
    const img = decodeDDSToRGBA(bytes, { maxSize });
    return img && png.encode(img.data, img.width, img.height);
  },
  /** RGBA pixels brought to size × size. */
  fit: ({ bytes, width, height, size }) => resampleRGBA(bytes, width, height, size),
};
