/**
 * curves.js — tone curves, as a photo editor has them. One input, one output.
 *
 * Four smooth curves (curveMath.js: monotone cubic through the points): one
 * per colour channel, then the master curve over all three, the order a photo
 * editor applies them in. Alpha passes through. Each curve gets its own
 * CurveEditor; the document only ever holds the points (the parametric rule)
 * and the shader evaluates the same curve the editor draws.
 *
 * `points` keeps its old key as the master curve, so saved graphs still load;
 * a graph saved before the colour curves gets straight ones for them.
 */

import { registerNode } from '../registry.js';
import CurveEditor from '../../ui/CurveEditor.jsx';
import { CURVE_GLSL, curveUniforms, MAX_CURVE_POINTS } from '../curveMath.js';

const CURVES = [['points', 'u_m'], ['pointsR', 'u_r'], ['pointsG', 'u_g'], ['pointsB', 'u_b']];

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_in0;
${CURVES.map(([, p]) => `uniform int ${p}N; uniform float ${p}X[${MAX_CURVE_POINTS}]; uniform float ${p}Y[${MAX_CURVE_POINTS}]; uniform float ${p}M[${MAX_CURVE_POINTS}];`).join('\n')}
${CURVES.map(([, p]) => CURVE_GLSL(p)).join('\n')}
void main() {
  vec4 c = texture(u_in0, v_uv);
  vec3 ch = vec3(u_rEval(c.r), u_gEval(c.g), u_bEval(c.b));
  fragColor = vec4(clamp(vec3(u_mEval(ch.r), u_mEval(ch.g), u_mEval(ch.b)), 0.0, 1.0), c.a);
}`;

const STRAIGHT = [{ x: 0, y: 0 }, { x: 1, y: 1 }];

registerNode({
  type: 'curves',
  category: 'modifier',
  label: 'Curves',
  accent: '#b98cff',
  params: {
    points:  { type: 'points', label: 'Master curve (RGB)', default: STRAIGHT },
    pointsR: { type: 'points', label: 'Red curve', default: STRAIGHT, curveColor: '#ff5c5c' },
    pointsG: { type: 'points', label: 'Green curve', default: STRAIGHT, curveColor: '#5cdc6c' },
    pointsB: { type: 'points', label: 'Blue curve', default: STRAIGHT, curveColor: '#5c9cff' },
  },
  inputs: [{ name: 'in' }],
  editor: CurveEditor,
  render(ctx, { params, inputs, target }) {
    if (!inputs[0]) return;
    const uniforms = {};
    for (const [key, p] of CURVES) Object.assign(uniforms, curveUniforms(p, params[key] || STRAIGHT));
    ctx.pass(ctx.program(FRAG), { target, inputs: [inputs[0]], uniforms });
  },
});
