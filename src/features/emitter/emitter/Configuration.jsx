import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
export default function EmitterConfiguration({
  mapName, setMapName, mapInfo,
  emitterPaths, updateEmitterPath, resolveEmitterPath, deleteEmitterPath,
  onAddEmitter, onOpenLibrary,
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

      {/* ── Block 2: Emitter Paths ── */}
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Emitters</div>
        <div className="ctrl-content">
          <div className="ctrl-row-gap">
            {emitterPaths.map((path, pi) => (
              <div key={pi} className="ctrl-row">
                <input
                  type="text"
                  className="ctrl-input"
                  placeholder="/effects/emitters/weather_sand_01_emit.bp"
                  value={path}
                  onChange={e => updateEmitterPath(pi, e.target.value)}
                  onBlur={e => resolveEmitterPath(pi, e.target.value)}
                />
                <button className="ctrl-btn-delete" onClick={() => deleteEmitterPath(pi)}>×</button>
              </div>
            ))}
          </div>
          <div className="ctrl-action-row">
            <button className="ftr-preview-readmore" onClick={onOpenLibrary}>Library</button>
            <button className="ctrl-btn-add" onClick={onAddEmitter}>Add Emitter</button>
          </div>
        </div>
      </div>

    </div>
  );
}
