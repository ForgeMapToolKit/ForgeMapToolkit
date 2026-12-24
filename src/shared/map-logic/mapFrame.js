/**
 * mapFrame — where a map lies in its square preview, and what part of it is
 * played on.
 *
 * The preview image a .scmap carries shows the WHOLE map, never only the
 * playable area; a map that is not square stands centred in it, between bars.
 * So two extents are kept apart:
 *
 *   size, offsetX, offsetY   the square the preview covers, in map units
 *                            (what a click or a drawn point is measured in)
 *   area {x1, z1, x2, z2}    the playable rectangle (what mirrors fold on and
 *                            masks are stretched over)
 *   width, height            the map itself
 */

/** The frame of a map from read-map-info's answer (or of a 1024 map without one). */
export function makeMapFrame(info = null) {
  const width  = Number(info?.width)  || Number(info?.mapSize) || 1024;
  const height = Number(info?.height) || width;
  const size = Math.max(width, height);
  const has = Number(info?.x2) > Number(info?.x1) && Number(info?.y2) > Number(info?.y1);
  return {
    size, offsetX: (width - size) / 2, offsetY: (height - size) / 2,
    area: has ? { x1: info.x1, z1: info.y1, x2: info.x2, z2: info.y2 }
              : { x1: 0, z1: 0, x2: width, z2: height },
    width, height,
  };
}

/** A map position as fractions [u, v] of the preview. */
export const toPreview = (frame, x, z) =>
  [(x - frame.offsetX) / frame.size, (z - frame.offsetY) / frame.size];

/** The map position under fractions of the preview; null on the bars beside
 *  a map that is not square. */
export function fromPreview(frame, u, v) {
  const x = u * frame.size + frame.offsetX;
  const z = v * frame.size + frame.offsetY;
  if (x < 0 || z < 0 || x > frame.width || z > frame.height) return null;
  return { x, z };
}

/** Draws an image that covers `rect` ({x1, z1, x2, z2}, default the whole map)
 *  where that part lies in a preview of width × height pixels. */
export function drawOnPreview(ctx, image, frame, width, height, rect = null) {
  const r = rect || { x1: 0, z1: 0, x2: frame.width, z2: frame.height };
  const [u1, v1] = toPreview(frame, r.x1, r.z1);
  const [u2, v2] = toPreview(frame, r.x2, r.z2);
  ctx.drawImage(image, u1 * width, v1 * height, (u2 - u1) * width, (v2 - v1) * height);
}

/** The same image on a canvas the size of the preview, for the 3D view's overlay. */
export function overlayOfPreview(image, frame, rect = null) {
  if (!image) return null;
  const c = document.createElement('canvas');
  c.width = c.height = Math.min(2048, Math.max(1024, image.width, image.height));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawOnPreview(ctx, image, frame, c.width, c.height, rect);
  return c;
}
