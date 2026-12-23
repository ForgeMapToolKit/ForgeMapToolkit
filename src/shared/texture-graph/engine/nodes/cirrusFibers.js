/**
 * cirrusFibers.js — a cirrus texture made for `sky.fx`. A Source.
 *
 * The game draws cirrus from ONE RGBA texture sampled four times, one channel
 * per layer, and multiplies the four (see cirrus.js). Plain noise gives round
 * blobs; cirrus is thin, combed-out ice: long fibres that bunch into streaks
 * and fray at their ends. So each channel here is
 *
 *   fibres   ridged fBm on a lattice stretched across X: many cells across,
 *            few along, so crests run as long threads along X
 *   warp     the lattice bent by a second, smooth fBm: threads curve and comb
 *            instead of running ruler-straight
 *   coverage a slow fBm mask: where the sky has cirrus and where it is clear
 *   floor    every channel stays above it, because the game's product of
 *            four channels is 0 wherever any one of them is 0
 *
 * The threads run along the texture's X axis on purpose: each layer's
 * direction is the scmap's cirrus direction (sky.fx rotates every layer on
 * its own), so the texture does not pick one. Every lattice has a whole
 * number of cells across the texture, so the result tiles without a seam, as
 * the game's repeating UVs need. Each channel has its own seed: four
 * different fibre fields, as in the stock cirrus000.dds.
 */

import { registerNode } from '../registry.js';

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform vec2  u_cells;      // lattice cells along X, across Y (whole numbers)
uniform int   u_oct;
uniform float u_warp;
uniform float u_sharp;
uniform float u_cover;
uniform float u_floor;
uniform float u_seed;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
// Value noise that repeats every 'period' cells, so whole-number lattices tile.
float pnoise(vec2 p, vec2 period, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  // Wrap the lattice index. A plain mod(5.0, 5.0) can come out as 4.99999 on
  // a GPU (division by a reciprocal), which hashes the last column apart from
  // the first and leaves a seam at the right edge; wrapping the cell centre
  // (i + 0.5) and flooring it is exact for whole numbers.
  vec2 i0 = floor(mod(i + 0.5, period)), i1 = floor(mod(i + 1.5, period));
  float a = hash(i0 + seed), b = hash(vec2(i1.x, i0.y) + seed);
  float c = hash(vec2(i0.x, i1.y) + seed), d = hash(i1 + seed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, vec2 cells, int oct, float seed, bool ridged) {
  float s = 0.0, amp = 0.5, norm = 0.0;
  vec2 period = cells;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    float n = pnoise(uv * period, period, seed + float(i) * 17.0);
    if (ridged) n = 1.0 - abs(2.0 * n - 1.0);
    s += amp * n; norm += amp;
    period *= 2.0; amp *= 0.5;
  }
  return s / norm;
}
float channel(vec2 uv, float seed) {
  // Bend the lattice: a smooth periodic field, two components.
  vec2 bend = vec2(fbm(uv, vec2(2.0, 3.0), 3, seed + 3.1, false),
                   fbm(uv, vec2(2.0, 3.0), 3, seed + 7.7, false)) - 0.5;
  vec2 w = fract(uv + u_warp * 0.25 * bend);
  float fib = fbm(w, u_cells, u_oct, seed, true);
  fib = pow(clamp(fib, 0.0, 1.0), u_sharp);
  float mask = fbm(uv, vec2(2.0, 2.0), 3, seed + 11.3, false);
  mask = smoothstep(1.0 - u_cover - 0.2, 1.0 - u_cover + 0.2, mask);
  return u_floor + (1.0 - u_floor) * fib * mask;
}
void main() {
  fragColor = vec4(channel(v_uv, u_seed),
                   channel(v_uv, u_seed + 101.0),
                   channel(v_uv, u_seed + 211.0),
                   channel(v_uv, u_seed + 307.0));
}`;

registerNode({
  type: 'cirrus-fibers',
  category: 'source',
  label: 'Cirrus Fibers',
  accent: '#b98cff',
  params: {
    length:    { type: 'f', label: 'Cells along (fibre length)', default: 3, min: 1, max: 16, step: 1 },
    thinness:  { type: 'f', label: 'Cells across (fibre count)', default: 18, min: 2, max: 64, step: 1 },
    octaves:   { type: 'i', label: 'Octaves', default: 4 },
    warp:      { type: 'f', label: 'Comb (bend)', default: 0.8, min: 0, max: 2, step: 0.05 },
    sharpness: { type: 'f', label: 'Sharpness', default: 2, min: 0.5, max: 6, step: 0.1 },
    coverage:  { type: 'f', label: 'Coverage', default: 0.55, min: 0, max: 1, step: 0.01 },
    floor:     { type: 'f', label: 'Floor (never 0)', default: 0.08, min: 0, max: 0.5, step: 0.01 },
    seed:      { type: 'f', label: 'Seed', default: 0, min: 0, max: 100, step: 1 },
  },
  inputs: [],
  render(ctx, { params, target }) {
    ctx.pass(ctx.program(FRAG), {
      target,
      uniforms: {
        u_cells: { type: 'v2', value: [Math.max(1, Math.round(params.length ?? 3)), Math.max(1, Math.round(params.thinness ?? 18))] },
        u_oct:   { type: 'i', value: Math.max(1, Math.min(6, params.octaves || 1)) },
        u_warp:  { type: 'f', value: params.warp ?? 0.8 },
        u_sharp: { type: 'f', value: params.sharpness ?? 2 },
        u_cover: { type: 'f', value: params.coverage ?? 0.55 },
        u_floor: { type: 'f', value: params.floor ?? 0.08 },
        u_seed:  { type: 'f', value: params.seed ?? 0 },
      },
    });
  },
});
