/**
 * MapTerrain.jsx — the Map workspace: a map's terrain and water, drawn with
 * Forged Alliance's own shaders (src/shared/terrain3d, src/shared/water3d).
 *
 *   useMapTerrain (useMapTerrain.js)                 the scene and what it loaded
 *   <MapTerrainStage terrain={…} />                  the canvas, inside .v3-viewport
 *   <MapTerrainPanel terrain={…} … />                the side panel
 *
 * The scene is created the first time the workspace opens and lives as long as
 * the tab, like the Layout engine: switching workspaces never reloads a map.
 */

import { Dropdown } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import Switch from '../../../design-system/components/switch/Switch.jsx';
import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';

const SPEEDS = [0, 0.5, 1, 2];

// What the view says about itself: only when it has nothing to show. Names,
// sizes and what is drawn how belong in the Help modal, not on the view.
export function MapTerrainStage({ terrain, props, hidden }) {
  const { status } = terrain;
  const note = terrain.failed ? 'No WebGL 2 here: the terrain view needs it'
    : status?.loading ? 'Loading the map…'
    : status?.error ? status.error
    : status?.scmap ? null
    : 'Name a map on the right';
  return (
    <div className="v3-terrain" hidden={hidden}>
      <div className="v3-terrain-mount" ref={terrain.mountRef} data-props-drawn={props?.drawn?.drawn ?? ''} />
      {note && <div className="v3-readout"><div className="v3-readout-empty">{note}</div></div>}
    </div>
  );
}

// The side panel: the map, then one switch per layer. A layer the map does
// not have is left out; a shader that differs from FAF's or is missing is
// the one thing written out, as an error.
export function MapTerrainPanel({ terrain, props, mapName, onMapName, mapInfo }) {
  const { status } = terrain;
  const off = (status?.shaders || []).filter((s) => s.state === 'differs' || s.state === 'missing');
  const hasDecals = status?.decals && (status.decals.normal + status.decals.albedo) > 0;
  return (
    <section className="v3-panel">
      <div className="ctrl-subtitle ctrl-subtitle--flush">Map</div>
      <MapNameField value={mapName} onChange={onMapName} mapInfo={mapInfo} />
      {mapName && mapInfo && !mapInfo.ok && <div className="v3-panel-error">No such map in the maps folder.</div>}

      {status?.scmap && (
        <>
          <div className="ctrl-card-section">Layers</div>
          <Switch value={terrain.fog} onChange={terrain.setFog} label="Distance fog" />
          {status.hasWater && <Switch value={terrain.water} onChange={terrain.setWater} label="Water" />}
          {props?.onMap > 0 && <Switch value={terrain.showProps} onChange={terrain.setShowProps} label="Props" />}
          {props?.onMap > 0 && <Switch value={terrain.shadows} onChange={terrain.setShadows} label="Sun shadows" />}
          {hasDecals && <Switch value={terrain.decals} onChange={terrain.setDecals} label="Decals" />}

          {status.hasWater && (
            <div className="ctrl-field">
              <span className="ctrl-label">Wave speed</span>
              <Dropdown
                options={SPEEDS.map((s) => ({ value: s, label: s === 0 ? 'paused' : `${s}×` }))}
                value={terrain.speed}
                onChange={terrain.setSpeed}
                ariaLabel="Wave speed"
              />
            </div>
          )}

          {!status.exact && (
            <div className="v3-panel-error">{status.technique || 'No technique'} is not a ported shader: drawn as TTerrainXP.</div>
          )}
          {off.length > 0 && (
            <div className="v3-panel-error">
              {off.map((s) => `${s.file}: ${s.state === 'missing' ? 'not in the game files' : 'FAF ships a different version'}`).join(' · ')}
            </div>
          )}
          {status.missing.length > 0 && (
            <div className="v3-panel-error">Not found: {status.missing.join(', ')}</div>
          )}
          {props?.missing?.length > 0 && (
            <div className="v3-panel-error">Props not found: {props.missing.join(', ')}</div>
          )}
        </>
      )}
    </section>
  );
}
