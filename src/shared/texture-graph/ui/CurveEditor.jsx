import { useRef, useState, useCallback } from 'react';
import NumberField from './NumberField.jsx';

/**
 * CurveEditor — sub-editor for the Curves node's `points` param.
 *
 * A tone-curve pad: X is the input value, Y is the output (top = 1). Drag a
 * point to reshape; middle-click adds one; a point can't cross its neighbours
 * in X so the curve stays a function. Obeys the parametric rule — every drag
 * only writes `params.points`.
 *
 *   props: { value: Point[], onChange: (Point[]) => void }
 *   Point = { x: 0..1, y: 0..1 }
 */
import { curveTangents, evalCurve, MAX_CURVE_POINTS } from '../engine/curveMath.js';

export default function CurveEditor({ value = [], onChange, spec }) {
  const padRef = useRef(null);
  const [sel, setSel] = useState(0);
  const points = value;

  // The curve the shader applies (curveMath.js), sampled for drawing.
  const shape = curveTangents(points);
  const poly = Array.from({ length: 65 }, (_, k) => {
    const x = k / 64;
    const y = Math.max(0, Math.min(1, evalCurve(shape, x)));
    return `${(x * 100).toFixed(2)},${((1 - y) * 100).toFixed(2)}`;
  }).join(' ');

  const commit = (next) => onChange(next);

  const fromEvent = (ev, rect) => ({
    x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / rect.height)),
  });

  // Drag point i of `base` (the points as they are when the drag starts).
  const dragPoint = (base, i) => {
    setSel(i);
    const pad = padRef.current;
    const move = (ev) => {
      const r = pad.getBoundingClientRect();
      commit(base.map((p, idx) => (idx === i ? { ...p, ...fromEvent(ev, r) } : p)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const startDrag = useCallback((i) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragPoint(points, i);
  }, [points]); // eslint-disable-line react-hooks/exhaustive-deps

  // A click on the pad adds a point there and keeps dragging it, as a photo
  // editor's curve does (the middle button still works). Full: 8 points.
  const onPadPointerDown = (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (points.length >= MAX_CURVE_POINTS) return;
    e.preventDefault();
    const r = padRef.current.getBoundingClientRect();
    const next = [...points, fromEvent(e, r)];
    commit(next);
    dragPoint(next, next.length - 1);
  };

  const removePoint = (i) => {
    if (points.length <= 2) return;
    onChange(points.filter((_, idx) => idx !== i));
    setSel(0);
  };

  const current = points[sel] || points[0];

  return (
    <div className="ne-curve-editor">
      <div ref={padRef} className="ne-curve-pad" onPointerDown={onPadPointerDown} title="Middle-click to add a point">
        <svg className="ne-curve-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
          <line className="ne-curve-diag" x1="0" y1="100" x2="100" y2="0" />
          <polyline className="ne-curve-line" points={poly} style={spec?.curveColor ? { stroke: spec.curveColor } : undefined} />
        </svg>
        {points.map((p, i) => (
          <div
            key={i}
            className={`ne-curve-pt${i === sel ? ' is-sel' : ''}`}
            style={{ left: `${p.x * 100}%`, top: `${(1 - p.y) * 100}%` }}
            onPointerDown={startDrag(i)}
          />
        ))}
      </div>
      {current && (
        <div className="ne-gradient-controls">
          <label className="ne-field-inline">
            in
            <NumberField
              min={0} max={1} step={0.01} value={current.x}
              onChange={v => commit(points.map((p, idx) => (idx === sel ? { ...p, x: Math.max(0, Math.min(1, v)) } : p)))}
            />
          </label>
          <label className="ne-field-inline">
            out
            <NumberField
              min={0} max={1} step={0.01} value={current.y}
              onChange={v => commit(points.map((p, idx) => (idx === sel ? { ...p, y: Math.max(0, Math.min(1, v)) } : p)))}
            />
          </label>
          <button className="ctrl-btn-add" onClick={() => removePoint(sel)} disabled={points.length <= 2}>Remove</button>
        </div>
      )}
      <p className="ne-hint">Drag points (X = in, Y = out) · click the pad to add one (up to {MAX_CURVE_POINTS})</p>
    </div>
  );
}
