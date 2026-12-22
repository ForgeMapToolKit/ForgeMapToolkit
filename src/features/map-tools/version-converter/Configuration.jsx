import React from 'react';
import { kmLabel } from '../../../shared/map-logic/mapGeometry';
import { VERSIONS, versionMeta, isUpgrade } from './versions.js';

/**
 * Section 01 — pick the map and the format version to write.
 *
 * Presentational only: every value and setter comes from VersionConverter.jsx.
 */
const Configuration = ({
  mapName, setMapName,
  mapInfo, mapWidth, mapHeight, square,
  sourceVersion,
  targetVersion, setTargetVersion,
  scmapError, running,
  planning, losses,
}) => {
  const same    = sourceVersion !== null && sourceVersion === targetVersion;
  const upgrade = isUpgrade(sourceVersion, targetVersion);
  const target  = versionMeta(targetVersion);

  return (
    <div className="ctrl-col">

      {/* ── Map ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map</div>
        <div className="ctrl-content">
          <div className="ctrl-field">
            <div className="ctrl-label">Map Name</div>
            <input
              className="ctrl-input"
              value={mapName}
              onChange={e => setMapName(e.target.value)}
              placeholder="Hades_Dust.v0002"
              disabled={running}
            />
          </div>

          {mapInfo?.ok && !scmapError && sourceVersion !== null && (
            <div className="vc-mapline">
              <span className="vc-mapline-key">Version</span>
              <span className="vc-mapline-val">v{sourceVersion}</span>
              <span className="vc-mapline-key">Grid</span>
              <span className="vc-mapline-val">{mapWidth} × {mapHeight}</span>
              {/* kmLabel takes one side and squares it, which is right for all but
                  the handful of rectangular maps in the wild (Balmy is 512×256).
                  Rather than print a wrong figure for those, the grid above is
                  always shown and the km reading only when it applies. */}
              {square && <>
                <span className="vc-mapline-key">Size</span>
                <span className="vc-mapline-val">{kmLabel(mapWidth)} km</span>
              </>}
            </div>
          )}

          {/* useMapInfo reads _save.lua, which says nothing about the binary the
              terrain lives in — so a map can pass that read and still have no
              convertible .scmap. Say so here rather than at the commit. */}
          {mapInfo?.ok && scmapError && (
            <div className="vc-note-inline vc-note-inline--warn">{scmapError}</div>
          )}
        </div>
      </div>

      {/* ── Target version ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Target Version</div>
        <div className="ctrl-content">

          <div className="vc-version-grid">
            {VERSIONS.map(v => {
              const isSource = v.value === sourceVersion;
              return (
                <button
                  key={v.value}
                  type="button"
                  className={`station vc-version-btn${targetVersion === v.value ? ' active' : ''}${isSource ? ' vc-version-btn--source' : ''}`}
                  onClick={() => { if (!running) setTargetVersion(v.value); }}
                  disabled={running}
                  title={v.desc}
                >
                  <span className="vc-version-value">v{v.value}</span>
                  <span className="vc-version-label">{v.label}</span>
                  {/* "This map" rather than "Current": v60 is already labelled
                      "Current FAF", and two different meanings of the same word
                      inside one button is a puzzle, not a label. */}
                  {isSource && <span className="vc-version-tag">This map</span>}
                </button>
              );
            })}
          </div>

          {target && (
            <p className="vc-version-desc">{target.desc}</p>
          )}

          {same && (
            <div className="vc-note-inline vc-note-inline--warn">
              This map is already v{targetVersion}. Pick a different target — converting
              a map into the version it already has would only rewrite the file for
              nothing.
            </div>
          )}

          {!same && sourceVersion !== null && planning && (
            <div className="vc-note-inline">Reading the map to work out what changes…</div>
          )}

          {!same && sourceVersion !== null && !planning && losses.length === 0 && (
            <div className="vc-note-inline vc-note-inline--ok">
              <strong>Nothing is lost.</strong> v{targetVersion} can hold everything this
              map stores{upgrade ? ', and the blocks it adds are filled with the values every shipped map of that version carries' : ''}.
              The heightmap, terrain types, masks, props, decals and markers are carried
              over untouched.
            </div>
          )}

          {!same && !planning && losses.length > 0 && (
            <div className="vc-note-inline vc-note-inline--warn">
              <strong>v{targetVersion} has nowhere to put {losses.length === 1 ? 'one thing' : `${losses.length} things`} this map stores.</strong>{' '}
              They are listed in full beside this panel, and converting back does not
              bring them back — the data is gone once written, not merely hidden.
            </div>
          )}

        </div>
      </div>

    </div>
  );
};

export default Configuration;
