/**
 * SkyboxGenerator_Cirrus.jsx — Sektion 02: Cirrus
 *
 * Purely presentational. The layer structure is explained in the help
 * modal (03 Cirrus Clouds), not drawn next to the preview.
 */
import React from 'react';
import { EntityCardGrid, EntityCard, AddTile } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { ColorPicker } from '../../../design-system/components/color-picker/ColorPicker.jsx';
import { PLANET_UV_COLORS, SKYBOX_PRESET_COLORS } from './utils.js';
import { useAdvancedOpen } from '../../../design-system/components/advanced/Advanced.jsx';
import '../../../shared/presets/PresetBar.css';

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
  const [presetsOpen, setPresetsOpen] = useAdvancedOpen('presets:Cirrus presets');
  const activePreset = [...CIRRUS_BUILTIN_PRESETS, ...customPresets].find(p => p.id === activePresetId);
  return (
    <div className="ctrl-col">

      {/* Presets: shortcuts for Settings and Layers, behind one button like every other tab's */}
      <div className={`preset-bar${presetsOpen ? ' is-open' : ''}`}>
        <button type="button" className="ctrl-btn-meta preset-bar-toggle" aria-expanded={presetsOpen} onClick={() => setPresetsOpen(!presetsOpen)}>
          {presetsOpen ? '− Presets' : '+ Presets'}
          {!presetsOpen && <span className="preset-bar-summary">{activePreset ? activePreset.label : `${CIRRUS_BUILTIN_PRESETS.length + customPresets.length} saved`}</span>}
        </button>
        {presetsOpen && (
          <div className="preset-bar-body">
            <button className="ctrl-btn-add" onClick={() => setShowSavePreset(v=>!v)}>
              {showSavePreset ? '▲ Cancel' : '+ Save Current as Preset'}
            </button>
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
            <div className="preset-bar-grid">
              {CIRRUS_BUILTIN_PRESETS.map(preset => (
                <button key={preset.id}
                  className={`preset-bar-btn${activePresetId === preset.id ? ' active' : ''}`}
                  onClick={() => onApplyPreset(preset)}>
                  {preset.label}
                </button>
              ))}
              {customPresets.map(preset => (
                <div key={preset.id} className="preset-bar-custom">
                  <button className={`preset-bar-btn${activePresetId === preset.id ? ' active' : ''}`}
                    onClick={() => onApplyPreset(preset)} title={`Apply "${preset.label}"`}>
                    ★ {preset.label}
                  </button>
                  <button className="ctrl-btn-delete" onClick={() => onDeleteCustomPreset(preset.id)} title={`Delete "${preset.label}"`}>×</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="ctrl-block">
        <div className="ctrl-subtitle">Settings</div>
        <div className="ctrl-content">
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

    </div>
  );
};

export default Cirrus;
