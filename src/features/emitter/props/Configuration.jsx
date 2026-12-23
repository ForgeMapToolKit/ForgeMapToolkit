import { finalizeMapName } from '../../../shared/map-logic/mapGeometry.js';

import MapNameField from '../../../design-system/components/map-name-field/MapNameField.jsx';
export default function PropsConfiguration({
  mapName, setMapName, mapInfo,
  emitters, updateEmitter, deleteEmitter, onAddEmitter, onOpenLibrary,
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
      <div className="ctrl-block">
        <div className="ctrl-subtitle">Emitters</div>
        <div className="ctrl-content">
          <div className="ctrl-row-gap">
            {emitters.map((emitter, idx) => {
              const ABSOLUTE_PREFIXES = ['/maps/', '/effects/', '/env/', '/textures/', '/units/', '/projectiles/'];
              const isAbsolute = ABSOLUTE_PREFIXES.some(p => emitter.startsWith(p));
              const displayValue = (mapName && emitter && !isAbsolute)
                ? `/maps/${finalizeMapName(mapName)}/${emitter.startsWith('/') ? emitter.substring(1) : emitter}`
                : emitter;
              return (
                <div key={idx} className="ctrl-row">
                  <input
                    type="text"
                    className="ctrl-input"
                    value={displayValue}
                    onChange={(e) => {
                      let newVal = e.target.value;
                      if (mapName) {
                        const finalMapName = finalizeMapName(mapName);
                        const prefix = `/maps/${finalMapName}/`;
                        if (newVal.startsWith(prefix)) newVal = '/' + newVal.substring(prefix.length);
                      }
                      updateEmitter(idx, newVal);
                    }}
                    placeholder="/env/Desert/Props/Emitters/DesertBlowingSand02_prop.bp"
                  />
                  <button className="ctrl-btn-delete" onClick={() => deleteEmitter(idx)}>×</button>
                </div>
              );
            })}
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
