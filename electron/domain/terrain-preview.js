'use strict';
/**
 * domain/terrain-preview.js — pure helpers for the 3D terrain view.
 *
 * WebGL has 16 texture units and the terrain shaders use 23 slots, so the
 * renderer keeps the ten albedo and nine normal slots as layers of two array
 * textures. Array layers share one size: every slot is resampled to it here.
 */

/** The layer edge: the largest slot, rounded up to a power of two, at most `cap`. */
/** The largest stratum layer the preview packs; bigger textures are shrunk. */
const LAYER_CAP = 1024;

function layerSize(images, cap = LAYER_CAP) {
  let max = 4;
  for (const img of images) if (img) max = Math.max(max, img.width, img.height);
  let s = 4;
  while (s < max && s < cap) s *= 2;
  return s;
}

/**
 * Resample RGBA8 to size×size. Shrinking averages the source pixels each
 * target pixel covers (a box filter, like a mip level); growing is bilinear
 * with wrap-around, as the strata are tiling textures.
 */
function resampleRGBA(src, w, h, size) {
  if (w === size && h === size) return new Uint8Array(src.buffer, src.byteOffset, size * size * 4).slice();
  const out = new Uint8Array(size * size * 4);
  const sx = w / size, sy = h / size;
  if (sx >= 1 && sy >= 1) {
    for (let y = 0; y < size; y++) {
      const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
      for (let x = 0; x < size; x++) {
        const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
        let r = 0, g = 0, b = 0, a = 0;
        for (let yy = y0; yy < y1; yy++) {
          let i = (yy * w + x0) * 4;
          for (let xx = x0; xx < x1; xx++, i += 4) { r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3]; }
        }
        const n = (y1 - y0) * (x1 - x0), o = (y * size + x) * 4;
        out[o] = r / n + 0.5; out[o + 1] = g / n + 0.5; out[o + 2] = b / n + 0.5; out[o + 3] = a / n + 0.5;
      }
    }
    return out;
  }
  for (let y = 0; y < size; y++) {
    const fy = (y + 0.5) * sy - 0.5, y0 = Math.floor(fy), ty = fy - y0;
    const ya = ((y0 % h) + h) % h, yb = (ya + 1) % h;
    for (let x = 0; x < size; x++) {
      const fx = (x + 0.5) * sx - 0.5, x0 = Math.floor(fx), tx = fx - x0;
      const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w;
      const o = (y * size + x) * 4;
      for (let c = 0; c < 4; c++) {
        const p00 = src[(ya * w + xa) * 4 + c], p10 = src[(ya * w + xb) * 4 + c];
        const p01 = src[(yb * w + xa) * 4 + c], p11 = src[(yb * w + xb) * 4 + c];
        out[o + c] = (p00 * (1 - tx) + p10 * tx) * (1 - ty) + (p01 * (1 - tx) + p11 * tx) * ty + 0.5;
      }
    }
  }
  return out;
}

/** An empty slot: albedo contributes nothing, a normal points straight up. */
const EMPTY_ALBEDO = [0, 0, 0, 0];
const EMPTY_NORMAL = [128, 128, 255, 128];

/** One array texture's layers: `layers` holds each slot's size × size pixels, null for an empty slot. */
function packLayers(layers, size, empty) {
  const pixels = size * size;
  const out = new Uint8Array(pixels * 4 * layers.length);
  const words = new Uint32Array(out.buffer);
  const [filler] = new Uint32Array(Uint8Array.from(empty).buffer);
  layers.forEach((data, i) => {
    if (data) out.set(data, i * pixels * 4);
    else words.fill(filler, i * pixels, (i + 1) * pixels);
  });
  return out;
}

/** The tile values the engine hands the shader: map width / scale (ScmapEditor.cs). */
function tiles(slots, mapWidth) {
  return slots.map((s) => (s && s.scale > 0 ? mapWidth / s.scale : 1e6));
}

module.exports = { LAYER_CAP, layerSize, resampleRGBA, packLayers, tiles, EMPTY_ALBEDO, EMPTY_NORMAL };
