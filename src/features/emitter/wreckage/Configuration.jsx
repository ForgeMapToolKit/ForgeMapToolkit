import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
export default function WreckageConfiguration({
  mapName, setMapName, mapInfo,
  blueprintPaths, updateBlueprintPath, deleteBlueprintPath, resolveEmitterPath,
  emittersRef, onAddEmitter, onOpenLibrary,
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

      {/* ── Block 2: Emitters ── */}
      <div className="ctrl-block" ref={emittersRef}>
        <div className="ctrl-subtitle">Emitters</div>
        <div className="ctrl-content">
          <div className="ctrl-row-gap">
            {blueprintPaths.map((path, idx) => {
              let displayPath = path;
              if (mapName && path &&
                  !path.startsWith('/maps/') &&
                  !path.startsWith('/effects/') &&
                  !path.startsWith('/env/') &&
                  !path.startsWith('/textures/') &&
                  !path.startsWith('/units/') &&
                  !path.startsWith('/projectiles/')) {
                let finalMapName = mapName.trim();
                if (finalMapName) finalMapName = finalizeMapName(finalMapName);
                const relativePath = path.startsWith('/') ? path.substring(1) : path;
                displayPath = `/maps/${finalMapName}/${relativePath}`;
              }
              return (
                <div key={idx} className="ctrl-row">
                  <input
                    type="text"
                    className="ctrl-input"
                    value={displayPath}
                    onChange={(e) => {
                      let newPath = e.target.value;
                      if (mapName && newPath.startsWith('/maps/')) {
                        let finalMapName = mapName.trim();
                        if (finalMapName) finalMapName = finalizeMapName(finalMapName);
                        const prefix = `/maps/${finalMapName}/`;
                        if (newPath.startsWith(prefix)) {
                          newPath = '/' + newPath.substring(prefix.length);
                        }
                      }
                      updateBlueprintPath(idx, newPath);
                    }}
                    onBlur={(e) => {
                      let val = e.target.value;
                      if (mapName && val.startsWith('/maps/')) {
                        let finalMapName = mapName.trim();
                        if (finalMapName) finalMapName = finalizeMapName(finalMapName);
                        const prefix = `/maps/${finalMapName}/`;
                        if (val.startsWith(prefix)) val = '/' + val.substring(prefix.length);
                      }
                      resolveEmitterPath(idx, val);
                    }}
                    placeholder="/effects/emitters/weather_sand_01_emit.bp"
                  />
                  <button
                    className="ctrl-btn-delete"
                    onClick={() => deleteBlueprintPath(idx)}
                  >×</button>
                </div>
              );
            })}
          </div>

          <div className="ctrl-action-row">
            <button className="ftr-preview-readmore" onClick={onOpenLibrary}>
              Library
            </button>
            <button className="ctrl-btn-add" onClick={onAddEmitter}>
              Add Emitter
            </button>
          </div>
        </div>
      </div>

    </div>
  );
}
