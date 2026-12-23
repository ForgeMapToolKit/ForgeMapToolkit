import { useEffect, useRef, useState } from 'react';
import { Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { renderComposite, renderLayer } from './renderPreview.js';
import Water3D, { Water3DControls } from './Water3D.jsx';

const VIEW_TABS = [
  { id: 'composite', label: 'Composite' },
  { id: 'shaded',    label: 'Layer' },
  { id: 'normal',    label: 'Normal' },
  { id: 'foam',      label: 'Foam α' },
  { id: 'water3d',   label: '3D' },
];

const PATCHES = [60, 120, 250, 500, 1000];

/**
 * The preview is the arbiter for every parameter in this tab, so it renders the
 * composite the way the shader does — four layers summed, then normalised —
 * rather than showing one texture at a time. A layer on its own looks fine long
 * after the four of them together have stopped looking like water.
 */
export default function TilePreview({ layers, threshold, busy, progress, water3d }) {
  const canvasRef = useRef(null);
  const [view, setView]   = useState('composite');
  const [patch, setPatch] = useState(250);
  const [slot, setSlot]   = useState(0);
  const [foamOn, setFoamOn] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [depth, setDepth] = useState(0.3);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layers?.length || view === 'water3d') return;

    const size = 512;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = view === 'composite'
      ? renderComposite(layers, { size, patchMetres: patch, threshold, showFoam: foamOn })
      : renderLayer(layers[Math.min(slot, layers.length - 1)], { size, tiles: 2, channel: view });

    ctx.putImageData(img, 0, 0);
  }, [layers, view, patch, slot, threshold, foamOn]);


  return (
    <div className="wn-preview">
      <div className="wn-preview-bar">
        {VIEW_TABS.map(t => (
          <button
            key={t.id}
            className={`wn-chip${view === t.id ? ' is-on' : ''}`}
            onClick={() => setView(t.id)}
          >{t.label}</button>
        ))}

        <span className="wn-preview-spacer" />

        {view === 'water3d' ? (
          <Water3DControls depth={depth} setDepth={setDepth} speed={speed} setSpeed={setSpeed}
            onMap={!!(water3d?.mapFolder && water3d?.mapName)} />
        ) : view === 'composite' ? (
          <>
            <label className="wn-preview-label">View</label>
            <Dropdown
              options={PATCHES.map(p => ({ value: p, label: `${p} m` }))}
              value={patch}
              onChange={setPatch}
              ariaLabel="Preview patch size"
            />
            <button
              className={`wn-chip${foamOn ? ' is-on' : ''}`}
              onClick={() => setFoamOn(v => !v)}
              title="Toggle the wave-crest overlay to judge the normals on their own"
            >Foam</button>
          </>
        ) : (
          <>
            <label className="wn-preview-label">Layer</label>
            <Dropdown
              options={(layers || []).map((l, i) => ({ value: i, label: `${i} — ${l.ogrids.toFixed(2)} ogrid` }))}
              value={slot}
              onChange={setSlot}
              ariaLabel="Preview layer"
            />
          </>
        )}
      </div>

      {view === 'water3d' ? (
        <Water3D layers={layers} threshold={threshold} speed={speed} depth={depth} {...water3d} />
      ) : (<>
      <div className="wn-preview-stage">
        {layers?.length
          ? <canvas ref={canvasRef} className="wn-preview-canvas" />
          : (
            <div className="wn-preview-empty">
              {busy
                ? <>Layer {(progress?.slot ?? 0) + 1} / {progress?.total ?? 4} — {progress?.label || 'working'}…</>
                : <>No bake yet. Set a sea state and run <strong>Bake layers</strong>.</>}
            </div>
          )}
        {busy && layers?.length ? <div className="wn-preview-veil">re-baking…</div> : null}
      </div>

      </>)}
    </div>
  );
}
