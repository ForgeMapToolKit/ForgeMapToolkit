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

const SPEEDS = [0, 0.5, 1, 2];

const STATE_TEXT = {
  match: 'matches FAF',
  compatible: 'matches FAF',
  differs: 'FAF ships a different version: the game may look different',
  missing: 'not found in the game files',
};

const FAMILY_TEXT = {
  TTERRAIN: 'TerrainNormalsPS + TerrainPS',
  TTERRAINXP: 'TerrainNormalsXP + TerrainAlbedoXP',
  T200: 'Terrain200NormalsPS + Terrain200AlbedoPS',
  T400: 'Terrain400NormalsPS + Terrain400AlbedoPS',
  T301: 'Terrain301NormalsPS + Terrain301AlbedoPS',
};

export function MapTerrainStage({ terrain, props, hidden }) {
  const { status } = terrain;
  return (
    <div className="v3-terrain" hidden={hidden}>
      <div className="v3-terrain-mount" ref={terrain.mountRef} />
      <div className="v3-readout">
        {terrain.failed ? <div className="v3-readout-empty">No WebGL 2 here: the terrain view needs it</div>
          : status?.loading ? <div className="v3-readout-empty">Loading the map…</div>
          : status?.error ? <div className="v3-readout-empty">{status.error}</div>
          : status?.scmap ? (
            <div className="v3-readout-name">
              {status.scmap}
              <span className="v3-fact-aside">{status.size?.[0]} × {status.size?.[1]} · {status.technique}</span>
            </div>
          ) : <div className="v3-readout-empty">Name a map on the right</div>}
      </div>
      <div className="v3-viewport-actions">
        <button className="ctrl-btn-meta" onClick={terrain.frame} title="Fit the view to the whole map">Frame</button>
      </div>
      <div className="v3-disclaimer" data-props-drawn={props?.drawn?.drawn ?? ''}>Game shaders · decals · sun shadows of the props</div>
    </div>
  );
}

export function MapTerrainPanel({ terrain, props, mapName, onMapName, mapExists }) {
  const { status } = terrain;
  return (
    <section className="v3-panel">
      <div className="ctrl-subtitle ctrl-subtitle--flush">Map</div>
      <div className="ctrl-field">
        <input
          type="text"
          className="ctrl-input ctrl-input--text"
          value={mapName}
          onChange={(e) => onMapName(e.target.value)}
          placeholder="Map name — e.g. Hades_Dust.v0002"
          aria-label="Map name"
        />
      </div>
      {mapName && !mapExists && <div className="v3-panel-error">No such map in the maps folder.</div>}

      {status?.scmap && (
        <>
          <div className="ctrl-card-section">Terrain shader</div>
          <div className="v3-note">
            {status.exact
              ? <>{status.technique}: {FAMILY_TEXT[status.family]}, ported from terrain.fx.</>
              : <>{status.technique || 'No technique'} is not one of the ported shaders; drawn with TTerrainXP.</>}
          </div>

          <div className="ctrl-card-section">Fog</div>
          <Switch value={terrain.fog} onChange={terrain.setFog} label="Distance fog" />
          <div className="v3-note">
            The map&apos;s fog colour, start and end, as the engine fogs terrain, water and props:
            linear on depth, both distances moved out by the camera&apos;s distance, so the fog
            closes in behind the point you look at. The sky stays clear.
          </div>

          <div className="ctrl-card-section">Water</div>
          {status.hasWater ? (
            <>
              <Switch value={terrain.water} onChange={terrain.setWater} label="Show the water" />
              <div className="ctrl-field">
                <span className="v3-note">Wave speed</span>
                <Dropdown
                  options={SPEEDS.map((s) => ({ value: s, label: s === 0 ? 'paused' : `${s}×` }))}
                  value={terrain.speed}
                  onChange={terrain.setSpeed}
                  ariaLabel="Wave speed"
                />
              </div>
              <div className="v3-note" data-water-used>
                Drawn from the map: surface colour, colour lerp, refraction, sky
                reflection, sun shininess, colour and direction, the cubemap, the
                water ramp and the four wave normals with their speed and repeat.
                Fresnel bias and power, sun strength, sun reflection, sun glow and
                unit reflection are stored in the map, but FAF&apos;s water2.fx no
                longer reads them (its fresnel is fixed), so they change nothing
                here or in the game. Shoreline wave generators are not drawn.
              </div>
            </>
          ) : <div className="v3-note">This map has no water.</div>}

          <div className="ctrl-card-section">Props</div>
          {props?.onMap > 0 ? (
            <>
              <Switch value={terrain.showProps} onChange={terrain.setShowProps} label="Show the map's props" />
              <Switch value={terrain.shadows} onChange={terrain.setShadows} label="Sun shadows" />
              <div className="v3-note" title={props.missing.length ? `Not found: ${props.missing.join(', ')}` : undefined}>
                {!terrain.showProps ? `${props.onMap.toLocaleString()} props on the map, hidden.`
                  : props.loading ? 'Loading the prop models…'
                  : `${(props.drawn?.drawn ?? props.placed).toLocaleString()} of ${props.onMap.toLocaleString()} drawn with the game's prop shaders${props.drawn?.hidden ? ` · ${props.drawn.hidden} invisible in the game too (UniformScale 0)` : ''}${props.missing.length ? ` · ${props.missing.length} blueprint${props.missing.length > 1 ? 's' : ''} not found` : ''}.`}
              </div>
            </>
          ) : <div className="v3-note">This map has no props.</div>}
          {props?.onMap > 0 && (
            <div className="v3-note" data-shadows>
              The props cast the sun&apos;s shadow on the ground and on each other, as in the game; props
              with a NoShadow shader cast none. Shadows reach as far as the view is zoomed out and fade
              beyond. The terrain casts none in the game either: its shading is baked into the map.
            </div>
          )}

          <div className="ctrl-card-section">Decals</div>
          {status.decals && (status.decals.normal + status.decals.albedo) > 0 ? (
            <>
              <Switch value={terrain.decals} onChange={terrain.setDecals} label="Show the decals" />
              <div className="v3-note" data-decals>
                {status.decals.normal.toLocaleString()} normal and {status.decals.albedo.toLocaleString()} albedo
                decals, drawn with terrain.fx&apos;s decal shaders in the map&apos;s order. Water and glow
                decals are not drawn.
              </div>
            </>
          ) : <div className="v3-note">This map has no decals the view draws.</div>}

          <div className="ctrl-card-section">Game shaders</div>
          <ul className="v3-shader-list">
            {status.shaders.map((s) => (
              <li key={s.file} title={`ported from ${s.ported}\ninstalled ${s.installed ?? '—'}${s.archive ? ` (${s.archive})` : ''}`}>
                <span className="v3-shader-file">{s.file}</span> {STATE_TEXT[s.state] ?? s.state}
              </li>
            ))}
          </ul>
          {status.missing.length > 0 && (
            <div className="v3-panel-error">Not found: {status.missing.join(', ')}</div>
          )}
        </>
      )}
    </section>
  );
}
