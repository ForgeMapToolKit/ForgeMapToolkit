import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

import KeepAwayBlock from '../../../design-system/components/keep-away/KeepAwayBlock.jsx';
import { normalizeKeepAway } from '../../../shared/map-logic/keepAway.js';
import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
export default function RockErosionConfiguration({
  keepAway, setKeepAway, keepAwayZones,
  mapName, setMapName, mapInfo,
  gridResolution, setGridResolution,
  onRandomize,
}) {

  return (
    <div className="ctrl-col">

      {/* ── Block 1: Map Info ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Map Info</div>
        <div className="ctrl-content">
          <MapNameField value={mapName} onChange={setMapName} mapInfo={mapInfo} pathHint={`/maps/${finalizeMapName(mapName)}/`} />
        </div>
      </div>

      {/* ── Block 2: Sampling ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Sampling</div>
        <div className="ctrl-content">
          <div className="ctrl-field">
            <div className="ctrl-label">Grid Resolution</div>
            <input
              type="number" min="1"
              className="ctrl-input"
              placeholder="128"
              value={gridResolution}
              onChange={(e) => setGridResolution(e.target.value)}
            />
          </div>

          <div className="ctrl-action-row">
            <button className="ctrl-btn-add" onClick={onRandomize}>Randomize Seed</button>
          </div>
        </div>
      </div>

      <KeepAwayBlock options={normalizeKeepAway(keepAway)} setOptions={setKeepAway} zones={keepAwayZones} />

    </div>
  );
}
