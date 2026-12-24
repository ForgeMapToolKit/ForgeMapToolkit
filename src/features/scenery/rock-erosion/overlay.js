/**
 * overlay.js — what Rock Erosion reads, laid over the map preview.
 *
 * A Gaea channel the tab has loaded (slope, flow, curvature, deposition),
 * as the rules read it (invert applied), or the ground a rockfall rule
 * counts as cliff at its cliff angle: the same heightmap slope placement.js
 * tests, on a grid over the playable area. Nothing is invented here; it
 * shows the inputs, so a cliff angle becomes a value whose effect is seen.
 *
 * Returns a canvas that covers the playable area, or null; the tab lays it
 * where that area lies in the preview (overlayOfPreview).
 */

const CLIFF_RES = 256;

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** [r, g, b] of a CSS colour, through a 1×1 canvas. */
function rgbOf(color) {
  const c = canvasOf(1, 1).getContext('2d');
  c.fillStyle = color || '#ffffff';
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}

/** A channel as an alpha mask in `color`: strong where the rules read 1. */
function channelOverlay(ch, color) {
  if (!ch?.imageData) return null;
  const { width: w, height: h } = ch;
  const src = ch.imageData.data;
  const out = canvasOf(w, h);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const [r, g, b] = rgbOf(color);
  for (let i = 0; i < w * h; i++) {
    const raw = src[i * 4] / 255;
    const v = ch.invert ? 1 - raw : raw;
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = Math.round(v * 170);
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Cells at or above `angle` degrees of heightmap slope; the count with it. */
function cliffOverlay(terrainSampler, { area, angle, color }) {
  if (!terrainSampler) return null;
  const out = canvasOf(CLIFF_RES, CLIFF_RES);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(CLIFF_RES, CLIFF_RES);
  const [r, g, b] = rgbOf(color);
  const stepX = (area.x2 - area.x1) / CLIFF_RES, stepZ = (area.z2 - area.z1) / CLIFF_RES;
  let cells = 0;
  for (let j = 0; j < CLIFF_RES; j++) {
    for (let i = 0; i < CLIFF_RES; i++) {
      const s = terrainSampler.sampleSlopeDegrees(area.x1 + (i + 0.5) * stepX, area.z1 + (j + 0.5) * stepZ);
      if (s < angle) continue;
      cells++;
      const p = (j * CLIFF_RES + i) * 4;
      img.data[p] = r; img.data[p + 1] = g; img.data[p + 2] = b;
      // steeper reads stronger, so a cliff face shows its core
      img.data[p + 3] = Math.round(120 + 110 * Math.min(1, (s - angle) / 20));
    }
  }
  ctx.putImageData(img, 0, 0);
  out.dataset.share = String(cells / (CLIFF_RES * CLIFF_RES));
  return out;
}

/**
 * kind: 'none' | 'cliffs' | a channel key.
 * opts: { channels, terrainSampler, area, angle, color }
 */
export function buildOverlay(kind, opts) {
  if (!kind || kind === 'none') return null;
  if (kind === 'cliffs') return cliffOverlay(opts.terrainSampler, opts);
  return channelOverlay(opts.channels?.[kind], opts.color);
}

export const CHANNEL_LABELS = { slope: 'Slope', flow: 'Flow', curvature: 'Curvature', deposition: 'Deposition' };
