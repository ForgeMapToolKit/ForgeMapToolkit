import { useState } from 'react';
import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

import Advanced from '../../../design-system/components/advanced/Advanced.jsx';
import KeepAwayBlock from '../../../design-system/components/keep-away/KeepAwayBlock.jsx';
import { normalizeKeepAway } from '../../../shared/map-logic/keepAway.js';
export default function TreesConfiguration({
  keepAway, setKeepAway, keepAwayZones,
  mapName, setMapName, mapInfo,
  gridResolution, setGridResolution,
  minDistance, setMinDistance,
  softEdge, setSoftEdge,
  densityMultiplier, setDensityMultiplier,
  diffusion, setDiffusion,
  onRandomize,
}) {
  const [metaOpen, setMetaOpen] = useState(false);

  return (
    <div className="ctrl-col">

      {/* ── Block 1: Map Info ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map Info</div>
        <div className="ctrl-content">
          <div className="ctrl-field">
            <input
              type="text"
              className="ctrl-input ctrl-input--text"
              value={mapName}
              onChange={(e) => setMapName(e.target.value)}
              placeholder="e.g. Hades_Dust.v0002"
            />

            {mapName && (
              <button className="ctrl-btn-meta" onClick={() => setMetaOpen(o => !o)}>
                {metaOpen ? '− Metadata' : '+ Metadata'}
              </button>
            )}

            {mapName && metaOpen && (
              <div className="ctrl-mapinfo">
                <div className="ctrl-path-hint">
                  {`/maps/${finalizeMapName(mapName)}/`}
                </div>
                {mapInfo && (mapInfo.ok ? (<>
                  <span className="ctrl-badge ctrl-badge--ok">Map</span>
                  <span>{mapInfo.mapSize} × {mapInfo.mapSize}</span>
                  <span className="ctrl-mapinfo-sep">·</span>
                  <span>{mapInfo.km} km</span>
                  {mapInfo.playableSize !== mapInfo.mapSize && (<>
                    <span className="ctrl-mapinfo-sep">·</span>
                    <span>playable {mapInfo.playableKm} km</span>
                  </>)}
                </>) : (
                  <span className="ctrl-mapinfo-err">{mapInfo.error}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Block 2: Sampling ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Sampling</div>
        <div className="ctrl-content">
          <div className="ctrl-field">
            <div className="ctrl-label">Grid Resolution <span className="tm-grid-point-count">{(parseInt(gridResolution || '100', 10)) ** 2} pts</span></div>
            <input
              type="number" step="10" min="1" max="2000"
              className="ctrl-input"
              value={gridResolution}
              onChange={(e) => setGridResolution(e.target.value)}
              onBlur={(e) => { const v = parseInt(e.target.value, 10); if (isNaN(v) || v < 1) setGridResolution('1'); else if (v > 2000) setGridResolution('2000'); }}
            />
          </div>

          <Advanced scope="treemap" summary={`min distance ${parseFloat(minDistance) > 0 ? minDistance : 'off'} · soft edge ${parseFloat(softEdge) > 0 ? softEdge : 'off'}`}>
          <div className="ctrl-field">
            <div className="ctrl-label">Minimum Distance <span className="tm-grid-point-count">{parseFloat(minDistance) > 0 ? 'map units' : 'off'}</span></div>
            <input
              type="number" step="0.5" min="0" max="64"
              className="ctrl-input"
              title="No two props, mirror images included, closer than this. Thins clumps and grid rows; the masks still decide where props go. Group props (*_Group*) keep 2.5 times the distance. 0 is off."
              value={minDistance}
              onChange={(e) => setMinDistance(e.target.value)}
              onBlur={(e) => { const v = parseFloat(e.target.value); if (isNaN(v) || v < 0) setMinDistance('0'); else if (v > 64) setMinDistance('64'); }}
            />
          </div>

          <div className="ctrl-field">
            <div className="ctrl-label">Soft Forest Edge <span className="tm-grid-point-count">{parseFloat(softEdge) > 0 ? 'map units' : 'off'}</span></div>
            <input
              type="number" step="1" min="0" max="64"
              className="ctrl-input"
              title="Reads the masks as the average over this radius, so a hard mask edge thins out into single trees instead of stopping in a wall. 0 is off."
              value={softEdge}
              onChange={(e) => setSoftEdge(e.target.value)}
              onBlur={(e) => { const v = parseFloat(e.target.value); if (isNaN(v) || v < 0) setSoftEdge('0'); else if (v > 64) setSoftEdge('64'); }}
            />
          </div>
          </Advanced>

          <div className="ctrl-action-row">
            <button className="ctrl-btn-add" onClick={onRandomize}>Randomize Seed</button>
          </div>
        </div>
      </div>

      {/* ── Block 3: Generation ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Generation</div>
        <div className="ctrl-content">
          <div className="tm-density-grid">
            <div className="ctrl-field">
              <div className="ctrl-label">Density Multiplier</div>
              <input
                type="number" step="0.1" min="0.00001"
                className="ctrl-input"
                value={densityMultiplier}
                onChange={(e) => setDensityMultiplier(e.target.value)}
                onBlur={(e) => { const v = parseFloat(e.target.value); if (isNaN(v) || v <= 0) setDensityMultiplier('0.00001'); }}
              />
            </div>
            <div className="ctrl-field">
              <div className="ctrl-label">Diffusion (0–100)</div>
              <input
                type="number" step="1" min="0" max="100"
                className="ctrl-input"
                value={diffusion}
                onChange={(e) => setDiffusion(e.target.value)}
                onBlur={(e) => { const v = parseFloat(e.target.value); if (isNaN(v) || v < 0) setDiffusion('0'); else if (v > 100) setDiffusion('100'); }}
              />
            </div>
          </div>
        </div>
      </div>

      <KeepAwayBlock options={normalizeKeepAway(keepAway)} setOptions={setKeepAway} zones={keepAwayZones} />

    </div>
  );
}
