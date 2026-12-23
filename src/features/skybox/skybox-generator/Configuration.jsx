/**
 * SkyboxGenerator_Configuration.jsx — Sektion 01: Atmosphere & Dome
 *
 * Rein präsentational — keine Hooks, kein IPC, kein State (außer lokale UI-Toggles).
 * The sky itself is drawn in 3D in the aside (shared/terrain3d/SkyView3D.jsx).
 */
import { useState } from 'react';
import { SKYBOX_PRESET_COLORS } from './utils.js';
import { ColorPicker } from '../../../design-system/components/color-picker/ColorPicker.jsx';
import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

const Configuration = ({
  mapName, setMapName,
  mapInfo, mapSize, scale,
  subtractHeight, setSubtractHeight,
  subdivAxis, setSubdivAxis,
  subdivHeight, setSubdivHeight,
  horizonColor, setHorizonColor,
  zenithColor, setZenithColor,
  horizonHeight, setHorizonHeight,
  zenithHeight, setZenithHeight,
  onOpenLibrary,
}) => {
  const [metaOpen, setMetaOpen] = useState(false);

  return (
    <div className="ctrl-col">

      {/* Map Context */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map Context</div>
        <div className="ctrl-content">
          <div className="ctrl-field">
            <input
              type="text"
              className="ctrl-input ctrl-input--text"
              value={mapName}
              onChange={e=>setMapName(e.target.value)}
              placeholder="Hades_Dust.v0002"
            />


            {mapName && (
              <button className="ctrl-btn-meta" onClick={() => setMetaOpen(o => !o)}>
                {metaOpen ? '− Metadata' : '+ Metadata'}
              </button>
            )}

            {mapName && metaOpen && (
              <div className="ctrl-mapinfo">
                <div className="ctrl-path-hint">
                  …/{finalizeMapName(mapName)}/env/skybox/
                </div>
                {mapInfo ? (<>
                  <span className="ctrl-badge ctrl-badge--ok">Map</span>
                  <span>{mapSize} × {mapSize}</span>
                  <span className="ctrl-mapinfo-sep">·</span>
                  <span>Scale {scale.toFixed(0)}</span>
                </>) : (
                  <span className="ctrl-mapinfo-err">Map size auto-read from scenario.lua once Map Name is set</span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* A finished sky from the library instead of generating one */}
      {onOpenLibrary && (
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Library</div>
          <div className="ctrl-content">
            <div className="ctrl-action-row">
              <button className="ctrl-btn-add" onClick={onOpenLibrary}>Open the Skybox Library</button>
            </div>
          </div>
        </div>
      )}

      {/* Geometry */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Geometry</div>
        <div className="ctrl-content">
          <div className="sb-cfg-row sb-cfg-row--3">
            <div className="ctrl-field">
              <div className="ctrl-label">Subtract Height</div>
              <input className="ctrl-input" value={subtractHeight} onChange={e=>setSubtractHeight(e.target.value)} placeholder="1.2566"/>
            </div>
            <div className="ctrl-field">
              <div className="ctrl-label">Subdiv Axis</div>
              <input className="ctrl-input" value={subdivAxis} onChange={e=>setSubdivAxis(e.target.value)} placeholder="16"/>
            </div>
            <div className="ctrl-field">
              <div className="ctrl-label">Subdiv Height</div>
              <input className="ctrl-input" value={subdivHeight} onChange={e=>setSubdivHeight(e.target.value)} placeholder="6"/>
            </div>
          </div>
        </div>
      </div>

      {/* Sky Colors */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Sky Colors</div>
        <div className="ctrl-content">
          <div className="sb-cfg-row">
            <div className="ctrl-field">
              <div className="ctrl-label">Horizon Color</div>
              <ColorPicker value={horizonColor} onChange={e=>setHorizonColor(e.target.value)} presets={SKYBOX_PRESET_COLORS}/>
            </div>
            <div className="ctrl-field">
              <div className="ctrl-label">Zenith Color</div>
              <ColorPicker value={zenithColor} onChange={e=>setZenithColor(e.target.value)} presets={SKYBOX_PRESET_COLORS}/>
            </div>
          </div>
          <div className="sb-cfg-row">
            <div className="ctrl-field">
              <div className="ctrl-label">Horizon Height</div>
              <input className="ctrl-input" value={horizonHeight} onChange={e=>setHorizonHeight(e.target.value)} placeholder="-42.5"/>
            </div>
            <div className="ctrl-field">
              <div className="ctrl-label">Zenith Height</div>
              <input className="ctrl-input" value={zenithHeight} onChange={e=>setZenithHeight(e.target.value)} placeholder="293.507"/>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};

export default Configuration;
