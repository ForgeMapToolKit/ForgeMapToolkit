/**
 * SkyboxGenerator_Configuration.jsx — Sektion 01: Atmosphere & Dome
 *
 * Rein präsentational — keine Hooks, kein IPC, kein State (außer lokale UI-Toggles).
 * The sky itself is drawn in 3D in the aside (shared/terrain3d/SkyView3D.jsx).
 */
import { SKYBOX_PRESET_COLORS } from './utils.js';
import { ColorPicker } from '../../../design-system/components/color-picker/ColorPicker.jsx';
import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';
import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';

const Configuration = ({
  mapName, setMapName,
  mapInfo, scale,
  subtractHeight, setSubtractHeight,
  subdivAxis, setSubdivAxis,
  subdivHeight, setSubdivHeight,
  horizonColor, setHorizonColor,
  zenithColor, setZenithColor,
  horizonHeight, setHorizonHeight,
  zenithHeight, setZenithHeight,
  onOpenLibrary,
}) => {

  return (
    <div className="ctrl-col">

      {/* Map Context */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map Context</div>
        <div className="ctrl-content">
          <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo}
            pathHint={`…/${finalizeMapName(mapName)}/env/skybox/`}>
            {mapInfo?.ok && (<>
              <span className="ctrl-mapinfo-sep">·</span>
              <span>Scale {scale.toFixed(0)}</span>
            </>)}
          </MapNameField>
        </div>
      </div>

      {/* A finished sky from the library instead of generating one: its own
          block, as every tab's Library sits with what it fills. */}
      {onOpenLibrary && (
        <div className="ctrl-block">
          <div className="ctrl-subtitle">Start From</div>
          <div className="ctrl-content">
            <div className="ctrl-action-row">
              <button className="ctrl-btn-library" onClick={onOpenLibrary} title="A finished sky from the Skybox Library instead of generating one">Library</button>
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
