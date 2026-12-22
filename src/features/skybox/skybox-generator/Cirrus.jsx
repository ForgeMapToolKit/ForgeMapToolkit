/**
 * SkyboxGenerator_Cirrus.jsx — Sektion 02: Cirrus
 *
 * Rein präsentational. `CirrusLayerDiagram` wird exportiert und im
 * Cirrus-Section-Aside gerendert (siehe SkyboxGenerator.jsx), nicht mehr
 * hier in der Hauptspalte.
 */
import React from 'react';
import { EntityCardGrid, EntityCard, AddTile } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { ColorPicker } from '../../../design-system/components/color-picker/ColorPicker.jsx';
import { PLANET_UV_COLORS, SKYBOX_PRESET_COLORS } from './utils.js';

// ── CirrusLayerDiagram ─────────────────────────────────────────────
export const CirrusLayerDiagram = ({ layers, cirrusMult }) => {
  if (!layers.length) return null;
  const freqBar = (f) => {
    const v = parseFloat(f) || 0.0001;
    const t = Math.max(0, Math.min(1, (Math.log10(v) - Math.log10(0.00005)) / (Math.log10(0.01) - Math.log10(0.00005))));
    return Math.round(8 + t * 80);
  };
  return (
    <div>
      {layers.map((layer, i) => {
        const col   = PLANET_UV_COLORS[i % PLANET_UV_COLORS.length];
        const fx    = parseFloat(layer.freqX) || 0.0001;
        const fy    = parseFloat(layer.freqY) || 0.0001;
        const speed = parseFloat(layer.speed) || 0;
        const dx    = parseFloat(layer.dirX)  || 1;
        const dz    = parseFloat(layer.dirY)  || 0;
        const len   = Math.sqrt(dx*dx + dz*dz) || 1;
        const ndx   = dx/len, ndz = dz/len;
        const bx    = freqBar(fx), by = freqBar(fy);
        // Faster layers read brighter — the value's ink is the read-out.
        const speedInk = Math.round(0.3 + Math.min(Math.abs(speed) / 10, 1) * 0.7 * 10) / 10;

        return (
          <div key={layer.id} className="sb-cirrus-layer-box" style={{ '--layer-color': col }}>
            <div>
              <div className="sb-ci-head">
                <span className="sb-ci-id">L{i+1}</span>
                <span className="ctrl-label">channel {['R','G','B','A'][i] ?? i+1}</span>
              </div>
              <div className="sb-ci-row">
                <span className="sb-ci-label sb-ci-label--fixed">freq X</span>
                <div className="sb-ci-bar" style={{ width: `${bx}px` }}/>
                <span className="sb-ci-val">{fx.toExponential(3)}</span>
              </div>
              <div className="sb-ci-row sb-ci-row--last">
                <span className="sb-ci-label sb-ci-label--fixed">freq Y</span>
                <div className="sb-ci-bar" style={{ width: `${by}px` }}/>
                <span className="sb-ci-val">{fy.toExponential(3)}</span>
              </div>
              <div className="sb-ci-stats">
                <div>
                  <span className="sb-ci-label">speed</span>
                  <span className="sb-ci-val sb-ci-val--block" style={{ opacity: speedInk }}>{speed}</span>
                </div>
                <div>
                  <span className="sb-ci-label">direction</span>
                  <span className="sb-ci-val sb-ci-val--block">{ndx.toFixed(2)}, {ndz.toFixed(2)}</span>
                </div>
              </div>
            </div>
            {/* Direction arrow — drawn in the layer's data colour (§7 Role 2) */}
            <div className="sb-ci-arrow">
              <svg width="40" height="40" viewBox="-1 -1 2 2">
                <circle cx="0" cy="0" r="0.9" fill="none" stroke={`${col}40`} strokeWidth="0.08"/>
                <line x1="0" y1="0" x2={ndx*0.75} y2={-ndz*0.75} stroke={col} strokeWidth="0.12" strokeLinecap="round"/>
                <circle cx={ndx*0.75} cy={-ndz*0.75} r="0.12" fill={col}/>
                <circle cx="0" cy="0" r="0.07" fill={`${col}88`}/>
              </svg>
            </div>
          </div>
        );
      })}

      {/* Masking chain */}
      {layers.length > 1 && (
        <div className="sb-ci-chain">
          <div className="sb-ci-chain-title">Masking Chain</div>
          {layers.map((_, i) => (
            <React.Fragment key={i}>
              <span className="sb-ci-id" style={{ '--layer-color': PLANET_UV_COLORS[i % PLANET_UV_COLORS.length] }}>L{i+1}</span>
              {i < layers.length-1 && <span className="sb-ci-chain-op">×</span>}
            </React.Fragment>
          ))}
          <span className="sb-ci-chain-op">×</span>
          <span className="sb-ci-chain-mult">{parseFloat(cirrusMult)||1.8}</span>
          <span className="sb-ci-chain-note">→ cloud opacity</span>
        </div>
      )}
    </div>
  );
};

// ── Haupt-Sektions-Komponente ─────────────────────────────────────
const Cirrus = ({
  cirrusMult, setCirrusMult,
  cirrusColor, setCirrusColor,
  cirrusTexture, setCirrusTexture,
  cirrusLayers,
  onAddCirrus, onRemoveCirrus, onUpdateCirrus,
  activePresetId,
  customPresets,
  showSavePreset, setShowSavePreset,
  newPresetName, setNewPresetName,
  importText, setImportText,
  importError, setImportError,
  importDragOver, setImportDragOver,
  onApplyPreset, onSaveCustomPreset, onDeleteCustomPreset,
  parseCirrusFromText,
  CIRRUS_BUILTIN_PRESETS,
}) => {
  return (
    <div className="ctrl-col">

      {/* Settings (presets are shortcuts for the fields below, not a separate feature) */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Settings</div>
        <div className="ctrl-content">
          <div className="sb-cirrus-preset-grid">
            {CIRRUS_BUILTIN_PRESETS.map(preset => (
              <button
                key={preset.id}
                className={`sb-cirrus-preset-btn${activePresetId === preset.id ? ' active' : ''}`}
                onClick={() => onApplyPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
            {customPresets.map(preset => (
              <div key={preset.id} className="sb-cirrus-preset-custom-row">
                <button
                  className={`sb-cirrus-preset-btn${activePresetId === preset.id ? ' active' : ''}`}
                  onClick={() => onApplyPreset(preset)}
                >
                  ★ {preset.label}
                </button>
                <button className="ctrl-btn-delete" onClick={() => onDeleteCustomPreset(preset.id)}>×</button>
              </div>
            ))}
          </div>

          <div className="sb-cfg-row">
            <div className="ctrl-field">
              <div className="ctrl-label">Cirrus Multiplier</div>
              <input className="ctrl-input" value={cirrusMult} onChange={e=>setCirrusMult(e.target.value)} placeholder="1.8"/>
            </div>
            <div className="ctrl-field">
              <div className="ctrl-label">Cirrus Color</div>
              <ColorPicker value={cirrusColor} onChange={e=>setCirrusColor(e.target.value)} presets={SKYBOX_PRESET_COLORS}/>
            </div>
          </div>
          <div className="ctrl-field">
            <div className="ctrl-label">Cirrus Texture</div>
            <input className="ctrl-input ctrl-input--text" value={cirrusTexture} onChange={e=>setCirrusTexture(e.target.value)}/>
          </div>
        </div>
      </div>

      {/* Layers */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Layers ({cirrusLayers.length})</div>
        <div className="ctrl-content">
          <EntityCardGrid>
            {cirrusLayers.map((layer, i) => (
              <EntityCard
                key={layer.id}
                index={i}
                color={PLANET_UV_COLORS[i % PLANET_UV_COLORS.length]}
                title={`L${i + 1}`}
                onDelete={() => onRemoveCirrus(layer.id)}
              >
                <div onClick={(e) => e.stopPropagation()}>
                  <div className="sb-cfg-row sb-cfg-row--3">
                    <div className="ctrl-field">
                      <div className="ctrl-label">Freq X</div>
                      <input className="ctrl-input" value={layer.freqX}
                        onChange={e=>onUpdateCirrus(layer.id,'freqX',e.target.value)}/>
                    </div>
                    <div className="ctrl-field">
                      <div className="ctrl-label">Freq Y</div>
                      <input className="ctrl-input" value={layer.freqY}
                        onChange={e=>onUpdateCirrus(layer.id,'freqY',e.target.value)}/>
                    </div>
                    <div className="ctrl-field">
                      <div className="ctrl-label">Speed</div>
                      <input className="ctrl-input" value={layer.speed}
                        onChange={e=>onUpdateCirrus(layer.id,'speed',e.target.value)}/>
                    </div>
                  </div>
                  <div className="sb-cfg-row">
                    <div className="ctrl-field">
                      <div className="ctrl-label">Dir X</div>
                      <input className="ctrl-input" value={layer.dirX}
                        onChange={e=>onUpdateCirrus(layer.id,'dirX',e.target.value)}/>
                    </div>
                    <div className="ctrl-field">
                      <div className="ctrl-label">Dir Y</div>
                      <input className="ctrl-input" value={layer.dirY}
                        onChange={e=>onUpdateCirrus(layer.id,'dirY',e.target.value)}/>
                    </div>
                  </div>
                </div>
              </EntityCard>
            ))}
            {cirrusLayers.length < 4 && (
              <AddTile label="Add Layer" onClick={onAddCirrus} />
            )}
          </EntityCardGrid>
        </div>
      </div>

      {/* Save custom preset — captures Settings + the Layers above */}
      <div className="ctrl-block">
        <div className="ctrl-content">
          <div className="ctrl-action-row">
            <button className="ctrl-btn-add" onClick={() => setShowSavePreset(v=>!v)}>
              {showSavePreset ? '▲ Cancel' : '+ Save Current as Preset'}
            </button>
          </div>
          {showSavePreset && (
            <div className="sb-cirrus-save-preset-panel">
              <div className="ctrl-field">
                <div className="ctrl-label">Preset Name</div>
                <input className="ctrl-input ctrl-input--text" value={newPresetName}
                  onChange={e=>setNewPresetName(e.target.value)}
                  placeholder="My Preset" onKeyDown={e=>e.key==='Enter'&&onSaveCustomPreset()}/>
              </div>
              <div className="ctrl-field">
                <div className="ctrl-label">Import from JSON / Lua (optional)</div>
                <textarea className={`ctrl-input ctrl-input--text sb-textarea${importDragOver ? ' is-dragover' : ''}`} rows={4} value={importText}
                  onChange={e=>{setImportText(e.target.value);setImportError('');}}
                  onDragOver={e=>{e.preventDefault();setImportDragOver(true);}}
                  onDragLeave={()=>setImportDragOver(false)}
                  onDrop={e=>{
                    e.preventDefault();setImportDragOver(false);
                    const text=e.dataTransfer.getData('text');
                    if(text){setImportText(text);const res=parseCirrusFromText(text);if(!res)setImportError('Could not parse.');}
                  }}
                  placeholder="Paste skybox JSON or Lua here…"/>
                {importError && <p className="sb-field-help sb-field-help--err">{importError}</p>}
              </div>
              <button className="ctrl-btn-add" onClick={onSaveCustomPreset} disabled={!newPresetName.trim()}>
                Save Preset
              </button>
            </div>
          )}
        </div>
      </div>

    </div>
  );
};

export default Cirrus;
