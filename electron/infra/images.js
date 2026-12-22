'use strict';
/**
 * infra/images.js — decodes an image file's bytes to 8-bit RGBA.
 *
 * PNG, BMP, GIF and TIFF go through domain/image.js. JPEG goes to
 * Electron's built-in decoder (nativeImage), which returns BGRA; JPEG has
 * no alpha channel, so nothing is lost to premultiplication.
 */
const { nativeImage } = require('electron');
const { decodeImage, ImageError } = require('../domain/image');

async function decodeImageBuffer(buf) {
  const img = await decodeImage(buf);
  if (img) return img;
  const native = nativeImage.createFromBuffer(buf);
  if (native.isEmpty()) throw new ImageError('could not decode the JPEG file');
  const { width, height } = native.getSize();
  const data = Buffer.from(native.toBitmap());
  for (let i = 0; i < data.length; i += 4) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b; }
  return { width, height, data };
}

module.exports = { decodeImageBuffer };
