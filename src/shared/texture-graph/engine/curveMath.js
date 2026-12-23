/**
 * curveMath.js — the smooth tone curve the Curves node and its editor share.
 *
 * Monotone cubic interpolation (Fritsch–Carlson): the curve passes through
 * every point, bends smoothly between them like a photo editor's, and never
 * overshoots — a rising run of points gives a rising curve, so a curve can't
 * push a value past black or white between two points. Outside the first and
 * last point the curve stays flat at their output.
 *
 * The shader evaluates the same Hermite segments from the tangents computed
 * here, so what the editor draws is what the texture gets.
 */

export const MAX_CURVE_POINTS = 8;

/** Sorted points (x ascending, at most MAX_CURVE_POINTS) and their tangents. */
export function curveTangents(points) {
  const pts = [...(points || [])]
    .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
    .sort((a, b) => a.x - b.x)
    .slice(0, MAX_CURVE_POINTS);
  if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 1, y: 1 });
  const n = pts.length;
  const m = new Array(n).fill(0);
  if (n < 2) return { pts, m };
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    d.push(dx > 1e-6 ? (pts[i + 1].y - pts[i].y) / dx : 0);
  }
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return { pts, m };
}

/** The curve at x, from curveTangents' result. */
export function evalCurve({ pts, m }, x) {
  const n = pts.length;
  if (x <= pts[0].x) return pts[0].y;
  if (x >= pts[n - 1].x) return pts[n - 1].y;
  let i = 0;
  while (i < n - 2 && x > pts[i + 1].x) i++;
  const h = pts[i + 1].x - pts[i].x;
  if (h <= 1e-6) return pts[i + 1].y;
  const t = (x - pts[i].x) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * pts[i].y + (t3 - 2 * t2 + t) * h * m[i]
    + (-2 * t3 + 3 * t2) * pts[i + 1].y + (t3 - t2) * h * m[i + 1];
}

/** GLSL for the same evaluation; `prefix` names one curve's uniforms. */
export const CURVE_GLSL = (prefix) => `
float ${prefix}Eval(float x) {
  int n = max(${prefix}N, 1);
  if (x <= ${prefix}X[0]) return ${prefix}Y[0];
  if (x >= ${prefix}X[n - 1]) return ${prefix}Y[n - 1];
  for (int i = 0; i < ${MAX_CURVE_POINTS} - 1; i++) {
    if (i + 1 >= n) break;
    float x0 = ${prefix}X[i], x1 = ${prefix}X[i + 1];
    if (x <= x1) {
      float h = x1 - x0;
      if (h <= 1e-6) return ${prefix}Y[i + 1];
      float t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
      return (2.0 * t3 - 3.0 * t2 + 1.0) * ${prefix}Y[i] + (t3 - 2.0 * t2 + t) * h * ${prefix}M[i]
           + (-2.0 * t3 + 3.0 * t2) * ${prefix}Y[i + 1] + (t3 - t2) * h * ${prefix}M[i + 1];
    }
  }
  return x;
}`;

/** Uniforms for one curve, matching CURVE_GLSL(prefix). */
export function curveUniforms(prefix, points) {
  const c = curveTangents(points);
  const X = new Float32Array(MAX_CURVE_POINTS), Y = new Float32Array(MAX_CURVE_POINTS), M = new Float32Array(MAX_CURVE_POINTS);
  c.pts.forEach((p, i) => { X[i] = p.x; Y[i] = p.y; M[i] = c.m[i]; });
  return {
    [`${prefix}N`]: { type: 'i', value: c.pts.length },
    [`${prefix}X`]: { type: 'fv', value: X },
    [`${prefix}Y`]: { type: 'fv', value: Y },
    [`${prefix}M`]: { type: 'fv', value: M },
  };
}
