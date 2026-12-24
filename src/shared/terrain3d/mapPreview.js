/**
 * mapPreview.js — a map's preview image, drawn by the toolkit itself.
 *
 * The 3D view's scene (the game's terrain, water and prop shaders) off screen,
 * seen from straight above. A preview is square: a rectangular map lies in its
 * middle between black bars, as in the previews the game and the lobby show.
 *
 *   const image = await renderMapPreview({ mapFolder, mapName, size: 256 });
 *   await writeMapPreview(unpackFolder, image);     // then scmap-pack
 *
 * `patch` is a Biome Changer patch: the map is drawn as it will be once the
 * patch is applied, so the image can go into the same pack.
 */
import { electronAPI } from '../../ipc';
import { createTerrainScene } from './terrainScene.js';
import { loadPropGroups } from './usePropModels.js';

/** The size a map's preview gets unless it already carries a larger one: what
 *  the game's own maps and nearly every vault map have. */
export const PREVIEW_SIZE = 256;

// Right after an upload the GPU process still hands out empty frames
// (terrainScene.js, settle()): the picture taken last counts.
const SETTLE_MS = [150, 300, 300];
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Props are smaller than a pixel here: drawn larger and averaged down, they
// tint the ground instead of speckling it.
const oversample = (size) => (size <= 512 ? 4 : size <= 2048 ? 2 : 1);

function shrink(src, size, by) {
  if (by === 1) return src;
  const out = new Uint8Array(size * size * 4);
  const row = size * by * 4;
  for (let y = 0, o = 0; y < size; y++) {
    for (let x = 0; x < size; x++, o += 4) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < by; j++) {
        let i = (y * by + j) * row + x * by * 4;
        for (let k = 0; k < by; k++, i += 4) { r += src[i]; g += src[i + 1]; b += src[i + 2]; }
      }
      const n = by * by;
      out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n); out[o + 3] = 255;
    }
  }
  return out;
}

function patchedProps(props, patch) {
  if (!patch) return props;
  const drop = new Set((patch.drop || []).map((p) => p.toLowerCase()));
  return props
    .filter((p) => !drop.has(String(p.blueprint).toLowerCase()))
    .map((p) => ({ ...p, blueprint: patch.remap?.[String(p.blueprint).toLowerCase()] || p.blueprint }));
}

/** → { width, height, rgba }, top row first. Throws with the reason. */
export async function renderMapPreview({ mapFolder, mapName, size = PREVIEW_SIZE, props = true, patch = null }) {
  const res = await electronAPI().invoke('terrain-preview-load', { mapFolder, mapName, override: patch });
  if (!res?.success) throw new Error(res?.error || 'The map could not be read.');
  const groups = props && res.props?.length ? (await loadPropGroups(patchedProps(res.props, patch?.props), mapName)).groups : [];

  const mount = document.createElement('div');
  mount.style.cssText = 'position:fixed;left:-64px;top:0;width:16px;height:16px;pointer-events:none;';
  document.body.appendChild(mount);
  const scene = createTerrainScene(mount);
  try {
    if (!scene) throw new Error('No WebGL context for the render.');
    scene.setSpeed(0);
    scene.setMap(res);
    scene.setProps(groups);
    const by = oversample(size);
    let rgba = null;
    for (const ms of SETTLE_MS) {
      await wait(ms);
      rgba = scene.snapshot(size * by);
    }
    return { width: size, height: size, rgba: shrink(rgba, size, by) };
  } finally {
    scene?.dispose();
    mount.remove();
  }
}

/** Put a rendered image into an unpacked .scmap as its previewImage. */
export async function writeMapPreview(unpackFolder, image) {
  const r = await electronAPI().invoke('scmap-write-preview', { unpackFolder, ...image });
  if (!r?.success) throw new Error(r?.error || 'The preview could not be written.');
}

/** An image for an <img>. */
export function previewDataUrl({ width, height, rgba }) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), width, height), 0, 0);
  return canvas.toDataURL('image/png');
}
