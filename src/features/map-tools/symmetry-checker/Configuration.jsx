import { Dropdown, CommitBlock } from '../../../design-system/components/entity-panel/EntityPanel.jsx';
import { SYMMETRY_MODE_OPTIONS, symmetryModeById } from '../../../shared/map-logic';

import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
import Switch from '../../../design-system/components/switch/Switch.jsx';
/**
 * Symmetry Checker · Section 01 — Configuration.
 * Presentational: map name, mirror mode (auto or forced), match tolerances.
 */
export default function SymmetryConfiguration({
  mapName, setMapName, mapInfo,
  onAnalyze, loading, error,
  map,
  mode, setMode,
  autoMode, setAutoMode,
  detected, activeMode,
  heightTolerance, setHeightTolerance, heightSteps,
  maskTolerance, setMaskTolerance,
  worldTolerance, setWorldTolerance,
  usePlayable, setUsePlayable,
  checkY, setCheckY,
  includePathNodes, setIncludePathNodes,
}) {

  return (
    <div className="ctrl-col">

      {/* ── Map ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map</div>
        <div className="ctrl-content">
          <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo} />

          {map && (
            <div className="sy-meta">
              <span>Grid <b>{map.size[0]}×{map.size[1]}</b></span>
              <span>Props <b>{map.props.length.toLocaleString()}</b></span>
              <span>Decals <b>{map.decals.length.toLocaleString()}</b></span>
              <span>Markers <b>{map.markers.length.toLocaleString()}</b></span>
              <span>Units <b>{map.units.length.toLocaleString()}</b></span>
            </div>
          )}
        </div>
      </div>

      {/* ── Mirror ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Mirror</div>
        <div className="ctrl-content">
          <Switch value={autoMode} onChange={setAutoMode} className="sy-toggle" label="Detect the mirror" sublabel="Score all six and check against the best fit" />

          {!autoMode && (
            <Dropdown
              options={SYMMETRY_MODE_OPTIONS}
              value={mode}
              onChange={setMode}
              ariaLabel="Symmetry mode"
            />
          )}

          {detected?.length > 0 && (
            <div className="sy-scores">
              {detected.map(d => (
                <div
                  key={d.id}
                  className={`sy-score${d.id === activeMode ? ' is-active' : ''}`}
                  onClick={() => { setAutoMode(false); setMode(d.id); }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') { setAutoMode(false); setMode(d.id); } }}
                  title={`Check this map as ${d.short}`}
                >
                  <span className="sy-score-name">{d.short}</span>
                  <span className="sy-score-bar" style={{ '--sy-fill': `${(d.score * 100).toFixed(2)}%` }} />
                  <span className="sy-score-val">{(d.score * 100).toFixed(2)}%</span>
                </div>
              ))}
            </div>
          )}

          {map && (
            <div className="sy-meta">
              <span>Checking as <b>{symmetryModeById(activeMode).short}</b></span>
            </div>
          )}
        </div>
      </div>

      {/* ── Tolerance ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Tolerance</div>
        <div className="ctrl-content">
          <div className="ctrl-field">
            <span className="ctrl-label">
              Height — {heightTolerance.toFixed(2)} game units
              {heightSteps != null && <> · {heightSteps} raw step{heightSteps === 1 ? '' : 's'}</>}
            </span>
            <input
              type="range" className="ctrl-range"
              min="0" max="2" step="0.01"
              value={heightTolerance}
              onChange={(e) => setHeightTolerance(Number(e.target.value))}
            />
          </div>

          <div className="ctrl-field">
            <span className="ctrl-label">Mask — {maskTolerance} of 255</span>
            <input
              type="range" className="ctrl-range"
              min="0" max="32" step="1"
              value={maskTolerance}
              onChange={(e) => setMaskTolerance(Number(e.target.value))}
            />
          </div>

          <div className="ctrl-field">
            <span className="ctrl-label">World — {worldTolerance.toFixed(2)} units</span>
            <input
              type="range" className="ctrl-range"
              min="0" max="4" step="0.05"
              value={worldTolerance}
              onChange={(e) => setWorldTolerance(Number(e.target.value))}
            />
          </div>

          <Switch value={usePlayable} onChange={setUsePlayable} className="sy-toggle" label="Fold on the playable area" sublabel="Instead of the full map centre" />

          <Switch value={checkY} onChange={setCheckY} className="sy-toggle" label="Match height too" sublabel="Partners must agree on Y, not only X/Z" />

          <Switch value={includePathNodes} onChange={setIncludePathNodes} className="sy-toggle" label="Include path-node markers" sublabel="Editor-generated navigation grid — rarely mirrored" />
        </div>
      </div>


      {/* ── Check — the tab's one action, last like every tab's ── */}
      <CommitBlock
        title="Check"
        label="Check Symmetry"
        ready={!!mapName.trim()}
        notReadyText="Enter a map name"
        busy={loading}
        busyText="Reading map…"
        onCommit={onAnalyze}
      >
        {error && <div className="sy-error">{error}</div>}
      </CommitBlock>

    </div>
  );
}
