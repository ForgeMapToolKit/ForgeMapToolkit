/**
 * output.js — terminal Output nodes.
 *
 * An Output node is where the graph becomes a SupCom asset. It is a passthrough
 * for rendering (its texture == its input, so the preview can show it), plus
 * metadata the exporter reads: target format and a filename. Its render size is
 * the graph canvas (see graph.canvas), which the toolbar drives per mode.
 *
 * `output-waterramp` and `output-texture` share the same passthrough render and
 * differ only in defaults and the exporter's framing — the format knowledge
 * that makes them SupCom-specific lives in the export step + mode presets, not
 * in a bespoke render path.
 */

import { registerNode } from '../registry.js';

const COPY_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_in0;
void main() { fragColor = texture(u_in0, v_uv); }`;

const EMPTY_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
void main() {
  // Nothing wired in yet: a plain dark grey, not black, reads as "empty".
  fragColor = vec4(vec3(0.08), 1.0);
}`;

function passthrough(ctx, { inputs, target }) {
  if (inputs[0]) {
    ctx.pass(ctx.program(COPY_FRAG), { target, inputs: [inputs[0]] });
  } else {
    ctx.pass(ctx.program(EMPTY_FRAG), { target });
  }
}

registerNode({
  type: 'output-waterramp',
  category: 'output',
  label: 'WaterRamp Output',
  accent: '#00d0a0',
  params: {
    filename: { type: 'text', label: 'File name', default: 'waterramp' },
    format:   { type: 'select', label: 'Format', default: 'RGBA', options: ['RGBA', 'DXT5'] },
    // A WaterRamp is a 1D depth lookup, not a tiled surface texture — the engine
    // never minifies it, so mips only avoid-average adjacent depth stops into
    // each other (the alpha wash-out described in NODE_EDITOR_PLAN.md). Off by
    // default; texture outputs default the opposite way (see below).
    mipmaps:  { type: 'b', label: 'Generate mipmaps', default: false },
  },
  inputs: [{ name: 'in' }],
  outputs: [],
  render: (ctx, args) => passthrough(ctx, args),
});

registerNode({
  type: 'output-texture',
  category: 'output',
  label: 'Texture Output (DDS)',
  accent: '#00d0a0',
  params: {
    filename: { type: 'text', label: 'File name', default: 'texture' },
    format:   { type: 'select', label: 'Format', default: 'DXT5', options: ['RGBA', 'DXT5'] },
    mipmaps:  { type: 'b', label: 'Generate mipmaps', default: true },
  },
  inputs: [{ name: 'in' }],
  outputs: [],
  render: (ctx, args) => passthrough(ctx, args),
});

// EnvCube reflection. FA reads it as a cube map (EnvCube_*.dds carry all six
// faces), so the export always writes one. The graph draws either an
// equirectangular sky, which the export projects onto six faces, or a strip of
// the six faces side by side (6N x N, +X -X +Y -Y +Z -Z), as an Import
// Texture node delivers an existing EnvCube: then the export only cuts it up.
// The param keeps its old key, `projection`, so saved graphs still load.
registerNode({
  type: 'output-envcube',
  category: 'output',
  label: 'EnvCube Output',
  accent: '#00d0a0',
  params: {
    filename:   { type: 'text', label: 'File name', default: 'reflection' },
    format:     { type: 'select', label: 'Format', default: 'DXT5', options: ['RGBA', 'DXT5'] },
    projection: { type: 'select', label: 'Layout', default: 'equirect', options: ['equirect', 'faces strip'] },
    mipmaps:    { type: 'b', label: 'Generate mipmaps', default: true },
  },
  inputs: [{ name: 'in' }],
  outputs: [],
  render: (ctx, args) => passthrough(ctx, args),
});
