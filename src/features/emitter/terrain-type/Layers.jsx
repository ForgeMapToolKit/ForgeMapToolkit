import { useRef, useEffect } from 'react';
import { Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import Switch from '../../../design-system/components/switch/Switch.jsx';
import LayerCard, { LayerThumb, TextureThumb } from '../../../design-system/components/layer-card/LayerCard.jsx';

/**
 * TerrainType · Section 02 — Layers.
 * Blend controls + the nine layer→terrain-type rows, each a LayerCard with the
 * layer's stratum mask and albedo side by side. How the map's shader blends is
 * explained in Help (Blend & Shader), never in the panel.
 */

// Small grayscale render of one stratum's mask channel (already at grid res).
function MaskThumb({ mask, ch, size }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!mask || ch < 0 || !size) return;
    const off = document.createElement('canvas');
    off.width = size; off.height = size;
    const oimg = off.getContext('2d').createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = mask[i * 4 + ch];
      oimg.data[i * 4] = v; oimg.data[i * 4 + 1] = v; oimg.data[i * 4 + 2] = v; oimg.data[i * 4 + 3] = 255;
    }
    off.getContext('2d').putImageData(oimg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, cv.width, cv.height);
  }, [mask, ch, size]);
  return <canvas ref={ref} width={64} height={64} />;
}

export default function TerrainTypeLayers({
  slots, textures, counts, total,
  slotToId, onSetSlot, typeOptions, typeById,
  maskLow, maskHigh, maskSize, albedoThumbs,
  ignoredStrata = [], onToggleIgnore,
  threshold, onThreshold, slotThreshold = {}, onSlotThreshold, halfRange, onHalfRange,
  onAutoAssign,
}) {
  const pct = (n) => `${(100 * n).toFixed(1)}%`;
  // stratum index (0..7) for a slot; null for the Lower base.
  const stratumOf = (sl) => (sl.mask === 'low' ? sl.ch : sl.mask === 'high' ? sl.ch + 4 : null);

  return (
    <div className="ctrl-col">
      {/* ── Blend ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Blend</div>
        <div className="ctrl-content">
          <Switch value={!!halfRange} onChange={onHalfRange} label="Sharp mask remap"
            title="saturate(2m − 1) on the masks, as the map's shader does it. Set from the shader on read." />
          <div className="ctrl-field">
            <div className="ctrl-label">Dominance threshold — {Math.round(threshold * 100)}%</div>
            <input
              type="range" min="0" max="1" step="0.01"
              className="ctrl-range"
              value={threshold}
              onChange={(e) => onThreshold(parseFloat(e.target.value))}
            />
          </div>
        </div>
      </div>

      {/* ── Layers ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Layers → Terrain Type</div>
        {onAutoAssign && (
          <div className="ctrl-action-row">
            <button type="button" className="ctrl-btn-add" onClick={onAutoAssign}
              title="Give every layer without a terrain type one from its texture's name (dirt → Dirt, sand → Sand, snow → Snowy, …); assigned and excluded layers keep theirs">
              Auto-assign from texture names
            </button>
          </div>
        )}
        <div className="ctrl-content">
          {slots.map((sl) => {
            const tex  = textures[sl.texIndex];
            const base = tex?.path ? tex.path.split(/[\\/]/).pop() : '—';
            const cov  = total ? counts[sl.slot] / total : 0;
            const id   = Number(slotToId[sl.slot]) || 0;
            const chosen = id ? typeById[id] : null;
            const mask = sl.mask === 'low' ? maskLow : sl.mask === 'high' ? maskHigh : null;
            const stratumIdx = stratumOf(sl);
            const ignored = stratumIdx != null && ignoredStrata.includes(stratumIdx);
            const own = slotThreshold?.[sl.slot] != null;
            const v = own ? Number(slotThreshold[sl.slot]) : threshold;
            return (
              <LayerCard
                key={sl.slot}
                title={sl.label}
                meta={ignored ? 'excluded' : `${pct(cov)}${chosen?.blocking ? ' · no path' : ''}`}
                metaOn={!ignored}
                muted={ignored}
                action={stratumIdx != null && (
                  <Switch inline value={ignored} onChange={() => onToggleIgnore(stratumIdx)} label="Exclude"
                    title="Leave this layer out of the blend (a map-wide normal, not a ground texture)" />
                )}
                thumbs={<>
                  <LayerThumb label="mask">
                    {mask ? <MaskThumb mask={mask} ch={sl.ch} size={maskSize} /> : <span className="layer-card-thumb-empty">BASE</span>}
                  </LayerThumb>
                  <TextureThumb data={albedoThumbs?.[sl.slot]} label={base} title={tex?.path || ''} />
                </>}
              >
                {!ignored && (
                  <Dropdown
                    options={typeOptions}
                    value={id}
                    onChange={(val) => onSetSlot(sl.slot, val)}
                    ariaLabel={`Terrain type for ${sl.label}`}
                  />
                )}
                {!ignored && id > 0 && onSlotThreshold && (
                  <div className="ctrl-field">
                    <div className="tt-slot-threshold">
                      <span className="ctrl-label" title={own ? 'This layer\'s own threshold' : 'The blend\'s dominance threshold'}>
                        Threshold — {Math.round(v * 100)}%
                      </span>
                      {own && (
                        <button type="button" className="ctrl-btn-add" onClick={() => onSlotThreshold(sl.slot, null)}
                          title="Follow the blend's dominance threshold again">Reset</button>
                      )}
                    </div>
                    <input
                      type="range" min="0" max="1" step="0.01"
                      className="ctrl-range"
                      value={v}
                      aria-label={`Threshold for ${sl.label}`}
                      onChange={(e) => onSlotThreshold(sl.slot, parseFloat(e.target.value))}
                    />
                  </div>
                )}
              </LayerCard>
            );
          })}
        </div>
      </div>
    </div>
  );
}
