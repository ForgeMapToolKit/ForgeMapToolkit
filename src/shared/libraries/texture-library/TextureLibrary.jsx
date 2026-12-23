import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { electronAPI } from '../../../ipc';
import '../library-toolbar.css';
import './TextureLibrary.css';

/**
 * TextureLibrary: every ground texture the game ships
 * (env/<family>/layers/*_albedo.dds), by family, as pictures. The layer
 * browser of the Biome Changer: a click on a layer's target opens it, a click
 * on a texture gives the layer that albedo (and its normal, when the game has
 * one). Same window as the other libraries: families on the left, a search
 * row and the grid on the right.
 *
 *   textures  [{ albedo, normal, family, name }] from the texture library cache
 *   current   the albedo the layer has now, marked in the grid
 */

// Thumbnails stay for the session: reopening the browser draws at once.
const thumbCache = new Map();

const familyLabel = (f) => f.replace(/(\D)(\d+)$/, '$1 $2').replace(/\b\w/g, (c) => c.toUpperCase());

function Thumb({ data }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !data?.rgba) return;
    const ctx = cv.getContext('2d');
    const off = document.createElement('canvas');
    off.width = data.w; off.height = data.h;
    off.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.rgba), data.w, data.h), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, cv.width, cv.height);
  }, [data]);
  if (data === null) return <span className="tl-thumb tl-thumb--none">no picture</span>;
  if (!data) return <span className="tl-thumb tl-thumb--none" />;
  return <canvas ref={ref} width={96} height={96} className="tl-thumb" />;
}

export default function TextureLibrary({ textures = [], current = '', title = 'Ground Textures', mapFolderPath = '', onPick, onClear, onClose }) {
  const families = useMemo(() => {
    const by = new Map();
    for (const t of textures) by.set(t.family, (by.get(t.family) || 0) + 1);
    return [...by.entries()].map(([id, count]) => ({ id, count }));
  }, [textures]);
  const currentFamily = useMemo(
    () => textures.find((t) => t.albedo.toLowerCase() === String(current).toLowerCase())?.family || null, [textures, current],
  );
  const [family, setFamily] = useState(currentFamily || families[0]?.id || null);
  const [query, setQuery] = useState('');
  const [, setTick] = useState(0);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) return textures.filter((t) => `${t.family} ${t.name}`.toLowerCase().includes(q));
    return textures.filter((t) => t.family === family);
  }, [textures, family, query]);

  // Load the pictures of what is shown, a dozen per call, into the cache.
  useEffect(() => {
    let alive = true;
    const want = shown.map((t) => t.albedo).filter((p) => !thumbCache.has(p));
    (async () => {
      for (let i = 0; i < want.length && alive; i += 12) {
        const part = want.slice(i, i + 12);
        try {
          const r = await electronAPI().invoke('resolve-stratum-albedos', { texturePaths: part, mapFolderPath });
          part.forEach((p, k) => thumbCache.set(p, r?.success ? (r.thumbs[k] || null) : null));
        } catch { part.forEach((p) => thumbCache.set(p, null)); }
        if (alive) setTick((n) => n + 1);
      }
    })();
    return () => { alive = false; };
  }, [shown, mapFolderPath]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isCurrent = (t) => t.albedo.toLowerCase() === String(current).toLowerCase();

  // A section is its own stacking context, so the window goes to the app root
  // (above every tab rail, and the footer retracts for it) and takes the
  // opening tab's colours along.
  const anchor = useRef(null);
  const [host, setHost] = useState(null);
  useLayoutEffect(() => {
    const el = anchor.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    setHost({
      node: el.closest('.forgemaptoolkit') || document.body,
      vars: { '--tab-color': cs.getPropertyValue('--tab-color'), '--tab-glow': cs.getPropertyValue('--tab-glow'), '--tab-glow-strong': cs.getPropertyValue('--tab-glow-strong') },
    });
  }, []);

  const win = host && (
    <>
      <div className="tl-backdrop" onClick={onClose} />
      <div className="tl-window" data-suite-overlay style={host.vars}>
        <div className="tl-sidebar">
          <div className="tl-sidebar-title">Ground Textures</div>
          <div className="tl-family-list">
            {families.map((f) => (
              <button key={f.id} type="button"
                className={`tl-family${!query && family === f.id ? ' active' : ''}`}
                onClick={() => { setFamily(f.id); setQuery(''); }}>
                <span>{familyLabel(f.id)}</span>
                <span className="tl-family-count">{f.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="tl-main">
          <div className="tl-header">
            <span className="tl-header-name">{title}</span>
            <button type="button" className="ctrl-btn-close" onClick={onClose} aria-label="Close">✕</button>
          </div>
          <div className="tl-toolbar">
            <div className="lib-search-row">
              <div className="lib-search-wrap">
                <span className="lib-search-icon">⌕</span>
                <input className="lib-search" type="text" placeholder="Search every family…"
                  value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
                {query && <button type="button" className="lib-search-clear" onClick={() => setQuery('')}>✕</button>}
              </div>
            </div>
          </div>

          <div className="tl-content">
            {textures.length === 0 ? (
              <div className="tl-empty">No ground textures found. Set the Forged Alliance folder in Settings.</div>
            ) : shown.length === 0 ? (
              <div className="tl-empty">Nothing matches “{query}”.</div>
            ) : (
              <div className="tl-grid">
                {shown.map((t) => (
                  <button key={t.albedo} type="button" className={`tl-card${isCurrent(t) ? ' active' : ''}`}
                    title={t.albedo} onClick={() => { onPick(t); onClose(); }}>
                    <Thumb data={thumbCache.get(t.albedo)} />
                    <span className="tl-card-name">{t.name}</span>
                    {query && <span className="tl-card-family">{familyLabel(t.family)}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="tl-footer">
            <span className="tl-footer-count">{shown.length} of {textures.length} textures</span>
            {onClear && <button type="button" className="ctrl-btn-meta" onClick={() => { onClear(); onClose(); }}>Back to the preset&apos;s texture</button>}
            <button type="button" className="ctrl-btn-meta" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </>
  );
  return <><span ref={anchor} hidden />{win && createPortal(win, host.node)}</>;
}
