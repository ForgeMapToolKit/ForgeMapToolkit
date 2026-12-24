/**
 * assign.js — what the 2D canvas and the 3D view share to assign markers.
 *
 * An assignment is keyed by the marker's kind and number ('mass:00',
 * 'hydro:00'): the editor numbers mass and hydrocarbon markers each from 00,
 * so the number alone would make Mass 00 and Hydrocarbon 00 one entry.
 */

export const assignKey = (kind, id) => `${kind}:${id}`;

/** The marker number of an assignment key, as the Lua tables want it. */
export const markerId = (key) => String(key).split(':').pop();

/** The kind of an assignment key: 'mass' or 'hydro'. */
export const markerKind = (key) => (String(key).startsWith('hydro:') ? 'hydro' : 'mass');

/** The _save.lua marker name of a kind and number, as the 3D view gets it. */
export const markerName = (kind, id) => (kind === 'hydro' ? `Hydrocarbon ${id}` : `Mass ${id}`);

/** A _save.lua marker name as { kind, id }, or null for any other marker. */
export function parseMarkerName(name) {
  const m = /^(Mass|Hydrocarbon) (.+)$/.exec(String(name || ''));
  return m ? { kind: m[1] === 'Mass' ? 'mass' : 'hydro', id: m[2].trim() } : null;
}

/**
 * The marker of the same kind across the map's mirror: it tests the X-axis,
 * Y-axis and point mirror and takes the closest, within 8% of the map size
 * for maps whose markers are not placed exactly.
 */
export function findMirror(parsed, { area, size }, id, kind) {
  const pool = kind === 'mass' ? parsed.mass : parsed.hydro;
  const src = pool?.[id];
  if (!src) return null;
  const farX = area.x1 + area.x2, farY = area.z1 + area.z2;
  const candidates = [
    { tx: src.x,           ty: farY - src.y },
    { tx: farX - src.x, ty: src.y           },
    { tx: farX - src.x, ty: farY - src.y },
  ];
  let best = null, bestD = Infinity;
  for (const [k, { x, y }] of Object.entries(pool)) {
    if (k === id) continue;
    for (const { tx, ty } of candidates) {
      const d = Math.hypot(x - tx, y - ty);
      if (d < bestD) { bestD = d; best = k; }
    }
  }
  return bestD < size * 0.08 ? best : null;
}

/** The colour an assignment is drawn with, or null when the marker has none. */
export function assignmentColor(a, armyColors) {
  if (!a) return null;
  return a.army ? armyColors[(parseInt(a.army.replace('ARMY_', ''), 10) - 1) % armyColors.length] : '#888';
}
