import React from 'react';
import RotationDial from './RotationDial.jsx';
import { QUARTER_TURNS, normalizeAngle, isQuarterTurn, coverage } from './angles.js';
import { kmLabel } from '../../../shared/map-logic/mapGeometry';

/**
 * Section 01 — pick the map and the angle.
 *
 * Presentational only: every value and setter comes from MapRotator.jsx.
 */
const Configuration = ({
  mapName, setMapName,
  angle, setAngle,
  angleDraft, setAngleDraft,
  mapInfo, mapSize, scmapError, running,
  canPrepare, preparing, onPrepare,
  workspaceTarget, setWorkspaceTarget,
  previewImage = null,
}) => {
  const a       = normalizeAngle(angle);
  const quarter = isQuarterTurn(a);
  const lost    = (1 - coverage(a)) * 100;

  const commitDraft = () => {
    const parsed = parseFloat(angleDraft);
    if (!Number.isFinite(parsed)) { setAngleDraft(String(a)); return; }
    const next = normalizeAngle(parsed);
    setAngle(next);
    setAngleDraft(String(next));
  };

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
          {mapInfo?.ok && !scmapError && (
            <div className="mrot-mapline">
              <span className="mrot-mapline-key">Grid</span>
              <span className="mrot-mapline-val">{mapSize} × {mapSize}</span>
              <span className="mrot-mapline-key">Size</span>
              <span className="mrot-mapline-val">{kmLabel(mapSize)} km</span>
            </div>
          )}

          {/* The save.lua read can succeed on a map whose .scmap holds no terrain —
              FAF's co-op placeholders are the usual case. Say so here rather than
              letting the run fail halfway through. */}
          {mapInfo?.ok && scmapError && (
            <div className="mrot-note mrot-note--warn">{scmapError}</div>
          )}

          {/* The way out of that warning: the mission's terrain belongs to the
              campaign and cannot be edited, but a copy of the mission folder can
              hold it. Rotating builds that copy on its own, so what is left to
              choose here is where it goes. Offered only for a placeholder — a
              missing folder or a corrupt file has no such route. */}
          {mapInfo?.ok && canPrepare && (
            <div className="mrot-prepare">
              <div className="mrot-prepare-lead">
                The campaign terrain stays untouched — it is shared with every other mission
                that names it. Rotating therefore works in a copy: the whole mission folder,
                with that terrain in place of the placeholder and the scenario pointed at it,
                so the copy plays on terrain it owns. <strong>Rotate builds it for you</strong>;
                below is only where it should go, and a button for making the copy on its own
                when the next step is another tab.
              </div>

              <div className="ctrl-option-group">
                {[
                  { id: 'version', label: 'New version',
                    desc: 'Beside the original, at the next free .vNNNN' },
                  { id: 'coop',    label: 'maps\\coop\\',
                    desc: 'Nested, so the client map list never shows it' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`ctrl-option${workspaceTarget === opt.id ? ' active' : ''}`}
                    onClick={() => !preparing && setWorkspaceTarget(opt.id)}
                    disabled={preparing}
                  >
                    <span className="ctrl-option-label">{opt.label}</span>
                    <span className="ctrl-option-desc">{opt.desc}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="ctrl-btn-meta"
                onClick={onPrepare}
                disabled={preparing}
              >
                {preparing ? 'Creating copy…' : 'Create working copy only'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Angle ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Rotation</div>
        <div className="ctrl-content">

          <div className="mrot-turn-grid">
            {QUARTER_TURNS.map(opt => (
              <button
                key={opt.value}
                type="button"
                className={`station mrot-turn-btn${a === opt.value ? ' active' : ''}`}
                onClick={() => { if (!running) { setAngle(opt.value); setAngleDraft(String(opt.value)); } }}
                disabled={running}
                title={`Rotate the map ${opt.value}° clockwise — lossless`}
              >
                <span className="mrot-turn-value">{opt.label}</span>
                <span className="mrot-turn-desc">{opt.desc}</span>
              </button>
            ))}
          </div>

          <div className="ctrl-field mrot-angle-field">
            <div className="ctrl-label">Custom Angle — degrees clockwise</div>
            <input
              className="ctrl-input"
              type="number"
              step="1"
              min="-359"
              max="359"
              value={angleDraft}
              onChange={e => setAngleDraft(e.target.value)}
              onBlur={commitDraft}
              onKeyDown={e => { if (e.key === 'Enter') commitDraft(); }}
              placeholder="90"
              disabled={running}
            />
          </div>

          <RotationDial angle={a} image={previewImage} />

          {a === 0 && (
            <div className="mrot-note mrot-note--warn">
              0° is not a rotation — pick an angle before running.
            </div>
          )}

          {!quarter && a !== 0 && (
            <div className="mrot-note mrot-note--warn">
              <strong>{a}° is not a quarter turn.</strong> Every raster — heightmap,
              terrain types, texture masks, water masks — has to be resampled, so the
              terrain softens slightly. About <strong>{lost.toFixed(1)}%</strong> of the
              map rotates outside the frame and is lost; the matching corners inside
              the frame are filled by extending the border outwards. Markers, props and
              decals are exact at any angle — only the rasters pay.
            </div>
          )}

          {quarter && a !== 0 && (
            <div className="mrot-note mrot-note--ok">
              Quarter turn — every raster is rotated by index, so nothing is
              interpolated and nothing is clipped. Rasters come out
              byte-identical; positions and orientations are exact.
            </div>
          )}

        </div>
      </div>

    </div>
  );
};

export default Configuration;
