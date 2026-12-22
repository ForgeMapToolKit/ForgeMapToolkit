/**
 * WorkflowSection — the JOURNEY MAP.
 *
 * A full-width expedition: a single route draws itself from station 01
 * downward; as the line reaches each station a delicate tendril branches
 * organically out of the spine and the station's card prints in at the
 * outer edge. Monumental ghost numerals thread along the line for depth.
 *
 * No hierarchy between stations — every milestone reads equal once found.
 * Depth comes from light, not emphasis: a warm bloom crowns the top of
 * the route and falls away into darkness toward the foot.
 *
 * Boxless by design — a card is pure type. Pure design-system: every
 * value is a token, the one dynamic accent is the inherited --tab-color.
 *
 * Props:
 *   label?     string         eyebrow label
 *   steps      Step[]         milestones, distributed L/R automatically
 *   duration?  number         draw length in seconds (default 5)
 *
 * Step shape: { title: string, body: string | ReactNode }
 */

import React, { useRef, useState, useMemo, useCallback, useLayoutEffect, useEffect } from 'react';
import './sections.css';

// cubic-bezier(0.16, 1, 0.3, 1): the same curve the cards' CSS transition uses.
const EASE        = [0.16, 1, 0.3, 1];
const STATION_H   = 196;     // vertical room per station (px)
const NX_NEAR     = 0.46;    // spine x as a fraction of width (alternates)
const NX_FAR      = 0.54;
const PAD_TOP     = 36;      // head/foot room so end stations never clip
const PAD_BOT     = 36;
const LEAD        = 92;      // route lead-in / lead-out that dissolves to dark
/* per-station inward insets — break the uniform outer edge so the cards
   read as scattered (one nearer the spine, one further out), not a wall */
const JITTER      = [0, 58, 24, 86, 10, 46];

/* ── Spine: a gentle serpentine through the station points ──────────── */
/* ── cubic-bezier easing, solved for x by Newton, then bisection ────── */
function bezierEase([x1, y1, x2, y2]) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t;
  const Y = (t) => ((ay * t + by) * t + cy) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = X(t) - x;
      if (Math.abs(e) < 1e-6) return Y(t);
      const d = dX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const e = X(t) - x;
      if (Math.abs(e) < 1e-6) break;
      if (e > 0) hi = t; else lo = t;
      t = (lo + hi) / 2;
    }
    return Y(t);
  };
}
const ease = bezierEase(EASE);

/* piecewise-linear map of v through input -> output */
function interpolate(v, input, output) {
  if (v <= input[0]) return output[0];
  for (let i = 1; i < input.length; i++) {
    if (v <= input[i]) {
      const k = (v - input[i - 1]) / (input[i] - input[i - 1]);
      return output[i - 1] + k * (output[i] - output[i - 1]);
    }
  }
  return output[output.length - 1];
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(() => window.matchMedia?.(REDUCED_MOTION).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(REDUCED_MOTION);
    if (!mq) return undefined;
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduce;
}

function buildSpine(pts) {
  if (pts.length < 2) return '';
  const d = [`M ${pts[0].x} ${pts[0].y}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], my = (a.y + b.y) / 2;
    d.push(`C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`);
  }
  return d.join(' ');
}

/* ── Branch: a tendril rooted EXACTLY on the spine that peels to the card.
 * A station is an on-path anchor of the spine and the spine's tangent
 * there is vertical (the chain's control points share the station x), so
 * the branch starts at (st.x, st.y) heading vertically — tangent-continuous,
 * sitting precisely on the main line — then sweeps out. The tip fades soft
 * via a stroke gradient (two ways gently separating, ending elsewhere). */
function buildBranch(st, anchor) {
  if (!anchor) return '';
  const dir = st.side === 'left' ? -1 : 1;
  return [
    `M ${st.x} ${st.y}`,              // exactly on the spine
    `C ${st.x} ${st.y - 34},`,        // leave along the (vertical) tangent
    `${anchor.x - dir * 64} ${st.y},`,
    `${anchor.x} ${anchor.y}`,
  ].join(' ');
}

export default function WorkflowSection({ label, steps = [], duration = 5 }) {
  const wrapRef  = useRef(null);
  const pathRef     = useRef(null);
  const sparkRef    = useRef(null);
  const cometRef    = useRef(null);
  const fracRef     = useRef([]);
  const frameRef    = useRef(0);

  const [w, setW]           = useState(0);
  const [active, setActive] = useState(-1);

  const reduce = usePrefersReducedMotion();

  const stageH = PAD_TOP + steps.length * STATION_H + PAD_BOT;

  /* station geometry + branch anchors — fully analytic (no measuring of
     the spine or the animated cards, so nothing races the draw) */
  const stations = useMemo(() => {
    if (!w) return [];
    const cw = Math.max(220, Math.min(0.30 * w, 360)); // mirrors the card clamp
    return steps.map((s, i) => {
      const side  = i % 2 === 0 ? 'left' : 'right';
      const inset = JITTER[i % JITTER.length];
      const y = PAD_TOP + STATION_H / 2 + i * STATION_H;
      return {
        side, y, inset,
        x: (side === 'left' ? NX_NEAR : NX_FAR) * w,
        anchor: { x: side === 'left' ? inset + cw : w - inset - cw, y },
      };
    });
  }, [w, steps]);

  /* spine threads the stations. The lead-in runs all the way to the very
     top of the content (y=0, just under the console traceline) where the
     route gradient dissolves it to nothing — so the top reads as the line
     emerging from the edge, with no hard cut (and no dependence on the
     traceline, which fades). A lead-out dissolves the foot the same way. */
  const spineD = useMemo(() => {
    if (stations.length < 2) return '';
    const first = stations[0];
    const last  = stations[stations.length - 1];
    return buildSpine([
      { x: first.x, y: 0 },
      ...stations,
      { x: last.x, y: last.y + LEAD },
    ]);
  }, [stations]);
  const branchDs = useMemo(
    () => stations.map((st) => buildBranch(st, st.anchor)),
    [stations],
  );

  /* ── Measure width only ───────────────────────────────────────────── */
  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    if (wrap) setW(wrap.getBoundingClientRect().width);
  }, []);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [measure]);

  /* ── One frame of the draw: route, spark, comet and reveals at v ───── */
  const paint = useCallback((v) => {
    const path = pathRef.current;
    if (!path) return;
    path.setAttribute('stroke-dasharray', `${v} 1`);
    const spark = sparkRef.current;
    if (spark) {
      spark.style.strokeDashoffset = String(1 - v);
      spark.style.opacity = reduce ? '0' : String(interpolate(v, [0, 0.03, 0.95, 1], [0, 1, 1, 0]));
    }
    if (cometRef.current) {
      const len = path.getTotalLength();
      const p = path.getPointAtLength(len * v);
      cometRef.current.setAttribute('cx', p.x);
      cometRef.current.setAttribute('cy', p.y);
      cometRef.current.style.opacity = v > 0.01 && v < 0.985 ? '1' : '0';
    }
    let hi = -1;
    fracRef.current.forEach((f, i) => { if (v >= f) hi = i; });
    setActive((prev) => (hi > prev ? hi : prev));
  }, [reduce]);

  /* ── The draw — runs on mount and on Replay ───────────────────────── */
  const runDraw = useCallback(() => {
    const path = pathRef.current;
    if (!path || !spineD) return;
    cancelAnimationFrame(frameRef.current);

    const len = path.getTotalLength();
    fracRef.current = stations.map((st) => {
      let best = 0, bestD = Infinity;
      for (let l = 0; l <= len; l += 5) {
        const p = path.getPointAtLength(l);
        const dd = (p.x - st.x) ** 2 + (p.y - st.y) ** 2;
        if (dd < bestD) { bestD = dd; best = l; }
      }
      return best / len;
    });

    if (reduce) { paint(1); setActive(steps.length - 1); return; }
    setActive(-1);
    paint(0);
    const start = performance.now();
    const tick = (now) => {
      const x = Math.min(1, (now - start) / (duration * 1000));
      paint(ease(x));
      if (x < 1) frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
  }, [spineD, stations, duration, reduce, steps.length, paint]);

  useLayoutEffect(() => {
    runDraw();
    return () => cancelAnimationFrame(frameRef.current);
  }, [runDraw]);

  return (
    <div className={`hs-section hs-journey${reduce ? ' is-static' : ''}`} ref={wrapRef}>
      <div className="hs-journey__stage" style={{ height: stageH }}>
        {/* depth layer — monumental ghost numerals */}
        <div className="hs-journey__ghosts" aria-hidden="true">
          {stations.map((st, i) => (
            <div
              key={i}
              className={`hs-journey__numeral${i <= active ? ' is-on' : ''}`}
              style={{ left: st.x + (i === 0 ? -20 : 0), top: st.y }}
            >
              {String(i + 1).padStart(2, '0')}
            </div>
          ))}
        </div>

        {/* the route + tendrils */}
        <svg
          className="hs-journey__svg"
          viewBox={`0 0 ${w || 1} ${stageH || 1}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="hsj-route" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="var(--tab-color)" stopOpacity="0" />
              <stop offset="10%"  stopColor="var(--tab-color)" stopOpacity="1" />
              <stop offset="62%"  stopColor="var(--tab-color)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--tab-color)" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id="hsj-brL" x1="1" y1="0" x2="0" y2="0">
              <stop offset="0%"  stopColor="var(--tab-color)" stopOpacity="0.5" />
              <stop offset="100%" stopColor="var(--tab-color)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="hsj-brR" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%"  stopColor="var(--tab-color)" stopOpacity="0.5" />
              <stop offset="100%" stopColor="var(--tab-color)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {spineD && <path className="hs-journey__ghostline" d={spineD} />}

          {branchDs.map((d, i) =>
            d ? (
              <path
                key={i}
                className={`hs-journey__branch${i <= active ? ' is-on' : ''}`}
                d={d}
                pathLength="1"
                stroke={`url(#hsj-br${stations[i].side === 'left' ? 'L' : 'R'})`}
              />
            ) : null,
          )}

          {spineD && (
            <path
              ref={pathRef}
              className="hs-journey__route"
              d={spineD}
              pathLength="1"
              strokeDasharray={reduce ? '1 1' : '0 1'}
            />
          )}
          {spineD && (
            <path
              ref={sparkRef}
              className="hs-journey__spark"
              d={spineD}
              pathLength="1"
              strokeDasharray="0.04 0.96"
              style={{ strokeDashoffset: 1, opacity: 0 }}
            />
          )}
          <circle ref={cometRef} className="hs-journey__comet" r="5" />
        </svg>

        {/* cards — outer edges, all equal. The positioning wrapper owns the
            vertical centring so the card's own transform (opacity + x) is free. */}
        <div className="hs-journey__cards">
          {stations.map((st, i) => (
            <div
              key={i}
              className={`hs-journey__cardpos hs-journey__cardpos--${st.side}`}
              style={st.side === 'left'
                ? { top: st.y, left: st.inset }
                : { top: st.y, right: st.inset }}
            >
              <div
                className={`hs-journey__card hs-journey__card--${st.side} hs-reveal${reduce ? ' is-static' : ''}${reduce || i <= active ? ' is-shown' : ''}`}
              >
                <div className="hs-journey__card-index hs-reveal__line" style={{ '--hs-line': 0 }}>
                  <span className="hs-journey__card-no">{String(i + 1).padStart(2, '0')}</span>
                  <span className="hs-journey__card-tag">Station</span>
                </div>
                <div className="hs-journey__card-title hs-reveal__line" style={{ '--hs-line': 1 }}>
                  {steps[i].title}
                </div>
                <div className="hs-journey__card-rule hs-reveal__line" style={{ '--hs-line': 2 }} />
                <div className="hs-journey__card-body hs-reveal__line" style={{ '--hs-line': 3 }}>
                  {typeof steps[i].body === 'string' ? <p>{steps[i].body}</p> : steps[i].body}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
