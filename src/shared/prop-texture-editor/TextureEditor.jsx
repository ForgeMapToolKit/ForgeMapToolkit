import { useState, useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import './TextureEditor.css';
import { DEFAULT_ADJUSTMENTS, adjHasChanges } from './adjustments';
import { electronAPI } from '../../ipc';
import PropOnMap from './PropOnMap.jsx';

const MAX_PREVIEW_PX = 512; 

async function loadPreviewUrlToCanvas(previewUrl) {
  let src = previewUrl;
  if (previewUrl.toLowerCase().endsWith('.dds')) {
    const filePath = previewUrl.replace(/^file:\/+/, '').replace(/\//g, '\\');
    // The canvas is at most MAX_PREVIEW_PX, so main decodes the mip level that size.
    const result = await electronAPI().invoke('dds-to-dataurl', { filePath, maxSize: MAX_PREVIEW_PX });
    if (!result?.success) return null;
    src = result.dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight;
      if (w > MAX_PREVIEW_PX || h > MAX_PREVIEW_PX) {
        const scale = MAX_PREVIEW_PX / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(c);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// ── Pixel helpers ─────────────────────────────────────────────────────────────
const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));

const rgbToHsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;
  if (max === min) { h = s = 0; }
  else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      default: h = ((r - g) / d + 4) / 6;
    }
  }
  return [h * 360, s * 100, l * 100];
};

const hslToRgb = (h, s, l) => {
  h /= 360; s /= 100; l /= 100;
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1/3) * 255),
    Math.round(hue2rgb(p, q, h)       * 255),
    Math.round(hue2rgb(p, q, h - 1/3) * 255),
  ];
};

function renderPreview(srcCanvas, adj) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const off = document.createElement('canvas');
  off.width = w; off.height = h;
  const ctx = off.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  const sel   = adj.selection?.enabled ? adj.selection : null;
  const selX0 = sel ? Math.round(sel.x * w)           : 0;
  const selY0 = sel ? Math.round(sel.y * h)            : 0;
  const selX1 = sel ? Math.round((sel.x + sel.w) * w)  : w;
  const selY1 = sel ? Math.round((sel.y + sel.h) * h)  : h;

  const doHueSat = adj.hue !== 0 || adj.saturation !== 100;
  const doBri    = adj.brightness !== 100;
  const doCon    = adj.contrast   !== 100;
  const doGamma  = adj.gamma !== undefined && adj.gamma !== 100;
  const doTint   = adj.tint && adj.tint.opacity > 0;
  const doSC     = adj.selectiveColor?.enabled;

  const conF = doCon ? adj.contrast / 100 : 1;
  const conO = doCon ? 128 * (1 - conF)   : 0;
  const gammaExp = doGamma ? 1 / (adj.gamma / 100) : 1;
  const gammaLUT = new Uint8Array(256);
  for (let i = 0; i < 256; i++)
    gammaLUT[i] = doGamma ? clamp(Math.round(Math.pow(i / 255, gammaExp) * 255)) : i;

  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const inSel = !sel || (px >= selX0 && px < selX1 && py >= selY0 && py < selY1);
      if (!inSel) continue;
      const i = (py * w + px) * 4;
      let r = d[i], g = d[i+1], b = d[i+2];
      if (doHueSat) {
        let [hh, s, l] = rgbToHsl(r, g, b);
        hh = ((hh + adj.hue) % 360 + 360) % 360;
        s  = clamp(s * (adj.saturation / 100), 0, 100);
        [r, g, b] = hslToRgb(hh, s, l);
      }
      if (doBri)   { const f = adj.brightness / 100; r=clamp(r*f); g=clamp(g*f); b=clamp(b*f); }
      if (doCon)   { r=clamp(r*conF+conO); g=clamp(g*conF+conO); b=clamp(b*conF+conO); }
      if (doGamma) { r=gammaLUT[r]; g=gammaLUT[g]; b=gammaLUT[b]; }
      if (doTint) {
        const a = adj.tint.opacity / 100;
        r=clamp(r*(1-a)+adj.tint.r*a); g=clamp(g*(1-a)+adj.tint.g*a); b=clamp(b*(1-a)+adj.tint.b*a);
      }
      if (doSC) {
        const sc = adj.selectiveColor;
        const [hh, s, l] = rgbToHsl(r, g, b);
        const diff = Math.abs(((hh - sc.targetHue + 180 + 360) % 360) - 180);
        if (diff <= sc.hueRange) {
          const str = 1 - diff / sc.hueRange;
          [r, g, b] = hslToRgb(
            ((hh + sc.hueShift * str) % 360 + 360) % 360,
            clamp(s + sc.satShift * str, 0, 100),
            clamp(l + sc.briShift * str * 0.5, 0, 100)
          );
        }
      }
      d[i]=r; d[i+1]=g; d[i+2]=b;
    }
  }
  ctx.putImageData(img, 0, 0);
  return off;
}

// ── Compact slider ────────────────────────────────────────────────────────────
// `accent` is only passed for the R/G/B tint channels — there the colour IS the
// channel (§7 Role 2). Every other slider rides on --tab-color.
const AccentSlider = ({ label, value, min, max, step = 1, defaultVal, onChange, unit = '', accent }) => {
  const isChanged = value !== defaultVal;
  const display = unit === '°' && value > 0 ? `+${value}°` : unit === '°' ? `${value}°` : `${value}${unit}`;
  return (
    <div className={`pte-slider${isChanged ? ' is-changed' : ''}`} style={accent ? { '--accent': accent } : undefined}>
      <span className="pte-slider-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="pte-slider-input" />
      <span className="pte-slider-value">{display}</span>
      {isChanged && (
        <button className="pte-slider-reset" title="Reset to default" onClick={() => onChange(defaultVal)}>↺</button>
      )}
    </div>
  );
};

const SectionLabel = ({ children }) => (
  <div className="pte-section-label">{children}</div>
);

// ── PropEditor ────────────────────────────────────────────────────────────────
const PropEditor = forwardRef(function PropEditor({ prop, adj, onChange, activePreviewUrl, onPassClick, onPreview }, ref) {
  // activePreviewUrl: overrides prop.previewUrl when a LOD sub-tab is active
  const resolvedPreviewUrl = activePreviewUrl ?? prop.previewUrl;
  // Session key for this specific prop's canvas history — include previewUrl so LOD tabs get separate caches
  const PROP_SESSION_KEY = `pte-prop:${prop.id ?? prop.previewUrl ?? prop.gamePath}:${resolvedPreviewUrl ?? ''}`;

  const [srcCanvas, setSrcCanvas]         = useState(null);
  const [previewCanvas, setPreviewCanvas] = useState(null);

  // Full history array — never trimmed on navigation, only on delete
  const [history, setHistory]     = useState([]); // [{ canvas, label }]
  const [activePass, setActivePass] = useState(-1); // -1 = tip (latest)
  // Sticky flag: true once any pass has been baked, cleared only when all passes deleted
  const [hasBakedPasses, setHasBakedPasses] = useState(
    () => !!(adj?._hasBakedPasses)
  );

  // Resolve which canvas is the current editing base:
  // activePass === -1  →  tip (last entry), or srcCanvas if empty
  const resolvedPassIdx = activePass === -1 ? history.length - 1 : activePass;
  const baseCanvas = resolvedPassIdx >= 0 ? history[resolvedPassIdx].canvas : srcCanvas;

  // Navigate to pass i — does NOT delete anything
  const handleSelectPass = useCallback((i) => {
    setActivePass(i);
    onChange({ ...DEFAULT_ADJUSTMENTS, _hasBakedPasses: hasBakedPasses }, false);
  }, [onChange, hasBakedPasses]);

  // Delete pass i and everything after it (they depend on it)
  const handleDeletePass = useCallback((e, i) => {
    e.stopPropagation();
    setHistory(prev => {
      const next = prev.slice(0, i);
      try {
        const existing = JSON.parse(sessionStorage.getItem(PROP_SESSION_KEY) || '{}');
        sessionStorage.setItem(PROP_SESSION_KEY, JSON.stringify({
          ...existing,
          history: next.map(e => ({ dataUrl: e.canvas.toDataURL('image/png'), label: e.label })),
        }));
      } catch {}
      return next;
    });
    setActivePass(-1);
    const stillHasPasses = i > 0;
    setHasBakedPasses(stillHasPasses);
    onChange({ ...DEFAULT_ADJUSTMENTS, _hasBakedPasses: stillHasPasses }, false);
  }, [onChange, PROP_SESSION_KEY]);

  const canvasOrigRef  = useRef(null);

  useImperativeHandle(ref, () => ({
    getBaseDataUrl: () => baseCanvas ? baseCanvas.toDataURL('image/png') : null,
    getHistory:     () => history,
  }), [baseCanvas, history]);
  const canvasAdjRef   = useRef(null);
  const canvasSelRef   = useRef(null);
  const selWrapRef     = useRef(null);
  const dragging       = useRef(false);
  const dragStart      = useRef({ x: 0, y: 0 });
  const animFrame      = useRef(null);

  const upd   = (k, v) => onChange({ ...adj, [k]: v }, false);
  const updT  = (k, v) => onChange({ ...adj, tint:{ ...adj.tint, [k]: v } }, false);


  useEffect(() => {
    if (!resolvedPreviewUrl) return;
    let cancelled = false;

    // Try restoring from sessionStorage first (survives tab switches)
    const restoreFromSession = async () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(PROP_SESSION_KEY) || '{}');
        if (saved.history?.length > 0 || saved.srcDataUrl) {
          const loadCanvas = (dataUrl) => new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
              const c = document.createElement('canvas');
              c.width = img.naturalWidth; c.height = img.naturalHeight;
              c.getContext('2d').drawImage(img, 0, 0);
              resolve(c);
            };
            img.onerror = () => resolve(null);
            img.src = dataUrl;
          });
          if (saved.srcDataUrl) {
            const c = await loadCanvas(saved.srcDataUrl);
            if (c && !cancelled) setSrcCanvas(c);
          }
          if (saved.history?.length > 0) {
            const restored = await Promise.all(
              saved.history.map(async ({ dataUrl, label, adj }) => ({
                canvas: await loadCanvas(dataUrl),
                label,
                adj: adj ?? null,
              }))
            );
            if (!cancelled) {
              setHistory(restored.filter(e => e.canvas));
              setHasBakedPasses(true);
            }
          }
          return true; // restored from session
        }
      } catch {}
      return false;
    };

    restoreFromSession().then(restored => {
      if (restored || cancelled) return;
      // Fresh load — cache src canvas in session
      loadPreviewUrlToCanvas(resolvedPreviewUrl).then(canvas => {
        if (cancelled || !canvas) return;
        setSrcCanvas(canvas);
        setHistory([]);
        try {
          const existing = JSON.parse(sessionStorage.getItem(PROP_SESSION_KEY) || '{}');
          sessionStorage.setItem(PROP_SESSION_KEY, JSON.stringify({
            ...existing,
            srcDataUrl: canvas.toDataURL('image/png'),
          }));
        } catch {}
      });
    });

    return () => { cancelled = true; };
  }, [resolvedPreviewUrl, PROP_SESSION_KEY]);

  // When Apply Changes is called, bake onto current base and push to history tip
  const handleApplyChanges = useCallback(() => {
    if (!previewCanvas) return;
    const baked = document.createElement('canvas');
    baked.width  = previewCanvas.width;
    baked.height = previewCanvas.height;
    baked.getContext('2d').drawImage(previewCanvas, 0, 0);
    const parts = [];
    if (adj.hue !== 0)               parts.push(`Hue ${adj.hue > 0 ? '+' : ''}${adj.hue}°`);
    if (adj.saturation !== 100)      parts.push(`Sat ${adj.saturation}%`);
    if (adj.brightness !== 100)      parts.push(`Bri ${adj.brightness}%`);
    if (adj.contrast !== 100)        parts.push(`Con ${adj.contrast}%`);
    if (adj.gamma !== 100)           parts.push(`Gamma ${adj.gamma}`);
    if (adj.tint?.opacity > 0)       parts.push(`Tint ${adj.tint.opacity}%`);
    if (adj.selection?.enabled)      parts.push(`Region ${(adj.selection.w*100).toFixed(0)}×${(adj.selection.h*100).toFixed(0)}%`);
    const label = parts.length > 0 ? parts.join(' · ') : 'Pass';
    // Insert after current activePass, discarding nothing — just appending at tip
    // If we're mid-history (activePass < tip), the new pass branches from here.
    // Simplest correct behaviour: trim history to current pass, then append.
    setHistory(prev => {
      const base = activePass === -1 ? prev : prev.slice(0, activePass + 1);
      const next = [...base, { canvas: baked, label, adj: { ...adj } }];
      // Persist all history canvases as data-URLs in sessionStorage
      try {
        const existing = JSON.parse(sessionStorage.getItem(PROP_SESSION_KEY) || '{}');
        sessionStorage.setItem(PROP_SESSION_KEY, JSON.stringify({
          ...existing,
          history: next.map(e => ({ dataUrl: e.canvas.toDataURL('image/png'), label: e.label, adj: e.adj })),
        }));
      } catch {}
      return next;
    });
    setActivePass(-1); // jump to new tip
    setHasBakedPasses(true);
    // Send _bakedImageDataUrl immediately so it is stored in adjMap/lodAdjMap
    // regardless of which tab is active when the user clicks Confirm.
    // This is the only moment we have the canvas in-hand.
    onChange({
      ...DEFAULT_ADJUSTMENTS,
      _hasBakedPasses: true,
      _bakedImageDataUrl: baked.toDataURL('image/png'),
    }, false);
  }, [previewCanvas, adj, onChange, activePass]);

  // Render adjusted — always from baseCanvas (which is the last baked snapshot)
  useEffect(() => {
    if (!baseCanvas) return;
    if (animFrame.current) cancelAnimationFrame(animFrame.current);
    animFrame.current = requestAnimationFrame(() => setPreviewCanvas(renderPreview(baseCanvas, adj)));
  }, [adj, baseCanvas]);

  // The adjusted texture, for the prop on the map (PropOnMap)
  useEffect(() => { onPreview?.(previewCanvas); }, [previewCanvas, onPreview]);

  // Paint split-preview original half — shows current base (original or last baked)
  useEffect(() => {
    const c = canvasOrigRef.current;
    if (!c || !baseCanvas) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(baseCanvas, 0, 0, c.width, c.height);
  }, [baseCanvas]);

  // Paint split-preview adjusted half (no selection overlay here)
  useEffect(() => {
    const c = canvasAdjRef.current;
    if (!c || !previewCanvas) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(previewCanvas, 0, 0, c.width, c.height);
  }, [previewCanvas]);

  // Paint standalone adjusted preview WITH selection overlay
  useEffect(() => {
    const c = canvasSelRef.current;
    if (!c || !previewCanvas) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(previewCanvas, 0, 0, c.width, c.height);
    if (adj.selection?.enabled) {
      const { x, y, w, h } = adj.selection;
      const cw = c.width, ch = c.height;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, cw, y * ch);
      ctx.fillRect(0, (y + h) * ch, cw, ch);
      ctx.fillRect(0, y * ch, x * cw, h * ch);
      ctx.fillRect((x + w) * cw, y * ch, cw, h * ch);
      // Canvas can't read CSS vars directly — resolve the tab accent off the element.
      ctx.strokeStyle = getComputedStyle(c).getPropertyValue('--tab-color').trim() || 'white';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x * cw + 1, y * ch + 1, w * cw - 2, h * ch - 2);
      ctx.setLineDash([]);
    }
  }, [previewCanvas, adj.selection]);

  // ── Selection drag — clamped to [0,1] but drag starts/continues outside ──
  // We attach mousemove + mouseup to document so dragging outside the element works.
  const getPosRelativeToWrap = useCallback((clientX, clientY) => {
    const rect = selWrapRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    // Do NOT clamp here — we clamp only when storing the selection rectangle
    return {
      x: (clientX - rect.left)  / rect.width,
      y: (clientY - rect.top)   / rect.height,
    };
  }, []);

  const onSelMouseDown = useCallback(e => {
    e.preventDefault();
    const pos = getPosRelativeToWrap(e.clientX, e.clientY);
    dragStart.current = pos;
    dragging.current  = true;
    // Auto-enable selection when user starts dragging
    onChange({ ...adj, selection: { enabled: true, x: clampUnit(pos.x), y: clampUnit(pos.y), w: 0, h: 0 } }, false);
  }, [adj, onChange, getPosRelativeToWrap]);

  useEffect(() => {
    const onMove = (e) => {
      if (!dragging.current) return;
      const pos = getPosRelativeToWrap(e.clientX, e.clientY);
      const x0 = dragStart.current.x, y0 = dragStart.current.y;
      const x1 = pos.x, y1 = pos.y;
      const rx = Math.min(x0, x1), ry = Math.min(y0, y1);
      const rw = Math.abs(x1 - x0), rh = Math.abs(y1 - y0);
      // Clamp rect to image bounds [0,1]
      const cx = clampUnit(rx);
      const cy = clampUnit(ry);
      const cw2 = Math.min(rw, 1 - cx);
      const ch2 = Math.min(rh, 1 - cy);
      onChange({ ...adj, selection: { ...adj.selection, x: cx, y: cy, w: cw2, h: ch2 } }, false);
    };
    const onUp = () => { dragging.current = false; };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup',   onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup',   onUp);
    };
  }, [adj, onChange, getPosRelativeToWrap]);

  const clampUnit = v => Math.max(0, Math.min(1, v));

  const hasAdj = adjHasChanges(adj) || history.length > 0;
  const chips = [];
  if (adj.hue !== 0)               chips.push(`Hue ${adj.hue > 0 ? '+' : ''}${adj.hue}°`);
  if (adj.saturation !== 100)      chips.push(`Sat ${adj.saturation}%`);
  if (adj.brightness !== 100)      chips.push(`Bri ${adj.brightness}%`);
  if (adj.contrast !== 100)        chips.push(`Con ${adj.contrast}%`);
  if (adj.gamma !== 100)           chips.push(`Gamma ${adj.gamma}`);
  if (adj.tint?.opacity > 0)       chips.push(`Tint ${adj.tint.opacity}%`);
  if (adj.selection?.enabled)      chips.push('Region');

  const origPath   = prop.gamePath || prop.resolvedPath || prop.id || '';
  const baseName   = origPath.split('/').pop().replace(/_prop\.bp$/i,'').replace(/\.bp$/i,'');
  const customName = `${baseName}_custom`;
  const albedoOut  = prop.pendingTextureOps?.[0]?.targetBpPath
    || (hasAdj ? `/env/props/${customName}/${customName}_prop.bp` : null);

  const canvasW = baseCanvas?.width  || 512;
  const canvasH = baseCanvas?.height || 512;

  return (
    <div className="pte-editor">

      {/* ── LEFT: Preview panel — scrollable ─────────────────────────────── */}
      <div className="pte-preview-panel">
        <div className="pte-preview-label">PREVIEW</div>

        {/* 1. Split preview: Original | Adjusted (no selection overlay) */}
        <div className="pte-frame">
          {!resolvedPreviewUrl ? (
            <div className="pte-preview-empty pte-frame-fill">
              <p>No preview</p>
            </div>
          ) : !srcCanvas ? (
            <div className="pte-preview-empty pte-frame-fill">
              <p>Loading…</p>
            </div>
          ) : (
            <>
              <canvas ref={canvasOrigRef} width={canvasW} height={canvasH}
                className="pte-frame-canvas pte-frame-canvas--left" />
              <canvas ref={canvasAdjRef} width={canvasW} height={canvasH}
                className="pte-frame-canvas pte-frame-canvas--right" />
              <div className="pte-frame-split" />
              <span className="pte-frame-tag pte-frame-tag--left">
                {history.length > 0 ? `PASS ${history.length}` : 'ORIGINAL'}
              </span>
              <span className="pte-frame-tag pte-frame-tag--right">ADJUSTED</span>
            </>
          )}
        </div>

        {/* 2. Standalone adjusted preview — selection drag target */}
        {srcCanvas && (
          <div className="pte-preview-block">
            <div className="pte-preview-caption">
              ADJUSTED — {adj.selection?.enabled ? 'drag to select region' : 'enable selection below to draw region'}
            </div>

            {/* Oversized drag zone so edges are easy to grab */}
            <div className="pte-sel-zone" onMouseDown={onSelMouseDown}>
              <div ref={selWrapRef} className={`pte-frame pte-frame--passive${adj.selection?.enabled ? ' is-selecting' : ''}`}>
                <canvas ref={canvasSelRef} width={canvasW} height={canvasH} className="pte-frame-canvas" />
                {adj.selection?.enabled && (
                  <span className="pte-frame-badge">selection mode</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Apply Changes button + history — shown below second preview */}
        {srcCanvas && (() => {
          const canApply = adjHasChanges(adj);
          return (
            <div className="pte-preview-block">

              {/* History entries */}
              {history.length > 0 && (
                <div className="pte-history">
                  {history.map((entry, i) => {
                    const isActive  = i === resolvedPassIdx;
                    return (
                      <div key={i}
                        className={`pte-history-row${isActive ? ' is-active' : ''}`}
                        onClick={() => handleSelectPass(i)}>
                        <span className="pte-history-num">
                          {isActive ? '▶' : '·'} PASS {i + 1}
                        </span>
                        <span className="pte-history-label">{entry.label}</span>
                        {/* Apply-to-others button */}
                        {onPassClick && entry.adj && (
                          <button className="pte-history-btn"
                            onClick={(e) => { e.stopPropagation(); onPassClick(entry.adj); }}
                            title="Apply these adjustments to other props / LODs">⇢</button>
                        )}
                        {/* × only visible on hover — deletes this pass and all after */}
                        <button className="pte-history-btn pte-history-btn--delete"
                          onClick={(e) => handleDeletePass(e, i)}
                          title={`Delete pass ${i+1} and all after`}>×</button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Apply button — the panel's one Secondary CTA (§5) */}
              <button className="pte-apply-btn" disabled={!canApply} onClick={handleApplyChanges}>
                {canApply ? '⬇ Apply Changes — bake as new base' : 'No changes to apply'}
              </button>

              {history.length > 0 && (
                <div className="pte-history-note">
                  {history.length} pass{history.length !== 1 ? 'es' : ''} baked · the left preview now shows the result of all passes
                </div>
              )}
            </div>
          );
        })()}
        <div className={`pte-prop-meta${srcCanvas ? ' pte-prop-meta--spaced' : ''}`}>
          <div className="pte-prop-meta-name">{prop.name || prop.propName || prop.id}</div>
          {origPath && (
            <div className="pte-prop-meta-path">
              {origPath.length > 52 ? '…' + origPath.slice(-49) : origPath}
            </div>
          )}
          <div className="pte-prop-meta-tags">
            {prop.biome    && <span className="pte-tag">{prop.biome}</span>}
            {prop.propType && <span className="pte-tag">{prop.propType}</span>}
            {hasAdj && <span className="pte-tag pte-tag-custom">modified</span>}
          </div>
        </div>

        {/* Output info */}
        {hasAdj && (
          <div className="pte-output-info">
            <div className="pte-output-info-title">OUTPUT OR GENERATE</div>
            <div className="pte-output-info-body">
              <div className="pte-output-row">
                <span className="pte-output-icon"></span>
                <span>Albedo PNG → processed → <code>.dds</code></span>
              </div>
              {albedoOut && (
                <div className="pte-output-row">
                  <span className="pte-output-icon"></span>
                  <span>Copied to <code title={albedoOut}>
                    {albedoOut.length > 38 ? '…' + albedoOut.slice(-35) : albedoOut}
                  </code></span>
                </div>
              )}
              <div className="pte-output-row pte-output-row-muted">
                <span className="pte-output-icon"></span>
                <span><code>.bp</code> → <code>.scd</code> also copied</span>
              </div>
            </div>
          </div>
        )}

        {hasAdj && (
          <button className="pte-reset-all-btn"
            onClick={() => onChange({ ...DEFAULT_ADJUSTMENTS, _hasBakedPasses: hasBakedPasses }, false)}>
            ↺ Reset all {chips.length} modification{chips.length !== 1 ? 's' : ''}
          </button>
        )}
      </div>

      {/* ── RIGHT: Controls ───────────────────────────────────────────────── */}
      <div className="pte-controls-panel">

        <div className="pte-controls-header">
          <span className="pte-controls-title">ADJUSTMENTS</span>
          <div className="pte-controls-actions">
            <button className="pte-reset-btn" disabled={!hasAdj}
              onClick={() => onChange({ ...DEFAULT_ADJUSTMENTS, _hasBakedPasses: hasBakedPasses }, false)}>
              Reset
            </button>
          </div>
        </div>

        {/* Basic */}
        <div className="pte-slider-stack">
          <AccentSlider label="Hue Rotation" value={adj.hue}        min={-180} max={180} defaultVal={0}   onChange={v=>upd('hue',v)}        unit="°" />
          <AccentSlider label="Saturation"   value={adj.saturation} min={0}    max={200} defaultVal={100} onChange={v=>upd('saturation',v)} unit="%" />
          <AccentSlider label="Brightness"   value={adj.brightness} min={0}    max={200} defaultVal={100} onChange={v=>upd('brightness',v)} unit="%" />
          <AccentSlider label="Contrast"     value={adj.contrast}   min={0}    max={200} defaultVal={100} onChange={v=>upd('contrast',v)}   unit="%" />
          <AccentSlider label="Gamma"        value={adj.gamma}      min={10}   max={300} defaultVal={100} onChange={v=>upd('gamma',v)} />
        </div>

        {/* Chips */}
        <div className="pte-adj-summary">
          {chips.length > 0
            ? <div className="pte-adj-chips">{chips.map(c => <span key={c} className="pte-adj-chip">{c}</span>)}</div>
            : <span className="pte-adj-none">No adjustments applied</span>}
        </div>

        {/* Tint */}
        <div>
          <SectionLabel>Tint (Color Overlay)</SectionLabel>
          <AccentSlider label="Opacity" value={adj.tint.opacity} min={0} max={100} defaultVal={0} onChange={v=>updT('opacity',v)} unit="%" />
          {adj.tint.opacity > 0 && (
            <>
              {/* Swatch and presets carry the tint itself — data colour (§7 Role 2). */}
              <div className="pte-tint-row" style={{ '--tint': `rgb(${adj.tint.r},${adj.tint.g},${adj.tint.b})` }}>
                <div className="pte-tint-swatch" />
                <div className="pte-tint-channels">
                  <AccentSlider label="R" value={adj.tint.r} min={0} max={255} defaultVal={255} onChange={v=>updT('r',v)} />
                  <AccentSlider label="G" value={adj.tint.g} min={0} max={255} defaultVal={128} onChange={v=>updT('g',v)} />
                  <AccentSlider label="B" value={adj.tint.b} min={0} max={255} defaultVal={0}   onChange={v=>updT('b',v)} />
                </div>
              </div>
              {/* Quick picks: square swatches, the name on hover; the one in use
                  is ringed in the tab colour. */}
              <div className="pte-tint-presets" role="group" aria-label="Tint presets">
                {[['Red',255,60,60],['Orange',255,140,0],['Yellow',255,220,0],
                  ['Green',60,200,60],['Teal',0,180,160],['Blue',60,120,255],
                  ['Purple',160,60,255],['Pink',255,80,160],['White',255,255,255],
                ].map(([n,r,g,b]) => (
                  <button key={n} type="button" title={n} aria-label={n}
                    className={`pte-tint-preset${adj.tint.r === r && adj.tint.g === g && adj.tint.b === b ? ' is-active' : ''}`}
                    style={{ '--tint': `rgb(${r},${g},${b})` }}
                    onClick={() => onChange({ ...adj, tint:{ ...adj.tint, r, g, b } }, false)} />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Restrict to Region */}
        <div>
          <SectionLabel>Restrict to Region</SectionLabel>
          {adj.selection.enabled && (
            <div className="pte-sel-coords">
              <span>X {(adj.selection.x*100).toFixed(0)}%</span>
              <span>Y {(adj.selection.y*100).toFixed(0)}%</span>
              <span>W {(adj.selection.w*100).toFixed(0)}%</span>
              <span>H {(adj.selection.h*100).toFixed(0)}%</span>
            </div>
          )}
          <div className="pte-sel-actions">
            <button className="ctrl-btn-add"
              onClick={() => onChange({ ...adj, selection:{ enabled:true, x:0, y:0, w:1, h:1 } }, false)}>Select All</button>
            <button className="ctrl-btn-add"
              onClick={() => onChange({ ...adj, selection:{ enabled:true, x:0.25, y:0.25, w:0.5, h:0.5 } }, false)}>Center 50%</button>
            <button className="ctrl-btn-meta"
              onClick={() => onChange({ ...adj, selection:{ ...DEFAULT_ADJUSTMENTS.selection, enabled:false } }, false)}>Reset</button>
          </div>
        </div>

      </div>
    </div>
  );
});
PropEditor.displayName = 'PropEditor';

// ── Main ──────────────────────────────────────────────────────────────────────
export default function PropTextureEditor({ selectedProps, onConfirm, onBack, onClose, mapName = '', mapsFolder = '' }) {
  // The prop on the map: off until asked for, since it loads the whole map.
  const [onMap, setOnMap] = useState(false);
  // LOD0's adjusted texture, with the prop tab it belongs to: a LOD tab or
  // another prop never puts its texture on this prop.
  const [live, setLive] = useState(null);
  const total = selectedProps?.length ?? 0;

  // Session key scoped to the set of selected prop IDs — survives tab switches
  const SESSION_KEY = `pte:${selectedProps?.map(p => p.id ?? p.gamePath).join('|')}`;

  const [adjMap, setAdjMapRaw] = useState(() => {
    // Try restoring from sessionStorage first
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || '{}');
      if (saved.adjMap && Object.keys(saved.adjMap).length > 0) return saved.adjMap;
    } catch {}
    // Fall back to props' stored adjustments
    const map = {};
    selectedProps?.forEach((p, i) => {
      const ex = p.textureAdjustments;
      map[i] = {
        ...DEFAULT_ADJUSTMENTS, ...(ex ?? {}),
        tint:           { ...DEFAULT_ADJUSTMENTS.tint,           ...(ex?.tint           ?? {}) },
        selectiveColor: { ...DEFAULT_ADJUSTMENTS.selectiveColor, ...(ex?.selectiveColor  ?? {}) },
        selection:      { ...DEFAULT_ADJUSTMENTS.selection,      ...(ex?.selection       ?? {}) },
      };
    });
    return map;
  });

  // Wrap setAdjMap so every change is immediately saved to sessionStorage
  const setAdjMap = useCallback((updater) => {
    setAdjMapRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      try {
        const existing = JSON.parse(sessionStorage.getItem(SESSION_KEY) || '{}');
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...existing, adjMap: next }));
      } catch {}
      return next;
    });
  }, [SESSION_KEY]);

  const clearSession = useCallback(() => {
    try { sessionStorage.removeItem(SESSION_KEY); } catch {}
  }, [SESSION_KEY]);

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || '{}');
      return saved.activeTab ?? 0;
    } catch { return 0; }
  });

  // Persist activeTab too — and snapshot the current tab's baked canvas DataURL + history
  // before switching, since PropEditor unmounts (key={activeTab}) and its canvas is lost.
  const handleSetActiveTab = useCallback((i) => {
    const bakedDataUrl = editorRef.current?.getBaseDataUrl() ?? null;
    const history      = editorRef.current?.getHistory()     ?? null;
    if (bakedDataUrl || history) {
      if (activeLodKey === null) {
        // LOD0 active — snapshot into adjMap
        setAdjMap(prev => {
          const cur = prev[activeTab];
          if (!cur?._hasBakedPasses) return prev;
          const updated = { ...cur };
          if (bakedDataUrl && cur._bakedImageDataUrl !== bakedDataUrl)
            updated._bakedImageDataUrl = bakedDataUrl;
          if (history) {
            const passes = history.map(e => e.adj).filter(Boolean);
            if (passes.length) updated._bakedPasses = passes;
          }
          if (updated === cur) return prev;
          return { ...prev, [activeTab]: updated };
        });
      } else {
        // LOD sub-tab active — snapshot into lodAdjMap
        setLodAdjMap(prev => {
          const cur = prev[activeTab]?.[activeLodKey];
          if (!cur?._hasBakedPasses) return prev;
          const updated = { ...cur };
          if (bakedDataUrl && cur._bakedImageDataUrl !== bakedDataUrl)
            updated._bakedImageDataUrl = bakedDataUrl;
          if (history) {
            const passes = history.map(e => e.adj).filter(Boolean);
            if (passes.length) updated._bakedPasses = passes;
          }
          return { ...prev, [activeTab]: { ...prev[activeTab], [activeLodKey]: updated } };
        });
      }
    }
    setActiveTab(i);
    setActiveLodKey(null); // reset LOD sub-tab on prop tab switch
    try {
      const existing = JSON.parse(sessionStorage.getItem(SESSION_KEY) || '{}');
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...existing, activeTab: i }));
    } catch {}
  }, [SESSION_KEY, activeTab]);

  // ── LOD sub-tab state ────────────────────────────────────────────────────
  // activeLodKey: null = LOD0 (main), '2' = LOD2, '3' = LOD3, etc.
  const [activeLodKey, setActiveLodKey] = useState(null);
  // Stable, so PropEditor's effect runs once per new canvas, not per render.
  const onLodZeroPreview = useCallback((canvas) => {
    setLive((prev) => (prev?.tab === activeTab && prev.canvas === canvas ? prev : { tab: activeTab, canvas }));
  }, [activeTab]);

  // ── Pass-to-others overlay ───────────────────────────────────────────────
  // passOverlay: null = closed, { adj } = open with source adj (selection stripped)
  const [passOverlay, setPassOverlay] = useState(null);
  // passTargets: Set of strings "propIndex:lodKey" ('propIndex:lod0' for main)
  const [passTargets, setPassTargets] = useState(new Set());
  // per-key remount counters — only the affected key gets bumped, others stay mounted
  const [remountCounters, setRemountCounters] = useState({});

  // lodAdjMap[propIndex][lodKey] = adj  — separate adjustments per LOD per prop
  const [lodAdjMap, setLodAdjMap] = useState(() => {
    const map = {};
    selectedProps?.forEach((p, i) => {
      map[i] = {};
      if (p.lodPreviewUrls) {
        Object.keys(p.lodPreviewUrls).forEach(lodKey => {
          const ex = p.lodTextureAdjustments?.[lodKey];
          map[i][lodKey] = {
            ...DEFAULT_ADJUSTMENTS, ...(ex ?? {}),
            tint:           { ...DEFAULT_ADJUSTMENTS.tint,           ...(ex?.tint           ?? {}) },
            selectiveColor: { ...DEFAULT_ADJUSTMENTS.selectiveColor, ...(ex?.selectiveColor  ?? {}) },
            selection:      { ...DEFAULT_ADJUSTMENTS.selection,      ...(ex?.selection       ?? {}) },
          };
        });
      }
    });
    return map;
  });

  const activeProp = selectedProps[activeTab];
  const lodKeys = activeProp?.lodPreviewUrls ? Object.keys(activeProp.lodPreviewUrls).sort() : [];
  const hasLods = lodKeys.length > 0;

  // Current effective adj and previewUrl for the active LOD sub-tab
  const effectiveAdj = activeLodKey !== null
    ? (lodAdjMap[activeTab]?.[activeLodKey] ?? DEFAULT_ADJUSTMENTS)
    : (adjMap[activeTab] ?? DEFAULT_ADJUSTMENTS);

  const effectivePreviewUrl = activeLodKey !== null
    ? activeProp?.lodPreviewUrls?.[activeLodKey]
    : null; // null = use prop.previewUrl (LOD0)

  const editorRef = useRef(null);
  if (!total) { onBack(); return null; }

  const handleChange = (adj) => {
    setAdjMap(prev => ({ ...prev, [activeTab]: adj }));
  };

  const handleLodChange = (adj) => {
    if (activeLodKey === null) {
      handleChange(adj);
    } else {
      setLodAdjMap(prev => ({
        ...prev,
        [activeTab]: { ...prev[activeTab], [activeLodKey]: adj },
      }));
    }
  };

  // Strip selection from a pass adj before copying to other targets
  const stripSelection = (adj) => ({
    ...adj,
    selection: { ...DEFAULT_ADJUSTMENTS.selection, enabled: false },
    _bakedImageDataUrl: undefined,
    _bakedPasses:       undefined,
    _hasBakedPasses:    undefined,
  });

  const handlePassClick = (passAdj) => {
    setPassTargets(new Set());
    setPassOverlay({ adj: passAdj });
  };

  const handlePassOverlayConfirm = async () => {
    if (!passOverlay || passTargets.size === 0) { setPassOverlay(null); return; }
    const cleanAdj = stripSelection(passOverlay.adj);

    // Helper: load a dataUrl string into a canvas element
    const loadCanvas = (dataUrl) => new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });

    // Helper: build PROP_SESSION_KEY the same way PropEditor does
    const makeSessionKey = (prop, resolvedPreviewUrl) =>
      `pte-prop:${prop.id ?? prop.previewUrl ?? prop.gamePath}:${resolvedPreviewUrl ?? ''}`;

    for (const key of passTargets) {
      const [idxStr, lodKey] = key.split(':');
      const idx = parseInt(idxStr, 10);
      const prop = selectedProps[idx];
      if (!prop) continue;

      const isLod0 = lodKey === 'lod0';
      const resolvedPreviewUrl = isLod0
        ? (prop.previewUrl ?? null)
        : (prop.lodPreviewUrls?.[lodKey] ?? null);
      const sessionKey = makeSessionKey(prop, resolvedPreviewUrl);

      // Read existing session for this prop/lod
      let saved = {};
      try { saved = JSON.parse(sessionStorage.getItem(sessionKey) || '{}'); } catch {}

      // Determine current base canvas (last baked frame, or src, or from adjMap)
      let baseDataUrl = null;
      if (saved.history?.length > 0) {
        baseDataUrl = saved.history[saved.history.length - 1].dataUrl;
      } else if (saved.srcDataUrl) {
        baseDataUrl = saved.srcDataUrl;
      } else {
        // Check if adjMap/lodAdjMap already has a baked image from a previous Apply Changes
        const existingAdj = isLod0
          ? (adjMap[idx] ?? null)
          : (lodAdjMap[idx]?.[lodKey] ?? null);
        if (existingAdj?._bakedImageDataUrl) {
          baseDataUrl = existingAdj._bakedImageDataUrl;
        } else if (resolvedPreviewUrl) {
          // Last resort — load fresh from previewUrl (works for file:// and https://)
          const freshCanvas = await loadPreviewUrlToCanvas(resolvedPreviewUrl);
          if (freshCanvas) baseDataUrl = freshCanvas.toDataURL('image/png');
        }
      }
      if (!baseDataUrl) continue;

      const baseCanvas = await loadCanvas(baseDataUrl);
      if (!baseCanvas) continue;

      // Bake cleanAdj onto baseCanvas
      const bakedCanvas = renderPreview(baseCanvas, cleanAdj);
      const bakedDataUrl = bakedCanvas.toDataURL('image/png');

      // Build label for the new pass
      const parts = [
        cleanAdj.hue !== 0          && `Hue ${cleanAdj.hue > 0 ? '+' : ''}${cleanAdj.hue}°`,
        cleanAdj.saturation !== 100 && `Sat ${cleanAdj.saturation}%`,
        cleanAdj.brightness !== 100 && `Bri ${cleanAdj.brightness}%`,
        cleanAdj.contrast !== 100   && `Con ${cleanAdj.contrast}%`,
        cleanAdj.gamma !== 100      && `Gamma ${cleanAdj.gamma}`,
        cleanAdj.tint?.opacity > 0  && `Tint ${cleanAdj.tint.opacity}%`,
      ].filter(Boolean);
      const label = parts.join(' · ') || 'Pass';

      const newHistoryEntry = { dataUrl: bakedDataUrl, label, adj: cleanAdj };
      const updatedHistory = [...(saved.history ?? []), newHistoryEntry];

      // Write back to sessionStorage — always include srcDataUrl so the editor
      // has a valid base when it mounts for the first time after this inject.
      try {
        sessionStorage.setItem(sessionKey, JSON.stringify({
          ...saved,
          srcDataUrl: saved.srcDataUrl ?? baseDataUrl, // keep original src if already present
          history: updatedHistory,
        }));
      } catch {}

      // Update adjMap / lodAdjMap so the stored adj reflects _hasBakedPasses
      const newAdj = {
        ...DEFAULT_ADJUSTMENTS,
        _hasBakedPasses: true,
        _bakedImageDataUrl: bakedDataUrl,
        _bakedPasses: updatedHistory.map(e => e.adj).filter(Boolean),
      };
      if (isLod0) {
        setAdjMap(prev => ({ ...prev, [idx]: newAdj }));
      } else {
        setLodAdjMap(prev => ({
          ...prev,
          [idx]: { ...(prev[idx] ?? {}), [lodKey]: newAdj },
        }));
      }
    }

    setPassOverlay(null);

    // Only force-remount the currently visible PropEditor — it's already mounted and
    // won't re-read sessionStorage on its own. All other tabs will pick up their updated
    // sessionStorage naturally the next time they're switched to (they're unmounted).
    const activeKey = `${activeTab}:${activeLodKey ?? 'lod0'}`;
    if (passTargets.has(activeKey)) {
      setRemountCounters(prev => ({ ...prev, [activeKey]: (prev[activeKey] ?? 0) + 1 }));
    }
  };

  const handleConfirm = () => {
    // _bakedImageDataUrl is already stored in adjMap/lodAdjMap at the moment
    // of each "Apply Changes" bake — no canvas snapshot needed here.
    clearSession();
    onConfirm(selectedProps.map((prop, i) => ({
      ...prop,
      textureAdjustments:    adjMap[i] ?? DEFAULT_ADJUSTMENTS,
      lodTextureAdjustments: Object.keys(lodAdjMap[i] ?? {}).length > 0
        ? lodAdjMap[i]
        : undefined,
    })));
  };

  const editedCount = Object.values(adjMap).filter(adjHasChanges).length;

  return (
    <>
      <div className="pte-backdrop" onClick={() => { clearSession(); onBack(); }} />
      {/* data-suite-overlay retracts the app footer: the tab root's opacity animation makes it a
          stacking context, so z-index alone cannot lift this window above the footer bar */}
      <div className="pte-window" data-suite-overlay onClick={e => e.stopPropagation()}>
        <div className="pte-accent-line" />

        <div className="pte-header">
          <div className="pte-header-left">
            <div>
              <div className="pte-header-title">Texture Adjustments</div>
              <div className="pte-header-sub">
                {total} prop{total !== 1 ? 's' : ''} selected
                {editedCount > 0 && <span className="pte-modified-badge">{editedCount} modified</span>}
              </div>
            </div>
          </div>
          <div className="pte-header-right">
            <button type="button" className="ctrl-btn-library" aria-pressed={onMap}
              title="See the adjusted prop on the map's ground, drawn with the game's shaders"
              onClick={() => setOnMap((v) => !v)}>{onMap ? 'Hide the map' : 'On the map'}</button>
            <button className="ctrl-btn-close" title="Close" onClick={() => { clearSession(); onClose(); }}>×</button>
          </div>
        </div>


        <div className="pte-body">
          <div className="pte-tabs-bar">
            <div className="pte-tabs-scroll">
              {selectedProps.map((prop, i) => {
                const isActive = i === activeTab;
                const hasAdj   = adjHasChanges(adjMap[i]);
                return (
                  <button key={prop.id ?? i}
                    className={`pte-tab${isActive ? ' active' : ''}${hasAdj ? ' modified' : ''}`}
                    onClick={() => handleSetActiveTab(i)}>
                    {prop.previewUrl
                      ? <img src={prop.previewUrl} alt="" className="pte-tab-thumb" />
                      : <span className="pte-tab-thumb pte-tab-fallback"></span>}
                    <span className="pte-tab-name">
                      {prop.name || prop.propName || prop.id || `Prop ${i+1}`}
                    </span>
                    {hasAdj && <span className="pte-tab-dot" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pte-stage">
            {/* ── LOD Sub-Tabs (only when this prop has LOD textures) ─── */}
            {hasLods && (
              <div className="pte-lod-bar">
                <span className="pte-lod-eyebrow">LOD</span>
                {/* LOD0 tab */}
                {[null, ...lodKeys].map(key => {
                  const isActive = key === activeLodKey;
                  const label    = key === null ? 'LOD0 (main)' : `LOD${key}`;
                  const thisAdj  = key === null
                    ? (adjMap[activeTab] ?? DEFAULT_ADJUSTMENTS)
                    : (lodAdjMap[activeTab]?.[key] ?? DEFAULT_ADJUSTMENTS);
                  const hasChange = adjHasChanges(thisAdj);
                  return (
                    <button key={key ?? 'lod0'}
                      className={`pte-lod-tab${isActive ? ' active' : ''}`}
                      onClick={() => {
                        // Snapshot current canvas before switching LOD sub-tab
                        const dataUrl = editorRef.current?.getBaseDataUrl() ?? null;
                        const hist    = editorRef.current?.getHistory()     ?? null;
                        if (dataUrl || hist) {
                          if (activeLodKey === null) {
                            setAdjMap(prev => {
                              const cur = prev[activeTab];
                              if (!cur?._hasBakedPasses) return prev;
                              const upd = { ...cur };
                              if (dataUrl && cur._bakedImageDataUrl !== dataUrl) upd._bakedImageDataUrl = dataUrl;
                              if (hist) { const p = hist.map(e => e.adj).filter(Boolean); if (p.length) upd._bakedPasses = p; }
                              return { ...prev, [activeTab]: upd };
                            });
                          } else {
                            setLodAdjMap(prev => {
                              const cur = prev[activeTab]?.[activeLodKey];
                              if (!cur?._hasBakedPasses) return prev;
                              const upd = { ...cur };
                              if (dataUrl && cur._bakedImageDataUrl !== dataUrl) upd._bakedImageDataUrl = dataUrl;
                              if (hist) { const p = hist.map(e => e.adj).filter(Boolean); if (p.length) upd._bakedPasses = p; }
                              return { ...prev, [activeTab]: { ...prev[activeTab], [activeLodKey]: upd } };
                            });
                          }
                        }
                        setActiveLodKey(key);
                      }}>
                      {label}
                      {hasChange && <span className="pte-lod-dot" />}
                    </button>
                  );
                })}
                {/* "Copy LOD0 → this LOD" button when on a non-LOD0 tab */}
                {activeLodKey !== null && (
                  <button className="ctrl-btn-meta pte-lod-copy"
                    title="Copy current LOD0 adjustments to this LOD as starting point"
                    onClick={() => {
                      const lod0adj = adjMap[activeTab] ?? DEFAULT_ADJUSTMENTS;
                      setLodAdjMap(prev => ({
                        ...prev,
                        [activeTab]: { ...prev[activeTab], [activeLodKey]: { ...lod0adj } },
                      }));
                    }}>
                    ← Copy from LOD0
                  </button>
                )}
              </div>
            )}

            <div className="pte-stage-editor">
            <PropEditor
              ref={editorRef}
              key={`${activeTab}:${activeLodKey ?? 'lod0'}:${remountCounters[`${activeTab}:${activeLodKey ?? 'lod0'}`] ?? 0}`}
              prop={selectedProps[activeTab]}
              adj={effectiveAdj}
              onChange={handleLodChange}
              totalProps={total}
              activePreviewUrl={effectivePreviewUrl}
              onPassClick={handlePassClick}
              onPreview={activeLodKey === null ? onLodZeroPreview : undefined}
            />
            {onMap && (
              <PropOnMap
                mapName={mapName}
                mapsFolder={mapsFolder}
                blueprint={selectedProps[activeTab]?.gamePath || ''}
                canvas={live?.tab === activeTab ? live.canvas : null}
                lodNote={activeLodKey === null ? null : `LOD${activeLodKey} is the far texture; the map shows LOD0, the one the prop wears up close, as last adjusted.`}
              />
            )}
            </div>
          </div>
        </div>

        {/* ── Pass-to-others overlay — Luxury Modal ───────────────────────── */}
        {passOverlay && (() => {
          const srcAdj = passOverlay.adj;
          const passChips = [
            srcAdj.hue !== 0           && `Hue ${srcAdj.hue > 0 ? '+' : ''}${srcAdj.hue}°`,
            srcAdj.saturation !== 100  && `Sat ${srcAdj.saturation}%`,
            srcAdj.brightness !== 100  && `Bri ${srcAdj.brightness}%`,
            srcAdj.contrast !== 100    && `Con ${srcAdj.contrast}%`,
            srcAdj.gamma !== 100       && `Gamma ${srcAdj.gamma}`,
            srcAdj.tint?.opacity > 0   && `Tint ${srcAdj.tint.opacity}%`,
          ].filter(Boolean);

          const toggleTarget = (key) => setPassTargets(prev => {
            const next = new Set(prev);
            next.has(key) ? next.delete(key) : next.add(key);
            return next;
          });

          const allKeys = [];
          selectedProps.forEach((p, i) => {
            allKeys.push(`${i}:lod0`);
            if (p.lodPreviewUrls) {
              Object.keys(p.lodPreviewUrls).sort().forEach(k => allKeys.push(`${i}:${k}`));
            }
          });
          const allSelected = allKeys.length > 0 && allKeys.every(k => passTargets.has(k));

          return (
            <div className="pte-pass-backdrop"
              onClick={(e) => { if (e.target === e.currentTarget) setPassOverlay(null); }}
            >
              {/* Modal shell */}
              <div className="pte-pass-modal">

                {/* Header */}
                <div className="pte-pass-head">
                  <div className="pte-pass-head-text">
                    <h2 className="pte-pass-title">Apply pass to…</h2>
                    {/* Pass descriptor chips */}
                    <div className="pte-adj-chips">
                      {passChips.length > 0 ? passChips.map(chip => (
                        <span key={chip} className="pte-adj-chip">{chip}</span>
                      )) : (
                        <span className="pte-adj-none">No adjustments</span>
                      )}
                    </div>
                  </div>
                  <button className="ctrl-btn-close" title="Close" onClick={() => setPassOverlay(null)}>✕</button>
                </div>

                {/* Select-all row */}
                <div className="pte-pass-selectall"
                  onClick={() => setPassTargets(allSelected ? new Set() : new Set(allKeys))}
                >
                  <span className={`pte-pass-check${allSelected ? ' is-checked' : ''}`}>{allSelected && '✓'}</span>
                  <span className={`pte-pass-selectall-label${allSelected ? ' is-checked' : ''}`}>Select all</span>
                  <span className="pte-pass-count">{passTargets.size} / {allKeys.length}</span>
                </div>

                {/* Prop × LOD list — scrollable body */}
                <div className="pte-pass-list">
                  {selectedProps.map((p, i) => {
                    const propLodKeys = p.lodPreviewUrls ? Object.keys(p.lodPreviewUrls).sort() : [];
                    const propName = p.customName?.trim() || p.originalProp?.name || p.gamePath?.split('/').pop() || `Prop ${i+1}`;
                    const anyCheckedInProp = ['lod0', ...propLodKeys].some(lk => passTargets.has(`${i}:${lk}`));
                    return (
                      <div key={i}>
                        {/* Prop label */}
                        <div className={`pte-pass-prop${anyCheckedInProp ? ' is-checked' : ''}`}>{propName}</div>
                        {/* LOD chips */}
                        <div className="pte-pass-lods">
                          {['lod0', ...propLodKeys].map(lk => {
                            const key = `${i}:${lk}`;
                            const checked = passTargets.has(key);
                            const chipLabel = lk === 'lod0' ? 'LOD0 — main' : `LOD${lk}`;
                            return (
                              <div key={lk} className={`pte-pass-chip${checked ? ' is-checked' : ''}`}
                                onClick={() => toggleTarget(key)}>
                                <span className={`pte-pass-check pte-pass-check--sm${checked ? ' is-checked' : ''}`}>{checked && '✓'}</span>
                                <span className="pte-pass-chip-label">{chipLabel}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer */}
                <div className="pte-pass-footer">
                  <button className="pte-footer-cancel" onClick={() => setPassOverlay(null)}>Cancel</button>
                  <button className="pte-pass-confirm"
                    disabled={passTargets.size === 0}
                    onClick={handlePassOverlayConfirm}>
                    Apply to {passTargets.size} target{passTargets.size !== 1 ? 's' : ''}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        <div className="pte-footer">
          <div className="pte-footer-left">
            <button className="pte-footer-back" onClick={() => { clearSession(); onBack(); }}>← Back to Library</button>
          </div>
          <div className="pte-footer-right">
            <button className="pte-footer-cancel" onClick={() => { clearSession(); onBack(); }}>Cancel</button>
            <button className="pte-footer-confirm" onClick={handleConfirm}>
              Apply to Selection
              {editedCount > 0 && <span className="pte-footer-badge">{editedCount}</span>}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
