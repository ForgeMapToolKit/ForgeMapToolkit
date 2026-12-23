/**
 * cubeFaces.js — the six faces of a cube map, from what a graph draws.
 *
 * FA reads every EnvCube as a cube map. A graph draws either a strip of the
 * six faces side by side (6N x N, D3D's order +X -X +Y -Y +Z -Z), as an
 * Import Texture node delivers an existing EnvCube, or an equirectangular sky
 * (+Y up, the centre column looking along +Z), which is projected here.
 * Pure functions on top-down RGBA8, so they run anywhere.
 */

// Face directions in D3D's cube order, for a face pixel at (u, v) in [-1, 1],
// v pointing down the face.
const FACE_DIR = [
  (u, v) => [1, -v, -u],  // +X
  (u, v) => [-1, -v, u],  // -X
  (u, v) => [u, 1, v],    // +Y
  (u, v) => [u, -1, -v],  // -Y
  (u, v) => [u, -v, 1],   // +Z
  (u, v) => [-u, -v, -1], // -Z
];

/** Six N x N faces cut from a 6N x N strip (top-down RGBA). */
export function stripToFaces(rgba, w, h) {
  const n = h;
  if (w !== n * 6) throw new Error(`a faces strip is six squares side by side: ${n * 6} × ${n}, not ${w} × ${h}`);
  return [0, 1, 2, 3, 4, 5].map((f) => {
    const out = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) out.set(rgba.subarray((y * w + f * n) * 4, (y * w + f * n + n) * 4), y * n * 4);
    return out;
  });
}

/** Six N x N faces sampled (bilinear) from an equirectangular image, +Y up. */
export function equirectToFaces(rgba, w, h, n) {
  const px = (x, y, c) => rgba[(((y + h) % h) * w + ((x % w) + w) % w) * 4 + c];
  return FACE_DIR.map((dir) => {
    const out = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [x, y, z] = dir(((i + 0.5) / n) * 2 - 1, ((j + 0.5) / n) * 2 - 1);
        const len = Math.hypot(x, y, z);
        const fx = (0.5 + Math.atan2(x, z) / (2 * Math.PI)) * w - 0.5;
        const fy = (0.5 - Math.asin(y / len) / Math.PI) * h - 0.5;
        const x0 = Math.floor(fx), y0 = Math.max(0, Math.min(h - 2, Math.floor(fy)));
        const tx = fx - x0, ty = Math.max(0, Math.min(1, fy - y0));
        for (let c = 0; c < 4; c++) {
          const top = px(x0, y0, c) * (1 - tx) + px(x0 + 1, y0, c) * tx;
          const bot = px(x0, y0 + 1, c) * (1 - tx) + px(x0 + 1, y0 + 1, c) * tx;
          out[(j * n + i) * 4 + c] = Math.round(top * (1 - ty) + bot * ty);
        }
      }
    }
    return out;
  });
}

